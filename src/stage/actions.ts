import type { Rect } from '../types';
import type { TableState } from '../adapter/pokernow/table-state';
import { Follower } from './follow';

/**
 * Table moments read from the page. They describe what the player has just watched
 * happen, in the order it happened; nothing here feeds back into the game.
 */
export type TableAction =
  /** `next`: on the street after the one that closed in the same reading. `amount` is everything they now have in front of them. */
  | { type: 'bet'; position: number; amount: number; added: number; first: boolean; next?: true }
  /** `sure` is false while the page has only stopped their clock, and could still be about to show something else. */
  | { type: 'check'; position: number; sure: boolean; next?: true }
  | { type: 'fold'; position: number; you: boolean; cards: Rect[] }
  | { type: 'all-in'; position: number }
  | { type: 'turn'; position: number; you: boolean }
  /** Chips everybody puts straight into the middle before the cards come. */
  | { type: 'ante'; bets: { position: number; amount: number; rect: Rect }[] }
  /** The part of a bet nobody could or would call goes back; `left` of it stays. */
  | { type: 'refund'; position: number; amount: number; left: number; rect: Rect }
  | { type: 'collect'; bets: { position: number; amount: number; rect: Rect }[] }
  | { type: 'deal'; positions: number[] }
  /** `contested`: at least two people still had a hand, so it was won by the better one. */
  | { type: 'award'; winners: number[]; pot: number; allIn: boolean; contested: boolean }
  /** `missed`: the last hand was never seen to end. */
  | { type: 'new-hand'; missed?: true };

/** What happened between two readings, for anyone who has seen nothing else of the hand. */
export function diffTable(before: TableState, after: TableState): TableAction[] {
  const follower = new Follower(); follower.read(before); return follower.read(after);
}

export type WinTier = 'small' | 'medium' | 'big';

/** How much ceremony a pot deserves, measured in big blinds. */
export function winTier(potInBigBlinds: number, allIn: boolean): WinTier {
  if (!Number.isFinite(potInBigBlinds)) return 'small';
  if (potInBigBlinds >= 80 || (allIn && potInBigBlinds >= 40)) return 'big';
  return potInBigBlinds >= 20 ? 'medium' : 'small';
}
