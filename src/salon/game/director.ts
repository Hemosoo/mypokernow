import { CylinderGeometry, Group, Mesh, MeshStandardMaterial, CanvasTexture, Quaternion, SRGBColorSpace, Vector3, type Scene } from 'three';
import type { CardIdentity } from '../../types';
import type { TableState } from '../../adapter/pokernow/table-state';
import type { SalonManifest, Station } from '../engine/assets';
import { Card, CARD, CardStock, lying } from '../props/cards';
import { ChipField, piles, type ChipPose } from '../props/chips';
import type { Sound } from '../audio/foley';
import { VALUES } from './chips';
import { FOLD, GRAB, nextFold, slid, strokeTime, type FoldStyle, glideTime } from './folds';
import { betAside, betOf, boardScale, boardSpot, cardsOf, LAYOUT, reach, stackOf, STREET } from './seating';
import { out, Show, smooth } from './show';
import { divide, shares, stated, type Claim } from './split';
import { happenings, viewOf, type Happening, type Sitter, type View } from './view';

/** What the table asks of whoever is sitting at it. Every call says how long from now the moment is. */
export interface Cast {
  /** Deal one card to each of these chairs in turn, the first after `begin`, one every `gap` seconds. */
  deal(chairs: number[], begin: number, gap: number): void;
  /** Cards leave the deck after `delay` for the first of these places, are turned over there, and drawn across to the rest. */
  street(spots: { x: number; z: number }[], delay: number): void;
  gather(delay: number): void;
  /** Cut the pot into piles at these spots, one every `beat` seconds, the first after `begin`. */
  cut(spots: { x: number; z: number }[], delay: number, begin: number, beat: number): void;
  push(chair: number, delay: number, from: { x: number; z: number }): void;
  bet(chair: number, delay: number, big: boolean): void;
  /** Take the cards lying at `from` and send them to `to`, in one of three ways. */
  fold(chair: number, delay: number, style: FoldStyle, from: { x: number; z: number }, to: { x: number; z: number }): void;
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

/** A win on its way to being paid, and what the table looked like when it was called. */
interface Due { chairs: number[]; pot: number; view: View; before: View; staked: Map<number, number>; hand: number; /** What each winner is to end up with, once it has been worked out. */ owed: Map<number, number> }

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
  /** The second board's cards by column, when there is one. */
  private readonly second = new Map<number, Card>();
  /** Whether the cards are laid out for two boards. */
  private two = false;
  /** Your own cards are gone from the cloth once you fold, though the page still shows you what they were. */
  private threw = false;
  private lastFold: FoldStyle | undefined;
  /** Show time until which the dealer's hands are spoken for: whatever needs them next waits its turn. */
  private occupied = 0;
  private readonly loose = new Set<Card>();
  private last: { state: TableState; view: View } | undefined;
  private readonly puck: Mesh;
  private readonly seats: Station[];
  private readonly top: number;
  /** Amounts each pile was last laid out for, so nothing is rebuilt without need. */
  private readonly amounts = new Map<string, number>();
  private quiet = 0;
  private due: Due | undefined;
  private earlier: View | undefined;
  /** Counts hands, so a pile still travelling when the next one starts is not mistaken for part of it. */
  private hand = 0;
  /** The win that emptied the middle this hand, whatever the page still says beside it. */
  private settled: Due | undefined;
  /** What each player has had swept into the pot this hand. */
  private readonly staked = new Map<number, number>();
  /** Wins already in front of a player that the page has not added to their stack. */
  private readonly won = new Map<number, { stack: number; amount: number }>();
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
  boardCards(): Card[] { return [...this.board, ...this.second.values()]; }
  seat(chair: number): Station { return this.seats[chair]!; }
  surface(): number { return this.top; }
  surfacePoint(x: number, z: number): Vector3 { return new Vector3(x, this.top, z); }

  /** A new reading of the page; undefined when there is no table to read. */
  read(state: TableState | undefined): void {
    if (!state) return;
    const next = { state, view: viewOf(state) }, before = this.last;
    this.last = next; this.earlier = before?.view;
    if (this.stock.fourColour !== next.view.fourColour) { this.stock.fourColour = next.view.fourColour; for (const card of this.everyCard()) card.repaint(); }
    if (!next.view.sitters.get(0)?.folded) this.threw = false;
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

  private everyCard(): Card[] { return [...[...this.holes.values()].flat(), ...this.board, ...this.second.values(), ...this.loose]; }

  /** Faces change only here, and only to what the page is showing. */
  private reveal(view: View): void {
    this.board.forEach((card, index) => { const identity = view.board[index]; if (identity) card.show(identity); }); for (const [column, card] of this.second) { const identity = view.second.get(column); if (identity) card.show(identity); }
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
  /** The corners of the cards in the middle, while there are any. */
  boardArea(): Vector3[] {
    const cards = this.boardCards(); if (!cards.length) return [];
    const rows = this.two ? [0, 1] : [0], last = Math.max(this.board.length - 1, ...this.second.keys()), first = this.board.length ? 0 : Math.min(...this.second.keys()), w = CARD.width * boardScale(this.two) / 2, h = CARD.height * boardScale(this.two) / 2;
    const from = boardSpot(first, rows[0], this.two), to = boardSpot(last, rows[rows.length - 1], this.two);
    return [[from.x - w, from.z - h], [to.x + w, from.z - h], [from.x - w, to.z + h], [to.x + w, to.z + h]].map(([x, z]) => new Vector3(x, this.top, z));
  }

  anchor(kind: 'bet' | 'pot' | 'stack', chair = 0): Vector3 {
    if (kind === 'pot') return new Vector3(LAYOUT.pot.x, this.top + 0.135, LAYOUT.pot.z);
    const at = kind === 'bet' ? this.betAt(chair) : this.stackAt(chair), tall = Math.max(0, ...this.chips.get(`${kind}:${chair}`).map((chip) => chip.y - this.top)); return new Vector3(at.x, this.top + tall + 0.012, at.z);
  }

  /* ---- the table exactly as it is, at once ---- */
  layout(): void {
    const view = this.last?.view;
    this.show.cut(); this.due = undefined; for (const card of this.everyCard()) card.remove(); this.holes.clear(); this.board = []; this.second.clear(); this.loose.clear(); this.chips.clear(); this.amounts.clear(); this.turnOver(); this.occupied = 0;
    if (!view) return; this.two = view.second.size > 0; this.threw = Boolean(view.sitters.get(0)?.you && view.sitters.get(0)!.folded);
    for (const sitter of view.sitters.values()) { this.dealAtOnce(sitter); this.stand(`stack:${sitter.chair}`, sitter.stack, sitter.chair); this.stand(`bet:${sitter.chair}`, sitter.bet, sitter.chair); }
    const lay = (identity: CardIdentity | undefined, index: number, row: number): Card => { const card = new Card(this.stock, this.cloth), at = boardSpot(index, row, this.two); card.show(identity); card.size(boardScale(this.two)); card.place(lying(at.x, at.z, 0, 1, this.top)); return card; };
    this.board = view.board.map((identity, index) => lay(identity, index, 0)); for (const [column, identity] of view.second) this.second.set(column, lay(identity, column, 1));
    this.stand('pot', view.pot); this.placePuck(view.button);
  }
  private turnOver(): void { this.hand++; this.settled = undefined; this.staked.clear(); this.won.clear(); }
  /** How many cards should be lying in front of somebody. */
  private holding(sitter: Sitter): number { return sitter.folded && (!sitter.you || this.threw) ? 0 : sitter.hand.length; }
  private dealAtOnce(sitter: Sitter): void {
    if (!this.holding(sitter)) return;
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
      case 'check': cast?.check?.(event.chair, delay); { const at = this.seat(event.chair); for (const [tap, loud] of [[0.42, 1], [0.625, 0.7]] as const) show.at(delay + tap, () => cue?.('tap', at.x, at.z, loud)); } return delay + 0.12;
      case 'fold': show.at(delay, () => this.fold(event.chair)); return delay + 0.15;
      case 'bet': this.bet(event.chair, event.added, event.total, view, delay); return delay + 0.1;
      case 'collect': return this.dealer(delay, (at) => this.collect(event.bets, view, at));
      case 'deal': if (this.settled) this.turnOver(); return this.dealer(delay, (at) => this.deal(event.chairs, event.each, view, at));
      case 'board': return this.dealer(delay, (at) => this.street(Array.from({ length: event.to - event.from }, (_, index) => event.from + index), 0, view, at));
      case 'second': return this.dealer(delay, (at) => this.street(event.columns, 1, view, at));
      case 'show': cast?.regard?.(event.chair, delay); this.showdown(event.chair, delay); return delay + 0.15;
      case 'award': return this.dealer(delay, (at) => this.award(event.chairs, event.amount, view, at));
      case 'clear': return this.dealer(delay, (at) => this.clear(at));
      case 'all-in': cast?.allIn?.(event.chair, delay); cast?.regard?.(event.chair, delay); return delay;
      case 'turn': return delay;
    }
  }

  /** Something only the dealer can do: it starts when their hands are free, and they are not free again until it is done. */
  private dealer(delay: number, act: (at: number) => number): number { const done = act(Math.max(delay, this.occupied - this.show.now)); this.occupied = this.show.now + done; return done; }

  private carry(card: Card, from: { x: number; z: number; turn: number; flip: number; y?: number }, to: { x: number; z: number; turn: number; flip: number; y?: number }, delay: number, length: number, lift: number, spins: number, done?: () => void, ease = out): void {
    const pose = { position: card.mesh.position.clone(), rotation: card.mesh.quaternion.clone() };
    this.show.add(delay, length, (t) => {
      const p = ease(t), y = (from.y ?? this.top) + ((to.y ?? this.top) - (from.y ?? this.top)) * p + Math.sin(Math.min(1, t * 1.08) * Math.PI) * lift;
      card.mesh.visible = true; card.place(lying(from.x + (to.x - from.x) * p, from.z + (to.z - from.z) * p, from.turn + (to.turn - from.turn + spins * Math.PI * 2) * p, from.flip + (to.flip - from.flip) * smooth(t), y, pose));
    }, done);
  }

  private deal(chairs: number[], each: number, view: View, delay: number): number {
    const { cast, cue } = this.hooks, gap = Math.max(0.085, Math.min(0.15, 2.1 / (chairs.length * each)));
    // Anything still lying in front of these players belongs to an older hand.
    for (const chair of chairs) { for (const card of this.holes.get(chair) ?? []) card.remove(); this.holes.set(chair, []); }
    const begin = delay + 0.38, order: number[] = []; let n = 0;
    for (let round = 0; round < each; round++) for (const chair of chairs) {
      const sitter = view.sitters.get(chair)!, count = sitter.hand.length; if (round >= count) continue;
      const card = new Card(this.stock, this.cloth), at = begin + n * gap, to = this.holeAt(chair, round, count), index = round; card.mesh.visible = false;
      if (sitter.you) card.show(sitter.hand[round]);
      this.holes.get(chair)!.push(card); order.push(chair);
      this.carry(card, { ...LAYOUT.deck, turn: 0.25, flip: 0, y: this.top + 0.075 }, { ...to, flip: 0, y: this.top + index * CARD.thickness * 1.6 }, at, 0.46, 0.012, chair % 2 ? 1 : -1);
      this.show.at(at, () => cue?.('slide', to.x * 0.5, to.z * 0.5)); n++;
    }
    cast?.deal?.(order, begin, gap);
    return begin + n * gap + 0.25;
  }

  /** Make room for a second board, or go back to one. */
  private arrange(two: boolean, delay: number): number {
    if (this.two === two) return 0; this.two = two; if (!this.board.length) return 0; const from = boardScale(!two), to = boardScale(two);
    this.board.forEach((card, index) => { const start = card.mesh.position.clone(), end = boardSpot(index, 0, two); this.show.add(delay, 0.4, (t) => { const p = smooth(t); card.size(from + (to - from) * p); card.place(lying(start.x + (end.x - start.x) * p, start.z + (end.z - start.z) * p, 0, 1, this.top)); }); });
    this.hooks.cue?.('slide', 0, LAYOUT.board.z, 0.5); return 0.3;
  }
  private street(columns: number[], row: number, view: View, delay: number): number {
    const { cast, cue } = this.hooks, room = this.arrange(this.two || view.second.size > 0, delay), stale = row ? columns.flatMap((column) => this.second.get(column) ?? []) : this.board.splice(columns[0]!), scale = boardScale(this.two); let at = delay + room + 0.32;
    for (const card of stale) card.remove();
    // Burn one, once a street: straight off the deck and aside.
    if (row === 0) { const burn = new Card(this.stock, this.cloth); burn.mesh.visible = false; this.loose.add(burn); this.carry(burn, { ...LAYOUT.deck, turn: 0, flip: 0, y: this.top + 0.02 }, { x: LAYOUT.burn.x + wander(this.seed++, 0.004), z: LAYOUT.burn.z, turn: wander(this.seed, 0.1), flip: 0, y: this.top + columns[0]! * 0.0008 }, at - 0.16, 0.3, 0.008, 0); at += 0.06; }
    const made = columns.map((column) => { const card = new Card(this.stock, this.cloth); card.mesh.visible = false; card.size(scale); card.show(row ? view.second.get(column) : view.board[column]); if (row) this.second.set(column, card); else this.board[column] = card; return card; });
    const spots = columns.map((column) => boardSpot(column, row, this.two)), first = spots[0]!, deck = { ...LAYOUT.deck, turn: 0, flip: 0, y: this.top + 0.02 }; cast?.street?.(spots, at);
    made.forEach((card, i) => {
      const y = this.top + i * CARD.thickness * 1.5, home = spots[i]!, start = at + i * 0.015;
      this.carry(card, deck, { ...first, turn: 0, flip: 0, y }, start, STREET.bring, 0.02, 0, undefined, smooth);
      // Turned over together, then drawn across into their places.
      this.carry(card, { ...first, turn: 0, flip: 0, y }, { ...first, turn: 0, flip: 1, y: this.top + (made.length - 1 - i) * CARD.thickness * 1.5 }, at + STREET.turn, STREET.over, 0.014, 0);
      if (home.x !== first.x) this.carry(card, { ...first, turn: 0, flip: 1, y: this.top + (made.length - 1 - i) * CARD.thickness * 1.5 }, { ...home, turn: wander(this.seed + i, 0.012), flip: 1 }, at + STREET.spread, STREET.across, 0.0, 0, undefined, smooth);
    });
    this.show.at(at + 0.05, () => cue?.('slide', first.x, first.z)); this.show.at(at + 0.6, () => cue?.('flip', first.x, first.z)); if (made.length > 1) this.show.at(at + 0.86, () => cue?.('slide', 0, first.z));
    return at + (made.length > 1 ? 1.2 : 0.85);
  }

  private bet(chair: number, added: number, total: number, view: View, delay: number): void {
    const { cast, cue } = this.hooks, sitter = view.sitters.get(chair), from = this.stackAt(chair), to = this.betAt(chair);
    cast?.bet?.(chair, delay, Boolean(sitter?.allIn));
    this.show.at(delay + 0.3, () => {
      const chips = this.chips.arrange(piles(added, sitter?.allIn ? 54 : 18, false), { ...from, x: from.x }, 10, 4);
      const seated = this.last?.view.sitters.get(chair); this.stand(`stack:${chair}`, seated ? this.worth(seated) : 0, chair);
      const flight = this.chips.launch({ chips, progress: 0, move: (t, chip, index, into) => { const late = smooth(Math.min(1, Math.max(0, t * 1.12 - (index % 5) * 0.012))); into.x = chip.x + (to.x - from.x) * late; into.z = chip.z + (to.z - from.z) * late; into.y = chip.y + Math.sin(late * Math.PI) * 0.006; into.spin = chip.spin + late * 0.5; } });
      cue?.('chips', to.x, to.z, Math.min(1, chips.length / 16));
      this.show.add(0, 0.42, (t) => { flight.progress = t; }, () => { this.chips.land(flight); this.amounts.delete(`bet:${chair}`); const now = this.last?.view.sitters.get(chair)?.bet || total; this.stand(`bet:${chair}`, now, chair); cue?.('chip', to.x, to.z); });
    });
  }

  private collect(bets: { chair: number; amount: number }[], view: View, delay: number): number {
    const { cast, cue } = this.hooks, pot = this.potAt(); cast?.gather?.(delay); for (const { chair, amount } of bets) this.staked.set(chair, (this.staked.get(chair) ?? 0) + amount);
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

  /**
   * A win. The page may name the winners one after another, or put their figures up a moment
   * later, so the chips are not touched until the dealer's hand is about to reach them.
   */
  private award(chairs: number[], pot: number, view: View, delay: number): number {
    if (this.due) { this.due.chairs.push(...chairs.filter((chair) => !this.due!.chairs.includes(chair))); return delay; }
    this.due = { chairs: [...chairs], pot, view, before: this.earlier ?? view, staked: new Map(this.staked), hand: this.hand, owed: new Map() };
    this.show.at(delay + 0.2, () => this.pay());
    return delay + (chairs.length > 1 ? 3.1 : 1.8);
  }
  private pay(): void {
    const { due } = this, view = this.last?.view; this.due = undefined; if (!due || !view) return;
    const { chairs, before } = due, first = this.settled, late = Boolean(first);
    // The page may have emptied the middle a moment before it named anybody; the badges then say how much there was.
    due.pot ||= chairs.reduce((sum, chair) => sum + Math.max(0, view.sitters.get(chair)?.prize ?? 0), 0);
    // A pot that has gone down on the page, but not to nothing, has another winner to come. One that has not moved is only a number left standing.
    const rest = !late && due.hand === this.hand && view.pot > 0 && view.pot < before.pot ? view.pot : 0, pot = due.pot - rest;
    const claimsOf = (winners: number[], since: View): Claim[] => winners.map((chair) => {
      const now = view.sitters.get(chair), then = due.view.sitters.get(chair), prize = now?.prize ?? then?.prize; return { ...(prize === undefined ? {} : { prize }), paid: due.staked.get(chair) ?? 0, grown: Math.max(0, ((now ?? then)?.stack ?? 0) - (since.sitters.get(chair)?.stack ?? 0)) };
    });
    const whole = [pot, ...[...view.sitters.values()].flatMap((sitter) => [sitter.stack, sitter.prize ?? 0])].every(Number.isInteger);
    let amounts: number[];
    if (first) {
      // Somebody named after the pot has gone is paid from the dealer's side; and now that every figure is up, whoever had it all keeps only their part.
      const everyone = stated(first.pot, claimsOf([...first.chairs, ...chairs], first.before)); amounts = everyone?.slice(first.chairs.length) ?? claimsOf(chairs, before).map(({ prize, grown }) => Math.max(0, prize ?? grown));
      if (everyone) first.chairs.forEach((chair, index) => { first.owed.set(chair, everyone[index]!); const won = this.won.get(chair), sitter = view.sitters.get(chair); if (!won || !sitter) return; won.amount = everyone[index]!; this.stand(`stack:${chair}`, this.worth(sitter), chair); });
      first.chairs.push(...chairs);
    } else amounts = shares(pot, claimsOf(chairs, before), whole ? 1 : 0.01);
    chairs.forEach((chair, index) => { due.owed.set(chair, amounts[index]!); first?.owed.set(chair, amounts[index]!); });
    if (!first && due.hand === this.hand && rest === 0) this.settled = due;
    if (chairs.length === 1 && !late && rest === 0) this.push(chairs[0]!, due, 'pot', LAYOUT.pot, 0.35);
    else this.split(chairs, amounts, rest, due, late);
  }

  /** Cut the pot into a pile for each winner, where everyone can see it, and only then push them out. */
  private split(chairs: number[], amounts: number[], rest: number, due: Due, late: boolean): void {
    const { cast, cue } = this.hooks, count = chairs.length, order = chairs.map((_, index) => index).sort((a, b) => this.seat(chairs[a]!).x - this.seat(chairs[b]!).x || chairs[a]! - chairs[b]!);
    let heap = late ? [] : this.chips.get('pot'); if (!heap.length && !late) heap = this.chips.heap(piles(due.pot, 64), this.potAt());
    const { cuts, left } = divide(heap.map((chip) => chip.kind), amounts), gap = Math.min(0.32, 0.92 / Math.max(1, count - 1)), across = count < 4 ? 3 : count < 6 ? 2 : 1;
    const spots = order.map((_, place) => ({ x: LAYOUT.pot.x + (place - (count - 1) / 2) * gap, z: LAYOUT.pot.z, turn: 0 })), beat = Math.min(0.55, 1.7 / count), next = Math.min(0.45, 1.3 / count), begin = 0.3, ready = begin + beat * count + 0.35;
    const waiting = new Set(heap.keys()), hold = (): void => { this.chips.set('cutting', heap.filter((_, index) => waiting.has(index))); };
    if (!late) { this.chips.set('pot', []); this.amounts.set('pot', 0); } hold(); cast?.cut?.(spots, 0, begin, beat);
    order.forEach((share, place) => {
      const chair = chairs[share]!, spot = spots[place]!, { taken, change } = cuts[share]!, counts = new Map<number, number>(), name = `share:${chair}`;
      for (const index of taken) counts.set(heap[index]!.kind, (counts.get(heap[index]!.kind) ?? 0) + 1); for (const { kind, count: more } of change) counts.set(kind, (counts.get(kind) ?? 0) + more);
      const pile = this.chips.arrange([...counts].sort((a, b) => b[0] - a[0]).map(([kind, held]) => ({ kind, count: held })), spot, 8, across), sources = new Map<number, ChipPose[]>(); for (const index of taken) sources.set(heap[index]!.kind, [...(sources.get(heap[index]!.kind) ?? []), heap[index]!]);
      // Each chip comes from where it lay in the pot; the ones the dealer adds come from under his hand.
      const from = pile.map((chip) => sources.get(chip.kind)?.shift() ?? { ...chip, x: LAYOUT.bank.x + (chip.x - spot.x) * 0.5, z: LAYOUT.bank.z + (chip.z - spot.z) * 0.5 });
      this.show.at(begin + beat * (place + 0.25), () => {
        for (const index of taken) waiting.delete(index); hold();
        const flight = this.chips.launch({ chips: pile, progress: 0, move: (t, chip, index, into) => { const start = from[index]!, p = smooth(Math.min(1, Math.max(0, t * 1.25 - (index % 10) * 0.025))); into.x = start.x + (chip.x - start.x) * p; into.z = start.z + (chip.z - start.z) * p; into.y = start.y + (chip.y - start.y) * p + Math.sin(p * Math.PI) * 0.012; into.spin = start.spin + (chip.spin - start.spin) * p; } });
        cue?.('chips', spot.x, spot.z, 0.55); this.show.add(0, Math.max(0.3, beat * 0.85), (t) => { flight.progress = t; }, () => { this.chips.land(flight); this.chips.set(name, pile); cue?.('chip', spot.x, spot.z); });
      });
      this.push(chair, due, name, spot, ready + place * next);
    });
    // What would not divide goes back to the dealer, unless that part of the pot is still to be won.
    if (rest > 0) this.show.at(ready, () => { this.chips.set('cutting', []); this.stand('pot', rest); });
    else if (left.length) this.show.at(begin + beat * 0.25, () => {
      const away = left.map((index) => heap[index]!); for (const index of left) waiting.delete(index); hold(); const { x, z } = LAYOUT.bank, flight = this.chips.launch({ chips: away, progress: 0, move: (t, chip, _, into) => { const p = smooth(t); into.x = chip.x + (x - chip.x) * p; into.z = chip.z + (z - chip.z) * p; into.y = chip.y + Math.sin(p * Math.PI) * 0.01; into.spin = chip.spin + p; } });
      this.show.add(0, 0.5, (t) => { flight.progress = t; }, () => this.chips.land(flight));
    });
  }

  /** Send a pile that is standing on the cloth over to its winner, who draws it in. */
  private push(chair: number, due: Due, name: string, from: { x: number; z: number }, delay: number): void {
    const { cast, cue } = this.hooks, to = this.stackAt(chair); cast?.push?.(chair, Math.max(0, delay - 0.3), from); cast?.win?.(chair, delay + 0.4);
    this.show.at(delay, () => {
      const chips = this.chips.get(name), trail = name === 'pot' ? 0.02 : 0.004; this.chips.set(name, []); if (name === 'pot') this.amounts.set('pot', 0); // a heap straggles, a cut pile keeps its shape
      const flight = this.chips.launch({ chips, progress: 0, move: (t, chip, index, into) => { const p = smooth(Math.min(1, Math.max(0, t * 1.2 - (index % 9) * trail))); into.x = chip.x + (to.x - from.x) * p; into.z = chip.z + (to.z - from.z) * p; into.y = chip.y + Math.sin(p * Math.PI) * 0.008; into.spin = chip.spin + p * 3; } });
      cue?.('push', from.x, from.z);
      this.show.add(0, 0.8, (t) => { flight.progress = t; }, () => {
        this.chips.land(flight); cue?.('chips', to.x, to.z, 0.8); const sitter = this.last?.view.sitters.get(chair), amount = due.owed.get(chair) ?? 0; if (!sitter) return;
        // The page counts a win beside the stack at first, and adds it in later. The chips are there either way.
        if (due.hand === this.hand && sitter.name === due.view.sitters.get(chair)?.name && sitter.stack < (due.before.sitters.get(chair)?.stack ?? 0) + amount * 0.5) this.won.set(chair, { stack: sitter.stack, amount });
        this.stand(`stack:${chair}`, this.worth(sitter), chair);
      });
    });
  }
  /** What belongs in front of a player: the page's number, and a win it has not added to it yet. */
  private worth(sitter: Sitter): number {
    const won = this.won.get(sitter.chair); if (won && won.stack !== sitter.stack) this.won.delete(sitter.chair);
    return sitter.stack + (won?.stack === sitter.stack ? won.amount : 0);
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
  /** Somebody throws their cards in: spun, pushed or spun the other way, whichever it is not twice running. */
  private fold(chair: number): void {
    const cards = this.holes.get(chair), sitter = this.last?.view.sitters.get(chair); if (sitter?.you && sitter.folded) this.threw = true; if (!cards?.length) return;
    const { show } = this, style = this.lastFold = nextFold(this.lastFold, Math.random()), { turns, bow } = FOLD[style], seat = this.seat(chair), from = reach(seat, cardsOf(chair), -0.035), facing = from.turn + (chair === 0 ? Math.PI : 0), path = { x: LAYOUT.muck.x - from.x, z: LAYOUT.muck.z - from.z }, distance = Math.hypot(path.x, path.z), push = strokeTime(style, distance), glide = glideTime(style, distance);
    this.holes.delete(chair); this.hooks.cast?.fold?.(chair, 0, style, from, LAYOUT.muck); show.at(GRAB, () => this.hooks.cue?.('slide', seat.x * 0.7, seat.z * 0.7, style === 'push' ? 0.6 : 1));
    cards.forEach((card, index) => {
      this.loose.add(card); const n = this.seed++, spread = index - (cards.length - 1) / 2, high = this.top + 0.001 + (n % 9) * 0.0006, off = { x: wander(n, 0.024), z: wander(n + 9, 0.018), turn: wander(n + 3, style === 'push' ? 0.35 : 1.1) + (style === 'push' ? 0 : spread * 0.35) }, pose = { position: new Vector3(), rotation: card.mesh.quaternion.clone() }, late = style === 'push' ? 0 : index * 0.022;
      let start: { at: Vector3; turned: Quaternion; curl: number; over: number } | undefined; const total = GRAB + push + glide + late;
      show.add(0, total, (t) => {
        start ??= { at: card.mesh.position.clone(), turned: card.mesh.quaternion.clone(), curl: card.curl.y, /* Face up, it has to be turned over on the way. */ over: new Vector3(0, 0, 1).applyQuaternion(card.mesh.quaternion).y > 0.5 ? CARD.width * 0.55 : 0 }; const seconds = t * total;
        // Drawn together under the hand, then away with it.
        const gone = slid(style, distance, seconds - GRAB - late) / distance, square = smooth((seconds - GRAB * 0.45) / (GRAB * 0.5)), apart = smooth(gone), side = bow * Math.sin(Math.PI * gone) ** 2, low = this.top + index * CARD.thickness * 1.6;
        lying(from.x + path.x * gone + (path.z / distance) * side + off.x * apart + (1 - gone) * spread * 0.004 * seat.nz, from.z + path.z * gone - (path.x / distance) * side + off.z * apart - (1 - gone) * spread * 0.004 * seat.nx, facing + (turns * Math.PI * 2 + off.turn) * gone, 0, low + (high - low) * gone + Math.sin(Math.PI * gone) * (style === 'push' ? 0.004 : 0.016), pose);
        card.mesh.position.lerpVectors(start.at, pose.position, square); card.mesh.position.y += start.over * Math.sin(Math.PI * square); card.mesh.quaternion.slerpQuaternions(start.turned, pose.rotation, square); card.curl.y = start.curl * (1 - square);
      }, () => { show.at(0.7, () => { card.remove(); this.loose.delete(card); }); });
    });
  }
  /** Cards left by somebody who has gone: taken in without a hand to throw them. */
  private muck(chair: number, delay: number): void {
    const cards = this.holes.get(chair); if (!cards?.length) return;
    this.holes.delete(chair); cards.forEach((card, index) => this.toss(card, delay + index * 0.03, LAYOUT.muck, 0.5)); this.hooks.cue?.('slide', this.seat(chair).x * 0.7, this.seat(chair).z * 0.7);
  }
  private clear(delay: number): number {
    const cards = this.everyCard().filter((card) => card.mesh.parent); this.holes.clear(); this.board = []; this.second.clear(); this.two = false; this.turnOver();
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
    let wrong = this.board.length !== view.board.length || this.second.size !== view.second.size || [...view.second.keys()].some((column) => !this.second.has(column));
    for (const sitter of view.sitters.values()) if ((this.holes.get(sitter.chair)?.length ?? 0) !== this.holding(sitter)) wrong = true;
    for (const chair of this.holes.keys()) if (!view.sitters.has(chair)) wrong = true;
    if (wrong) { this.layout(); return; }
    for (const sitter of view.sitters.values()) { this.stand(`stack:${sitter.chair}`, this.worth(sitter), sitter.chair); this.stand(`bet:${sitter.chair}`, sitter.bet, sitter.chair); }
    this.stand('pot', this.settled ? 0 : view.pot);
  }

  /** What the chips lying on the cloth add up to, pile by pile. */
  counted(): Record<string, number> { return Object.fromEntries(this.chips.names().map((name) => [name, Math.round(this.chips.get(name).reduce((sum, chip) => sum + VALUES[chip.kind]!, 0) * 100) / 100])); }

  dispose(): void { this.show.cut(); this.stock.dispose(); this.chips.dispose(); this.puck.geometry.dispose(); for (const material of this.puck.material as MeshStandardMaterial[]) { material.map?.dispose(); material.dispose(); } this.cloth.removeFromParent(); this.puck.removeFromParent(); }
}
