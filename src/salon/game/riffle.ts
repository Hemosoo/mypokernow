/** How far through `t` is, eased at both ends. */
const smooth = (t: number): number => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };

export interface Riffle {
  /** Half the gap between the packets' middles, in card lengths: none when they are square. */ apart: number;
  /** How far the inner ends are lifted, in radians. */ tilt: number;
  /** How far the ends have fallen into each other, 0–1. */ fall: number;
  /** How far one packet has ridden up on the other, 0–1. */ home: number;
}

/**
 * The two halves of the deck at `run` rounds into a shuffle: ends lifted, let fall into each
 * other, pushed home. Every round after the first begins by drawing the squared deck apart
 * again, so the packets, and the hands on them, never jump. Pure.
 */
export function riffle(run: number): Riffle {
  const r = run % 1, again = run >= 1, begin = again ? 0.3 : 0, drawn = again ? smooth(r / begin) : 1;
  const fall = smooth((r - begin) / (0.62 - begin)), home = smooth((r - 0.62) / 0.3);
  return { apart: 0.53 * drawn - 0.2 * fall - 0.33 * home, tilt: 0.3 * (1 - fall) * (again ? drawn : smooth(r / 0.08 + 0.4)), fall: again ? Math.max(fall, 1 - drawn) : fall, home: again ? Math.max(home, 1 - drawn) : home };
}
