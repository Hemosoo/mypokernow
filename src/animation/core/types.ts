import type { Point3, Street, Theme, VisualCard, VisualEvent } from '../../types';

export interface ParameterSchema {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  default: number;
  unit?: string;
}

/** Track offsets use normalized group time; properties on a track share one clock. */
export interface TimelineTrack {
  start: number;
  end: number;
  update: (progress: number) => void;
  cleanup?: () => void;
}

export interface Pose {
  x: number;
  y: number;
  z?: number;
  rx?: number;
  ry?: number;
  rz?: number;
  scale?: number;
  scaleX?: number;
  scaleY?: number;
  opacity?: number;
}

export interface VisualObject {
  element: HTMLElement;
  set: (pose: Pose) => void;
  remove: () => void;
}

export interface AnimationContext {
  event: VisualEvent;
  theme: Theme;
  parameters: Record<string, number>;
  layer: HTMLElement;
  intensity: number;
  /** All geometry is in viewport pixels; artwork alone may use normalized coordinates. */
  center: Point3;
  card: (card: VisualCard) => VisualObject;
}

export interface AnimationPreset {
  id: string;
  name: string;
  description: string;
  category: 'deal' | 'flop' | 'reveal';
  supportedEvents: Street[];
  duration: number;
  parameters: ParameterSchema[];
  reducedMotion: 'immediate';
  /** Performed by a table companion (the puppy): only plays when the companion can join in. */
  companion?: boolean;
  /** A 3D shot by the cinema (src/cinema); plays a regular effect until the cinema has loaded. */
  cinema?: boolean;
  build: (context: AnimationContext) => TimelineTrack[];
}

export interface AnimationHandle {
  readonly finished: Promise<void>;
  readonly progress: number;
  pause(): void;
  resume(): void;
  /** Show the animation at this progress (0–1); used by the studio's scrub bar. */
  seek?(progress: number): void;
  /** A companion catching up holds the cards briefly; this never undoes the viewer's own pause. */
  hold?(): void;
  unhold?(): void;
  cancel(): void;
  finish(): void;
  /** Play what is left within this many milliseconds. */
  hurry?(ms: number): void;
}

export interface PlayOptions {
  speed?: number;
  reducedMotion?: boolean;
  presetId?: string;
  parameters?: Record<string, number>;
  onProgress?: (progress: number) => void;
  /** The original cards have just been hidden and the overlay has taken over. */
  onConcealed?: (sources: HTMLElement[]) => void;
  /**
   * Whether a table companion can perform right now. A companion preset never plays
   * without one (cards would move with nobody moving them): a showpiece plays instead.
   */
  companionReady?: boolean;
  /** Hearted presets: shuffle picks among those that suit the street, when there are any. */
  favorites?: readonly string[];
}
