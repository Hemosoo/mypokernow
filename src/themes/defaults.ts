import type { AnimationAssignment, EffectSettings, Library, Street, Theme } from '../types';

const timestamp = '2026-11-11T00:00:00.000Z';

/** The house choreography, for tables without effects of their own: one deal, and a surprise that suits the table on every street after it. */
export const signatureAnimations = (): Record<Street, AnimationAssignment> => ({
  deal: { preset: 'deal.storm', parameters: {} },
  flop: { preset: 'random', parameters: {} },
  turn: { preset: 'random', parameters: {} },
  river: { preset: 'random', parameters: {} },
});

export const defaultEffects = (): EffectSettings => ({ chips: true, celebrations: true, moments: true, ambience: true, winSize: 'balanced', othersWins: true });

interface RoomSpec {
  id: string; name: string; description: string;
  felt: string; rail: string; trim: string; room: string;
  back: string; backStyle: Theme['card']['back'];
  face: Theme['card']['face']; paper: string; red: string; black: string; edge: string;
  emblem: Theme['table']['emblem']; glow: string;
  motif?: Theme['table']['motif'];
  /** A room with effects of its own always plays them; the others are dealt their own way and then surprise. */
  animations?: [deal: string, flop: string, turn: string, river: string];
  radius?: number;
}

function room(spec: RoomSpec): Theme {
  return {
    version: 2, id: spec.id, name: spec.name, description: spec.description, createdAt: timestamp, updatedAt: timestamp,
    card: { aura: { enabled: true, color: spec.trim, strength: 0.4 }, face: spec.face, back: spec.backStyle, backColor: spec.back, faceColor: spec.paper, redColor: spec.red, blackColor: spec.black, borderColor: spec.edge, borderRadius: spec.radius ?? 7, shadow: 0.5 },
    table: { feltColor: spec.felt, railColor: spec.rail, backgroundColor: spec.room, trimColor: spec.trim, inscription: '', emblem: spec.emblem, motif: spec.motif ?? 'classic' },
    board: { color: spec.felt, highlight: spec.glow, spacing: 12, shadow: 0.5 },
    animations: spec.animations ? {
      deal: { preset: spec.animations[0], parameters: {} }, flop: { preset: spec.animations[1], parameters: {} },
      turn: { preset: spec.animations[2], parameters: {} }, river: { preset: spec.animations[3], parameters: {} },
    } : signatureAnimations(),
  };
}

/**
 * Classic comes in five colourways. Each is a whole look (felt, rail, trim, deck,
 * back, emblem and deal), so choosing one changes the table completely, but they
 * share one theme: they were separate rooms once, and too alike to stand apart.
 */
export interface Colourway { id: string; name: string; note: string; look: Pick<Theme, 'card' | 'table' | 'board' | 'animations'> }
const classic = (id: string, name: string, note: string, spec: Omit<RoomSpec, 'id' | 'name' | 'description'>): Colourway => {
  const { card, table, board, animations } = room({ ...spec, id: 'room-monte-carlo', name: 'Classic', description: '' });
  return { id, name, note, look: { card, table, board, animations } };
};
export const CLASSIC_COLOURWAYS: Colourway[] = [
  classic('emerald', 'Emerald', 'Green felt, a gold inlay and engraved serif cards.', { felt: '#0e5a41', rail: '#1c1613', trim: '#d4b274', room: '#0a0e0c',
    back: '#0c3a2c', backStyle: 'crosshatch', face: 'classic', paper: '#fbf7ec', red: '#b8242f', black: '#16181b', edge: '#e6dcc4', emblem: 'spade', glow: '#f2d08a' }),
  classic('obsidian', 'Obsidian', 'Charcoal felt, brushed silver and flat modern cards.', { felt: '#20252b', rail: '#0d0e10', trim: '#cfd5dd', room: '#060708',
    back: '#101216', backStyle: 'solid', face: 'modern', paper: '#f7f7f5', red: '#c92b3c', black: '#111316', edge: '#d9dce0', emblem: 'crown', glow: '#e9eef5',
    animations: ['deal.dealer-flick', 'random', 'random', 'random'], radius: 4 }),
  classic('claret', 'Claret', 'Deep red felt, warm gold and a laurel emblem.', { felt: '#6a1626', rail: '#201210', trim: '#e2bd7c', room: '#0c0607',
    back: '#4b0f1b', backStyle: 'crosshatch', face: 'classic', paper: '#fcf6ea', red: '#a81c2a', black: '#191415', edge: '#ead9bd', emblem: 'laurel', glow: '#ffd995',
    animations: ['deal.orbit', 'random', 'random', 'random'] }),
  classic('midnight', 'Midnight', 'Midnight-blue felt and a rose-gold inlay.', { felt: '#133a60', rail: '#10171f', trim: '#dea97f', room: '#05080d',
    back: '#0e2d4d', backStyle: 'diamonds', face: 'modern', paper: '#f8f7f3', red: '#c2303d', black: '#101821', edge: '#dcdfe4', emblem: 'spade', glow: '#ffcfa6',
    animations: ['deal.pitch', 'random', 'random', 'random'], radius: 9 }),
  classic('sakura', 'Sakura', 'Dusk-blue felt, cherry wood and falling petals.', { felt: '#2d3c5a', rail: '#2b1a1c', trim: '#e9b2bf', room: '#110c12',
    back: '#8e3a55', backStyle: 'petals', face: 'sakura', paper: '#fcf5ef', red: '#c23c5c', black: '#2a2a3e', edge: '#ecd8d3', emblem: 'blossom', glow: '#ffd0dc',
    motif: 'sakura', animations: ['deal.pitch', 'random', 'random', 'random'], radius: 10 }),
];
const lookKey = (theme: Pick<Theme, 'card' | 'table' | 'board' | 'animations'>): string => JSON.stringify([theme.card, theme.table, theme.board, theme.animations]);
/** Which Classic colourway a theme is wearing, if it is wearing one exactly. */
export const colourwayOf = (theme: Pick<Theme, 'card' | 'table' | 'board' | 'animations'>): Colourway | undefined =>
  CLASSIC_COLOURWAYS.find((colourway) => lookKey(colourway.look) === lookKey(theme));
/**
 * What Neon, Chrome and Classic in each colourway played on the flop, turn and river until library
 * version 13, when they began to surprise. A saved copy still on these is told apart from a choice.
 */
export const FIXED_UNTIL_V13: Record<string, [flop: string, turn: string, river: string]> = {
  'room-neon': ['flop.crystal-spread', 'reveal.fragment-assembly', 'reveal.crystallization'], 'room-chrome': ['flop.crystal-spread', 'reveal.spotlight', 'reveal.crystallization'],
  emerald: ['flop.grand', 'reveal.spotlight', 'reveal.showdown'], obsidian: ['flop.triple-spread', 'reveal.turnover', 'reveal.turnover'], claret: ['flop.triple-orbit', 'reveal.slam', 'reveal.showdown'],
  midnight: ['flop.cascade', 'reveal.squeeze', 'reveal.spotlight'], sakura: ['flop.cascade', 'reveal.turnover', 'reveal.squeeze'],
};
/** Which colourway's table a saved Classic has, told by its felt and rail, whatever else about it was changed. */
export const wornColourway = (table: unknown): Colourway | undefined => CLASSIC_COLOURWAYS.find(({ look }) => {
  const worn = table as Partial<Theme['table']> | undefined; return worn?.feltColor === look.table.feltColor && worn.railColor === look.table.railColor;
});
/** A theme dressed in a colourway; everything else about it stays. */
export const withColourway = (theme: Theme, colourway: Colourway): Theme => ({ ...theme, ...structuredClone(colourway.look) });

/**
 * The house rooms: Classic in its colourways, then the rooms with a world of
 * their own. Neon, Arcade, Rain District, Breach, Puppy and Cat Café each add
 * their own felt, deck, chips, ambience and effects.
 */
export const builtInThemes: Theme[] = [
  { ...room({ id: 'room-monte-carlo', name: 'Classic', description: 'Green felt, a gold inlay and engraved serif cards. A different reveal every hand.',
    felt: '#0e5a41', rail: '#1c1613', trim: '#d4b274', room: '#0a0e0c', back: '#0c3a2c', backStyle: 'crosshatch', face: 'classic', paper: '#fbf7ec', red: '#b8242f',
    black: '#16181b', edge: '#e6dcc4', emblem: 'spade', glow: '#f2d08a' }), ...structuredClone(CLASSIC_COLOURWAYS[0]!.look) },
  room({ id: 'room-neon', name: 'Neon', description: 'Night-city felt with a lit grid and glowing cards. A different reveal every hand.', felt: '#121a3a', rail: '#07070d', trim: '#43e3ff', room: '#05040c',
    back: '#140d2e', backStyle: 'circuit', face: 'neon', paper: '#0c0e18', red: '#ff4f9a', black: '#63e6ff', edge: '#313a66', emblem: 'bolt', glow: '#8af4ff',
    motif: 'neon', animations: ['deal.storm', 'random', 'random', 'random'], radius: 6 }),
  room({ id: 'room-arcade', name: 'Arcade', description: 'Pixel cards, a dithered blue felt and stepped, sprite-style moves.', felt: '#1a3fae', rail: '#2a1a4a', trim: '#ffcc1a', room: '#06060f',
    back: '#2337c9', backStyle: 'pixel', face: 'pixel', paper: '#ffffff', red: '#e4202e', black: '#141414', edge: '#141414', emblem: 'coin', glow: '#ffe36b',
    motif: 'arcade', animations: ['deal.pixel', 'flop.pixel', 'reveal.pixel', 'reveal.pixel'], radius: 0 }),
  room({ id: 'room-rain', name: 'Rain District', description: 'Wet asphalt, sign light in the puddles and holographic cards.', felt: '#17181f', rail: '#33343d', trim: '#ff3d8b', room: '#07060c',
    back: '#141a2a', backStyle: 'holo', face: 'holo', paper: '#0f1a22', red: '#ff5c9d', black: '#a8f4ff', edge: '#2f6b78', emblem: 'sigil', glow: '#ffb84a',
    motif: 'rain', animations: ['deal.dealer-flick', 'flop.hologram', 'reveal.hologram', 'reveal.hologram'], radius: 5 }),
  room({ id: 'room-breach', name: 'Breach', description: 'A hacker’s rig: circuit traces, glitches and cards that decrypt.', felt: '#1b1d20', rail: '#0c0d0e', trim: '#b7ff3c', room: '#040505',
    back: '#0b0c0d', backStyle: 'glyph', face: 'cipher', paper: '#0b0c0d', red: '#ff4646', black: '#b7ff3c', edge: '#30353a', emblem: 'chip', glow: '#c8ff6a',
    motif: 'breach', animations: ['deal.packet', 'flop.decrypt', 'reveal.decrypt', 'reveal.decrypt'], radius: 2 }),
];

/**
 * Puppy: a whole room built around a 3D puppy who deals, reveals, sweeps the
 * chips and celebrates. Warm caramel leather, soft forest felt with paw prints,
 * bone-and-paw chips and a matching deck.
 */
export const puppyTheme: Theme = {
  ...room({ id: 'room-puppy', name: 'Puppy', description: '', felt: '#2f6b52', rail: '#6b3f24', trim: '#e8b86a', room: '#170f0a',
    back: '#c8794a', backStyle: 'paws', face: 'puppy', paper: '#fffaf0', red: '#c8394a', black: '#2a211c', edge: '#ecd9bc', emblem: 'paw', glow: '#ffd79a' }),
  description: 'A playful 3D puppy brings your poker table to life.',
  animations: { deal: { preset: 'deal.puppy', parameters: {} }, flop: { preset: 'flop.puppy', parameters: {} },
    turn: { preset: 'turn.puppy', parameters: {} }, river: { preset: 'river.puppy', parameters: {} } },
  companion: { kind: 'puppy', animations: true, intensity: 'normal', scale: 'medium', coat: 'golden', collar: 'ruby' },
};
puppyTheme.table = { ...puppyTheme.table, motif: 'puppy' };
puppyTheme.card = { ...puppyTheme.card, borderRadius: 9, aura: { enabled: true, color: '#ffd79a', strength: 0.45 } };
builtInThemes.push(puppyTheme);

/**
 * Cat Café: the cat's room. Soft teal felt with paw prints and yarn, warm wood,
 * a cat deck, and a cat who flicks, bats, pushes and pounces the cards into place.
 */
export const catTheme: Theme = {
  ...room({ id: 'room-cat', name: 'Cat Café', description: 'A 3D grey tabby who bats a yarn ball across the flop.', felt: '#2f6668', rail: '#5e3c28', trim: '#f0b46a', room: '#130e0b',
    back: '#b4574f', backStyle: 'yarn', face: 'cat', paper: '#fffaf2', red: '#c4374a', black: '#2b2422', edge: '#ecdcc4', emblem: 'yarn', glow: '#ffd9a0', motif: 'cat', radius: 9 }),
  animations: { deal: { preset: 'deal.cat', parameters: {} }, flop: { preset: 'flop.cat', parameters: {} },
    turn: { preset: 'turn.cat', parameters: {} }, river: { preset: 'river.cat', parameters: {} } },
  companion: { kind: 'cat', animations: true, intensity: 'normal', scale: 'medium', collar: 'sapphire', catCoat: 'grey', eyes: 'amber' },
};
catTheme.card = { ...catTheme.card, aura: { enabled: true, color: '#ffd9a0', strength: 0.45 } };
builtInThemes.push(catTheme);
/**
 * Anime: a dusk-violet room with a screentone felt, the Cel Hero deck (title-card
 * ranks, cel-shaded suits, a sunset-ray back) and drifting petals, whose flop, turn and river are 3D cinematic shots (src/cinema): a dive
 * through glowing shards, a storm drop and a slow-motion final strike, each ending in
 * an impact frame as the cards slam onto the board.
 */
export const animeTheme: Theme = room({ id: 'room-anime', name: 'Anime', description: 'Dusk skies and 3D cinematic reveals: speed lines, light ribbons and impact frames.',
  felt: '#251a4c', rail: '#0e0a1e', trim: '#ff3d6e', room: '#07051a', back: '#2a1c62', backStyle: 'sunset', face: 'cel', paper: '#fffaf6', red: '#f0245a', black: '#2b1d6e',
  edge: '#1a1033', emblem: 'blossom', glow: '#ffd27a', motif: 'anime', animations: ['deal.afterimage', 'flop.skyfall', 'reveal.thunder', 'reveal.final-strike'], radius: 7 });
animeTheme.card = { ...animeTheme.card, aura: { enabled: true, color: '#ffd27a', strength: 0.45 } };
builtInThemes.push(animeTheme);
/**
 * Chrome: the Couture deck (suit-coloured chrome frames, pale chrome indices and a
 * gold italic numeral across the foil) on a matte carbon-fibre table with a chrome
 * ring around the board, where light drifts slowly across the felt while nobody acts.
 */
export const chromeTheme: Theme = room({ id: 'room-chrome', name: 'Chrome', description: 'Suit-coloured chrome cards with gold italic numerals, on carbon fibre with light drifting across it.',
  felt: '#17181c', rail: '#141518', trim: '#c8cdd8', room: '#08090b', back: '#2a2d34', backStyle: 'chrome', face: 'couture', paper: '#0b0c11', red: '#d0122a', black: '#111318',
  edge: '#05060a', emblem: 'none', glow: '#e9edf5', motif: 'chrome', animations: ['deal.dealer-flick', 'random', 'random', 'random'], radius: 5 });
builtInThemes.push(chromeTheme);
/**
 * The Salon: not a skin but a place (src/salon). You sit at the table in a private
 * high-roller room, in first person and in 3D, while PokerNow runs the game underneath.
 * The flat look below is what shows while the room loads, or where it cannot be drawn.
 */
export const salonTheme: Theme = { ...room({ id: 'room-salon', name: 'The Salon', description: 'Sit down at the table: a first-person 3D card room, with a fire going and rain on the windows.',
  felt: '#0f4a33', rail: '#1d120e', trim: '#c79a52', room: '#0c0706', back: '#4a0f18', backStyle: 'crosshatch', face: 'classic', paper: '#f7f1e3', red: '#b1111c', black: '#131316',
  edge: '#d9ccb0', emblem: 'spade', glow: '#ffce86', motif: 'classic', animations: ['deal.pitch', 'flop.grand', 'reveal.spotlight', 'reveal.showdown'], radius: 6 }), scene: 'salon' };
builtInThemes.push(salonTheme);
/**
 * The order of every list, the most elaborate first: a room in 3D, 3D shots, 3D characters,
 * moving light and weather, then the plainer tables. Written once here and followed everywhere.
 */
const HOUSE_ORDER = ['room-salon', 'room-anime', 'room-puppy', 'room-cat', 'room-chrome', 'room-rain', 'room-breach', 'room-neon', 'room-arcade', 'room-monte-carlo'];
const place = (theme: Pick<Theme, 'id'>): number => { const at = HOUSE_ORDER.indexOf(theme.id); return at < 0 ? HOUSE_ORDER.length : at; };
/** Built-in themes in house order, then the owner's own in the order they were added. */
export const inHouseOrder = (themes: readonly Theme[]): Theme[] => [...themes].sort((a, b) => place(a) - place(b));
builtInThemes.sort((a, b) => place(a) - place(b));
/** Rooms added with library version 11. */
export const ROOMS_SINCE_V11: string[] = ['room-salon'];
/** Rooms added with library version 10. */
export const ROOMS_SINCE_V10: string[] = ['room-chrome'];
/** Rooms added with library version 8. */
export const ROOMS_SINCE_V8: string[] = ['room-anime'];

/** Rooms added after library version 3; existing libraries receive them once. */
export const ROOMS_SINCE_V4: string[] = ['room-puppy'];
/** Rooms added with library version 5. */
export const ROOMS_SINCE_V5: string[] = ['room-neon', 'room-sakura'];
/** Rooms added with library version 6. */
export const ROOMS_SINCE_V6: string[] = ['room-arcade', 'room-rain', 'room-breach', 'room-cat'];
/**
 * Rooms folded into Classic with library version 7, and the colourway each became.
 * An untouched copy goes; one its owner changed stays, as their own theme.
 */
export const RETIRED_ROOMS: Record<string, string> = { 'room-obsidian': 'obsidian', 'room-rouge': 'claret', 'room-riviera': 'midnight', 'room-sakura': 'sakura' };
/** When every built-in room was last changed; a room still carrying it has never been edited. */
export const BUILT_IN_TIMESTAMP = timestamp;
export const isBuiltIn = (id: string): boolean => builtInThemes.some((theme) => theme.id === id);
/** A built-in exactly as shipped (for Classic: in any of its colourways). */
export const isOriginal = (theme: Theme): boolean => {
  const original = builtInTheme(theme.id);
  if (!original) return false;
  const same = lookKey(original) === lookKey(theme) && JSON.stringify(original.companion ?? null) === JSON.stringify(theme.companion ?? null);
  return same || (theme.id === 'room-monte-carlo' && Boolean(colourwayOf(theme)));
};
/**
 * A built-in nobody has changed is always today's version. Libraries saved long ago hold copies
 * as they shipped then (a puppy with no coat, a tabby cat), which would neither look like the
 * theme nor match its recording. Every edit stamps the time, so an untouched copy still carries
 * the shipping date. Classic keeps the colourway it wears.
 */
export const freshen = (theme: Theme): Theme => isBuiltIn(theme.id) && theme.updatedAt === BUILT_IN_TIMESTAMP && !isOriginal(theme) ? structuredClone(builtInTheme(theme.id)!) : theme;
export const builtInTheme = (id: string): Theme | undefined => builtInThemes.find((theme) => theme.id === id);

/** What a new library starts on. The Salon leads the list, but Classic runs on any computer, so 3D is something its owner chooses. */
export const DEFAULT_THEME_ID = 'room-monte-carlo';
export function createDefaultTheme(): Theme { return structuredClone(builtInTheme(DEFAULT_THEME_ID)!); }
/** The theme that takes over when the one in use has gone: Classic, else any flat theme, else whatever is left. */
export const fallbackTheme = (themes: readonly Theme[]): Theme | undefined => themes.find((theme) => theme.id === DEFAULT_THEME_ID) ?? themes.find((theme) => !theme.scene) ?? themes[0];
export function createDefaultLibrary(): Library {
  return { version: 13, settings: { enabled: true, reducedMotion: false, speed: 1, activeThemeId: DEFAULT_THEME_ID, effects: defaultEffects(), favorites: [], recent: [] }, themes: structuredClone(builtInThemes) };
}

/** Identifiers and timestamp of the three themes shipped before the rooms existed. */
export const LEGACY_BUILT_IN = { ids: ['theme-aurora', 'theme-midnight', 'theme-velvet'], timestamp: '2026-10-22T00:00:00.000Z' } as const;
