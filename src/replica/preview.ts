import './replica.css';
import { Scenario, type Street } from './scenario';
import { fitReplica } from './markup';
import { addChrome } from './chrome';
import { getCinema } from '../animation/cinema';
import { Runtime } from '../runtime';
import { roomPreferences } from '../storage/room';
import { builtInThemes, createDefaultLibrary, createDefaultTheme } from '../themes/defaults';
import { validateTheme } from '../themes/schema';
import type { CompanionAction, Settings, Theme } from '../types';
import type { AnimationHandle } from '../animation/core/coordinator';
import { streetForEvent, type VisualEvent } from '../types';

/**
 * Room rehearsal: the replica table dressed by the very same Runtime the
 * content script runs on PokerNow. Opened directly it is a standalone page
 * with its own controls; embedded (`?embed=1`) it is the studio's live
 * preview, driven by same-origin messages from the studio.
 */
const params = new URLSearchParams(location.search);
const embedded = params.get('embed') === '1';
if (embedded) document.documentElement.classList.add('replica-embedded');

// The plain table's type: the open-source typefaces PokerNow's table uses (see THIRD_PARTY_NOTICES).
const fonts = document.createElement('style');
fonts.textContent = '@font-face{font-family:"PNC Replica Serif";src:url(./fonts/abril-fatface.woff2) format("woff2")}'
  + '@font-face{font-family:"PNC Replica Sans";src:url(./fonts/mulish.woff2) format("woff2");font-weight:200 1000}';
document.head.append(fonts);

const root = document.getElementById('main-container')!;
const scenario = new Scenario(root, Number(params.get('players')) || 6);
scenario.omaha = params.get('omaha') === '1'; scenario.double = params.get('double') === '1';
scenario.prepare(embedded ? 'turn' : 'river');
if (params.get('chrome') === '1') addChrome(root);
let settings: Settings = createDefaultLibrary().settings;
type AnimationListener = (handle: AnimationHandle, event?: VisualEvent) => void;
let salonState = 'off';
let animationListener: AnimationListener | undefined;
const runtime = new Runtime({ document, fontBase: './fonts', allowAnyLocation: true, preloadCinema: true, onAnimation: (handle, event) => animationListener?.(handle, event), loadCompanion: () => import('../puppy'), loadSalon: () => import('../salon'), salonAssets: './salon',
  // In the studio the room has the very settings it has on PokerNow. Recordings and tests choose its quality in the address, and nothing is remembered.
  salonPreferences: embedded ? roomPreferences : { read: async () => ({ quality: params.get('quality') ?? 'auto', show: params.get('show') === '1', hint: params.get('hint') !== '0' }), write: () => {} }, onSalon: (state, detail) => { salonState = detail ? `${state}: ${detail}` : state; } });
let theme = createDefaultTheme();
runtime.configure(theme, settings);

let looping = false;
async function loop(): Promise<void> {
  if (looping) return;
  looping = true;
  while (looping) {
    const completed = await scenario.playHand();
    if (!completed || !looping) break;
    await new Promise((resolve) => setTimeout(resolve, 900));
  }
  looping = false;
}
function stop(): void { looping = false; scenario.stop(); }
/** One step of the win celebration (1–5), on its own. */
async function win(step: 1 | 2 | 3 | 4 | 5): Promise<void> { stop(); await scenario.showdown(step, () => runtime.scan()); }
/** One complete hand, from the blinds to the winner. */
async function hand(): Promise<boolean> { stop(); return scenario.playHand(); }
function rest(street: Street = 'river'): void { stop(); scenario.prepare(street); runtime.scan(); }
async function play(street: Street): Promise<void> {
  stop();
  scenario.prepare(street);
  // Let the adapter record the table at rest, so the street is seen arriving.
  runtime.scan();
  await new Promise((resolve) => setTimeout(resolve, 160));
  await scenario.reveal(street);
}

/** What a theme's recording shows, live and over and over: the flop, then the river. For a frame of its own; it ends with the frame. */
async function tour(again?: () => void): Promise<void> {
  for (;;) for (const street of ['flop', 'river'] as const) {
    if (street === 'flop') again?.();
    // The turn is on the table already when the river comes, and is reported first: only this street's own effect is waited for.
    const started = new Promise<AnimationHandle | undefined>((resolve) => { const late = setTimeout(() => resolve(undefined), 2400); animationListener = (handle, event) => { if (event && streetForEvent(event.type) === street) { clearTimeout(late); resolve(handle); } }; });
    await play(street);
    const handle = await started; animationListener = undefined;
    await handle?.finished.catch(() => undefined);
    await new Promise((resolve) => setTimeout(resolve, 900));
  }
}

if (!embedded) {
  const toolbar = document.createElement('div');
  toolbar.className = 'replica-toolbar';
  const select = (label: string, options: [string, string][], value: string, change: (value: string) => void): HTMLSelectElement => {
    const element = document.createElement('select');
    element.setAttribute('aria-label', label);
    for (const [key, text] of options) element.add(new Option(text, key));
    element.value = value;
    element.onchange = () => change(element.value);
    return element;
  };
  const button = (text: string, action: () => void, primary = false): HTMLButtonElement => {
    const element = document.createElement('button');
    element.type = 'button';
    element.textContent = text;
    if (primary) element.className = 'primary';
    element.onclick = action;
    return element;
  };
  toolbar.append(
    select('Room', builtInThemes.map((room) => [room.id, room.name]), theme.id, (id) => { theme = builtInThemes.find((room) => room.id === id)!; runtime.configure(theme, settings); }),
    select('Players', Array.from({ length: 9 }, (_, index) => [String(index + 2), `${index + 2} players`]), String(scenario.players), (count) => { stop(); scenario.setPlayers(Number(count)); scenario.prepare('river'); runtime.scan(); }),
    button('Play a hand', () => { stop(); void scenario.playHand(); }, true),
    button('Deal', () => { void play('deal'); }), button('Flop', () => { void play('flop'); }),
    button('Turn', () => { void play('turn'); }), button('River', () => { void play('river'); }),
    button('Reset', () => rest()),
  );
  const label = document.createElement('div');
  label.className = 'replica-label';
  label.textContent = 'ROOM REHEARSAL · SAMPLE GAME';
  document.body.append(toolbar, label);
}

window.addEventListener('resize', () => { fitReplica(root); runtime.scan(); });

type HostMessage =
  | { type: 'pnc.preview.theme'; theme: unknown; settings?: Partial<Settings> }
  | { type: 'pnc.preview.players'; players: number }
  | { type: 'pnc.preview.play'; street: Street }
  | { type: 'pnc.preview.hand'; loop?: boolean }
  | { type: 'pnc.preview.rest'; street?: Street };

window.addEventListener('message', (event: MessageEvent<HostMessage>) => {
  if (event.origin !== location.origin || event.source !== parent || !event.data || typeof event.data !== 'object') return;
  const message = event.data;
  try {
    switch (message.type) {
      case 'pnc.preview.theme': {
        theme = validateTheme(message.theme);
        const next = message.settings ?? {};
        settings = { ...settings,
          ...(typeof next.reducedMotion === 'boolean' ? { reducedMotion: next.reducedMotion } : {}),
          ...(typeof next.speed === 'number' && Number.isFinite(next.speed) ? { speed: Math.min(3, Math.max(0.25, next.speed)) } : {}),
          ...(next.effects && typeof next.effects === 'object' ? { effects: { ...settings.effects, ...next.effects } } : {}),
          enabled: true };
        runtime.configure(theme, settings);
        break;
      }
      case 'pnc.preview.players': stop(); scenario.setPlayers(Number(message.players) || 6); scenario.prepare('turn'); runtime.scan(); break;
      case 'pnc.preview.play': void play(message.street); break;
      case 'pnc.preview.hand': stop(); if (message.loop) void loop(); else void scenario.playHand(); break;
      case 'pnc.preview.rest': rest(message.street); break;
      default: break;
    }
  } catch { /* Ignore malformed host messages. */ }
});

if (embedded) parent.postMessage({ type: 'pnc.preview.ready' }, location.origin);
/** Direct, same-origin control for the studio's embedded preview. */
function configure(nextTheme: Theme, nextSettings: Settings): void {
  theme = nextTheme;
  settings = nextSettings;
  runtime.configure(theme, settings);
}
function setPlayers(count: number): void { stop(); scenario.setPlayers(count); scenario.prepare('turn'); runtime.scan(); }
/** Ask the table companion to act something out; false when there is none or it cannot right now. */
function companion(action: CompanionAction): boolean { return runtime.companionPerform(action); }
/** Where the companion stands, in the frame's pixels; undefined when there is none. */
function companionAt(): { x: number; y: number } | undefined { const debug = runtime.companionDebug(); return debug?.visible ? debug.at : undefined; }
/** The studio's close-up zoom, so the companion renders sharply while enlarged. */
function companionZoom(factor: number): void { runtime.companionZoom(factor); }
Object.assign(globalThis, { __pncReplica: {
  scenario, runtime, cinemaReady: () => Boolean(getCinema()), salon: () => runtime.salonDebug(), salonState: () => salonState, aim: (yaw: number, pitch: number, lean?: number) => runtime.salonAim(yaw, pitch, lean), step: (dt: number, count?: number, show?: boolean) => runtime.salonStep(dt, count, show), hands: () => runtime.salonHands(), get settings() { return settings; }, get theme() { return theme; }, play, hand, tour, loop, stop, rest, configure, setPlayers, companion, companionAt, companionZoom, win,
  onAnimation(listener: AnimationListener | undefined) { animationListener = listener; },
} });
window.addEventListener('pagehide', () => { stop(); runtime.dispose(); }, { once: true });
