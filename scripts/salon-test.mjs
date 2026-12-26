/**
 * The Salon looked at frame by frame: hands never in the deck, cards never through anybody,
 * name plates that keep their peace, people who are away, a board that is never covered.
 * `npm run build` first. Names of checks as arguments run only those.
 */
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const steady = { overlap: 1, page: 1, leap: 6.5, frames: 0 };
/** A head turned as fast as it goes: a plate on its way to the side may brush another for a frame or two. */
const quick = { overlap: 16, page: 16, leap: 60, frames: 8 };
const within = (seen, most, what) => { for (const key of Object.keys(most)) assert.ok(seen[key] <= most[key], `${what}: ${key} ${seen[key]}, at most ${most[key]} (${seen.at})`); };
const plates = (width, height, players, you, open) => ({ width, height, players, you, run: `plates(${open})`, check: ({ swaying, turning }) => { within(swaying, steady, 'Plates while the view sways'); within(turning, quick, 'Plates while the head turns'); } });
const folds = (from, to) => ({ players: 10, you: true, run: `folds(${from},${to})`, check: (found) => {
  assert.equal(found.length, (to - from + 1) * 3); for (const { chair, style, through, high, turned, chips, over } of found) {
    assert.ok(over <= 1, `Cards folded from chair ${chair} (${style}) go round other people's: ${over} mm`);
    assert.ok(chips <= 3, `The hand and the cards of chair ${chair} (${style}) stay out of its chips: ${chips} mm`);
    assert.deepEqual(through, [], `Cards folded from chair ${chair} (${style}) go through nobody`);
    if (style === 'push') assert.ok(turned < 60 && high < 12, `Pushed cards stay flat and do not spin: ${JSON.stringify({ chair, high, turned })}`); else assert.ok(turned > 300 && high > 60, `Thrown cards are picked up and spin: ${JSON.stringify({ chair, high, turned })}`);
  } assert.ok(found.some(({ style }) => style === 'push') && found.some(({ style }) => style === 'throw'), 'Both kinds of fold are used');
} });
const clear = ({ people, found }) => { assert.equal(people, 9, 'everybody there is has been looked at'); for (const [doing, deep] of Object.entries(found)) for (const [who, mm] of Object.entries(deep)) assert.ok(mm <= 3, `Nobody's arm goes through their own chips (${doing}, person/seat ${who}: ${mm} mm)`); };
const everybody = { gone: [], chips: true, named: true };
const CHECKS = {
  deck: { players: 10, you: true, run: 'deck()', check: (worst) => { for (const [name, deep] of Object.entries(worst)) assert.ok(deep <= 3, `The dealer's hands stay out of the deck (${name}: ${deep} mm)`); } },
  'folds-near': folds(0, 3), 'folds-far': folds(4, 6), 'folds-side': folds(7, 9),
  // People lean in by between these two when they sit down (`src/salon/people/crowd.ts`).
  'chips-left': { players: 10, you: true, run: 'chips(0.11, 1)', check: clear }, 'chips-right': { players: 10, you: true, along: 4, run: 'chips(0.05, -1)', check: clear },
  'plates-watching': plates(1440, 776, 10, false, false), 'plates-open': plates(1440, 776, 10, false, true), 'plates-seated': plates(1100, 700, 9, true, true), 'plates-large': plates(1920, 1000, 10, false, false),
  away: { width: 1440, height: 776, players: 9, you: true, run: 'away()', check: (seen) => assert.deepEqual(seen, {
    'two go away': { ...everybody, gone: ['first', 'second'] }, 'a third says so in the middle of a hand': { ...everybody, gone: ['first', 'second'] }, 'and goes when it is over': { ...everybody, gone: ['first', 'second', 'third'] }, 'the first comes back': { ...everybody, gone: ['second', 'third'] },
    'a word that flickers': { ...everybody, gone: ['second', 'third'] }, 'back while still on the way out': { ...everybody, gone: ['second', 'third'] }, 'only offline': { ...everybody, gone: ['second'] },
  }, 'Whoever is away is not at the table, and their chips and name are') },
  results: { width: 1440, height: 776, players: 9, you: true, run: 'results()', check: (seen) => assert.deepEqual(seen, {
    hint: { shown: true, over: 0, held: false, after: true }, showdown: { instant: false, early: false, soon: true, lit: true, figure: true }, after: { acted: [], cards: 0, moving: true, seen: '1' }, alone: { went: ['fold', 'push'], first: true, soon: true, shows: 0, cards: 0, seen: '1' },
  }, 'Who has won shows when the hands are open, folded hands are shown beside a name, and an uncalled winner gives up their cards while the pot comes') },
  // Measured to the last joint of the nearest finger, which is behind the cards.
  grip: { players: 6, you: true, run: 'grip()', check: (found) => { assert.equal(Object.keys(found).length, 6); for (const [when, { left, right, up, down }] of Object.entries(found)) { assert.ok(left <= 65 && right <= 65, `Your cards are in your hands whenever they are off the cloth (${when}: ${left} and ${right} mm away)`); assert.ok(up <= 700 && down <= 450, `They are up and down again quickly (${when}: ${up} and ${down} ms)`); } } },
  board: { players: 10, you: false, run: 'heads(false)', check: ({ covered, looked }) => assert.ok(looked > 100 && !covered, `The board is never covered: ${covered} of ${looked}`) },
  boards: { players: 10, you: false, run: 'heads(true)', check: ({ covered, looked }) => assert.ok(looked > 100 && !covered, `Two boards are never covered: ${covered} of ${looked}`) },
};

const wanted = process.argv.slice(2), names = Object.keys(CHECKS).filter((name) => !wanted.length || wanted.some((one) => name.startsWith(one)));
assert.ok(names.length, `No such check. There are: ${Object.keys(CHECKS).join(', ')}`);
await build({ entryPoints: ['tests/salon-harness.ts'], bundle: true, format: 'esm', target: 'chrome120', outfile: '.test-build/salon-harness.js', logLevel: 'warning' });
const harness = await readFile('.test-build/salon-harness.js');
// The built room is one file of its own; the harness, with the same room in it, is served in its place.
const assets = path.resolve('dist/assets'); let chunk; for (const file of await readdir(assets)) if (file.endsWith('.js') && /export\{[^}]*as createSalon/.test(await readFile(path.join(assets, file), 'utf8'))) chunk = `/dist/assets/${file}`;
assert.ok(chunk, 'The studio is built with the Salon as a part of its own');
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.html': 'text/html', '.json': 'application/json' };
const server = createServer(async (request, response) => {
  try {
    const { pathname } = new URL(request.url, 'http://localhost'); response.setHeader('Content-Type', TYPES[path.extname(pathname)] ?? 'application/octet-stream'); if (pathname === chunk) { response.end(harness); return; }
    const file = path.resolve(decodeURIComponent(pathname).slice(1)); if (!file.startsWith(path.resolve('dist') + path.sep)) { response.writeHead(403).end(); return; } response.end(await readFile(file));
  } catch { response.writeHead(404).end(); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function look(name) {
  const { width = 384, height = 216, players, you, along = 0, run, check } = CHECKS[name], profile = await mkdtemp(path.join(tmpdir(), 'pnc-salon-')), began = Date.now();
  const chrome = spawn(process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--remote-debugging-pipe', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-breakpad', 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  const pending = new Map(), errors = []; let id = 0, buffer = '', session;
  const call = (method, params = {}) => new Promise((resolve, reject) => { const key = ++id; pending.set(key, { resolve, reject }); chrome.stdio[3].write(`${JSON.stringify({ id: key, method, params, ...(session ? { sessionId: session } : {}) })}\0`); });
  chrome.stdio[4].on('data', (data) => { buffer += data; for (let end; (end = buffer.indexOf('\0')) >= 0;) { const message = JSON.parse(buffer.slice(0, end)); buffer = buffer.slice(end + 1); const entry = pending.get(message.id); pending.delete(message.id); if (message.error) entry?.reject(new Error(JSON.stringify(message.error))); else entry?.resolve(message.result); if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text); } });
  chrome.once('exit', () => { for (const { reject } of pending.values()) reject(new Error('Chrome is gone')); pending.clear(); }); const late = setTimeout(() => chrome.kill('SIGKILL'), 420000);
  const evaluate = async (expression) => { const { result, exceptionDetails } = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text); return result.value; };
  const until = async (expression) => { for (const deadline = Date.now() + 60000; Date.now() < deadline; await sleep(100)) if (await evaluate(expression)) return; throw new Error(`Timed out: ${expression} ${errors.join('\n')}`); };
  try {
    const { targetId } = await call('Target.createTarget', { url: 'about:blank' }); ({ sessionId: session } = await call('Target.attachToTarget', { targetId, flatten: true })); await call('Runtime.enable'); await call('Page.enable');
    await call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] }); await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await call('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/dist/preview.html?quality=low&chrome=1&players=${players}` }); await until('!!globalThis.__pncReplica');
    await evaluate(`(()=>{const R=__pncReplica,bar=document.createElement('style');bar.textContent='.replica-toolbar,.replica-label{visibility:hidden}';document.head.append(bar);R.scenario.stop();if(!${you})for(const seat of R.scenario.state.seats)seat.you=false;const others=R.scenario.state.seats.filter(seat=>!seat.you),names=others.map(seat=>seat.name);others.forEach((seat,i)=>{seat.name=names[(i+${along})%names.length];});R.scenario.render();const pick=document.querySelector('select');pick.value='room-salon';pick.dispatchEvent(new Event('change'));})()`);
    await until('!!__pncReplica.salon()?.ready&&!!globalThis.__roomChecks'); await evaluate('__pncReplica.step(1/60,2,false)');
    const seen = await evaluate(`__roomChecks.${run}`); console.log(`${name} (${Math.round((Date.now() - began) / 1000)} s):`, JSON.stringify(seen)); check(seen); assert.deepEqual(errors, [], 'No errors on the page');
  } finally { clearTimeout(late); chrome.kill('SIGTERM'); await sleep(300); await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {}); }
}
const left = [...names], wrong = [];
await Promise.all(Array.from({ length: Number(process.env.AT_ONCE ?? 3) }, async () => { for (let name; (name = left.shift());) await look(name).catch((error) => { wrong.push(name); console.error(`${name} failed: ${error.message}`); }); }));
server.close(); console.log(wrong.length ? `Failed: ${wrong.join(', ')}` : `The Salon is in order: ${names.length} checks passed.`); process.exitCode = wrong.length ? 1 : 0;
