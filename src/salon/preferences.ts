import type { Quality } from './types';

/** What the room remembers between visits. Kept apart from the theme library: it is about this computer, not about a look. */
export interface Preferences { quality: Quality | 'auto'; sound: number; ambience: number; muted: boolean; /** Idle camera movement. */ sway: boolean; /** Hold your cards up from the moment they arrive. */ show: boolean; /** Say beside your cards how to look at them. */ hint: boolean }
export const DEFAULTS: Preferences = { quality: 'auto', sound: 0.7, ambience: 0.45, muted: false, sway: true, show: false, hint: true };
export interface PreferenceStore { read(): Promise<unknown>; write(value: Preferences): void; /** Told of changes made anywhere else, until what it returns is called. */ subscribe?(callback: (value: unknown) => void): () => void }

const QUALITIES: readonly unknown[] = ['auto', 'low', 'medium', 'high', 'ultra'];
/** Anything may be in storage; only what makes sense comes out. */
export function clean(value: unknown): Preferences {
  const from = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>, level = (key: 'sound' | 'ambience'): number => { const n = from[key]; return typeof n === 'number' && Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : DEFAULTS[key]; }, flag = (key: 'muted' | 'sway' | 'show' | 'hint'): boolean => (typeof from[key] === 'boolean' ? from[key] : DEFAULTS[key]);
  return { quality: QUALITIES.includes(from.quality) ? (from.quality as Preferences['quality']) : DEFAULTS.quality, sound: level('sound'), ambience: level('ambience'), muted: flag('muted'), sway: flag('sway'), show: flag('show'), hint: flag('hint') };
}
