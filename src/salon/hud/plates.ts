import { CONTROLS_SELECTOR } from '../../adapter/pokernow/selectors';
import { Vector3, type PerspectiveCamera } from 'three';
import { positionOf } from '../game/seating';
import type { View } from '../game/view';
import { opening, settle, stack } from './settle';
import { part, type Box, type Tag } from './spread';
import { BADGE, hudCss, ROOT, SCENE_ATTRIBUTE } from './css';

/** A plate as it is on the page. */
interface Size { /** Half its width, and its height. */ half: number; h: number; /** With what PokerNow writes over it, which may be wider. */ over: number; up: number; /** How far what stands beside it reaches on the side towards the middle of the window, and the most it can during a hand; and the height of a line written over it. */ beside: number; most: number; line: number; bet: number; /** How far its badges hang below the plate itself: its foot is theirs. */ low: number }
const BLANK: Size = { half: 40, h: 40, over: 40, up: 40, beside: 0, most: 90, line: 16, bet: 44, low: 0 };
/** Milliseconds the page may be ahead of the room before it is taken at its word. */
const PATIENCE = 900;
/** Seconds a plate takes to go out, and to come back, when it changes to the side of the window. */
const GONE = 0.12;
/** Whether PokerNow's emoji holder has something to show: a picture, a character or your button to choose one. It is there, empty, for players without. */
const wearsEmoji = (player: HTMLElement): boolean => {
  const holder = player.querySelector<HTMLElement>('.emoji-container'); if (!holder?.offsetWidth) return false;
  const parts = [holder, ...holder.querySelectorAll<HTMLElement>('*')].filter((part) => !part.closest('.emoji-selector-cotainer'));
  return parts.some((part) => /^(img|svg|canvas|picture|button)$|-/i.test(part.localName) || [...part.childNodes].some((node) => node.nodeType === 3 && node.nodeValue!.trim()) || part.ownerDocument.defaultView!.getComputedStyle(part).backgroundImage !== 'none');
};
interface Pin { rule: CSSStyleRule; x: number; y: number; scale: number; hidden: boolean }
export interface Anchors {
  /** On the table's edge behind a player's chips, and from there (0) in over the cloth (1). */
  edge(chair: number, t: number): Vector3; bet(chair: number): Vector3; pot(): Vector3;
  /** The corners of the ground the community cards take up, whether they are out yet or not, and of the cards you hold. */
  board(): Vector3[]; hand(): Vector3[];
  /** The corners of the ground a player's cards cover once they lie open. */
  shown(chair: number, count: number): Vector3[];
  /** Whether everyone at the table has seen this player's cards by now, and whether the board is as far as the page says. */
  opened(chair: number): boolean; told(): boolean;
  /** Whether every hand has been turned over by now, yours too, and it can be said who won; and whether you have shown everyone a hand that has left the table. */
  revealed(): boolean; shared(): boolean;
  /** Whether a player's cards have left the table: folded, or given up on winning. What the page shows of them is their plate's to show. */
  left(chair: number): boolean;
}

/**
 * Keeps PokerNow's own labels on the things they describe. They are moved by rewriting the
 * transform of a rule in our own stylesheet: no element of the page is touched, and nothing
 * the page watches for changes.
 */
export class Plates {
  private readonly style: HTMLStyleElement;
  private readonly seats = new Map<number, Pin>();
  private readonly bets = new Map<number, Pin>();
  private pot: Pin;
  private origin = { x: 0, y: 0 };
  /** The part of the window PokerNow gives the table; something of its own may stand beside it. */
  private span = { left: 0, right: 0 };
  /** When the page was last measured; the first frame always does, before it places anything. */
  private measured = Number.NEGATIVE_INFINITY;
  private buttons = 0;
  private readonly sizes = new Map<number, Size>();
  /** Where each plate lies on the table, once it has been given a place; it moves only when there is a reason, and then slides. */
  private readonly homes = new Map<number, { at: Vector3; to: Vector3; seen: { x: number; y: number }; scale: number; /** The side its cards are shown on: 1 right, -1 left. */ inward: 1 | -1 }>();
  /** Cards in a hand at this table. */
  private dealt = 2;
  /**
   * Where each plate is drawn. It is held to the table, or, once you have turned away from its
   * place, waits at that `side` of the window. `x`, `y` is where that has it, `aside` how far it
   * makes room for others, `late` what is still to be made up of a change: a plate goes on from
   * where it was. To change sides it goes out (`seen` to 0) and comes back there: it never
   * passes through others on the way.
   */
  private readonly spots = new Map<number, { side: -1 | 0 | 1; x: number; y: number; aside: { x: number; y: number }; late: { x: number; y: number }; scale: number; seen: number }>();
  /** Those that are held to the table, and so make room for each other. */
  private among = '';
  /** The room each was given when the places were worked out. */
  private readonly given = new Map<number, { half: number; h: number }>();
  /** Everything the places were worked out from. */
  private plan = '';
  /** PokerNow's own controls around the table, which plates keep clear of, and those with the gaps between them. */
  private controls: Box[] = [];
  private walls: Tag[] = [];
  private before = 0;
  private readonly point = new Vector3();
  /** Ground nothing else is written on: the community cards, and where bets and the pot are counted. */
  private ground: Box[] = [];
  private lying: Box[] = [];
  /** Everything there is to keep clear of in the window: PokerNow's own controls, the plates, the cards in the middle and the bets. */
  get occupied(): readonly Box[] { return [...this.controls, ...this.lying, ...this.ground]; }
  /** Where these corners are in the window for somebody looking straight ahead. */
  outline(corners: Vector3[], rest: PerspectiveCamera, width: number, height: number): Box | undefined {
    const seen = corners.map((corner) => this.project(corner, rest, width, height)); if (!seen.length || seen.some((at) => at.behind)) return undefined; const xs = seen.map(({ x }) => x), ys = seen.map(({ y }) => y); return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
  }

  constructor(private readonly document: Document, private readonly anchors: Anchors) {
    this.style = document.createElement('style'); this.style.setAttribute('data-pnc-owned', 'salon'); this.style.textContent = hudCss();
    (document.head ?? document.documentElement).append(this.style);
    for (let position = 1; position <= 10; position++) {
      this.seats.set(position, this.pin(`${ROOT} .table .table-player.table-player-${position}`));
      this.bets.set(position, this.pin(`${ROOT} .table .table-player.table-player-${position} .table-player-bet-value`));
    }
    this.pot = this.pin(`${ROOT} .table .table-pot-size`);
  }
  private pin(selector: string): Pin {
    const sheet = this.style.sheet!, index = sheet.insertRule(`${selector}{transform:translate(-400px,-400px) !important}`, sheet.cssRules.length);
    return { rule: sheet.cssRules[index] as CSSStyleRule, x: Number.NaN, y: 0, scale: 1, hidden: false };
  }
  show(): void { this.document.documentElement.setAttribute(SCENE_ATTRIBUTE, 'salon'); this.measured = Number.NEGATIVE_INFINITY; }
  hide(): void { this.document.documentElement.removeAttribute(SCENE_ATTRIBUTE); }

  private move(pin: Pin, x: number, y: number, scale: number, centred: boolean, hidden: boolean, order = 0): void {
    if (hidden) { if (!pin.hidden) { pin.hidden = true; pin.x = Number.NaN; pin.rule.style.setProperty('transform', 'translate(-9999px,-9999px)', 'important'); } return; }
    // Sub-pixel changes are invisible and would make the page restyle for nothing.
    if (!pin.hidden && Math.abs(pin.x - x) < 0.35 && Math.abs(pin.y - y) < 0.35 && Math.abs(pin.scale - scale) < 0.004) return;
    pin.hidden = false; pin.x = x; pin.y = y; pin.scale = scale;
    pin.rule.style.setProperty('transform', `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)${centred ? ' translate(-50%,-50%)' : ''}${Math.abs(scale - 1) > 0.004 ? ` scale(${scale.toFixed(3)})` : ''}`, 'important');
    if (order) pin.rule.style.setProperty('z-index', String(order), 'important');
  }
  private project(world: Vector3, camera: PerspectiveCamera, width: number, height: number): { x: number; y: number; depth: number; behind: boolean } {
    const p = this.point.copy(world).applyMatrix4(camera.matrixWorldInverse), depth = -p.z; p.applyMatrix4(camera.projectionMatrix);
    return { x: (p.x * 0.5 + 0.5) * width, y: (0.5 - p.y * 0.5) * height, depth, behind: depth < 0.15 };
  }

  /** Whatever the page has standing round the table: menu, sound, log, chat, the buttons you play with. */
  private around(width: number, height: number): typeof this.controls {
    const found: typeof this.controls = [];
    for (const element of this.document.querySelectorAll<HTMLElement>('button,a,input,textarea,form,[role="button"],.blind-value-ctn,.replica-chrome>*')) {
      if (element.closest('.table,[data-pnc-overlay],.replica-toolbar')) continue; const { left, right, top, bottom } = element.getBoundingClientRect();
      if (right - left < 4 || bottom - top < 4 || right < 0 || bottom < 0 || left > width || top > height || (right - left) * (bottom - top) > width * height * 0.3) continue; found.push({ left, right, top, bottom });
    }
    return found;
  }
  private onControl({ x, y }: { x: number; y: number }): boolean { const { w, h } = this.own; return this.controls.some((box) => x + w / 2 > box.left && x - w / 2 < box.right && y > box.top && y - h < box.bottom); }
  /** Your own plate never moves with your head: it takes the first free place along the foot of the window, clear of your cards. */
  private mine(height: number): [number, number] {
    const size = this.own, { left, right } = this.span, places: [number, number][] = [[0.57, 10], [0.5, 10], [0.64, 10], [0.36, 10], [0.57, 118], [0.5, 170], [0.84, 130], [0.3, 150]].map(([x, up]) => [left + (right - left) * x!, height - up!]);
    return places.find(([x, y]) => ![...this.controls, ...this.palm].some((box) => x + size.w / 2 > box.left - 6 && x - size.w / 2 < box.right + 6 && y > box.top - 4 && y - size.h < box.bottom + 4)) ?? places[4]!;
  }
  /** Chairs whose chips are out of view, so their bet is written beside their plate instead. */
  private readonly unseen = new Set<number>();
  private chips(chair: number, camera: PerspectiveCamera, width: number, height: number): { x: number; y: number; seen: boolean } {
    const at = this.project(this.anchors.bet(chair), camera, width, height), edge = this.unseen.has(chair) ? 44 : 22, seen = !at.behind && at.x > edge && at.x < width - edge && at.y > 12 && at.y < height - 12;
    if (seen) this.unseen.delete(chair); else this.unseen.add(chair); return { x: at.x, y: at.y, seen };
  }
  private own = { w: 100, h: 48 };
  /** Where your own cards lie. */
  private palm: Box[] = [];
  private readonly said = new Map<string, string>();
  /** Set a value the stylesheet reads, only when it is a new one. */
  private tell(position: number, name: string, value: string): void { const key = `${position}${name}`; if (this.said.get(key) === value) return; this.said.set(key, value); this.seats.get(position)?.rule.style.setProperty(name, value); }

  /**
   * Work out where on the table each plate lies: from the resting view, whatever you happen
   * to be looking at, and again only when somebody comes or goes or the window changes.
   */
  private arrange(view: View, rest: PerspectiveCamera, width: number, height: number): void {
    const here = Array.from({ length: 10 }, (_, chair) => chair).filter((chair) => (view.sitters.has(chair) || view.open.includes(chair)) && !(chair === 0 && !view.spectator)), round = (value: number): number => Math.round(value / 6), size = (chair: number): Size => { const position = positionOf(chair, view.viewpoint), now = this.sizes.get(position) ?? BLANK; return { ...now, ...this.room(position, now) }; };
    const plan = JSON.stringify([width, height, this.dealt, view.viewpoint, view.spectator, view.second.size > 0, round(rest.position.y * 100), here.map((chair) => { const { half, h, most } = size(chair); return [chair, round(half), round(h), round(most)]; }), this.controls.map((box) => [box.left, box.top, box.right, box.bottom].map(round)), round(this.span.left), round(this.span.right)]); if (plan === this.plan) return; this.plan = plan;
    const look = (at: Vector3): { x: number; y: number; depth: number; behind: boolean } => this.project(at, rest, width, height), around = (corners: Vector3[], spare = 0): Box[] => { const box = this.outline(corners, rest, width, height); return box ? [{ left: box.left - spare, right: box.right + spare, top: box.top - spare, bottom: box.bottom + spare }] : []; };
    const light: Box[] = [], taken: Box[] = [...this.controls, ...around(this.anchors.board()), ...(this.palm = around(this.anchors.hand(), 4))]; if (!view.spectator) { const [x, y] = this.mine(height); taken.push({ left: x - this.own.w / 2, right: x + this.own.w / 2, top: y - this.own.h, bottom: y }); }
    // Room for a bet in front of everyone, whether there is one yet or not: a plate must not have to move for it.
    for (const chair of Array.from({ length: 10 }, (_, index) => index)) if (view.sitters.has(chair)) { const at = look(this.anchors.bet(chair)); if (!at.behind) light.push({ left: at.x - 26, right: at.x + 26, top: at.y - 14, bottom: at.y + 14 }); }
    const pot = look(this.anchors.pot()); if (!pot.behind) light.push({ left: pot.x - 42, right: pot.x + 42, top: pot.y - 16, bottom: pot.y + 46 });
    this.ground = [...around(this.anchors.board()), ...light];
    // Those you see best choose first: across the table, then round to your sides.
    const order = here.map((chair) => ({ chair, near: look(this.anchors.edge(chair, 0)) })).sort((a, b) => Number(a.near.behind) - Number(b.near.behind) || Math.abs(a.near.x - width / 2) - Math.abs(b.near.x - width / 2));
    const seekers = order.map(({ chair, near }) => { const { half, h, most, line } = size(chair), inward: 1 | -1 = (near.behind ? this.anchors.edge(chair, 0).x < 0 : near.x < width / 2) ? 1 : -1, depth = look(this.anchors.edge(chair, 0.5)).depth, scale = Math.min(1.12, Math.max(0.8, 2 / Math.max(0.6, depth))); return { scale, inward, left: half * scale, right: half * scale, up: h * scale, over: line * scale, spare: { left: inward < 0 ? most * scale : 0, right: inward > 0 ? most * scale : 0 }, seat: { side: inward > 0 ? -1 as const : 1 as const, round: chair === 0 ? 5 : inward > 0 ? 5 - chair : chair - 6 }, was: this.homes.get(chair)?.seen, at: (t: number) => { const at = look(this.anchors.edge(chair, t)); return at.behind ? undefined : { x: at.x, y: at.y }; } }; });
    const places = settle(seekers, taken, light, { left: this.span.left + 8, right: (this.span.right || width) - 8, top: 8, bottom: height - 8 }, 5, here.filter((chair) => view.sitters.has(chair)).flatMap((chair) => around(this.anchors.shown(chair, this.dealt)))), kept = new Set(here);
    order.forEach(({ chair }, index) => { const seen = places[index]!, { scale, inward } = seekers[index]!, to = this.onTable(seen, rest, width, height), before = this.homes.get(chair); this.homes.set(chair, { at: before?.at ?? to.clone(), to, seen, scale, inward }); this.tell(positionOf(chair, view.viewpoint), '--pnc-in', String(inward)); });
    for (const chair of this.homes.keys()) if (!kept.has(chair)) { this.homes.delete(chair); this.spots.delete(chair); }
  }
  /** A plate grows and shrinks a little with every figure in it. It has room for that, and is only given a new place when it has outgrown it. */
  private room(position: number, { half, over, h }: Size): { half: number; h: number } {
    const wide = Math.max(half, over), was = this.given.get(position); if (was && wide <= was.half && wide > was.half - 18 && h <= was.h + 0.5 && h > was.h - 14) return was;
    const now = { half: wide + 4, h: Math.max(h, was && h > was.h - 14 ? was.h : 0) }; this.given.set(position, now); return now;
  }
  /** The point of the table that is drawn at this place in the window. */
  private onTable(seen: { x: number; y: number }, rest: PerspectiveCamera, width: number, height: number): Vector3 {
    const ray = new Vector3((seen.x / width) * 2 - 1, 1 - (seen.y / height) * 2, 0.5).unproject(rest).sub(rest.position).normalize(), level = this.anchors.edge(0, 1).y, far = ray.y < -0.02 ? (level - rest.position.y) / ray.y : 2.6; return rest.position.clone().addScaledVector(ray, Math.min(3.2, far));
  }

  /** Seats whose cards are no longer on the table. */
  private readonly without = new Set<number>();
  /** What lies face up on the page and what is said about it, by seat, with the boards under 0. What somebody shows once their cards have left the table gives nothing away. */
  private showing(): Map<number, number> {
    const found = new Map<number, number>(); for (const item of this.document.querySelectorAll('.table .table-cards .card-container.flipped,.table .table-player:not(.you-player,.fold) :is(.table-player-cards:not(.hide-cards) .card-container.flipped,.player-hand-message-ctn,.win-odds-container)')) { const seat = this.seatOf(item); if (!this.without.has(seat)) found.set(seat, (found.get(seat) ?? 0) + 1); }
    return found;
  }
  /** Seats the page has a result for: it has named them the winner, or put a figure beside their stack. */
  private results(): Set<number> { return new Set([...this.document.querySelectorAll('.table .table-player.winner,.table .table-player-stack-prize')].map((item) => this.seatOf(item))); }
  private seatOf(item: Element): number { return Number(/table-player-(\d+)/.exec(item.closest('.table-player')?.className ?? '')?.[1] ?? 0); }
  private known = new Map<number, number>();
  private named = new Set<number>();
  private late: number | undefined;
  private overdue: number | undefined;
  /** The room has just read the page: whatever is on it now, the table is about to act out. */
  read(): void { this.known = this.showing(); this.named = this.results(); this.late = this.overdue = undefined; }
  /**
   * Seats where the page has turned something up that the room has not read yet. It reads a
   * moment later, and for that moment nothing may be given away. Should it never come to
   * that, what the page shows is shown.
   */
  private unread(now: number): Set<number> {
    const found = new Set<number>(); for (const [seat, count] of this.showing()) if (count > (this.known.get(seat) ?? 0)) found.add(seat);
    if (!found.size) { this.late = undefined; return found; } this.late ??= now; if (now - this.late > PATIENCE) found.clear(); return found;
  }
  /** Those whose result everybody at the table can see by now. Once it is out, it stays out. */
  private readonly out = new Set<number>();
  private settled(now: number, unread: boolean): Set<number> {
    const { out } = this, results = this.results(); for (const seat of out) if (!results.has(seat)) out.delete(seat); const fresh = [...results].filter((seat) => !out.has(seat)); if (!fresh.length) { this.overdue = undefined; return out; }
    const news = fresh.some((seat) => !this.named.has(seat)); if (news) this.overdue ??= now; if (news ? now - this.overdue! <= PATIENCE : unread || !this.anchors.revealed()) return out;
    for (const seat of fresh) out.add(seat); return out;
  }

  /** `turned`: which way you have turned your head from the table, 1 right and -1 left, if further than eyes wander. */
  update(view: View | undefined, camera: PerspectiveCamera, rest: PerspectiveCamera, width: number, height: number, now: number, turned: -1 | 0 | 1 = 0): void {
    // Your turn: the buttons are measured in the frame they appear in, so that no plate lies on one while you go for it.
    const buttons = this.document.querySelectorAll(`${CONTROLS_SELECTOR} button`).length; if (buttons !== this.buttons) { this.buttons = buttons; this.measured = Number.NEGATIVE_INFINITY; }
    if (now - this.measured > 0.4) {
      this.measured = now;
      const seats = this.document.querySelector('.table .seats') ?? this.document.querySelector('.table'), rect = seats?.getBoundingClientRect(); if (rect) this.origin = { x: rect.left, y: rect.top };
      const ground = this.document.querySelector('#main-container')?.getBoundingClientRect(), left = Math.max(0, ground?.left ?? 0), right = Math.min(width, ground?.right ?? width); this.span = right - left > width * 0.4 ? { left, right } : { left: 0, right: width };
      for (const player of this.document.querySelectorAll<HTMLElement>('.table .table-player')) {
        const position = Number(/table-player-(\d+)/.exec(player.className)?.[1]), plate = player.querySelector<HTMLElement>('.table-player-infos-ctn, .table-player-seat-button'); if (!position || !plate) continue;
        this.tell(position, '--pnc-emoji', wearsEmoji(player) ? '1' : '0');
        const you = player.classList.contains('you-player'), base = plate.offsetHeight, half = plate.offsetWidth / 2, rem = parseFloat(this.document.defaultView!.getComputedStyle(this.document.documentElement).fontSize) || 16, of = (selector: string): HTMLElement[] => [...player.querySelectorAll<HTMLElement>(selector)];
        // Shown cards stand beside the name, on the side of the table's middle, then the chances; what PokerNow says about them is over it, and their badges hang under it.
        const shown = !you && player.querySelector('.table-player-cards:not(.hide-cards) .card-container.flipped') ? player.querySelector<HTMLElement>('.table-player-cards') : null, side = Math.max(...of('.win-odds-container').map((item) => item.offsetWidth), 0), badges = of('.player-table-signals-container').find((item) => item.offsetWidth), low = badges ? Math.max(0, badges.offsetHeight * BADGE.scale - rem * BADGE.lap) : 0, said = of('.table-player-status-icon,.player-hand-message-ctn').filter((item) => item.offsetWidth), over = Math.max(...said.map((item) => item.offsetWidth), (badges?.offsetWidth ?? 0) * BADGE.scale, 0) / 2, cards = shown ? shown.offsetWidth + rem * 0.1 : 0;
        const held = player.querySelectorAll('.table-player-cards .card-container').length; if (held) this.dealt = held; const { dealt } = this, high = base + Math.max(0, ...said.map((item) => item.offsetHeight + 2)); if (you) this.own = { w: Math.max(half, over) * 2, h: base + low };
        this.sizes.set(position, { half, over: Math.max(half, over), up: Math.max(high, shown?.offsetHeight ?? 0) + low, beside: cards + (side ? rem * 0.3 + side : 0), most: rem * (dealt * (dealt > 3 ? 1.04 : 1.28) + 1.9), line: rem * 0.72, h: base + low, low, bet: player.querySelector<HTMLElement>('.table-player-bet-value')?.offsetWidth ?? 44 });
        this.tell(position, '--pnc-shown', `${cards}px`);
        this.tell(position, '--pnc-half', `${half}px`);
      }
      this.controls = this.around(width, height); this.walls = this.controls.map((home) => ({ x: (home.left + home.right) / 2, y: home.bottom, w: home.right - home.left, h: home.bottom - home.top, fixed: true, home }));
    }
    if (!view) return; this.arrange(view, rest, width, height);
    const { x: ox, y: oy } = this.origin, dt = Math.min(0.1, Math.max(0, now - this.before)), ease = 1 - Math.exp(-9 * dt); this.before = now;
    const start = this.span.left, end = this.span.right || width, box = (chair: number): { left: number; right: number; up: number } => { const { half, over, beside, up } = this.sizes.get(positionOf(chair, view.viewpoint)) ?? BLANK, inward = this.homes.get(chair)?.inward ?? 1; return { left: Math.max(over, half + (inward < 0 ? beside : 0)), right: Math.max(over, half + (inward > 0 ? beside : 0)), up }; };
    let went = 0; const wanted: { chair: number; x: number; y: number; scale: number; order: number; side: -1 | 0 | 1; yours: boolean }[] = [];
    // Turned away from, plates wait in a column at the edge you would turn back to. No other plate comes there.
    const wide = Math.max(0, ...[...this.homes].map(([chair, { scale }]) => { const { left, right } = box(chair); return (left + right) * scale; })) + 14, edge = turned > 0 ? start + wide : end - wide;
    for (let chair = 0; chair < 10; chair++) {
      if (chair === 0 && !view.spectator) { const [x, y] = this.mine(height); wanted.push({ chair, x, y, scale: 1, order: 40, side: 0, yours: true }); continue; }
      const home = this.homes.get(chair); if (!home) { this.move(this.seats.get(positionOf(chair, view.viewpoint))!, 0, 0, 1, false, true); continue; }
      home.at.lerp(home.to, ease); const { scale } = home, at = this.project(home.at, camera, width, height), { left, right, up } = box(chair), spot = this.spots.get(chair), give = spot?.side ? 12 : 0;
      const side = turned && (at.behind || (turned > 0 ? at.x - left * scale < edge + give : at.x + right * scale > edge - give)) ? (turned > 0 ? -1 : 1) : 0;
      // One on its way out stops short of the column rather than slide in among those that wait there.
      let near = start + left * scale + 6, far = end - right * scale - 6; if (turned && spot && !spot.side) { if (turned > 0) { const short = edge + left * scale; if (spot.x >= short - 1) near = short; } else { const short = edge - right * scale; if (spot.x <= short + 1) far = short; } }
      wanted.push({ chair, x: at.behind ? spot?.x ?? 0 : Math.min(far, Math.max(near, at.x)), y: at.behind ? spot?.y ?? 0 : Math.min(height - 8, Math.max(up * scale + 6, at.y)), scale, order: 30 - Math.round(Math.min(9, at.depth) * 3), side, yours: false });
    }
    // Each at the height it lies at when you look straight ahead, or as near to that as the others allow. One that leaves keeps its place until it is gone.
    const foot = ({ chair }: { chair: number }): number => this.homes.get(chair)!.seen.y, waits = turned > 0 ? -1 : 1, column = wanted.filter(({ chair, side }) => side || (turned && this.spots.get(chair)?.side === waits)).sort((a, b) => foot(a) - foot(b) || a.chair - b.chair), slots = new Map<number, { x: number; y: number; scale: number }>();
    if (column.length) {
      const from = turned > 0 ? start : edge, room = opening(this.controls.filter((wall) => wall.right > from && wall.left < from + wide), 6, height - 6), { ys, scale } = stack(column.map((plate) => ({ y: foot(plate), h: box(plate.chair).up * plate.scale })), room.top + 5, room.bottom - 5, 7);
      column.forEach((plate, index) => { const { left, right } = box(plate.chair), size = plate.scale * scale; slots.set(plate.chair, { x: turned > 0 ? start + left * size + 6 : end - right * size - 6, y: ys[index]!, scale: size }); });
    }
    for (const plate of wanted) {
      const spot = this.spots.get(plate.chair) ?? { side: plate.side, x: plate.x, y: plate.y, aside: { x: 0, y: 0 }, late: { x: 0, y: 0 }, scale: plate.scale, seen: 1 }, slot = slots.get(plate.chair); this.spots.set(plate.chair, spot);
      if (spot.side !== plate.side) { spot.seen = Math.max(0, spot.seen - dt / GONE); if (!spot.seen) { spot.side = plate.side; spot.aside = { x: 0, y: 0 }; spot.late = { x: 0, y: 0 }; if (slot) Object.assign(spot, slot); } }
      if (spot.side) { if (slot) { spot.x += (slot.x - spot.x) * ease; spot.y += (slot.y - spot.y) * ease; spot.scale += (slot.scale - spot.scale) * ease; } }
      else if (plate.yours) { const at = this.onControl(spot) ? 1 : ease; spot.x += (plate.x - spot.x) * at; spot.y += (plate.y - spot.y) * at; }
      else { went = Math.max(went, Math.hypot(plate.x - spot.x, plate.y - spot.y)); spot.x = plate.x; spot.y = plate.y; spot.scale = spot.seen ? spot.scale + (plate.scale - spot.scale) * ease : plate.scale; }
    }
    // Where two would touch, or one would lie on a control of the page, they make a little room, and stay in the order they have when you look straight ahead.
    const free = wanted.filter(({ chair }) => !this.spots.get(chair)!.side), tags: Tag[] = free.map(({ chair, yours }) => { const { left, right, up } = box(chair), { x, y, scale } = this.spots.get(chair)!, seen = yours ? { x, y } : this.homes.get(chair)!.seen, { half, h } = this.given.get(positionOf(chair, view.viewpoint)) ?? BLANK; return { x: x + ((right - left) / 2) * scale, y, w: (left + right) * scale, h: up * scale, fixed: yours, home: { left: seen.x - half * scale, right: seen.x + half * scale, top: seen.y - h * scale, bottom: seen.y } }; }), room = part([...tags, ...this.walls], { left: turned > 0 ? edge : start + 4, right: turned < 0 ? edge : end - 4, top: 4, bottom: height - 4 });
    const among = free.map(({ chair }) => chair).join(), changed = among !== this.among; this.among = among;
    free.forEach(({ chair }, index) => {
      const { aside, late } = this.spots.get(chair)!, { x, y } = room[index]!, dx = x - aside.x, dy = y - aside.y;
      // Somebody came or went, or this is more than anything has moved: what had to be made room for has changed. That is made up in a moment, not at once.
      if (changed || Math.hypot(dx, dy) > went * 2 + 1.5) { late.x -= dx; late.y -= dy; } aside.x = x; aside.y = y; late.x -= late.x * ease; late.y -= late.y * ease;
    });
    // One that is out comes back as soon as nobody is where it goes, and those it goes between are to either side of it.
    const places = column.map(({ chair }) => chair);
    const drawn = (chair: number): Box => { const { left, right, up } = box(chair), { x, y, aside, late, scale } = this.spots.get(chair)!, cx = x + aside.x + late.x, cy = y + aside.y + late.y; return { left: cx - left * scale, right: cx + right * scale, top: cy - up * scale, bottom: cy }; };
    for (const { chair, side } of wanted) {
      const spot = this.spots.get(chair)!; if (spot.side !== side || spot.seen >= 1) continue; const own = drawn(chair), busy = !spot.seen && wanted.some(({ chair: other }) => { if (other === chair || !this.spots.get(other)!.seen) return false; const its = drawn(other); if (spot.side && this.spots.get(other)!.side === spot.side && places.indexOf(other) < places.indexOf(chair) !== its.bottom <= own.top) return true; return own.left < its.right && own.right > its.left && own.top < its.bottom && own.bottom > its.top; });
      if (!busy) spot.seen = Math.min(1, spot.seen + dt / GONE);
    }
    for (const plate of wanted) { const { x, y, aside, late, scale, seen } = this.spots.get(plate.chair)!; plate.x = x + aside.x + late.x; plate.y = y + aside.y + late.y; plate.scale = scale; this.tell(positionOf(plate.chair, view.viewpoint), '--pnc-seen', seen.toFixed(2)); }
    this.lying = wanted.map(({ chair }) => drawn(chair)); this.without.clear(); for (const { chair } of wanted) if (this.anchors.left(chair)) this.without.add(positionOf(chair, view.viewpoint));
    const clock = this.document.defaultView!.performance.now(), unread = this.unread(clock), told = !unread.size && this.anchors.told(), settled = this.settled(clock, unread.size > 0), flag = (on: boolean): string => (on ? '1' : '0');
    for (const { chair, yours } of wanted) { const position = positionOf(chair, view.viewpoint); this.tell(position, '--pnc-open', flag(!unread.has(position) && this.anchors.opened(chair))); this.tell(position, '--pnc-told', flag(told)); this.tell(position, '--pnc-won', flag(settled.has(position))); this.tell(position, '--pnc-gone', flag(this.without.has(position))); if (yours) this.tell(position, '--pnc-shared', flag(this.anchors.shared())); }
    for (const { chair, x: sx, y: foot, scale, order } of wanted) {
      const position = positionOf(chair, view.viewpoint), seat = this.seats.get(position)!, bet = this.bets.get(position)!, { low } = this.sizes.get(position) ?? BLANK, sy = foot - low * scale; this.move(seat, sx - ox - 4, sy - oy - 8, scale, false, false, order);
      const chips = this.chips(chair, camera, width, height);
      if (chips.seen) this.move(bet, (chips.x - sx) / scale + 4, (chips.y - sy) / scale + 8, 1 / scale, true, false);
      else { const size = this.sizes.get(position) ?? BLANK, inward = this.homes.get(chair)?.inward ?? 1; this.move(bet, inward * (size.half + size.beside + size.bet / 2 / scale + 5) + 4, 8 - (size.h - low) * 0.76, 1 / scale, true, false); }
    }
    const pot = this.project(this.anchors.pot(), camera, width, height); this.move(this.pot, pot.x - ox, pot.y - oy, 1, true, pot.behind || view.pot <= 0, 20);
  }
  dispose(): void { this.hide(); this.style.remove(); }
}
