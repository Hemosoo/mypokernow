import { boardGround, shove, type Point, type Shove } from './slide';

/**
 * Two ways of giving a hand up. A push: a flat hand slides the cards forward over the cloth
 * and lets them glide the rest of the way; they never leave the table and never spin. A
 * throw: the cards are pinched, picked well up off the table and drawn back, the wrist cocks,
 * snaps, and lets go, and they sail through the air spinning. Only a throw spins. Hand and
 * cards read their place from the same functions, so they are together exactly until the
 * fingers open.
 */
export const FOLDS = ['push', 'throw'] as const;
export type FoldStyle = (typeof FOLDS)[number];
/** Whole turns a thrown card makes on the way, clockwise from above: the way a right hand sends them off. */
export const TURNS = -2;
/** How far the wrist is turned back before it snaps, in radians. */
export const COCK = 0.62;
/** How far the front of the cards is raised while they are held up, in radians. */
export const TILT = 0.36;
/** Seconds for the hand to come down on the cards and draw them together. */
export const GRAB = 0.36;
/** Seconds to pick them up and draw them back, up to where the wrist snaps. */
export const LIFT = 0.36;
/** Seconds they slide on the cloth once they have come down. */
const SLIDE = 0.26;
/** Cards do not drop like stones: the air under them holds them up. */
const FALL = 4.6;
const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value)), smooth = (t: number): number => { const x = clamp(t, 0, 1); return x * x * (3 - 2 * x); };

/** How far a hand goes on after it has let go of what it pushed. */
export const FOLLOW = 0.05;
/** Which hand pushes, and how far it can go with the cards before it would touch its owner's chips. */
export interface Push { hand: 'left' | 'right'; room: number }
/** The shortest way a hand can go with the cards and still be seen to push them. */
export const SHORTEST = 0.09;
/** A push over the cloth, for cards with `distance` metres to go. The hand lets go of them after `room` metres at the latest. */
export const pushing = (distance: number, room = Infinity): Shove => shove(distance, Math.min(0.27, distance * 0.5, room), (2 * distance) / clamp(1.2 + distance * 0.7, 1.3, 2.4));

/** A throw, for cards with `distance` metres to go. Seconds, metres, and metres a second. */
export interface Throw { distance: number; back: number; swing: number; speed: number; flick: number; air: number; high: number; rise: number; /** Seconds from picking up to letting go. */ leave: number; /** Seconds from picking up to lying still. */ total: number }
export function throwing(distance: number): Throw {
  // The hand itself goes hardly further than it was drawn back: it is the wrist that sends them.
  const air = clamp(0.24 + 0.2 * distance, 0.3, 0.52), swing = clamp(0.1 * distance, 0.045, 0.1), back = clamp(0.11 * distance, 0.05, 0.09), speed = (distance - swing) / (air + SLIDE / 2), flick = (2 * (swing + back)) / speed, high = 0.16, leave = LIFT + flick;
  return { distance, back, swing, speed, flick, air, high, rise: (FALL * air * air * 0.5 - high) / air, leave, total: leave + air + SLIDE };
}
export interface Held { /** Metres towards the discards. */ along: number; /** Metres above the cloth. */ high: number; /** 0 straight, 1 cocked, −1 through. */ wrist: number; /** 1 with the front of the cards raised, 0 level. */ tilt: number }
/** The hand, `t` seconds after it began to pick the cards up. */
export function wielding(plan: Throw, t: number): Held {
  if (t <= 0) return { along: 0, high: 0, wrist: 0, tilt: 0 }; const { back, swing, flick, high, rise, speed, leave } = plan;
  // Up first and then back, so that it is plainly picked up; the wrist cocks last.
  if (t < LIFT) { const p = t / LIFT; return { along: -back * smooth((p - 0.15) / 0.85), high: high * 0.94 * smooth(p / 0.8), wrist: smooth((p - 0.3) / 0.7), tilt: smooth(p / 0.6) }; }
  if (t < leave) { const u = (t - LIFT) / flick; /* Level at first, climbing at the end exactly as fast as the cards then do. */ return { along: -back + (swing + back) * u * u, high: high * (0.94 + 0.06 * u * u * (3 - 2 * u)) + rise * flick * (u * u * u - u * u), wrist: 1 - 2 * u * u, tilt: 1 - 0.75 * u * u }; }
  // Through with it, and the open hand hangs there a moment before it goes home.
  const follow = 0.09, stop = (2 * follow) / speed, q = Math.min(1, (t - leave) / stop); return { along: swing + follow * (1 - (1 - q) ** 2), high: high * (1 - 0.3 * smooth((t - leave - 0.1) / 0.35)), wrist: -1, tilt: 0.25 };
}
/** The cards by then; `turned` is how much of their spinning they have done. */
export function flying(plan: Throw, t: number): Held & { turned: number } {
  if (t <= plan.leave) return { ...wielding(plan, t), turned: 0 }; const s = t - plan.leave, { air, swing, speed, high, rise } = plan, whole = air + SLIDE / 2;
  if (s < air) return { along: swing + speed * s, high: Math.max(0, high + rise * s - FALL * s * s * 0.5), wrist: -1, tilt: 0.25 * (1 - smooth(s / air)), turned: s / whole };
  const q = Math.min(1, (s - air) / SLIDE), on = SLIDE * (q - (q * q) / 2); return { along: swing + speed * (air + on), high: 0, wrist: -1, tilt: 0, turned: (air + on) / whole };
}

/** Whether cards could be slid from here to there without running into the board, or anything else in the way. */
export function clearWay(from: Point, to: Point, board: 'none' | 'one' | 'two', things: readonly (Point & { r: number })[]): boolean {
  const ground = board === 'none' ? undefined : boardGround(board === 'two', 0.05); for (let i = 1; i <= 40; i++) {
    const x = from.x + ((to.x - from.x) * i) / 40, z = from.z + ((to.z - from.z) * i) / 40; if (ground && x > ground.left && x < ground.right && z > ground.top && z < ground.foot) return false;
    if (things.some((thing) => Math.hypot(thing.x - x, thing.z - z) < thing.r + 0.05)) return false;
  } return true;
}
/** Either as likely as the other, never three of a kind running where there is a choice, and a push only where there is room to slide. `recent`: the last ones first; `roll`: a random number from 0 to 1. */
export function nextFold(recent: readonly FoldStyle[], roll: number, clear = true): FoldStyle {
  if (!clear) return 'throw'; const [last, before] = recent; if (last && last === before) return last === 'push' ? 'throw' : 'push'; return roll < 0.5 ? 'push' : 'throw';
}
