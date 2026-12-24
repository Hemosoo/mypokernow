/** A label on the screen: `x` is its middle, `y` its foot. */
export interface Tag { x: number; y: number; w: number; h: number; /** Never moves; the others make room. */ fixed?: boolean; /** Where it is standing at the moment, so that order is kept while things sway. */ now?: number }

/**
 * Where each label's foot should go so that none covers another. Fixed ones come first;
 * the rest keep their place if it is free, or drop below whatever is in it, or, with no
 * room left below, go above. Pure.
 */
export function spread(tags: readonly Tag[], height: number, gap = 5): number[] {
  const at = (index: number): number => tags[index]!.now ?? tags[index]!.y, ys = tags.map((tag) => tag.y), placed: number[] = [];
  const order = tags.map((_, index) => index).sort((a, b) => Number(tags[b]!.fixed ?? false) - Number(tags[a]!.fixed ?? false) || at(a) - at(b) || a - b);
  const clash = (i: number, y: number): number | undefined => placed.find((j) => Math.abs(tags[i]!.x - tags[j]!.x) < (tags[i]!.w + tags[j]!.w) / 2 + 3 && y - tags[i]!.h < ys[j]! + gap - 0.01 && y > ys[j]! - tags[j]!.h - gap + 0.01);
  for (const i of order) {
    const tag = tags[i]!;
    if (!tag.fixed) {
      const find = (down: boolean): number | undefined => { let y = tag.y; for (let n = 0; n <= placed.length; n++) { const j = clash(i, y); if (j === undefined) return y <= height - 4 && y - tag.h >= 4 ? y : undefined; y = down ? ys[j]! + gap + tag.h : ys[j]! - tags[j]!.h - gap; } return undefined; };
      ys[i] = find(true) ?? find(false) ?? tag.y;
    }
    placed.push(i);
  }
  return ys;
}

export interface Box { left: number; right: number; top: number; bottom: number }

/**
 * The shortest way for a label to stop covering the page's own controls: towards the middle
 * of the table's part of the window (`from` to `width`), or straight down or up. A label that wanders far from its owner is read as someone else's. Pure.
 */
export function dodge(tag: Tag, controls: readonly Box[], width: number, height: number, gap = 7, from = 0): { x: number; y: number } {
  const hit = (x: number, y: number): Box | undefined => controls.find((box) => x + tag.w / 2 > box.left - gap + 1 && x - tag.w / 2 < box.right + gap - 1 && y > box.top - gap + 1 && y - tag.h < box.bottom + gap - 1);
  if (!hit(tag.x, tag.y)) return { x: 0, y: 0 };
  const inward = tag.x < (from + width) / 2, ways: ((box: Box, x: number, y: number) => [number, number])[] = [
    (box, _x, y) => [inward ? box.right + gap + tag.w / 2 : box.left - gap - tag.w / 2, y],
    (box, x) => [x, box.bottom + gap + tag.h],
    (box, x) => [x, box.top - gap],
  ];
  let best = { x: 0, y: 0 }, least = Infinity;
  for (const way of ways) {
    let x = tag.x, y = tag.y, box: Box | undefined;
    for (let pass = 0; pass < 8 && (box = hit(x, y)); pass++) [x, y] = way(box, x, y);
    const far = Math.hypot(x - tag.x, y - tag.y); if (hit(x, y) || x < from + tag.w / 2 || x > width - tag.w / 2 || y > height - 4 || y - tag.h < 4 || far >= least) continue;
    least = far; best = { x: x - tag.x, y: y - tag.y };
  }
  return best;
}
