import { CylinderGeometry, Group, Mesh, MeshStandardMaterial, CanvasTexture, SRGBColorSpace, Vector3, type Scene } from 'three';
import type { TableState } from '../../adapter/pokernow/table-state';
import type { SalonManifest, Station } from '../engine/assets';
import { Card, CARD, CardStock, lying } from '../props/cards';
import { ChipField, piles, type ChipPose } from '../props/chips';
import type { Sound } from '../audio/foley';
import { betAside, betOf, boardSpot, cardsOf, LAYOUT, reach, stackOf } from './seating';
import { out, Show, smooth } from './show';
import { happenings, viewOf, type Happening, type Sitter, type View } from './view';

/** What the table asks of whoever is sitting at it. Every call says how long from now the moment is. */
export interface Cast {
  pitch(chair: number, delay: number): void;
  street(cards: number, delay: number, from: number): void;
  gather(delay: number): void;
  push(chair: number, delay: number): void;
  bet(chair: number, delay: number, big: boolean): void;
  fold(chair: number, delay: number): void;
  check(chair: number, delay: number): void;
  join(chair: number): void;
  leave(chair: number): void;
  win(chair: number, delay: number): void;
  allIn(chair: number, delay: number): void;
  /** Mix the deck; `length` seconds are available for it. */
  shuffle(delay: number, length: number): void;
  /** Something worth turning your own head for. */
  regard(chair: number, delay: number): void;
}
export type Cue = Sound;
export interface DirectorHooks { cast?: Partial<Cast>; cue?(name: Cue, x: number, z: number, strength?: number): void }

const hash = (n: number): number => { const s = Math.sin(n * 91.7 + 11.3) * 24634.6345; return s - Math.floor(s); };
const wander = (n: number, by: number): number => (hash(n) - 0.5) * 2 * by;

/**
 * Turns readings of the page into things happening on the cloth. It keeps what should be
 * there (the latest view) apart from how it is getting there (the show), so it can always
 * abandon the second and lay out the first: on a reconnect, a mid-hand arrival, a return
 * to the tab, or whenever the show falls too far behind.
 */
export class Director {
  readonly show = new Show();
  readonly stock: CardStock;
  readonly chips: ChipField;
  private readonly cloth = new Group();
  private readonly holes = new Map<number, Card[]>();
  private board: Card[] = [];
  private readonly loose = new Set<Card>();
  private last: { state: TableState; view: View } | undefined;
  private readonly puck: Mesh;
  private readonly seats: Station[];
  private readonly top: number;
  /** Amounts each pile was last laid out for, so nothing is rebuilt without need. */
  private readonly amounts = new Map<string, number>();
  private quiet = 0;
  private mix = 0;
  private seed = 0;
  /** How far your cards are peeled up, 0–1. Driven by your hands. */
  peel = 0;

  constructor(document: Document, scene: Scene, manifest: SalonManifest, anisotropy: number, private readonly hooks: DirectorHooks = {}) {
    this.seats = manifest.seats; this.top = manifest.table.top + 0.0012;
    this.stock = new CardStock(document, anisotropy); this.chips = new ChipField(document, scene, this.top, anisotropy); scene.add(this.cloth);
    this.puck = this.makePuck(document); this.puck.visible = false; scene.add(this.puck);
  }

  get view(): View | undefined { return this.last?.view; }
  /** Your own cards; none while you are only watching. */
  hero(): Card[] { return this.last?.view.spectator ? [] : this.holes.get(0) ?? []; }
  boardCards(): Card[] { return this.board; }
  seat(chair: number): Station { return this.seats[chair]!; }
  surface(): number { return this.top; }
  surfacePoint(x: number, z: number): Vector3 { return new Vector3(x, this.top, z); }

  /** A new reading of the page; undefined when there is no table to read. */
  read(state: TableState | undefined): void {
    if (!state) return;
    const next = { state, view: viewOf(state) }, before = this.last;
    this.last = next;
    if (this.stock.fourColour !== next.view.fourColour) { this.stock.fourColour = next.view.fourColour; for (const card of this.everyCard()) card.repaint(); }
    if (!before) { this.layout(); return; }
    const events = happenings(before, next);
    if (events === 'reset') { this.layout(); return; }
    // How long the dealer may take over the deck: a proper wash between hands, one riffle when the next is already being dealt, none when you are being waited for.
    this.mix = !events.some((event) => event.type === 'deal') ? 1.9 : [...next.view.sitters.values()].some((sitter) => sitter.you && sitter.deciding) ? 0 : 0.95;
    let delay = 0;
    for (const event of events) delay = this.play(event, next.view, delay);
    this.reveal(next.view);
    if (this.show.late) this.layout();
  }

  private everyCard(): Card[] { return [...[...this.holes.values()].flat(), ...this.board, ...this.loose]; }

  /** Faces change only here, and only to what the page is showing. */
  private reveal(view: View): void {
    this.board.forEach((card, index) => { const identity = view.board[index]; if (identity) card.show(identity); });
    for (const [chair, cards] of this.holes) { const hand = view.sitters.get(chair)?.hand; if (hand) cards.forEach((card, index) => { if (hand[index]) card.show(hand[index]); }); }
  }

  /* ---- where things belong ---- */
  private holeAt(chair: number, index: number, count: number): { x: number; z: number; turn: number } {
    const spread = Math.min(LAYOUT.cardGap, 0.14 / Math.max(1, count)), offset = (index - (count - 1) / 2) * spread, spot = reach(this.seat(chair), cardsOf(chair) + (index % 2) * 0.004, -0.035 + offset);
    // Yours lie with the end you lift towards you.
    return { x: spot.x + (chair === 0 ? 0.03 : 0), z: spot.z, turn: spot.turn + (chair === 0 ? Math.PI : 0) + (index - (count - 1) / 2) * -0.07 + wander(chair * 7 + index, 0.03) };
  }
  private stackAt(chair: number): { x: number; z: number; turn: number } { const { inward, right } = stackOf(chair); return reach(this.seat(chair), inward, right); }
  private betAt(chair: number): { x: number; z: number; turn: number } { return reach(this.seat(chair), betOf(chair), betAside(chair)); }
  private potAt(): { x: number; z: number; turn: number } { return { ...LAYOUT.pot, turn: 0 }; }
  /** Points the page's own labels can be pinned to. */
  anchor(kind: 'bet' | 'pot' | 'stack', chair = 0): Vector3 {
    if (kind === 'pot') return new Vector3(LAYOUT.pot.x, this.top + 0.135, LAYOUT.pot.z);
    const at = kind === 'bet' ? this.betAt(chair) : this.stackAt(chair), tall = Math.max(0, ...this.chips.get(`${kind}:${chair}`).map((chip) => chip.y - this.top)); return new Vector3(at.x, this.top + tall + 0.012, at.z);
  }

  /* ---- the table exactly as it is, at once ---- */
  layout(): void {
    const view = this.last?.view;
    this.show.cut(); for (const card of this.everyCard()) card.remove(); this.holes.clear(); this.board = []; this.loose.clear(); this.chips.clear(); this.amounts.clear();
    if (!view) return;
    for (const sitter of view.sitters.values()) { this.dealAtOnce(sitter); this.stand(`stack:${sitter.chair}`, sitter.stack, sitter.chair); this.stand(`bet:${sitter.chair}`, sitter.bet, sitter.chair); }
    this.board = view.board.map((identity, index) => { const card = new Card(this.stock, this.cloth), at = boardSpot(index); card.show(identity); card.size(LAYOUT.board.scale); card.place(lying(at.x, at.z, 0, 1, this.top)); return card; });
    this.stand('pot', view.pot); this.placePuck(view.button);
  }
  private dealAtOnce(sitter: Sitter): void {
    if (!sitter.hand.length || (sitter.folded && !sitter.you)) return;
    const open = !sitter.you && sitter.hand.some(Boolean);
    this.holes.set(sitter.chair, sitter.hand.map((identity, index) => { const card = new Card(this.stock, this.cloth); card.show(identity); this.rest(card, sitter.chair, index, sitter.hand.length, open ? 1 : 0); return card; }));
  }
  private rest(card: Card, chair: number, index: number, count: number, flip: number): void { const at = this.holeAt(chair, index, count); card.place(lying(at.x, at.z, flip ? at.turn : at.turn, flip, this.top + index * CARD.thickness * 1.6)); }

  /** Lay out a named pile for an amount, only when the amount is new. */
  private stand(name: string, amount: number, chair = 0): void {
    if (this.amounts.get(name) === amount) return;
    this.amounts.set(name, amount);
    if (amount <= 0) { this.chips.set(name, []); return; }
    if (name === 'pot') this.chips.set(name, this.chips.heap(piles(amount, 64), this.potAt()));
    else if (name.startsWith('bet')) this.chips.set(name, this.chips.arrange(piles(amount, 26, false), this.betAt(chair), 9, 4));
    else this.chips.set(name, this.chips.arrange(piles(amount, 54), this.stackAt(chair), 14, 4));
  }

  /* ---- things happening ---- */
  private play(event: Happening, view: View, delay: number): number {
    const { cast, cue } = this.hooks, show = this.show;
    switch (event.type) {
      case 'join': cast?.join?.(event.chair); this.stand(`stack:${event.chair}`, view.sitters.get(event.chair)?.stack ?? 0, event.chair); return delay;
      case 'leave': cast?.leave?.(event.chair); this.muck(event.chair, delay); this.stand(`stack:${event.chair}`, 0); this.stand(`bet:${event.chair}`, 0); return delay;
      case 'button': show.at(delay, () => this.slidePuck(event.chair)); return delay;
      case 'check': cast?.check?.(event.chair, delay); { const at = this.seat(event.chair); show.at(delay + 0.32, () => cue?.('tap', at.x, at.z)); } return delay + 0.12;
      case 'fold': cast?.fold?.(event.chair, delay); show.at(delay + 0.28, () => this.muck(event.chair, 0)); return delay + 0.15;
      case 'bet': this.bet(event.chair, event.added, event.total, view, delay); return delay + 0.1;
      case 'collect': return this.collect(event.bets, view, delay);
      case 'deal': return this.deal(event.chairs, event.each, view, delay);
      case 'board': return this.street(event.from, event.to, view, delay);
      case 'show': cast?.regard?.(event.chair, delay); this.showdown(event.chair, delay); return delay + 0.15;
      case 'award': return this.award(event.chairs, view, delay);
      case 'clear': return this.clear(delay);
      case 'all-in': cast?.allIn?.(event.chair, delay); cast?.regard?.(event.chair, delay); return delay;
      case 'turn': return delay;
    }
  }

  private carry(card: Card, from: { x: number; z: number; turn: number; flip: number; y?: number }, to: { x: number; z: number; turn: number; flip: number; y?: number }, delay: number, length: number, lift: number, spins: number, done?: () => void): void {
    const pose = { position: card.mesh.position.clone(), rotation: card.mesh.quaternion.clone() };
    this.show.add(delay, length, (t) => {
      const p = out(t), y = (from.y ?? this.top) + ((to.y ?? this.top) - (from.y ?? this.top)) * p + Math.sin(Math.min(1, t * 1.08) * Math.PI) * lift;
      card.mesh.visible = true; card.place(lying(from.x + (to.x - from.x) * p, from.z + (to.z - from.z) * p, from.turn + (to.turn - from.turn + spins * Math.PI * 2) * p, from.flip + (to.flip - from.flip) * smooth(t), y, pose));
    }, done);
  }

  private deal(chairs: number[], each: number, view: View, delay: number): number {
    const { cast, cue } = this.hooks, gap = Math.max(0.085, Math.min(0.15, 2.1 / (chairs.length * each)));
    // Anything still lying in front of these players belongs to an older hand.
    for (const chair of chairs) { for (const card of this.holes.get(chair) ?? []) card.remove(); this.holes.set(chair, []); }
    let n = 0;
    for (let round = 0; round < each; round++) for (const chair of chairs) {
      const sitter = view.sitters.get(chair)!, count = sitter.hand.length; if (round >= count) continue;
      const card = new Card(this.stock, this.cloth), at = delay + 0.15 + n * gap, to = this.holeAt(chair, round, count), index = round; card.mesh.visible = false;
      if (sitter.you) card.show(sitter.hand[round]);
      this.holes.get(chair)!.push(card); cast?.pitch?.(chair, at);
      this.carry(card, { ...LAYOUT.deck, turn: 0.25, flip: 0, y: this.top + 0.075 }, { ...to, flip: 0, y: this.top + index * CARD.thickness * 1.6 }, at, 0.46, 0.012, chair % 2 ? 1 : -1);
      this.show.at(at, () => cue?.('slide', to.x * 0.5, to.z * 0.5)); n++;
    }
    return delay + 0.15 + n * gap + 0.25;
  }

  private street(from: number, to: number, view: View, delay: number): number {
    const { cast, cue } = this.hooks; let at = delay + 0.12;
    for (const card of this.board.splice(from)) card.remove();
    // Burn one: straight off the deck and aside.
    const burn = new Card(this.stock, this.cloth); burn.mesh.visible = false; this.loose.add(burn);
    this.carry(burn, { ...LAYOUT.deck, turn: 0, flip: 0, y: this.top + 0.02 }, { x: LAYOUT.burn.x + wander(this.seed++, 0.004), z: LAYOUT.burn.z, turn: wander(this.seed, 0.1), flip: 0, y: this.top + from * 0.0008 }, at, 0.3, 0.008, 0); at += 0.24;
    const made: Card[] = [];
    for (let index = from; index < to; index++) { const card = new Card(this.stock, this.cloth); card.mesh.visible = false; card.size(LAYOUT.board.scale); card.show(view.board[index]); this.board[index] = card; made.push(card); }
    cast?.street?.(made.length, at, from);
    const first = boardSpot(from), deck = { ...LAYOUT.deck, turn: 0, flip: 0, y: this.top + 0.02 };
    made.forEach((card, i) => {
      const y = this.top + i * CARD.thickness * 1.5, home = boardSpot(from + i), start = at + i * 0.05;
      this.carry(card, deck, { ...first, turn: 0, flip: 0, y }, start, 0.34, 0.02, 0);
      // Turned over together, then drawn across into their places.
      this.carry(card, { ...first, turn: 0, flip: 0, y }, { ...first, turn: 0, flip: 1, y: this.top + (made.length - 1 - i) * CARD.thickness * 1.5 }, at + 0.48, 0.34, 0.014, 0);
      if (home.x !== first.x) this.carry(card, { ...first, turn: 0, flip: 1, y: this.top + (made.length - 1 - i) * CARD.thickness * 1.5 }, { ...home, turn: wander(this.seed + i, 0.012), flip: 1 }, at + 0.84, 0.38, 0.0, 0);
    });
    this.show.at(at + 0.05, () => cue?.('slide', first.x, first.z)); this.show.at(at + 0.6, () => cue?.('flip', first.x, first.z)); if (made.length > 1) this.show.at(at + 0.86, () => cue?.('slide', 0, first.z));
    return at + (made.length > 1 ? 1.2 : 0.85);
  }

  private bet(chair: number, added: number, total: number, view: View, delay: number): void {
    const { cast, cue } = this.hooks, sitter = view.sitters.get(chair), from = this.stackAt(chair), to = this.betAt(chair);
    cast?.bet?.(chair, delay, Boolean(sitter?.allIn));
    this.show.at(delay + 0.3, () => {
      const chips = this.chips.arrange(piles(added, sitter?.allIn ? 54 : 18, false), { ...from, x: from.x }, 10, 4);
      this.stand(`stack:${chair}`, this.last?.view.sitters.get(chair)?.stack ?? 0, chair);
      const flight = this.chips.launch({ chips, progress: 0, move: (t, chip, index, into) => { const late = smooth(Math.min(1, Math.max(0, t * 1.12 - (index % 5) * 0.012))); into.x = chip.x + (to.x - from.x) * late; into.z = chip.z + (to.z - from.z) * late; into.y = chip.y + Math.sin(late * Math.PI) * 0.006; into.spin = chip.spin + late * 0.5; } });
      cue?.('chips', to.x, to.z, Math.min(1, chips.length / 16));
      this.show.add(0, 0.42, (t) => { flight.progress = t; }, () => { this.chips.land(flight); this.amounts.delete(`bet:${chair}`); const now = this.last?.view.sitters.get(chair)?.bet || total; this.stand(`bet:${chair}`, now, chair); cue?.('chip', to.x, to.z); });
    });
  }

  private collect(bets: { chair: number; amount: number }[], view: View, delay: number): number {
    const { cast, cue } = this.hooks, pot = this.potAt(); cast?.gather?.(delay);
    this.show.at(delay + 0.25, () => {
      for (const [order, { chair, amount }] of bets.entries()) {
        const from = this.betAt(chair), chips = this.chips.get(`bet:${chair}`).length ? this.chips.get(`bet:${chair}`) : this.chips.arrange(piles(amount, 26, false), from, 9, 4); this.stand(`bet:${chair}`, 0);
        const flight = this.chips.launch({ chips, progress: 0, move: (t, chip, index, into) => { const p = smooth(Math.min(1, Math.max(0, t * 1.15 - (index % 6) * 0.02))), a = index * 2.4; into.x = chip.x + (pot.x + Math.cos(a) * 0.05 - from.x) * p; into.z = chip.z + (pot.z + Math.sin(a) * 0.03 - from.z) * p; into.y = this.top + (chip.y - this.top) * (1 - p * 0.55) + Math.sin(p * Math.PI) * 0.01; into.spin = chip.spin + p * 2; } });
        this.show.add(order * 0.04, 0.5, (t) => { flight.progress = t; }, () => { this.chips.land(flight); });
      }
      cue?.('sweep', 0, pot.z, Math.min(1, bets.length / 5));
      this.show.at(0.44 + bets.length * 0.04, () => this.stand('pot', this.last?.view.pot || view.pot || bets.reduce((sum, bet) => sum + bet.amount, 0) + (this.amounts.get('pot') ?? 0)));
    });
    return delay + 0.95;
  }

  private award(chairs: number[], view: View, delay: number): number {
    const { cast, cue } = this.hooks, pot = this.potAt(), start = delay + 0.55;
    chairs.forEach((chair, index) => { cast?.push?.(chair, start + index * 0.35 - 0.3); cast?.win?.(chair, start + 0.4 + index * 0.35); });
    this.show.at(start, () => {
      const heap = this.chips.get('pot'); this.chips.set('pot', []); this.amounts.set('pot', 0);
      chairs.forEach((chair, share) => {
        const to = this.stackAt(chair), mine: ChipPose[] = heap.filter((_, index) => index % chairs.length === share), flight = this.chips.launch({ chips: mine, progress: 0, move: (t, chip, index, into) => { const p = smooth(Math.min(1, Math.max(0, t * 1.2 - (index % 9) * 0.02))); into.x = chip.x + (to.x - pot.x) * p; into.z = chip.z + (to.z - pot.z) * p; into.y = chip.y + Math.sin(p * Math.PI) * 0.008; into.spin = chip.spin + p * 3; } });
        this.show.add(share * 0.35, 0.8, (t) => { flight.progress = t; }, () => { this.chips.land(flight); this.stand(`stack:${chair}`, this.last?.view.sitters.get(chair)?.stack ?? view.sitters.get(chair)?.stack ?? 0, chair); cue?.('chips', to.x, to.z, 0.8); });
      });
      cue?.('push', 0, pot.z);
    });
    return start + 0.9 + chairs.length * 0.35;
  }

  private showdown(chair: number, delay: number): void {
    const cards = this.holes.get(chair) ?? [];
    cards.forEach((card, index) => {
      const at = this.holeAt(chair, index, cards.length), forward = reach(this.seat(chair), cardsOf(chair) + 0.07, -0.035 + (index - (cards.length - 1) / 2) * 0.1), y = this.top + index * CARD.thickness;
      this.carry(card, { ...at, flip: 0, y }, { x: forward.x, z: forward.z, turn: forward.turn, flip: 1, y }, delay + index * 0.08, 0.42, 0.02, 0);
    });
    if (cards.length) this.show.at(delay + 0.15, () => this.hooks.cue?.('flip', this.seat(chair).x, this.seat(chair).z));
  }

  private toss(card: Card, delay: number, to: { x: number; z: number }, length: number): void {
    const start = card.mesh.position.clone(), turned = card.mesh.quaternion.clone(), n = this.seed++, target = { position: new Vector3(), rotation: card.mesh.quaternion.clone() };
    lying(to.x + wander(n, 0.022), to.z + wander(n + 9, 0.016), wander(n + 3, 1.2), 0, this.top + 0.001 + (n % 9) * 0.0006, target);
    card.curl.x = card.curl.y = 0; this.loose.add(card);
    this.show.add(delay, length, (t) => { const p = out(t); card.mesh.position.lerpVectors(start, target.position, p); card.mesh.position.y += Math.sin(p * Math.PI) * 0.014; card.mesh.quaternion.slerpQuaternions(turned, target.rotation, p); }, () => { this.show.at(0.7, () => { card.remove(); this.loose.delete(card); }); });
  }
  private muck(chair: number, delay: number): void {
    const cards = this.holes.get(chair); if (!cards?.length) return;
    this.holes.delete(chair); cards.forEach((card, index) => this.toss(card, delay + index * 0.03, LAYOUT.muck, 0.5)); this.hooks.cue?.('slide', this.seat(chair).x * 0.7, this.seat(chair).z * 0.7);
  }
  private clear(delay: number): number {
    const cards = this.everyCard().filter((card) => card.mesh.parent); this.holes.clear(); this.board = [];
    cards.forEach((card, index) => this.toss(card, delay + index * 0.012, LAYOUT.deck, 0.42));
    this.show.at(delay + 0.05, () => { this.hooks.cue?.('sweep', 0, LAYOUT.deck.z, 0.4); this.stand('pot', this.last?.view.pot ?? 0); });
    this.hooks.cast?.gather?.(delay); if (this.mix > 0) this.hooks.cast?.shuffle?.(delay + 0.75, this.mix);
    return delay + (this.mix > 0 && this.mix < 1 ? 0.75 + this.mix : 0.6);
  }

  /* ---- the dealer button ---- */
  private makePuck(document: Document): Mesh {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 256; const pen = canvas.getContext('2d')!; pen.fillStyle = '#f3ecdc'; pen.fillRect(0, 0, 256, 256); pen.strokeStyle = '#a77b2c'; pen.lineWidth = 7; pen.beginPath(); pen.arc(128, 128, 112, 0, 7); pen.stroke(); pen.lineWidth = 2; pen.beginPath(); pen.arc(128, 128, 100, 0, 7); pen.stroke();
    pen.fillStyle = '#1b1410'; pen.textAlign = 'center'; pen.textBaseline = 'middle'; pen.font = '900 66px Georgia, "Times New Roman", serif'; pen.fillText('DEALER', 128, 132, 190);
    const map = new CanvasTexture(canvas); map.colorSpace = SRGBColorSpace; map.center.set(0.5, 0.5); map.rotation = -Math.PI / 2;
    const face = new MeshStandardMaterial({ map, color: 0xc8c8c8, roughness: 0.4 }), rim = new MeshStandardMaterial({ color: 0xefe6d2, roughness: 0.35 }), puck = new Mesh(new CylinderGeometry(0.036, 0.0365, 0.011, 48), [rim, face, face]); puck.castShadow = puck.receiveShadow = true; return puck;
  }
  private puckAt(chair: number): { x: number; z: number; turn: number } { return { ...reach(this.seat(chair), LAYOUT.button, LAYOUT.buttonRight), /* Printed for you to read, wherever it is. */ turn: wander(chair + 40, 0.12) }; }
  private placePuck(chair: number | undefined): void { this.puck.visible = chair !== undefined; if (chair === undefined) return; const at = this.puckAt(chair); this.puck.position.set(at.x, this.top + 0.0056, at.z); this.puck.rotation.y = at.turn; }
  private slidePuck(chair: number): void {
    if (!this.puck.visible) { this.placePuck(chair); return; }
    const from = this.puck.position.clone(), turn = this.puck.rotation.y, to = this.puckAt(chair), around = Math.atan2(Math.sin(to.turn - turn), Math.cos(to.turn - turn));
    this.show.add(0, 0.7, (t) => { const p = smooth(t); this.puck.position.set(from.x + (to.x - from.x) * p, from.y, from.z + (to.z - from.z) * p); this.puck.rotation.y = turn + around * p; }); this.hooks.cue?.('slide', to.x, to.z);
  }

  update(dt: number): void {
    this.show.tick(dt);
    if (this.show.idle) { this.quiet += dt; if (this.quiet > 0.35) { this.quiet = 0; this.settle(); } } else this.quiet = 0;
    this.chips.update();
  }

  /** With nothing moving, everything on the cloth must match the page. Put right whatever does not. */
  private settle(): void {
    const view = this.last?.view; if (!view) return;
    let wrong = this.board.length !== view.board.length;
    for (const sitter of view.sitters.values()) if ((this.holes.get(sitter.chair)?.length ?? 0) !== (sitter.folded && !sitter.you ? 0 : sitter.hand.length)) wrong = true;
    for (const chair of this.holes.keys()) if (!view.sitters.has(chair)) wrong = true;
    if (wrong) { this.layout(); return; }
    for (const sitter of view.sitters.values()) { this.stand(`stack:${sitter.chair}`, sitter.stack, sitter.chair); this.stand(`bet:${sitter.chair}`, sitter.bet, sitter.chair); }
    this.stand('pot', view.pot);
  }

  dispose(): void { this.show.cut(); this.stock.dispose(); this.chips.dispose(); this.puck.geometry.dispose(); for (const material of this.puck.material as MeshStandardMaterial[]) { material.map?.dispose(); material.dispose(); } this.cloth.removeFromParent(); this.puck.removeFromParent(); }
}
