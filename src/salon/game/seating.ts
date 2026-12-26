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
export const LAYOUT = { cards: 0.385, cardGap: 0.056, stack: 0.31, stackRight: 0.225, bet: 0.62, button: 0.47, buttonRight: -0.21, board: { z: 0.04, gap: 0.16, scale: 1.6 }, /** Two boards: a little smaller, one row above the other the way the page has them. */ boards: { z: [-0.064, 0.118], gap: 0.136, scale: 1.34 }, pot: { x: 0, z: -0.235 }, deck: { x: 0.12, z: -0.56 }, muck: { x: 0.41, z: -0.43 }, burn: { x: 0.29, z: -0.5 }, /** Where the dealer's own chips come from and go to. */ bank: { x: -0.2, z: -0.60 } } as const;
/** Chips at a player's right hand, between them and the printed line. Yours are at your left, because PokerNow's buttons have the other lower corner of the screen, and as near the line as they can be without crossing it, because its chat has this one. Whoever sits at your left keeps theirs a little nearer themselves, so that the two are never taken for one. */
export const stackOf = (chair: number): { inward: number; right: number } => (chair === 0 ? { inward: 0.385, right: -0.262 } : chair === 1 ? { inward: 0.3, right: 0.165 } : { inward: LAYOUT.stack, right: LAYOUT.stackRight });
/** Where a player's plate belongs: on the table's edge behind their chips, where a drink would stand. `t` brings it in over the cloth, for players whose edge you cannot see from your chair. */
export const plateSpot = (seat: Spot, chair: number, t = 0): { x: number; z: number } => reach(seat, 0.045 + t * 0.6, stackOf(chair).right * 0.6 * (1 - t * 0.6));
/** Where somebody's cards go when they give them up. The two who sit beside the discards aim at the far side of them: past their own chips, and past each other's cards. */
export const muckOf = (chair: number): { x: number; z: number } => (chair === 6 ? { x: LAYOUT.muck.x - 0.02, z: LAYOUT.muck.z + 0.03 } : chair === 7 ? { x: LAYOUT.muck.x - 0.03, z: LAYOUT.muck.z + 0.07 } : LAYOUT.muck);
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

/** The turn and the river, in seconds: a card is burned, the hand comes back for the next, and brings it to its place in one movement, turning it over on the way. */
export const SNAP = { take: 0.26, burn: 0.24, back: 0.22, bring: 0.64 } as const;
/** How much a card from the deck still lies the way it did there, by how far it has come, in metres: flat until it is clear of the rest, and then on its own way. */
export const leaving = (gone: number): number => { const x = Math.min(1, Math.max(0, (gone - 0.05) / 0.16)); return 1 - x * x * (3 - 2 * x); };
/** That one movement, 0 to 1: how far the card has gone, how high it is held, how far it has turned, and how large it has become. */
export function snapped(t: number): { along: number; high: number; turned: number } {
  const x = Math.min(1, Math.max(0, t)), ease = (v: number): number => { const k = Math.min(1, Math.max(0, v)); return k * k * (3 - 2 * k); };
  // Quick away from the deck, flat until it has cleared it, and long in coming to rest; over by the time it is three quarters there, so that it is laid down, not dropped.
  return { along: 1 - (1 - ease(x ** 0.86)) ** 1.25, high: Math.sin(Math.PI * x ** 0.8) ** 1.3 * 0.05, turned: ease((x - 0.22) / 0.52) };
}

/** Where a hand lies once it has been turned over: in front of its owner, side by side, and the right way up for you, whoever's it is. */
/** Nearer hands look larger as it is, and those at the ends of the table would lie half out of view: they are laid further in. */
const SHOWN: readonly { size: number; in: number }[] = [{ size: 0.9, in: 0 }, { size: 0.76, in: 0 }, { size: 0.83, in: 0.2 }, { size: 0.92, in: 0.13 }, { size: 1, in: 0.05 }, { size: 1, in: 0 }, { size: 1, in: 0 }, { size: 0.92, in: 0.1 }, { size: 0.83, in: 0.2 }, { size: 0.76, in: 0 }];
export const shownScale = (count: number, chair = 1): number => (count < 3 ? 1.42 : count < 5 ? 1.16 : 1.0) * SHOWN[chair]!.size;
export function shownSpot(seat: Spot, chair: number, index: number, count: number): { x: number; z: number } { const middle = reach(seat, cardsOf(chair) + (chair === 0 ? 0.004 : 0.075), chair === 0 ? 0 : -0.035); return { x: middle.x - Math.sign(seat.nx) * SHOWN[chair]!.in + (index - (count - 1) / 2) * side(count) * shownScale(count, chair), z: middle.z }; }
/** From one card of a shown hand to the next, before they are enlarged. Two do not cover each other at all; of four or more every corner is clear. */
const side = (count: number): number => (count < 3 ? 0.0975 : 0.0655);
/** The ground a shown hand covers. */
export function shownArea(seat: Spot, chair: number, count: number, card: { width: number; height: number }): { x: number; z: number; wide: number; high: number } { const scale = shownScale(count, chair), first = shownSpot(seat, chair, 0, count), last = shownSpot(seat, chair, count - 1, count); return { x: (first.x + last.x) / 2, z: first.z, wide: last.x - first.x + card.width * scale, high: card.height * scale }; }

/** Where the arrow lies that says whose turn it is, and the figure beside it. `turn` 0 points away from you. */
export interface Pointing { x: number; z: number; turn: number; long: number; wide: number; figure: { x: number; z: number; wide: number; long: number } }
export function pointing(seat: Spot, chair: number, standing = false): Pointing {
  const long = 0.31, wide = 0.17, figure = { wide: 0.15, long: 0.185 };
  // Your own cards and chips are where the others' arrows go: yours lies to the right of them.
  // Someone who only watches stands behind that player, and has to see past their head.
  if (chair === 0) { const x = standing ? 0.4 : 0.25, z = standing ? 0.2 : 0.3; return { x, z, turn: standing ? Math.PI + 0.35 : Math.PI, long: 0.23, wide, figure: { ...figure, x: x + 0.135, z: z - 0.02 } }; }
  const at = reach(seat, 0.64), tail = reach(seat, 0.905); return { x: at.x, z: at.z, turn: Math.atan2(-seat.nx, -seat.nz), long, wide, figure: { ...figure, x: tail.x, z: tail.z } };
}
