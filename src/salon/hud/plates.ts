import { Vector3, type PerspectiveCamera } from 'three';
import { positionOf } from '../game/seating';
import type { View } from '../game/view';
import { opening, settle, stack } from './settle';
import { dodge, spread, type Box, type Tag } from './spread';
import { hudCss, ROOT, SCENE_ATTRIBUTE } from './css';

/** A plate as it is on the page. */
interface Size { /** Half its width, and its height. */ half: number; h: number; /** With what PokerNow writes over it, which may be wider. */ over: number; up: number; /** How far what stands beside it reaches on the side towards the middle of the window, and the most it can during a hand; and the height of a line written over it. */ beside: number; most: number; line: number; bet: number }
const BLANK: Size = { half: 40, h: 40, over: 40, up: 40, beside: 0, most: 90, line: 16, bet: 44 };
/** Milliseconds the page may be ahead of the room before it is taken at its word. */
const PATIENCE = 900;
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
  private readonly sizes = new Map<number, Size>();
  /** Where each plate lies on the table, once it has been given a place; it moves only when there is a reason, and then slides. */
  private readonly homes = new Map<number, { at: Vector3; to: Vector3; seen: { x: number; y: number }; scale: number; /** The side its cards are shown on: 1 right, -1 left. */ inward: 1 | -1 }>();
  /** Cards in a hand at this table. */
  private dealt = 2;
  /** Plates whose place you have turned away from wait at that side of the window: how far each has gone there, where in the column, how much smaller. */
  private readonly docks = new Map<number, { side: -1 | 0 | 1; k: number; y: number; scale: number }>();
  /** How far each has made room for another. */
  private readonly nudges = new Map<number, number>();
  /** Everything the places were worked out from. */
  private plan = '';
  /** PokerNow's own controls around the table; plates keep clear of them. */
  private controls: Box[] = [];
  private readonly shifts = new Map<number, { x: number; y: number }>();
  private before = 0;
  private readonly point = new Vector3();
  private readonly ahead = new Vector3();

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
  /** Your own plate never moves with your head: it takes the first free place along the foot of the window. */
  private mine(height: number): [number, number] {
    const size = this.own, { left, right } = this.span, places: [number, number][] = [[0.57, 10], [0.5, 10], [0.64, 10], [0.36, 10], [0.57, 118], [0.5, 170]].map(([x, up]) => [left + (right - left) * x!, height - up!]);
    return places.find(([x, y]) => !this.controls.some((box) => x + size.w / 2 > box.left - 6 && x - size.w / 2 < box.right + 6 && y > box.top - 4 && y - size.h < box.bottom + 4)) ?? places[4]!;
  }
  /** Chairs whose chips are out of view, so their bet is written beside their plate instead. */
  private readonly unseen = new Set<number>();
  private chips(chair: number, camera: PerspectiveCamera, width: number, height: number): { x: number; y: number; seen: boolean } {
    const at = this.project(this.anchors.bet(chair), camera, width, height), edge = this.unseen.has(chair) ? 44 : 22, seen = !at.behind && at.x > edge && at.x < width - edge && at.y > 12 && at.y < height - 12;
    if (seen) this.unseen.delete(chair); else this.unseen.add(chair); return { x: at.x, y: at.y, seen };
  }
  private own = { w: 100, h: 48 };
  private readonly said = new Map<string, string>();
  /** Set a value the stylesheet reads, only when it is a new one. */
  private tell(position: number, name: string, value: string): void { const key = `${position}${name}`; if (this.said.get(key) === value) return; this.said.set(key, value); this.seats.get(position)?.rule.style.setProperty(name, value); }
  private clear(x: number, y: number, w: number, h: number, width: number, height: number, also: readonly Box[]): { x: number; y: number } { return dodge({ x, y, w, h }, [...this.controls, ...also], this.span.right || width, height, 7, this.span.left); }

  /**
   * Work out where on the table each plate lies: from the resting view, whatever you happen
   * to be looking at, and again only when somebody comes or goes or the window changes.
   */
  private arrange(view: View, rest: PerspectiveCamera, width: number, height: number): void {
    const here = Array.from({ length: 10 }, (_, chair) => chair).filter((chair) => (view.sitters.has(chair) || view.open.includes(chair)) && !(chair === 0 && !view.spectator)), round = (value: number): number => Math.round(value / 6), size = (chair: number): Size => this.sizes.get(positionOf(chair, view.viewpoint)) ?? BLANK;
    const plan = JSON.stringify([width, height, this.dealt, view.viewpoint, view.spectator, view.second.size > 0, round(rest.position.y * 100), here.map((chair) => { const { half, h, most } = size(chair); return [chair, round(half), round(h), round(most)]; }), this.controls.map((box) => [box.left, box.top, box.right, box.bottom].map(round)), round(this.span.left), round(this.span.right)]); if (plan === this.plan) return; this.plan = plan;
    const look = (at: Vector3): { x: number; y: number; depth: number; behind: boolean } => this.project(at, rest, width, height), around = (corners: Vector3[], spare = 0): Box[] => { const seen = corners.map(look); if (!seen.length || seen.some((at) => at.behind)) return []; const xs = seen.map(({ x }) => x), ys = seen.map(({ y }) => y); return [{ left: Math.min(...xs) - spare, right: Math.max(...xs) + spare, top: Math.min(...ys) - spare, bottom: Math.max(...ys) + spare }]; };
    const light: Box[] = [], taken: Box[] = [...this.controls, ...around(this.anchors.board()), ...around(this.anchors.hand(), 4)]; if (!view.spectator) { const [x, y] = this.mine(height); taken.push({ left: x - this.own.w / 2, right: x + this.own.w / 2, top: y - this.own.h, bottom: y }); }
    // Room for a bet in front of everyone, whether there is one yet or not: a plate must not have to move for it.
    for (const chair of Array.from({ length: 10 }, (_, index) => index)) if (view.sitters.has(chair)) { const at = look(this.anchors.bet(chair)); if (!at.behind) light.push({ left: at.x - 26, right: at.x + 26, top: at.y - 14, bottom: at.y + 14 }); }
    const pot = look(this.anchors.pot()); if (!pot.behind) light.push({ left: pot.x - 42, right: pot.x + 42, top: pot.y - 16, bottom: pot.y + 46 });
    // Those you see best choose first: across the table, then round to your sides.
    const order = here.map((chair) => ({ chair, near: look(this.anchors.edge(chair, 0)) })).sort((a, b) => Number(a.near.behind) - Number(b.near.behind) || Math.abs(a.near.x - width / 2) - Math.abs(b.near.x - width / 2));
    const seekers = order.map(({ chair, near }) => { const { half, h, most, line } = size(chair), inward: 1 | -1 = (near.behind ? this.anchors.edge(chair, 0).x < 0 : near.x < width / 2) ? 1 : -1, depth = look(this.anchors.edge(chair, 0.5)).depth, scale = Math.min(1.12, Math.max(0.8, 2 / Math.max(0.6, depth))); return { scale, inward, left: half * scale, right: half * scale, up: h * scale, over: line * scale, spare: { left: inward < 0 ? most * scale : 0, right: inward > 0 ? most * scale : 0 }, seat: { side: inward > 0 ? -1 as const : 1 as const, round: chair === 0 ? 5 : inward > 0 ? 5 - chair : chair - 6 }, was: this.homes.get(chair)?.seen, at: (t: number) => { const at = look(this.anchors.edge(chair, t)); return at.behind ? undefined : { x: at.x, y: at.y }; } }; });
    const places = settle(seekers, taken, light, { left: this.span.left + 8, right: (this.span.right || width) - 8, top: 8, bottom: height - 8 }, 5, here.filter((chair) => view.sitters.has(chair)).flatMap((chair) => around(this.anchors.shown(chair, this.dealt)))), kept = new Set(here);
    order.forEach(({ chair }, index) => { const seen = places[index]!, { scale, inward } = seekers[index]!, to = this.onTable(seen, rest, width, height), before = this.homes.get(chair); this.homes.set(chair, { at: before?.at ?? to.clone(), to, seen, scale, inward }); this.tell(positionOf(chair, view.viewpoint), '--pnc-in', String(inward)); });
    for (const chair of this.homes.keys()) if (!kept.has(chair)) { this.homes.delete(chair); this.docks.delete(chair); this.nudges.delete(chair); this.shifts.delete(chair); }
  }
  /** The point of the table that is drawn at this place in the window. */
  private onTable(seen: { x: number; y: number }, rest: PerspectiveCamera, width: number, height: number): Vector3 {
    const ray = new Vector3((seen.x / width) * 2 - 1, 1 - (seen.y / height) * 2, 0.5).unproject(rest).sub(rest.position).normalize(), level = this.anchors.edge(0, 1).y, far = ray.y < -0.02 ? (level - rest.position.y) / ray.y : 2.6; return rest.position.clone().addScaledVector(ray, Math.min(3.2, far));
  }

  /** What lies face up on the page and what is said about it, by seat, with the boards under 0. */
  private showing(): Map<number, number> {
    const found = new Map<number, number>(); for (const item of this.document.querySelectorAll('.table .table-cards .card-container.flipped,.table .table-player:not(.you-player) :is(.table-player-cards:not(.hide-cards) .card-container.flipped,.player-hand-message-ctn,.win-odds-container)')) { const seat = Number(/table-player-(\d+)/.exec(item.closest('.table-player')?.className ?? '')?.[1] ?? 0); found.set(seat, (found.get(seat) ?? 0) + 1); }
    return found;
  }
  private known = new Map<number, number>();
  private late: number | undefined;
  /** The room has just read the page: whatever is on it now, the table is about to act out. */
  read(): void { this.known = this.showing(); this.late = undefined; }
  /**
   * Seats where the page has turned something up that the room has not read yet. It reads a
   * moment later, and for that moment nothing may be given away. Should it never come to
   * that, what the page shows is shown.
   */
  private unread(): Set<number> {
    const found = new Set<number>(); for (const [seat, count] of this.showing()) if (count > (this.known.get(seat) ?? 0)) found.add(seat);
    if (!found.size) { this.late = undefined; return found; } const now = this.document.defaultView!.performance.now(); this.late ??= now; if (now - this.late > PATIENCE) found.clear(); return found;
  }

  update(view: View | undefined, camera: PerspectiveCamera, rest: PerspectiveCamera, width: number, height: number, now: number): void {
    if (now - this.measured > 0.4) {
      this.measured = now;
      const seats = this.document.querySelector('.table .seats') ?? this.document.querySelector('.table'), rect = seats?.getBoundingClientRect(); if (rect) this.origin = { x: rect.left, y: rect.top };
      const ground = this.document.querySelector('#main-container')?.getBoundingClientRect(), left = Math.max(0, ground?.left ?? 0), right = Math.min(width, ground?.right ?? width); this.span = right - left > width * 0.4 ? { left, right } : { left: 0, right: width };
      for (const player of this.document.querySelectorAll<HTMLElement>('.table .table-player')) {
        const position = Number(/table-player-(\d+)/.exec(player.className)?.[1]), plate = player.querySelector<HTMLElement>('.table-player-infos-ctn, .table-player-seat-button'); if (!position || !plate) continue;
        this.tell(position, '--pnc-emoji', wearsEmoji(player) ? '1' : '0');
        const you = player.classList.contains('you-player'), base = plate.offsetHeight, half = plate.offsetWidth / 2, rem = parseFloat(this.document.defaultView!.getComputedStyle(this.document.documentElement).fontSize) || 16, of = (selector: string): HTMLElement[] => [...player.querySelectorAll<HTMLElement>(selector)];
        // Shown cards stand beside the name, on the side of the table's middle, then badges and chances; what PokerNow says about them is over it.
        const shown = !you && player.querySelector('.table-player-cards:not(.hide-cards) .card-container.flipped') ? player.querySelector<HTMLElement>('.table-player-cards') : null, side = Math.max(...of('.player-table-signals-container,.win-odds-container').map((item) => item.offsetWidth), 0), said = of('.table-player-status-icon,.player-hand-message-ctn').filter((item) => item.offsetWidth), over = Math.max(...said.map((item) => item.offsetWidth), 0) / 2, cards = shown ? shown.offsetWidth + rem * 0.1 : 0;
        const held = player.querySelectorAll('.table-player-cards .card-container').length; if (held) this.dealt = held; const { dealt } = this, high = base + Math.max(0, ...said.map((item) => item.offsetHeight + 2)); if (you) this.own = { w: plate.offsetWidth, h: base };
        this.sizes.set(position, { half, over: Math.max(half, over), up: Math.max(high, shown?.offsetHeight ?? 0), beside: cards + (side ? rem * 0.3 + side : 0), most: rem * (dealt * (dealt > 3 ? 1.04 : 1.28) + 1.9), line: rem * 0.72, h: base, bet: player.querySelector<HTMLElement>('.table-player-bet-value')?.offsetWidth ?? 44 });
        this.tell(position, '--pnc-shown', `${cards}px`);
        this.tell(position, '--pnc-half', `${half}px`);
      }
      this.controls = this.around(width, height);
    }
    if (!view) return; this.arrange(view, rest, width, height);
    const { x: ox, y: oy } = this.origin, ease = 1 - Math.exp(-9 * Math.min(0.1, Math.max(0, now - this.before))), wanted: { chair: number; sx: number; sy: number; scale: number; order: number }[] = []; this.before = now;
    const box = (chair: number): { left: number; right: number; up: number } => { const { half, over, beside, up } = this.sizes.get(positionOf(chair, view.viewpoint)) ?? BLANK, inward = this.homes.get(chair)?.inward ?? 1; return { left: Math.max(over, half + (inward < 0 ? beside : 0)), right: Math.max(over, half + (inward > 0 ? beside : 0)), up }; };
    for (let chair = 0; chair < 10; chair++) {
      const yours = chair === 0 && !view.spectator;
      let sx: number, sy: number, scale: number, order = 40;
      if (yours) { [sx, sy] = this.mine(height); scale = 1; }
      else {
        const home = this.homes.get(chair); if (!home) { this.move(this.seats.get(positionOf(chair, view.viewpoint))!, 0, 0, 1, false, true); continue; } home.at.lerp(home.to, ease); const world = home.at, at = this.project(world, camera, width, height); scale = home.scale;
        const { left, right, up } = box(chair), near = this.span.left + left * scale + 6, far = (this.span.right || width) - right * scale - 6, dock = this.docks.get(chair) ?? { side: 0 as const, k: 0, y: Number.NaN, scale: 1 }, give = dock.side ? 12 : -2;
        camera.getWorldDirection(this.ahead); const dx = world.x - camera.position.x, dz = world.z - camera.position.z, side = this.ahead.x * dz - this.ahead.z * dx > 0 ? 1 : -1;
        this.docks.set(chair, dock); dock.side = at.behind || (side > 0 ? at.x > far - give : at.x < near + give) ? side : 0;
        sx = at.behind ? (side > 0 ? far : near) : Math.min(far, Math.max(near, at.x)); sy = at.behind ? height : Math.min(height - 8, Math.max(up * scale + 6, at.y)); order = 30 - Math.round(Math.min(9, at.depth) * 3);
      }
      wanted.push({ chair, sx, sy, scale, order });
    }
    const waiting: Box[] = [];
    // Turned away from, plates wait at the edge you would turn back to, in the order they sit: lower, the further round.
    for (const side of [-1, 1] as const) {
      const round = ({ chair }: { chair: number }): number => (side > 0 ? (chair + 5) % 10 : (16 - chair) % 10), column = wanted.filter(({ chair }) => this.docks.get(chair)?.side === side).sort((a, b) => round(a) - round(b)); if (!column.length) continue;
      const wide = Math.max(...column.map(({ chair, scale }) => { const { left, right } = box(chair); return (left + right) * scale; })) + 12, from = side > 0 ? (this.span.right || width) - wide : this.span.left, room = opening(this.controls.filter((wall) => wall.right > from && wall.left < from + wide), 6, height - 6);
      const { ys, scale } = stack(column.map(({ chair, sy, scale }) => ({ y: sy, h: box(chair).up * scale })), room.top + 5, room.bottom - 5);
      column.forEach(({ chair, sy, scale: own }, index) => { const dock = this.docks.get(chair)!, y = ys[index]!, { left, right, up } = box(chair), size = own * scale, reach = (left + right) * size + 6; waiting.push({ left: side > 0 ? (this.span.right || width) - reach : this.span.left, right: side > 0 ? this.span.right || width : this.span.left + reach, top: y - up * size, bottom: y }); if (dock.k < 0.02 || Number.isNaN(dock.y)) dock.y = sy; dock.y += (y - dock.y) * ease; dock.scale += (scale - dock.scale) * ease; });
    }
    // While you look about, the page's own controls stay where they are: a plate passing one goes round it, and round those that wait.
    for (const plate of wanted) {
      const dock = this.docks.get(plate.chair); if (!dock || (plate.chair === 0 && !view.spectator)) continue; const { left, right, up } = box(plate.chair), middle = ((right - left) / 2) * plate.scale, aside = dock.side ? { x: 0, y: 0 } : this.clear(plate.sx + middle, plate.sy, (left + right) * plate.scale, up * plate.scale, width, height, waiting), now = this.shifts.get(plate.chair) ?? aside, next = { x: now.x + (aside.x - now.x) * ease, y: now.y + (aside.y - now.y) * ease }; this.shifts.set(plate.chair, next); plate.sx += next.x; plate.sy += next.y;
      dock.k += ((dock.side ? 1 : 0) - dock.k) * ease; if (!dock.side) dock.scale += (1 - dock.scale) * ease; if (dock.k > 0.004) { const size = plate.scale * (1 + (dock.scale - 1) * dock.k), edge = plate.sx < (this.span.left + (this.span.right || width)) / 2 ? this.span.left + left * size + 6 : (this.span.right || width) - right * size - 6; plate.scale = size; plate.sx += (edge - plate.sx) * dock.k * (dock.side ? 1 : 0); plate.sy += (dock.y - plate.sy) * dock.k; }
    }
    // Where two would meet, seen from where you look now, one makes room; looking straight ahead none do.
    const walls: Tag[] = this.controls.map(({ left, right, top, bottom }) => ({ x: (left + right) / 2, y: bottom, w: right - left, h: bottom - top, fixed: true })), tags: Tag[] = wanted.map(({ chair, sx, sy, scale }) => { const { left, right, up } = box(chair); return { x: sx + ((right - left) / 2) * scale, y: sy, w: (left + right) * scale, h: up * scale, now: this.docks.get(chair)?.side ? sy : sy + (this.nudges.get(chair) ?? 0), fixed: (chair === 0 && !view.spectator) || Boolean(this.docks.get(chair)?.side) }; }), places = spread([...tags, ...walls], height);
    for (const [index, plate] of wanted.entries()) { const goal = places[index]! - plate.sy, now = this.nudges.get(plate.chair) ?? goal, next = now + (goal - now) * ease; this.nudges.set(plate.chair, next); plate.sy += next; }
    const unread = this.unread(), told = !unread.size && this.anchors.told(); for (const { chair } of wanted) { const position = positionOf(chair, view.viewpoint); this.tell(position, '--pnc-open', !unread.has(position) && this.anchors.opened(chair) ? '1' : '0'); this.tell(position, '--pnc-told', told ? '1' : '0'); }
    for (const { chair, sx, sy, scale, order } of wanted) {
      const position = positionOf(chair, view.viewpoint), seat = this.seats.get(position)!, bet = this.bets.get(position)!; this.move(seat, sx - ox - 4, sy - oy - 8, scale, false, false, order);
      const chips = this.chips(chair, camera, width, height);
      if (chips.seen) this.move(bet, (chips.x - sx) / scale + 4, (chips.y - sy) / scale + 8, 1 / scale, true, false);
      else { const size = this.sizes.get(position) ?? BLANK, inward = this.homes.get(chair)?.inward ?? 1; this.move(bet, inward * (size.half + size.beside + size.bet / 2 / scale + 5) + 4, 8 - size.h * 0.76, 1 / scale, true, false); }
    }
    const pot = this.project(this.anchors.pot(), camera, width, height); this.move(this.pot, pot.x - ox, pot.y - oy, 1, true, pot.behind || view.pot <= 0, 20);
  }
  dispose(): void { this.hide(); this.style.remove(); }
}
