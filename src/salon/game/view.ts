import type { Mark, TableState } from '../../adapter/pokernow/table-state';
import { diffTable, type TableAction } from '../../stage/actions';
import type { CardIdentity } from '../../types';
import { chairOf } from './seating';

/** The table as the Salon thinks of it: chairs instead of page rectangles. */
export interface Sitter {
  chair: number; position: number; name: string; you: boolean;
  stack: number; /** What their winner's badge says. */ prize?: number; bet: number; checked: boolean; folded: boolean; /** Not at the table, only their chips are. Nobody leaves a hand they are still in. */ away: boolean; allIn: boolean; winner: boolean; deciding: boolean; urgent: boolean;
  /** Hole cards in front of them: an identity only where the page is showing the face. */
  hand: (CardIdentity | undefined)[];
  /** Which of them the page has picked out as part of the best hand, or as not part of it. */
  marks: readonly Mark[];
}
export interface View {
  viewpoint: number;
  /** Nobody at this table is you: you watch from chair 0, which is empty unless every seat is taken. */
  spectator: boolean;
  sitters: Map<number, Sitter>;
  board: (CardIdentity | undefined)[];
  /** A second board, when the hand has one (Double Board, Run It Twice): its cards by column, 0–4. It may start further along than the first. */
  second: ReadonlyMap<number, CardIdentity | undefined>;
  /** The same for the community cards, by column, for each board. */
  marks: readonly (readonly Mark[])[];
  pot: number;
  button: number | undefined;
  open: number[];
  fourColour: boolean;
}

/** `keep`: where somebody watching has been standing. They stay there until that chair is taken. */
export function viewOf(state: TableState, keep?: number): View {
  const you = state.seats.find((seat) => seat.you), taken = new Set(state.seats.map((seat) => seat.position)), viewpoint = you?.position ?? [...(keep === undefined ? [] : [keep]), 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].find((position) => !taken.has(position)) ?? 1;
  const sitters = new Map<number, Sitter>();
  for (const seat of state.seats) {
    const chair = chairOf(seat.position, viewpoint);
    sitters.set(chair, { chair, position: seat.position, name: seat.name ?? `Seat ${seat.position}`, you: seat.you, stack: Math.max(0, seat.stack ?? 0), bet: Math.max(0, seat.bet ?? 0), checked: seat.check, folded: seat.folded, away: Boolean(seat.away) && !seat.you && !seat.winner && !seat.deciding && !seat.cards.length && !(seat.bet && seat.bet > 0), allIn: seat.allIn, winner: seat.winner, deciding: seat.deciding, urgent: seat.urgent,
      ...(seat.prize !== undefined ? { prize: seat.prize } : {}), hand: seat.hand ?? seat.cards.map(() => undefined), marks: seat.marks ?? [] });
  }
  return { viewpoint, spectator: !you, sitters, board: (state.community ?? []).slice(0, 5), second: new Map((state.second ?? []).map(({ at, card }) => [at, card])), marks: [state.marks ?? [], (state.second ?? []).reduce<Mark[]>((marks, { at, mark }) => { marks[at] = mark; return marks; }, [])], pot: Math.max(0, state.pot ?? 0), button: state.button === undefined ? undefined : chairOf(state.button, viewpoint), open: (state.open ?? []).map((position) => chairOf(position, viewpoint)), fourColour: Boolean(state.fourColor) };
}

export type Happening =
  | { type: 'clear' }
  | { type: 'join' | 'leave' | 'fold' | 'turn' | 'all-in'; chair: number }
  /** `sure` is false while it could still turn out to have been something else. */
  | { type: 'check'; chair: number; sure: boolean }
  | { type: 'button'; chair: number }
  | { type: 'deal'; chairs: number[]; each: number }
  | { type: 'bet'; chair: number; added: number; total: number }
  /** Straight into the middle, from everybody at once. */
  | { type: 'ante'; bets: { chair: number; amount: number }[] }
  /** Part of a bet nobody called goes back to its owner; `left` stays in front of them. */
  | { type: 'refund'; chair: number; amount: number; left: number }
  | { type: 'collect'; bets: { chair: number; amount: number }[] }
  | { type: 'board'; from: number; to: number }
  | { type: 'second'; columns: number[] }
  /** These of their cards are turned over for everyone. */
  | { type: 'show'; chair: number; cards: number[] }
  /** `muck`: the winner nobody was left to show a hand to. Their cards go while the pot comes. */
  | { type: 'award'; chairs: number[]; amount: number; muck?: number };

/**
 * What a person watching would say just happened, in the order it must have happened. The
 * page can put a whole evening's worth down at once: the last check, everybody's cards and
 * the winner arrive together. At a table they come one after another: people act in turn, what
 * nobody called goes back, bets are swept, the next card comes, hands are turned over, and only
 * then is the pot pushed; the old hand is cleared before the new one is dealt. Returns 'reset'
 * when the two readings do not follow from each other (a different viewpoint, a board that
 * changed under us, a hand whose end was never seen), which means: lay it out afresh.
 */
export function happenings(before: { state: TableState; view: View }, after: { state: TableState; view: View }, actions: TableAction[] = diffTable(before.state, after.state)): Happening[] | 'reset' {
  const was = before.view, now = after.view;
  if (was.viewpoint !== now.viewpoint || was.spectator !== now.spectator) return 'reset';
  const same = (a: CardIdentity | undefined, b: CardIdentity | undefined): boolean => !a || !b || (a.rank === b.rank && a.suit === b.suit), isOut = now.board.length + now.second.size;
  const continues = now.board.length >= was.board.length && was.board.every((card, index) => same(card, now.board[index])) && [...was.second].every(([column, card]) => now.second.has(column) && same(card, now.second.get(column)));
  if (!continues && isOut > 0) return 'reset';
  const ended = actions.find((action) => action.type === 'new-hand'), over = Boolean(ended); if (ended?.type === 'new-hand' && ended.missed) return 'reset';
  const chair = (position: number): number => chairOf(position, now.viewpoint), events: Happening[] = [], award = actions.find((action) => action.type === 'award'), allIn = [was, now].some((view) => [...view.sitters.values()].some((sitter) => sitter.allIn));

  const dealt = actions.flatMap((action) => (action.type === 'deal' ? action.positions.map(chair) : [])), shown: { chair: number; cards: number[] }[] = [], mucked: number[] = [];
  for (const sitter of now.sitters.values()) {
    const previous = was.sitters.get(sitter.chair), here = previous?.name === sitter.name;
    if (!here) { if (previous) events.push({ type: 'leave', chair: sitter.chair }); events.push({ type: 'join', chair: sitter.chair }); }
    const had = here ? previous!.hand : [];
    if (had.length > 0 && sitter.hand.length === 0 && !sitter.folded) mucked.push(sitter.chair);
    // A hand that was folded has gone from the table. If somebody shows it afterwards, that is seen beside their name, not acted out.
    if (!sitter.you && !sitter.folded && here && !dealt.includes(sitter.chair)) { const cards = sitter.hand.flatMap((card, index) => (card && !had[index] ? [index] : [])); if (cards.length) shown.push({ chair: sitter.chair, cards }); }
  }
  for (const sitter of was.sitters.values()) if (!now.sitters.has(sitter.chair)) events.push({ type: 'leave', chair: sitter.chair });
  const alone = award?.type === 'award' && !award.contested && award.winners.length === 1 ? chair(award.winners[0]!) : undefined; if (alone !== undefined && shown.some((hand) => hand.chair === alone)) shown.splice(shown.findIndex((hand) => hand.chair === alone), 1);

  const mine = yours(was, now, before.state, after.state, award?.type === 'award' ? award : undefined, shown.length > 0); if (mine) shown.push(mine);
  // Round the table from the button's left.
  const left = (seat: number): number => (seat - (now.button ?? 0) - 1 + 20) % 10;
  const show = (): void => { for (const hand of shown.sort((a, b) => left(a.chair) - left(b.chair))) events.push({ type: 'show', ...hand }); shown.length = 0; };
  const boards = (): void => {
    if (now.board.length > was.board.length || (over && now.board.length)) events.push({ type: 'board', from: over ? 0 : was.board.length, to: now.board.length });
    const columns = [...now.second.keys()].filter((column) => over || !was.second.has(column)).sort((a, b) => a - b); if (columns.length) events.push({ type: 'second', columns });
  };
  const said = (later: boolean): void => {
    for (const action of actions) switch (action.type) {
      case 'fold': case 'all-in': if (!later) events.push({ type: action.type, chair: chair(action.position) }); break;
      case 'check': if (Boolean(action.next) === later) events.push({ type: 'check', chair: chair(action.position), sure: action.sure }); break;
      case 'bet': if (Boolean(action.next) === later) events.push({ type: 'bet', chair: chair(action.position), added: action.added, total: action.amount }); break;
      case 'ante': if (!later) events.push({ type: 'ante', bets: action.bets.map((bet) => ({ chair: chair(bet.position), amount: bet.amount })) }); break;
      case 'refund': if (!later) events.push({ type: 'refund', chair: chair(action.position), amount: action.amount, left: action.left }); break;
      case 'collect': if (!later) events.push({ type: 'collect', bets: action.bets.map((bet) => ({ chair: chair(bet.position), amount: bet.amount })) }); break;
      default: break;
    }
  };
  if (over) events.push({ type: 'clear' });
  if (now.button !== undefined && now.button !== was.button) events.push({ type: 'button', chair: now.button });
  said(false);
  if (dealt.length) {
    // One card each, twice, starting at the button's left, the way a person deals.
    const order = dealt.sort((a, b) => left(a) - left(b)); events.push({ type: 'deal', chairs: order, each: Math.max(...order.map((seat) => now.sitters.get(seat)!.hand.length)) });
  }
  // With nobody left to bet, hands are turned over first and the rest of the board comes after.
  if (allIn) show(); boards(); show();
  // Cards that went without a fold (somebody stood up, or lost the showdown) are taken in too, while others still hold theirs.
  if (!over && [...now.sitters.values()].some((sitter) => sitter.hand.length > 0)) for (const seat of mucked) events.push({ type: 'fold', chair: seat });
  if (award?.type === 'award') events.push({ type: 'award', chairs: award.winners.map(chair), amount: award.pot, ...(alone !== undefined && was.sitters.get(alone)?.hand.length ? { muck: alone } : {}) });
  said(true);
  for (const action of actions) if (action.type === 'turn') events.push({ type: 'turn', chair: chair(action.position) });
  return events;
}

/**
 * Whether your own cards go down on the table for everybody. The page shows them to you all
 * along, so this follows from the rules: you turn them over when the others do because nobody
 * can bet any more, when you win against somebody who stayed in, and when you lose and the page
 * is not still asking whether you want to show them; or when you press one of its buttons. Not
 * once you have folded, when they are no longer on the table; nor when you win because everyone
 * else has, as your cards go then too.
 */
function yours(was: View, now: View, before: TableState, after: TableState, award: { contested: boolean } | undefined, others: boolean): { chair: number; cards: number[] } | undefined {
  const you = now.spectator ? undefined : now.sitters.get(0), had = was.sitters.get(0); if (!you?.you || you.folded || !you.hand.length) return undefined; const all = you.hand.map((_, index) => index);
  if (award && !award.contested && you.winner) return undefined;
  const pressed = all.filter((index) => after.showing?.[index] && !before.showing?.[index]); if (pressed.length) return { chair: 0, cards: pressed };
  if (!had?.hand.length) return undefined;
  if (award) return award.contested && (you.winner || !after.showing || after.showing.every(Boolean)) ? { chair: 0, cards: all } : undefined;
  return others && ![...was.sitters.values()].some((sitter) => sitter.winner) ? { chair: 0, cards: all } : undefined;
}
