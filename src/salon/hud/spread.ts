export interface Box { left: number; right: number; top: number; bottom: number }
/** A label on the screen: `x` is its middle, `y` its foot, `home` where it lies when you look straight ahead. */
export interface Tag { x: number; y: number; w: number; h: number; home: Box; /** What: a control of the page never moves, and the others make room. */ fixed?: boolean }

/** Which of two lies left of, or above, the other at home: whichever keeps them further apart. A control along the foot or the top of the window is passed over or under, as long as there is room for that. */
const apart = (one: Box, two: Box, level: boolean): { across: boolean; sign: 1 | -1 } => {
  const right = two.left - one.right, left = one.left - two.right, below = two.top - one.bottom, above = one.top - two.bottom, up = Math.max(above, below);
  return (level && up >= 0) || up > Math.max(left, right) ? { across: false, sign: below >= above ? 1 : -1 } : { across: true, sign: right >= left ? 1 : -1 };
};

/**
 * How far each label has to go so that none touches another. Any two keep to how they lie at
 * home: the one on the left stays on the left, the one above stays above. As that never
 * changes, and there is room for all of it at home, there is always one nearest way to do it,
 * and it changes only as smoothly as the places they are asked to be in. Labels that had to
 * decide afresh which way to go, frame after frame in a view that is never quite still, would
 * jump to and fro. Nothing is pushed out of `area`. Pure.
 */
export function part(tags: readonly Tag[], area: Box, gap = 6): { x: number; y: number }[] {
  const at = tags.map(({ x, y }) => ({ x, y })), pairs: { a: number; b: number; w: number; h: number; across: boolean; sign: 1 | -1; first: number }[] = [];
  for (let a = 0; a < tags.length; a++) for (let b = a + 1; b < tags.length; b++) {
    const one = tags[a]!, two = tags[b]!; if (one.fixed && two.fixed) continue;
    pairs.push({ a, b, w: (one.w + two.w) / 2 + gap, h: (one.h + two.h) / 2 + gap, ...apart(one.home, two.home, Boolean(one.fixed || two.fixed)), first: one.fixed ? 0 : two.fixed ? 1 : 0.5 });
  }
  const go = (index: number, across: boolean, far: number): void => {
    const { w, h, x, y } = tags[index]!, spot = at[index]!;
    if (across) spot.x = Math.min(Math.max(area.right - w / 2, x), Math.max(Math.min(area.left + w / 2, x), spot.x + far)); else spot.y = Math.min(Math.max(area.bottom, y), Math.max(Math.min(area.top + h, y), spot.y + far));
  };
  for (let round = 0; round < 300; round++) {
    let most = 0;
    for (const { a, b, w, h, across, sign, first } of pairs) {
      const one = at[a]!, two = at[b]!, by = across ? w - (two.x - one.x) * sign : h - (two.y - tags[b]!.h / 2 - (one.y - tags[a]!.h / 2)) * sign; if (by <= 0.01) continue;
      most = Math.max(most, by); if (first) go(a, across, -sign * by * first); if (first < 1) go(b, across, sign * by * (1 - first));
    }
    if (most < 0.2) break;
  }
  return at.map(({ x, y }, index) => ({ x: x - tags[index]!.x, y: y - tags[index]!.y }));
}
