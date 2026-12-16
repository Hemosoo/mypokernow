import { signaturePresets } from '../presets/signature';
import { showpiecePresets } from '../presets/showpiece';
import { puppyPresets } from '../presets/puppy';
import { roomPresets } from '../presets/rooms';
import { animePresets } from '../presets/anime';
import type { Street } from '../../types';
import type { AnimationPreset } from '../core/types';
import { dealerFlick } from '../presets/deal/dealer-flick';
import { orbitDeal } from '../presets/deal/orbit';
import { tripleSpread } from '../presets/flop/triple-spread';
import { tripleOrbit } from '../presets/flop/triple-orbit';
import { crystalSpread } from '../presets/flop/crystal-spread';
import { slam } from '../presets/reveal/slam';
import { fragmentAssembly } from '../presets/reveal/fragment-assembly';
import { crystallization } from '../presets/reveal/crystallization';

export const presets: AnimationPreset[] = [dealerFlick, orbitDeal, tripleSpread, tripleOrbit, crystalSpread, slam, fragmentAssembly, crystallization, ...signaturePresets, ...showpiecePresets, ...roomPresets, ...animePresets, ...puppyPresets];
const byId = new Map(presets.map(preset => [preset.id, preset]));
export const getPreset = (id: string): AnimationPreset | undefined => byId.get(id);
export const presetsForStreet = (street: Street): AnimationPreset[] => presets.filter(preset => preset.supportedEvents.includes(street));

/** Resolve once per event; random mode never mixes incompatible streets. */
export function resolvePreset(id: string, street: Street, random: () => number = Math.random, favorites: readonly string[] = []): AnimationPreset | undefined {
  const compatible = presetsForStreet(street);
  // A surprise never summons the puppy: that is chosen deliberately, per street.
  if (id === 'random') {
    const pool = compatible.filter((preset) => !preset.companion);
    const hearted = pool.filter((preset) => favorites.includes(preset.id));
    const from = hearted.length ? hearted : pool;
    return from[Math.floor(random() * from.length)];
  }
  const preset = getPreset(id);
  return preset?.supportedEvents.includes(street) ? preset : compatible[0];
}

/** Contributions only register compiled implementations; imported themes never become code. */
export function registerPreset(preset: AnimationPreset): void {
  if (byId.has(preset.id)) throw new Error(`Duplicate animation ID: ${preset.id}`);
  if (!preset.id || !preset.supportedEvents.length || !Number.isFinite(preset.duration) || preset.duration <= 0) throw new Error('Invalid animation preset');
  byId.set(preset.id, preset);
  presets.push(preset);
}

export type { AnimationPreset, ParameterSchema } from '../core/types';
