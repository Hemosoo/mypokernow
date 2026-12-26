import type { Box } from './spread';

export interface HintActions { /** Take hold of the cards, as if they had been pressed themselves, and let go after this many milliseconds. */ hold(): void; release(held: number): void; /** Never again. */ dismiss(): void }

const CSS = `
:host{all:initial}
*{box-sizing:border-box;font-family:Inter,"Segoe UI",system-ui,sans-serif}
.tip{position:relative;width:max-content;opacity:0;visibility:hidden;translate:var(--from,8px) 0;transition:opacity .16s ease,translate .16s ease,visibility 0s .16s;border-radius:12px;color:#f6e9d2;background:rgba(17,11,8,.86);box-shadow:0 0 0 1px rgba(226,184,110,.34),0 8px 26px rgba(0,0,0,.5);backdrop-filter:blur(8px)}
.tip.on{opacity:1;visibility:visible;translate:0 0;transition:opacity .28s ease .1s,translate .38s cubic-bezier(.2,.8,.2,1) .1s}
.tip::before{content:"";position:absolute;width:9px;height:9px;background:inherit;rotate:45deg;box-shadow:-1px 1px 0 0 rgba(226,184,110,.34)}
.tip.right::before{left:-4.5px;top:calc(50% - 4.5px)}.tip.left::before{right:-4.5px;top:calc(50% - 4.5px);rotate:225deg}.tip.over::before{bottom:-4.5px;left:calc(50% - 4.5px);rotate:-45deg}
button{all:unset;box-sizing:border-box;display:flex;align-items:center;gap:9px;padding:9px 14px 5px 10px;font-size:13.5px;font-weight:600;line-height:1.2;white-space:nowrap;cursor:pointer;touch-action:none;user-select:none;-webkit-user-select:none}
button:focus-visible,input:focus-visible{outline:2px solid #ffd896;outline-offset:2px;border-radius:6px}
svg{flex:none;width:28px;height:28px;overflow:visible}
.track{fill:none;stroke:rgba(255,216,150,.22);stroke-width:2.2}
.ring{fill:none;stroke:#ffd18a;stroke-width:2.2;stroke-linecap:round;stroke-dasharray:69.2;stroke-dashoffset:69.2;transform-origin:14px 14px;rotate:-90deg;animation:fill 2.8s ease-in-out infinite}
.finger{fill:#ffe6bd;transform-origin:14px 16px;animation:press 2.8s ease-in-out infinite}
@keyframes fill{0%,16%{stroke-dashoffset:69.2;opacity:1}66%{stroke-dashoffset:0;opacity:1}82%{stroke-dashoffset:0;opacity:0}100%{stroke-dashoffset:69.2;opacity:0}}
@keyframes press{0%,100%{scale:1}14%,68%{scale:.86}80%{scale:1}}
label{display:flex;align-items:center;gap:7px;padding:3px 14px 9px 47px;font-size:11.5px;line-height:1.3;color:#c9b796;cursor:pointer;user-select:none;-webkit-user-select:none}
label:hover{color:#f0dcb6}
input{width:13px;height:13px;margin:0;accent-color:#d9a44c;cursor:pointer}
.still .ring{animation:none;stroke-dashoffset:17}.still .finger{animation:none}
@media (prefers-reduced-motion:reduce){.tip,.tip.on{transition:none}.ring{animation:none;stroke-dashoffset:17}.finger{animation:none}}`;

export type Side = 'right' | 'left' | 'over';
/** Pixels between the cards and what is said about them, and between that and anything else. */
const GAP = 14, CLEAR = 6;

/**
 * Where a label of this size goes beside the cards: right of them, left of them or above, the
 * first place that is free. One that has a place keeps it for as long as it stays free.
 */
export function beside(cards: Box, size: { w: number; h: number }, taken: readonly Box[], window: { width: number; height: number }, was?: Side): { side: Side; x: number; y: number } | undefined {
  const middle = Math.min(window.height - size.h - 10, (cards.top + cards.bottom - size.h) / 2), places: { side: Side; x: number; y: number }[] = [{ side: 'right', x: cards.right + GAP, y: middle }, { side: 'left', x: cards.left - GAP - size.w, y: middle }, { side: 'over', x: (cards.left + cards.right - size.w) / 2, y: cards.top - GAP - size.h }];
  if (was) places.sort((a, b) => Number(b.side === was) - Number(a.side === was));
  return places.find(({ x, y }) => x >= 8 && y >= 8 && x + size.w <= window.width - 8 && y + size.h <= window.height - 8 && !taken.some((box) => x < box.right + CLEAR && x + size.w > box.left - CLEAR && y < box.bottom + CLEAR && y + size.h > box.top - CLEAR));
}

/** Says, beside your cards, how to look at them. Pressing it does the same as pressing the cards. */
export class Hint {
  readonly host: HTMLDivElement;
  private readonly tip: HTMLDivElement;
  private readonly box: HTMLInputElement;
  private at: { side: Side; x: number; y: number } | undefined;
  private size = { w: 0, h: 0 };
  private shown = false;
  private leaving = 0;
  constructor(private readonly document: Document, actions: HintActions) {
    this.host = document.createElement('div'); this.host.setAttribute('data-pnc-overlay', 'salon-hint'); this.host.setAttribute('data-pnc-salon-control', '');
    // Under PokerNow's own panels and dialogs, whatever they are.
    this.host.style.cssText = 'position:fixed;left:0;top:0;z-index:24;pointer-events:none;';
    const root = this.host.attachShadow({ mode: 'closed' }), style = document.createElement('style'); style.textContent = CSS;
    this.tip = document.createElement('div'); this.tip.className = 'tip right';
    this.tip.innerHTML = '<button type="button" tabindex="-1"><svg viewBox="0 0 28 28" aria-hidden="true"><circle class="track" cx="14" cy="14" r="11"/><circle class="ring" cx="14" cy="14" r="11"/><path class="finger" d="M12.7 8.6a1.35 1.35 0 0 1 2.7 0v4.6l3.1.75c.95.23 1.55 1.15 1.4 2.12l-.42 2.65a1.9 1.9 0 0 1-1.88 1.6h-3.1c-.6 0-1.17-.28-1.53-.76l-2.7-3.58a1.05 1.05 0 0 1 1.5-1.45l.93.77z"/></svg><span>Hold to see your cards</span></button><label><input type="checkbox">Don’t show again</label>';
    root.append(style, this.tip); document.documentElement.append(this.host);
    const button = this.tip.querySelector('button')!; this.box = this.tip.querySelector('input')!; let since: number | undefined;
    const drop = (event: PointerEvent): void => { if (since === undefined) return; actions.release(event.timeStamp - since); since = undefined; };
    button.addEventListener('pointerdown', (event) => { if (event.button !== 0) return; since = event.timeStamp; try { button.setPointerCapture(event.pointerId); } catch { /* the pointer has gone already */ } actions.hold(); }); button.addEventListener('pointerup', drop); button.addEventListener('pointercancel', drop);
    // The keyboard stays with PokerNow.
    this.tip.addEventListener('mousedown', (event) => event.preventDefault());
    const view = document.defaultView!; this.box.addEventListener('change', () => { view.clearTimeout(this.leaving); if (this.box.checked) this.leaving = view.setTimeout(() => { actions.dismiss(); }, 420); }); this.box.addEventListener('pointerup', () => view.setTimeout(() => this.box.blur(), 0));
  }
  /** `cards` is where yours lie in the window, and undefined while there is nothing to say. */
  update(cards: Box | undefined, taken: readonly Box[], window: { width: number; height: number }, still: boolean): void {
    if (cards && !this.size.w) this.size = { w: this.tip.offsetWidth, h: this.tip.offsetHeight };
    const place = cards && this.size.w ? beside(cards, this.size, taken, window, this.shown ? this.at?.side : undefined) : undefined;
    if (Boolean(place) !== this.shown) { this.shown = Boolean(place); this.tip.classList.toggle('on', this.shown); this.tip.style.pointerEvents = this.shown ? 'auto' : 'none'; }
    if (this.tip.classList.contains('still') !== still) this.tip.classList.toggle('still', still);
    if (!place || (this.at && this.at.side === place.side && Math.hypot(this.at.x - place.x, this.at.y - place.y) < 1.5)) return;
    if (this.at?.side !== place.side) { this.tip.classList.remove('right', 'left', 'over'); this.tip.classList.add(place.side); this.tip.style.setProperty('--from', place.side === 'left' ? '8px' : place.side === 'right' ? '-8px' : '0px'); }
    this.at = place; this.host.style.transform = `translate(${Math.round(place.x)}px,${Math.round(place.y)}px)`;
  }
  /** Shown again after all: the box starts empty. */
  renew(): void { this.box.checked = false; }
  get says(): { shown: boolean; side: Side | undefined; x: number; y: number; w: number; h: number } { return { shown: this.shown, side: this.at?.side, x: Math.round(this.at?.x ?? 0), y: Math.round(this.at?.y ?? 0), ...this.size }; }
  dispose(): void { this.document.defaultView!.clearTimeout(this.leaving); this.host.remove(); }
}
