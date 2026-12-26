/**
 * Long sessions and every kind of table. Whole hands are played on the replica table, faster than
 * anybody plays them, and after each one the page has to be as it was: no card left hidden, nothing
 * left over the table, no control ever covered, no error, and no memory that keeps growing.
 *
 *   npm run build && node scripts/soak-test.mjs <job> [theme…]
 *
 * Jobs: `tables` (each theme on every kind of table), `memory` (one theme, many hands),
 * `switch` (round and round the themes). `nothing` stands for the table with the extension switched off. They do not depend on each other and can run side by side.
 */
import assert from 'node:assert/strict';
import { bare, replicaBrowser, traces, wear as dress } from './replica-page.mjs';

const [job = 'tables', ...themes] = process.argv.slice(2);
const ALL = ['nothing', 'room-salon', 'room-anime', 'room-puppy', 'room-cat', 'room-chrome', 'room-rain', 'room-breach', 'room-neon', 'room-arcade', 'room-monte-carlo'];
const chosen = ALL.filter((id) => (themes.length ? themes.some((name) => id.includes(name)) : id !== 'nothing'));
assert.ok(chosen.length, `No such theme. There are: ${ALL.join(', ')}`);
/** Window, players and game: small and large, two players and ten, hold'em, four cards each, two boards. */
const TABLES = [
  { name: "10 players, hold'em, laptop", width: 1366, height: 768, query: 'players=10' },
  { name: 'heads up, small window', width: 900, height: 620, query: 'players=2' },
  { name: '6 players, Omaha, two boards, large screen', width: 1920, height: 1080, query: 'players=6&omaha=1&double=1' },
  { name: "8 players, hold'em, two boards, laptop", width: 1366, height: 768, query: 'players=8&double=1' },
  { name: '9 players, Omaha, small window', width: 1024, height: 640, query: 'players=9&omaha=1' },
];

const { open: show, close } = await replicaBrowser();

/** Runs in the page: keeps an eye on it while hands are played. */
function watcher() {
  const seen = { covered: [], waited: {}, layers: 0 }, since = new Map(), root = document.documentElement;
  const readable = (card) => { const style = getComputedStyle(card); return style.visibility !== 'hidden' && Number(style.opacity) > 0.5; };
  setInterval(() => {
    for (const button of document.querySelectorAll('.game-decisions-ctn button')) {
      const box = button.getBoundingClientRect(); if (box.width < 4 || box.height < 4) continue;
      const at = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      if (at && !at.closest('button, .replica-toolbar') && !at.contains(button)) seen.covered.push(`${button.textContent.trim()} is under ${at.tagName}.${at.className}`);
    }
    seen.layers = Math.max(seen.layers, __pncReplica.runtime.surface.querySelectorAll('[data-pnc-preset]').length);
    if (root.hasAttribute('data-pnc-scene')) return;
    const cards = [...document.querySelectorAll('.table-cards .card-container')], now = performance.now();
    for (const card of cards) { if (!since.has(card)) since.set(card, now); else if (since.get(card) && readable(card) && card.classList.contains('flipped')) { const street = cards.length <= 3 ? 'flop' : cards.length === 4 ? 'turn' : 'river'; seen.waited[street] = Math.max(seen.waited[street] ?? 0, Math.round(now - since.get(card))); since.set(card, 0); } }
  }, 50);
  globalThis.__seen = seen;
}
/** What must not be there once a hand is over and has had a moment to settle. */
const leftovers = () => {
  const { runtime } = __pncReplica, found = [];
  const hidden = document.querySelectorAll('[data-pnc-concealed="true"]').length; if (hidden) found.push(`${hidden} cards still hidden`);
  if (runtime.awaiting.size) found.push(`${runtime.awaiting.size} cards still waiting for an effect`);
  if (runtime.coordinator.runs.size) found.push(`${runtime.coordinator.runs.size} effects still running`);
  const layers = runtime.surface.querySelectorAll('[data-pnc-preset]').length; if (layers) found.push(`${layers} effect layers left`);
  return found;
};
const failures = [];
const open = async (table, errors) => { const page = await show(table, errors); await page.evaluate(watcher); return page; };
/** The Salon is drawn by the processor here, at two frames a second: a hand would take minutes. What it looks like is salon-test's business; here only its pen is lifted, and everything else goes on. */
const blind = (page) => page.evaluate(() => { const { salon } = __pncReplica.runtime, { renderer } = salon; renderer.render = () => { renderer.getContext().flush(); }; renderer.shadowMap.autoUpdate = false; });
const wear = async (page, id) => { if (id === 'nothing') return bare(page); await dress(page, id); if (id === 'room-salon') await blind(page); };
const measure = async (page, client) => { await client.send('HeapProfiler.collectGarbage'); await page.waitForTimeout(200); await client.send('HeapProfiler.collectGarbage'); const { metrics } = await client.send('Performance.getMetrics'); const of = (name) => metrics.find((one) => one.name === name).value; return { heap: of('JSHeapUsedSize') / 1e6, nodes: of('Nodes'), listeners: of('JSEventListeners') }; };

if (job === 'tables') {
  for (const id of chosen) for (const table of TABLES) {
    const errors = [], page = await open(table, errors), problems = [];
    try {
      await bare(page); const clean = await traces(page); await wear(page, id);
      const finished = await Promise.race([page.evaluate(() => __pncReplica.scenario.playHand(2.2)), page.waitForTimeout(120000).then(() => 'late', () => 'late')]); assert.equal(finished, true, 'the hand is played to the end within two minutes');
      await page.waitForTimeout(1500); problems.push(...await page.evaluate(leftovers));
      const seen = await page.evaluate(() => __seen); if (seen.covered.length) problems.push(`${seen.covered.length} times a control was covered: ${seen.covered[0]}`);
      await bare(page); await page.waitForTimeout(100); const after = await traces(page); if (after !== clean) problems.push(`switched off, the page is not as it was: ${after}, was ${clean}`);
      problems.push(...errors.map((error) => `error: ${error}`)); console.log(`${problems.length ? 'FAIL' : 'ok  '} ${id}, ${table.name}: board readable after ${JSON.stringify(seen.waited)} ms`);
    } catch (error) { problems.push(String(error).slice(0, 300)); console.log(`FAIL ${id}, ${table.name}`); }
    for (const problem of problems) { console.log(`     ${problem}`); failures.push(`${id}, ${table.name}: ${problem}`); } await page.close();
  }
} else if (job === 'memory') {
  const hands = Number(process.env.HANDS) || 5;
  for (const id of chosen) {
    const errors = [], page = await open({ ...TABLES[0], query: 'players=6' }, errors), client = await page.context().newCDPSession(page); await client.send('Performance.enable'); await wear(page, id);
    const play = (count) => page.evaluate(async (times) => { for (let hand = 0; hand < times; hand++) await __pncReplica.scenario.playHand(4); }, count);
    const settled = async () => { await page.waitForTimeout(1500); return measure(page, client); };
    await play(2); const first = await settled(); await play(hands); const last = await settled(), grown = { heap: (last.heap - first.heap) / hands, nodes: (last.nodes - first.nodes) / hands, listeners: (last.listeners - first.listeners) / hands };
    const left = await page.evaluate(leftovers), bad = [...left, ...errors, ...(grown.heap > 0.25 ? ['memory keeps growing'] : []), ...(grown.nodes > 90 ? ['page nodes keep growing'] : []), ...(grown.listeners > 2 ? ['listeners keep growing'] : [])];
    console.log(`${bad.length ? 'FAIL' : 'ok  '} ${id}: ${first.heap.toFixed(1)} MB, then ${last.heap.toFixed(1)} MB after ${hands} more hands (${(grown.heap * 1000).toFixed(0)} KB, ${grown.nodes.toFixed(1)} nodes, ${grown.listeners.toFixed(1)} listeners a hand)`);
    for (const problem of bad) { console.log(`     ${problem}`); failures.push(`${id}: ${problem}`); } await page.close();
  }
} else if (job === 'switch') {
  const errors = [], page = await open({ ...TABLES[0], query: 'players=6' }, errors), client = await page.context().newCDPSession(page); await client.send('Performance.enable'); await bare(page); const clean = await traces(page);
  const round = async () => { for (const id of chosen) { await wear(page, id); await page.evaluate(() => __pncReplica.play('river')); await page.waitForTimeout(350); } };
  await round(); await bare(page); await page.waitForTimeout(800); const first = await measure(page, client); for (let time = 0; time < 2; time++) await round();
  // Straight from one to the next, before any of them has finished opening.
  await page.evaluate(async (ids) => { const select = document.querySelector('select[aria-label="Room"]'); for (let time = 0; time < 2; time++) for (const id of ids) { select.value = id; select.onchange(); await new Promise((resolve) => setTimeout(resolve, 60)); } }, chosen);
  await bare(page); await page.waitForTimeout(1500); const last = await measure(page, client), after = await traces(page);
  console.log(`After 5 times round ${chosen.length} themes: ${first.heap.toFixed(1)} MB, then ${last.heap.toFixed(1)} MB; ${first.nodes} nodes, then ${last.nodes}; ${first.listeners} listeners, then ${last.listeners}`);
  if (after !== clean) failures.push(`switched off, the page is not as it was: ${after}, was ${clean}`); if (last.heap - first.heap > 6) failures.push('memory keeps growing with every change of theme'); if (last.listeners - first.listeners > 12) failures.push('listeners keep growing with every change of theme');
  failures.push(...errors, ...await page.evaluate(leftovers)); await page.close();
} else throw new Error(`No such job: ${job}`);

await close();
if (failures.length) { console.log(`\n${failures.length} problems:\n${failures.map((one) => `- ${one}`).join('\n')}`); process.exitCode = 1; } else console.log(`\nIn order: ${job}.`);
