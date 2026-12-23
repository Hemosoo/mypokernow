/** Turning amounts of money into chips a person would actually have in front of them. */
export const VALUES = [0.01, 0.05, 0.25, 1, 5, 25, 100, 500, 1000, 5000, 25000, 100000, 500000, 1000000] as const;

export interface Pile { /** Index into VALUES. */ kind: number; count: number }
const cents = (value: number): number => Math.round(value * 100);

/**
 * Chips for an amount, most valuable first. `limit` caps the pieces: a huge stack gets
 * bigger chips, not a taller wall. A stack also keeps some change, broken from its larger
 * chips, because nobody sits down with four plaques.
 */
export function piles(amount: number, limit = 60, change = true): Pile[] {
  let left = cents(amount);
  if (!Number.isFinite(left) || left <= 0) return [];
  const counts = new Map<number, number>();
  for (let kind = VALUES.length - 1; kind >= 0; kind--) {
    const value = cents(VALUES[kind]!), count = Math.floor(left / value);
    if (count) { counts.set(kind, count); left -= count * value; }
  }
  if (change) {
    // Break the smallest big chip downwards while there is room for more pieces.
    for (let round = 0; round < 6; round++) {
      const total = [...counts.values()].reduce((sum, count) => sum + count, 0), kinds = [...counts.keys()].sort((a, b) => b - a);
      const from = kinds.find((kind) => kind > 0 && cents(VALUES[kind]!) % cents(VALUES[kind - 1]!) === 0 && (counts.get(kind)! > 1 || kinds.length < 3) && (counts.get(kind - 1) ?? 0) < 12);
      if (from === undefined) break;
      const ratio = cents(VALUES[from]!) / cents(VALUES[from - 1]!);
      if (total - 1 + ratio > limit * 0.62) break;
      counts.set(from, counts.get(from)! - 1); counts.set(from - 1, (counts.get(from - 1) ?? 0) + ratio);
      if (!counts.get(from)) counts.delete(from);
    }
  }
  const sorted = [...counts].sort((a, b) => b[0] - a[0]).map(([kind, count]) => ({ kind, count }));
  let room = limit;
  return sorted.map((pile) => { const count = Math.min(pile.count, Math.max(0, room)); room -= count; return { kind: pile.kind, count }; }).filter((pile) => pile.count > 0);
}

/** Columns of at most `height` chips, each of one kind, tallest value nearest the player. */
export function columns(found: Pile[], height = 16): Pile[] {
  const result: Pile[] = [];
  for (const pile of found) for (let left = pile.count; left > 0; left -= height) result.push({ kind: pile.kind, count: Math.min(height, left) });
  return result;
}
export const worth = (found: Pile[]): number => found.reduce((sum, pile) => sum + VALUES[pile.kind]! * pile.count, 0);
