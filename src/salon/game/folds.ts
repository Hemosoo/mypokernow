import { boardGround, shove, type Point, type Shove } from './slide';

/**
 * Three ways of throwing a hand away, of two kinds. A push keeps the hand on the cards and
 * lets them slide the rest of the way: they never turn. The other two are throws: the cards
 * are picked up, drawn back, and flicked off the fingers, and only cards that have left the
 * cloth spin. Hand and cards read their place from the same functions, so they are together
 * exactly until the fingers open.
 */
export const FOLDS = ['spin', 'push', 'reverse'] as const;
export type FoldStyle = (typeof FOLDS)[number];
/** Whole turns a thrown card makes on the way, clockwise from above when negative. */
export const TURNS: Record<FoldStyle, number> = { spin: -2, push: 0, reverse: 2 };
/** Seconds for the hand to come down on the cards and draw them together. */
export const GRAB = 0.36;
/** Seconds to pick them up and draw them back. */
export const LIFT = 0.2;
/** Seconds they slide on the cloth once they have come down. */
const SLIDE = 0.26;
/** Cards do not drop like stones: the air under them holds them up. */
const FALL = 4.6;
const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value)), smooth = (t: number): number => { const x = clamp(t, 0, 1); return x * x * (3 - 2 * x); };

/** A push over the cloth, for cards with `distance` metres to go. */
export const pushing = (distance: number): Shove => shove(distance, Math.min(0.27, distance * 0.5), (2 * distance) / clamp(1.2 + distance * 0.7, 1.3, 2.4));

/** A throw, for cards with `distance` metres to go. Seconds, metres, and metres a second. */
export interface Throw { distance: number; back: number; swing: number; speed: number; flick: number; air: number; high: number; rise: number; /** Seconds from picking up to letting go. */ leave: number; /** Seconds from picking up to lying still. */ total: number }
export function throwing(distance: number): Throw {
  const air = clamp(0.12 + 0.22 * distance, 0.18, 0.48), swing = clamp(0.3 * distance, 0.09, 0.22), back = Math.min(0.06, 0.12 * distance), speed = (distance - swing) / (air + SLIDE / 2), flick = (2 * (swing + back)) / speed, high = 0.085, leave = LIFT + flick;
  return { distance, back, swing, speed, flick, air, high, rise: (FALL * air * air * 0.5 - high) / air, leave, total: leave + air + SLIDE };
}
export interface Held { /** Metres towards the discards. */ along: number; /** Metres above the cloth. */ high: number; /** 0 straight, 1 cocked, −1 through. */ wrist: number }
/** The hand, `t` seconds after it began to pick the cards up. */
export function wielding(plan: Throw, t: number): Held {
  if (t <= 0) return { along: 0, high: 0, wrist: 0 }; const { back, swing, flick, high, rise, speed, leave } = plan;
  if (t < LIFT) { const p = smooth(t / LIFT); return { along: -back * p, high: high * 0.8 * p, wrist: p }; }
  if (t < leave) { const u = (t - LIFT) / flick; /* Level at first, climbing at the end exactly as fast as the cards then do. */ return { along: -back + (swing + back) * u * u, high: high * (0.8 + 0.2 * u * u * (3 - 2 * u)) + rise * flick * (u * u * u - u * u), wrist: 1 - 2 * u * u }; }
  const follow = 0.1, stop = (2 * follow) / speed, q = Math.min(1, (t - leave) / stop); return { along: swing + follow * (1 - (1 - q) ** 2), high: high * (1 - 0.45 * smooth((t - leave) / 0.4)), wrist: -1 };
}
/** The cards by then; `turned` is how much of their spinning they have done. */
export function flying(plan: Throw, t: number): Held & { turned: number } {
  if (t <= plan.leave) return { ...wielding(plan, t), turned: 0 }; const s = t - plan.leave, { air, swing, speed, high, rise } = plan, whole = air + SLIDE / 2;
  if (s < air) return { along: swing + speed * s, high: Math.max(0, high + rise * s - FALL * s * s * 0.5), wrist: -1, turned: s / whole };
  const q = Math.min(1, (s - air) / SLIDE), on = SLIDE * (q - (q * q) / 2); return { along: swing + speed * (air + on), high: 0, wrist: -1, turned: (air + on) / whole };
}

/** Whether cards could be slid from here to there without running into the board, or anything else in the way. */
export function clearWay(from: Point, to: Point, board: 'none' | 'one' | 'two', things: readonly (Point & { r: number })[]): boolean {
  const ground = board === 'none' ? undefined : boardGround(board === 'two', 0.05); for (let i = 1; i <= 40; i++) {
    const x = from.x + ((to.x - from.x) * i) / 40, z = from.z + ((to.z - from.z) * i) / 40; if (ground && x > ground.left && x < ground.right && z > ground.top && z < ground.foot) return false;
    if (things.some((thing) => Math.hypot(thing.x - x, thing.z - z) < thing.r + 0.05)) return false;
  } return true;
}
/** Never the same one twice running, and a push only where there is room to slide: `roll` is a random number from 0 to 1. */
export function nextFold(last: FoldStyle | undefined, roll: number, clear = true): FoldStyle { const left = FOLDS.filter((style) => style !== last && (clear || style !== 'push')); return left[Math.min(left.length - 1, Math.floor(roll * left.length))]!; }
