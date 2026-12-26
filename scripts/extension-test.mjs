/**
 * The built extension, installed in a real Chromium, on a page served at a PokerNow address.
 * Nothing leaves this machine: every request to pokernow.com is answered here with the replica table,
 * under a strict content security policy, so anything the site could block is found here first.
 *
 *   npm run build && npm run test:extension
 */
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const { chromium } = createRequire(import.meta.url)('playwright');
const out = path.resolve('.test-build/extension'), dist = path.resolve('dist');
await mkdir(out, { recursive: true }); await mkdir('artifacts', { recursive: true });
await Promise.all([
  build({ entryPoints: ['tests/extension-harness.ts'], bundle: true, format: 'iife', target: 'chrome120', outfile: `${out}/page.js`, loader: { '.woff2': 'dataurl' }, logLevel: 'error' }),
  build({ entryPoints: ['src/themes/defaults.ts'], bundle: true, format: 'esm', platform: 'node', outfile: `${out}/defaults.mjs`, logLevel: 'error' }),
]);
const { createDefaultLibrary } = await import(pathToFileURL(`${out}/defaults.mjs`).href);
const library = (id) => { const value = createDefaultLibrary(); value.settings.activeThemeId = id; return value; };
const KEY = 'pokernow-customizer.library.v1';

const files = { '/page.js': ['text/javascript', await readFile(`${out}/page.js`)], '/page.css': ['text/css', await readFile(`${out}/page.css`)] };
const outside = [], reports = [];
/** A clean browser with the extension installed, and every request to pokernow.com answered here. */
async function browser(graphics) {
const profile = await mkdtemp(path.join(tmpdir(), 'pnc-extension-'));
const context = await chromium.launchPersistentContext(profile, {
  channel: 'chromium', headless: true, viewport: { width: 1280, height: 720 },
  args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`, ...graphics],
});
await context.route(/^https?:/, (route) => {
  const url = new URL(route.request().url());
  if (url.href.startsWith('https://github.com/Hemosoo/mypokernow/issues/new?')) { reports.push(url); return route.fulfill({ contentType: 'text/html', body: '<title>The form</title>' }); }
  if (!/(^|\.)pokernow\.com$/.test(url.hostname)) { outside.push(url.href); return route.abort(); }
  const file = files[url.pathname];
  if (file) return route.fulfill({ contentType: file[0], body: file[1] });
  if (!url.pathname.startsWith('/games/')) return route.fulfill({ status: 404, body: '' });
  return route.fulfill({ contentType: 'text/html', headers: { 'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; connect-src 'self'; font-src 'self'" },
    body: '<!doctype html><html><head><meta charset="utf-8"><title>Table</title><link rel="stylesheet" href="/page.css"></head><body><div id="main-container"></div><script src="/page.js"></script></body></html>' });
});
const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker', { timeout: 15000 });
// Newly added, it opens its studio by itself, once.
const studios = () => context.pages().filter((page) => /^chrome-extension:.*index\.html$/.test(page.url())); for (const until = Date.now() + 8000; !studios().length && Date.now() < until;) await new Promise((resolve) => setTimeout(resolve, 100));
assert.equal(studios().length, 1, 'the studio opens when the extension is installed'); assert.match(await studios()[0].locator('.welcome').innerText({ timeout: 10000 }), /unofficial[^]*Not affiliated/i); await studios()[0].close();
return { context, worker, store: (id) => worker.evaluate(async ([key, value]) => { await chrome.storage.local.set({ [key]: value }); }, [KEY, library(id)]), close: async () => { await context.close(); await rm(profile, { recursive: true, force: true }); } };
}

// A computer without 3D graphics: the flat table stays, says why, and stops saying so on another theme.
{
  const { context, store, close } = await browser(['--disable-3d-apis']);
  try {
    await store('room-salon'); const page = await context.newPage(); await page.goto('https://www.pokernow.com/games/test');
    await page.waitForSelector('[data-pnc-notice]', { state: 'attached', timeout: 20000 }); await page.screenshot({ path: 'artifacts/extension-flat.png' });
    assert.deepEqual(await page.evaluate(() => ({ scene: document.documentElement.hasAttribute('data-pnc-scene'), skin: document.documentElement.getAttribute('data-pnc-skin'), clicks: getComputedStyle(document.querySelector('[data-pnc-notice]')).pointerEvents })), { scene: false, skin: 'on', clicks: 'none' });
    // An error of ours that nothing catches, thrown where the content script lives; and the same from the page, which is not ours to keep.
    const protocol = await context.newCDPSession(page), worlds = []; protocol.on('Runtime.executionContextCreated', ({ context: world }) => worlds.push(world)); await protocol.send('Runtime.enable');
    const own = worlds.find((world) => world.origin.startsWith('chrome-extension://')); assert.ok(own, 'the content script has its own world');
    for (const [contextId, name] of [[own.id, `${own.origin}/content.js`], [worlds.find((world) => world.auxData?.isDefault).id, 'https://www.pokernow.com/page.js']])
      await protocol.send('Runtime.evaluate', { contextId, expression: `setTimeout(() => { throw new Error('thrown at ${name.includes('pokernow') ? 'the site' : 'our own'}'); }); Promise.reject(new Error('rejected at ${name.includes('pokernow') ? 'the site' : 'our own'}')); 0\n//# sourceURL=${name}` });
    // Notes are written half a second after the first problem, and then eight seconds apart: on a busy computer these two can fall into the second lot.
    const notes = await context.newPage(); await notes.goto(`${own.origin}/index.html`); for (const until = Date.now() + 20000; ;) { if (await notes.evaluate(async () => JSON.stringify(await chrome.storage.local.get()).includes('rejected at our own'))) break; assert.ok(Date.now() < until, 'errors of ours are written down'); await notes.waitForTimeout(200); } await notes.close();
    // The report says all of it, to someone who opens the studio at its report window.
    const studio = await context.newPage(); await studio.goto(`${own.origin}/index.html#report`); await studio.click('text=See exactly what is included', { timeout: 10000 });
    await studio.waitForFunction(() => document.querySelector('.report-dialog pre')?.textContent.includes('Graphics'), null, { timeout: 10000 });
    const details = await studio.textContent('.report-dialog pre'); console.log(details);
    assert.match(details, /Theme: The Salon/); assert.match(details, /PokerNow tab: ready; tables 1, seats 6/); assert.match(details, /no 3D graphics in this browser/); assert.match(details, /The Salon could not open\. .*WebGL/);
    assert.match(details, /Not caught Error: thrown at our own/); assert.match(details, /Not caught Error: rejected at our own/); assert.doesNotMatch(details, /the site|games\/test/); await studio.close();
    console.log('What went wrong is in the report, and only what is ours.');
    await store('room-monte-carlo'); await page.waitForSelector('[data-pnc-notice]', { state: 'detached', timeout: 8000 });
    console.log('Without 3D graphics the flat table stays and says why.');
  } finally { await close(); }
}

const { context, worker, store, close } = await browser(['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']);
const problems = [];
try {
  const saved = () => worker.evaluate(async () => (await chrome.storage.local.get('pnc.salon'))['pnc.salon']);
  await worker.evaluate(() => chrome.storage.local.set({ 'pnc.salon': { quality: 'low' } }));
  await store('room-salon');

  const page = await context.newPage();
  page.on('pageerror', (error) => problems.push(`page: ${error.message}`));
  // The replica's own stylesheet draws its suits as data: images, which this policy refuses; those are the page's, not ours.
  const pageOwn = /^Loading the image 'data:image\/svg\+xml[^']*'http:\/\/www\.w3\.org\/2000\/svg' viewBox='0 0 100 100' fill='%23(dc3132|2d2d2d)'/;
  page.on('console', (message) => { if (pageOwn.test(message.text())) return; if (message.type() === 'error' || /content security policy/i.test(message.text())) problems.push(`console: ${message.text().slice(0, 300)}`); });
  await page.goto('https://www.pokernow.com/games/test');
  const scene = (value) => page.waitForFunction((wanted) => document.documentElement.getAttribute('data-pnc-scene') === wanted, value, { timeout: 50000 });
  await scene('salon'); await page.waitForTimeout(3500);
  await page.screenshot({ path: 'artifacts/extension-salon.png' });
  assert.deepEqual(await page.evaluate(() => { const d = document.scrollingElement; return [d.scrollWidth - d.clientWidth, d.scrollHeight - d.clientHeight]; }), [0, 0], 'the page has nothing to scroll to');
  console.log('The room opened on a PokerNow address, under a strict content policy.');

  // PokerNow's own buttons are still the ones being pressed.
  await page.evaluate(() => { const { scenario } = __table; scenario.stop(); scenario.state.seats[0].deciding = true; scenario.state.decisions = { attention: true, buttons: [{ label: 'Call 60', kind: 'call', color: 'green' }, { label: 'Raise', kind: 'raise', color: 'green' }, { label: 'Fold', kind: 'fold', color: 'red' }] }; scenario.render(); });
  for (const label of ['Call 60', 'Raise', 'Fold']) {
    const box = await page.locator('button', { hasText: label }).first().boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  }
  assert.deepEqual(await page.evaluate(() => __table.pressed), ['Call 60', 'Raise', 'Fold'], 'every real button takes its own click');
  console.log('Call, Raise and Fold are PokerNow\'s own buttons and take the click.');

  // Your cards answer the cursor, but not through a window PokerNow has opened on top of them.
  const over = async () => { await page.mouse.move(20, 300); await page.mouse.move(650, 550, { steps: 3 }); return page.evaluate(() => document.documentElement.hasAttribute('data-pnc-salon-hover')); };
  assert.equal(await over(), true, 'the cursor finds your cards');
  await page.evaluate(() => { const panel = document.createElement('div'); panel.id = 'site-window'; panel.style.cssText = 'position:fixed;inset:120px 200px;z-index:50;background:#222'; panel.innerHTML = '<p>Ledger</p>'; document.body.append(panel); });
  assert.equal(await over(), false, 'a window over the table is not the room');
  await page.evaluate(() => { document.getElementById('site-window').style.background = 'none'; });
  assert.equal(await over(), true, 'an empty container over the table does not block it');
  await page.evaluate(() => document.getElementById('site-window').remove());
  console.log('PokerNow\'s own windows keep the mouse to themselves.');

  // Mute, in the room's own small menu; the choice is kept by the extension.
  const menu = await page.locator('[data-pnc-overlay="salon-menu"]').boundingBox();
  assert.ok(menu, 'the room has its own controls');
  await page.mouse.move(menu.x + menu.width / 2, menu.y + menu.height / 2); await page.mouse.click(menu.x + menu.width * 0.25, menu.y + menu.height / 2);
  const deadline = Date.now() + 6000; while (Date.now() < deadline && !(await saved())?.muted) await page.waitForTimeout(150);
  assert.equal((await saved())?.muted, true, 'mute is remembered'); assert.equal((await saved())?.quality, 'low');
  console.log('Mute is saved with the extension.');

  // Graphics quality, by keyboard from the room's own panel: remembered, and the room reopens exactly once.
  await page.mouse.click(menu.x + menu.width * 0.75, menu.y + menu.height / 2); for (let i = 0; i < 3; i++) await page.keyboard.press('Tab');
  await page.keyboard.press('ArrowDown'); // The next one up from low.
  const until = Date.now() + 6000; while (Date.now() < until && (await saved())?.quality === 'low') await page.waitForTimeout(150);
  assert.equal((await saved())?.quality, 'medium', 'the choice of graphics is remembered');
  await page.waitForTimeout(300); await scene('salon');
  assert.deepEqual(await page.evaluate(() => ['salon', 'salon-menu'].map((name) => document.querySelectorAll(`[data-pnc-overlay="${name}"]`).length)), [1, 1], 'one room, one menu');
  console.log('A change of graphics is saved and reopens the room.');

  // From the room's own menu to a filled-in form: the studio opens at the report, and only the last button leaves for GitHub.
  const bar = await page.locator('[data-pnc-overlay="salon-menu"]').boundingBox();
  await page.mouse.move(bar.x + bar.width / 2, bar.y + 10); await page.mouse.click(bar.x + bar.width / 2 + 20, bar.y + 17); await page.waitForTimeout(200);
  const panel = await page.locator('[data-pnc-overlay="salon-menu"]').boundingBox(); assert.ok(panel.height > 200, 'the panel is open'); await page.screenshot({ path: 'artifacts/extension-salon-menu.png' });
  const [studio] = await Promise.all([context.waitForEvent('page', { timeout: 10000 }), page.mouse.click(panel.x + panel.width / 2, panel.y + panel.height - 27)]);
  await studio.waitForSelector('.report-dialog textarea'); assert.match(studio.url(), /^chrome-extension:\/\/[a-z]+\/index\.html$/);
  await studio.waitForFunction(() => document.querySelector('.report-dialog pre')?.textContent.includes('Graphics'));
  assert.equal(await studio.locator('.report-hint').count(), 0, 'a table that works needs no advice');
  await studio.fill('.report-dialog textarea', 'The dealer waves at nobody'); await studio.screenshot({ path: 'artifacts/extension-report.png' }); assert.equal(reports.length, 0, 'nothing leaves before the button');
  const [form] = await Promise.all([context.waitForEvent('page', { timeout: 10000 }), studio.click('.report-dialog a.primary-button')]); await form.waitForLoadState();
  const report = Object.fromEntries(reports[0].searchParams); assert.equal(reports.length, 1); assert.equal(report.what, 'The dealer waves at nobody'); assert.match(report.details, /Theme: The Salon[^]*The Salon: graphics medium, sound muted[^]*PokerNow tab: ready; tables 1/);
  assert.match(await studio.textContent('.report-dialog'), /Nothing is sent until you do/); await form.close();
  console.log('The room\'s menu opens a report, filled in, that is sent only from GitHub.');

  // The studio's Room page and the room on PokerNow are one set of settings: a change made there is seen at the table at once.
  const hinted = () => page.evaluate(() => { const host = document.querySelector('[data-pnc-overlay="salon-hint"]'), at = /translate\((-?\d+)px, ?(-?\d+)px\)/.exec(host?.style.transform ?? ''); return Boolean(at) && document.elementFromPoint(Number(at[1]) + 40, Number(at[2]) + 16) === host; });
  const hint = async (wanted) => { await page.bringToFront(); for (const end = Date.now() + 15000; Date.now() < end && await hinted() !== wanted;) await page.waitForTimeout(200); return hinted(); };
  assert.equal(await hint(true), true, 'the hint is beside your cards'); await studio.bringToFront();
  await studio.click('.report-dialog [aria-label="Close"]'); const start = studio.locator('.welcome-choice', { hasText: 'Customize everything' }); if (await start.count()) await start.click();
  assert.deepEqual(await studio.locator('.rail-main .rail-item').allInnerTexts(), ['Discover', 'Themes', 'Room']); await studio.click('.rail-item:has-text("Room")');
  // The very first thing the page shows is what is saved, never the defaults for a moment.
  assert.equal(await studio.getAttribute('.room-page [aria-label="Sound"]', 'aria-checked'), 'false', 'muted at the table, so muted here');
  await studio.click('.room-page [aria-label="Hold to see your cards hint"]'); await studio.close();
  assert.equal(await hint(false), false, 'put away from the studio, it leaves the table'); assert.equal((await saved())?.hint, false); assert.equal((await saved())?.quality, 'medium', 'and nothing else changed');
  console.log('The studio\'s Room page changes the room on PokerNow at once.');

  // Another theme, live: the room leaves nothing behind and the flat table is back.
  await store('room-classic'); await page.waitForFunction(() => !document.documentElement.hasAttribute('data-pnc-scene'), null, { timeout: 15000 }); await page.waitForTimeout(400);
  const left = await page.evaluate(() => ({ overlays: document.querySelectorAll('[data-pnc-overlay^=salon],[data-pnc-salon-control]').length, styles: document.querySelectorAll('style[data-pnc-owned=salon]').length, clip: getComputedStyle(document.querySelector('.table')).clipPath }));
  assert.deepEqual(left, { overlays: 0, styles: 0, clip: 'none' });
  await store('room-salon'); await scene('salon');
  console.log('Switched away and back without a reload.');

  // Back to PokerNow's own table, from the room's menu: at once, all of it, and remembered. The theme is still there to come back to.
  const kept = () => worker.evaluate(async (key) => (await chrome.storage.local.get(key))[key].settings, KEY), badge = () => worker.evaluate(() => chrome.action.getBadgeText({}));
  await page.waitForTimeout(500); const top = await page.locator('[data-pnc-overlay="salon-menu"]').boundingBox(); await page.mouse.move(top.x + top.width / 2, top.y + 10); await page.mouse.click(top.x + top.width / 2 + 20, top.y + 17); await page.waitForTimeout(250);
  const sheet = await page.locator('[data-pnc-overlay="salon-menu"]').boundingBox(); await page.screenshot({ path: 'artifacts/extension-original.png' }); await page.mouse.click(sheet.x + sheet.width / 2, sheet.y + sheet.height - 62);
  await page.waitForFunction(() => !document.documentElement.hasAttribute('data-pnc-skin') && !document.documentElement.hasAttribute('data-pnc-scene'), null, { timeout: 8000 }); assert.equal((await kept()).enabled, false); assert.equal((await kept()).activeThemeId, 'room-salon'); assert.equal(await badge(), 'off');
  await page.waitForTimeout(500); assert.deepEqual(await page.evaluate(() => [document.querySelectorAll('style[data-pnc-owned]').length, document.querySelectorAll('canvas').length, getComputedStyle(document.querySelector('.table')).clipPath]), [0, 0, 'none']); await page.screenshot({ path: 'artifacts/extension-off.png' });
  await store('room-salon'); await scene('salon'); assert.equal(await badge(), '');
  console.log('One button shows PokerNow\'s own table, and the theme comes back.');

  assert.deepEqual(outside, [], 'the extension asks nothing of any other site');
  assert.deepEqual(problems, []);
  console.log('Extension checks passed; screenshot artifacts/extension-salon.png');
} finally {
  if (problems.length) console.log(problems.join('\n'));
  await close();
}
