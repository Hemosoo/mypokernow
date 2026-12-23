import { Vector3, type PerspectiveCamera } from 'three';
import { positionOf } from '../game/seating';
import type { View } from '../game/view';
import { hudCss, ROOT, SCENE_ATTRIBUTE } from './css';

interface Pin { rule: CSSStyleRule; x: number; y: number; scale: number; hidden: boolean }
export interface Anchors { head(chair: number): Vector3; bet(chair: number): Vector3; pot(): Vector3; /** Beside your own chips. */ stack(): Vector3 }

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
  private measured = 0;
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
  show(): void { this.document.documentElement.setAttribute(SCENE_ATTRIBUTE, 'salon'); this.measured = 0; }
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

  update(view: View | undefined, camera: PerspectiveCamera, width: number, height: number, now: number): void {
    if (now - this.measured > 0.4) {
      this.measured = now;
      const seats = this.document.querySelector('.table .seats') ?? this.document.querySelector('.table'), rect = seats?.getBoundingClientRect(); if (rect) this.origin = { x: rect.left, y: rect.top };
    }
    if (!view) return;
    const { x: ox, y: oy } = this.origin;
    for (let chair = 0; chair < 10; chair++) {
      const position = positionOf(chair, view.viewpoint), seat = this.seats.get(position)!, bet = this.bets.get(position)!, yours = chair === 0 && !view.spectator;
      let sx: number, sy: number, scale: number, order = 40;
      if (yours) { const own = this.project(this.anchors.stack(), camera, width, height); sx = own.behind ? width * 0.3 : Math.min(width * 0.6, Math.max(90, own.x)); sy = own.behind ? height - 14 : Math.min(height - 12, Math.max(60, own.y)); scale = 1; }
      else {
        const world = this.anchors.head(chair), at = this.project(world, camera, width, height); scale = Math.min(1.12, Math.max(0.78, 2.0 / Math.max(0.6, at.depth)));
        // Someone out of view keeps a plate at the edge you would turn towards to see them, lower the further round they are.
        camera.getWorldDirection(this.ahead); const dx = world.x - camera.position.x, dz = world.z - camera.position.z;
        const aside = Math.atan2(this.ahead.x * dz - this.ahead.z * dx, this.ahead.x * dx + this.ahead.z * dz), half = Math.atan(Math.tan((camera.fov * Math.PI) / 360) * camera.aspect), beyond = (Math.abs(aside) - half * 0.9) / 1.5;
        const dock = Math.min(1, Math.max(0, beyond * 7)), edge = 58 * scale, low = height * (0.2 + 0.52 * Math.min(1, Math.max(0, beyond)));
        const free = { x: Math.min(width - edge, Math.max(edge, at.x)), y: Math.min(height - 30, Math.max(46, at.y)) }, side = aside > 0 ? width - edge : edge;
        sx = at.behind ? side : free.x + (side - free.x) * dock; sy = at.behind ? low : free.y + (low - free.y) * dock; order = 30 - Math.round(Math.min(9, at.depth) * 3);
      }
      this.move(seat, sx - ox - 4, sy - oy - 8, scale, false, false, order);
      const chips = this.project(this.anchors.bet(chair), camera, width, height);
      this.move(bet, (chips.x - sx) / scale + 4, (chips.y - sy) / scale + 8, 1 / scale, true, chips.behind);
    }
    const pot = this.project(this.anchors.pot(), camera, width, height); this.move(this.pot, pot.x - ox, pot.y - oy, 1, true, pot.behind || view.pot <= 0, 20);
  }
  dispose(): void { this.hide(); this.style.remove(); }
}
