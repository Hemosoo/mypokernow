import { z } from 'zod';
import type { Library, Street, Theme } from '../types';
import { getPreset } from '../animation/registry';
import { SHOWPIECE_UPGRADES } from '../animation/presets/showpiece';
import { comeHome, settle } from './family';
import { BUILT_IN_TIMESTAMP, builtInTheme, builtInThemes, CLASSIC_COLOURWAYS, DEFAULT_THEME_ID, defaultEffects, fallbackTheme, FIXED_UNTIL_V13, freshen, inHouseOrder, isBuiltIn, LEGACY_BUILT_IN, RETIRED_ROOMS, ROOMS_SINCE_V10, ROOMS_SINCE_V11, ROOMS_SINCE_V4, ROOMS_SINCE_V5, ROOMS_SINCE_V6, ROOMS_SINCE_V8, wornColourway } from './defaults';

const hex = z.string().regex(/^#[0-9a-f]{6}$/i, 'Use a 6-digit colour code such as #1a7f4b');
const asset = z.string().regex(/^asset:[a-zA-Z0-9-]{1,80}$/).optional();
const finite = (min: number, max: number) => z.number().finite().min(min).max(max);
// Felt lettering is drawn into an SVG; keep it to plain words and light punctuation.
const inscription = z.string().max(28).regex(/^[\p{L}\p{N} .,'’&·+\-]*$/u, 'Use letters, numbers and simple punctuation');
const assignment = z.object({
  preset: z.string().min(1).max(80),
  parameters: z.record(z.string().min(1).max(60), finite(-10000, 10000)).refine((value) => Object.keys(value).length <= 40, 'Too many parameters'),
}).strict();

export const themeSchema = z.object({
  version: z.literal(2), id: z.string().regex(/^[a-zA-Z0-9-]{1,100}$/), name: z.string().trim().min(1).max(80),
  createdAt: z.string().datetime(), updatedAt: z.string().datetime(),
  card: z.object({
    aura: z.object({enabled:z.boolean(),color:hex,strength:finite(0,1)}).strict().default({enabled:true,color:'#d4b274',strength:0.4}),
    face: z.enum(['classic', 'modern', 'midnight', 'native', 'puppy', 'neon', 'sakura', 'pixel', 'holo', 'cipher', 'cat', 'cel', 'couture']),
    back: z.enum(['crosshatch', 'diamonds', 'solid', 'image', 'paws', 'circuit', 'petals', 'pixel', 'holo', 'glyph', 'yarn', 'burst', 'sunset', 'chrome']),
    backColor: hex, backImage: asset, faceColor: hex, redColor: hex, blackColor: hex, borderColor: hex,
    borderRadius: finite(0, 14), shadow: finite(0, 1),
  }).strict(),
  table: z.object({
    feltColor: hex, railColor: hex, backgroundColor: hex, backgroundImage: asset,
    trimColor: hex, inscription, emblem: z.enum(['spade', 'crown', 'laurel', 'paw', 'blossom', 'bolt', 'coin', 'sigil', 'chip', 'yarn', 'none']),
    motif: z.enum(['classic', 'puppy', 'neon', 'sakura', 'arcade', 'rain', 'breach', 'cat', 'anime', 'chrome']).default('classic'),
  }).strict(),
  board: z.object({ color: hex, highlight: hex, spacing: finite(0, 32), shadow: finite(0, 1) }).strict(),
  animations: z.object({ deal: assignment, flop: assignment, turn: assignment, river: assignment }).strict(),
  description: z.string().trim().max(140).optional(),
  companion: z.object({
    kind: z.enum(['puppy', 'cat']), animations: z.boolean(),
    intensity: z.enum(['subtle', 'normal', 'playful']), scale: z.enum(['small', 'medium', 'large']),
    coat: z.enum(['golden', 'chocolate', 'cream', 'midnight', 'silver']).optional(), collar: z.enum(['ruby', 'sapphire', 'emerald', 'violet']).optional(),
    catCoat: z.enum(['grey', 'black', 'tabby', 'tuxedo', 'calico', 'bluegrey']).optional(), eyes: z.enum(['green', 'amber', 'blue']).optional(),
  }).strict().optional(),
  scene: z.enum(['salon']).optional(),
}).strict();

const effectsSchema = z.object({ chips: z.boolean(), celebrations: z.boolean(), moments: z.boolean(), ambience: z.boolean(),
  winSize: z.enum(['quiet', 'balanced', 'loud']).default('balanced'), othersWins: z.boolean().default(true) }).strict();
export const librarySchema = z.object({
  version: z.literal(15),
  settings: z.object({ enabled: z.boolean(), reducedMotion: z.boolean(), speed: finite(0.25, 3), activeThemeId: z.string().min(1).max(100), effects: effectsSchema,
    favorites: z.array(z.string().regex(/^[a-z0-9.-]{1,80}$/)).max(64).default([]),
    recent: z.array(z.string().regex(/^[a-zA-Z0-9-]{1,100}$/)).max(12).default([]),
    mode: z.enum(['simple', 'studio']).optional() }).strict(),
  themes: z.array(themeSchema).min(1).max(100),
}).strict();

type Loose = Record<string, unknown>;
const isObject = (value: unknown): value is Loose => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

/**
 * Earlier themes carry the same appearance fields. Version 0 had no timestamps;
 * version 1 predates the table inlay, felt inscription and emblem. Never accept code.
 */
export function migrateTheme(value: unknown): unknown {
  if (!isObject(value)) return value;
  let theme: Loose = value;
  if (theme.version === 0) {
    const now = new Date().toISOString();
    theme = { ...theme, version: 1, createdAt: theme.createdAt ?? now, updatedAt: theme.updatedAt ?? now };
  }
  if (theme.version === 1) {
    const table = isObject(theme.table) ? theme.table : {};
    theme = { ...theme, version: 2, table: { trimColor: '#d4b274', inscription: '', emblem: 'spade', ...table } };
  }
  return theme;
}

/** Checks a theme, then sees to it that it plays only what belongs to it (src/themes/family.ts). */
export function validateTheme(value: unknown): Theme {
  const theme: Theme = themeSchema.parse(migrateTheme(value));
  for (const street of ['deal', 'flop', 'turn', 'river'] as Street[]) {
    const assigned = theme.animations[street];
    if (assigned.preset === 'random') {
      if (Object.keys(assigned.parameters).length) throw new Error('Random mode uses each animation’s default parameters');
      continue;
    }
    const preset = getPreset(assigned.preset);
    if (!preset || !preset.supportedEvents.includes(street)) throw new Error(`Unknown or incompatible preset for ${street}`);
    for (const [key, parameter] of Object.entries(assigned.parameters)) {
      const schema = preset.parameters.find((candidate) => candidate.key === key);
      if (!schema || parameter < schema.min || parameter > schema.max) throw new Error(`Invalid ${preset.name} parameter: ${key}`);
    }
  }
  return settle(theme);
}

/**
 * A version 1 library keeps every theme its owner made. The rooms are added in
 * front, and become active only when the previous choice was an untouched
 * built-in, so a customised table is never replaced behind its owner's back.
 */
function migrateLibraryV1(value: unknown): unknown {
  if (!isObject(value) || value.version !== 1 || !isObject(value.settings) || !Array.isArray(value.themes)) return value;
  const existing = value.themes.map(migrateTheme);
  const ids = new Set(existing.map((theme) => (isObject(theme) ? theme.id : undefined)));
  const rooms = structuredClone(builtInThemes).filter((theme) => !ids.has(theme.id));
  const themes = [...rooms, ...existing].slice(0, 100);
  const settings = value.settings;
  const active = existing.find((theme) => isObject(theme) && theme.id === settings.activeThemeId);
  const untouched = !isObject(active) || ((LEGACY_BUILT_IN.ids as readonly string[]).includes(String(active.id)) && active.updatedAt === LEGACY_BUILT_IN.timestamp);
  return {
    version: 2, themes,
    settings: { ...settings, effects: defaultEffects(), activeThemeId: untouched && rooms.length ? DEFAULT_THEME_ID : settings.activeThemeId },
  };
}

/**
 * Version 3 makes the showpiece animations the house defaults. A street still
 * on the quieter house preset it replaces, at that preset's default tuning, is
 * moved to the showpiece; any other choice or tuning is left exactly as it was.
 * Runs once, as part of the version change.
 */
function upgradeAssignments(theme: unknown): unknown {
  if (!isObject(theme) || !isObject(theme.animations)) return theme;
  const animations: Loose = { ...theme.animations };
  for (const [street, assigned] of Object.entries(animations)) {
    if (!isObject(assigned) || typeof assigned.preset !== 'string' || !isObject(assigned.parameters)) continue;
    const replacement = SHOWPIECE_UPGRADES[assigned.preset], previous = getPreset(assigned.preset);
    if (!replacement || !previous) continue;
    const untuned = Object.entries(assigned.parameters).every(([key, value]) => previous.parameters.find((schema) => schema.key === key)?.default === value);
    if (untuned) animations[street] = { preset: replacement, parameters: {} };
  }
  return { ...theme, animations };
}

/**
 * Versions 4, 5, 6 and 8 each add the rooms introduced with them (Puppy; Neon and
 * Sakura; Arcade, Rain District, Breach and Cat Café; Anime), once, after the owner's
 * own themes are kept. Nothing is replaced. The two win settings arrive with
 * version 6 through their schema defaults, so earlier effect choices stay as they were.
 */
function addNewRooms(library: Loose, rooms: string[], version: number): Loose {
  const themes = Array.isArray(library.themes) ? library.themes : [];
  const ids = new Set(themes.map((theme) => (isObject(theme) ? theme.id : undefined)));
  const added = structuredClone(builtInThemes).filter((theme) => rooms.includes(theme.id) && !ids.has(theme.id));
  return { ...library, version, themes: [...themes, ...added].slice(0, 100) };
}

/**
 * Version 7 folds Obsidian, Rouge, Riviera and Sakura into Classic (Monte Carlo)
 * as colourways. Only untouched copies go; a room its owner changed stays as their
 * own theme. If one of them was in use, Classic takes over wearing that room's
 * colourway, so the table looks exactly as before. Untouched Classic and Cat Café
 * are refreshed to their new versions (the Cat Café's cat is now a grey tabby).
 */
function foldClassicRooms(library: Loose): Loose {
  const themes = Array.isArray(library.themes) ? library.themes : [];
  const settings: Loose = isObject(library.settings) ? library.settings : {};
  // Untouched means never saved since it shipped and still exactly its shipped look; anything else is the owner's.
  const shipped = (theme: Loose): string | undefined => {
    if (theme.id === 'room-cat') { const cat = builtInTheme('room-cat')!; return JSON.stringify([theme.card, theme.table, theme.board, theme.animations]) === JSON.stringify([cat.card, cat.table, cat.board, cat.animations]) ? 'cat' : undefined; }
    return wornColourway(theme.table)?.id;
  };
  const expected: Record<string, string> = { ...RETIRED_ROOMS, 'room-monte-carlo': 'emerald', 'room-cat': 'cat' };
  const untouched = (theme: unknown): theme is Loose => isObject(theme) && theme.updatedAt === BUILT_IN_TIMESTAMP && shipped(theme) === expected[String(theme.id)];
  const classicTheme = themes.find((theme) => isObject(theme) && theme.id === 'room-monte-carlo');
  const classicFree = classicTheme ? untouched(classicTheme) : themes.length < 100;
  let active = settings.activeThemeId, colourway: string | undefined;
  const kept: unknown[] = [];
  for (const theme of themes) {
    const id = isObject(theme) ? String(theme.id) : '';
    const retired = RETIRED_ROOMS[id];
    if (retired && untouched(theme)) {
      // The room in use only goes if Classic can take its look without losing the owner's own edits.
      if (id !== active) continue;
      if (classicFree) { colourway = retired; active = 'room-monte-carlo'; continue; }
    }
    if ((id === 'room-monte-carlo' || id === 'room-cat') && untouched(theme)) { kept.push(structuredClone(builtInTheme(id))); continue; }
    kept.push(theme);
  }
  // Classic is always there, unless the library is already full of the owner's own themes.
  if (!kept.some((theme) => isObject(theme) && theme.id === 'room-monte-carlo') && kept.length < 100) kept.unshift(structuredClone(builtInTheme('room-monte-carlo')));
  if (colourway) {
    const look = CLASSIC_COLOURWAYS.find((item) => item.id === colourway)?.look;
    const index = kept.findIndex((theme) => isObject(theme) && theme.id === 'room-monte-carlo');
    if (look && index >= 0) kept[index] = { ...(kept[index] as Loose), ...structuredClone(look) };
  }
  const ids = new Set(kept.map((theme) => (isObject(theme) ? theme.id : undefined)));
  const recent = Array.isArray(settings.recent) ? settings.recent.filter((id) => ids.has(id)) : settings.recent;
  return { ...library, version: 7, themes: kept, settings: { ...settings, activeThemeId: active, ...(recent ? { recent } : {}) } };
}

/**
 * Version 9 gives the Anime room its own deck, Cel Hero with the sunset-ray back. Only
 * an untouched copy (never saved, still on the deck it shipped with) changes, and only
 * its cards; a room its owner edited keeps their choices.
 */
function refreshAnimeDeck(library: Loose): Loose {
  const themes = Array.isArray(library.themes) ? library.themes : [];
  const anime = builtInTheme('room-anime')!;
  const refreshed = themes.map((theme) => isObject(theme) && theme.id === 'room-anime' && theme.updatedAt === BUILT_IN_TIMESTAMP
    && isObject(theme.card) && theme.card.face === 'modern' && theme.card.back === 'burst' ? { ...theme, card: structuredClone(anime.card) } : theme);
  return { ...library, version: 9, themes: refreshed };
}

/**
 * Version 10 finishes retiring Obsidian, Rouge, Riviera and Sakura. Version 7 kept
 * any copy that had ever been changed, even by one slider, and those copies stayed
 * behind under the owner's themes. Now every copy still carrying a retired room's id
 * goes; themes the owner made or duplicated have ids of their own and are untouched.
 * If one was in use, Classic takes over, wearing that room's colourway unless the
 * owner has edited Classic (their edits are never overwritten).
 */
function retireLeftoverRooms(library: Loose): Loose {
  const themes = Array.isArray(library.themes) ? library.themes : [];
  const settings: Loose = isObject(library.settings) ? library.settings : {};
  const retired = (theme: unknown): boolean => isObject(theme) && typeof theme.id === 'string' && theme.id in RETIRED_ROOMS;
  if (!themes.some(retired)) return library;
  const kept = themes.filter((theme) => !retired(theme));
  let active = settings.activeThemeId;
  if (typeof active === 'string' && active in RETIRED_ROOMS) {
    const look = CLASSIC_COLOURWAYS.find((item) => item.id === RETIRED_ROOMS[active as string])?.look;
    let index = kept.findIndex((theme) => isObject(theme) && theme.id === 'room-monte-carlo');
    if (index < 0 && kept.length < 100) { kept.unshift(structuredClone(builtInTheme('room-monte-carlo'))); index = 0; }
    // Classic wears the retired room's colourway only if it is untouched; an edited Classic keeps every edit.
    const untouched = index >= 0 && (kept[index] as Loose).updatedAt === BUILT_IN_TIMESTAMP;
    if (untouched && look) kept[index] = { ...(kept[index] as Loose), ...structuredClone(look) };
    active = index >= 0 ? 'room-monte-carlo' : undefined;
  }
  const ids = new Set(kept.map((theme) => (isObject(theme) ? theme.id : undefined)));
  const recent = Array.isArray(settings.recent) ? settings.recent.filter((id) => ids.has(id)) : settings.recent;
  const favorites = Array.isArray(settings.favorites) ? settings.favorites.filter((id) => ids.has(id)) : settings.favorites;
  return { ...library, themes: kept, settings: { ...settings, ...(active ? { activeThemeId: active } : {}), ...(recent ? { recent } : {}), ...(favorites ? { favorites } : {}) } };
}

/**
 * Version 12 puts The Salon at the top of the list and drops "In preview" from its
 * description, unless its owner wrote their own. Which theme is in use does not change.
 */
function raiseSalon(library: Loose): Loose {
  const themes = Array.isArray(library.themes) ? library.themes : [];
  const isSalon = (theme: unknown): theme is Loose => isObject(theme) && theme.id === 'room-salon';
  const salon = themes.filter(isSalon).map((theme) => typeof theme.description === 'string' && theme.description.endsWith(' In preview.') ? { ...theme, description: theme.description.replace(/ In preview\.$/, '') } : theme);
  return { ...library, version: 12, themes: [...salon, ...themes.filter((theme) => !isSalon(theme))] };
}

/**
 * Version 13: Classic, Neon and Chrome have no flop, turn or river of their own, so they now play a
 * different one each hand, picked from what suits them. A street still on what the theme shipped with
 * changes; any other effect, or a tuned one, is its owner's choice and stays.
 */
function surprise(theme: unknown): unknown {
  if (!isObject(theme) || !isObject(theme.animations) || !['room-monte-carlo', 'room-neon', 'room-chrome'].includes(String(theme.id))) return theme;
  const animations: Loose = { ...theme.animations }, streets = ['flop', 'turn', 'river'] as const;
  const plays = (street: string, preset: string): boolean => {
    const assigned = animations[street]; if (!isObject(assigned) || assigned.preset !== preset) return false;
    const { parameters } = getPreset(preset)!; return Object.entries(isObject(assigned.parameters) ? assigned.parameters : {}).every(([key, value]) => parameters.find((schema) => schema.key === key)?.default === value);
  };
  // Classic in colours of its owner's own counts only if all three streets are still one colourway's set.
  const shipped = theme.id === 'room-monte-carlo' ? FIXED_UNTIL_V13[wornColourway(theme.table)?.id ?? ''] ?? Object.values(FIXED_UNTIL_V13).find((set) => streets.every((street, index) => plays(street, set[index]!))) : FIXED_UNTIL_V13[String(theme.id)];
  for (const [index, street] of streets.entries()) if (shipped && plays(street, shipped[index]!)) animations[street] = { preset: 'random', parameters: {} };
  return { ...theme, animations };
}

/**
 * Version 14: every theme keeps to its own world. A built-in room wearing a deck, pattern or companion
 * from another gets its own back; its owner's colours, words and pictures stay. Themes they made keep
 * their look, and only an effect from another world goes. Anything unreadable is left for the check after.
 */
function sendHome(value: unknown): unknown {
  const read = themeSchema.safeParse(migrateTheme(value)); if (!read.success) return value;
  const theme: Theme = read.data; return isBuiltIn(theme.id) ? comeHome(theme) : settle(theme);
}

/** Version 15: Rain District has a deal of its own, so a theme in its world no longer borrows the plain one. */
function dealtByLight(value: unknown): unknown { const read = themeSchema.safeParse(migrateTheme(value)); return read.success ? settle(read.data as Theme) : value; }

export function migrateLibrary(value: unknown): unknown {
  let library = migrateLibraryV1(value);
  if (isObject(library) && library.version === 2 && Array.isArray(library.themes)) library = { ...library, version: 3, themes: library.themes.map(upgradeAssignments) };
  if (isObject(library) && library.version === 3 && Array.isArray(library.themes)) library = addNewRooms(library, ROOMS_SINCE_V4, 4);
  if (isObject(library) && library.version === 4 && Array.isArray(library.themes)) library = addNewRooms(library, ROOMS_SINCE_V5, 5);
  if (isObject(library) && library.version === 5 && Array.isArray(library.themes)) library = addNewRooms(library, ROOMS_SINCE_V6, 6);
  if (isObject(library) && library.version === 6 && Array.isArray(library.themes)) library = foldClassicRooms(library);
  if (isObject(library) && library.version === 7 && Array.isArray(library.themes)) library = addNewRooms(library, ROOMS_SINCE_V8, 8);
  if (isObject(library) && library.version === 8 && Array.isArray(library.themes)) library = refreshAnimeDeck(library);
  if (isObject(library) && library.version === 9 && Array.isArray(library.themes)) library = addNewRooms(retireLeftoverRooms(library), ROOMS_SINCE_V10, 10);
  if (isObject(library) && library.version === 10 && Array.isArray(library.themes)) library = addNewRooms(library, ROOMS_SINCE_V11, 11);
  if (isObject(library) && library.version === 11 && Array.isArray(library.themes)) library = raiseSalon(library);
  if (isObject(library) && library.version === 12 && Array.isArray(library.themes)) library = { ...library, version: 13, themes: library.themes.map(surprise) };
  if (isObject(library) && library.version === 13 && Array.isArray(library.themes)) library = { ...library, version: 14, themes: library.themes.map(sendHome) };
  if (isObject(library) && library.version === 14 && Array.isArray(library.themes)) library = { ...library, version: 15, themes: library.themes.map(dealtByLight) };
  return library;
}

export function validateLibrary(value: unknown): Library {
  const library = librarySchema.parse(migrateLibrary(value)) as Library;
  library.themes = inHouseOrder(library.themes.map(validateTheme).map(freshen));
  if (new Set(library.themes.map((theme) => theme.id)).size !== library.themes.length) throw new Error('Duplicate theme IDs');
  if (!library.themes.some((theme) => theme.id === library.settings.activeThemeId)) library.settings.activeThemeId = fallbackTheme(library.themes)!.id;
  return library;
}
