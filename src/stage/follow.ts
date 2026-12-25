import type { SeatState, TableState } from '../adapter/pokernow/table-state';
import type { TableAction } from './actions';

/**
 * Follows a hand from one reading of the page to the next and says what everybody did.
 *
 * The page draws where things stand, not what happened. Most actions leave a mark, but not
 * all of them: a big blind who checks before the flop still has the blind in front of them,
 * so nothing is written there; the last call or check of a street can be swept away before
 * it is read; a bet nobody can match is handed back without a word. All of these follow from
 * the rules and from numbers that are on the page (whose clock was running, what is left of
 * each stack, how much came into the pot), so they are worked out here.
 */

/** Amounts closer than this are the same amount: in big blinds the page rounds every figure to a hundredth. */
const EPS = 0.02;
/** What lies in front of somebody is written there; any more of it is a bet, however small. */
const CHIP = 0.005;
const NOWHERE = { x: 0, y: 0, width: 0, height: 0 };
const held = (seat: SeatState): number => (seat.hand ?? seat.cards).length;
/** Chips behind. Somebody all in has the words there instead of a figure. */
const chips = (seat: SeatState): number | undefined => seat.stack ?? (seat.allIn ? 0 : undefined);
const out = (state: TableState): number => state.boardCount + (state.second?.length ?? 0);
const near = (a: number, b: number): boolean => Math.abs(a - b) <= EPS;
/** Which street a board of this many cards belongs to: none yet, the flop (however many of it are down), the turn, the river. */
const street = (count: number): number => (count < 1 ? 0 : count < 4 ? 1 : Math.min(count, 5) - 2);

export class Follower {
  /** Counts hands. */
  hands = 0;
  private last: TableState | undefined;
  /** Everybody who was dealt in, and whether somebody has already won. */
  private readonly dealt = new Set<number>();
  private won = false;
  private touched = false;
  /** This street: what each had when it began, what they have put in, who has checked and who has acted at all, what was posted before anybody was asked, and which bets the page has already counted into the pot. */
  private readonly start = new Map<number, number>();
  private readonly put = new Map<number, number>();
  private readonly checked = new Set<number>();
  private readonly acted = new Set<number>();
  private readonly posted = new Map<number, number>();
  private readonly taken = new Set<number>();
  /** Where on the page each bet was last seen. */
  private readonly spots = new Map<number, SeatState['plate']>();
  private begun = false;
  /** Whether it has been watched from its first moment. */
  private whole = false;
  /** The last street has been cleared away, and the next card has not come. */
  private between = false;
  /** Whose turn has been announced and not yet been taken. */
  private asked: number | undefined;

  forget(): void { this.last = undefined; }
  /** What is lying in front of somebody, whether the page still says so or not. */
  inFront(position: number): number { return this.taken.has(position) ? 0 : this.put.get(position) ?? 0; }
  /** Whether turns are timed at this table. */
  private timed = false;

  read(after: TableState): TableAction[] {
    const before = this.last; this.last = after;
    if (!before) { this.newHand(); this.join(after); return []; }
    const previous = new Map(before.seats.map((seat) => [seat.position, seat]));
    // Somebody else in the same chair has no history here.
    const pairs = after.seats.flatMap((seat) => { const was = previous.get(seat.position); return was && (was.name === undefined || seat.name === undefined || was.name === seat.name) ? [{ seat, was }] : []; });
    const actions = this.isOver(before, after, pairs) ? this.next(before, after, pairs) : this.go(before, after, pairs);
    // Whoever has acted is not being waited for any more, even where the page keeps them lit.
    if (actions.some((action) => (action.type === 'bet' || action.type === 'check' || action.type === 'fold') && action.position === this.asked)) this.asked = undefined;
    this.turns(after, previous, actions);
    return actions;
  }

  /** Starting to watch part way through: everything on the table is simply there. */
  private join(state: TableState): void {
    for (const seat of state.seats) if (held(seat) && !seat.folded) this.dealt.add(seat.position);
    this.won = state.seats.some((seat) => seat.winner); this.touched = this.dealt.size > 0 || out(state) > 0;
    this.open(state, false); this.asked = state.seats.find((seat) => seat.deciding)?.position;
  }
  private newHand(): void { this.hands++; this.dealt.clear(); this.won = this.touched = false; this.asked = undefined; }
  private open(state: TableState, whole: boolean): void {
    this.start.clear(); this.put.clear(); this.checked.clear(); this.acted.clear(); this.posted.clear(); this.taken.clear(); this.spots.clear(); this.whole = whole; this.between = false;
    for (const seat of state.seats) { const behind = chips(seat), bet = seat.bet ?? 0; if (behind !== undefined) this.start.set(seat.position, behind + bet); this.put.set(seat.position, bet); if (bet > 0) this.posted.set(seat.position, bet); if (seat.check) this.checked.add(seat.position); }
    this.begun = state.seats.some((seat) => seat.deciding);
  }

  /** The table has been cleared for another hand: the cards in the middle are gone, the winners have stepped down, or those who had folded are in again. */
  private isOver(before: TableState, after: TableState, pairs: Pair[]): boolean {
    if (out(after) > 0) return false; if (out(before) > 0) return true;
    const had = before.seats.some((seat) => seat.winner), has = after.seats.some((seat) => seat.winner); if (had && !has) return true; if (has || !this.touched) return false;
    const less = (after.pot ?? 0) < (before.pot ?? 0) - EPS, moved = before.button !== undefined && after.button !== undefined && before.button !== after.button;
    return pairs.some(({ seat, was }) => was.folded && !seat.folded && held(seat) > 0) || (moved && less) || (before.seats.some((seat) => held(seat) > 0 && !seat.folded) && !after.seats.some((seat) => held(seat) > 0));
  }

  /** The first reading of a new hand. */
  private next(before: TableState, after: TableState, pairs: Pair[]): TableAction[] {
    const unseen = !this.won && this.whole && !before.seats.some((seat) => seat.winner) && ((before.pot ?? 0) > 0 || before.seats.some((seat) => (seat.bet ?? 0) > 0)); this.newHand();
    const actions: TableAction[] = [{ type: 'new-hand', ...(unseen ? { missed: true as const } : {}) }];
    actions.push(...this.antes(0, after, pairs)); this.open(after, true);
    for (const seat of around(after.seats, (after.button ?? 0) + 1).sort((a, b) => (a.bet ?? 0) - (b.bet ?? 0))) if ((seat.bet ?? 0) > 0) { actions.push({ type: 'bet', position: seat.position, amount: seat.bet!, added: seat.bet!, first: true }); if (seat.allIn) actions.push({ type: 'all-in', position: seat.position }); }
    this.deal(after, new Map(), actions); this.touched = this.dealt.size > 0 || after.seats.some((seat) => (seat.bet ?? 0) > 0);
    return actions;
  }

  private deal(after: TableState, previous: Map<number, SeatState>, actions: TableAction[]): void {
    const fresh = after.seats.filter((seat) => held(seat) > 0 && !seat.folded && !this.dealt.has(seat.position) && !(held(previous.get(seat.position) ?? NOBODY) > 0 && !previous.get(seat.position)!.folded)).map((seat) => seat.position);
    if (!fresh.length) return; for (const position of fresh) this.dealt.add(position); this.touched = true; actions.push({ type: 'deal', positions: fresh });
  }

  /** More came into the middle than was bet: antes. Only believed when what left the stacks is exactly what arrived. */
  private antes(potBefore: number, after: TableState, pairs: Pair[]): TableAction[] {
    const grown = (after.pot ?? 0) - potBefore; if (grown <= EPS || out(after) > 0) return [];
    const bets: { position: number; amount: number; rect: SeatState['plate']; gone: boolean }[] = [], unknown = after.seats.filter((seat) => (held(seat) > 0 || seat.folded) && !pairs.some((pair) => pair.seat === seat));
    for (const { seat, was } of pairs) {
      const then = chips(was), now = chips(seat); if (then === undefined || now === undefined) continue; if (was.winner) { unknown.push(seat); continue; }
      const paid = then + (was.bet ?? 0) - now - (seat.bet ?? 0); if (paid > EPS) bets.push({ position: seat.position, amount: paid, rect: seat.plate, gone: seat.folded && !was.folded && seat.bet === undefined });
    }
    // Somebody who has already folded may have left a blind behind, which is not an ante.
    for (const able of [bets, bets.filter((bet) => !bet.gone)]) {
      const sum = able.reduce((total, bet) => total + bet.amount, 0), each = (grown - sum) / Math.max(1, unknown.length); if (!able.length) continue; if (near(sum, grown)) return [{ type: 'ante', bets: able.map(({ position, amount, rect }) => ({ position, amount, rect })) }];
      // Whoever won the last hand is given that at the same moment, and nobody knows what somebody new had: theirs is what is missing.
      if (unknown.length && each > EPS && each <= Math.max(...able.map((bet) => bet.amount)) + EPS) return [{ type: 'ante', bets: [...able.map(({ position, amount, rect }) => ({ position, amount, rect })), ...unknown.map((seat) => ({ position: seat.position, amount: each, rect: seat.plate }))] }];
    }
    return [];
  }

  /** The same hand goes on. */
  private go(before: TableState, after: TableState, pairs: Pair[]): TableAction[] {
    const actions: TableAction[] = [], winners = pairs.filter(({ seat, was }) => seat.winner && !was.winner).map(({ seat }) => seat.position), grew = street(after.boardCount) > street(before.boardCount);
    const had = before.seats.some((seat) => (seat.bet ?? 0) > 0), has = after.seats.some((seat) => (seat.bet ?? 0) > 0), potUp = (after.pot ?? 0) > (before.pot ?? 0) + EPS, dropped = pairs.some(({ seat, was }) => (seat.bet ?? 0) < (was.bet ?? 0) - EPS);
    // Once somebody has won, cards that still come are only curiosity and nobody acts any more.
    if (this.won || (this.between && winners.length)) { this.folds(pairs, actions); this.award(before, after, winners, 0, actions); return actions; }
    if (this.between && grew) { this.folds(pairs, actions); this.onward(after, actions); }
    else if (grew ? !had || potUp || dropped : (had && !has) || winners.length > 0) this.close(before, after, pairs, grew, winners, actions); else this.act(before, after, pairs, actions);
    if (!out(before)) this.deal(after, new Map(pairs.map(({ was }) => [was.position, was])), actions);
    return actions;
  }

  /** A street that is still going on. */
  private act(before: TableState, after: TableState, pairs: Pair[], actions: TableAction[]): void {
    let anted = false; const story: Told[] = [], { put } = this, potUp = (after.pot ?? 0) > (before.pot ?? 0) + EPS, swept: Extract<TableAction, { type: 'collect' }>['bets'] = [];
    if (!this.begun && !out(before)) { const antes = this.antes(before.pot ?? 0, after, pairs); actions.push(...antes); if (antes.length) { anted = true; for (const ante of antes) if (ante.type === 'ante') for (const bet of ante.bets) this.start.set(bet.position, (this.start.get(bet.position) ?? 0) - bet.amount); } }
    for (const { seat, was } of pairs) {
      const at = seat.position, bet = seat.bet ?? 0, then = was.bet ?? 0; if (seat.folded && !was.folded) story.push({ at, action: { type: 'fold', position: at, you: seat.you, cards: was.cards } });
      if (bet > then + CHIP) { story.push({ at, action: { type: 'bet', position: at, amount: bet, added: bet - then, first: was.bet === undefined } }); put.set(at, bet); this.taken.delete(at); this.between = false; if (this.begun || bet > this.straddle(after) || (this.timed && seat.deciding && !seat.clock)) this.acted.add(at); else this.posted.set(at, bet); }
      // Bet and folded between two looks, and the page keeps nothing in front of people who have folded.
      else if (seat.folded && !was.folded && seat.bet === undefined && (anted || !potUp) && (this.start.get(at) ?? 0) - (chips(seat) ?? Infinity) > (put.get(at) ?? 0) + EPS) { const all = this.start.get(at)! - chips(seat)!; story.unshift({ at, action: { type: 'bet', position: at, amount: all, added: all - (put.get(at) ?? 0), first: !put.get(at) } }); put.set(at, all); }
      // Where the page counts the bet of somebody who folds into the pot at once, it goes there at once. Where it only stops writing it down, the chips stay where they are.
      else if (then > 0 && seat.bet === undefined && was.betRect && potUp) { swept.push({ position: at, amount: then, rect: was.betRect }); this.taken.add(at); }
      const spot = seat.betRect ?? was.betRect; if (spot) this.spots.set(at, spot);
      if (seat.allIn && !was.allIn) story.push({ at, action: { type: 'all-in', position: at } });
      if (seat.check && !was.check) this.check(at, true, story); else if (this.decided(seat, was, after) && bet <= then + CHIP && near(chips(seat) ?? 0, chips(was) ?? 0) && this.mayCheck(seat)) this.check(at, !seat.deciding, story);
    }
    // Chips bought or handed out in the meantime were not bet.
    for (const { seat } of pairs) { const behind = chips(seat); if (behind !== undefined) this.start.set(seat.position, behind + (put.get(seat.position) ?? 0)); }
    // Somebody new can have posted a blind already.
    for (const seat of after.seats) if (!pairs.some((pair) => pair.seat === seat)) { if ((seat.bet ?? 0) > 0) { story.push({ at: seat.position, action: { type: 'bet', position: seat.position, amount: seat.bet!, added: seat.bet!, first: true } }); this.posted.set(seat.position, seat.bet!); } this.start.set(seat.position, (chips(seat) ?? 0) + (seat.bet ?? 0)); put.set(seat.position, seat.bet ?? 0); }
    this.tell(story, before, after, actions); if (swept.length) actions.push({ type: 'collect', bets: swept });
    if (after.seats.some((seat) => seat.deciding)) this.begun = true;
  }

  /** The street is over, or the hand is: everything that was bet comes in. */
  private close(before: TableState, after: TableState, pairs: Pair[], grew: boolean, winners: number[], actions: TableAction[]): void {
    const { put, start } = this, known = new Map(put), story: Told[] = [], live = pairs.filter(({ seat }) => this.isLive(seat)), contested = live.length > 1;
    // What each has put in altogether: what they began the street with, less what they have now.
    const paid = new Map<number, number>(), shown = (at: number, was: SeatState | undefined): number => Math.max(put.get(at) ?? 0, was?.bet ?? 0), fresh = (seat: SeatState): number => (grew ? seat.bet ?? 0 : 0);
    for (const { seat, was } of pairs) { const at = seat.position, began = start.get(at), now = chips(seat), seen = Math.max(shown(at, was), grew ? 0 : seat.bet ?? 0); const gone = began === undefined || now === undefined ? seen : began - now - fresh(seat);
      // A winner may have been given the pot already.
      paid.set(at, gone < -EPS && seat.winner && seat.prize !== undefined ? gone + seat.prize : gone); put.set(at, seen); }
    for (const [at, amount] of put) if (!paid.has(at)) paid.set(at, amount);
    for (const [at, amount] of paid) if (amount < (put.get(at) ?? 0) - EPS) paid.set(at, put.get(at) ?? 0);
    // Chips that went in without ever being drawn: a last call swept up at once. The pot, where it can be read, has to agree.
    const ends = [...paid.values()].sort((a, b) => b - a), total = [...paid].reduce((sum, [at, amount]) => sum + (this.taken.has(at) ? 0 : amount), 0) - Math.max(0, (ends[0] ?? 0) - (ends[1] ?? 0)), came = before.pot !== undefined && after.pot !== undefined && !winners.length ? after.pot - before.pot : undefined;
    if (came !== undefined && came > EPS && Math.abs(total - came) > Math.max(EPS * 2, came * 0.01)) for (const [at, amount] of paid) { const seen = put.get(at) ?? 0; if (amount > seen + EPS) paid.set(at, seen); }
    // The part of the largest bet that nobody called goes back: exactly down to what the next largest was.
    let back: { at: number; amount: number } | undefined; const ranked = [...paid].sort((a, b) => b[1] - a[1]), over = ranked.length ? ranked[0]![1] - (ranked[1]?.[1] ?? 0) : 0;
    if (over > EPS && !pairs.find(({ seat }) => seat.position === ranked[0]![0])?.seat.folded) { back = { at: ranked[0]![0], amount: over }; paid.set(back.at, ranked[0]![1] - over); }
    const silent = !this.begun && !before.seats.some((seat) => seat.deciding) && ![...put.values()].some((amount) => amount > 0), antes: Extract<TableAction, { type: 'ante' }>['bets'] = [];
    for (const { seat, was } of pairs) {
      const at = seat.position, amount = paid.get(at) ?? 0, was_ = Math.max(known.get(at) ?? 0, was.bet ?? 0), seen = put.get(at) ?? 0; if (seat.folded && !was.folded) story.push({ at, action: { type: 'fold', position: at, you: seat.you, cards: was.cards } });
      // Nobody was asked and everybody paid: a bomb pot, with its flop already out.
      if (silent && amount > EPS) { antes.push({ position: at, amount, rect: seat.plate }); paid.set(at, 0); }
      else if (amount > was_ + EPS && amount > EPS || seen > was_ + EPS) { const all = Math.max(amount, seen); story.push({ at, action: { type: 'bet', position: at, amount: all, added: all - was_, first: was_ <= 0 } }); this.acted.add(at); }
      if (seat.allIn && !was.allIn && !fresh(seat)) story.push({ at, action: { type: 'all-in', position: at } });
    }
    this.closingChecks(before, after, live, paid, grew, story);
    this.tell(story, before, after, actions); if (antes.length) actions.push({ type: 'ante', bets: antes });
    const rects = new Map(before.seats.map((seat) => [seat.position, seat.betRect ?? this.spots.get(seat.position) ?? seat.plate])), rectOf = (at: number): SeatState['plate'] => rects.get(at) ?? this.spots.get(at) ?? pairs.find(({ seat }) => seat.position === at)?.seat.plate ?? NOWHERE;
    if (back) actions.push({ type: 'refund', position: back.at, amount: back.amount, left: paid.get(back.at) ?? 0, rect: rectOf(back.at) });
    const bets = [...paid].filter(([at, amount]) => amount > EPS && !this.taken.has(at)).map(([position, amount]) => ({ position, amount, rect: rectOf(position) })); if (bets.length) actions.push({ type: 'collect', bets });
    this.award(before, after, winners, bets.reduce((sum, bet) => sum + bet.amount, 0), actions, contested);
    this.asked = undefined; if (grew) this.onward(after, actions); else { this.open(after, true); this.between = true; }
  }
  /** The next card is out: anything in front of anybody now was bet on it. */
  private onward(after: TableState, actions: TableAction[]): void {
    this.open(after, true); this.posted.clear();
    for (const seat of around(after.seats, (after.button ?? 0) + 1)) { if ((seat.bet ?? 0) > 0) { actions.push({ type: 'bet', position: seat.position, amount: seat.bet!, added: seat.bet!, first: true, next: true }); this.acted.add(seat.position); } if (seat.check) { actions.push({ type: 'check', position: seat.position, sure: true, next: true }); this.acted.add(seat.position); } }
  }

  /** Whoever was being waited for when the street closed, and anybody who must have acted for it to close at all. */
  private closingChecks(before: TableState, after: TableState, live: Pair[], paid: Map<number, number>, grew: boolean, story: Told[]): void {
    if (live.length < 2 || after.paused) return; const top = Math.max(0, ...paid.values(), ...this.put.values()), unmoved = (at: number, was: SeatState): boolean => near(paid.get(at) ?? 0, was.bet ?? 0);
    for (const { seat, was } of live) if ((seat.check && !was.check && !grew) || (was.deciding && this.asked === seat.position && !was.allIn && unmoved(seat.position, was) && (was.bet ?? 0) >= top - CHIP)) this.check(seat.position, true, story);
    // The page was read too seldom to see everybody be asked. Only where the rules leave no doubt.
    if (!this.whole || street(after.boardCount) - street(before.boardCount) > 1) return; const free = live.filter(({ seat, was }) => (this.start.get(seat.position) ?? 0) > EPS && !(was.allIn && !(was.bet ?? 0)));
    if (free.length < 2) return;
    if (out(before) > 0) { if (top <= EPS) for (const { seat } of free) if (!this.acted.has(seat.position)) this.check(seat.position, true, story); return; }
    // Before the flop only the last to post has anything to check, and only if nobody raised it.
    const most = Math.max(0, ...this.posted.values()), last = [...this.posted].filter(([, amount]) => near(amount, most)); if (last.length !== 1 || most <= EPS || top > most + EPS) return; const [at] = last[0]!, able = free.filter(({ seat }) => (chips(seat) ?? 0) > EPS);
    if (able.length > 1 && able.some(({ seat }) => seat.position === at) && !this.acted.has(at)) this.check(at, true, story);
  }

  /** The clock of the player who was being waited for has stopped, or the turn has moved on. */
  private decided(seat: SeatState, was: SeatState, after: TableState): boolean { return was.deciding && !after.paused && this.asked === seat.position && (was.clock ? !seat.clock : !seat.deciding); }
  /** The most that anybody puts in before they are asked: twice the big blind, for a straddle. */
  private straddle(state: TableState): number { return state.bigBlind ? state.bigBlind * 2 + EPS : Infinity; }
  /** Nothing to call, somebody left to play against, and not twice on one street. */
  private mayCheck(seat: SeatState): boolean { return this.isLive(seat) && held(seat) > 0 && !seat.allIn && !this.checked.has(seat.position) && !this.acted.has(seat.position) && this.dealt.size > 1 && (this.put.get(seat.position) ?? 0) >= Math.max(0, ...this.put.values()) - CHIP; }
  private isLive(seat: SeatState): boolean { return !seat.folded && this.dealt.has(seat.position); }
  private check(at: number, sure: boolean, story: Told[]): void { if (this.checked.has(at)) return; this.checked.add(at); this.acted.add(at); this.between = false; story.push({ at, action: { type: 'check', position: at, sure } }); }

  private folds(pairs: Pair[], actions: TableAction[]): void { for (const { seat, was } of pairs) if (seat.folded && !was.folded) actions.push({ type: 'fold', position: seat.position, you: seat.you, cards: was.cards }); }
  private award(before: TableState, after: TableState, winners: number[], swept: number, actions: TableAction[], contested = after.seats.filter((seat) => this.isLive(seat)).length > 1): void {
    if (!winners.length) return; this.won = true; const prizes = after.seats.filter((seat) => winners.includes(seat.position)).map((seat) => seat.prize ?? NaN), given = prizes.reduce((sum, prize) => sum + prize, 0);
    // What the page says they get is what they get. Otherwise it is what was in the middle.
    actions.push({ type: 'award', winners, pot: given > 0 ? given : Math.max(before.pot ?? 0, after.pot ?? 0, (before.pot ?? 0) + swept), allIn: after.seats.some((seat) => seat.allIn) || before.seats.some((seat) => seat.allIn), contested });
  }

  /** Several people can have acted between two readings: they did so in turn, starting with whoever was being waited for. Blinds go down smallest first. */
  private tell(story: Told[], before: TableState, after: TableState, actions: TableAction[]): void {
    const first = before.seats.find((seat) => seat.deciding)?.position ?? (after.button ?? 0) + 1, posting = !this.begun, size = ({ action }: Told): number => (posting && action.type === 'bet' ? action.amount : 0);
    for (const { action } of story.map((told, index) => ({ ...told, index })).sort((a, b) => size(a) - size(b) || (a.at - first + 20) % 10 - (b.at - first + 20) % 10 || a.index - b.index)) actions.push(action);
  }

  /** Whose turn it has become. The same player can be last on one street and first on the next without their plate ever going out; their clock starts again. */
  private turns(after: TableState, previous: Map<number, SeatState>, actions: TableAction[]): void {
    const seat = after.seats.find((candidate) => candidate.deciding), was = seat && previous.get(seat.position);
    if (this.asked !== undefined && !after.paused) { const waited = after.seats.find((candidate) => candidate.position === this.asked), then = previous.get(this.asked); if (!waited?.deciding || (then?.clock && !waited.clock)) this.asked = undefined; }
    // Where turns are timed, somebody who is lit without a clock has already acted.
    this.timed ||= after.seats.some((candidate) => candidate.clock);
    if (seat && this.asked !== seat.position && (seat.clock || (!was?.deciding && (!this.timed || after.paused)))) { this.asked = seat.position; this.begun = true; actions.push({ type: 'turn', position: seat.position, you: seat.you }); }
  }
}

interface Pair { seat: SeatState; was: SeatState }
interface Told { at: number; action: TableAction }
const NOBODY = { cards: [] } as unknown as SeatState;
/** Seats in order round the table, beginning at `first`. */
const around = (seats: SeatState[], first: number): SeatState[] => [...seats].sort((a, b) => (a.position - first + 20) % 10 - (b.position - first + 20) % 10);
