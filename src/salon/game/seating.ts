/**
 * Where everyone sits. PokerNow numbers its seats 1–10 clockwise on screen. The Salon keeps
 * that order and turns the ring so the seat you watch from is chair 0; chairs 1–5 go round
 * to your left, the dealer stands between 5 and 6, and 6–9 come back up your right.
 * Chairs belong to positions, not to how many people are here, so nobody shuffles along
 * when a player arrives or leaves.
 */
export const CHAIRS = 10;
export const chairOf = (position: number, viewpoint: number): number => (((position - viewpoint) % CHAIRS) + CHAIRS) % CHAIRS;
export const positionOf = (chair: number, viewpoint: number): number => ((viewpoint - 1 + chair) % CHAIRS) + 1;

export interface Spot { x: number; z: number; /** Which way is outward, away from the table. */ nx: number; nz: number }
/** A place on the cloth in front of a chair: metres in from the rail, and across to that player's right. */
export function reach(seat: Spot, inward: number, right = 0): { x: number; z: number; turn: number } {
  // The player faces −n; their right hand is n turned a quarter clockwise seen from above.
  return { x: seat.x - seat.nx * inward + seat.nz * right, z: seat.z - seat.nz * inward - seat.nx * right, turn: Math.atan2(seat.nx, seat.nz) };
}

/** Distances in from the rail, shared by hands, cards and chips so they always meet. */
export const LAYOUT = { cards: 0.385, cardGap: 0.056, stack: 0.31, stackRight: 0.225, bet: 0.62, button: 0.47, buttonRight: -0.21, board: { z: 0.03, gap: 0.142, scale: 1.42 }, /** Two boards: a little smaller, one row above the other the way the page has them. */ boards: { z: [-0.074, 0.096], gap: 0.123, scale: 1.2 }, pot: { x: 0, z: -0.235 }, deck: { x: 0.12, z: -0.56 }, muck: { x: 0.40, z: -0.47 }, burn: { x: 0.29, z: -0.5 }, /** Where the dealer's own chips come from and go to. */ bank: { x: -0.2, z: -0.60 } } as const;
/** Chips at a player's right hand. Yours are at your left and further in: PokerNow's buttons have one lower corner of the screen and its chat has the other. */
export const stackOf = (chair: number): { inward: number; right: number } => (chair === 0 ? { inward: 0.505, right: -0.275 } : { inward: LAYOUT.stack, right: LAYOUT.stackRight });
/** Your cards lie a little further in than anyone else's, for the same reason. */
export const cardsOf = (chair: number): number => (chair === 0 ? 0.485 : LAYOUT.cards);
/** Your bet goes in left of your cards, where your arm does not have to cross them. */
export const betAside = (chair: number): number => (chair === 0 ? -0.16 : 0.02);
export const betOf = (chair: number): number => (chair === 0 ? 0.665 : LAYOUT.bet);
/** `row` 0 is the only board, or the first of two; `two` says whether there is a second. */
export const boardSpot = (index: number, row = 0, two = false): { x: number; z: number } => (two ? { x: (index - 2) * LAYOUT.boards.gap, z: LAYOUT.boards.z[row]! } : { x: (index - 2) * LAYOUT.board.gap, z: LAYOUT.board.z });
export const boardScale = (two: boolean): number => (two ? LAYOUT.boards.scale : LAYOUT.board.scale);
/** Dealing a street, in seconds: the cards are brought off the deck under the hand, turned over, and from `spread` on drawn `across` into their places. Cards and hand share these. */
export const STREET = { bring: 0.42, turn: 0.48, over: 0.32, spread: 0.84, across: 0.38 } as const;
