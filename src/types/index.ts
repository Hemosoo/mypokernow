export type Street = 'deal' | 'flop' | 'turn' | 'river';
export type VisualEventType = 'TABLE_READY' | 'HAND_VISUAL_RESET' | 'HOLE_CARDS_APPEARED' | 'FLOP_REVEALED' | 'TURN_REVEALED' | 'RIVER_REVEALED';
export type Suit = 'hearts' | 'diamonds' | 'clubs' | 'spades';
export type Rank = 'A' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | 'J' | 'Q' | 'K';
export interface CardIdentity {rank: Rank; suit: Suit}
export interface Rect {x: number; y: number; width: number; height: number}
export interface Point3 {x: number; y: number; z?: number}
export interface VisualCard {
  id: string; identity?: CardIdentity;
  /** The card's own (untransformed) box, centred where it is painted. */
  target: Rect;
  source?: HTMLElement; seatId?: string; round?: number;
  /** Resting tilt in degrees, e.g. PokerNow fans hole cards ±7°. Animations land on it exactly. */
  rotation?: number;
  /** The table shows diamonds blue and clubs green. */
  fourColor?: boolean;
}
export interface VisualEvent {id: string; type: VisualEventType; cards: VisualCard[]; origin: Point3; timestamp: number; seats?: Rect[]}
export interface ParameterSchema {key: string; label: string; min: number; max: number; step: number; default: number; unit?: string}
export interface CardAppearance {
  aura: { enabled: boolean; color: string; strength: number };
  face: 'classic' | 'modern' | 'midnight' | 'native' | 'puppy' | 'neon' | 'sakura' | 'pixel' | 'holo' | 'cipher' | 'cat' | 'cel' | 'couture';
  back: 'crosshatch' | 'diamonds' | 'solid' | 'image' | 'paws' | 'circuit' | 'petals' | 'pixel' | 'holo' | 'glyph' | 'yarn' | 'burst' | 'sunset' | 'chrome'; backColor: string; backImage?: string;
  faceColor: string; redColor: string; blackColor: string; borderColor: string; borderRadius: number; shadow: number;
}
export type TableEmblem = 'spade' | 'crown' | 'laurel' | 'paw' | 'blossom' | 'bolt' | 'coin' | 'sigil' | 'chip' | 'yarn' | 'none';
/** Decorative family for the felt, rail, chips and dealer button. */
export type TableMotif = 'classic' | 'puppy' | 'neon' | 'sakura' | 'arcade' | 'rain' | 'breach' | 'cat' | 'anime' | 'chrome';
export interface TableAppearance {
  feltColor: string; railColor: string; backgroundColor: string; backgroundImage?: string;
  /** Polished metal used for the table inlay, plates, chips and every accent. */
  trimColor: string;
  /** Optional words set into the felt beneath the board. */
  inscription: string;
  emblem: TableEmblem;
  motif: TableMotif;
}
export interface BoardAppearance {color: string; highlight: string; spacing: number; shadow: number}
export interface AnimationAssignment {preset: string; parameters: Record<string, number>}
/** A character who lives on the table and runs the game's animations. */
export interface CompanionSettings {
  kind: CompanionKind;
  /** Off keeps the puppy at the table, resting, without running the action. */
  animations: boolean;
  intensity: 'subtle' | 'normal' | 'playful';
  scale: 'small' | 'medium' | 'large';
  /** Fur colouring. Absent means golden, the original coat. */
  coat?: PuppyCoat;
  /** Collar colour, shared by both characters. Absent means ruby. */
  collar?: PuppyCollar;
  /** The cat's coat, kept apart so switching character never loses either. Absent means the grey tabby. */
  catCoat?: CatCoat;
  /** The cat's eye colour. Absent means amber. */
  eyes?: CatEyes;
}
export type CompanionKind = 'puppy' | 'cat';
export type CatCoat = 'grey' | 'black' | 'tabby' | 'tuxedo' | 'calico' | 'bluegrey';
export type CatEyes = 'green' | 'amber' | 'blue';
export type PuppyCoat = 'golden' | 'chocolate' | 'cream' | 'midnight' | 'silver';
export type PuppyCollar = 'ruby' | 'sapphire' | 'emerald' | 'violet';
/** Things the companion can be asked to do on the studio's preview table. */
export type CompanionAction = 'celebrate' | 'nap' | 'bark' | 'scratch' | 'stretch' | 'tilt';
/** How big a win is allowed to get: Quiet keeps it small, Loud lifts every win a step. */
export type WinSize = 'quiet' | 'balanced' | 'loud';
export interface Theme {
  version: 2; id: string; name: string; createdAt: string; updatedAt: string;
  /** One line shown in the theme library. */
  description?: string;
  card: CardAppearance; table: TableAppearance; board: BoardAppearance; animations: Record<Street, AnimationAssignment>;
  companion?: CompanionSettings;
  /** Replaces the flat table with a 3D room. The rest of the look is what shows while it loads, or if it cannot run. */
  scene?: 'salon';
}
/** Live-table flourishes. Each can be switched off without affecting the skin itself. */
export interface EffectSettings {
  /** Chip stacks for bets and the pot, and the chip movement between them. */
  chips: boolean;
  /** Winner celebrations, scaled to the size of the pot. */
  celebrations: boolean;
  /** Turn light, all-in beat, fold muck and time-pressure cue. */
  moments: boolean;
  /** Drifting light motes above the felt. */
  ambience: boolean;
  /** How grand a win gets. */
  winSize: WinSize;
  /** Celebrate other players' wins too; off keeps theirs to the chips sliding over. */
  othersWins: boolean;
}
export interface Settings {enabled: boolean; reducedMotion: boolean; speed: number; activeThemeId: string; effects: EffectSettings;
  /** Hearted presets. Shuffle ("random") draws from these when any suit the street. */
  favorites: string[];
  /** Most recently applied themes, newest first, for quick switching. */
  recent: string[];
  /** How the studio opens: just picking themes, or the full workspace. Absent until the owner chooses. */
  mode?: StudioMode}
export type StudioMode = 'simple' | 'studio';
export interface Library {version: 15; settings: Settings; themes: Theme[]}
export const streetForEvent = (type: VisualEventType): Street | undefined => ({HOLE_CARDS_APPEARED: 'deal', FLOP_REVEALED: 'flop', TURN_REVEALED: 'turn', RIVER_REVEALED: 'river'} as Partial<Record<VisualEventType, Street>>)[type];
export const eventForStreet: Record<Street, VisualEventType> = {deal: 'HOLE_CARDS_APPEARED', flop: 'FLOP_REVEALED', turn: 'TURN_REVEALED', river: 'RIVER_REVEALED'};
