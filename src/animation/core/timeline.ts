import type { TimelineTrack } from './types';
import { clamp, range } from '../primitives/motion';

export interface TimelineOptions {
  duration: number;
  onProgress?: (progress: number) => void;
  onEnd: () => void;
  onError: (error: unknown) => void;
  beforeFrame?: () => boolean;
}

/** A single rAF clock synchronizes all properties without component rerenders. */
export class Timeline {
  private frame = 0;
  /** Where the run stood when the clock was last set going, and when that was. */
  private started = 0;
  private elapsed = 0;
  /** How fast time passes: 1, until the rest is hurried. */
  private rate = 1;
  private running = false;
  private done = false;
  private value = 0;
  constructor(private tracks: TimelineTrack[], private options: TimelineOptions) {}

  get progress(): number { return this.value; }

  start(): void {
    if (this.running || this.done) return;
    this.running = true;
    this.started = performance.now() - this.elapsed / this.rate;
    this.tick(performance.now());
  }

  pause(): void {
    if (!this.running || this.done) return;
    this.elapsed = (performance.now() - this.started) * this.rate;
    this.running = false;
    cancelAnimationFrame(this.frame);
  }

  /**
   * Jump to a point in the animation (the studio's scrub bar). Paused, it shows that
   * frame and stays there; running, it carries on from it. It never ends the run.
   */
  seek(progress: number): void {
    if (this.done) return;
    const p = Math.min(0.9999, clamp(progress));
    this.elapsed = p * this.options.duration;
    if (this.running) this.started = performance.now() - this.elapsed / this.rate;
    try { this.sample(p); } catch (error) { this.stop(); this.options.onError(error); }
  }

  /** Play what is left within `ms`: the same motion to the same end, only sooner. */
  hurry(ms: number): void {
    if (this.done) return;
    const now = performance.now(); if (this.running) this.elapsed = (now - this.started) * this.rate;
    this.rate = Math.max(this.rate, (this.options.duration - this.elapsed) / Math.max(1, ms));
    if (this.running) this.started = now - this.elapsed / this.rate;
  }

  finish(): void {
    if (this.done) return;
    try { this.sample(1); } catch (error) { this.options.onError(error); return; }
    this.stop();
    this.options.onEnd();
  }

  stop(): void {
    if (this.done) return;
    this.done = true;
    this.running = false;
    cancelAnimationFrame(this.frame);
    // Each cleanup is isolated: a broken contributor track cannot strand others.
    for (const track of this.tracks) {
      try { track.cleanup?.(); } catch { /* Source restoration is coordinator-owned. */ }
    }
    this.tracks = [];
  }

  private sample(progress: number): void {
    this.value = clamp(progress);
    for (const track of this.tracks) track.update(range(this.value, track.start, track.end));
    this.options.onProgress?.(this.value);
  }

  private tick = (now: number): void => {
    if (!this.running || this.done) return;
    try {
      if (this.options.beforeFrame && !this.options.beforeFrame()) { this.stop(); this.options.onEnd(); return; }
      this.elapsed = Math.max(0, now - this.started) * this.rate;
      this.sample(this.elapsed / this.options.duration);
      if (this.value >= 1) { this.stop(); this.options.onEnd(); return; }
      this.frame = requestAnimationFrame(this.tick);
    } catch (error) { this.stop(); this.options.onError(error); }
  };
}
