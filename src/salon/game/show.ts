/**
 * The clock everything on the table moves by. Beats are scheduled a little into the future
 * and play in order; the clock itself runs faster the further behind it falls, and past a
 * limit it asks to be cut short. So the show can be as graceful as time allows and still
 * never trail the real game. Pure: it is told how much time has passed and nothing else.
 */
export interface Beat { start: number; length: number; step(progress: number): void; done?(): void }

export class Show {
  /** Show time, in seconds. Only ever moves forward. */
  now = 0;
  /** Show time at which everything scheduled so far will have finished. */
  private horizon = 0;
  private beats: Beat[] = [];
  private hurried = false;
  /** Backlog in seconds beyond which waiting politely is wrong. */
  static readonly LIMIT = 9;

  get backlog(): number { return Math.max(0, this.horizon - this.now); }
  get speed(): number { return Math.max(this.hurried ? 3.4 : 1, Math.min(4, 1 + (this.backlog - 3.2) * 0.55)); }
  get late(): boolean { return this.backlog > Show.LIMIT; }
  get idle(): boolean { return this.beats.length === 0; }

  /** What has been scheduled so far is wanted sooner; the next thing that happens has its own time again. */
  hurry(): void { if (!this.idle) this.hurried = true; }

  /** Play a beat after `delay` seconds of show time. */
  add(delay: number, length: number, step: (progress: number) => void, done?: () => void): Beat {
    const beat: Beat = { start: this.now + Math.max(0, delay), length: Math.max(1e-4, length), step, ...(done ? { done } : {}) };
    this.beats.push(beat); this.horizon = Math.max(this.horizon, beat.start + beat.length);
    return beat;
  }
  at(delay: number, act: () => void): Beat { return this.add(delay, 1e-4, () => {}, act); }

  /** Advance by real seconds. A beat always gets its last step and its ending, however long the frame was. */
  tick(dt: number): void {
    this.now += dt * this.speed;
    // Endings may schedule more; those start on the next tick.
    const running = this.beats, still: Beat[] = [];
    this.beats = [];
    for (const beat of running.sort((a, b) => a.start - b.start)) {
      if (this.now < beat.start) { still.push(beat); continue; }
      const progress = Math.min(1, (this.now - beat.start) / beat.length);
      beat.step(progress);
      if (progress >= 1) beat.done?.(); else still.push(beat);
    }
    this.beats = still.concat(this.beats); if (this.idle) this.hurried = false;
  }

  /** Drop everything without finishing it. The caller lays the table out afresh. */
  cut(): void { this.hurried = false; this.beats = []; this.horizon = this.now; }
  drop(beat: Beat | undefined): void { if (beat) this.beats = this.beats.filter((other) => other !== beat); }
}

export const smooth = (t: number): number => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };
export const out = (t: number): number => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;
