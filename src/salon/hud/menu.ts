import type { Preferences } from '../preferences';

export interface MenuActions { change(next: Preferences): void; straighten(): void; tier(): string; report?(): void; original?(): void }

const ICON = {
  on: '<path d="M3 9v6h4l5 4V5L7 9H3z"/><path class="line" d="M15.5 8.8a4.6 4.6 0 0 1 0 6.4M18 6.2a8.2 8.2 0 0 1 0 11.6"/>', off: '<path d="M3 9v6h4l5 4V5L7 9H3z"/><path class="line" d="m16 9.5 5 5m0-5-5 5"/>',
  tune: '<path class="line" d="M4 7h9m5 0h2M4 17h3m5 0h8"/><circle class="line" cx="15.5" cy="7" r="2.3"/><circle class="line" cx="9.5" cy="17" r="2.3"/>',
};
const CSS = `
:host{all:initial}
*{box-sizing:border-box;font-family:Inter,"Segoe UI",system-ui,sans-serif}
.bar{display:flex;gap:6px;justify-content:center;opacity:0;transition:opacity .5s ease}
.bar.awake,.bar:focus-within,.wrap:hover .bar,.wrap.open .bar{opacity:1}
button.round{all:unset;box-sizing:border-box;width:34px;height:34px;border-radius:50%;display:grid;place-items:center;cursor:pointer;color:#f0dcb6;background:rgba(14,9,7,.62);box-shadow:inset 0 0 0 1px rgba(226,184,110,.3);backdrop-filter:blur(6px);transition:background .2s,box-shadow .2s}
button.round:hover{background:rgba(70,44,20,.8)}
button.round:focus-visible,.panel :focus-visible{outline:2px solid #ffd896;outline-offset:2px}
svg{width:19px;height:19px;fill:currentColor}svg .line{fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round}
.panel{display:none;margin:8px auto 0;width:288px;max-width:calc(100vw - 24px);max-height:calc(100vh - 72px);overflow:auto;padding:14px 16px 13px;border-radius:12px;color:#f3e6cf;background:linear-gradient(180deg,rgba(28,18,13,.94),rgba(15,10,8,.96));box-shadow:0 0 0 1px rgba(226,184,110,.28),0 18px 50px rgba(0,0,0,.6);font-size:13px;line-height:1.35}
.open .panel{display:block}
.row{display:grid;grid-template-columns:92px 1fr;align-items:center;gap:10px;min-height:32px}
.row.check{grid-template-columns:1fr auto;cursor:pointer}
input[type=range]{width:100%;margin:0;accent-color:#d9a44c;cursor:pointer}
input[type=checkbox]{width:17px;height:17px;margin:0;accent-color:#d9a44c;cursor:pointer}
select{width:100%;padding:6px 8px;border-radius:7px;border:1px solid rgba(226,184,110,.3);background:#22160f;color:inherit;font-size:13px}
.note{color:#bfa98a;font-size:11.5px;margin:1px 0 6px}
hr{border:0;height:1px;margin:9px 0;background:rgba(226,184,110,.18)}
dl{display:grid;grid-template-columns:auto 1fr;gap:4px 12px;margin:0;font-size:12px}dt{color:#e9c98d;font-weight:600}dd{margin:0;color:#d8c7ab}
.act{all:unset;box-sizing:border-box;margin-top:11px;width:100%;text-align:center;padding:7px 0;border-radius:7px;cursor:pointer;font-size:12.5px;font-weight:600;color:#ffe9c2;background:rgba(140,92,36,.4);box-shadow:inset 0 0 0 1px rgba(226,184,110,.36)}.act:hover{background:rgba(160,106,42,.62)}.act.quiet{margin-top:7px;background:none;box-shadow:none;color:#d8c7ab;font-weight:500}.act.quiet:hover{color:#ffe9c2;background:rgba(226,184,110,.12)}
@media (prefers-reduced-motion:reduce){.bar{transition:none}}`;

/** Two small buttons at the top of the view that appear with the mouse: sound, and everything else about the room. */
export class Menu {
  readonly host: HTMLDivElement;
  private readonly root: ShadowRoot;
  private readonly wrap: HTMLDivElement;
  private timer = 0;
  private readonly undo: (() => void)[] = [];
  constructor(private readonly document: Document, private prefs: Preferences, private readonly actions: MenuActions) {
    this.host = document.createElement('div'); this.host.setAttribute('data-pnc-overlay', 'salon-menu'); this.host.setAttribute('data-pnc-salon-control', '');
    this.host.style.cssText = 'position:fixed;top:8px;left:58%;transform:translateX(-50%);z-index:30;pointer-events:auto;';
    this.root = this.host.attachShadow({ mode: 'closed' }); const style = document.createElement('style'); style.textContent = CSS; this.wrap = document.createElement('div'); this.wrap.className = 'wrap'; this.root.append(style, this.wrap);
    this.build(); document.documentElement.append(this.host);
    const view = document.defaultView!, wake = (): void => this.wake(), away = (event: Event): void => { if (this.wrap.classList.contains('open') && !event.composedPath().includes(this.host)) this.toggle(false); }, key = (event: KeyboardEvent): void => { if (event.key === 'Escape' && this.wrap.classList.contains('open')) this.toggle(false); };
    view.addEventListener('pointermove', wake, { passive: true }); view.addEventListener('pointerdown', away, { passive: true, capture: true }); view.addEventListener('keydown', key, { passive: true });
    this.undo.push(() => view.removeEventListener('pointermove', wake), () => view.removeEventListener('pointerdown', away, { capture: true }), () => view.removeEventListener('keydown', key), () => view.clearTimeout(this.timer)); this.wake();
  }
  private wake(): void { const view = this.document.defaultView!, bar = this.wrap.querySelector('.bar'); bar?.classList.add('awake'); view.clearTimeout(this.timer); this.timer = view.setTimeout(() => bar?.classList.remove('awake'), 2600); }
  private toggle(open: boolean): void { this.wrap.classList.toggle('open', open); this.root.querySelector('#tune')?.setAttribute('aria-expanded', String(open)); if (open) { const note = this.root.querySelector('#tier'); if (note) note.textContent = this.prefs.quality === 'auto' ? `Chosen for this computer: ${this.actions.tier()}` : 'Changing this reopens the room'; } }
  private set(change: Partial<Preferences>): void { this.prefs = { ...this.prefs, ...change }; this.actions.change(this.prefs); this.reflect(); }
  /** The settings were changed somewhere else: in the studio, or with a control of their own. */
  sync(prefs: Preferences): void {
    if (this.prefs.quality !== prefs.quality) this.root.querySelector<HTMLSelectElement>('#quality')!.value = prefs.quality; for (const id of ['sound', 'ambience'] as const) if (this.prefs[id] !== prefs[id]) this.root.querySelector<HTMLInputElement>(`#${id}`)!.value = String(prefs[id]);
    for (const id of ['show', 'sway', 'hint'] as const) this.root.querySelector<HTMLInputElement>(`#${id}`)!.checked = prefs[id]; this.prefs = prefs; this.reflect();
  }
  private reflect(): void { const mute = this.root.querySelector('#mute')!; mute.querySelector('svg')!.innerHTML = this.prefs.muted ? ICON.off : ICON.on; mute.setAttribute('aria-pressed', String(this.prefs.muted)); mute.setAttribute('aria-label', this.prefs.muted ? 'Turn sound on' : 'Mute'); }

  private build(): void {
    const { prefs } = this, range = (id: string, label: string, value: number): string => `<label class="row"><span>${label}</span><input type="range" id="${id}" min="0" max="1" step="0.01" value="${value}"></label>`, check = (id: string, label: string, on: boolean): string => `<label class="row check"><span>${label}</span><input type="checkbox" id="${id}"${on ? ' checked' : ''}></label>`;
    this.wrap.innerHTML = `<div class="bar"><button class="round" id="mute" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"></svg></button><button class="round" id="tune" type="button" aria-label="Room settings" aria-expanded="false"><svg viewBox="0 0 24 24" aria-hidden="true">${ICON.tune}</svg></button></div>
<div class="panel" role="group" aria-label="Room settings">${range('sound', 'Table sounds', prefs.sound)}${range('ambience', 'Fire and rain', prefs.ambience)}<label class="row"><span>Graphics</span><select id="quality">${['auto', 'low', 'medium', 'high', 'ultra'].map((name) => `<option value="${name}"${prefs.quality === name ? ' selected' : ''}>${name[0]!.toUpperCase()}${name.slice(1)}</option>`).join('')}</select></label><div class="note" id="tier"></div>${check('show', 'Keep my cards up', prefs.show)}${check('sway', 'Natural head movement', prefs.sway)}${check('hint', '“Hold to see” hint', prefs.hint)}
<hr><dl><dt>Drag</dt><dd>look around</dd><dt>Wheel</dt><dd>lean in</dd><dt>Click your cards</dt><dd>look at them; hold for a peek (or the &#96; key, left of 1)</dd><dt>Double-click</dt><dd>look back at the table (or Home)</dd></dl><button class="act" id="straighten" type="button">Look back at the table</button>${this.actions.original ? '<button class="act quiet" id="original" type="button">Show PokerNow’s own table</button>' : ''}${this.actions.report ? '<button class="act quiet" id="report" type="button">Report a problem</button>' : ''}</div>`;
    const on = <T extends Element>(id: string, type: string, act: (element: T) => void): void => { const element = this.root.querySelector<T & HTMLElement>(`#${id}`)!; element.addEventListener(type, () => act(element)); };
    on('mute', 'click', (element: Element) => { this.set({ muted: !this.prefs.muted }); (element as HTMLElement).blur(); }); on('tune', 'click', () => this.toggle(!this.wrap.classList.contains('open')));
    for (const id of ['sound', 'ambience'] as const) on<HTMLInputElement>(id, 'input', (element) => this.set({ [id]: Number(element.value), ...(Number(element.value) > 0 ? { muted: false } : {}) }));
    for (const id of ['show', 'sway', 'hint'] as const) on<HTMLInputElement>(id, 'change', (element) => this.set({ [id]: element.checked }));
    on<HTMLSelectElement>('quality', 'change', (element) => this.set({ quality: element.value as Preferences['quality'] })); on('straighten', 'click', () => { this.actions.straighten(); this.toggle(false); });
    if (this.actions.original) on('original', 'click', () => { this.toggle(false); this.actions.original?.(); });
    if (this.actions.report) on('report', 'click', () => { this.actions.report?.(); this.toggle(false); });
    // Letters typed into the list or arrows on a slider are for them, not for PokerNow's shortcuts. Buttons let keys through.
    for (const element of this.root.querySelectorAll('select,input')) for (const type of ['keydown', 'keyup', 'keypress']) element.addEventListener(type, (event) => { if ((event as KeyboardEvent).key !== 'Escape') event.stopPropagation(); });
    // Hand the keyboard back once a setting has been changed with the mouse.
    for (const element of this.root.querySelectorAll<HTMLElement>('input[type=range],input[type=checkbox]')) element.addEventListener('pointerup', () => this.document.defaultView!.setTimeout(() => element.blur(), 0));
    this.reflect();
  }
  dispose(): void { for (const undo of this.undo.splice(0)) undo(); this.host.remove(); }
}
