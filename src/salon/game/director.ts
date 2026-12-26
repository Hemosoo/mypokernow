import { CylinderGeometry, Group, Mesh, MeshStandardMaterial, CanvasTexture, Quaternion, SRGBColorSpace, Vector3, type Scene } from 'three';
import type { CardIdentity } from '../../types';
import type { Mark, TableState } from '../../adapter/pokernow/table-state';
import type { TableAction } from '../../stage/actions';
import { Follower } from '../../stage/follow';
import type { SalonManifest, Station } from '../engine/assets';
import { Card, CARD, CardStock, lying, type Pose } from '../props/cards';
import { ChipField, piles, type ChipPose } from '../props/chips';
import type { Sound } from '../audio/foley';
import { VALUES } from './chips';
import { BACK, BET, BET_AFTER, PUSH_LEAD, SHOW, TAP } from './beats';
import { clearWay, COCK, flying, GRAB, nextFold, pushing, SHORTEST, throwing, TILT, TURNS, type FoldStyle, type Push } from './folds';
import { MAT, Mats } from '../props/mats';
import { betAside, betOf, boardScale, boardSpot, cardsOf, CHAIRS, leaving, LAYOUT, shownArea, reach, shownScale, shownSpot, SNAP, snapped, stackOf, STREET, muckOf } from './seating';
import { arrives, clearing, collection, delivery, NUDGE, shoved, swept, type Clearing, type Collection, type Delivery, type Point } from './slide';
import { out, Show, smooth } from './show';
import { divide, shares, stated, type Claim } from './split';
import { happenings, viewOf, type Happening, type Sitter, type View } from './view';

/** A shuffle with the next hand already waiting for it, in seconds. */
const QUICK_MIX = 1.15;
const UP = new Vector3(0, 1, 0);
const HALF = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI);
/** What the table asks of whoever is sitting at it. Every call says how long from now the moment is. */
export interface Cast {
  /** The top card as it lies on the deck in the dealer's hand at this moment. */
  topCard(): Pose | undefined;
  /** Deal one card to each of these chairs in turn, the first after `begin`, one every `gap` seconds. */
  deal(chairs: number[], begin: number, gap: number): void;
  /** The flop: cards leave the deck after `delay` for the first of these places, are turned over there, and drawn across to the rest. */
  street(spots: Point[], delay: number): void;
  /** The turn or the river: burn one, then bring the next to its place in one movement, turning it over on the way. */
  snap(spot: Point, delay: number, burn: Point | undefined, two: boolean): void;
  /** Bring the bets in by hand, and the community cards at the end. */
  collect(plan: Collection, delay: number): void;
  clear(plan: Clearing, delay: number): void;
  /** Cut the pot into piles at these spots, one every `beat` seconds, the first after `begin`. */
  cut(spots: Point[], delay: number, begin: number, beat: number): void;
  /** Shove a pile out towards its winner from `delay` on, who then rakes it in. */
  push(chair: number, delay: number, plan: Delivery): void;
  win(chair: number, delay: number, plan: Delivery): void;
  bet(chair: number, delay: number, big: boolean): void;
  /** Take back chips that nobody called. */
  back(chair: number, delay: number): void;
  /** The hand this player would push cards with from here to there, given where their own chips stand. */
  pushes(chair: number, from: Point, to: Point, chips: readonly Point[]): Push | undefined;
  /** Take the cards lying at `from` and send them to `to`, pushed (the way `pushes` said) or thrown. */
  fold(chair: number, delay: number, style: FoldStyle, from: Point, to: Point, by?: Push): void;
  /** Turn your cards over, from where they lie to where everyone can read them. */
  show(chair: number, delay: number, from: Point, to: Point): void;
  check(chair: number, delay: number): void;
  join(chair: number): void;
  leave(chair: number): void;
  allIn(chair: number, delay: number): void;
  /** Mix the deck; `length` seconds are available for it. */
  shuffle(delay: number, length: number): void;
}
export type Cue = Sound;
export interface DirectorHooks { cast?: Partial<Cast>; cue?(name: Cue, x: number, z: number, strength?: number): void }

/** A win on its way to being paid, and what the table looked like when it was called. */
interface Due { chairs: number[]; pot: number; view: View; before: View; staked: Map<number, number>; hand: number; /** What each winner is to end up with, once it has been worked out. */ owed: Map<number, number> }

/** The table as it was, with what nobody called already back where it belongs: so that a refund is not mistaken for a win. */
const squared = (view: View, actions: TableAction[]): View => {
  const back = new Map(actions.flatMap((action) => (action.type === 'refund' ? [[action.position, action.amount] as const] : []))); if (!back.size) return view;
  return { ...view, sitters: new Map([...view.sitters].map(([chair, sitter]) => [chair, { ...sitter, stack: sitter.stack + (back.get(sitter.position) ?? 0) }])) };
};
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
  private readonly mats: Mats;
  private readonly cloth = new Group();
  private readonly holes = new Map<number, Card[]>();
  private board: Card[] = [];
  /** The second board's cards by column, when there is one. */
  private readonly second = new Map<number, Card>();
  /** Whether the cards are laid out for two boards. */
  private two = false;
  /** Your own cards are gone from the cloth once you fold, though the page still shows you what they were. */
  private threw = false;
  /** Your own cards that lie open for everybody. */
  private readonly exposed = new Set<number>();
  /** And those about to be: put down, if you were looking at them, and turned over. */
  private readonly laying = new Set<number>();
  /** Chairs whose cards have left the table without a fold: they won because everyone else folded. */
  private readonly gone = new Set<number>();
  private readonly follower = new Follower();
  /** Show time until which each player's hands are busy with what they last did, and until which hands are still being turned over and read. */
  private readonly busy = new Map<number, number>();
  private reading = 0;
  private folds: FoldStyle[] = [];
  /** Show time until which the dealer's hands are spoken for: whatever needs them next waits its turn. */
  private occupied = 0;
  /** Show time at which the last bet on its way will have arrived, and the last cards thrown in will have come to rest. */
  private staking = 0;
  private readonly loose = new Set<Card>();
  private last: { state: TableState; view: View } | undefined;
  private readonly puck: Mesh;
  private readonly seats: Station[];
  private readonly top: number;
  /** Amounts each pile was last laid out for, so nothing is rebuilt without need. */
  private readonly amounts = new Map<string, number>();
  private quiet = 0;
  private away = false;
  /** How often the table had to be put right because what was played did not end where the page is, because two readings did not follow from each other, and because it fell too far behind. */
  readonly slips = { wrong: 0, lost: 0, late: 0, /** Piles that had to be set right although everything had been played. */ piles: [] as string[] };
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
    this.stock = new CardStock(document, anisotropy); this.chips = new ChipField(document, scene, this.top, anisotropy); scene.add(this.cloth); this.mats = new Mats(document, this.cloth, this.top, anisotropy);
    this.puck = this.makePuck(document); this.puck.visible = false; scene.add(this.puck);
  }

  get view(): View | undefined { return this.last?.view; }
  /** Whether your own cards are about to be turned over for everybody. */
  get showing(): boolean { return this.laying.size > 0; }
  /** Your own cards, for as long as they are yours alone; none while you are only watching, or once they are open on the table. */
  hero(): Card[] { return this.last?.view.spectator || this.exposed.size ? [] : this.holes.get(0) ?? []; }
  /** Which hand and which street this is: it changes whenever a turn cannot be the same turn any more. */
  get moment(): string { return `${this.follower.hands}/${this.last?.view.board.length ?? 0}`; }
  /** What everybody has to be able to read, for the picture to keep sharp. */
  readable(): Mesh[] { return [...this.mats.readable(), ...this.everyCard().filter((card) => card.sharp).map((card) => card.mesh)]; }
  boardCards(): Card[] { return [...this.board, ...this.second.values()]; }
  seat(chair: number): Station { return this.seats[chair]!; }
  surface(): number { return this.top; }
  surfacePoint(x: number, z: number): Vector3 { return new Vector3(x, this.top, z); }

  /** Nobody has been watching for a while: whatever happened meanwhile is not played back. The next reading is laid out as it is. */
  lookAway(): void { this.follower.forget(); this.away = true; }
  /** A new reading of the page; undefined when there is no table to read. */
  read(state: TableState | undefined): void {
    if (!state) return;
    const next = { state, view: viewOf(state, this.last?.view.viewpoint) }, before = this.away ? undefined : this.last, actions = this.follower.read(state); this.away = false;
    // The chips of somebody who has folded lie there until the street is swept, even where the page stops writing them down.
    for (const sitter of next.view.sitters.values()) sitter.bet = Math.max(sitter.bet, this.follower.inFront(sitter.position));
    this.last = next; this.earlier = before && squared(before.view, actions);
    if (this.stock.fourColour !== next.view.fourColour) { this.stock.fourColour = next.view.fourColour; for (const card of this.everyCard()) card.repaint(); }
    if (!next.view.sitters.get(0)?.folded) this.threw = false;
    if (!before) { this.layout(); return; }
    const events = happenings(before, next, actions);
    if (events === 'reset') { this.slips.lost++; this.layout(); return; }
    // How long the dealer may take over the deck: a proper wash between hands, one riffle when the next is already being dealt, none when you are being waited for.
    this.mix = !events.some((event) => event.type === 'deal') ? 1.9 : [...next.view.sitters.values()].some((sitter) => sitter.you && sitter.deciding) ? 0 : QUICK_MIX;
    let delay = 0;
    for (const event of events) delay = this.play(event, next.view, delay);
    this.reveal(next.view);
    if (this.show.late) { this.slips.late++; this.layout(); }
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
  /** The corners of the ground kept for the cards in the middle, whether any are out or not. */
  boardArea(): Vector3[] {
    const { two } = this, w = (CARD.width * boardScale(two)) / 2, h = (CARD.height * boardScale(two)) / 2, from = boardSpot(0, 0, two), to = boardSpot(4, two ? 1 : 0, two);
    return [[from.x - w, from.z - h], [to.x + w, from.z - h], [from.x - w, to.z + h], [to.x + w, to.z + h]].map(([x, z]) => new Vector3(x, this.top, z));
  }
  /** The corners of the ground your own cards cover while they lie face down in front of you; none while they are anywhere else. */
  heroGround(): Vector3[] {
    const cards = this.hero(), wide = CARD.width / 2, high = CARD.height / 2; if (!cards.length || this.showing || cards.some((card) => !card.mesh.visible || card.mesh.position.y > this.top + 0.02)) return [];
    return cards.flatMap((_, index) => { const { x, z, turn } = this.holeAt(0, index, cards.length), c = Math.cos(turn), s = Math.sin(turn); return [[-wide, -high], [wide, -high], [wide, high], [-wide, high]].map(([dx, dz]) => new Vector3(x + dx! * c + dz! * s, this.top, z - dx! * s + dz! * c)); });
  }
  /** The middle of your cards on the cloth, and how far to each side the outer ones lie. */
  heroSpot(): { x: number; z: number; half: number } | undefined {
    const count = this.hero().length; if (!count) return undefined; const first = this.holeAt(0, 0, count), last = this.holeAt(0, count - 1, count); return { x: (first.x + last.x) / 2, z: (first.z + last.z) / 2, half: Math.abs(last.x - first.x) / 2 };
  }
  /** The corners of the mat a hand of this size lies on once it is open. */
  shownGround(chair: number, count: number): Vector3[] { const { x, z, wide, high } = shownArea(this.seat(chair), chair, count, CARD), side = wide / 2 + MAT.margin, far = high / 2 + MAT.margin; return [[-side, -far], [side, -far], [-side, far + MAT.strip], [side, far + MAT.strip]].map(([dx, dz]) => new Vector3(x + dx!, this.top, z + dz!)); }
  /** And of your own cards. */
  handArea(): Vector3[] { const at = reach(this.seat(0), cardsOf(0)); return this.last?.view.spectator ? [] : [[-0.1, -0.07], [0.14, -0.07], [-0.1, 0.07], [0.14, 0.07]].map(([x, z]) => new Vector3(at.x + x!, this.top, at.z + z!)); }

  /** Points the page's own labels can be pinned to. */
  anchor(kind: 'bet' | 'pot' | 'stack', chair = 0): Vector3 {
    if (kind === 'pot') return new Vector3(LAYOUT.pot.x, this.top + 0.135, LAYOUT.pot.z);
    const at = kind === 'bet' ? this.betAt(chair) : this.stackAt(chair), tall = Math.max(0, ...this.chips.get(`${kind}:${chair}`).map((chip) => chip.y - this.top)); return new Vector3(at.x, this.top + tall + 0.012, at.z);
  }

  /* ---- the table exactly as it is, at once ---- */
  layout(): void {
    const view = this.last?.view;
    this.show.cut(); this.due = undefined; for (const card of this.everyCard()) card.remove(); this.holes.clear(); this.board = []; this.second.clear(); this.loose.clear(); this.uncovering.clear(); this.chips.clear(); this.amounts.clear(); this.turnOver(); this.occupied = this.staking = this.reading = 0; this.busy.clear(); if (this.last) { this.vacate(this.last); this.expose(this.last); }
    if (!view) return; this.two = view.second.size > 0; this.threw = Boolean(view.sitters.get(0)?.you && view.sitters.get(0)!.folded);
    for (const sitter of view.sitters.values()) { this.dealAtOnce(sitter); this.stand(`stack:${sitter.chair}`, sitter.stack, sitter.chair); this.stand(`bet:${sitter.chair}`, sitter.bet, sitter.chair); }
    const lay = (identity: CardIdentity | undefined, index: number, row: number): Card => { const card = new Card(this.stock, this.cloth), at = boardSpot(index, row, this.two); card.open(); card.show(identity); card.turned = true; card.size(boardScale(this.two)); card.place(lying(at.x, at.z, 0, 1, this.top)); return card; };
    this.board = view.board.map((identity, index) => lay(identity, index, 0)); for (const [column, identity] of view.second) this.second.set(column, lay(identity, column, 1));
    this.stand('pot', view.pot); this.placePuck(view.button);
  }
  private turnOver(): void { this.hand++; this.settled = undefined; this.staked.clear(); this.won.clear(); this.exposed.clear(); this.laying.clear(); this.gone.clear(); }
  /** Coming back to a table where hands are already open: yours is too, if it is still in and the others' are. */
  private expose({ state, view }: { state: TableState; view: View }): void {
    const you = view.spectator ? undefined : view.sitters.get(0); if (!you || you.folded || this.gone.has(0)) return; const open = you.hand.length > 0 && [...view.sitters.values()].some((sitter) => !sitter.you && !sitter.folded && sitter.hand.some(Boolean)) && (you.winner || ![...view.sitters.values()].some((sitter) => sitter.winner) || !state.showing);
    you.hand.forEach((_, index) => { if (open || state.showing?.[index]) this.exposed.add(index); });
  }
  /** Coming back when somebody has just won because everyone else folded: their cards have gone by now, unless they lie open. */
  private vacate({ state, view }: { state: TableState; view: View }): void {
    const sitters = [...view.sitters.values()], winners = sitters.filter((sitter) => sitter.winner), [one] = winners; if (!one || winners.length > 1 || !sitters.every((sitter) => sitter === one || sitter.folded || !sitter.hand.length)) return;
    if (one.you ? state.showing && !state.showing.every(Boolean) : !one.hand.some(Boolean)) this.gone.add(one.chair);
  }
  /** How many cards should be lying in front of somebody. None once they have folded, even if they show them after all. */
  private holding(sitter: Sitter): number { return this.gone.has(sitter.chair) || (sitter.folded && (!sitter.you || this.threw)) ? 0 : sitter.hand.length; }
  private dealAtOnce(sitter: Sitter): void {
    if (!this.holding(sitter)) return;
    const open = sitter.hand.map((identity, index) => (sitter.you ? this.exposed.has(index) : Boolean(identity))), shown = open.some(Boolean);
    this.holes.set(sitter.chair, sitter.hand.map((identity, index) => { const card = new Card(this.stock, this.cloth); if (open[index]) card.open(); card.show(identity); card.turned = open[index]!; this.rest(card, sitter.chair, index, sitter.hand.length, shown); return card; }));
  }
  private rest(card: Card, chair: number, index: number, count: number, open: boolean): void { const y = this.top + index * CARD.thickness * 1.6; if (open) { const at = shownSpot(this.seat(chair), chair, index, count); card.size(shownScale(count, chair)); card.place(lying(at.x, at.z, 0, card.turned ? 1 : 0, y + MAT.high)); } else { const at = this.holeAt(chair, index, count); card.place(lying(at.x, at.z, at.turn, 0, y)); } }

  /** Lay out a named pile for an amount, only when the amount is new. */
  private stand(name: string, amount: number, chair = 0): void {
    if (this.amounts.get(name) === amount) return;
    this.amounts.set(name, amount);
    if (amount <= 0) { this.chips.set(name, []); return; }
    if (name === 'pot') this.chips.set(name, this.chips.heap(piles(amount, 64), this.potAt()));
    else if (name.startsWith('bet')) this.chips.set(name, this.chips.arrange(piles(amount, 26, false), this.betAt(chair), 9, 4));
    else this.chips.set(name, this.chips.arrange(piles(amount, 54), this.stackAt(chair), 14, chair < 2 ? 3 : 4));
  }

  /* ---- things happening ---- */
  private play(event: Happening, view: View, delay: number): number {
    const { cast } = this.hooks, show = this.show;
    switch (event.type) {
      case 'join': cast?.join?.(event.chair); this.stand(`stack:${event.chair}`, view.sitters.get(event.chair)?.stack ?? 0, event.chair); return delay;
      // What they had bet stays in until the street is over.
      case 'leave': cast?.leave?.(event.chair); this.muck(event.chair, delay); this.stand(`stack:${event.chair}`, 0); return delay;
      case 'button': show.at(delay, () => this.slidePuck(event.chair)); return delay;
      case 'check': return this.check(event.chair, event.sure, view, delay);
      case 'fold': { const at = this.free(event.chair, delay); this.hold(event.chair, at, 0.9); show.at(at, () => this.fold(event.chair)); return delay + 0.15; }
      case 'bet': { const at = this.free(event.chair, delay); this.hold(event.chair, at, BET_AFTER + BET + 0.18); this.bet(event.chair, event.added, event.total, view, at); return delay + 0.1; }
      case 'ante': return this.ante(event.bets, delay);
      case 'refund': return this.refund(event.chair, event.amount, event.left, delay);
      case 'collect': return this.dealer(delay, (at) => this.collect(event.bets, view, at), true);
      case 'deal': if (this.settled) this.turnOver(); return this.dealer(delay, (at) => this.deal(event.chairs, event.each, view, at));
      case 'board': return this.dealer(delay, (at) => this.street(Array.from({ length: event.to - event.from }, (_, index) => event.from + index), 0, view, at), true);
      case 'second': return this.dealer(delay, (at) => this.street(event.columns, 1, view, at), true);
      case 'show': return this.gone.has(event.chair) ? delay : this.showdown(event.chair, event.cards, view, delay);
      case 'award': return this.dealer(delay, (at) => { const done = this.award(event.chairs, event.amount, view, at); if (event.muck !== undefined) this.giveUp(event.muck, at); return done; }, true);
      case 'clear': return this.dealer(delay, (at) => this.clear(at), true);
      case 'all-in': cast?.allIn?.(event.chair, delay); return delay;
      case 'turn': return delay;
    }
  }

  /** Something only the dealer can do: it starts when their hands are free, and they are not free again until it is done. */
  private dealer(delay: number, act: (at: number) => number, patient = false): number { const { now } = this.show, done = act(Math.max(delay, this.occupied - now, ...(patient ? [this.staking - now, this.reading - now] : []))); this.occupied = now + done; return done; }
  /** When somebody's hands are free for what they do next, and keeping them for it. A dealer who is patient also waits for the last of these. */
  /** Whether somebody still has something to do or to get here: cards, a bet, a gesture, the pot. */
  engaged(chair: number): boolean { return Boolean(this.holes.get(chair)?.length || this.chips.get(`bet:${chair}`).length || (this.busy.get(chair) ?? 0) > this.show.now || (this.due && !this.show.idle)); }
  private free(chair: number, delay: number): number { return Math.max(delay, (this.busy.get(chair) ?? 0) - this.show.now); }
  private hold(chair: number, at: number, length: number): void { const until = this.show.now + at + length; this.busy.set(chair, until); this.staking = Math.max(this.staking, until - 0.18); }

  /** Two taps on the cloth. While the page has only stopped their clock, it waits a blink, in case it is about to show a bet or a fold instead. */
  private check(chair: number, sure: boolean, view: View, delay: number): number {
    const { cast, cue } = this.hooks, at = this.free(chair, delay + (sure ? 0 : 0.16)), then = view.sitters.get(chair)!; this.hold(chair, at, TAP.length);
    this.show.at(at, () => {
      const now = this.last?.view.sitters.get(chair); if (!sure && (!now || now.folded || now.bet > then.bet || now.stack < then.stack || this.last?.state.paused)) return;
      cast?.check?.(chair, 0); const { x, z } = this.seat(chair); for (const [tap, loud] of TAP.taps) this.show.at(tap, () => cue?.('tap', x, z, loud));
    });
    return delay + 0.12;
  }
  /** Antes are tossed straight in, by everybody at once. */
  private ante(bets: { chair: number; amount: number }[], delay: number): number {
    const { cast, cue } = this.hooks, to = this.potAt(); let last = delay;
    bets.forEach(({ chair, amount }, index) => {
      const at = this.free(chair, delay + index * 0.05), from = this.stackAt(chair); cast?.bet?.(chair, at, false); this.hold(chair, at, 0.94); this.staked.set(chair, (this.staked.get(chair) ?? 0) + amount); last = Math.max(last, at);
      this.show.at(at + BET_AFTER, () => {
        const seated = this.last?.view.sitters.get(chair); if (seated) this.stand(`stack:${chair}`, this.worth(seated), chair);
        const chips = this.chips.arrange(piles(amount, 8, false), from, 8, 2), flight = this.chips.launch({ chips, progress: 0, move: (t, chip, i, into) => { const p = out(t), a = (i + index) * 2.4; into.x = chip.x + (to.x + Math.cos(a) * 0.05 - chip.x) * p; into.z = chip.z + (to.z + Math.sin(a) * 0.03 - chip.z) * p; into.y = chip.y; into.spin = chip.spin + p * 2; } });
        this.show.add(0, 0.62, (t) => { flight.progress = t; }, () => { this.chips.land(flight); if (index === bets.length - 1) this.stand('pot', this.last?.view.pot ?? 0); cue?.('chip', to.x, to.z, 0.6); });
      });
    });
    this.staking = Math.max(this.staking, this.show.now + last + BET_AFTER + 0.62); return delay + 0.4;
  }
  /** What nobody called goes back: the pile is cut, and its owner draws the rest in again. */
  private refund(chair: number, amount: number, left: number, delay: number): number {
    const { cast, cue } = this.hooks, at = Math.max(this.free(chair, delay), this.staking - this.show.now), from = this.betAt(chair), to = this.stackAt(chair); cast?.back?.(chair, at); this.hold(chair, at, BACK.reach + BACK.draw + 0.18);
    this.show.at(at + BACK.reach, () => {
      this.stand(`bet:${chair}`, left, chair); const chips = this.chips.arrange(piles(amount, 26, false), from, 9, 4), flight = this.chips.launch({ chips, progress: 0, move: (t, chip, index, into) => { const p = smooth(t); into.x = chip.x + (to.x - from.x) * p; into.z = chip.z + (to.z - from.z) * p; into.y = chip.y; into.spin = chip.spin + p * 0.3 * ((index % 3) - 1); } }); cue?.('chips', from.x, from.z, 0.5);
      this.show.add(0, BACK.draw, (t) => { flight.progress = t; }, () => { this.chips.land(flight); const seated = this.last?.view.sitters.get(chair); if (seated) this.stand(`stack:${chair}`, this.worth(seated), chair); cue?.('chip', to.x, to.z); });
    });
    return at + BACK.reach + BACK.draw * 0.6;
  }

  private carry(card: Card, from: { x: number; z: number; turn: number; flip: number; y?: number }, to: { x: number; z: number; turn: number; flip: number; y?: number }, delay: number, length: number, lift: number, spins: number, done?: () => void, ease = out, off?: (pose: Pose) => void): void {
    const pose = { position: card.mesh.position.clone(), rotation: card.mesh.quaternion.clone() };
    this.show.add(delay, length, (t) => {
      const p = ease(t), y = (from.y ?? this.top) + ((to.y ?? this.top) - (from.y ?? this.top)) * p + Math.sin(Math.min(1, t * 1.08) * Math.PI) * lift;
      card.mesh.visible = true; lying(from.x + (to.x - from.x) * p, from.z + (to.z - from.z) * p, from.turn + (to.turn - from.turn + spins * Math.PI * 2) * p, from.flip + (to.flip - from.flip) * smooth(t), y, pose); off?.(pose); card.place(pose);
    }, done);
  }
  /**
   * A card taken from the deck starts exactly as the top one lies in the dealer's hand, and
   * slides off flat: it keeps that height and tilt until it has cleared the deck, and only
   * then joins the way it is going.
   */
  private offDeck(): (pose: Pose) => void {
    let top: Pose | undefined, apart: Vector3 | undefined; const first = new Vector3(), before = new Quaternion();
    return (pose) => {
      if (!apart) { top = this.hooks.cast?.topCard?.(); first.copy(pose.position); apart = top ? top.position.clone().sub(pose.position) : new Vector3(); /* A back looks the same either way up: whichever needs no half turn. */ if (top && Math.abs(top.rotation.dot(pose.rotation)) < Math.abs(before.copy(top.rotation).multiply(HALF).dot(pose.rotation))) top.rotation.multiply(HALF); }
      if (!top) return; const gone = Math.hypot(pose.position.x - first.x, pose.position.z - first.z), left = leaving(gone); if (left <= 0) return;
      pose.position.addScaledVector(apart, left); before.copy(top.rotation); pose.rotation.slerp(before, left);
    };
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
      this.carry(card, { ...LAYOUT.deck, turn: 0.25, flip: 0, y: this.top + 0.075 }, { ...to, flip: 0, y: this.top + index * CARD.thickness * 1.6 }, at, 0.46, 0.012, chair % 2 ? 1 : -1, undefined, out, this.offDeck());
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
  /** The flop comes off the deck together; anything later comes one card at a time, however many the page puts down at once. */
  private street(columns: number[], row: number, view: View, delay: number): number {
    const { cast, cue } = this.hooks, room = this.arrange(this.two || view.second.size > 0, delay), stale = row ? columns.flatMap((column) => this.second.get(column) ?? []) : this.board.splice(columns[0]!), scale = boardScale(this.two), { two } = this;
    for (const card of stale) card.remove();
    // What would have come, once somebody has won: only for the curious, so it is dealt out quickly.
    const idle = Boolean(this.due || this.settled);
    const made = columns.map((column) => { const card = new Card(this.stock, this.cloth); card.mesh.visible = false; card.open(); card.show(row ? view.second.get(column) : view.board[column]); if (row) this.second.set(column, card); else this.board[column] = card; return card; }), spots = columns.map((column) => boardSpot(column, row, two));
    const burnt = (start: number, length: number, ease = out): Point => { const burn = new Card(this.stock, this.cloth), to = { x: LAYOUT.burn.x + wander(this.seed++, 0.004), z: LAYOUT.burn.z }; burn.mesh.visible = false; this.loose.add(burn); this.carry(burn, { ...LAYOUT.deck, turn: 0, flip: 0, y: this.top + 0.05 }, { ...to, turn: wander(this.seed, 0.1), flip: 0, y: this.top + columns[0]! * 0.0008 }, start, length, 0.008, 0, undefined, ease, this.offDeck()); return to; };
    if (idle) {
      cast?.snap?.(spots[0]!, delay + room, undefined, two); const at = delay + room + SNAP.take;
      made.forEach((card, i) => { const home = spots[i]!, start = at + i * 0.09; this.show.add(start, SNAP.bring, (t) => card.size(1.05 + (scale - 1.05) * smooth(t))); this.carry(card, { ...LAYOUT.deck, turn: 0.25, flip: 0, y: this.top + 0.055 }, { ...home, turn: wander(this.seed + i, 0.012), flip: 1 }, start, SNAP.bring, 0.03, 0, () => { card.turned = true; }, out, this.offDeck()); this.show.at(start + SNAP.bring * 0.7, () => cue?.('flip', home.x, home.z, 0.6)); });
      return at + made.length * 0.09 + SNAP.bring;
    }
    if (made.length < 3) {
      let at = delay + room + SNAP.take;
      made.forEach((card, i) => {
        const home = spots[i]!, burn = row === 0 ? burnt(at, SNAP.burn, smooth) : undefined, start = at + (burn ? SNAP.burn + SNAP.back : 0), from = LAYOUT.deck, tilt = wander(this.seed + i, 0.01), pose = { position: card.mesh.position.clone(), rotation: card.mesh.quaternion.clone() }, off = this.offDeck(); cast?.snap?.(home, at, burn, two);
        this.show.add(start, SNAP.bring, (t) => {
          const { along, high, turned } = snapped(t); card.mesh.visible = true; card.size(1.05 + (scale - 1.05) * along);
          lying(from.x + (home.x - from.x) * along, from.z + (home.z - from.z) * along, 0.25 * (1 - along) + tilt * along, 2 - turned, this.top + 0.055 * (1 - along) + high, pose); off(pose); card.place(pose);
        }, () => { card.turned = true; });
        this.show.at(start, () => cue?.('slide', from.x, from.z, 0.8)); this.show.at(start + SNAP.bring * 0.7, () => cue?.('flip', home.x, home.z)); at = start + SNAP.bring + 0.34;
      });
      return at - 0.1;
    }
    let at = delay + room + 0.32;
    // Burn one, once a street: straight off the deck and aside.
    if (row === 0) { burnt(at - 0.16, 0.3); at += 0.06; }
    const first = spots[0]!, deck = { ...LAYOUT.deck, turn: 0, flip: 0, y: this.top + 0.02 }; cast?.street?.(spots, at);
    made.forEach((card, i) => {
      const y = this.top + i * CARD.thickness * 1.5, home = spots[i]!, start = at + i * 0.015;
      this.show.add(start, STREET.bring, (t) => card.size(1.2 + (scale - 1.2) * smooth(t))); this.carry(card, deck, { ...first, turn: 0, flip: 0, y }, start, STREET.bring, 0.02, 0, undefined, smooth, this.offDeck());
      // Turned over together, then drawn across into their places.
      this.carry(card, { ...first, turn: 0, flip: 0, y }, { ...first, turn: 0, flip: 1, y: this.top + (made.length - 1 - i) * CARD.thickness * 1.5 }, at + STREET.turn, STREET.over, 0.014, 0, home.x === first.x ? () => { card.turned = true; } : undefined);
      if (home.x !== first.x) this.carry(card, { ...first, turn: 0, flip: 1, y: this.top + (made.length - 1 - i) * CARD.thickness * 1.5 }, { ...home, turn: wander(this.seed + i, 0.012), flip: 1 }, at + STREET.spread, STREET.across, 0.0, 0, () => { card.turned = true; }, smooth);
    });
    this.show.at(at + 0.05, () => cue?.('slide', first.x, first.z)); this.show.at(at + 0.6, () => cue?.('flip', first.x, first.z)); this.show.at(at + 0.86, () => cue?.('slide', 0, first.z));
    return at + 1.2;
  }

  private bet(chair: number, added: number, total: number, view: View, delay: number): void {
    const { cast, cue } = this.hooks, sitter = view.sitters.get(chair), from = this.stackAt(chair), to = this.betAt(chair);
    cast?.bet?.(chair, delay, Boolean(sitter?.allIn)); this.staking = Math.max(this.staking, this.show.now + delay + BET_AFTER + BET);
    this.show.at(delay + BET_AFTER - 0.02, () => {
      const chips = this.chips.arrange(piles(added, sitter?.allIn ? 54 : 18, false), { ...from, x: from.x }, 10, 4);
      const seated = this.last?.view.sitters.get(chair); this.stand(`stack:${chair}`, seated ? this.worth(seated) : 0, chair);
      // They leave with the hand and stop with it.
      const flight = this.chips.launch({ chips, progress: 0, move: (t, chip, index, into) => { const p = smooth(t); into.x = chip.x + (to.x - from.x) * p; into.z = chip.z + (to.z - from.z) * p; into.y = chip.y; into.spin = chip.spin + p * 0.3 * ((index % 3) - 1); } });
      cue?.('chips', to.x, to.z, Math.min(1, chips.length / 16));
      this.show.add(0, BET, (t) => { flight.progress = t; }, () => { this.chips.land(flight); this.amounts.delete(`bet:${chair}`); const now = this.last?.view.sitters.get(chair)?.bet || total; this.stand(`bet:${chair}`, now, chair); cue?.('chip', to.x, to.z); });
    });
  }

  /** Whether there is a board on the cloth, for anything that has to go round it. */
  private get ground(): 'none' | 'one' | 'two' { return this.boardCards().length ? (this.two ? 'two' : 'one') : 'none'; }
  /** Bets come in under hands: shoved forward by whoever is out of the dealer's reach, and swept into the pot. */
  private collect(bets: { chair: number; amount: number }[], view: View, delay: number): number {
    const { cast, cue } = this.hooks, pot = this.potAt(), plan = collection(bets.map(({ chair }) => ({ chair, ...this.betAt(chair) })), this.ground), whole = plan.begin + plan.length; cast?.collect?.(plan, delay); for (const { chair, amount } of bets) this.staked.set(chair, (this.staked.get(chair) ?? 0) + amount);
    for (const { chair, amount } of bets) {
      const nudge = plan.nudges.get(chair), stroke = plan.strokes.find(({ marks }) => marks.has(chair))!, from = this.betAt(chair), mark = stroke.marks.get(chair)!, met = nudge ? nudge.track.at(nudge.track.length) : from;
      this.show.at(delay, () => {
        const standing = this.chips.get(`bet:${chair}`), chips = standing.length ? standing : this.chips.arrange(piles(amount, 26, false), from, 9, 4); this.stand(`bet:${chair}`, 0);
        const flight = this.chips.launch({ chips, progress: 0, move: (t, chip, index, into) => {
          const seconds = t * whole, gone = swept(plan, stroke, seconds), own = nudge && gone <= mark ? nudge.track.at(shoved(nudge.slide, seconds - NUDGE.reach)) : met; let { x, z } = own, k = 0;
          if (gone > mark) { ({ x, z } = stroke.track.at(gone)); k = smooth((gone - mark) / Math.max(0.05, stroke.track.length - mark)); }
          // Neat piles where they were bet; toppled and mixed by the time they are in.
          const a = index * 2.4, mix = k * 0.9; into.x = x + (chip.x - from.x) * (1 - mix) + Math.cos(a) * 0.055 * mix; into.z = z + (chip.z - from.z) * (1 - mix) + Math.sin(a) * 0.032 * mix; into.y = this.top + (chip.y - this.top) * (1 - k * 0.6); into.spin = chip.spin + k * (1 + (index % 4));
        } });
        this.show.add(0, whole, (t) => { flight.progress = t; }, () => this.chips.land(flight));
      });
      if (nudge) this.show.at(delay + NUDGE.reach, () => cue?.('chips', from.x, from.z, 0.4));
    }
    this.show.at(delay + plan.begin + 0.12, () => cue?.('sweep', 0, pot.z, Math.min(1, bets.length / 5)));
    this.show.at(delay + whole, () => { cue?.('chips', pot.x, pot.z, 0.6); this.stand('pot', this.last?.view.pot || view.pot || bets.reduce((sum, bet) => sum + bet.amount, 0) + (this.amounts.get('pot') ?? 0)); });
    return delay + whole + 0.1;
  }

  /**
   * A win. The page may name the winners one after another, or put their figures up a moment
   * later, so the chips are not touched until the dealer's hand is about to reach them.
   */
  private award(chairs: number[], pot: number, view: View, delay: number): number {
    if (this.due) { this.due.chairs.push(...chairs.filter((chair) => !this.due!.chairs.includes(chair))); return delay; }
    this.due = { chairs: [...chairs], pot, view, before: this.earlier ?? view, staked: new Map(this.staked), hand: this.hand, owed: new Map() };
    this.show.at(delay + 0.2, () => this.pay());
    return delay + (chairs.length > 1 ? 3.7 : 2.4);
  }
  /** Nobody is left to show anything to: the winner's cards go while the pot is on its way, so that the next hand need not wait for them. */
  private giveUp(chair: number, delay: number): void { const { hand } = this, at = this.free(chair, delay); this.gone.add(chair); this.hold(chair, at, 0.9); this.show.at(at, () => { if (this.hand === hand) this.fold(chair); }); }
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
    // Nobody rakes in nothing: whoever the page says won no chips at all is not pushed any.
    const some = amounts.some((amount) => amount > 0), paid = some ? chairs.filter((_, index) => amounts[index]! > 0) : chairs, parts = some ? amounts.filter((amount) => amount > 0) : amounts;
    if (paid.length === 1 && !late && rest === 0) this.push(paid[0]!, due, 'pot', LAYOUT.pot, PUSH_LEAD);
    else this.split(paid, parts, rest, due, late);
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

  /** Send a pile that is standing on the cloth over to its winner: the dealer shoves it out, and they rake it in. */
  private push(chair: number, due: Due, name: string, from: Point, delay: number): void {
    const { cast, cue } = this.hooks, to = this.stackAt(chair), meet = reach(this.seat(chair), betOf(chair) - 0.03, (betAside(chair) + stackOf(chair).right) / 2), plan = delivery(chair, from, meet, to, this.ground), there = arrives(plan), whole = there + plan.drawing; cast?.push?.(chair, delay, plan); cast?.win?.(chair, delay, plan);
    this.show.at(delay, () => {
      const chips = this.chips.get(name), loose = name === 'pot' ? 0.45 : 0.15; this.chips.set(name, []); if (name === 'pot') this.amounts.set('pot', 0); // a heap closes up under a hand, a cut pile keeps its shape
      const flight = this.chips.launch({ chips, progress: 0, move: (t, chip, index, into) => {
        const seconds = t * whole, gone = shoved(plan.slide, seconds), drawn = smooth((seconds - there) / plan.drawing), at = drawn > 0 ? plan.draw.at(plan.draw.length * drawn) : plan.out.at(gone), close = 1 - loose * smooth(gone / 0.16);
        into.x = at.x + (chip.x - from.x) * close; into.z = at.z + (chip.z - from.z) * close; into.spin = chip.spin + (gone + drawn) * ((index % 5) - 2) * 0.6;
      } });
      cue?.('push', from.x, from.z); this.show.at(there + 0.05, () => cue?.('sweep', meet.x, meet.z, 0.4));
      this.show.add(0, whole, (t) => { flight.progress = t; }, () => {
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

  /**
   * Somebody turns their cards over, all of them or some. Nothing on them can be read until they
   * have. Hands are turned one after another, once the board is out, and nothing is paid until
   * everybody has had a moment to read them.
   */
  private showdown(chair: number, which: number[], view: View, delay: number): number {
    const sitter = view.sitters.get(chair); if (!sitter) return delay; let cards = this.holes.get(chair) ?? [], back = false; const own = chair === 0 && sitter.you;
    if (own) { which = which.filter((index) => !this.exposed.has(index) && !this.laying.has(index)); for (const index of which) this.laying.add(index); }
    // A hand that had already been thrown away is fetched back out of the discards.
    if (cards.length !== sitter.hand.length) { for (const card of cards) card.remove(); back = true; cards = sitter.hand.map((identity) => { const card = new Card(this.stock, this.cloth); card.show(identity); card.mesh.visible = false; card.place(lying(LAYOUT.muck.x, LAYOUT.muck.z, 0, 0, this.top)); return card; }); this.holes.set(chair, cards); }
    const count = cards.length, turning = which.filter((index) => cards[index] && !cards[index]!.turned); if (!turning.length) return delay;
    // Yours may still be up in your hands.
    const { now } = this.show, up = own && cards.some((card) => card.mesh.position.y > this.top + 0.03) ? 0.3 : 0, at = Math.max(this.free(chair, delay), this.occupied - now, this.staking - now, up), y = (index: number): number => this.top + MAT.high + index * CARD.thickness * 1.6, whole = SHOW.grab + SHOW.turn, middle = (at: (index: number) => Point): Point => { const all = cards.map((_, index) => at(index)); return { x: all.reduce((sum, { x }) => sum + x, 0) / count, z: all.reduce((sum, { z }) => sum + z, 0) / count }; };
    const ends = cards.map((_, index) => shownSpot(this.seat(chair), chair, index, count)), scale = shownScale(count, chair); this.hooks.cast?.show?.(chair, at, back ? middle((index) => ends[index]!) : middle((index) => this.holeAt(chair, index, count)), middle((index) => ends[index]!)); this.hold(chair, at, whole + 0.14); this.reading = Math.max(this.reading, now + at + whole + SHOW.read);
    const { hand } = this; if (own) this.show.at(at + SHOW.grab, () => { if (this.hand === hand) for (const index of which) { this.exposed.add(index); this.laying.delete(index); } });
    cards.forEach((card, index) => {
      const over = turning.includes(index), end = ends[index]!, face = over || card.turned, start = this.holeAt(chair, index, count); let from: { x: number; y: number; z: number; turned: Quaternion; size: number; laid: boolean } | undefined; if (over) this.show.at(at, () => card.open());
      this.show.add(at + SHOW.grab, SHOW.turn, (t) => {
        from ??= { x: card.mesh.position.x, y: card.mesh.position.y, z: card.mesh.position.z, turned: card.mesh.quaternion.clone(), size: card.scale, laid: card.mesh.position.y < this.top + 0.02 && !back }; const p = smooth(t); card.mesh.visible = true; card.curl.y *= 1 - p; card.size(from.size + (scale - from.size) * p);
        // From the cloth it is rolled over its long side; from your hand, or from the discards, it is laid down open.
        const pose = lying(end.x, end.z, 0, face ? 1 : 0, y(index)); if (over && from.laid) lying(end.x, end.z, start.turn * (1 - p) + 0, 2 - p, y(index), pose); else pose.rotation.slerpQuaternions(from.turned, pose.rotation.clone(), p);
        pose.position.x = from.x + (end.x - from.x) * p; pose.position.z = from.z + (end.z - from.z) * p; pose.position.y = from.y + (pose.position.y - from.y) * p + Math.sin(Math.PI * Math.min(1, t * 1.08)) * (over ? 0.045 : 0.006); card.place(pose);
      }, () => { card.turned = face; card.curl.y = 0; card.glow = face ? 0.16 : 0; });
    });
    this.show.at(at + SHOW.grab * 0.6, () => { this.uncovering.add(chair); }); this.show.at(at + whole + 0.02, () => { this.uncovering.delete(chair); });
    this.show.at(at + SHOW.grab + SHOW.turn * 0.75, () => this.hooks.cue?.('flip', this.seat(chair).x, this.seat(chair).z)); return at + SHOW.stagger;
  }
  /** Whether everybody at the table has seen this player's cards. */
  opened(chair: number): boolean { const cards = this.holes.get(chair), sitter = this.last?.view.sitters.get(chair), hand = sitter?.hand; return !cards?.length || Boolean(sitter?.folded) || this.gone.has(chair) || cards.every((card, index) => card.turned || !hand?.[index]) || this.show.idle; }
  /** Whether the cards in the middle are the ones the page is already talking about. */
  told(): boolean { const view = this.last?.view; return !view || this.show.idle || (this.boardCards().length === view.board.length + view.second.size && this.boardCards().every((card) => card.turned) && [...this.holes.keys()].every((chair) => (chair === 0 && !view.spectator) || !view.sitters.get(chair)?.hand.some(Boolean) || this.opened(chair))); }
  /** And whether every hand that is shown has been turned over by now, yours too: until then nobody can know who has won. */
  revealed(): boolean { return this.show.idle || (this.told() && !this.laying.size && !this.uncovering.size); }
  /** Whether this player's cards are no longer on the table, though the hand is not over: whatever the page still shows of them belongs to their plate. */
  left(chair: number): boolean { return this.gone.has(chair) || Boolean(this.last?.view.sitters.get(chair)?.folded); }
  /** Whether you have shown everyone a hand of yours that has left the table. */
  shared(): boolean { return Boolean(this.last?.view.sitters.get(0)?.you && this.left(0) && this.last.state.showing?.some(Boolean)); }

  private toss(card: Card, delay: number, to: Point, length: number): void {
    const start = card.mesh.position.clone(), turned = card.mesh.quaternion.clone(), n = this.seed++, target = { position: new Vector3(), rotation: card.mesh.quaternion.clone() }, large = card.scale;
    // Nobody has thrown these: they keep the way they lie, and slide.
    const long = new Vector3(0, 1, 0).applyQuaternion(turned); lying(to.x + wander(n, 0.022), to.z + wander(n + 9, 0.016), Math.atan2(-long.x, -long.z) + wander(n + 3, 0.12), 0, this.top + 0.001 + (n % 9) * 0.0006, target);
    card.curl.x = card.curl.y = 0; this.loose.add(card);
    this.show.add(delay, length, (t) => { const p = out(t); card.size(large + (1 - large) * p); card.mesh.position.lerpVectors(start, target.position, p); card.mesh.position.y += Math.sin(p * Math.PI) * 0.014; card.mesh.quaternion.slerpQuaternions(turned, target.rotation, p); }, () => { this.show.at(0.7, () => { card.remove(); this.loose.delete(card); }); });
  }
  /** What cards sliding to the discards would run into. */
  private clutter(chair: number): (Point & { r: number })[] {
    const things: (Point & { r: number })[] = [{ ...LAYOUT.deck, r: 0.06 }]; if (this.chips.get('pot').length) things.push({ ...LAYOUT.pot, r: 0.15 });
    for (const other of this.last?.view.sitters.keys() ?? []) { if (this.chips.get(`bet:${other}`).length) things.push({ ...this.betAt(other), r: 0.05 }); if (other !== chair && this.holes.get(other)?.length) things.push({ ...reach(this.seat(other), cardsOf(other), -0.035), r: 0.085 }); } return things;
  }
  /** Somebody gives their cards up: pushed where there is room to slide, past what lies on the table (`ground` is the board), or picked up and thrown. */
  private fold(chair: number, cards = this.holes.get(chair), ground = this.ground): void {
    const sitter = this.last?.view.sitters.get(chair); if (sitter?.you && sitter.folded) this.threw = true; if (!cards?.length) return;
    const { show } = this, count = cards.length, seat = this.seat(chair), from = { x: cards.reduce((sum, card) => sum + card.mesh.position.x, 0) / count, z: cards.reduce((sum, card) => sum + card.mesh.position.z, 0) / count }, to = muckOf(chair), own = this.chips.get(`stack:${chair}`), by = this.hooks.cast?.pushes?.(chair, from, to, own), room = by?.room ?? Infinity, style = nextFold(this.folds, Math.random(), room >= SHORTEST && clearWay(from, to, ground, this.clutter(chair))); this.folds = [style, ...this.folds.slice(0, 1)];
    const facing = this.holeAt(chair, 0, 1).turn, path = { x: to.x - from.x, z: to.z - from.z }, distance = Math.hypot(path.x, path.z), slide = pushing(distance, room), plan = throwing(distance), push = style === 'push', total = GRAB + (push ? slide.push + slide.glide : plan.total), turns = push ? 0 : (TURNS + wander(this.seed, 0.3)) * Math.PI * 2, ahead = new Vector3(-seat.nx, 0, -seat.nz), pitch = new Vector3().crossVectors(ahead, UP), tipped = new Quaternion();
    if (this.holes.get(chair) === cards) this.holes.delete(chair); this.hooks.cast?.fold?.(chair, 0, style, from, to, by); show.at(push ? GRAB : GRAB + plan.leave - 0.05, () => this.hooks.cue?.('slide', seat.x * 0.7, seat.z * 0.7, push ? 0.6 : 1)); if (!push) show.at(GRAB + plan.leave + plan.air, () => this.hooks.cue?.('slide', to.x, to.z, 0.5));
    cards.forEach((card, index) => {
      this.loose.add(card); const n = this.seed++, spread = index - (count - 1) / 2, rest = this.top + 0.001 + (n % 9) * 0.0006, low = this.top + index * CARD.thickness * 1.6, off = { x: wander(n, 0.026), z: wander(n + 9, 0.02), turn: push ? wander(n + 3, 0.12) : wander(n + 3, 0.5) + spread * 0.5 }, pose = { position: new Vector3(), rotation: card.mesh.quaternion.clone() };
      let start: { at: Vector3; turned: Quaternion; curl: number; size: number; over: number } | undefined;
      show.add(0, total, (t) => {
        start ??= { at: card.mesh.position.clone(), turned: card.mesh.quaternion.clone(), curl: card.curl.y, size: card.scale, /* Face up, it has to be turned over on the way. */ over: new Vector3(0, 0, 1).applyQuaternion(card.mesh.quaternion).y > 0.5 ? CARD.width * 0.55 : 0 }; const seconds = t * total - GRAB;
        // Drawn together under the hand, then away with it; once let go they drift apart.
        const square = smooth((seconds + GRAB * 0.6) / (GRAB * 0.55)), { along, high, wrist, tilt, turned } = push ? { along: shoved(slide, seconds), high: 0, wrist: 0, tilt: 0, turned: 0 } : flying(plan, seconds), gone = along / distance, apart = push ? smooth(gone) : turned;
        lying(from.x + path.x * gone + off.x * apart + (1 - apart) * spread * 0.004 * seat.nz, from.z + path.z * gone + off.z * apart - (1 - apart) * spread * 0.004 * seat.nx, facing + COCK * wrist * (1 - turned) + turns * turned + off.turn * apart, 0, low + (rest - low) * apart + high, pose); if (tilt > 0) pose.rotation.premultiply(tipped.setFromAxisAngle(pitch, TILT * tilt));
        card.mesh.position.lerpVectors(start.at, pose.position, square); card.mesh.position.y += start.over * Math.sin(Math.PI * square); card.mesh.quaternion.slerpQuaternions(start.turned, pose.rotation, square); card.curl.y = start.curl * (1 - square); card.size(start.size + (1 - start.size) * square);
      }, () => { show.at(0.7, () => { card.remove(); this.loose.delete(card); }); });
    });
  }
  /** Cards left by somebody who has gone: taken in without a hand to throw them. */
  private muck(chair: number, delay: number): void {
    const cards = this.holes.get(chair); if (!cards?.length) return;
    this.holes.delete(chair); cards.forEach((card, index) => this.toss(card, delay + index * 0.03, LAYOUT.muck, 0.5)); this.hooks.cue?.('slide', this.seat(chair).x * 0.7, this.seat(chair).z * 0.7);
  }
  /** The hand is over: everyone gives back the cards they still have, and the dealer pulls in the board. */
  private clear(delay: number): number {
    const { ground } = this, board = this.boardCards().filter((card) => card.mesh.parent), plan = clearing(this.two), left = [...this.holes].filter(([, cards]) => cards.length), here = this.last?.view; this.board = []; this.second.clear(); this.two = false; this.turnOver();
    // Whatever was thrown away before goes back to the deck; the hands given up now are still in their owners' fingers.
    for (const card of [...this.loose]) this.show.at(delay + 0.3, () => { if (this.loose.has(card) && card.mesh.position.x > 0.2) this.toss(card, 0, LAYOUT.deck, 0.4); });
    left.forEach(([chair, cards], index) => { if (!here?.sitters.has(chair)) { this.muck(chair, delay); return; } this.holes.delete(chair); for (const card of cards) this.loose.add(card); this.show.at(delay + index * 0.07, () => this.fold(chair, cards, ground)); });
    for (const card of board) {
      this.loose.add(card); const at = card.mesh.position.clone(), stroke = plan.strokes.find(({ side }) => (side === 'right') === at.x < 0.02)!, mark = stroke.track.nearest({ x: at.x, z: at.z }), was = stroke.track.at(mark), turned = card.mesh.quaternion.clone(), end = lying(0, 0, wander(this.seed++, 0.5), 1, this.top).rotation.clone(), large = card.scale, n = this.seed, whole = plan.begin + plan.length;
      this.show.add(delay, whole, (t) => { const gone = stroke.track.length * smooth((t * whole - plan.begin) / plan.length); if (gone <= mark) return; const on = stroke.track.at(gone), k = smooth((gone - mark) / (stroke.track.length - mark)); card.size(large + (1 - large) * k); card.mesh.position.set(on.x + (at.x - was.x) * (1 - k), at.y + (n % 5) * 0.0009 * k, on.z + (at.z - was.z) * (1 - k)); card.mesh.quaternion.slerpQuaternions(turned, end, k); }, () => { card.remove(); this.loose.delete(card); });
    }
    if (board.length) { this.hooks.cast?.clear?.(plan, delay); this.show.at(delay + plan.begin, () => this.hooks.cue?.('sweep', 0, LAYOUT.board.z, 0.4)); }
    this.show.at(delay + 0.05, () => this.stand('pot', this.last?.view.pot ?? 0)); const swept = board.length ? plan.begin + plan.length + 0.1 : left.length ? 0.9 : 0.4;
    if (this.mix > 0) this.hooks.cast?.shuffle?.(delay + swept, this.mix);
    return delay + swept + (this.mix === QUICK_MIX ? this.mix : 0);
  }

  /* ---- the dealer button ---- */
  private makePuck(document: Document): Mesh {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 256; const pen = canvas.getContext('2d')!; pen.fillStyle = '#f3ecdc'; pen.fillRect(0, 0, 256, 256); pen.strokeStyle = '#a77b2c'; pen.lineWidth = 7; pen.beginPath(); pen.arc(128, 128, 112, 0, 7); pen.stroke(); pen.lineWidth = 2; pen.beginPath(); pen.arc(128, 128, 100, 0, 7); pen.stroke();
    pen.fillStyle = '#1b1410'; pen.textAlign = 'center'; pen.textBaseline = 'middle'; pen.font = '900 66px Georgia, "Times New Roman", serif'; pen.fillText('DEALER', 128, 132, 190);
    const map = new CanvasTexture(canvas); map.colorSpace = SRGBColorSpace; map.center.set(0.5, 0.5); map.rotation = -Math.PI / 2;
    const face = new MeshStandardMaterial({ map, color: 0xc8c8c8, roughness: 0.4 }), rim = new MeshStandardMaterial({ color: 0xefe6d2, roughness: 0.35 }), puck = new Mesh(new CylinderGeometry(0.036, 0.0365, 0.011, 48), [rim, face, face]); puck.castShadow = puck.receiveShadow = true; return puck;
  }
  private puckAt(chair: number): { x: number; z: number; turn: number } { return { ...(chair === 0 ? reach(this.seat(0), 0.56, -0.37) : reach(this.seat(chair), LAYOUT.button, LAYOUT.buttonRight)), /* Printed for you to read, wherever it is. */ turn: wander(chair + 40, 0.12) }; }
  private placePuck(chair: number | undefined): void { this.puck.visible = chair !== undefined; if (chair === undefined) return; const at = this.puckAt(chair); this.puck.position.set(at.x, this.top + 0.0056, at.z); this.puck.rotation.y = at.turn; }
  private slidePuck(chair: number): void {
    if (!this.puck.visible) { this.placePuck(chair); return; }
    const from = this.puck.position.clone(), turn = this.puck.rotation.y, to = this.puckAt(chair), around = Math.atan2(Math.sin(to.turn - turn), Math.cos(to.turn - turn));
    this.show.add(0, 0.7, (t) => { const p = smooth(t); this.puck.position.set(from.x + (to.x - from.x) * p, from.y, from.z + (to.z - from.z) * p); this.puck.rotation.y = turn + around * p; }); this.hooks.cue?.('slide', to.x, to.z);
  }

  update(dt: number): void {
    this.show.tick(dt);
    if (this.show.idle) { this.quiet += dt; if (this.quiet > 0.35) { this.quiet = 0; this.settle(); } } else this.quiet = 0;
    this.chips.update(); this.present(dt);
  }

  /** Hands that lie open lie on a mat of their own; and once everybody has seen what there is to see, the five cards that win are picked out. */
  private present(dt: number): void {
    const view = this.last?.view; if (!view) return; const told = this.revealed();
    for (let chair = 0; chair < CHAIRS; chair++) {
      const cards = this.holes.get(chair), sitter = view.sitters.get(chair), open = sitter && cards?.length && this.open(chair);
      this.mats.lay(chair, open ? { ...shownArea(this.seat(chair), chair, cards.length, CARD), name: sitter.you ? 'YOU' : sitter.name } : undefined);
      cards?.forEach((card, index) => { if (card.turned && !this.uncovering.has(chair)) card.mark(told && sitter?.marks[index] === 'best', false, dt, cards.length < 3 ? 0.0016 : 0); });
    }
    const pick = (card: Card | undefined, mark: Mark): void => { if (card?.turned) card.mark(told && mark === 'best', told && mark === 'spare', dt); };
    this.board.forEach((card, index) => pick(card, view.marks[0]?.[index])); for (const [column, card] of this.second) pick(card, view.marks[1]?.[column]);
    for (const card of this.loose) card.plain(dt); this.mats.update(dt);
  }
  /** The chairs whose cards lie on a mat. */
  get shownHands(): number[] { return this.mats.laid; }
  /** Whether this player's cards lie open for everyone, or are just being turned over. */
  open(chair: number): boolean { return this.uncovering.has(chair) || Boolean(this.holes.get(chair)?.some((card) => card.turned)); }
  /** Players whose cards are being turned over at this moment. */
  private readonly uncovering = new Set<number>();

  /** With nothing moving, everything on the cloth must match the page. Put right whatever does not. */
  private settle(): void {
    const view = this.last?.view; if (!view) return;
    let wrong = this.board.length !== view.board.length || this.second.size !== view.second.size || [...view.second.keys()].some((column) => !this.second.has(column));
    for (const sitter of view.sitters.values()) if ((this.holes.get(sitter.chair)?.length ?? 0) !== this.holding(sitter)) wrong = true;
    for (const chair of this.holes.keys()) if (!view.sitters.has(chair)) wrong = true;
    // Anything the page shows open has to be lying open.
    for (const [chair, cards] of this.holes) { const hand = view.sitters.get(chair)?.hand; if (cards.some((card, index) => !card.turned && (chair === 0 && !view.spectator ? this.exposed.has(index) : hand?.[index]))) wrong = true; }
    if (![...view.sitters.values()].some((sitter) => sitter.bet > 0)) for (let chair = 0; chair < CHAIRS; chair++) if (!view.sitters.has(chair)) this.stand(`bet:${chair}`, 0);
    if (wrong) { this.slips.wrong++; this.layout(); return; }
    const right = (name: string, amount: number, chair = 0): void => { const there = this.amounts.get(name) ?? 0; if (Math.abs(there - amount) > 0.02) { this.slips.piles.push(`${name}: ${there}, not ${amount}`); if (this.slips.piles.length > 20) this.slips.piles.shift(); } this.stand(name, amount, chair); };
    for (const sitter of view.sitters.values()) { right(`stack:${sitter.chair}`, this.worth(sitter), sitter.chair); right(`bet:${sitter.chair}`, sitter.bet, sitter.chair); }
    right('pot', this.settled ? 0 : view.pot);
  }

  /** What the chips lying on the cloth add up to, pile by pile. */
  counted(): Record<string, number> { return Object.fromEntries(this.chips.names().map((name) => [name, Math.round(this.chips.get(name).reduce((sum, chip) => sum + VALUES[chip.kind]!, 0) * 100) / 100])); }

  dispose(): void { this.show.cut(); this.stock.dispose(); this.mats.dispose(); this.chips.dispose(); this.puck.geometry.dispose(); for (const material of this.puck.material as MeshStandardMaterial[]) { material.map?.dispose(); material.dispose(); } this.cloth.removeFromParent(); this.puck.removeFromParent(); }
}
