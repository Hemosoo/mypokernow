import type { SeatState, TableState } from '../src/adapter/pokernow/table-state';

/**
 * A poker table that knows the rules and nothing about this extension. It deals whole hands
 * of no-limit hold'em and pot-limit Omaha to random players and, for each, gives back both
 * what truly happened and what PokerNow's page would have shown, one change at a time, with
 * the page's own habits: a clock that stops the moment somebody acts while their plate stays
 * lit until the street is swept, no word at all when the big blind checks, uncalled bets
 * handed back in the same instant everything else goes, and cards, winner and prize all
 * appearing at once at the end.
 */
export type Truth =
  | { type: 'check' | 'fold' | 'show'; seat: number }
  | { type: 'bet'; seat: number; added: number }
  | { type: 'ante' | 'refund'; seat: number; amount: number }
  | { type: 'collect'; amounts: Map<number, number> }
  | { type: 'board'; count: number }
  | { type: 'award'; seats: number[]; amount: number; contested: boolean }
  | { type: 'deal'; seats: number[] }
  | { type: 'clear' };
/** One change of the page, how long it then stays, and what had just happened. */
export interface Frame { state: TableState; truth: Truth[]; hold: number; street: number; note: string }

export type Random = () => number;
export const random = (seed: number): Random => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'], SUITS = ['spades', 'hearts', 'diamonds', 'clubs'];
type CardOf = NonNullable<NonNullable<SeatState['hand']>[number]>;
interface Player { at: number; name: string; stack: number; hand: CardOf[]; in: boolean; folded: boolean; bet: number; paid: number; mark: '' | 'check'; label: boolean; shown: boolean[]; held: boolean; winner: boolean; prize?: number; gone: boolean; busted: boolean }
const rect = { x: 10, y: 10, width: 60, height: 40 }, round2 = (value: number): number => Math.round(value * 100) / 100;

/** What may vary from table to table, or that nobody outside PokerNow can be sure of: all of it has to work. */
export interface Habits { clocks: boolean; closingCheckMarked: boolean; foldedKeepBet: boolean; sweepWithNext: boolean; losersMuck: boolean; stackAtOnce: boolean; dealTogether: boolean; cents: boolean; potGone: boolean; prizes: boolean }

export class Table {
  readonly players: Player[] = [];
  readonly habits: Habits;
  frames: Frame[] = [];
  private truth: Truth[] = [];
  private button = 0;
  private pot = 0;
  private boards: CardOf[][] = [[]];
  private acting: Player | undefined;
  private clock = false;
  private paused = false;
  private offer: boolean[] | undefined;
  private deck: CardOf[] = [];
  private names = 0;
  private readonly unit: number;
  constructor(private readonly roll: Random, readonly you: boolean, count = 2 + Math.floor(roll() * 9)) {
    const flip = (chance = 0.5): boolean => roll() < chance; this.habits = { clocks: flip(0.85), closingCheckMarked: flip(), foldedKeepBet: flip(0.7), sweepWithNext: flip(0.3), losersMuck: flip(0.4), stackAtOnce: flip(0.2), dealTogether: flip(), cents: flip(0.2), potGone: flip(), prizes: flip() }; this.unit = this.habits.cents ? 0.05 : 1;
    const chairs = Array.from({ length: 10 }, (_, i) => i + 1).sort(() => roll() - 0.5).slice(0, Math.min(10, count)).sort((a, b) => a - b); for (const at of chairs) this.sit(at); this.button = this.pick(chairs);
  }
  private pick<T>(from: readonly T[]): T { return from[Math.floor(this.roll() * from.length)]!; }
  private chance(p: number): boolean { return this.roll() < p; }
  private get big(): number { return this.habits.cents ? 0.5 : 20; }
  private money(value: number): number { return Math.max(this.unit, round2(Math.round(value / this.unit) * this.unit)); }
  private sit(at: number): void { this.players.push({ at, name: `P${++this.names}`, stack: this.money(this.big * (2 + this.roll() ** 2 * 200)), hand: [], in: false, folded: false, bet: 0, paid: 0, mark: '', label: false, shown: [], held: false, winner: false, gone: false, busted: false }); this.players.sort((a, b) => a.at - b.at); }
  /** The player whose eyes these are: the first to have sat down. */
  private get hero(): Player | undefined { return this.you ? this.players.find((player) => player.name === 'P1') : undefined; }

  /** The page as it stands. */
  private page(): TableState {
    const { hero } = this, stay = (player: Player): boolean => player.held && !(player.folded && player !== hero && !player.shown.some(Boolean));
    return {
      table: rect, potRect: rect, bigBlind: this.big, boardCount: this.boards[0]!.length, community: [...this.boards[0]!], button: this.button, open: [], ...(this.habits.potGone && this.players.some((player) => player.winner) ? {} : { pot: round2(this.pot) }),
      ...(this.boards[1]?.length ? { second: this.boards[1].map((card, index) => ({ at: index, card })) } : {}), ...(this.paused ? { paused: true } : {}), ...(this.offer && hero?.held ? { showing: [...this.offer] } : {}),
      seats: this.players.map((player): SeatState => { const allIn = player.in && !player.folded && player.stack <= 0 && !player.winner && !player.busted; return {
        position: player.at, plate: rect, you: player === hero, deciding: this.acting === player, winner: player.winner, folded: player.folded, allIn, check: player.mark === 'check', urgent: false, clock: this.acting === player && this.clock && this.habits.clocks && !this.paused, name: player.name,
        cards: stay(player) ? player.hand.map(() => rect) : [], hand: stay(player) ? player.hand.map((card, index) => (player === hero || player.shown[index] ? card : undefined)) : [],
        ...(allIn ? {} : { stack: round2(player.stack) }), ...(player.label ? { bet: round2(player.bet), betRect: rect } : player.mark ? { betRect: rect } : {}), ...(player.prize !== undefined && this.habits.prizes ? { prize: round2(player.prize) } : {}),
      }; }),
    };
  }
  private show(note: string, hold: number): void { this.frames.push({ state: this.page(), truth: this.truth, hold, street: this.boards[0]!.length, note }); this.truth = []; }

  private after(at: number, from = this.players): Player[] { return [...from].sort((a, b) => ((a.at - at - 1 + 20) % 10) - ((b.at - at - 1 + 20) % 10)); }
  private get live(): Player[] { return this.players.filter((player) => player.in && !player.folded); }
  private give(player: Player, amount: number): void { const paid = round2(Math.min(player.stack, amount)); player.stack = round2(player.stack - paid); player.bet = round2(player.bet + paid); player.paid = round2(player.paid + paid); player.label = player.bet > 0; player.mark = ''; }

  /** One whole hand, from the last one being cleared to the next. */
  hand(): Frame[] {
    this.frames = []; const { habits, roll } = this;
    // Between hands: busted players buy in again or go, somebody may leave, somebody may come.
    const winners = this.players.filter((player) => player.winner), pending = habits.stackAtOnce ? 0 : 1; for (const player of winners) player.stack = round2(player.stack + (player.prize ?? 0) * pending);
    for (const player of [...this.players]) { Object.assign(player, { hand: [], in: false, folded: false, bet: 0, paid: 0, mark: '', label: false, shown: [], held: false, winner: false, busted: false }); delete player.prize; }
    const had = this.boards[0]!.length > 0 || winners.length > 0; this.boards = [[]]; this.pot = 0; this.offer = undefined; this.acting = undefined; if (had) { this.truth.push({ type: 'clear' }); this.show('cleared', 0.6); }
    let changed = false; for (const player of [...this.players]) if (player.stack <= 0) { if (player === this.hero || this.chance(0.6)) { player.stack = this.money(this.big * (20 + roll() * 100)); changed = true; } else { this.players.splice(this.players.indexOf(player), 1); changed = true; } }
    if (this.players.length > 2 && this.chance(0.05)) { const leaver = this.pick(this.players.filter((player) => player !== this.hero)); this.players.splice(this.players.indexOf(leaver), 1); changed = true; }
    if (this.players.length < 10 && (this.players.length < 2 || this.chance(0.08))) { const free = Array.from({ length: 10 }, (_, i) => i + 1).filter((at) => !this.players.some((player) => player.at === at)); this.sit(this.pick(free)); if (this.players.length < 2) this.sit(this.pick(free.filter((at) => !this.players.some((player) => player.at === at)))); changed = true; }
    // You get up and watch for a while, come back, or take another chair.
    if (this.you) { const { hero } = this, free = Array.from({ length: 10 }, (_, i) => i + 1).filter((at) => !this.players.some((player) => player.at === at)); if (hero && this.players.length > 2 && this.chance(0.03)) { this.players.splice(this.players.indexOf(hero), 1); changed = true; } else if (hero && free.length && this.chance(0.03)) { hero.at = this.pick(free); this.players.sort((a, b) => a.at - b.at); changed = true; } else if (!hero && free.length && this.chance(0.4)) { this.sit(this.pick(free)); this.players.find((player) => player.name === `P${this.names}`)!.name = 'P1'; changed = true; } }
    if (changed) this.show('seats changed', 0.5);
    this.button = this.after(this.button)[0]!.at;
    const order = this.after(this.button), bomb = this.chance(0.08), omaha = this.chance(0.3), double = (bomb && this.chance(0.7)) || this.chance(0.04), ante = bomb ? this.money(this.big * 3) : this.chance(0.12) ? this.money(this.big / 4) : 0, bigAnte = !bomb && !ante && this.chance(0.06);
    this.deck = RANKS.flatMap((rank) => SUITS.map((suit) => ({ rank, suit }) as CardOf)).sort(() => roll() - 0.5); if (double) this.boards = [[], []];
    for (const player of order) { player.in = true; player.shown = []; }
    // Antes go straight to the middle; blinds and a straddle lie in front of their owners.
    const dead = (player: Player, amount: number): void => { const paid = round2(Math.min(player.stack, amount)); if (paid <= 0) return; player.stack = round2(player.stack - paid); player.paid = round2(player.paid + paid); this.pot = round2(this.pot + paid); this.truth.push({ type: 'ante', seat: player.at, amount: paid }); };
    const heads = order.length === 2, small = heads ? order[1]! : order[0]!, blind = heads ? order[0]! : order[1]!;
    if (ante) for (const player of order) dead(player, ante); if (bigAnte) dead(blind, this.big);
    let last = blind;
    if (!bomb) { for (const [player, amount] of [[small, this.big / 2], [blind, this.big]] as const) { if (player.stack <= 0) continue; const was = player.bet; this.give(player, this.money(amount)); this.truth.push({ type: 'bet', seat: player.at, added: round2(player.bet - was) }); } const next = order[2]; if (next && !heads && next.stack > this.big * 2 && this.chance(0.07)) { this.give(next, this.big * 2); this.truth.push({ type: 'bet', seat: next.at, added: this.big * 2 }); last = next; } }
    if (!habits.dealTogether) this.show('blinds', 0.4);
    for (const player of order) { player.hand = Array.from({ length: omaha ? 4 : 2 }, () => this.deck.pop()!); player.held = true; } this.truth.push({ type: 'deal', seats: order.map((player) => player.at) }); if (this.chance(0.5) || this.live.filter((player) => player.stack > 0).length < 2) this.show('dealt', 0.3);
    if (!bomb) { if (!this.street(0, last)) return this.uncontested(); }
    for (const [count, take] of [[3, 3], [4, 1], [5, 1]] as const) {
      this.open(take, count); if (this.live.filter((player) => player.stack > 0).length > 1) { if (!this.street(count, undefined)) return this.uncontested(); }
      else { this.reveal(); this.show(count === 5 ? 'last card' : 'run out', 2); }
    }
    return this.showdown();
  }

  /** The next cards. They are part of the same change as the sweep when `sweepWithNext`; the next player's turn always comes with or after them. */
  private open(take: number, count: number): void {
    if (!this.reveal() && this.frames.length && !this.habits.sweepWithNext) { /* The sweep has been shown by itself. */ }
    for (const board of this.boards) for (let i = 0; i < take; i++) board.push(this.deck.pop()!); this.truth.push({ type: 'board', count }); if (this.live.filter((player) => player.stack > 0).length > 1 && this.chance(0.5)) this.show('street', 0.6);
  }
  /** Once nobody can bet any more, everybody's cards are open. */
  private reveal(): boolean {
    const { live } = this; if (live.length < 2 || live.filter((player) => player.stack > 0).length > 1 || live.every((player) => player.shown.some(Boolean))) return false;
    for (const player of this.after(this.button, live)) if (!player.shown.some(Boolean)) { player.shown = player.hand.map(() => true); this.truth.push({ type: 'show', seat: player.at }); } this.show('hands open', 1.6); return true;
  }

  /** A round of betting. False when only one player is left. */
  private street(count: number, option: Player | undefined): boolean {
    const { roll, habits } = this; let top = Math.max(0, ...this.players.map((player) => player.bet)), raise = Math.max(this.big, top); const need = new Set(this.live.filter((player) => player.stack > 0));
    if (count === 0) top = Math.max(top, this.big);
    let queue = this.after(option ? option.at : this.button, this.players.filter((player) => need.has(player))), closed = false;
    // Nobody left to bet against: no decision unless there is something to call.
    while (queue.length) {
      const player = queue.shift()!; if (player.folded || player.stack <= 0) continue; if (this.live.length < 2) break;
      if (this.live.every((other) => other === player || other.stack <= 0) && player.bet >= Math.max(0, ...this.live.filter((other) => other !== player).map((other) => other.bet))) break;
      this.acting = player; this.clock = true; this.show(`turn ${player.at}`, 0.4 + roll() ** 2 * 5);
      if (this.chance(0.015)) { this.paused = true; this.show('paused', 2); this.paused = false; this.show('resumed', 1); }
      const owed = round2(top - player.bet), before = player.bet, dice = roll(); this.clock = false;
      if (owed <= 0 && dice < 0.62) { player.mark = 'check'; this.truth.push({ type: 'check', seat: player.at }); }
      else if (owed > 0 && dice < 0.42) { player.folded = true; if (player !== this.hero) player.held = false; player.mark = ''; if (!habits.foldedKeepBet) { /* Its label goes with it, but the chips stay in. */ player.label = false; } this.truth.push({ type: 'fold', seat: player.at }); }
      else if (dice > 0.8 || owed <= 0) { const to = this.chance(0.15) ? player.stack + player.bet : this.money(top + raise * (1 + roll() * 2)); this.give(player, round2(to - player.bet)); if (player.bet > top) { raise = Math.max(raise, player.bet - top); top = player.bet; queue = this.after(player.at, this.live.filter((other) => other !== player && other.stack > 0)); } this.truth.push({ type: 'bet', seat: player.at, added: round2(player.bet - before) }); }
      else { this.give(player, owed); this.truth.push({ type: 'bet', seat: player.at, added: round2(player.bet - before) }); }
      const others = this.live.filter((other) => other !== player); const more = others.length > 0 && queue.some((other) => !other.folded && other.stack > 0 && (this.live.some((rival) => rival !== other && rival.stack > 0) || other.bet < top));
      closed = !more;
      // What the page writes for a check: nothing over a blind that is still lying there, and not always when it closes the street.
      const marked = player.mark as string === 'check'; if (marked && (player.bet > 0 || (closed && !habits.closingCheckMarked))) player.mark = '';
      if (closed) { this.show(`last ${player.at}`, 1.2); break; } if (!habits.clocks || this.chance(0.2)) this.acting = undefined; this.show(`acted ${player.at}`, 0.05); 
    }
    this.sweep(); return this.live.length > 1;
  }

  /** Everything in front of the players goes in, less what nobody called. */
  private sweep(): void {
    this.acting = undefined; this.clock = false; const bets = this.players.filter((player) => player.bet > 0), amounts = new Map<number, number>();
    const most = Math.max(0, ...bets.map((player) => player.bet)), leaders = bets.filter((player) => player.bet === most), second = Math.max(0, ...bets.filter((player) => player.bet < most).map((player) => player.bet));
    if (leaders.length === 1 && !leaders[0]!.folded) { const [leader] = leaders, back = round2(most - second); leader!.bet = second; leader!.stack = round2(leader!.stack + back); leader!.paid = round2(leader!.paid - back); this.truth.push({ type: 'refund', seat: leader!.at, amount: back }); }
    for (const player of bets) if (player.bet > 0) { amounts.set(player.at, player.bet); this.pot = round2(this.pot + player.bet); }
    for (const player of this.players) { player.bet = 0; player.label = false; player.mark = ''; } if (amounts.size) this.truth.push({ type: 'collect', amounts });
    if (this.live.length > 1 && !this.habits.sweepWithNext && bets.length && this.boards[0]!.length < 5) this.show('swept', 0.5);
  }

  private uncontested(): Frame[] {
    const [winner] = this.live as [Player]; winner.winner = true; winner.prize = this.pot; if (this.habits.stackAtOnce) winner.stack = round2(winner.stack + this.pot); this.truth.push({ type: 'award', seats: [winner.at], amount: this.pot, contested: false }); this.pot = 0; this.offers(); this.show('won', 1.6);
    // Winners, and people who had folded, sometimes show anyway: all of it, or one card.
    if (this.chance(0.25)) { const { hero } = this, who = this.chance(0.7) ? winner : this.pick(this.players.filter((player) => player.in)), one = this.chance(0.4), at = Math.floor(this.roll() * who.hand.length); who.shown = who.hand.map((_, index) => !one || index === at); who.held = true; if (who === hero) this.offer = [...who.shown]; if (who !== hero || this.offer) { this.truth.push({ type: 'show', seat: who.at }); this.show('shown by choice', 1.4); } }
    else if (this.chance(0.15)) this.rabbit();
    return this.frames;
  }
  /** What would have come, for the curious. */
  private rabbit(): void { const missing = 5 - this.boards[0]!.length; if (missing <= 0) return; for (const board of this.boards) for (let i = 0; i < missing; i++) board.push(this.deck.pop()!); this.truth.push({ type: 'board', count: 5 }); this.show('rabbit', 1); }
  private offers(): void { const { hero } = this; if (hero?.in && !hero.folded && hero.held && !(hero.winner && this.live.length > 1)) this.offer = hero.hand.map((_, index) => Boolean(hero.shown[index])); }

  private showdown(): Frame[] {
    const { live, habits } = this, runs = this.boards.length > 1 ? 2 : 1, total = this.pot, prizes = new Map<number, number>();
    // Side pots by what each has paid; every board's winners are drawn, with ties.
    const levels = [...new Set(live.map((player) => player.paid))].sort((a, b) => a - b); let below = 0;
    const strengths = Array.from({ length: runs }, () => new Map(live.map((player) => [player, Math.floor(this.roll() * 9)])));
    for (const level of levels) { const amount = round2(this.players.reduce((sum, player) => sum + Math.max(0, Math.min(player.paid, level) - below), 0)), able = live.filter((player) => player.paid >= level); /* Nobody can win a pot with nothing in it. */ if (amount <= 0) continue; for (const strength of strengths) { const best = Math.max(...able.map((player) => strength.get(player)!)), winners = able.filter((player) => strength.get(player) === best); winners.forEach((player) => prizes.set(player.at, (prizes.get(player.at) ?? 0) + amount / runs / winners.length)); } below = level; }
    const winners = live.filter((player) => prizes.has(player.at));
    for (const player of this.after(this.button, live)) if (!player.shown.some(Boolean)) { if (habits.losersMuck && !prizes.has(player.at)) { if (player !== this.hero) player.held = this.chance(0.5); continue; } player.shown = player.hand.map(() => true); this.truth.push({ type: 'show', seat: player.at }); }
    let rest = total; for (const player of winners) { player.winner = true; player.prize = player === winners.at(-1) ? rest : round2(prizes.get(player.at)!); rest = round2(rest - player.prize); if (habits.stackAtOnce) player.stack = round2(player.stack + player.prize); }
    for (const player of live) if (!player.winner && player.stack <= 0) player.busted = true;
    this.truth.push({ type: 'award', seats: winners.map((player) => player.at), amount: total, contested: true }); this.pot = 0; this.offers(); this.show('showdown', 5); return this.frames;
  }
}
