import type { Rect } from '../types';

/**
 * The bridge to the cinema: the WebGL director behind the Anime room's effects
 * (src/cinema, shipped in the lazily loaded 3D module with the companions). The
 * runtime loads it when a theme uses a cinematic effect and registers it here;
 * presets ask for a shot and draw it frame by frame. Until it has loaded, or
 * where WebGL is unavailable, cinematic presets play a regular effect instead.
 */
export type ShotKind = 'flop' | 'turn' | 'river';

export interface ShotCard {
  /** Face and back artwork (SVG data URLs, already decoded by the coordinator). */
  face: string;
  back: string;
  /** Where the card rests on the page, in viewport pixels. */
  rect: Rect;
}

export interface ShotInput {
  kind: ShotKind;
  /** The frame the shot is drawn into, in viewport pixels. */
  frame: Rect;
  cards: ShotCard[];
  /** The room's accent (trim) and glow colours. */
  accent: string;
  glow: string;
  intensity: number;
  /** Fixes every random choice, so a shot looks the same each time it is scrubbed or recorded. */
  seed: number;
}

export interface ShotPlayer {
  canvas: HTMLCanvasElement;
  /** Draw the shot at progress 0–1; a pure function of progress. */
  render(progress: number): void;
  dispose(): void;
}

export interface Cinema {
  /** A shot, or undefined when one cannot be made right now (no WebGL, or one already playing). */
  shot(input: ShotInput): ShotPlayer | undefined;
  dispose(): void;
}

let current: Cinema | undefined;
export const setCinema = (cinema: Cinema | undefined): void => { if (current && current !== cinema) current.dispose(); current = cinema; };
export const getCinema = (): Cinema | undefined => current;
