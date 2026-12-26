import type { CardAppearance, CompanionKind, Street, TableEmblem, TableMotif, Theme } from '../types';
import { builtInTheme, signatureAnimations, wornColourway } from './defaults';

/**
 * What belongs together. Classic, Neon and Chrome are one house: plain card handling in the
 * theme's own colours, so any of their effects and decks suits any of them. Every other theme
 * is a world of its own and plays only what was made for it. The Salon is a real room: it brings
 * its own cards and movements, and nothing here applies to it.
 *
 * This is the one place that says so. The studio's lists, "Random", imports, the AI prompt and
 * the saved library all ask it.
 */
export type OwnFamily = 'anime' | 'rain' | 'breach' | 'arcade' | 'puppy' | 'cat';
export type Family = 'house' | 'salon' | OwnFamily;
export const STREETS: readonly Street[] = ['deal', 'flop', 'turn', 'river'];

const HOUSE_MOTIFS: readonly TableMotif[] = ['classic', 'neon', 'sakura', 'chrome'];
export const familyOfMotif = (motif: TableMotif): Exclude<Family, 'salon'> => HOUSE_MOTIFS.includes(motif) ? 'house' : motif as OwnFamily;
/** A companion settles it, whatever table they sit at; otherwise the table does. */
export const familyOf = (theme: Pick<Theme, 'table' | 'companion' | 'scene'>): Family => theme.scene === 'salon' ? 'salon' : theme.companion?.kind ?? familyOfMotif(theme.table.motif);

/** The room each family lives in. */
export const HOME: Record<Exclude<Family, 'house'>, string> = { salon: 'room-salon', anime: 'room-anime', rain: 'room-rain', breach: 'room-breach', arcade: 'room-arcade', puppy: 'room-puppy', cat: 'room-cat' };

const animal = (kind: CompanionKind): Record<Street, string[]> => ({ deal: [`deal.${kind}`], flop: [`flop.${kind}`], turn: [`turn.${kind}`], river: [`river.${kind}`] });
/** Each world's own moves, its usual one first. Rain District has no deal of its own, so it is dealt the plain way. */
const MOVES: Record<OwnFamily, Record<Street, string[]>> = {
  anime: { deal: ['deal.afterimage'], flop: ['flop.skyfall'], turn: ['reveal.thunder', 'reveal.final-strike'], river: ['reveal.final-strike', 'reveal.thunder'] },
  rain: { deal: ['deal.dealer-flick'], flop: ['flop.hologram'], turn: ['reveal.hologram'], river: ['reveal.hologram'] },
  breach: { deal: ['deal.packet'], flop: ['flop.decrypt'], turn: ['reveal.decrypt'], river: ['reveal.decrypt'] },
  arcade: { deal: ['deal.pixel'], flop: ['flop.pixel'], turn: ['reveal.pixel'], river: ['reveal.pixel'] },
  puppy: animal('puppy'), cat: animal('cat'),
};
const SHARED = new Set(['deal.dealer-flick']);
const OWNED = new Set(Object.values(MOVES).flatMap((streets) => Object.values(streets).flat()).filter((id) => !SHARED.has(id)));

/** The moves a world has for a street; undefined for the house, whose list is every effect nobody else owns. */
export const movesOf = (family: Family, street: Street): readonly string[] | undefined => family === 'house' || family === 'salon' ? undefined : MOVES[family][street];
/** Whether an effect belongs to a family, on a street or on any. The Salon plays none of them. */
export function belongs(preset: string, family: Family, street?: Street): boolean {
  if (family === 'salon') return false;
  if (family === 'house') return !OWNED.has(preset);
  return street ? MOVES[family][street].includes(preset) : STREETS.some((each) => MOVES[family][each].includes(preset));
}
/** Without a theme, only what the house plays. */
export const suits = (preset: { id: string }, theme?: Pick<Theme, 'table' | 'companion' | 'scene'>, street?: Street): boolean => belongs(preset.id, theme ? familyOf(theme) : 'house', street);

export interface Looks { faces: CardAppearance['face'][]; backs: CardAppearance['back'][]; motifs: TableMotif[]; emblems: TableEmblem[] }
const own = (faces: Looks['faces'], backs: Looks['backs'], motif: TableMotif, emblem: TableEmblem): Looks => ({ faces: [...faces, 'native'], backs, motifs: [motif], emblems: [emblem, 'none'] });
/** The decks, patterns and emblems drawn for a family. PokerNow's own faces, and a back of your own, go anywhere. */
const LOOKS: Record<Exclude<Family, 'salon'>, Looks> = {
  house: { faces: ['classic', 'modern', 'midnight', 'neon', 'sakura', 'couture', 'native'], backs: ['crosshatch', 'diamonds', 'solid', 'circuit', 'petals', 'chrome'], motifs: [...HOUSE_MOTIFS], emblems: ['spade', 'crown', 'laurel', 'blossom', 'bolt', 'none'] },
  anime: own(['cel'], ['sunset', 'burst'], 'anime', 'blossom'), rain: own(['holo'], ['holo'], 'rain', 'sigil'), breach: own(['cipher'], ['glyph'], 'breach', 'chip'),
  arcade: own(['pixel'], ['pixel'], 'arcade', 'coin'), puppy: own(['puppy'], ['paws'], 'puppy', 'paw'), cat: own(['cat'], ['yarn'], 'cat', 'yarn'),
};
export const looksOf = (family: Family): Looks => LOOKS[family === 'salon' ? 'house' : family];

/** What a theme would play if nobody had chosen anything: what its room ships with, or its family's. */
export function usualAnimations(theme: Pick<Theme, 'id' | 'table' | 'companion' | 'scene'>): Theme['animations'] {
  const family = familyOf(theme), shipped = builtInTheme(theme.id);
  if (shipped && familyOf(shipped) === family) return structuredClone((theme.id === 'room-monte-carlo' && wornColourway(theme.table)?.look.animations) || shipped.animations);
  return family === 'house' ? signatureAnimations() : structuredClone(builtInTheme(HOME[family])!.animations);
}

/** A theme whose every street plays something that belongs to it. Returned as it is if nothing has to change. */
export function settle<T extends Theme>(theme: T): T {
  const family = familyOf(theme), fits = (street: Street): boolean => { const { preset } = theme.animations[street]; return preset === 'random' ? family === 'house' : belongs(preset, family, street); };
  const wrong = STREETS.filter((street) => !fits(street)); if (!wrong.length) return theme;
  const usual = usualAnimations(theme); if (family === 'salon' && JSON.stringify(usual) === JSON.stringify(theme.animations)) return theme;
  return { ...theme, animations: { ...theme.animations, ...Object.fromEntries(wrong.map((street) => [street, usual[street]])) } };
}

/**
 * A built-in room back in its own world, for libraries saved when anything could be put on
 * anything: a deck, pattern or companion borrowed from elsewhere goes back to the room's own.
 * Colours, words, pictures and everything else its owner chose stay.
 */
export function comeHome(theme: Theme): Theme {
  const shipped = builtInTheme(theme.id); if (!shipped) return settle(theme);
  if (shipped.scene) { const { companion: _, ...rest } = theme; return { ...rest, card: structuredClone(shipped.card), table: structuredClone(shipped.table), board: structuredClone(shipped.board), animations: structuredClone(shipped.animations), scene: shipped.scene }; }
  const { companion, ...rest } = theme, looks = looksOf(familyOf(shipped)), base = (theme.id === 'room-monte-carlo' && wornColourway(theme.table)?.look) || shipped;
  const card = { ...theme.card }, table = { ...theme.table };
  if (!looks.faces.includes(card.face)) { const { face, faceColor, redColor, blackColor, borderColor, borderRadius } = base.card; Object.assign(card, { face, faceColor, redColor, blackColor, borderColor, borderRadius }); }
  if (card.back !== 'image' && !looks.backs.includes(card.back)) Object.assign(card, { back: base.card.back, backColor: base.card.backColor });
  if (!looks.motifs.includes(table.motif)) table.motif = base.table.motif;
  if (!looks.emblems.includes(table.emblem)) table.emblem = base.table.emblem;
  return settle({ ...rest, card, table, ...(companion && shipped.companion ? { companion: { ...companion, kind: shipped.companion.kind } } : {}) });
}
