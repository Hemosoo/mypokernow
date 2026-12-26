import type { TableState } from '../adapter/pokernow/table-state';
import type { Settings, Theme } from '../types';
import type { PreferenceStore } from './preferences';

/**
 * The contract between the shared Runtime and the Salon, the first-person 3D room.
 * No Three.js import here: the content script talks to the module through this file
 * and downloads the module (dist/salon.js) only when the Salon is in use.
 */
export type Quality = 'low' | 'medium' | 'high' | 'ultra';

export interface SalonOptions {
  document: Document;
  /** Where the room's meshes and textures are served from, without a trailing slash. */
  assets: string;
  /** The room is loaded, drawn and on screen: the flat table can be put away. */
  onReady(): void;
  /** The room cannot be shown (no WebGL, a missing file, a lost context): the flat table must come back. */
  onFail(reason: string): void;
  onProgress?(loaded: number): void;
  /** A choice was made that needs the room rebuilt (a different graphics quality). */
  onRestart?(): void;
  /** Asked for from the room's menu: a way to report a problem. Without one, the menu does not offer it. */
  onReport?(): void;
  /** Asked for from the room's menu: PokerNow's own table. Without one, the menu does not offer it. */
  onOriginal?(): void;
  /** Where the room keeps its own settings. Without one, the defaults are used each time. */
  preferences?: PreferenceStore;
}

export interface Salon {
  configure(theme: Theme, settings: Settings): void;
  /** Latest reading of the table, or undefined when no table is recognised. */
  table(state: TableState | undefined): void;
  /** The player is reaching for a button: whatever is still being acted out is over quickly. */
  hurry(): void;
  /** Point the view (radians from rest, lean 0–1), for recordings and tests. */
  aim(yaw: number, pitch: number, lean?: number): void;
  /** Stop the clock and move it on by hand, in steps of `dt` seconds, drawing only the last (or, without `show`, nothing). For recordings and tests. */
  step(dt: number, count?: number, show?: boolean): void;
  /** Every wrist and fingertip in the room, for tests. */
  hands(): unknown;
  dispose(): void;
  /** Read-only state for tests and diagnostics. */
  debug(): SalonDebug;
}

export interface SalonDebug {
  ready: boolean;
  quality: Quality;
  scale: number;
  frames: number;
  fps: number;
  calls: number;
  triangles: number;
  yaw: number;
  pitch: number;
  [key: string]: unknown;
}

export interface SalonModule { createSalon(options: SalonOptions): Salon }
