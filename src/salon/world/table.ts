/**
 * The table as something solid. The rail is a padded roll standing 5 cm above the cloth, so
 * a hand that is only told where the cloth is goes straight through it. Pure geometry, from
 * the same numbers art/salon/table.py builds the mesh with.
 */
export interface TableShape { a: number; b: number; n: number; top: number }

/** Height of the surface above the cloth, by distance in from the outer edge. Outside the edge it falls away, so a hand coming in is raised gradually. */
const PROFILE: readonly (readonly [number, number])[] = [[-0.26, -0.5], [-0.17, -0.18], [-0.11, -0.06], [-0.05, -0.012], [-0.012, 0.012], [0.002, 0.024], [0.02, 0.04], [0.046, 0.051], [0.074, 0.052], [0.1, 0.044], [0.119, 0.026], [0.127, 0.0065], [0.224, 0.0055], [0.23, 0]];

/** Metres in from the outer edge of the rail; negative outside. Exact at the edge, close everywhere a hand can reach. */
export function inwardOf(shape: TableShape, x: number, z: number): number {
  const { a, b, n } = shape, u = Math.abs(x) / a, v = Math.abs(z) / b, sum = u ** n + v ** n; if (sum < 1e-9) return b;
  const f = sum ** (1 / n), g = sum ** (1 / n - 1); return (1 - f) / Math.hypot((g * u ** (n - 1)) / a, (g * v ** (n - 1)) / b);
}
/** Height of whatever is under this point of the table, or −∞ where there is no table. */
export function surfaceAt(shape: TableShape, x: number, z: number): number {
  const d = inwardOf(shape, x, z); if (d < PROFILE[0]![0]) return -Infinity;
  for (let i = 1; i < PROFILE.length; i++) { const [end, high] = PROFILE[i]!; if (d <= end) { const [start, low] = PROFILE[i - 1]!; return shape.top + low + ((high - low) * (d - start)) / (end - start); } }
  return shape.top;
}
/** What a hand should clear: the same surface, but with a gentle slope up to the rail instead of its steep padded side, which a moving hand would climb in a single frame. */
export function clearanceAt(shape: TableShape, x: number, z: number): number {
  const slope = 0.05 * (1 - (inwardOf(shape, x, z) - 0.09) / 0.085); return Math.max(surfaceAt(shape, x, z), slope > 0 && slope <= 0.05 ? shape.top + slope : -Infinity);
}
