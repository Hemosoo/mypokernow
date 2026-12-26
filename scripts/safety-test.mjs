/**
 * A theme must never get in the way of the game: what happens when chat scrolls, when you reach for a
 * button, when PokerNow changes its page, when our own code fails, and when you want the original back.
 *
 *   npm run build && node scripts/safety-test.mjs [check…]
 */
import assert from 'node:assert/strict';
import { bare, replicaBrowser, traces, wear } from './replica-page.mjs';

const { open, close } = await replicaBrowser();
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** Play one street and say how its effect went: when it began, how long it took, how far it got. */
const street = (page, name, during = '') => page.evaluate(async ([street, during]) => {
  const at = performance.now(); let run; __pncReplica.onAnimation((handle, event) => { if (run || !event.type.toLowerCase().includes(street)) return; run = { began: Math.round(performance.now() - at) }; handle.finished.then(() => { run.took = Math.round(performance.now() - at - run.began); run.reached = handle.progress; }); });
  await __pncReplica.play(street); if (during) await (0, eval)(`(${during})`)(); await new Promise((resolve) => setTimeout(resolve, 3400)); __pncReplica.onAnimation(undefined); return run ?? 'nothing played';
}, [name, during]);
const CHECKS = {
  /** PokerNow's chat scrolls by itself with every message. That is nothing to do with the table. */
  async chat() {
    const page = await open({}); await wear(page, 'room-rain'); await wait(500);
    await page.evaluate(() => { const chat = document.createElement('div'); chat.style.cssText = 'position:fixed;right:0;bottom:0;width:200px;height:120px;overflow:auto'; document.body.append(chat); setInterval(() => { const line = document.createElement('p'); line.textContent = 'Maya: nice hand'; chat.append(line); chat.scrollTop = chat.scrollHeight; }, 250); });
    for (const name of ['flop', 'turn', 'river']) { const run = await street(page, name); assert.ok(run.took > 1200 && run.reached === 1, `The ${name} is shown to its end while the chat scrolls: ${JSON.stringify(run)}`); }
    // The table itself scrolling is another matter: nothing may be left hanging where the cards were.
    const moved = await street(page, 'river', `async () => { const box = document.getElementById('main-container').parentElement; await new Promise((done) => setTimeout(done, 500)); document.dispatchEvent(new Event('scroll')); }`);
    assert.ok(moved.took < 1200, `When the table moves, an effect gives way: ${JSON.stringify(moved)}`); await page.close();
  },
  /** On your turn, going for a button ends what is playing. A pointer that only rests there does not. */
  async reach() {
    const page = await open({}); await wear(page, 'room-rain'); await wait(500);
    await page.evaluate(() => { const { scenario } = __pncReplica, prepare = scenario.prepare.bind(scenario); scenario.prepare = (street) => { prepare(street); scenario.state.seats[0].deciding = true; scenario.state.decisions = { attention: true, buttons: [{ label: 'Call 60', kind: 'call', color: 'green' }, { label: 'Fold', kind: 'fold', color: 'red' }] }; scenario.render(); }; __pncReplica.rest('river'); });
    const box = await page.locator('.game-decisions-ctn button').first().boundingBox(), x = box.x + box.width / 2, y = box.y + box.height / 2;
    const play = async (act) => { const run = street(page, 'river'); await wait(900); await act(); return run; };
    await page.mouse.move(x, y); const rested = await play(async () => { await page.mouse.move(x + 3, y + 2); await page.mouse.move(x, y); }); assert.ok(rested.took > 1300, `A pointer resting on a button changes nothing: ${JSON.stringify(rested)}`);
    await page.mouse.move(300, 200); const reached = await play(() => page.mouse.move(x, y, { steps: 6 })); assert.ok(reached.took < 1100 && reached.reached === 1, `Reaching for a button brings the card at once: ${JSON.stringify(reached)}`);
    const pressed = await play(() => page.keyboard.press('c')); assert.ok(pressed.took < 1100 && pressed.reached === 1, `So does a key: ${JSON.stringify(pressed)}`);
    assert.equal(await page.evaluate(() => document.querySelectorAll('[data-pnc-concealed="true"]').length), 0); await page.close();
  },
  /** A window PokerNow opens over the table stays in front, and what plays behind it is not drawn over it. */
  async window() {
    const page = await open({}); await wear(page, 'room-rain'); await wait(500); const seen = () => page.evaluate(() => getComputedStyle(__pncReplica.runtime.host).opacity);
    const show = `async () => { const over = document.createElement('div'); over.id = 'ledger'; over.style.cssText = 'position:fixed;inset:0;z-index:100;background:rgba(0,0,0,.7)'; document.body.append(over); }`;
    const run = await street(page, 'river', `async () => { await new Promise((done) => setTimeout(done, 700)); await (${show})(); }`); assert.ok(run.took < 1100, `What is playing makes way for the window: ${JSON.stringify(run)}`);
    assert.equal(await seen(), '0'); assert.equal(await street(page, 'turn'), 'nothing played', 'nothing is acted out behind it'); assert.equal(await page.evaluate(() => document.querySelectorAll('[data-pnc-concealed="true"]').length), 0);
    await page.evaluate(() => { document.getElementById('ledger').style.background = 'none'; }); const under = await street(page, 'river'); assert.ok(under.took > 1200, `A layer that shows nothing is not a window: ${JSON.stringify(under)}`); assert.equal(await seen(), '1'); await page.close();
  },
  /** PokerNow's name, its offers and its notices are never moved, faded, recoloured or covered, by any theme. */
  async branding() {
    const page = await open({ query: 'players=6&chrome=1' }); await bare(page); await wait(200);
    const look = () => page.evaluate(() => [...document.querySelectorAll('.replica-chrome, .replica-chrome *:not(svg *)')].map((element) => { const { x, y, width, height } = element.getBoundingClientRect(), style = getComputedStyle(element); return [element.className, element.textContent.trim().slice(0, 20), Math.round(x), Math.round(y), Math.round(width), Math.round(height), style.opacity, style.visibility, style.display, style.color, style.backgroundColor, style.clipPath, style.filter].join('|'); }));
    const plain = await look(); assert.ok(plain.length > 10 && plain.some((one) => /POKER NOW/.test(one)));
    for (const id of await page.evaluate(() => [...document.querySelector('select[aria-label="Room"]').options].map(({ value }) => value))) { await wear(page, id); await wait(300); assert.deepEqual(await look(), plain, `${id} leaves everything of PokerNow's around the table as it is`); }
    await page.close();
  },
  /** PokerNow changes its page: the theme steps back, and returns when the table can be read again. */
  async changed() {
    const pages = await Promise.all(['room-rain', 'room-salon'].map(async (id) => { const page = await open({}); await bare(page); const clean = await traces(page); await wear(page, id); return { id, page, clean }; }));
    await Promise.all(pages.map(async ({ id, page, clean }) => {
      await page.evaluate(() => { __pncReplica.stop(); const was = []; for (const seat of document.querySelectorAll('.table-player,.table-player-seat')) { was.push([seat, seat.className]); seat.className = 'seat-of-another-kind'; } globalThis.__undo = () => { for (const [seat, name] of was) seat.className = name; }; });
      await wait(4000); assert.notEqual(await traces(page), clean, `${id} is not taken off for a moment's trouble`);
      // It takes 15 seconds. Without a graphics card a frame of the Salon lasts about a second, and the countdown waits its turn between them.
      await page.waitForFunction(() => !document.documentElement.hasAttribute('data-pnc-skin'), null, { timeout: id === 'room-salon' ? 45000 : 20000 }); await wait(300); assert.equal(await traces(page), clean, `${id}: the page is exactly as PokerNow made it`);
      await page.evaluate(() => __undo()); await page.waitForFunction(() => document.documentElement.hasAttribute('data-pnc-skin'), null, { timeout: 5000 }); if (id === 'room-salon') await page.waitForFunction(() => document.documentElement.hasAttribute('data-pnc-scene'), null, { timeout: 40000 }); await page.close();
    }));
  },
  /** Our own code fails: one part does not take the others with it, and what keeps failing is taken off. */
  async faults() {
    const page = await open({}); await bare(page); const clean = await traces(page); await wear(page, 'room-rain');
    await page.evaluate(() => { const { stage, companion } = __pncReplica.runtime; void companion; stage.sync = () => { throw new Error('broken on purpose'); }; });
    await page.evaluate(async () => { for (let i = 0; i < 3; i++) __pncReplica.runtime.scan(); }); await wait(100); assert.notEqual(await traces(page), clean, 'three faults are not the end of it');
    await page.evaluate(async () => { for (let i = 0; i < 4; i++) __pncReplica.runtime.scan(); }); await wait(400); assert.equal(await traces(page), clean, 'a theme that keeps failing leaves the page as PokerNow made it');
    await page.evaluate(() => __pncReplica.play('river')); await wait(600); assert.equal(await traces(page), clean, 'and stays off'); await page.close();
    const salon = await open({}); await wear(salon, 'room-salon'); await salon.evaluate(() => { __pncReplica.runtime.salon.table = () => { throw new Error('broken on purpose'); }; __pncReplica.runtime.scan(); });
    assert.deepEqual(await salon.evaluate(() => [document.documentElement.hasAttribute('data-pnc-scene'), document.documentElement.hasAttribute('data-pnc-skin')]), [false, true], 'a room that loses the table gives way to the flat one at once'); await salon.close();
  },
};
const wanted = process.argv.slice(2), names = Object.keys(CHECKS).filter((name) => !wanted.length || wanted.includes(name)), failed = [];
assert.ok(names.length, `No such check. There are: ${Object.keys(CHECKS).join(', ')}`);
// Two at a time: an effect that has to be timed should not share the computer with too much else.
for (let at = 0; at < names.length; at += 2) await Promise.all(names.slice(at, at + 2).map(async (name) => { try { await CHECKS[name](); console.log(`ok   ${name}`); } catch (error) { failed.push(name); console.log(`FAIL ${name}: ${error.message}`); } }));
await close(); if (failed.length) process.exitCode = 1; else console.log(`Safe: ${names.length} checks passed.`);
