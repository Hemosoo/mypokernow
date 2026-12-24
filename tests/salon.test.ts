import { riffle } from '../src/salon/game/riffle';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SceneNote } from '../src/studio/ui';
import { builtInThemes } from '../src/themes/defaults';
import type { Theme } from '../src/types';
import { bed, SOUNDS, strike } from '../src/salon/audio/foley';
import { dodge, spread, type Tag } from '../src/salon/hud/spread';
import { castFor } from '../src/salon/game/casting';
import { clean, DEFAULTS } from '../src/salon/preferences';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Head, soften } from '../src/salon/engine/head';
import { Governor, guessTier } from '../src/salon/engine/governor';

const run = (head: Head, seconds: number, dt = 1 / 60) => { let pose = head.update(dt); for (let t = dt; t < seconds; t += dt) pose = head.update(dt); return pose; };

test('your head rests on the table, looks where you drag it, and never turns further than a neck can', () => {
  const head = new Head({ x: 0, y: 1.2, z: 1.1 });
  const rest = run(head, 2);
  assert.ok(Math.abs(rest.yaw) < 0.01 && Math.abs(rest.pitch - Head.REST.pitch) < 0.01, 'at rest you look across the board');
  head.turn(1, 0); const left = run(head, 2);
  assert.ok(left.yaw > 0.9, 'dragging turns the head');
  assert.ok(left.x < rest.x - 0.04, 'and the eyes swing with it, which is what gives parallax');
  for (let i = 0; i < 40; i++) head.turn(1, 1);
  const far = run(head, 3);
  assert.ok(far.yaw < Head.LIMITS.yaw + 0.01 && far.pitch < Head.LIMITS.up + 0.01, 'limits hold however hard you pull');
  for (let i = 0; i < 40; i++) head.turn(-1, -1);
  const other = run(head, 3);
  assert.ok(other.yaw > -Head.LIMITS.yaw - 0.01 && other.pitch > -Head.LIMITS.down - 0.01);
  head.reset(); const back = run(head, 3);
  assert.ok(Math.abs(back.yaw) < 0.01 && Math.abs(back.pitch - Head.REST.pitch) < 0.01, 'reset looks back at the table');
});

test('turning eases into its limit instead of stopping dead', () => {
  let previous = 0;
  for (let v = 0; v < 6; v += 0.05) { const s = soften(v, 1.9); assert.ok(s >= previous && s < 1.9, `monotonic at ${v}`); previous = s; }
  assert.equal(soften(0.5, 1.9), 0.5, 'ordinary looking is untouched');
});

test('the view is the same at any frame rate and holds still over a control or with reduced motion', () => {
  const at = (dt: number) => { const head = new Head({ x: 0, y: 1.2, z: 1.1 }); head.turn(0.8, 0.2); head.leanBy(0.6); return run(head, 1.2, dt); };
  const slow = at(1 / 24), fast = at(1 / 144);
  assert.ok(Math.abs(slow.yaw - fast.yaw) < 0.02 && Math.abs(slow.fov - fast.fov) < 0.3, '24 and 144 frames a second agree');
  const steady = new Head({ x: 0, y: 1.2, z: 1.1 }); run(steady, 1); steady.steady = true; steady.cursor(1, 1);
  assert.ok(Math.abs(run(steady, 2).yaw) < 0.01, 'reaching for a button does not swing the room');
  const calm = new Head({ x: 0, y: 1.2, z: 1.1 }); calm.still = true; calm.cursor(1, 1);
  const a = run(calm, 1), b = run(calm, 1.7);
  assert.ok(Math.abs(a.y - b.y) < 1e-9 && Math.abs(a.x - b.x) < 1e-9, 'reduced motion does not breathe');
});

test('looking around always wins over something asking for your attention', () => {
  const head = new Head({ x: 0, y: 1.2, z: 1.1 });
  head.attend({ yaw: 0, pitch: -0.4, lean: 0.5 });
  assert.ok(run(head, 2).pitch < Head.REST.pitch - 0.3, 'the view dips to the cards');
  head.turn(0.9, 0);
  const pose = run(head, 2);
  assert.ok(Math.abs(pose.pitch - Head.REST.pitch) < 0.03 && pose.yaw > 0.8, 'until you look away');
  head.reset(); head.attend(undefined);
  assert.ok(Math.abs(run(head, 3).pitch - Head.REST.pitch) < 0.01);
});

test('the governor gives up pixels when frames run long, takes them back slowly, and ignores pauses', () => {
  const governor = new Governor();
  for (let i = 0; i < 200; i++) governor.sample(16.7);
  assert.equal(governor.scale, 1, 'a smooth room is left alone');
  for (let i = 0; i < 6; i++) governor.sample(900);
  assert.equal(governor.scale, 1, 'coming back to the tab is not a slow frame');
  for (let i = 0; i < 400; i++) governor.sample(34);
  const low = governor.scale;
  assert.ok(low < 0.9 && low >= governor.floor);
  for (let i = 0; i < 4000; i++) governor.sample(40);
  assert.equal(governor.scale, governor.floor, 'never below the floor');
  let changes = 0; for (let i = 0; i < 3000; i++) if (governor.sample(19.5)) changes++;
  assert.equal(changes, 0, 'between the two thresholds nothing hunts');
  for (let i = 0; i < 9000; i++) governor.sample(15);
  assert.equal(governor.scale, 1);
});

test('graphics cards get a sensible first guess', () => {
  assert.equal(guessTier('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device))', 16), 'low');
  assert.equal(guessTier('ANGLE (NVIDIA GeForce RTX 3070)', 16), 'high');
  assert.equal(guessTier('ANGLE (Apple, ANGLE Metal Renderer: Apple M1)', 8), 'high');
  assert.equal(guessTier('ANGLE (Intel(R) UHD Graphics 620)', 4), 'low');
  assert.equal(guessTier('', 8), 'medium');
});

/* ---------- the game, with no GPU in sight ---------- */
import { boardSpot, chairOf, LAYOUT, positionOf, reach } from '../src/salon/game/seating';
import { Show } from '../src/salon/game/show';
import { columns, piles, VALUES, worth } from '../src/salon/game/chips';
import { divide, shares, stated } from '../src/salon/game/split';
import { happenings, viewOf, type Happening } from '../src/salon/game/view';
import type { SeatState, TableState } from '../src/adapter/pokernow/table-state';

const rect = { x: 0, y: 0, width: 50, height: 50 };
const seat = (position: number, extra: Partial<SeatState> = {}): SeatState => ({ position, plate: rect, you: false, deciding: false, winner: false, folded: false, allIn: false, check: false, cards: [], hand: [], urgent: false, stack: 1000, name: `P${position}`, ...(extra.bet ? { betRect: rect } : {}), ...extra });
const table = (seats: SeatState[], extra: Partial<TableState> = {}): TableState => ({ table: rect, seats, boardCount: (extra.community ?? []).length, community: [], pot: 0, bigBlind: 20, ...extra });
const step = (before: TableState, after: TableState): Happening[] => { const found = happenings({ state: before, view: viewOf(before) }, { state: after, view: viewOf(after) }); assert.notEqual(found, 'reset'); return found as Happening[]; };
const types = (events: Happening[]) => events.map((event) => event.type);

test('chairs follow PokerNow\'s order from wherever you sit, and belong to positions', () => {
  for (let view = 1; view <= 10; view++) for (let position = 1; position <= 10; position++) assert.equal(positionOf(chairOf(position, view), view), position);
  assert.equal(chairOf(4, 4), 0, 'your own seat is always chair 0');
  assert.equal(chairOf(5, 4), 1, 'the next seat clockwise is at your left hand');
  assert.equal(chairOf(3, 4), 9, 'and the one before it at your right');
  const you = { x: 0, z: 0.9, nx: 0, nz: 1 }, stack = reach(you, 0.3, 0.2);
  assert.ok(stack.z < you.z && stack.x > 0, 'your chips sit in front of you, to your right');
  const across = reach({ x: 0, z: -0.9, nx: 0, nz: -1 }, 0.3, 0.2);
  assert.ok(across.z > -0.9 && across.x < 0, 'someone opposite keeps theirs at their own right');
  assert.equal(boardSpot(2).x, 0); assert.ok(LAYOUT.bet > LAYOUT.cards + 0.1, 'bets go past the cards');
});

test('a spectator watches from an empty chair, and stands when there is none', () => {
  const view = viewOf(table([seat(1), seat(6)], { open: [3] }));
  assert.ok(view.spectator); assert.equal(view.viewpoint, 2); assert.deepEqual([...view.sitters.keys()].sort(), [4, 9]); assert.deepEqual(view.open, [1]); assert.ok(!view.sitters.has(0), 'nobody is sitting where you are watching from');
  const full = viewOf(table(Array.from({ length: 10 }, (_, index) => seat(index + 1)))); assert.ok(full.spectator && full.sitters.has(0) && full.sitters.size === 10);
});

test('a whole hand reads in the order it happened', () => {
  const you = (extra: Partial<SeatState> = {}) => seat(1, { you: true, ...extra }), back = [undefined, undefined], mine = [{ rank: 'A', suit: 'hearts' }, { rank: 'J', suit: 'hearts' }] as SeatState['hand'];
  const idle = table([you(), seat(4), seat(6)], { button: 6 });
  const blinds = table([you({ bet: 10 }), seat(4, { bet: 20 }), seat(6)], { button: 6 });
  assert.deepEqual(types(step(idle, blinds)), ['bet', 'bet']);
  const dealt = table([you({ bet: 10, hand: mine }), seat(4, { bet: 20, hand: back }), seat(6, { hand: back, deciding: true })], { button: 6 });
  const deal = step(blinds, dealt);
  assert.deepEqual(types(deal), ['deal', 'turn']);
  assert.deepEqual((deal[0] as { chairs: number[] }).chairs, [0, 3, 5].sort((a, b) => ((a - 5 - 1 + 20) % 10) - ((b - 5 - 1 + 20) % 10)), 'dealt from the button\'s left, the button last');
  const acted = table([you({ bet: 20, hand: mine }), seat(4, { bet: 20, hand: back }), seat(6, { hand: [], folded: true })], { button: 6 });
  assert.deepEqual(types(step(dealt, acted)), ['fold', 'bet']);
  const flop = table([you({ hand: mine }), seat(4, { hand: back }), seat(6, { folded: true })], { button: 6, pot: 40, community: [{ rank: 'A', suit: 'spades' }, undefined, undefined] });
  assert.deepEqual(types(step(acted, flop)), ['collect', 'board'], 'the street\'s bets are swept before the flop comes');
  const turned = { ...flop, community: [{ rank: 'A', suit: 'spades' }, { rank: 'K', suit: 'hearts' }, { rank: '7', suit: 'clubs' }] } as TableState;
  assert.deepEqual(types(step(flop, turned)), [], 'cards finishing their turn are not new cards');
  const show = table([you({ hand: mine }), seat(4, { hand: [{ rank: 'K', suit: 'diamonds' }, { rank: 'Q', suit: 'spades' }] })], { button: 6, pot: 40, community: turned.community });
  assert.deepEqual(types(step({ ...turned, seats: turned.seats.slice(0, 2) }, show)), ['show']);
  const won = table([you({ hand: mine, winner: true, stack: 1040 }), seat(4, { hand: show.seats[1]!.hand })], { button: 6, pot: 0, community: turned.community });
  const award = step(show, won); assert.deepEqual(types(award), ['award']); assert.equal((award[0] as { amount: number }).amount, 40);
  const next = table([you({ bet: 20 }), seat(4, { bet: 10 })], { button: 1 });
  assert.deepEqual(types(step(won, next)), ['clear', 'button', 'bet', 'bet'], 'the old hand is gone before anything of the new one');
});

test('people come and go, split pots pay everyone, and a table that does not follow is laid out afresh', () => {
  const before = table([seat(1, { you: true }), seat(4), seat(6)], { pot: 300, community: [] });
  assert.deepEqual(step(before, table([seat(1, { you: true }), seat(6), seat(8)], { pot: 300 })), [{ type: 'join', chair: 7 }, { type: 'leave', chair: 3 }]);
  assert.deepEqual(types(step(before, table([seat(1, { you: true }), seat(4, { name: 'New' }), seat(6)], { pot: 300 }))), ['leave', 'join'], 'a chair that changed hands');
  const split = step(before, table([seat(1, { you: true, winner: true }), seat(4, { winner: true }), seat(6)], { pot: 0 }));
  assert.deepEqual(split, [{ type: 'award', chairs: [0, 3], amount: 300 }]);
  const a = table([seat(1, { you: true })], { community: [{ rank: '2', suit: 'clubs' }] }), b = table([seat(1, { you: true })], { community: [{ rank: '9', suit: 'clubs' }] });
  assert.equal(happenings({ state: a, view: viewOf(a) }, { state: b, view: viewOf(b) }), 'reset');
  const moved = table([seat(3, { you: true }), seat(4)]);
  assert.equal(happenings({ state: before, view: viewOf(before) }, { state: moved, view: viewOf(moved) }), 'reset', 'you changed seats');
});

test('the show speeds up when it falls behind, finishes what it starts, and can be cut', () => {
  const show = new Show(); const log: string[] = [];
  show.add(0, 1, (p) => { if (p >= 1) log.push('a'); }, () => { log.push('a done'); show.at(0, () => log.push('after')); });
  assert.equal(show.speed, 1); show.tick(5); assert.deepEqual(log, ['a', 'a done'], 'one long frame still gives a last step and an ending'); show.tick(0.01); assert.deepEqual(log.at(-1), 'after'); assert.ok(show.idle);
  for (let i = 0; i < 6; i++) show.add(i, 1, () => {});
  assert.ok(show.speed > 1.8 && show.speed <= 4); let real = 0; while (!show.idle && real < 20) { show.tick(1 / 60); real += 1 / 60; }
  assert.ok(real < 5, `six seconds of show caught up in ${real.toFixed(1)}`);
  show.add(12, 1, () => log.push('never')); assert.ok(show.late); show.cut(); assert.ok(show.idle && show.backlog === 0); show.tick(20); assert.ok(!log.includes('never'));
});

test('amounts become believable chips that add up', () => {
  for (const amount of [1, 7, 20, 60, 140, 999, 2480, 12345, 87.65, 1000000]) {
    const found = piles(amount, 400); assert.ok(Math.abs(worth(found) - amount) < 0.005, `${amount} → ${worth(found)}`);
  }
  assert.deepEqual(piles(0), []); assert.deepEqual(piles(Number.NaN), []); assert.deepEqual(piles(-5), []);
  const stack = piles(2480), count = stack.reduce((sum, pile) => sum + pile.count, 0);
  assert.ok(count >= 12 && count <= 60, `a 2,480 stack is ${count} chips`); assert.ok(stack.length >= 3, 'in several colours');
  assert.ok(piles(987654321, 40).reduce((sum, pile) => sum + pile.count, 0) <= 40, 'a fortune does not fill the room');
  assert.ok(columns(piles(5000, 60), 16).every((pile) => pile.count <= 16));
});

test('every sound is finite, within range, starts and ends in silence, and differs from take to take', () => {
  for (const sound of SOUNDS) {
    const a = strike(sound, 48000, 0), b = strike(sound, 48000, 1), again = strike(sound, 48000, 0); let peak = 0, energy = 0;
    for (const x of a) { assert.ok(Number.isFinite(x), sound); peak = Math.max(peak, Math.abs(x)); energy += x * x; }
    assert.ok(peak > 0.2 && peak <= 0.56, `${sound} peaks at ${peak}`); assert.ok(Math.sqrt(energy / a.length) > 0.004, `${sound} can be heard`);
    assert.ok(Math.abs(a[0]!) < 1e-6 && Math.abs(a.at(-1)!) < 1e-6, `${sound} does not click`);
    assert.deepEqual(a, again, 'the same take is always the same'); assert.ok(a.some((x, i) => Math.abs(x - (b[i] ?? 0)) > 0.02), `${sound} has more than one take`);
  }
});

test('rain, fire and room tone loop without a jump and sit at a matched, quiet level', () => {
  for (const kind of ['rain', 'fire', 'room'] as const) {
    const loop = bed(kind, 24000); let sum = 0, step = 0; for (let i = 0; i < loop.length; i++) { sum += loop[i]! ** 2; if (i) step += Math.abs(loop[i]! - loop[i - 1]!); }
    const rms = Math.sqrt(sum / loop.length), usual = step / loop.length; assert.ok(rms > 0.03 && rms < 0.09, `${kind} level ${rms}`);
    assert.ok(Math.abs(loop[0]! - loop.at(-1)!) < Math.max(0.03, usual * 12), `${kind} joins up`);
  }
});

test('room preferences survive anything found in storage', () => {
  assert.deepEqual(clean(undefined), DEFAULTS); assert.deepEqual(clean('nonsense'), DEFAULTS);
  assert.deepEqual(clean({ quality: 'cinema', sound: 7, ambience: Number.NaN, muted: 'yes', sway: false, show: true, extra: 1 }), { quality: 'auto', sound: 1, ambience: DEFAULTS.ambience, muted: false, sway: false, show: true });
});

test('a name always gets the same face, and nobody shares one while there are faces left', () => {
  const taken = new Set<number>(), names = ['Maya', 'Alex', 'Jordan', 'Riley', 'Sam', 'Noor', 'Kit', 'Ash', 'Lee'];
  assert.equal(castFor('Maya', 9, taken), castFor(' maya ', 9, taken));
  for (const name of names) { const face = castFor(name, 9, taken); assert.ok(face >= 0 && face < 9 && !taken.has(face)); taken.add(face); }
  assert.ok(castFor('One more', 9, taken) < 9, 'a full cast still seats everyone');
});

test('labels never cover one another, keep still when they can, and move no further than they must', () => {
  const apart = (tags: Tag[], ys: number[]): void => tags.forEach((a, i) => tags.forEach((b, j) => { if (j <= i) return; const across = Math.abs(a.x - b.x) < (a.w + b.w) / 2, down = ys[i]! - a.h < ys[j]! && ys[j]! - b.h < ys[i]!; assert.ok(!(across && down), `${i} and ${j} overlap`); }));
  const tag = (x: number, y: number, extra: Partial<Tag> = {}): Tag => ({ x, y, w: 90, h: 44, ...extra });
  const clear = [tag(60, 100), tag(60, 200), tag(400, 110)]; assert.deepEqual(spread(clear, 720), [100, 200, 110], 'nothing moves without a reason');
  const crowded = Array.from({ length: 9 }, (_, i) => tag(60 + (i % 2) * 20, 240 + i * 6)); apart(crowded, spread(crowded, 720));
  const pinned = [tag(300, 300, { fixed: true, w: 60, h: 26 }), tag(310, 305), tag(290, 290)], ys = spread(pinned, 720); apart(pinned, ys); assert.equal(ys[0], 300, 'a bet or the pot stays on its chips');
  const low = [tag(60, 700, { fixed: true }), tag(60, 705)]; apart(low, spread(low, 720)); assert.ok(spread(low, 720)[1]! < 700, 'at the foot of the window there is only room above');
  const swap = [tag(60, 200, { now: 260 }), tag(60, 202, { now: 210 })]; assert.ok(spread(swap, 720)[1]! < spread(swap, 720)[0]!, 'two that sway past each other keep their order');
});

test('a label steps round the page\'s own buttons by the shortest way', () => {
  const sound = { left: 890, right: 926, top: 50, bottom: 86 }, menu = { left: 28, right: 80, top: 28, bottom: 172 }, tag = (x: number, y: number): Tag => ({ x, y, w: 66, h: 32 });
  assert.deepEqual(dodge(tag(500, 100), [sound, menu], 960, 540), { x: 0, y: 0 });
  const beside = dodge(tag(896, 92), [sound, menu], 960, 540); assert.equal(beside.x, 0, 'it stays over its owner'); assert.ok(92 + beside.y - 32 >= sound.bottom, 'and drops below the button');
  const past = dodge(tag(50, 110), [sound, menu], 960, 540); assert.equal(past.y, 0, 'past a tall menu the short way is sideways'); assert.ok(50 + past.x - 33 >= menu.right);
  assert.deepEqual(dodge(tag(480, 300), [{ left: 0, right: 960, top: 0, bottom: 540 }], 960, 540), { x: 0, y: 0 }, 'with nowhere to go it stays put');
  const held = dodge(tag(240, 110), [{ left: 230, right: 330, top: 40, bottom: 140 }], 960, 540, 7, 200); assert.ok(240 + held.x - 33 >= 200, 'it never leaves the part of the window the table has');
});

test('the studio says which choices a room of its own does not use, and says nothing on other themes', () => {
  const words = (theme: Theme): string => renderToStaticMarkup(createElement(SceneNote, { theme, what: 'cards, chips and table' }));
  assert.match(words(builtInThemes.find((theme) => theme.id === 'room-salon')!), /The Salon has its own cards, chips and table/);
  for (const theme of builtInThemes) if (!theme.scene) assert.equal(words(theme), '');
});

test('cards that vanish without a fold are taken in, and only then', () => {
  const board = [{ rank: 'A', suit: 'spades' }, { rank: 'K', suit: 'hearts' }, { rank: '7', suit: 'clubs' }] as SeatState['hand'], back = [undefined, undefined];
  const playing = table([seat(1, { you: true, hand: back }), seat(4, { hand: back }), seat(6, { hand: back })], { community: board, button: 6 });
  const away = table([seat(1, { you: true, hand: back }), seat(4, { hand: back }), seat(6, { hand: [] })], { community: board, button: 6 });
  assert.deepEqual(step(playing, away), [{ type: 'fold', chair: 5 }]);
  const finished = table([seat(1, { you: true, hand: [] }), seat(4, { hand: [] }), seat(6, { hand: [] })], { community: board, button: 6 });
  assert.ok(!types(step(playing, finished)).includes('fold'), 'the end of a hand is a clear, not three folds');
});

const claim = (prize?: number, paid = 0, grown = 0) => ({ ...(prize === undefined ? {} : { prize }), paid, grown });
test('a split pot is shared by what the page says, and evenly when it says nothing', () => {
  assert.deepEqual(shares(900, [claim(450), claim(450)]), [450, 450], 'badges that add up to the pot are the shares');
  assert.deepEqual(shares(700, [claim(150), claim(550)]), [150, 550], 'a side pot: the short stack takes less');
  assert.deepEqual(shares(700, [claim(50, 100), claim(250, 300)]), [150, 550], 'badges that count only the profit, with what each had put in');
  assert.deepEqual(shares(700, [claim(undefined, 100, 150), claim(undefined, 300, 550)]), [150, 550], 'no badges, but the stacks went up');
  assert.deepEqual(shares(1000, [claim(480), claim(480)]), [480, 480], 'less a rake');
  assert.deepEqual(shares(300, [claim(50), claim(50)]), [150, 150], 'profit only, and nothing else known');
  assert.deepEqual(shares(301, [claim(), claim()]), [151, 150], 'the odd chip goes to the first');
  assert.deepEqual(shares(100, [claim(), claim(), claim()]), [34, 33, 33]);
  assert.deepEqual(shares(10, [claim(), claim(), claim()], 0.01), [3.34, 3.33, 3.33], 'a game played in cents');
  assert.deepEqual(shares(300, [claim(200)]), [300], 'one winner takes it all, whatever the badge counts');
  assert.deepEqual(shares(0, [claim(), claim()]), [0, 0]);
  assert.equal(stated(900, [claim(450)]), undefined, 'half the pot is not the whole story');
  assert.deepEqual(stated(900, [claim(450), claim(450)]), [450, 450]);
});

test('the dealer cuts a pot into exact piles, makes change, and loses nothing', () => {
  const kinds = (amount: number, limit = 64) => piles(amount, limit).flatMap(({ kind, count }) => Array<number>(count).fill(kind));
  const cents = (value: number) => Math.round(value * 100), value = (found: number[]) => cents(found.reduce((sum, kind) => sum + VALUES[kind]!, 0));
  const cases: [number, number[]][] = [[900, [450, 450]], [500, [250, 250]], [700, [150, 550]], [301, [151, 150]], [10, [3.34, 3.33, 3.33]], [1000, [480, 480]], [12345, [4115, 4115, 4115]], [100, Array<number>(10).fill(10)], [2_500_000, [1_250_000, 1_250_000]]];
  for (const [pot, amounts] of cases) {
    const heap = kinds(pot), { cuts, left } = divide(heap, amounts), used = [...cuts.flatMap((cut) => cut.taken), ...left];
    assert.deepEqual([...used].sort((a, b) => a - b), heap.map((_, index) => index), `${pot}: every chip of the pot goes to exactly one place`);
    cuts.forEach((cut, index) => assert.equal(value(cut.taken.map((at) => heap[at]!)) + cents(worth(cut.change)), cents(amounts[index]!), `${pot}: pile ${index} is worth its share`));
    if (new Set(amounts).size === 1) assert.equal(new Set(cuts.map((cut) => JSON.stringify([cut.taken.map((at) => heap[at]), cut.change]))).size, 1, `${pot}: equal shares are the same chips`);
  }
});

/* ---------- two boards ---------- */
const c = (code: string) => ({ rank: code[0] === 'T' ? '10' : code[0], suit: ({ s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' } as Record<string, string>)[code[1]!] }) as NonNullable<SeatState['hand']>[number];
const board = (...codes: string[]) => codes.map(c), second = (from: number, ...codes: string[]) => codes.map((code, index) => ({ at: from + index, card: c(code) }));

test('a double board is dealt street by street on both rows, paid once per win, and cleared once', () => {
  const four = [undefined, undefined, undefined, undefined], seats = (extra: Partial<SeatState>[] = [{}, {}]) => [seat(1, { hand: four, ...extra[0] }), seat(4, { hand: four, ...extra[1] })];
  const bare = table(seats(), { button: 4, pot: 400 }), flop = table(seats(), { button: 4, pot: 400, community: board('As', 'Kh', '7c'), second: second(0, '2h', 'Td', '9s') });
  assert.deepEqual(step(bare, flop), [{ type: 'board', from: 0, to: 3 }, { type: 'second', columns: [0, 1, 2] }]);
  const turn = table(seats(), { button: 4, pot: 400, community: board('As', 'Kh', '7c', 'Qd'), second: second(0, '2h', 'Td', '9s', '4c') });
  assert.deepEqual(step(flop, turn), [{ type: 'board', from: 3, to: 4 }, { type: 'second', columns: [3] }]);
  const waiting = { ...turn, second: [...second(0, '2h', 'Td', '9s'), { at: 3, card: undefined }] } as TableState;
  assert.deepEqual(step(waiting, turn), [], 'a card finishing its turn is not a new card');
  const river = table(seats([{ winner: true, stack: 1200 }, {}]), { button: 4, pot: 200, community: board('As', 'Kh', '7c', 'Qd', '8h'), second: second(0, '2h', 'Td', '9s', '4c', 'Js') });
  const paid = types(step(turn, river)); assert.deepEqual(paid.slice(0, 2), ['board', 'second'], 'the last cards are out before anybody is paid'); assert.ok(!paid.includes('clear'));
  const other = table(seats([{ stack: 1200 }, { winner: true, stack: 1200 }]), { button: 4, pot: 0, community: river.community, second: river.second });
  const handed = types(step(river, other)); assert.ok(!handed.includes('clear') && !handed.includes('deal'), 'the second board\'s winner stepping up does not start a new hand');
  const gone = table([seat(1, { stack: 1200 }), seat(4, { stack: 1200 })], { button: 1, pot: 0 });
  assert.equal(types(step(other, gone)).filter((type) => type === 'clear').length, 1);
});

test('run twice, only the cards that differ are dealt again, under the ones they replace', () => {
  const seats = [seat(1, { you: true, hand: board('Ah', 'Jh') }), seat(4, { hand: board('Kc', 'Kd') })], once = table(seats, { button: 4, pot: 900, community: board('As', 'Kh', '7c', 'Qd', '8h') });
  const twice = table(seats, { button: 4, pot: 900, community: once.community, second: second(3, '4c', 'Js') });
  assert.deepEqual(step(once, twice), [{ type: 'second', columns: [3, 4] }]); assert.deepEqual([...viewOf(twice).second.keys()], [3, 4]);
  const changed = table(seats, { button: 4, pot: 900, community: once.community, second: second(3, '5c', 'Js') });
  assert.equal(happenings({ state: twice, view: viewOf(twice) }, { state: changed, view: viewOf(changed) }), 'reset', 'a different card in the same place is laid out afresh');
});

test('two rows of cards lie clear of each other, of the pot and of the bets', () => {
  const half = (LAYOUT.boards.scale * 0.0889) / 2, top = boardSpot(0, 0, true), under = boardSpot(0, 1, true);
  assert.ok(Math.abs(under.z - top.z) >= half * 2 - 1e-6 || Math.abs(under.z - top.z) > 0.15, `rows ${Math.abs(under.z - top.z)} apart, cards ${half * 2} long`);
  for (let column = 0; column < 5; column++) { const a = boardSpot(column, 0, true), b = boardSpot(column, 1, true); assert.equal(a.x, b.x, 'columns line up'); if (column) assert.ok(a.x - boardSpot(column - 1, 0, true).x >= LAYOUT.boards.scale * 0.0635, 'and cards do not overlap'); }
});

/* ---------- hands and folds ---------- */
import { FOLD, FOLDS, followed, glideTime, nextFold, slid, strokeTime } from '../src/salon/game/folds';
import { inwardOf, surfaceAt, clearanceAt } from '../src/salon/world/table';

test('three folds, never the same one twice running, and every one of them comes up', () => {
  let last: ReturnType<typeof nextFold> | undefined; const seen = new Map<string, number>();
  for (let i = 0; i < 3000; i++) { const style = nextFold(last, ((i * 0.618034) % 1)); assert.notEqual(style, last); seen.set(style, (seen.get(style) ?? 0) + 1); last = style; }
  assert.deepEqual([...seen.keys()].sort(), [...FOLDS].sort()); for (const count of seen.values()) assert.ok(count > 600);
  for (const roll of [0, 0.999999, 1]) assert.ok(FOLDS.includes(nextFold('push', roll)));
  assert.ok(FOLD.spin.turns < 0 && FOLD.push.turns === 0 && FOLD.reverse.turns > 0, 'one spins, one does not, one spins the other way');
});

test('thrown cards leave with the hand, slow down smoothly and stop where the discards lie', () => {
  for (const style of FOLDS) for (const distance of [0.35, 0.7, 1.4, 1.8]) {
    const push = strokeTime(style, distance), end = push + glideTime(style, distance), dt = 1 / 240; let before = 0, fastest = 0, speed = 0;
    assert.equal(slid(style, distance, -1), 0); assert.ok(Math.abs(slid(style, distance, end) - distance) < 1e-9, `${style} arrives`); assert.equal(slid(style, distance, end + 1), slid(style, distance, end));
    for (let t = 0; t <= end; t += dt) { const at = slid(style, distance, t); assert.ok(at >= before - 1e-12, 'never backwards'); const next = (at - before) / dt; if (t > dt) assert.ok(Math.abs(next - speed) < Math.max(0.25, fastest * 0.12), `${style} has no jolt at ${t.toFixed(3)}`); speed = next; fastest = Math.max(fastest, next); before = at; if (t < push) assert.equal(followed(style, distance, t), at, 'the hand has hold of them until they go'); }
    assert.ok(fastest < 2.55, `${style} is thrown, not shot, over ${distance} m: ${fastest.toFixed(2)} m/s`);
    assert.ok(Math.abs(followed(style, distance, end + 2) - FOLD[style].stroke - FOLD[style].follow) < 1e-9, 'and the hand follows through only a little');
  }
});

test('the table is solid: cloth inside, a padded rail round it, nothing beyond', () => {
  const shape = { a: 1.5, b: 0.9, n: 2.4, top: 0.76 };
  assert.equal(surfaceAt(shape, 0, 0), shape.top, 'cloth in the middle'); assert.equal(surfaceAt(shape, 5, 0), -Infinity, 'nothing in the room');
  for (const [x, z] of [[1, 0], [0, 1], [0.7, 0.7]] as const) {
    let high = -Infinity, before: number | undefined;
    for (let r = 0.2; r < 1.7; r += 0.001) { const here = surfaceAt(shape, x * r, z * r); if (here > -Infinity) { if (before !== undefined && before > -Infinity) assert.ok(Math.abs(here - before) < 0.006, 'no step for a hand to catch on'); high = Math.max(high, here); } before = here; }
    assert.ok(high > shape.top + 0.045 && high < shape.top + 0.06, `the rail stands ${((high - shape.top) * 100).toFixed(1)} cm up`);
  }
  // Hands follow a gentler shape that is never lower than the real one, comes down to the cloth, and has no steep side.
  for (let r = 0.3, before: number | undefined; r < 1.72; r += 0.001) { const hand = clearanceAt(shape, r, 0), real = surfaceAt(shape, r, 0); assert.ok(hand >= real); if (hand > -Infinity && before !== undefined) assert.ok(Math.abs(hand - before) < 0.0045, `a hand climbs gently at ${r.toFixed(3)}`); before = hand; }
  assert.equal(clearanceAt(shape, 1.5 - 0.24, 0), shape.top);
  assert.ok(Math.abs(inwardOf(shape, 1.5, 0)) < 1e-9 && Math.abs(inwardOf(shape, 0, -0.9)) < 1e-9, 'the edge is the edge'); assert.ok(Math.abs(inwardOf(shape, 1.4, 0) - 0.1) < 0.01);
});

test('the dealer riffles twice without a jump between the rounds', () => {
  let before = riffle(0);
  for (let run = 0.005; run < 2; run += 0.005) {
    const now = riffle(run); for (const key of ['apart', 'tilt', 'fall', 'home'] as const) assert.ok(Math.abs(now[key] - before[key]) < 0.05, `${key} jumps from ${before[key]} to ${now[key]} at ${run.toFixed(3)}`);
    assert.ok(now.apart > -0.001 && now.tilt >= 0); before = now;
  }
  assert.ok(Math.abs(before.apart) < 0.001 && before.home > 0.999, 'and ends square');
});
