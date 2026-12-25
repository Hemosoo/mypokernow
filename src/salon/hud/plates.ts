import { Vector3, type PerspectiveCamera } from 'three';
import { positionOf } from '../game/seating';
import type { View } from '../game/view';
import { dodge, spread, type Box, type Tag } from './spread';
import { hudCss, ROOT, SCENE_ATTRIBUTE } from './css';

const BLANK = { w: 80, wide: 80, h: 40, tall: 40, beside: 0, bet: 44 };
/** Whether PokerNow's emoji holder has something to show: a picture, a character or your button to choose one. It is there, empty, for players without. */
const wearsEmoji = (player: HTMLElement): boolean => {
  const holder = player.querySelector<HTMLElement>('.emoji-container'); if (!holder?.offsetWidth) return false;
  const parts = [holder, ...holder.querySelectorAll<HTMLElement>('*')].filter((part) => !part.closest('.emoji-selector-cotainer'));
  return parts.some((part) => /^(img|svg|canvas|picture|button)$|-/i.test(part.localName) || [...part.childNodes].some((node) => node.nodeType === 3 && node.nodeValue!.trim()) || part.ownerDocument.defaultView!.getComputedStyle(part).backgroundImage !== 'none');
};
interface Pin { rule: CSSStyleRule; x: number; y: number; scale: number; hidden: boolean }
export interface Anchors { head(chair: number): Vector3; bet(chair: number): Vector3; pot(): Vector3; /** The corners of the cards in the middle; none, no cards. */ board(): Vector3[] }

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
  /** `wide`: the plate with whatever stands on it, such as a long "Away (offline)". `beside`: how far the badges reach past the middle of the plate, to its right. */
  private readonly sizes = new Map<number, { w: number; wide: number; h: number; tall: number; beside: number; bet: number }>();
  /** How far each plate currently stands from where it would like to be; eased, so making room never jumps. */
  private readonly nudges = new Map<number, number>();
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
  private clear(x: number, y: number, w: number, h: number, width: number, height: number): { x: number; y: number } { return dodge({ x, y, w, h }, this.controls, this.span.right || width, height, 7, this.span.left); }

  update(view: View | undefined, camera: PerspectiveCamera, width: number, height: number, now: number): void {
    if (now - this.measured > 0.4) {
      this.measured = now;
      const seats = this.document.querySelector('.table .seats') ?? this.document.querySelector('.table'), rect = seats?.getBoundingClientRect(); if (rect) this.origin = { x: rect.left, y: rect.top };
      const ground = this.document.querySelector('#main-container')?.getBoundingClientRect(), left = Math.max(0, ground?.left ?? 0), right = Math.min(width, ground?.right ?? width); this.span = right - left > width * 0.4 ? { left, right } : { left: 0, right: width };
      for (const player of this.document.querySelectorAll<HTMLElement>('.table .table-player')) {
        const position = Number(/table-player-(\d+)/.exec(player.className)?.[1]), plate = player.querySelector<HTMLElement>('.table-player-infos-ctn, .table-player-seat-button'); if (!position || !plate) continue;
        this.seats.get(position)?.rule.style.setProperty('--pnc-emoji', wearsEmoji(player) ? '1' : '0');
        const base = plate.offsetHeight, shown = !player.classList.contains('you-player') && player.querySelector('.table-player-cards:not(.hide-cards) .card-container.flipped') ? player.querySelector<HTMLElement>('.table-player-cards') : null, said = player.querySelector<HTMLElement>(shown ? '.player-hand-message-ctn' : '.table-player-status-icon,.player-hand-message-ctn'), extra = (shown?.offsetHeight ?? 0) + (said?.offsetHeight ?? 0);
        if (player.classList.contains('you-player')) this.own = { w: plate.offsetWidth, h: base }; const side = Math.max(...[...player.querySelectorAll<HTMLElement>('.player-table-signals-container,.win-odds-container')].map((item) => item.offsetWidth), 0), rem = side ? parseFloat(this.document.defaultView!.getComputedStyle(this.document.documentElement).fontSize) || 16 : 0;
        const w = Math.max(plate.offsetWidth, shown?.offsetWidth ?? 0); this.sizes.set(position, { w, wide: Math.max(w, said?.offsetWidth ?? 0), h: base, tall: base + extra, beside: side ? plate.offsetWidth / 2 + rem * 0.3 + side : 0, bet: player.querySelector<HTMLElement>('.table-player-bet-value')?.offsetWidth ?? 44 });
        this.seats.get(position)?.rule.style.setProperty('--pnc-half', `${plate.offsetWidth / 2}px`);
      }
      this.controls = this.around(width, height);
    }
    if (!view) return;
    const { x: ox, y: oy } = this.origin, ease = 1 - Math.exp(-9 * Math.min(0.1, Math.max(0, now - this.before))), wanted: { chair: number; sx: number; sy: number; scale: number; order: number }[] = []; this.before = now;
    for (let chair = 0; chair < 10; chair++) {
      const yours = chair === 0 && !view.spectator;
      let sx: number, sy: number, scale: number, order = 40;
      if (yours) { [sx, sy] = this.mine(height); scale = 1; }
      else {
        const world = this.anchors.head(chair), at = this.project(world, camera, width, height); scale = Math.min(1.12, Math.max(0.78, 2.0 / Math.max(0.6, at.depth)));
        // Someone out of view keeps a plate at the edge you would turn towards to see them, lower the further round they are.
        camera.getWorldDirection(this.ahead); const dx = world.x - camera.position.x, dz = world.z - camera.position.z;
        const aside = Math.atan2(this.ahead.x * dz - this.ahead.z * dx, this.ahead.x * dx + this.ahead.z * dz), sight = Math.atan(Math.tan((camera.fov * Math.PI) / 360) * camera.aspect), beyond = (Math.abs(aside) - sight * 1.06) / 1.5;
        const dock = Math.min(1, Math.max(0, beyond * 7)), size = this.sizes.get(positionOf(chair, view.viewpoint)) ?? BLANK, half = Math.max(58, size.wide / 2 + 6) * scale, edge = this.span.left + half, far = this.span.right - Math.max(half, size.beside * scale + 6), low = height * (0.2 + 0.52 * Math.min(1, Math.max(0, beyond)));
        const free = { x: Math.min(far, Math.max(edge, at.x)), y: Math.min(height - 30, Math.max(46, size.tall * scale + 6, at.y)) }, side = aside > 0 ? far : edge;
        sx = at.behind ? side : free.x + (side - free.x) * dock; sy = at.behind ? low : free.y + (low - free.y) * dock; order = 30 - Math.round(Math.min(9, at.depth) * 3);
      }
      wanted.push({ chair, sx, sy, scale, order });
    }
    for (const plate of wanted) {
      if (plate.chair === 0 && !view.spectator) continue; const size = this.sizes.get(positionOf(plate.chair, view.viewpoint)) ?? BLANK, aside = this.clear(plate.sx, plate.sy, size.wide * plate.scale, size.tall * plate.scale, width, height), now = this.shifts.get(plate.chair) ?? aside, next = { x: now.x + (aside.x - now.x) * ease, y: now.y + (aside.y - now.y) * ease }; this.shifts.set(plate.chair, next); plate.sx += next.x; plate.sy += next.y;
    }
    // Bets and the pot stay on their chips; plates and Sit buttons make room for them.
    const here = wanted.filter(({ chair }) => view.sitters.has(chair) || view.open.includes(chair)), tags: Tag[] = here.map(({ chair, sx, sy, scale }) => { const size = this.sizes.get(positionOf(chair, view.viewpoint)) ?? BLANK; return { x: sx, y: sy, w: size.wide * scale, h: size.tall * scale, now: sy + (this.nudges.get(chair) ?? 0), fixed: chair === 0 && !view.spectator }; });
    for (const sitter of view.sitters.values()) if (sitter.bet > 0 || sitter.checked) { const at = this.chips(sitter.chair, camera, width, height); if (at.seen) tags.push({ x: at.x, y: at.y + 12, w: 50, h: 24, fixed: true }); }
    const middle = this.project(this.anchors.pot(), camera, width, height); if (!middle.behind && view.pot > 0) tags.push({ x: middle.x, y: middle.y + 15, w: 70, h: 30, fixed: true });
    const board = this.anchors.board().map((corner) => this.project(corner, camera, width, height));
    if (board.length && !board.some((at) => at.behind)) { const xs = board.map((at) => at.x), ys = board.map((at) => at.y), left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), foot = Math.max(...ys); tags.push({ x: (left + right) / 2, y: foot, w: right - left, h: foot - top, fixed: true }); }
    const places = spread(tags, height);
    here.forEach((plate, index) => { const now = this.nudges.get(plate.chair) ?? places[index]! - plate.sy, next = now + (places[index]! - plate.sy - now) * ease; this.nudges.set(plate.chair, next); plate.sy += next; });
    for (const { chair, sx, sy, scale, order } of wanted) {
      const position = positionOf(chair, view.viewpoint), seat = this.seats.get(position)!, bet = this.bets.get(position)!; this.move(seat, sx - ox - 4, sy - oy - 8, scale, false, false, order);
      const chips = this.chips(chair, camera, width, height);
      if (chips.seen) this.move(bet, (chips.x - sx) / scale + 4, (chips.y - sy) / scale + 8, 1 / scale, true, false);
      else { const size = this.sizes.get(position) ?? BLANK, inward = sx < width / 2 ? 1 : -1; this.move(bet, inward * (size.w / 2 + size.bet / 2 / scale + 5) + 4, 8 - size.h * 0.76, 1 / scale, true, false); }
    }
    const pot = this.project(this.anchors.pot(), camera, width, height); this.move(this.pot, pot.x - ox, pot.y - oy, 1, true, pot.behind || view.pot <= 0, 20);
  }
  dispose(): void { this.hide(); this.style.remove(); }
}
