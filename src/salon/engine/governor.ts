import type { Quality } from '../types';

export interface Tier { name: Quality; pixelRatio: number; samples: number; shadow: number; rich: boolean; bloom: number }
export const TIERS: Record<Quality, Tier> = {
  low: { name: 'low', pixelRatio: 1, samples: 2, shadow: 1024, rich: false, bloom: 4 },
  medium: { name: 'medium', pixelRatio: 1.25, samples: 4, shadow: 1536, rich: false, bloom: 5 },
  high: { name: 'high', pixelRatio: 1.5, samples: 4, shadow: 2048, rich: true, bloom: 6 },
  ultra: { name: 'ultra', pixelRatio: 2, samples: 8, shadow: 4096, rich: true, bloom: 6 },
};

/**
 * Keeps the room smooth by changing how many pixels it draws, never what is in it.
 * Pure: frame times in, a resolution scale out. It gives ground quickly when frames run
 * long and takes it back slowly, and leaves a gap between the two so it cannot hunt.
 */
export class Governor {
  scale = 1;
  private average = 0;
  private slow = 0;
  private quick = 0;
  private skip = 30;
  constructor(readonly target = 1000 / 60, readonly floor = 0.55) {}

  /** Returns true when the scale has changed. A pause (tab switch, loading) is not a slow frame. */
  sample(ms: number): boolean {
    if (ms > 250 || ms <= 0) { this.skip = 20; return false; }
    if (this.skip > 0) { this.skip--; this.average = ms; return false; }
    this.average += (ms - this.average) * 0.08;
    this.slow = this.average > this.target * 1.28 ? this.slow + 1 : 0;
    this.quick = this.average < this.target * 1.08 ? this.quick + 1 : 0;
    if (this.slow > 24 && this.scale > this.floor) return this.set(this.scale - (this.average > this.target * 1.8 ? 0.15 : 0.08));
    if (this.quick > 420 && this.scale < 1) return this.set(this.scale + 0.06);
    return false;
  }
  private set(next: number): boolean {
    const value = Math.round(Math.min(1, Math.max(this.floor, next)) * 100) / 100;
    this.slow = this.quick = 0; this.skip = 20;
    if (value === this.scale) return false;
    this.scale = value;
    return true;
  }
}

/** A first guess from what the browser says about the graphics card; the governor does the rest. */
export function guessTier(gpu: string, cores: number): Quality {
  const name = gpu.toLowerCase();
  if (/swiftshader|llvmpipe|software|basic render/.test(name)) return 'low';
  if (/rtx|radeon rx [67-9]\d{3}|apple m\d+ (pro|max|ultra)|apple m[3-9]/.test(name)) return 'high';
  if (/gtx 1[06-9]|apple m\d|radeon rx|arc a\d|apple gpu/.test(name)) return 'high';
  if (/intel|uhd|iris|vega|mali|adreno/.test(name)) return cores >= 8 ? 'medium' : 'low';
  return 'medium';
}
