import type { Box } from './spread';

/** A plate looking for its place. Its foot is a point; the box says how far it reaches from there. */
export interface Seeker {
  /** Where the foot would be on the screen: 0 on the table's edge behind the player's chips, 1 as far in as it may come. Undefined when that is behind you. */
  at(t: number): { x: number; y: number } | undefined;
  left: number; right: number; up: number;
  /** Height kept over it for what the page may write there. */
  over?: number;
  /** Room kept beside it for the cards its owner may show, so that nobody moves when they do. */
  spare?: { left: number; right: number };
  /** Which side of you its owner sits on, and how far round: 0 straight across. Names down a side stay in the order people sit. */
  seat?: { side: -1 | 1; round: number };
  /** Where it was put last time; it is not moved again for a small gain. */
  was?: { x: number; y: number } | undefined;
}
/** Every way of stepping aside, nearest first. */
const STEPS = Array.from({ length: 13 * 35 }, (_, n) => { const x = ((n % 13) - 6) * 16, y = (Math.floor(n / 13) - 17) * 10; return { x, y, far: Math.hypot(x, y * 1.2) }; }).sort((a, b) => a.far - b.far);
const FAR_IN = 70;
/** What it costs to lie where somebody's cards may come, and to be out of order. */
const CROWDED = 45, MUDDLED = 110;
/** What it costs to cover, wholly, a hand that may come to lie open on the table. */
const OVER = 130;
const share = (box: Box, of: Box): number => (Math.max(0, Math.min(box.right, of.right) - Math.max(box.left, of.left)) * Math.max(0, Math.min(box.bottom, of.bottom) - Math.max(box.top, of.top))) / Math.max(1, (of.right - of.left) * (of.bottom - of.top));

/**
 * Give every plate a place of its own on the table, as you see it when you look straight
 * ahead: as near to its player's chips as can be, all of it in the window, over nothing that
 * has to be seen or pressed, and none over another. Done once and then left alone; turning
 * your head moves the table, and the plates go with it. In the order given. `light` are
 * things only a plate itself must not cover: shown cards may lie over a bet for a moment. `hands` are where
 * people's cards lie once they are open: covered only if there is no better place near by. Pure.
 */
export function settle(plates: readonly Seeker[], taken: readonly Box[], light: readonly Box[], area: Box, gap = 5, hands: readonly Box[] = []): { x: number; y: number }[] {
  const solid = [...taken], airy = [...taken], placed: { side: number; round: number; y: number }[] = [], hits = (box: Box, among: readonly Box[]): boolean => among.some((other) => box.left < other.right + gap && box.right > other.left - gap && box.top < other.bottom + gap && box.bottom > other.top - gap);
  const muddle = (seat: Seeker['seat'], y: number): number => { let cost = 0; if (seat) for (const other of placed) if (other.side === seat.side && other.round !== seat.round) { const wrong = other.round < seat.round ? other.y - y : y - other.y; if (wrong > 2) cost += MUDDLED + wrong; } return cost; };
  return plates.map(({ at, left, right, up, was, spare, over = 0, seat }) => {
    const box = (x: number, y: number): Box => ({ left: x - left, right: x + right, top: y - up, bottom: y }), whole = (x: number, y: number): Box => ({ left: x - left - (spare?.left ?? 0), right: x + right + (spare?.right ?? 0), top: y - up - over, bottom: y }); let best: { x: number; y: number } | undefined, least = Infinity, last: { x: number; y: number } | undefined;
    for (let i = 0; i <= 14; i++) {
      const base = at(i / 14); if (!base) continue; last = base; const inward = (i / 14) * FAR_IN;
      for (const step of STEPS) {
        if (inward + step.far >= least) break; const x = base.x + step.x, y = base.y + step.y, put = box(x, y);
        if (put.left < area.left || put.right > area.right || put.top < area.top || put.bottom > area.bottom || hits(put, solid) || hits(put, light)) continue;
        const cost = inward + step.far + muddle(seat, y) + (was ? Math.min(40, Math.hypot(x - was.x, y - was.y) * 0.3) : 0); if (cost >= least) continue; const all = whole(x, y), total = cost + (hits(all, airy) ? CROWDED : 0) + hands.reduce((sum, hand) => sum + share(all, hand), 0) * OVER; if (total < least) { best = { x, y }; least = total; }
      }
    }
    // A window with no room for everybody: at least inside it.
    const end = best ?? { x: Math.min(area.right - right, Math.max(area.left + left, last?.x ?? (area.left + area.right) / 2)), y: Math.min(area.bottom, Math.max(area.top + up + over, last?.y ?? area.bottom)) }; solid.push(box(end.x, end.y)); airy.push(whole(end.x, end.y)); if (seat) placed.push({ ...seat, y: end.y }); return end;
  });
}

/**
 * Plates of people you have turned away from, in a column down one side of the window: in the
 * order given, each as near to the height it asks for as the others allow, all of them
 * between `top` and `bottom`, drawn smaller when there are too many. Feet and scale. Pure.
 */
export function stack(column: readonly { y: number; h: number }[], top: number, bottom: number, gap = 5): { ys: number[]; scale: number } {
  const total = column.reduce((sum, { h }) => sum + h, 0), room = Math.max(1, bottom - top - gap * Math.max(0, column.length - 1)), scale = Math.max(0.55, Math.min(1, room / Math.max(1, total))), ys: number[] = []; let edge = top;
  for (const { y, h } of column) { const foot = Math.max(y, edge + h * scale); ys.push(foot); edge = foot + gap; }
  let limit = bottom; for (let i = ys.length - 1; i >= 0; i--) { ys[i] = Math.min(ys[i]!, limit); limit = ys[i]! - column[i]!.h * scale - gap; }
  return { ys, scale };
}
/** The tallest stretch between things in the way, from `top` to `bottom`. Pure. */
export function opening(walls: readonly Box[], top: number, bottom: number): { top: number; bottom: number } {
  let from = top, best = { top, bottom: top }; const end = (to: number): void => { if (to - from > best.bottom - best.top) best = { top: from, bottom: to }; };
  for (const wall of [...walls].sort((a, b) => a.top - b.top)) { if (wall.top > from) end(Math.min(wall.top, bottom)); from = Math.max(from, wall.bottom); } end(bottom);
  return best.bottom > best.top ? best : { top, bottom };
}
