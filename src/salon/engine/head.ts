/**
 * Your head, seated at the table. Pure: input goes in as numbers, a pose comes out,
 * so its limits and its calm are tested without a browser.
 *
 * Three things turn it. The cursor always nudges the view a little, which is what makes
 * the room feel solid; dragging looks around for real; and free look (pointer lock) turns
 * the mouse into your eyes. The wheel leans you in over the table.
 */
export interface HeadPose { x: number; y: number; z: number; yaw: number; pitch: number; roll: number; fov: number }
export interface HeadLimits { yaw: number; up: number; down: number }

const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));
/** Frame-rate independent smoothing: the share of the remaining distance covered in dt. */
export const ease = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);
/** How much higher your eyes are on your feet than in the chair, how far behind it, and how much further down they look: high enough that the head of whoever sits there never comes before the cards on the table. */
const STAND = { up: 1.01, back: 0.44, down: 0.31 } as const;
/** Slows as it nears the end of its travel, the way a neck does, instead of hitting a wall. */
export const soften = (value: number, limit: number): number => {
  const start = limit * 0.72, over = Math.abs(value) - start;
  return over <= 0 ? value : Math.sign(value) * (start + (limit - start) * (1 - Math.exp(-over / (limit - start))));
};

export class Head {
  /** Radians. Positive yaw looks to your left, positive pitch up. */
  static readonly LIMITS: HeadLimits = { yaw: 1.95, up: 0.72, down: 0.98 };
  /** Where you look when nothing else is asked of you: across the board to the dealer. */
  static readonly REST = { yaw: 0, pitch: -0.335 };
  private targetYaw = 0;
  private targetPitch = 0;
  private yaw = 0;
  private pitch = 0;
  private nudgeX = 0;
  private nudgeY = 0;
  private cursorX = 0;
  private cursorY = 0;
  private lean = 0;
  private targetLean = 0;
  private time = 0;
  private settle = 1;
  /** Something the game wants you to see (your cards, the river). Undefined leaves you alone. */
  private focus: { yaw: number; pitch: number; lean: number; weight: number } | undefined;
  private focusWeight = 0;
  private lastFocus = { yaw: 0, pitch: 0, lean: 0 };
  /** No breathing, no cursor sway: for reduced motion. */
  still = false;
  /** On your feet behind a taken chair, looking down over their shoulder. */
  standing = false;
  private rise = 0;
  /** The cursor is over a control: hold the view steady so it is easy to press. */
  steady = false;

  constructor(readonly eye: { x: number; y: number; z: number }) {}

  /** Cursor position across the window, −1…1 each way. */
  cursor(x: number, y: number): void { if (!this.steady) { this.cursorX = clamp(x, -1, 1); this.cursorY = clamp(y, -1, 1); } }

  /** Turn by radians (dragging, or the mouse in free look). */
  turn(yaw: number, pitch: number): void {
    const { yaw: side, up, down } = Head.LIMITS;
    this.targetYaw = clamp(this.targetYaw + yaw, -side * 1.12, side * 1.12);
    this.targetPitch = clamp(this.targetPitch + pitch, -(down + Head.REST.pitch) * 1.12, (up - Head.REST.pitch) * 1.12);
  }

  /** Lean in over the table (positive) or sit back. */
  leanBy(amount: number): void { this.targetLean = clamp(this.targetLean + amount, 0, 1); }

  /** Ask for attention somewhere. It blends with where you are looking, and any turn of yours wins. */
  attend(focus: { yaw: number; pitch: number; lean?: number; weight?: number } | undefined): void {
    this.focus = focus ? { lean: 0, weight: 1, ...focus } : undefined;
    if (this.focus) this.lastFocus = { yaw: this.focus.yaw, pitch: this.focus.pitch, lean: this.focus.lean };
  }

  reset(): void { this.targetYaw = 0; this.targetPitch = 0; this.targetLean = 0; this.settle = 0; }

  get looking(): boolean { return Math.abs(this.targetYaw) > 0.02 || Math.abs(this.targetPitch) > 0.02 || this.targetLean > 0.02; }

  /** Which way you have turned from the table (1 right, -1 left), rather than let your eyes wander over it. */
  get turned(): -1 | 0 | 1 { return this.yaw > 0.1 ? -1 : this.yaw < -0.1 ? 1 : 0; }

  /** Where your eyes are when you look at nothing in particular. */
  calm(): HeadPose { const rise = this.standing ? 1 : 0, pitch = soften(Head.REST.pitch - rise * STAND.down, Head.LIMITS.down); return { x: this.eye.x, y: this.eye.y + rise * STAND.up + Math.sin(pitch) * 0.095 * 0.55, z: this.eye.z + rise * STAND.back, yaw: 0, pitch, roll: 0, fov: 66 }; }

  update(dt: number): HeadPose {
    const step = clamp(dt, 0, 0.1);
    this.time += step;
    this.settle = Math.min(1, this.settle + step / 0.9);
    const quick = ease(this.settle < 1 ? 5.5 : 13, step);
    this.yaw += (this.targetYaw - this.yaw) * quick;
    this.pitch += (this.targetPitch - this.pitch) * quick;
    this.lean += (this.targetLean - this.lean) * ease(5, step);
    this.rise = this.standing ? 1 : 0;
    const sway = ease(3.2, step);
    this.nudgeX += ((this.still ? 0 : this.cursorX) - this.nudgeX) * sway;
    this.nudgeY += ((this.still ? 0 : this.cursorY) - this.nudgeY) * sway;
    this.focusWeight += ((this.focus?.weight ?? 0) - this.focusWeight) * ease(4.2, step);

    // Looking around takes over from a suggested focus the moment you do it.
    const free = clamp(Math.hypot(this.yaw, this.pitch) / 0.35, 0, 1), pull = this.focusWeight * (1 - free);
    const { yaw: side, up, down } = Head.LIMITS;
    const yaw = soften(this.yaw - this.nudgeX * 0.15 * (1 - pull * 0.6) + this.lastFocus.yaw * pull, side);
    const wanted = Head.REST.pitch - this.rise * STAND.down + this.pitch - this.nudgeY * 0.075 * (1 - pull * 0.6) + this.lastFocus.pitch * pull;
    const pitch = wanted > 0 ? soften(wanted, up) : soften(wanted, down);

    // Eyes sit in front of the neck: turning the head carries them, which gives real parallax.
    const lean = clamp(this.lean + this.lastFocus.lean * pull, 0, 1), neck = 0.095, t = this.still ? 0 : this.time;
    const breath = Math.sin(t * 1.35) * 0.0022 + Math.sin(t * 0.43 + 1) * 0.0016, drift = Math.sin(t * 0.31) * 0.0024 + Math.sin(t * 0.173 + 2) * 0.0018;
    return {
      x: this.eye.x - Math.sin(yaw) * neck + drift + Math.sin(-yaw) * lean * 0.16,
      y: this.eye.y + this.rise * STAND.up + Math.sin(pitch) * neck * 0.55 + breath - lean * 0.055,
      z: this.eye.z + this.rise * STAND.back + (1 - Math.cos(yaw)) * neck - lean * 0.27 * Math.cos(yaw),
      yaw: yaw + Math.sin(t * 0.27) * 0.0016, pitch: pitch + Math.sin(t * 0.39 + 0.6) * 0.0013, roll: -this.nudgeX * 0.004 + yaw * 0.012,
      fov: 66 - lean * 22,
    };
  }
}
