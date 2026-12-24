/**
 * Three ways of throwing a hand away. All three are cards sliding on cloth: a hand brings
 * them up to speed over a short stroke and lets go, and friction does the rest. What differs
 * is how hard, and which way the wrist turns. The hand and the cards both follow `slid`, so
 * they stay together exactly until the cards leave.
 */
export const FOLDS = ['spin', 'push', 'reverse'] as const;
export type FoldStyle = (typeof FOLDS)[number];
/** `stroke`: metres the hand travels with the cards. `glide`: seconds they slide on alone. `turns`: whole turns on the way, clockwise from above when negative. */
export const FOLD: Record<FoldStyle, { stroke: number; glide: number; turns: number; follow: number; bow: number }> = {
  spin: { stroke: 0.15, glide: 0.74, turns: -2, follow: 0.1, bow: 0.05 },
  push: { stroke: 0.27, glide: 1.0, turns: 0, follow: 0.05, bow: 0 },
  reverse: { stroke: 0.15, glide: 0.8, turns: 2, follow: 0.1, bow: -0.07 },
};
/** Seconds for the hand to come down on the cards and draw them together. */
export const GRAB = 0.4;

/** Nobody throws harder than this, in metres a second: from the far end of the table the cards slide for longer instead. */
const HARDEST = 2.5;
/** Seconds the cards slide on alone when they have `distance` metres to go in all. */
export function glideTime(style: FoldStyle, distance: number): number { const { stroke, glide } = FOLD[style]; return Math.max(glide, (2 * Math.max(0.05, distance - stroke)) / HARDEST); }

/** How long the stroke lasts for cards that have `distance` metres to go in all: from rest to just the speed that carries them there. */
export function strokeTime(style: FoldStyle, distance: number): number { const { stroke } = FOLD[style], speed = (2 * Math.max(0.05, distance - stroke)) / glideTime(style, distance); return (2 * stroke) / speed; }
/** Metres covered `t` seconds after the stroke began. */
export function slid(style: FoldStyle, distance: number, t: number): number {
  const { stroke } = FOLD[style], glide = glideTime(style, distance), push = strokeTime(style, distance); if (t <= 0) return 0; if (t < push) return stroke * (t / push) ** 2;
  const left = Math.min(1, (t - push) / glide); return stroke + Math.max(0.05, distance - stroke) * (1 - (1 - left) ** 2);
}
/** Where the hand is by then: with the cards, then coming to a stop a little further on. */
export function followed(style: FoldStyle, distance: number, t: number): number {
  const { stroke, follow } = FOLD[style], push = strokeTime(style, distance); if (t < push) return slid(style, distance, t);
  const speed = (2 * stroke) / push, stop = (2 * follow) / speed; return stroke + follow * (1 - (1 - Math.min(1, (t - push) / stop)) ** 2);
}
/** Never the same one twice running: `roll` is a random number from 0 to 1. */
export function nextFold(last: FoldStyle | undefined, roll: number): FoldStyle { const left = FOLDS.filter((style) => style !== last); return left[Math.min(left.length - 1, Math.floor(roll * left.length))]!; }
