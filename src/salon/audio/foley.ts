/**
 * Every sound in the room, made from arithmetic: struck modes for clay chips and knuckles,
 * shaped noise for card on cloth, stick-slip for a chair, rain and fire that loop without
 * a seam. Pure: a rate and a seed in, samples out, so it can be checked without a speaker.
 */
export type Sound = 'slide' | 'flip' | 'shuffle' | 'riffle' | 'chip' | 'chips' | 'sweep' | 'push' | 'tap' | 'chair' | 'step';
export type Bed = 'rain' | 'fire' | 'room';

type Random = () => number;
export function seeded(seed: number): Random { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** State-variable filter whose corner may move while it runs. */
class Filter {
  private low = 0;
  private band = 0;
  constructor(private readonly rate: number) {}
  run(input: number, corner: number, q: number): { low: number; band: number; high: number } {
    // Two passes keep it stable when the corner is high.
    const f = 2 * Math.sin(Math.PI * Math.min(0.22, corner / (this.rate * 2))), damp = 1 / q; let high = 0;
    for (let i = 0; i < 2; i++) { this.low += f * this.band; high = input - this.low - damp * this.band; this.band += f * high; }
    return { low: this.low, band: this.band, high };
  }
}
const ramp = (t: number, from: number, to: number): number => { const x = Math.min(1, Math.max(0, (t - from) / (to - from))); return x * x * (3 - 2 * x); };

class Take {
  readonly data: Float32Array;
  constructor(readonly rate: number, seconds: number, readonly random: Random) { this.data = new Float32Array(Math.ceil(rate * seconds)); }
  noise(): number { return this.random() * 2 - 1; }
  /** Something struck: a few modes that ring and die, none of them in tune with another. */
  strike(at: number, modes: readonly (readonly [number, number, number])[], gain: number): void {
    const start = Math.floor(at * this.rate);
    for (const [frequency, decay, level] of modes) {
      const detune = 1 + (this.random() - 0.5) * 0.07, w = (2 * Math.PI * frequency * detune) / this.rate, k = Math.exp(-1 / (decay * this.rate)), n = Math.min(this.data.length - start, Math.ceil(decay * 7 * this.rate)), phase = this.random() * 0.6; let env = level * gain;
      for (let i = 0; i < n; i++) { this.data[start + i]! += Math.sin(w * i + phase) * env * Math.min(1, i / (this.rate * 0.0004)); env *= k; }
    }
  }
  /** Something rubbed: noise through a filter whose corner and loudness are drawn over time. */
  rub(at: number, length: number, corner: (t: number) => number, q: number, loud: (t: number) => number, kind: 'low' | 'band' | 'high' = 'band'): void {
    const filter = new Filter(this.rate), start = Math.floor(at * this.rate), n = Math.min(this.data.length - start, Math.floor(length * this.rate));
    for (let i = 0; i < n; i++) { const t = i / n; this.data[start + i]! += filter.run(this.noise(), corner(t), q)[kind] * loud(t); }
  }
  /** Bring the loudest sample to `peak`, and make sure it ends in silence. */
  finish(peak: number): Float32Array {
    let top = 1e-6, mean = 0; for (const x of this.data) mean += x; mean /= this.data.length;
    const tail = Math.min(this.data.length, Math.floor(this.rate * 0.006));
    for (let i = 0; i < this.data.length; i++) { this.data[i]! -= mean; top = Math.max(top, Math.abs(this.data[i]!)); }
    for (let i = 0; i < this.data.length; i++) this.data[i]! *= (peak / top) * Math.min(1, i / (tail / 6), (this.data.length - 1 - i) / tail);
    return this.data;
  }
}

/** Compressed clay is dull and quick: it clacks, it does not ring. */
const CLAY = [[1650, 0.016, 0.6], [2480, 0.02, 1], [3720, 0.013, 0.65], [5150, 0.009, 0.4], [7300, 0.005, 0.22]] as const;
const KNUCKLE = [[118, 0.045, 1], [205, 0.032, 0.7], [410, 0.014, 0.35], [960, 0.005, 0.18]] as const;

const MAKE: Record<Sound, (rate: number, random: Random) => Float32Array> = {
  slide(rate, random) { const take = new Take(rate, 0.3, random); take.rub(0, 0.28, (t) => 2900 - 1500 * t, 0.8, (t) => ramp(t, 0, 0.12) * (1 - ramp(t, 0.35, 1))); take.rub(0, 0.28, () => 5200, 0.7, (t) => 0.22 * ramp(t, 0, 0.1) * (1 - ramp(t, 0.2, 0.8)), 'high'); return take.finish(0.34); },
  flip(rate, random) { const take = new Take(rate, 0.24, random); take.rub(0, 0.12, (t) => 1500 + 2600 * t, 0.9, (t) => 0.4 * ramp(t, 0, 0.6) * (1 - ramp(t, 0.8, 1))); take.rub(0.1, 0.03, () => 3400, 0.8, (t) => (1 - t) ** 3); take.strike(0.1, [[760, 0.012, 0.6], [1500, 0.007, 0.5]], 0.8); return take.finish(0.42); },
  shuffle(rate, random) {
    const take = new Take(rate, 1.5, random);
    // A riffle: sixty edges letting go, quickest in the middle.
    for (const [from, gain] of [[0.02, 1], [0.86, 0.5]] as const) for (let i = 0, t = from; i < (gain === 1 ? 58 : 40); i++) { t += 0.0165 - 0.0095 * Math.sin((i / 58) * Math.PI) + (random() - 0.5) * 0.004; const loud = gain * (0.55 + 0.45 * random()); take.rub(t, 0.006, () => 2500 + 1900 * random(), 1.1, (x) => loud * (1 - x) ** 2); take.strike(t, [[620 + 260 * random(), 0.004, 0.2]], loud); }
    // Then squared against the cloth.
    for (const at of [1.33, 1.42]) { take.strike(at, [[190, 0.02, 0.8], [540, 0.01, 0.5]], 0.9); take.rub(at, 0.03, () => 1900, 0.8, (t) => 0.6 * (1 - t) ** 2); }
    return take.finish(0.36);
  },
  riffle(rate, random) { const take = new Take(rate, 0.8, random); for (let i = 0, t = 0.02; i < 46; i++) { t += 0.0135 - 0.0075 * Math.sin((i / 46) * Math.PI) + (random() - 0.5) * 0.003; const loud = 0.55 + 0.45 * random(); take.rub(t, 0.006, () => 2500 + 1900 * random(), 1.1, (x) => loud * (1 - x) ** 2); take.strike(t, [[620 + 260 * random(), 0.004, 0.2]], loud); } take.strike(0.62, [[190, 0.02, 0.8], [540, 0.01, 0.5]], 0.9); take.rub(0.62, 0.03, () => 1900, 0.8, (t) => 0.6 * (1 - t) ** 2); return take.finish(0.34); },
  chip(rate, random) { const take = new Take(rate, 0.2, random); take.strike(0.002, CLAY, 1); take.rub(0.001, 0.004, () => 5200, 0.8, (t) => 0.7 * (1 - t)); take.strike(0.034 + random() * 0.03, CLAY, 0.42); take.strike(0.085 + random() * 0.02, CLAY, 0.13); return take.finish(0.4); },
  chips(rate, random) { const take = new Take(rate, 0.62, random); take.rub(0, 0.4, (t) => 1100 + 500 * t, 0.7, (t) => 0.16 * ramp(t, 0, 0.2) * (1 - ramp(t, 0.5, 1))); let t = 0.02; for (let i = 0; i < 13 && t < 0.5; i++) { take.strike(t, CLAY, (0.35 + 0.65 * random()) * (1 - t * 0.9)); t += 0.014 + random() * 0.05; } return take.finish(0.5); },
  sweep(rate, random) { const take = new Take(rate, 0.7, random); take.rub(0, 0.6, (t) => 800 + 700 * Math.sin(t * Math.PI), 0.7, (t) => 0.42 * Math.sin(t * Math.PI)); for (let i = 0; i < 15; i++) take.strike(0.05 + random() * 0.5, CLAY, 0.18 + 0.4 * random()); return take.finish(0.42); },
  push(rate, random) { const take = new Take(rate, 0.95, random); take.rub(0, 0.85, (t) => 620 + 640 * Math.sin(t * Math.PI), 0.7, (t) => 0.5 * Math.sin(t * Math.PI) ** 0.8); for (let i = 0; i < 26; i++) take.strike(0.04 + Math.sqrt(random()) * 0.76, CLAY, 0.16 + 0.5 * random()); return take.finish(0.5); },
  tap(rate, random) { const take = new Take(rate, 0.42, random); for (const [at, gain] of [[0.004, 1], [0.165, 0.82]] as const) { take.strike(at, KNUCKLE, gain); take.rub(at, 0.012, () => 900, 0.8, (t) => 0.5 * gain * (1 - t) ** 2, 'low'); } return take.finish(0.5); },
  chair(rate, random) {
    const take = new Take(rate, 0.95, random); take.rub(0, 0.7, (t) => 420 + 260 * t, 0.8, (t) => 0.3 * Math.sin(t * Math.PI), 'low');
    // Old joints: wood slipping a little at a time.
    for (let i = 0, t = 0.12; t < 0.6; i++) { take.strike(t, [[540, 0.012, 0.7], [880, 0.008, 0.5], [1420, 0.005, 0.25]], 0.22 * Math.sin(((t - 0.1) / 0.52) * Math.PI) * (0.5 + random())); t += 0.011 + 0.012 * Math.abs(Math.sin(i * 0.35)); }
    take.strike(0.68, [[84, 0.06, 1], [150, 0.04, 0.5]], 0.7); return take.finish(0.34);
  },
  step(rate, random) { const take = new Take(rate, 0.26, random); take.strike(0.004, [[72, 0.05, 1], [128, 0.03, 0.4]], 0.9); take.rub(0.002, 0.16, () => 480, 0.7, (t) => 0.5 * ramp(t, 0, 0.08) * (1 - t) ** 2, 'low'); return take.finish(0.26); },
};
export const SOUNDS = Object.keys(MAKE) as Sound[];
export const strike = (sound: Sound, rate: number, take: number): Float32Array => MAKE[sound](rate, seeded(SOUNDS.indexOf(sound) * 101 + take * 7919 + 1));

/** Fold the end of a longer take back over its beginning, so the loop has no join to hear. */
function seamless(long: Float32Array, rate: number, fade: number): Float32Array {
  const lap = Math.floor(rate * fade), n = long.length - lap, loop = long.slice(0, n);
  for (let i = 0; i < lap; i++) { const p = i / lap; loop[i] = long[i]! * Math.sin((p * Math.PI) / 2) + long[n + i]! * Math.cos((p * Math.PI) / 2); }
  return loop;
}
export function bed(kind: Bed, rate: number): Float32Array {
  const fade = 0.8, seconds = kind === 'fire' ? 13 : 9, take = new Take(rate, seconds + fade, seeded(kind.length * 977)), { data, random } = take, a = new Filter(rate), b = new Filter(rate); let brown = 0;
  for (let i = 0; i < data.length; i++) {
    const t = i / rate, white = take.noise(); brown = brown * 0.996 + white * 0.06;
    if (kind === 'rain') { const wash = 0.8 + 0.2 * Math.sin(t * 0.9) * Math.sin(t * 0.37 + 1); data[i] = (a.run(white, 3100, 0.55).band * 0.5 + b.run(white, 900, 0.6).low * 0.16) * wash; }
    else if (kind === 'fire') { const lick = 0.55 + 0.3 * Math.sin(t * 5.1 + Math.sin(t * 1.7) * 2) + 0.15 * Math.sin(t * 11.3); data[i] = a.run(brown, 170, 0.7).low * 0.8 * lick + b.run(white, 1400, 0.6).band * 0.012 * lick; }
    else data[i] = a.run(brown, 130, 0.6).low;
  }
  if (kind === 'rain') for (let i = 0; i < seconds * 34; i++) { const at = random() * (seconds + fade - 0.05); take.strike(at, [[1700 + random() * 3600, 0.004 + random() * 0.006, 0.5]], 0.25 * random() ** 3); }
  if (kind === 'fire') for (let i = 0; i < seconds * 8; i++) { const at = random() * (seconds + fade - 0.05), loud = random() ** 4; take.rub(at, 0.002 + random() * 0.007, () => 1500 + random() * 3800, 1.2, (t) => 1.5 * loud * (1 - t) ** 2); if (loud > 0.5) take.strike(at, [[640 + random() * 500, 0.006, 0.5]], loud); }
  const loop = seamless(data, rate, fade); let sum = 0; for (const x of loop) sum += x * x;
  // Beds are matched by average loudness, not by their loudest crackle.
  const level = (kind === 'fire' ? 0.075 : kind === 'rain' ? 0.06 : 0.05) / Math.sqrt(sum / loop.length); for (let i = 0; i < loop.length; i++) loop[i] = Math.max(-0.95, Math.min(0.95, loop[i]! * level));
  return loop;
}
/** The room's own answer: brief, and duller as it fades, because the walls are timber and velvet. */
export function reverb(rate: number, side: number): Float32Array { const take = new Take(rate, 0.62, seeded(31 + side)); take.rub(0.004, 0.6, (t) => 4200 * (1 - t) ** 2 + 350, 0.6, (t) => Math.exp(-6.5 * t), 'low'); return take.finish(0.5); }
