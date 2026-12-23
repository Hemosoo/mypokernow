import type { Head } from './head';

/** The page's own controls: while the cursor is on one, the view holds still and the Salon ignores the press. */
const CONTROL = 'button,a,input,select,textarea,label,summary,[role="button"],[role="dialog"],[role="slider"],[contenteditable="true"],[data-pnc-salon-control],.table-player-infos-ctn';
let looked: { at: EventTarget; covered: boolean } | undefined;
/**
 * Something PokerNow has drawn over the table (its options, the ledger, the chat) is not the room, even between its buttons.
 * The page's bare containers, which only hold the table or show nothing themselves, are.
 */
export function covers(target: Element): boolean {
  const table = target.ownerDocument.querySelector('.table'), view = target.ownerDocument.defaultView; if (!table || !view || table.contains(target)) return false;
  for (let node: Element | null = target; node && !node.contains(table); node = node.parentElement) {
    const { backgroundColor, backgroundImage } = view.getComputedStyle(node), alpha = /^rgba\(.*[,/]\s*([\d.]+)\)$/.exec(backgroundColor);
    if ((backgroundImage && backgroundImage !== 'none') || (backgroundColor && backgroundColor !== 'transparent' && (alpha ? Number(alpha[1]) > 0.04 : true))) return true;
  }
  return false;
}
const isControl = (event: Event): boolean => {
  if (event.composedPath().some((node) => node instanceof Element && node.matches(CONTROL))) return true; const { target } = event; if (!(target instanceof Element)) return false;
  // The answer only changes with what is under the cursor; a press always looks again.
  if (event.type !== 'pointermove' || looked?.at !== target) looked = { at: target, covered: covers(target) }; return looked.covered;
};

export interface LookHandlers {
  /** A press on the scene that was not a drag. Coordinates run −1…1, y up. */
  press(x: number, y: number): void;
  /** A press has begun; return true to take hold of something, and it will not turn the view. */
  grab(x: number, y: number): boolean;
  /** What was taken hold of is let go after this many milliseconds. */
  release(held: number): void;
  hover(x: number, y: number, overControl: boolean): void;
}

/**
 * The mouse as your neck. The cursor stays free, because PokerNow's buttons need it:
 * moving it sways the view, dragging looks around, the wheel leans in, a double click
 * looks back at the table. Everything listens on the window and never cancels an event
 * that is not its own, so the page keeps working exactly as before.
 */
export class Look {
  private dragging: { x: number; y: number; moved: number; button: number } | undefined;
  private readonly undo: (() => void)[] = [];
  constructor(private readonly view: Window, head: Head, handlers: LookHandlers) {
    const on = <K extends keyof WindowEventMap>(type: K, listener: (event: WindowEventMap[K]) => void, options: AddEventListenerOptions = { passive: true }): void => {
      view.addEventListener(type, listener, options); this.undo.push(() => view.removeEventListener(type, listener, options));
    };
    on('pointermove', (event) => {
      const control = isControl(event), x = (event.clientX / view.innerWidth) * 2 - 1, y = (event.clientY / view.innerHeight) * 2 - 1;
      if (this.dragging) {
        const dx = event.clientX - this.dragging.x, dy = event.clientY - this.dragging.y; this.dragging.x = event.clientX; this.dragging.y = event.clientY; this.dragging.moved += Math.abs(dx) + Math.abs(dy);
        // Pull the room with the cursor, about a full turn of the head per window width.
        if (this.dragging.moved > 5) head.turn((dx / view.innerWidth) * 2.3, (dy / view.innerHeight) * 1.35);
        return;
      }
      head.steady = control; head.cursor(x, y); handlers.hover(x, -y, control);
    });
    on('pointerdown', (event) => {
      if (event.pointerType === 'touch' || isControl(event) || (event.button !== 0 && event.button !== 2)) return;
      if (event.button === 0 && handlers.grab((event.clientX / view.innerWidth) * 2 - 1, 1 - (event.clientY / view.innerHeight) * 2)) { this.held = event.timeStamp; return; }
      this.dragging = { x: event.clientX, y: event.clientY, moved: 0, button: event.button };
    });
    on('pointerup', (event) => {
      if (this.held !== undefined) { handlers.release(event.timeStamp - this.held); this.held = undefined; return; }
      const drag = this.dragging; this.dragging = undefined;
      if (drag && drag.button === 0 && drag.moved <= 5 && !isControl(event)) handlers.press((event.clientX / view.innerWidth) * 2 - 1, 1 - (event.clientY / view.innerHeight) * 2);
    });
    on('pointercancel', () => { this.dragging = undefined; });
    on('blur', () => { this.dragging = undefined; });
    on('dblclick', (event) => { if (!isControl(event)) head.reset(); });
    on('wheel', (event) => { if (!this.scrolls(event)) head.leanBy(-event.deltaY * 0.0011); });
    // A right-button drag looks around; only then is the menu it would open suppressed.
    on('contextmenu', (event) => { if (!isControl(event) && this.lastDragMoved()) event.preventDefault(); }, { passive: false });
    on('pointerup', (event) => { if (event.button === 2) this.rightMoved = performance.now(); }, { passive: true, capture: true });
    on('keydown', (event) => { if (event.key === 'Home' && !isControl(event) && !event.ctrlKey && !event.metaKey && !event.altKey) head.reset(); });
  }
  /** When the press itself was made, not when the page got round to it: on a slow computer a quick click must not become a hold. */
  private held: number | undefined;
  private rightMoved = 0;
  private lastDragMoved(): boolean { return (this.dragging?.button === 2 && this.dragging.moved > 5) || performance.now() - this.rightMoved < 60; }
  get active(): boolean { return Boolean(this.dragging && this.dragging.moved > 5); }
  /** Chat and dialogs keep their own scrolling. */
  private scrolls(event: WheelEvent): boolean {
    if (event.ctrlKey) return true;
    return event.composedPath().some((node) => node instanceof Element && node !== node.ownerDocument.documentElement && node !== node.ownerDocument.body && node.scrollHeight > node.clientHeight + 4 && /auto|scroll/.test(this.view.getComputedStyle(node).overflowY));
  }
  dispose(): void { for (const undo of this.undo.splice(0)) undo(); looked = undefined; }
}
