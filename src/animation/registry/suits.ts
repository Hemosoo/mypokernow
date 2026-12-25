import type { TableMotif, Theme } from '../../types';
import type { AnimationPreset } from '../core/types';
import { isCompanionPreset, presetSpecies } from '../presets/puppy';

/**
 * Which tables an effect belongs on when it is picked at random. Most effects are plain card
 * handling in the theme's own colours and suit any table; these were made for one kind of room.
 * Someone can still put any effect on any street themselves: this only limits surprises.
 */
const CRYSTAL: TableMotif[] = ['neon', 'chrome', 'rain', 'breach', 'anime'];
const MADE_FOR: Record<string, TableMotif[]> = {
  'deal.pixel': ['arcade'], 'flop.pixel': ['arcade'], 'reveal.pixel': ['arcade'],
  'flop.hologram': ['rain'], 'reveal.hologram': ['rain'],
  'deal.packet': ['breach'], 'flop.decrypt': ['breach'], 'reveal.decrypt': ['breach'],
  'deal.afterimage': ['anime'], 'flop.skyfall': ['anime'], 'reveal.thunder': ['anime'], 'reveal.final-strike': ['anime'],
  'flop.crystal-spread': CRYSTAL, 'reveal.fragment-assembly': CRYSTAL, 'reveal.crystallization': CRYSTAL,
};

/** Without a theme, only what suits any table. The puppy and the cat perform only where they live. */
export function suits(preset: Pick<AnimationPreset, 'id'>, theme?: Pick<Theme, 'table' | 'companion'>): boolean {
  if (isCompanionPreset(preset.id)) return Boolean(theme?.companion) && presetSpecies(preset.id) === theme!.companion!.kind;
  const rooms = MADE_FOR[preset.id];
  return !rooms || Boolean(theme && rooms.includes(theme.table.motif));
}
