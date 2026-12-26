import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { carries } from '../src/animation/core/scroll';
import { Timeline } from '../src/animation/core/timeline';
import { Show } from '../src/salon/game/show';
import { TOGGLE, watchPower } from '../src/background/power';
import { openStudio } from '../src/background/studio';
import { landscapeTableUrl, portraitTableUrl } from '../src/skin/table-art';
import { fingerprint, loadLibrary, saveLibrary } from '../src/storage/library';
import { builtInThemes, createDefaultLibrary } from '../src/themes/defaults';
import { validateLibrary } from '../src/themes/schema';

test('only what carries the table with it counts as the table moving', () => {
  const { JSDOM } = createRequire(import.meta.url)('jsdom'), { window } = new JSDOM('<main><div id="table"><i id="card"></i></div></main><aside id="chat"><p></p></aside>'), { document } = window;
  const table = document.getElementById('table'), scrolled = (target: EventTarget): boolean => { let result = false; const hear = (event: Event): void => { result = carries(event, table); }; window.addEventListener('scroll', hear, true); target.dispatchEvent(new window.Event('scroll')); window.removeEventListener('scroll', hear, true); return result; };
  assert.equal(scrolled(document.getElementById('chat')), false); assert.equal(scrolled(document.querySelector('main')), true); assert.equal(scrolled(document), true); assert.equal(scrolled(document.documentElement), true);
  assert.equal(carries(undefined, table), true); assert.equal(carries({ type: 'resize', target: window } as unknown as Event, table), true);
});

test('an effect that is hurried plays to its own end, only sooner', () => {
  const before = { raf: globalThis.requestAnimationFrame, caf: globalThis.cancelAnimationFrame, now: performance.now }; let now = 1000, next: ((at: number) => void) | undefined;
  Object.assign(globalThis, { requestAnimationFrame: (callback: (at: number) => void) => { next = callback; return 1; }, cancelAnimationFrame: () => { next = undefined; } }); performance.now = () => now;
  const to = (ms: number): void => { now += ms; const run = next; next = undefined; run?.(now); };
  try {
    const seen: number[] = []; let ended = 0; const line = new Timeline([{ start: 0, end: 1, update: (progress) => seen.push(progress) }], { duration: 2000, onEnd: () => { ended++; }, onError: (error) => { throw error; } });
    line.start(); to(500); assert.equal(line.progress, 0.25); line.hurry(150); to(75); assert.ok(Math.abs(line.progress - 0.625) < 1e-9, String(line.progress)); line.pause(); now += 5000; line.start(); assert.ok(Math.abs(line.progress - 0.625) < 1e-9);
    line.hurry(4000); to(80); assert.equal(line.progress, 1, 'and never slows down again'); assert.equal(ended, 1); assert.ok(seen.every((value, index) => index === 0 || value >= seen[index - 1]!));
  } finally { Object.assign(globalThis, { requestAnimationFrame: before.raf, cancelAnimationFrame: before.caf }); performance.now = before.now; }
});

test('the room hurries what it is acting out, and takes its time again after that', () => {
  const show = new Show(); show.hurry(); assert.equal(show.speed, 1, 'nothing to hurry'); let done = 0; show.add(0, 2, () => {}, () => { done++; }); show.hurry(); assert.ok(show.speed > 3); show.tick(0.7); assert.equal(done, 1); show.add(0, 2, () => {}); assert.equal(show.speed, 1);
});

test('a library is the same library whatever order storage gives it back in', () => {
  const library = createDefaultLibrary(), turned = (value: unknown): unknown => (Array.isArray(value) ? value.map(turned) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).reverse().map(([key, part]) => [key, turned(part)])) : value);
  assert.notEqual(JSON.stringify(turned(library)), JSON.stringify(library)); assert.equal(fingerprint(turned(library)), fingerprint(library)); assert.equal(fingerprint(validateLibrary(turned(library))), fingerprint(library));
  library.settings.enabled = false; assert.notEqual(fingerprint(library), fingerprint(createDefaultLibrary()));
});

test('an emblem on the felt is its shape, not a blob: art one unit wide gets no outline one unit wide', () => {
  for (const emblem of ['spade', 'crown', 'laurel', 'paw', 'blossom', 'bolt', 'coin', 'sigil', 'chip', 'yarn'] as const) for (const url of [landscapeTableUrl, portraitTableUrl]) {
    const art = decodeURIComponent(url({ ...builtInThemes[0]!.table, emblem }));
    for (const [group] of art.matchAll(/<g transform="[^"]*scale\((?:5\d|6\d)\)"[^>]*>/g)) assert.match(group, /stroke="none"|stroke-width="\.0\d"/, `${emblem}: ${group}`);
  }
});

/** Chrome, as far as the background worker needs it. */
function fakeChrome(open: { documentUrl: string; tabId: number; windowId: number }[] = []) {
  const store: Record<string, unknown> = {}, changed = new Set<(changes: Record<string, { newValue?: unknown }>, area: string) => void>(), did: string[] = [], commands: ((name: string) => void)[] = [];
  const chrome = {
    runtime: { id: 'fixture', getURL: (file: string) => `chrome-extension://fixture/${file}`, getContexts: async () => open },
    action: { setBadgeText: async ({ text }: { text: string }) => { did.push(`badge ${text || 'none'}`); }, setBadgeBackgroundColor: async () => {} },
    commands: { onCommand: { addListener: (listener: (name: string) => void) => { commands.push(listener); } } },
    tabs: { create: async ({ url }: { url: string }) => { did.push(`new ${url}`); }, update: async (id: number) => { did.push(`tab ${id}`); } }, windows: { update: async (id: number) => { did.push(`window ${id}`); } },
    storage: { local: { get: async (key: string) => ({ [key]: store[key] }), set: async (items: Record<string, unknown>) => { Object.assign(store, items); for (const hear of changed) hear(Object.fromEntries(Object.entries(items).map(([key, newValue]) => [key, { newValue }])), 'local'); } }, onChanged: { addListener: (hear: never) => { changed.add(hear); }, removeListener: (hear: never) => { changed.delete(hear); } } },
  };
  return { chrome, did, press: (name: string) => { for (const hear of commands) hear(name); } };
}
const moment = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 30));

test('one key goes to PokerNow’s own table and back, changes nothing else, and the icon says so', async () => {
  const { chrome, did, press } = fakeChrome(), before = (globalThis as { chrome?: unknown }).chrome; Object.assign(globalThis, { chrome });
  try {
    const library = await loadLibrary(); library.settings.activeThemeId = 'room-rain'; await saveLibrary(library);
    watchPower(); await moment(); press(TOGGLE); await moment(); assert.equal(did.at(-1), 'badge off'); const off = await loadLibrary(); assert.equal(off.settings.enabled, false); assert.equal(off.settings.activeThemeId, 'room-rain');
    press('something-else'); await moment(); assert.equal((await loadLibrary()).settings.enabled, false); press(TOGGLE); await moment(); assert.equal(did.at(-1), 'badge none'); assert.deepEqual((await loadLibrary()).settings, library.settings);
  } finally { Object.assign(globalThis, { chrome: before }); }
});

test('the studio has one tab: it is gone back to, and opened only when there is none', async () => {
  const before = (globalThis as { chrome?: unknown }).chrome;
  try {
    const none = fakeChrome([{ documentUrl: 'chrome-extension://fixture/preview.html', tabId: 3, windowId: 1 }]); Object.assign(globalThis, { chrome: none.chrome }); await openStudio(); assert.deepEqual(none.did, ['new chrome-extension://fixture/index.html']);
    const one = fakeChrome([{ documentUrl: 'chrome-extension://fixture/index.html#report', tabId: 7, windowId: 2 }]); Object.assign(globalThis, { chrome: one.chrome }); await openStudio(); assert.deepEqual(one.did, ['tab 7', 'window 2']);
  } finally { Object.assign(globalThis, { chrome: before }); }
});
