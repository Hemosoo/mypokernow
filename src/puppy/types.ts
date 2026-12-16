import type { Cinema } from '../animation/cinema';
import type { AnimationHandle } from '../animation/core/coordinator';
import type { SeatState, TableState } from '../adapter/pokernow/table-state';
import type { CompanionAction, CompanionKind, Rect, Settings, Theme, VisualEvent } from '../types';
import type { Choreography } from './plan';

/**
 * The contract between the shared Runtime and a table companion. It lives in a
 * file with no Three.js import, so the content script can talk to the puppy
 * module without bundling it; the module is loaded only when a theme asks for it.
 */

/** Lets a character reach chips or cards before they move. Never delays gameplay. */
export interface StageDirector {
  /** Milliseconds to hold swept bets in place before they slide to the pot. */
  collect(bets: { position: number; rect: Rect }[], pot: Rect | undefined): number;
  /** Milliseconds to hold folded cards before they are mucked. */
  fold(cards: Rect[], seat: SeatState | undefined): number;
  /** A bet has just been placed. */
  bet(seat: SeatState | undefined, at: Rect | undefined): void;
  /** Chips are flying from the pot to the winners. */
  award(winners: SeatState[], pot: Rect | undefined, tier: 'small' | 'medium' | 'big'): void;
  allIn(seat: SeatState | undefined): void;
  turn(seat: SeatState | undefined): void;
  newHand(): void;
}

export interface Companion {
  readonly director: StageDirector;
  configure(theme: Theme, settings: Settings): void;
  /** Latest reading of the table, or undefined when no table is recognised. */
  table(state: TableState | undefined): void;
  /**
   * A card animation has started; the companion follows its progress. `plan` is the
   * choreography the card preset is running. It is handed over explicitly because the
   * companion module is loaded separately and has its own copy of every module.
   */
  animation(handle: AnimationHandle, event: VisualEvent, plan?: Choreography): void;
  /**
   * Act something out on request (the studio's companion preview). Returns false
   * when it cannot: no table yet, reduced motion, or its animations are off.
   */
  perform?(action: CompanionAction): boolean;
  /** Whether it can perform a card animation right now, as the given character when one is named. */
  ready(kind?: CompanionKind): boolean;
  /** The studio's close-up: render at this many times the usual resolution (1 = normal). */
  zoom?(factor: number): void;
  /** Window geometry changed (resize, scroll, zoom). */
  geometry(): void;
  dispose(): void;
  /** Read-only state for tests and diagnostics. */
  debug?(): { state: string; visible: boolean; renders: number; at: { x: number; y: number }; lag?: number };
}

export interface CompanionModule {
  /** Returns undefined when the browser cannot render the companion (no WebGL). */
  createCompanion(surface: HTMLElement, document: Document): Companion | undefined;
  /** The cinema behind the Anime room's 3D shots (src/cinema), shipped in the same 3D module. */
  createCinema?(): Cinema;
}
