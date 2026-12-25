import { piles, VALUES, type Pile } from './chips';

/** What the page has shown about one winner. */
export interface Claim {
  /** The figure on their winner's badge. */
  prize?: number;
  /** What they were seen to put in this hand. */
  paid: number;
  /** How much the number on their stack has gone up. */
  grown: number;
}
const cents = (value: number): number => Math.round(value * 100), total = (values: readonly number[]): number => values.reduce((sum, value) => sum + value, 0);

/**
 * What the page itself says each winner takes, believed only when its figures add up to the
 * pot (less a little, where the house takes a rake): a badge may count the whole share, or
 * only the profit on top of what that player had put in.
 */
export function stated(pot: number, claims: readonly Claim[]): number[] | undefined {
  // A badge that says nothing was won is as much of an answer as any other; one that is not there is none.
  const prizes = claims.map((claim) => Math.max(0, claim.prize ?? 0)), shown = claims.some((claim) => claim.prize !== undefined), all = pot > 0 && claims.every((claim) => claim.prize !== undefined);
  const readings = [...(shown ? [prizes, claims.map((claim, index) => prizes[index]! + claim.paid)] : []), claims.map((claim) => claim.grown)];
  return readings.find((reading) => (reading.every((value) => value > 0) || (all && reading === prizes)) && total(reading) <= pot * 1.005 && total(reading) >= pot * 0.9)?.map((value) => cents(value) / 100);
}

/**
 * How much of the pot each winner takes: what the page states, if it does. Otherwise the pot
 * is shared by the badges' proportions, and with no badges at all, evenly; the odd chips go to
 * the first winners. `unit` is the smallest amount in play.
 */
export function shares(pot: number, claims: readonly Claim[], unit = 1): number[] {
  const said = stated(pot, claims); if (said) return said;
  const prizes = claims.map((claim) => Math.max(0, claim.prize ?? 0));
  const weights = prizes.every((prize) => prize > 0) ? prizes : prizes.map(() => 1), step = Math.max(1, cents(unit)), whole = cents(pot);
  const found = weights.map((weight) => Math.floor((whole * weight) / total(weights) / step) * step);
  for (let index = 0, left = whole - total(found); left > 0; index = (index + 1) % found.length) { const odd = Math.min(step, left); found[index]! += odd; left -= odd; }
  return found.map((value) => value / 100);
}

export interface Cut { /** Chips of the heap that go to this winner, by index. */ taken: number[]; /** What the dealer adds to make it exact. */ change: Pile[] }

/**
 * Cut a heap of chips (each an index into VALUES) into piles worth exactly these amounts, the
 * way a dealer does: big chips first, shared evenly, and whatever will not divide is changed
 * for smaller ones. Equal shares always come out as the same chips. `left` goes to the dealer.
 */
export function divide(heap: readonly number[], amounts: readonly number[]): { cuts: Cut[]; left: number[] } {
  const need = amounts.map(cents), cuts: Cut[] = amounts.map(() => ({ taken: [], change: [] })), left: number[] = [];
  for (let kind = VALUES.length - 1; kind >= 0; kind--) {
    // From the top of each column down, so nothing is pulled out from under another chip.
    const found = heap.flatMap((held, index) => (held === kind ? [index] : [])).reverse(), value = cents(VALUES[kind]!), room = need.map((amount) => Math.floor(amount / value)), wanted = total(room);
    if (wanted > found.length) room.forEach((places, share) => { room[share] = Math.floor((found.length * places) / wanted); });
    let next = 0;
    room.forEach((count, share) => { cuts[share]!.taken.push(...found.slice(next, next + count)); need[share]! -= count * value; next += count; });
    left.push(...found.slice(next));
  }
  need.forEach((amount, share) => { if (amount > 0) cuts[share]!.change = piles(amount / 100, 400, false); });
  return { cuts, left };
}
