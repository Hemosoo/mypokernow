import type { TableState } from '../../adapter/pokernow/table-state';
import { diffTable } from '../../stage/actions';
import type { CardIdentity } from '../../types';
import { chairOf } from './seating';

/** The table as the Salon thinks of it: chairs instead of page rectangles. */
export interface Sitter {
  chair: number; position: number; name: string; you: boolean;
  stack: number; /** What their winner's badge says. */ prize?: number; bet: number; checked: boolean; folded: boolean; allIn: boolean; winner: boolean; deciding: boolean; urgent: boolean;
  /** Hole cards in front of them: an identity only where the page is showing the face. */
  hand: (CardIdentity | undefined)[];
}
export interface View {
  viewpoint: number;
  /** Nobody at this table is you: you watch from chair 0, which is empty unless every seat is taken. */
  spectator: boolean;
  sitters: Map<number, Sitter>;
  board: (CardIdentity | undefined)[];
  /** A second board, when the hand has one (Double Board, Run It Twice): its cards by column, 0–4. It may start further along than the first. */
  second: ReadonlyMap<number, CardIdentity | undefined>;
  pot: number;
  button: number | undefined;
  open: number[];
  fourColour: boolean;
}

export function viewOf(state: TableState): View {
  const you = state.seats.find((seat) => seat.you), taken = new Set(state.seats.map((seat) => seat.position)), viewpoint = you?.position ?? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].find((position) => !taken.has(position)) ?? 1;
  const sitters = new Map<number, Sitter>();
  for (const seat of state.seats) {
    const chair = chairOf(seat.position, viewpoint);
    sitters.set(chair, { chair, position: seat.position, name: seat.name ?? `Seat ${seat.position}`, you: seat.you, stack: Math.max(0, seat.stack ?? 0), bet: Math.max(0, seat.bet ?? 0), checked: seat.check, folded: seat.folded, allIn: seat.allIn, winner: seat.winner, deciding: seat.deciding, urgent: seat.urgent,
      ...(seat.prize !== undefined ? { prize: seat.prize } : {}), hand: seat.hand ?? seat.cards.map(() => undefined) });
  }
  return { viewpoint, spectator: !you, sitters, board: (state.community ?? []).slice(0, 5), second: new Map((state.second ?? []).map(({ at, card }) => [at, card])), pot: Math.max(0, state.pot ?? 0), button: state.button === undefined ? undefined : chairOf(state.button, viewpoint), open: (state.open ?? []).map((position) => chairOf(position, viewpoint)), fourColour: Boolean(state.fourColor) };
}

export type Happening =
  | { type: 'clear' }
  | { type: 'join' | 'leave' | 'fold' | 'check' | 'turn' | 'all-in'; chair: number }
  | { type: 'button'; chair: number }
  | { type: 'deal'; chairs: number[]; each: number }
  | { type: 'bet'; chair: number; added: number; total: number }
  | { type: 'collect'; bets: { chair: number; amount: number }[] }
  | { type: 'board'; from: number; to: number }
  | { type: 'second'; columns: number[] }
  | { type: 'show'; chair: number }
  | { type: 'award'; chairs: number[]; amount: number };

/**
 * What a person watching would say just happened, in the order it must have happened: the
 * old hand is cleared before the new one is dealt, bets are swept before the next street,
 * the pot moves last. Returns 'reset' when the two readings do not follow from each other
 * (a different viewpoint, a board that changed under us), which means: lay it out afresh.
 */
export function happenings(before: { state: TableState; view: View }, after: { state: TableState; view: View }): Happening[] | 'reset' {
  const was = before.view, now = after.view;
  if (was.viewpoint !== now.viewpoint || was.spectator !== now.spectator) return 'reset';
  const same = (a: CardIdentity | undefined, b: CardIdentity | undefined): boolean => !a || !b || (a.rank === b.rank && a.suit === b.suit), wasOut = was.board.length + was.second.size, isOut = now.board.length + now.second.size;
  const continues = now.board.length >= was.board.length && was.board.every((card, index) => same(card, now.board[index])) && [...was.second].every(([column, card]) => now.second.has(column) && same(card, now.second.get(column)));
  if (!continues && isOut > 0) return 'reset';
  const chair = (position: number): number => chairOf(position, now.viewpoint), actions = diffTable(before.state, after.state), events: Happening[] = [];

  const newlyDealt: number[] = [], shown: number[] = [];
  const mucked: number[] = [];
  for (const sitter of now.sitters.values()) {
    const previous = was.sitters.get(sitter.chair);
    if (!previous || previous.name !== sitter.name) { if (previous) events.push({ type: 'leave', chair: sitter.chair }); events.push({ type: 'join', chair: sitter.chair }); }
    const had = previous && previous.name === sitter.name ? previous.hand.length : 0;
    // Your own folded cards stay on the page until the next ones replace them.
    if (sitter.hand.length > 0 && (had === 0 || previous!.folded) && !sitter.folded) newlyDealt.push(sitter.chair);
    if (had > 0 && sitter.hand.length === 0 && !sitter.folded) mucked.push(sitter.chair);
    if (!sitter.you && had > 0 && sitter.hand.some((card, index) => card && !previous!.hand[index])) shown.push(sitter.chair);
  }
  for (const sitter of was.sitters.values()) if (!now.sitters.has(sitter.chair)) events.push({ type: 'leave', chair: sitter.chair });

  const collect = actions.find((action) => action.type === 'collect'), award = actions.find((action) => action.type === 'award');
  // Two boards can be won one after the other: the first winner stepping down does not end a hand whose cards are still out.
  const over = (actions.some((action) => action.type === 'new-hand') && !(wasOut > 0 && isOut > 0)) || (wasOut > 0 && isOut === 0) || (mucked.length > 0 && isOut === 0);
  // Bets of the street that just closed, then folds and checks, are all older than a new board card.
  for (const action of actions) if (action.type === 'fold' || action.type === 'check' || action.type === 'all-in') events.push({ type: action.type, chair: chair(action.position) });
  // Cards that went without a fold (somebody stood up, or lost the showdown) are taken in too, while others still hold theirs.
  if (!over && [...now.sitters.values()].some((sitter) => sitter.hand.length > 0)) for (const seat of mucked) events.push({ type: 'fold', chair: seat });
  const bets = actions.flatMap((action) => (action.type === 'bet' ? [{ type: 'bet' as const, chair: chair(action.position), added: action.added, total: action.amount }] : []));
  if (collect?.type === 'collect') events.push({ type: 'collect', bets: collect.bets.map((bet) => ({ chair: chair(bet.position), amount: bet.amount })) });
  const boards = (): void => {
    if (now.board.length > was.board.length) events.push({ type: 'board', from: over ? 0 : was.board.length, to: now.board.length });
    const columns = [...now.second.keys()].filter((column) => over || !was.second.has(column)).sort((a, b) => a - b); if (columns.length) events.push({ type: 'second', columns });
  };
  // The last card and the win can arrive together: a pot is only ever paid for a board that is out.
  if (!over && !newlyDealt.length) boards();
  if (award?.type === 'award') events.push({ type: 'award', chairs: award.winners.map(chair), amount: award.pot });
  if (over) events.push({ type: 'clear' });
  if (now.button !== undefined && now.button !== was.button) events.push({ type: 'button', chair: now.button });
  if (over || newlyDealt.length > 0) events.push(...bets);
  if (newlyDealt.length) {
    // One card each, twice, starting at the button's left, the way a person deals.
    const start = now.button ?? 0, order = newlyDealt.sort((a, b) => ((a - start - 1 + 20) % 10) - ((b - start - 1 + 20) % 10));
    events.push({ type: 'deal', chairs: order, each: Math.max(...order.map((seat) => now.sitters.get(seat)!.hand.length)) });
  }
  if (over || newlyDealt.length) boards();
  if (!over && newlyDealt.length === 0) events.push(...bets);
  for (const seat of shown) events.push({ type: 'show', chair: seat });
  for (const action of actions) if (action.type === 'turn') events.push({ type: 'turn', chair: chair(action.position) });
  return events;
}
