import { CARD } from '../props/cards';
import { boardScale, boardSpot, LAYOUT } from './seating';
import { smooth } from './show';

/**
 * How things get across the cloth. Nothing on a table moves by itself: a hand pushes it, and
 * once the hand lets go the cloth stops it. Hands and the chips they move read their place
 * from the same functions here, so one can never leave without the other.
 */
export interface Point { x: number; z: number }

/** A line across the cloth, with its corners rounded off, measured in metres from its start. */
export class Track {
  private readonly points: Point[];
  private readonly far: number[] = [0];
  constructor(corners: readonly Point[], round = 3) {
    let points = [...corners];
    for (let pass = 0; pass < round && points.length > 2; pass++) points = points.flatMap((at, index) => { const next = points[index + 1]; if (!next) return [at]; const cut = (k: number): Point => ({ x: at.x + (next.x - at.x) * k, z: at.z + (next.z - at.z) * k }); return [...(index === 0 ? [at] : [cut(0.25)]), ...(index === points.length - 2 ? [] : [cut(0.75)])]; });
    this.points = points; for (let i = 1; i < points.length; i++) this.far.push(this.far[i - 1]! + Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.z - points[i - 1]!.z));
  }
  get length(): number { return this.far.at(-1)!; }
  at(metres: number): Point {
    const { points, far } = this; if (metres <= 0) return points[0]!; if (metres >= this.length) return points.at(-1)!;
    let i = 1; while (far[i]! < metres) i++; const k = (metres - far[i - 1]!) / Math.max(1e-9, far[i]! - far[i - 1]!), a = points[i - 1]!, b = points[i]!; return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k };
  }
  /** Which way it is going there, looked at over a few centimetres so that it turns smoothly. */
  heading(metres: number): Point { const a = this.at(metres - 0.03), b = this.at(metres + 0.03), long = Math.hypot(b.x - a.x, b.z - a.z) || 1; return { x: (b.x - a.x) / long, z: (b.z - a.z) / long }; }
  /** How far along it comes closest to a point. */
  nearest(to: Point): number { let best = 0, close = Infinity; for (let i = 0; i <= 160; i++) { const metres = (this.length * i) / 160, at = this.at(metres), away = Math.hypot(at.x - to.x, at.z - to.z); if (away < close) { close = away; best = metres; } } return best; }
}

/** A push over `stroke` metres and then a glide to a stop: `distance` metres in `seconds`, at one steady pull either way. */
export interface Shove { distance: number; stroke: number; push: number; glide: number }
export const shove = (distance: number, stroke: number, seconds: number): Shove => { const reach = Math.min(stroke, distance), push = (seconds * reach) / Math.max(1e-6, distance); return { distance, stroke: reach, push, glide: seconds - push }; };
/** Metres covered `t` seconds after the push began. */
export function shoved({ distance, stroke, push, glide }: Shove, t: number): number {
  if (t <= 0) return 0; if (t < push) return stroke * (t / push) ** 2; if (glide <= 0) return distance;
  return stroke + (distance - stroke) * (1 - (1 - Math.min(1, (t - push) / glide)) ** 2);
}
/** Where the hand that did it is by then: with it, and then coming to rest `follow` metres further on. */
export function pushed(slide: Shove, t: number, follow = 0.05): number {
  const { stroke, push } = slide; if (t < push) return shoved(slide, t); const speed = (2 * stroke) / Math.max(1e-6, push), stop = (2 * follow) / Math.max(1e-6, speed);
  return stroke + follow * (1 - (1 - Math.min(1, (t - push) / stop)) ** 2);
}

/** The ground the community cards take up, with a hand's breadth of nothing round them. */
export function boardGround(two: boolean, spare = 0.045): { left: number; right: number; top: number; foot: number } {
  const first = boardSpot(0, 0, two), last = boardSpot(4, two ? 1 : 0, two), w = (CARD.width * boardScale(two)) / 2 + spare, h = (CARD.height * boardScale(two)) / 2 + spare; return { left: first.x - w, right: last.x + w, top: first.z - h, foot: last.z + h };
}
/** From one place on the cloth to another without going over the community cards. */
export function route(from: Point, to: Point, board: 'none' | 'one' | 'two'): Point[] {
  if (board === 'none') return [from, to]; const { left, right, top, foot } = boardGround(board === 'two'), inside = (at: Point): boolean => at.x > left && at.x < right && at.z > top && at.z < foot;
  let crosses = false; for (let i = 1; i < 60 && !crosses; i++) crosses = inside({ x: from.x + ((to.x - from.x) * i) / 60, z: from.z + ((to.z - from.z) * i) / 60 }); if (!crosses) return [from, to];
  // Round whichever end is nearer, wide enough that rounding the corners off does not bring it back over them.
  const side = from.x + to.x > 0 ? right + 0.1 : left - 0.1, low = Math.min(from.z, to.z) < top ? top - 0.01 : undefined, high = Math.max(from.z, to.z) > foot ? foot + 0.01 : undefined, corners = [low, high].filter((z): z is number => z !== undefined).map((z) => ({ x: side, z }));
  return [from, ...(from.z < to.z ? corners : corners.reverse()), to];
}

/** Where the dealer can take a bet from: as it lies, or where its owner has to push it first. */
const TAKEN: Readonly<Record<number, Point>> = { 0: { x: -0.545, z: 0.03 }, 1: { x: -0.6, z: -0.03 }, 2: { x: -0.67, z: -0.05 }, 3: { x: -0.655, z: -0.12 }, 4: { x: -0.635, z: -0.19 }, 6: { x: 0.65, z: -0.235 }, 7: { x: 0.655, z: -0.17 }, 8: { x: 0.67, z: -0.08 }, 9: { x: 0.6, z: -0.03 } };
/** Which of the dealer's hands a chair's bet belongs to: they stand facing you, so their right is your left. */
export const handFor = (chair: number): 'left' | 'right' => (chair > 5 ? 'left' : 'right');

export interface Nudge { chair: number; track: Track; slide: Shove }
export interface Stroke { side: 'left' | 'right'; track: Track; /** Metres along it at which the hand meets each chair's chips. */ marks: Map<number, number> }
export interface Collection { nudges: Map<number, Nudge>; strokes: Stroke[]; /** Seconds after which the dealer's hands start back, and how long they take. */ begin: number; length: number }
/** Seconds a player takes to get a hand behind their bet. */
export const NUDGE = { reach: 0.28, stroke: 0.13, slide: 0.44 } as const;

/**
 * Bets are brought in the way it is done at a table too long for one pair of arms. Whoever is
 * out of the dealer's reach shoves theirs forward; then both hands go out to the farthest
 * chips on their side and come back to the pot, picking up everything on the way.
 */
export function collection(bets: readonly (Point & { chair: number })[], board: 'none' | 'one' | 'two'): Collection {
  const nudges = new Map<number, Nudge>(), strokes: Stroke[] = [];
  for (const { chair, x, z } of bets) {
    const to = TAKEN[chair]; if (!to || Math.hypot(to.x - x, to.z - z) < 0.07) continue;
    // Yours goes round the community cards under your hand the whole way; the others slide the last of it.
    const track = new Track(route({ x, z }, to, chair === 0 ? board : 'none')); nudges.set(chair, { chair, track, slide: shove(track.length, chair === 0 ? track.length : NUDGE.stroke, chair === 0 ? 0.52 : NUDGE.slide) });
  }
  for (const side of ['right', 'left'] as const) {
    const mine = bets.filter(({ chair }) => handFor(chair) === side).map((bet) => ({ chair: bet.chair, ...(nudges.has(bet.chair) ? nudges.get(bet.chair)!.track.at(9) : { x: bet.x, z: bet.z }) })).sort((a, b) => b.z - a.z); if (!mine.length) continue;
    const track = new Track([...mine, LAYOUT.pot], 2), marks = new Map(mine.map((bet, index) => [bet.chair, index === 0 ? 0 : track.nearest(bet)])); strokes.push({ side, track, marks });
  }
  const longest = Math.max(0.2, ...strokes.map(({ track }) => track.length)); return { nudges, strokes, begin: nudges.size ? 0.66 : 0.4, length: Math.min(0.86, 0.36 + 0.5 * longest) };
}
/** Metres a stroke has covered `t` seconds after the call for bets. Both hands arrive together. */
export const swept = ({ begin, length }: Collection, { track }: Stroke, t: number): number => track.length * smooth((t - begin) / length);

/** How far out over the cloth the dealer can push something. */
const inReach = ({ x, z }: Point): boolean => z < 0.02 && Math.abs(x) < 0.56 - z * 0.62;
/** A pot on its way to whoever won it: shoved out by the dealer, and drawn in by its owner from where it comes to rest. */
export interface Delivery { out: Track; slide: Shove; draw: Track; /** Seconds the owner takes over that. */ drawing: number }
export function delivery(chair: number, from: Point, meet: Point, stack: Point, board: 'none' | 'one' | 'two'): Delivery {
  const to = chair === 0 && board !== 'none' ? { x: -0.56, z: 0.05 } : meet, out = new Track(route(from, to, board)); let stroke = Math.min(0.14, out.length * 0.6); while (stroke < out.length - 0.05 && inReach(out.at(stroke + 0.02))) stroke += 0.02;
  return { out, slide: shove(out.length, Math.min(stroke, out.length * 0.86), 0.36 + 0.44 * out.length), draw: new Track(route(to, stack, board)), drawing: 0.52 };
}
/** Seconds from the dealer's shove until the chips lie where the owner can take them. */
export const arrives = ({ slide }: Delivery): number => slide.push + slide.glide;

/** The dealer clears the community cards with both hands, each pulling in its half of the row and back to the deck. */
export interface Clearing { strokes: { side: 'left' | 'right'; track: Track }[]; begin: number; length: number }
export function clearing(two: boolean): Clearing {
  const far = Math.abs(boardSpot(0, 0, two).x) + 0.03, z = two ? (LAYOUT.boards.z[0] + LAYOUT.boards.z[1]) / 2 : LAYOUT.board.z;
  return { strokes: ([['right', -1], ['left', 1]] as const).map(([side, out]) => ({ side, track: new Track([{ x: out * far, z }, { x: out * 0.1, z: z - 0.04 }, { x: out * 0.05 + 0.05, z: -0.43 }], 3) })), begin: 0.4, length: 0.78 };
}
