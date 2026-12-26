import { readFileSync } from 'node:fs';
import { riffle } from '../src/salon/game/riffle';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SceneNote } from '../src/studio/ui';
import { builtInThemes } from '../src/themes/defaults';
import type { Theme } from '../src/types';
import { bed, SOUNDS, strike } from '../src/salon/audio/foley';
import { part, type Box, type Tag } from '../src/salon/hud/spread';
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

test('somebody who is away leaves the table only once they have nothing left in the hand', () => {
  const back = [undefined, undefined], rects = [rect, rect], gone = (extra: Partial<SeatState>): boolean => viewOf(table([seat(1, { you: true }), seat(4, { away: true, ...extra })])).sitters.get(3)!.away;
  assert.equal(gone({}), true); assert.equal(viewOf(table([seat(1, { you: true }), seat(4)])).sitters.get(3)!.away, false);
  for (const busy of [{ cards: rects, hand: back }, { bet: 20 }, { winner: true }, { deciding: true }] satisfies Partial<SeatState>[]) assert.equal(gone(busy), false, JSON.stringify(Object.keys(busy)));
  assert.equal(viewOf(table([seat(1, { you: true, away: true }), seat(4)])).sitters.get(0)!.away, false, 'your own hands stay with you');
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
  assert.deepEqual(types(step({ ...turned, seats: turned.seats.slice(0, 2) }, show)), ['show', 'show'], 'with nobody left to bet, yours go down with everybody else\'s');
  const won = table([you({ hand: mine, winner: true, stack: 1040 }), seat(4, { hand: show.seats[1]!.hand })], { button: 6, pot: 0, community: turned.community });
  const award = step(show, won); assert.deepEqual(types(award), ['show', 'award'], 'a hand is on the table before it is paid'); assert.equal((award[1] as { amount: number }).amount, 40);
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
  assert.deepEqual(clean({ quality: 'cinema', sound: 7, ambience: Number.NaN, muted: 'yes', sway: false, show: true, extra: 1 }), { quality: 'auto', sound: 1, ambience: DEFAULTS.ambience, muted: false, sway: false, show: true, hint: true }); assert.equal(clean({ hint: false }).hint, false);
});

test('a name always gets the same face, and nobody shares one while there are faces left', () => {
  const taken = new Set<number>(), names = ['Maya', 'Alex', 'Jordan', 'Riley', 'Sam', 'Noor', 'Kit', 'Ash', 'Lee'];
  assert.equal(castFor('Maya', 9, taken), castFor(' maya ', 9, taken));
  for (const name of names) { const face = castFor(name, 9, taken); assert.ok(face >= 0 && face < 9 && !taken.has(face)); taken.add(face); }
  assert.ok(castFor('One more', 9, taken) < 9, 'a full cast still seats everyone');
});

const AREA = { left: 0, right: 960, top: 0, bottom: 720 };
const lying = (x: number, y: number, w = 90, h = 44): Box => ({ left: x - w / 2, right: x + w / 2, top: y - h, bottom: y });
test('labels never cover one another, keep still when they can, and stay in the order they have at rest', () => {
  const put = (tags: Tag[]): { x: number; y: number }[] => part(tags, AREA).map(({ x, y }, i) => ({ x: tags[i]!.x + x, y: tags[i]!.y + y }));
  const clear = (tags: Tag[], at: { x: number; y: number }[]): void => tags.forEach((a, i) => tags.forEach((b, j) => { if (j <= i) return; const across = Math.abs(at[i]!.x - at[j]!.x) < (a.w + b.w) / 2, down = at[i]!.y - a.h < at[j]!.y && at[j]!.y - b.h < at[i]!.y; assert.ok(!(across && down), `${i} and ${j} overlap`); }));
  const tag = (x: number, y: number, home: [number, number] = [x, y], extra: Partial<Tag> = {}): Tag => ({ x, y, w: 90, h: 44, home: lying(...home), ...extra });
  for (const { x, y } of part([tag(60, 100), tag(60, 200), tag(400, 110)], AREA)) assert.deepEqual([x, y], [0, 0], 'nothing moves without a reason');
  const crowded = Array.from({ length: 9 }, (_, i) => tag(80 + (i % 2) * 20, 300 + i * 20, [80 + (i % 2) * 20, 100 + i * 60])); clear(crowded, put(crowded));
  const button = tag(300, 300, [300, 300], { fixed: true }), round = [button, tag(330, 310, [300, 352]), tag(310, 290, [180, 300])], at = put(round); clear(round, at); assert.deepEqual(at[0], { x: 300, y: 300 }, 'a control of the page stays where it is'); assert.ok(at[1]!.y > 300 && at[2]!.x < 300, 'each on its own side of it');
  for (const { x, y } of put([tag(50, 60, [60, 60]), tag(60, 60, [160, 60])])) assert.ok(x >= 45 && y >= 44, 'and nobody is pushed out of the window');
  const swapped = put([tag(500, 300, [300, 300]), tag(480, 300, [420, 300])]); assert.ok(swapped[0]!.x < swapped[1]!.x, 'two that sway past each other keep their order');
});

test('plates side by side that sway into each other, or into a control of the page, give way smoothly and never leap', () => {
  // The user's own case: neighbours a few pixels apart, a view that keeps moving a little, the sizes of a real table; and all of a full table at once.
  const homes: [number, number][][] = [[[400, 300], [498, 303]], [[400, 300], [494, 312]], [[400, 300], [420, 347]], [[400, 300], [460, 330]], Array.from({ length: 10 }, (_, i) => [90 + i * 85, 320 + Math.round(Math.sin(i * 1.7) * 140)] as [number, number])];
  for (const places of homes) {
    const walls: Tag[] = [lying(300, 640, 500, 60), lying(80, 200, 74, 150)].map((home) => ({ x: (home.left + home.right) / 2, y: home.bottom, w: home.right - home.left, h: home.bottom - home.top, home, fixed: true })); let before: { x: number; y: number }[] | undefined, was: number[][] | undefined;
    for (let i = 0; i < 1500; i++) {
      // Near ones move further than far ones, as they do on a table.
      const tags: Tag[] = places.map(([x, y], k) => ({ x: x + Math.sin(i / 40) * (60 + k * 9), y: y + Math.sin(i / 27) * (24 + k * 5), w: 92, h: 46, home: lying(x, y, 92, 46) })), moved = part([...tags, ...walls], AREA).slice(0, tags.length);
      const at = tags.map((tag, k) => ({ ...tag, x: tag.x + moved[k]!.x, y: tag.y + moved[k]!.y })); if (places.length === 2) assert.ok(Math.abs(at[0]!.x - at[1]!.x) >= 91.5 || Math.abs(at[0]!.y - at[1]!.y) >= 45.5, `they touch at ${i}`);
      const drift = Math.max(...tags.map((tag, k) => Math.hypot(tag.x - (was?.[k]![0] ?? tag.x), tag.y - (was?.[k]![1] ?? tag.y)))); if (before) at.forEach((now, k) => { const leap = Math.hypot(now.x - before![k]!.x, now.y - before![k]!.y); assert.ok(leap <= drift * 2.5 + 0.6, `a leap of ${leap.toFixed(1)} px at ${i} where the view moved ${drift.toFixed(1)}`); }); before = at.map(({ x, y }) => ({ x, y })); was = tags.map(({ x, y }) => [x, y]);
    }
  }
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
  assert.deepEqual(shares(7, [claim(0), claim(7)]), [0, 7], 'a badge that says nothing was won is believed');
  assert.deepEqual(shares(300, [claim(0, 100), claim(100, 100)]), [100, 200], 'profit only, and none for one of them');
  assert.deepEqual(shares(100, [claim(undefined, 50), claim(100, 50)]), [0, 0].map(() => 50), 'a badge that has not come up yet is not a nought');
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

test('the board is large, its cards lie clear of one another, and of the pot, with one row or two', () => {
  for (const two of [false, true]) {
    const scale = two ? LAYOUT.boards.scale : LAYOUT.board.scale, wide = CARD.width * scale, tall = CARD.height * scale, rows = two ? [0, 1] : [0], ground = boardGround(two, 0);
    for (const row of rows) for (let column = 1; column < 5; column++) assert.ok(boardSpot(column, row, two).x - boardSpot(column - 1, row, two).x >= wide, 'cards side by side do not overlap');
    if (two) assert.ok(boardSpot(0, 1, true).z - boardSpot(0, 0, true).z >= tall - 1e-9, 'and neither do the rows');
    assert.ok(boardSpot(0, 0, two).z - tall / 2 > LAYOUT.pot.z + 0.05, 'the pot keeps its place above them'); assert.ok(ground.left < ground.right && ground.top < ground.foot);
  }
});

/* ---------- hands and folds ---------- */
import { clearWay, flying, FOLDS, nextFold, pushing, throwing, TURNS, wielding, type FoldStyle } from '../src/salon/game/folds';
import { boardGround, clearing, collection, delivery, handFor, pushed, route, shoved, swept } from '../src/salon/game/slide';
import { boardScale, plateSpot, pointing, shownScale, shownSpot, SNAP, snapped, stackOf, type Spot } from '../src/salon/game/seating';
import { CARD } from '../src/salon/props/cards';
import { Countdown, type Bar } from '../src/salon/hud/clock';
import { opening, settle, stack, type Seeker } from '../src/salon/hud/settle';
import { eased, give, WRIST } from '../src/salon/people/body';
import { Vector3 } from 'three';
import { inwardOf, surfaceAt, clearanceAt } from '../src/salon/world/table';

test('two folds, a push and a throw, about as often, and never three of a kind while there is room for either', () => {
  let recent: FoldStyle[] = []; const seen: FoldStyle[] = [];
  for (let i = 0; i < 3000; i++) { const style = nextFold(recent, (i * 0.618034) % 1); seen.push(style); recent = [style, ...recent.slice(0, 1)]; }
  assert.deepEqual([...new Set(seen)].sort(), [...FOLDS].sort()); for (const style of FOLDS) assert.ok(seen.filter((one) => one === style).length > 1200, style);
  for (let i = 2; i < seen.length; i++) assert.ok(new Set(seen.slice(i - 2, i + 1)).size > 1, `three times running at ${i}`);
  for (const roll of [0, 0.999999, 1]) assert.ok(FOLDS.includes(nextFold(['push'], roll)));
  for (let i = 0; i < 50; i++) assert.equal(nextFold(['throw', 'throw'], i / 50, false), 'throw', 'nobody slides cards into something');
});

test('a throw is picked up, drawn back and let go: the cards are in the hand until then, and only spin after', () => {
  assert.ok(Math.abs(TURNS) >= 1.5, 'thrown cards plainly spin');
  for (const distance of [0.35, 0.7, 1.1, 1.4, 1.8]) {
    const plan = throwing(distance), dt = 1 / 240; let before = 0, highest = 0, back = 0, speed = 0, fastest = 0, cocked = 0;
    for (let t = 0; t <= plan.total + 0.2; t += dt) {
      const cards = flying(plan, t), hand = wielding(plan, t); highest = Math.max(highest, cards.high); back = Math.min(back, cards.along); if (t < plan.leave) cocked = Math.max(cocked, hand.wrist); assert.ok(cards.high >= -1e-9, 'never through the cloth');
      if (t <= plan.leave) { assert.equal(cards.turned, 0, 'nothing spins between two fingers'); assert.ok(Math.abs(cards.along - hand.along) < 1e-9 && Math.abs(cards.high - hand.high) < 1e-9, 'hand and cards are together'); }
      // They are in the air for the whole of the first turn: a card spinning on the cloth looks pushed.
      if (cards.turned > 0 && cards.turned * Math.abs(TURNS) < 1) assert.ok(cards.high > 0.01, `spinning on the table at ${t.toFixed(3)} over ${distance}`);
      const now = (cards.along - before) / dt; if (t > dt) assert.ok(Math.abs(now - speed) < Math.max(0.3, fastest * 0.14), `no jolt at ${t.toFixed(3)} over ${distance}`); speed = now; fastest = Math.max(fastest, now); before = cards.along;
    }
    const end = flying(plan, plan.total + 1); assert.ok(Math.abs(end.along - distance) < 1e-6 && end.high === 0 && Math.abs(end.turned - 1) < 1e-6, 'they stop where the discards lie, having done their turns');
    assert.ok(back < -0.045 && highest > 0.14 && cocked > 0.99, 'plainly lifted, drawn back, and the wrist cocked first'); assert.ok(plan.flick < 0.32, `a snap, not a shove: ${plan.flick.toFixed(2)} s`); assert.ok(fastest < 3.4, `thrown, not shot: ${fastest.toFixed(2)} m/s`);
  }
});

test('a push slides with the hand, slows down smoothly, and is chosen only where the way is clear', () => {
  for (const distance of [0.35, 0.7, 1.4]) {
    const slide = pushing(distance), dt = 1 / 240; let before = 0;
    for (let t = 0; t <= slide.push + slide.glide + 0.2; t += dt) { const at = shoved(slide, t); assert.ok(at >= before - 1e-12, 'never backwards'); before = at; if (t < slide.push) assert.ok(Math.abs(pushed(slide, t) - at) < 1e-9, 'the hand has hold of them until they go'); }
    assert.ok(Math.abs(before - distance) < 1e-6);
  }
  const from = { x: 0, z: 0.4 }, to = LAYOUT.muck; assert.equal(clearWay(from, to, 'one', []), false, 'not through the board'); assert.equal(clearWay(from, to, 'none', []), true); assert.equal(clearWay(from, to, 'none', [{ x: 0.2, z: -0.035, r: 0.06 }]), false, 'nor through somebody\'s cards');
});

test('the turn and the river come off the deck, over and down in one movement that never stops or jumps', () => {
  let before = snapped(0), fastest = 0; assert.deepEqual([before.along, before.turned], [0, 0]);
  for (let i = 1; i <= 120; i++) { const now = snapped(i / 120); assert.ok(now.along >= before.along && now.turned >= before.turned, 'only ever forward'); assert.ok(now.high >= -1e-9); fastest = Math.max(fastest, now.along - before.along); before = now; }
  assert.ok(Math.abs(before.along - 1) < 1e-9 && Math.abs(before.turned - 1) < 1e-9 && before.high < 1e-3); assert.ok(fastest < 0.035, 'no leap between two frames');
  const half = snapped(0.5); assert.ok(half.along > 0.3 && half.turned > 0.3 && half.turned < 1, 'it turns while it travels, not before and not after'); assert.ok(SNAP.bring < 0.9, 'swift');
});

/* ---------- chips under hands ---------- */
const ring = (JSON.parse(readFileSync('public/salon/salon.json', 'utf8')) as { seats: Spot[] }).seats;
test('every bet is gathered under one of the dealer\'s hands, round the board and not across it', () => {
  const bets = ring.map((seat, chair) => ({ chair, x: seat.x * 0.62, z: seat.z * 0.27 }));
  for (const board of ['none', 'one', 'two'] as const) {
    const plan = collection(bets, board), met = plan.strokes.flatMap(({ marks }) => [...marks.keys()]).sort((a, b) => a - b); assert.deepEqual(met, bets.map(({ chair }) => chair), 'nobody\'s chips are left behind, none are taken twice');
    const ground = board === 'none' ? undefined : boardGround(board === 'two', 0);
    for (const stroke of plan.strokes) { let last = -1; for (let t = 0; t <= plan.begin + plan.length; t += 0.02) { const gone = swept(plan, stroke, t); assert.ok(gone >= last); last = gone; const { x, z } = stroke.track.at(gone); if (ground) assert.ok(!(x > ground.left && x < ground.right && z > ground.top && z < ground.foot), `a ${stroke.side} hand crosses the cards at ${x.toFixed(2)}, ${z.toFixed(2)}`); } const end = stroke.track.at(stroke.track.length); assert.ok(Math.hypot(end.x - LAYOUT.pot.x, end.z - LAYOUT.pot.z) < 0.25, 'they end at the pot'); }
  }
  assert.equal(handFor(3), 'right'); assert.equal(handFor(8), 'left', 'nobody reaches across themselves');
});
test('a pot goes round the board to its winner, who draws it in', () => {
  const inside = ({ x, z }: { x: number; z: number }, two: boolean): boolean => { const { left, right, top, foot } = boardGround(two, 0); return x > left && x < right && z > top && z < foot; };
  for (const two of [false, true]) for (const chair of ring.keys()) {
    const seat = ring[chair]!, own = stackOf(chair), home = { x: seat.x - seat.nx * own.inward, z: seat.z - seat.nz * own.inward }, meet = { x: seat.x * 0.62, z: seat.z * 0.62 }; if (inside(home, two) || inside(meet, two)) continue;
    const { out, draw } = delivery(chair, LAYOUT.pot, meet, home, two ? 'two' : 'one'); for (let i = 0; i <= 60; i++) assert.ok(!inside(out.at((out.length * i) / 60), two), `chips for chair ${chair} go over the cards`);
    const end = draw.at(draw.length); assert.ok(Math.hypot(end.x - home.x, end.z - home.z) < 0.02, 'and end in their stack');
  }
  assert.ok(route({ x: 0, z: -0.235 }, { x: 0, z: 0.5 }, 'one').length > 2); for (const two of [false, true]) { const { strokes } = clearing(two); assert.deepEqual(strokes.map(({ side }) => side).sort(), ['left', 'right'], 'the board is taken in with both hands'); }
});
test('a wrist gives up to a point and never past it, whatever is asked', () => {
  for (let i = 0; i < 400; i++) { const a = i * 0.7, b = (i % 37) / 37 * Math.PI, asked = new Vector3(Math.cos(b), Math.sin(b) * Math.cos(a), Math.sin(b) * Math.sin(a)), got = eased(asked, new Vector3()); assert.ok(Math.abs(got.length() - 1) < 1e-6); assert.ok(Math.acos(Math.min(1, got.x)) <= WRIST.in[1] + 1e-6); assert.ok(Math.abs(Math.asin(got.z)) <= WRIST.side[1] + 0.02, 'hardly any of it sideways'); }
  assert.equal(give(0.2, 0.4, 0.7), 0.2); assert.ok(give(3, 0.4, 0.7) < 0.7);
});

/* ---------- what is written on the table ---------- */
test('shown hands lie side by side and face you, whoever turned them over', () => {
  for (const [chair, seat] of ring.entries()) for (const count of [2, 4, 5]) { const spots = Array.from({ length: count }, (_, index) => shownSpot(seat, chair, index, count)); spots.slice(1).forEach((spot, index) => { assert.ok(spot.x - spots[index]!.x >= CARD.width * shownScale(count, chair) * (count < 3 ? 1 : 0.68) - 1e-9, 'every rank can be read'); assert.equal(spot.z, spots[index]!.z); }); }
});
test('the arrow points at whoever is to act, and neither it nor the figure lies on the board', () => {
  for (const [chair, seat] of ring.entries()) for (const standing of [false, true]) {
    const { x, z, turn, long, figure } = pointing(seat, chair, standing), tip = { x: x - Math.sin(turn) * long / 2, z: z - Math.cos(turn) * long / 2 }, ground = boardGround(false, 0); assert.ok(Math.hypot(tip.x - seat.x, tip.z - seat.z) < Math.hypot(x - seat.x, z - seat.z), `chair ${chair}: towards them`);
    assert.ok(figure.x + figure.wide / 2 < ground.left || figure.x - figure.wide / 2 > ground.right || figure.z + figure.long / 2 < ground.top || figure.z - figure.long / 2 > ground.foot, `chair ${chair}: the seconds are clear of the cards`);
  }
});
test('the countdown finds the seconds from PokerNow\'s bar, never counts up, and knows them at once on the next turn', () => {
  const bar = (seat: string, ordinary: number, bank: number, gone: number): Bar => { const all = ordinary + bank; return { seat, normal: (Math.max(0, ordinary - gone) / all) * 100, bank: (Math.max(0, Math.min(bank, all - gone)) / all) * 100, red: all - gone < 5 }; };
  for (const every of [0.1, 1]) {
    const clock = new Countdown(); let shown = Infinity, first: number | undefined;
    for (let t = 0; t < 49; t += 0.1) { const gone = Math.floor(t / every + 1e-6) * every, { seconds, state } = clock.read(bar('a', 20, 30, gone), 100 + t); if (seconds !== undefined) { first ??= t; assert.ok(seconds <= shown + 1e-9, 'only ever down'); shown = seconds; assert.ok(Math.abs(seconds - (50 - t)) < 1.6, `${seconds.toFixed(1)} said with ${(50 - t).toFixed(1)} left`); } assert.equal(state, 50 - t < 4.9 ? 'low' : 50 - t > 5.2 && t > 20 + every ? 'bank' : state); }
    assert.ok(first! < 4, 'known within a few seconds'); const next = clock.read(bar('b', 20, 60, 0), 200); assert.ok(Math.abs(next.seconds! - 80) < 1.5, `another player, another bank: ${next.seconds}`);
    clock.read(bar('b', 20, 60, 5), 205); const again = clock.read(bar('b', 20, 55, 0), 206); assert.ok(Math.abs(again.seconds! - 75) < 1.5, 'the same player\'s next turn is a new one');
  }
  const late = new Countdown(); assert.equal(late.read(bar('c', 20, 0, 12), 0).seconds, undefined, 'nothing is made up before it is known');
});
test('extra time shows on the countdown the moment it is given, whichever part of the bar it is added to', () => {
  // The page redraws the bar ten times a second, each part as a share of all the time the turn now has.
  for (const [ordinary, bank, extra, added, asked] of [[15, 0, 15, 'bank', 4], [15, 0, 30, 'bank', 11], [20, 10, 30, 'bank', 6], [30, 0, 30, 'normal', 12], [20, 30, 30, 'bank', 26], [10, 0, 60, 'bank', 8.5], [15, 15, 15, 'normal', 9]] as const) for (const known of [true, false]) {
    const clock = new Countdown(), run = (from: number, until: number, seat: string, begin: number, pressed = Infinity, check?: (left: number, seconds: number | undefined, t: number) => void): void => {
      for (let t = from; t < until; t += 1 / 30) {
        const at = Math.floor(t * 10) / 10, more = at >= pressed ? extra : 0, n = ordinary + (added === 'normal' ? more : 0), b = bank + (added === 'bank' ? more : 0), all = n + b;
        const normal = Math.max(0, n - at), spare = Math.max(0, Math.min(b, all - at)), { seconds } = clock.read({ seat, normal: (normal / all) * 100, bank: (spare / all) * 100, red: false }, begin + t); check?.(normal + spare, seconds, t);
      }
    };
    if (known) run(0, 5, 'x', 0);
    const what = `${ordinary}+${bank}, ${extra} more to the ${added} part after ${asked} s, ${known ? 'at a table already timed' : 'the first turn seen'}`; let said = 0;
    run(0, asked + 9 < ordinary + bank + extra ? asked + 9 : ordinary + bank + extra - 0.2, 'y', 100, asked, (left, seconds, t) => { if (t < asked ? !known && t < 4 : !known && t < asked + 2.5) return; assert.ok(seconds !== undefined && Math.abs(seconds - left) < 1.3, `${what}: ${seconds?.toFixed(1)} said with ${left.toFixed(1)} left, ${t.toFixed(1)} s in`); if (t > asked + 0.2) said++; }); assert.ok(said > 100, what);
  }
});
test('every turn starts its own countdown, even when the same player is last on one street and first on the next', () => {
  const clock = new Countdown(), bar = (gone: number): Bar => ({ seat: 'a', normal: Math.max(0, 1 - gone / 20) * 100, bank: 0, red: false }); for (let t = 0; t < 6; t += 0.1) clock.read(bar(t), t, 'a/flop');
  // Checked after a blink: the bar had hardly moved.
  assert.ok(clock.read(bar(0.2), 6, 'a/turn').seconds! > 19); assert.ok(clock.read(bar(0.1), 6.6, 'a/river').seconds! > 19, 'the board says that this is another turn');
  for (let t = 0; t < 8; t += 0.1) clock.read(bar(t), 7 + t, 'a/river'); assert.ok(Math.abs(clock.read(bar(8), 15, 'a/river').seconds! - 12) < 0.6);
  clock.rest(); assert.ok(clock.read(bar(0), 15.1, 'a/river').seconds! > 19, 'and so does the bar having gone in between');
  // While the game is paused the bar stands still, and so does the figure.
  for (let t = 0; t < 5; t += 0.1) clock.read(bar(t), 20 + t, 'a/next'); const before = clock.read(bar(5), 25, 'a/next').seconds!; let after = 0; for (let t = 25; t < 60; t += 0.1) after = clock.read(bar(5), t, 'a/next').seconds!; assert.ok(Math.abs(before - after) < 1.3); for (let t = 0; t < 4; t += 0.1) after = clock.read(bar(5 + t), 60 + t, 'a/next').seconds!; assert.ok(Math.abs(after - 11) < 0.8, `${after}`);
});
test('every plate gets a place of its own, stays in seat order, and does not move when hands are shown', () => {
  const area = { left: 8, right: 992, top: 8, bottom: 552 }, menu = { left: 30, right: 83, top: 30, bottom: 178 }, chat = { left: 28, right: 429, top: 432, bottom: 550 }, plate = (side: -1 | 1, round: number, x: number, y: number): Seeker => ({ at: (t) => ({ x: x + (500 - x) * t * 0.4, y: y + (300 - y) * t * 0.3 }), left: 34, right: 34, up: 35, over: 14, spare: side < 0 ? { left: 0, right: 90 } : { left: 90, right: 0 }, seat: { side, round } });
  const plates = [plate(-1, 0, 315, 239), plate(1, 0, 653, 238), plate(-1, 1, 126, 259), plate(1, 1, 872, 258), plate(-1, 2, -60, 340), plate(1, 2, 1100, 350), plate(-1, 3, -200, 470), plate(1, 3, 1200, 520)], ends = settle(plates, [menu, chat], [], area);
  ends.forEach((at, index) => { const own = plates[index]!, box = { left: at.x - own.left, right: at.x + own.right, top: at.y - own.up, bottom: at.y }; assert.ok(box.left >= area.left && box.right <= area.right && box.bottom <= area.bottom, 'inside the window'); for (const wall of [menu, chat]) assert.ok(box.right <= wall.left || box.left >= wall.right || box.bottom <= wall.top || box.top >= wall.bottom, 'off the page\'s buttons'); ends.slice(index + 1).forEach((other) => assert.ok(Math.abs(other.x - at.x) >= 68 || Math.abs(other.y - at.y) >= 35, 'not on another')); });
  for (const side of [0, 1]) { const ys = ends.filter((_, index) => index % 2 === side).map(({ y }) => y); assert.deepEqual([...ys].sort((a, b) => a - b), ys, 'names go down the window in the order people sit'); }
  assert.deepEqual(settle(plates.map((own, index) => ({ ...own, was: ends[index]! })), [menu, chat], [], area), ends, 'worked out again, nothing moves');
  for (const [chair, seat] of ring.entries()) { const edge = plateSpot(seat, chair); assert.ok(Math.hypot(edge.x - seat.x, edge.z - seat.z) < 0.2, 'it belongs on the edge in front of its owner'); }
});
test('plates of people behind you wait in order in a column that always fits', () => {
  const room = opening([{ left: 0, right: 80, top: 30, bottom: 178 }, { left: 0, right: 400, top: 432, bottom: 550 }], 6, 554); assert.deepEqual(room, { top: 178, bottom: 432 });
  for (const count of [1, 3, 6, 9]) { const column = Array.from({ length: count }, (_, index) => ({ y: [900, 200, 300, 250, 420, 100, 700, 330, 0][index]!, h: 50 })), { ys, scale } = stack(column, room.top, room.bottom); let above = room.top; for (const y of ys) { assert.ok(y - 50 * scale >= above - 1e-6 || scale === 0.55, 'one under another'); above = y; } assert.ok(ys.at(-1)! <= room.bottom + 1e-6); assert.ok(scale <= 1 && scale >= 0.55); }
  assert.ok(boardScale(true) < boardScale(false));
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

import { beside } from '../src/salon/hud/hint';
import { roomPreferences } from '../src/storage/room';
test('what is said about your cards goes beside them, wherever there is room, and stays where it is', () => {
  const window = { width: 1200, height: 800 }, cards = { left: 500, right: 600, top: 600, bottom: 670 }, size = { w: 200, h: 70 }, right = { left: 670, right: 900, top: 560, bottom: 640 }, left = { left: 380, right: 480, top: 620, bottom: 700 }, over = { left: 480, right: 700, top: 500, bottom: 560 };
  assert.deepEqual(beside(cards, size, [], window), { side: 'right', x: 614, y: 600 }); assert.equal(beside(cards, size, [right], window)!.side, 'left'); assert.equal(beside(cards, size, [right, left], window)!.side, 'over');
  assert.equal(beside(cards, size, [right, left, over], window), undefined, 'with no room it is not said at all'); assert.equal(beside(cards, size, [], window, 'left')!.side, 'left', 'it does not jump back once it has a place'); assert.equal(beside(cards, size, [left], window, 'left')!.side, 'right');
  assert.equal(beside({ left: 900, right: 1000, top: 600, bottom: 670 }, size, [], window)!.side, 'left', 'never past the edge of the window');
});

test('a hand that has left the table is not acted out when it is shown', () => {
  const back = [undefined, undefined], queens = [{ rank: 'Q', suit: 'spades' }, { rank: 'Q', suit: 'diamonds' }] as SeatState['hand'], mine = [{ rank: 'A', suit: 'hearts' }, { rank: 'J', suit: 'hearts' }] as SeatState['hand'];
  const three = table([seat(1, { you: true, hand: mine }), seat(4, { hand: back }), seat(6, { folded: true })], { pot: 90 });
  assert.deepEqual(step(three, table([seat(1, { you: true, hand: mine }), seat(4, { hand: back }), seat(6, { folded: true, hand: queens })], { pot: 90 })), [], 'folded, and shown after all');
  const folded = table([seat(1, { you: true, folded: true, hand: mine }), seat(4, { hand: back }), seat(6, { hand: back })], { pot: 90, showing: [false, false] });
  assert.deepEqual(step(folded, { ...folded, showing: [true, true] }), [], 'yours too');
  // Everyone else folds: the winner's cards go as the pot is pushed, and are never laid open.
  const last = table([seat(1, { you: true, folded: true, hand: mine }), seat(4, { hand: back }), seat(6, { folded: true })], { pot: 90 });
  assert.deepEqual(step(last, table([seat(1, { you: true, folded: true, hand: mine }), seat(4, { hand: queens, winner: true, stack: 1090 }), seat(6, { folded: true })])), [{ type: 'award', chairs: [3], amount: 90, muck: 3 }]);
  const yours = table([seat(1, { you: true, hand: mine }), seat(4, { folded: true }), seat(6, { folded: true })], { pot: 90 });
  assert.deepEqual(step(yours, table([seat(1, { you: true, hand: mine, winner: true, stack: 1090 }), seat(4, { folded: true }), seat(6, { folded: true })], { showing: [false, false] })), [{ type: 'award', chairs: [0], amount: 90, muck: 0 }]);
  const called = table([seat(1, { you: true, hand: mine }), seat(4, { hand: back }), seat(6, { folded: true })], { pot: 90 });
  assert.deepEqual(types(step(called, table([seat(1, { you: true, hand: mine, winner: true, stack: 1090 }), seat(4, { hand: queens }), seat(6, { folded: true })]))), ['show', 'show', 'award'], 'against somebody who stayed in, hands are turned over as ever');
});

test('the room settings are one thing everywhere, and nobody is told of their own changes', async () => {
  const kept: Record<string, unknown> = {}, ears = new Set<(changes: Record<string, { newValue?: unknown }>, area: string) => void>(), told: boolean[] = [], root = globalThis as { chrome?: unknown }, was = root.chrome;
  const put = async (items: Record<string, unknown>): Promise<void> => { Object.assign(kept, structuredClone(items)); await Promise.resolve(); for (const ear of ears) ear(Object.fromEntries(Object.entries(items).map(([key, newValue]) => [key, { newValue }])), 'local'); };
  root.chrome = { storage: { local: { get: async (key: string) => ({ [key]: kept[key] }), set: put }, onChanged: { addListener: (ear: never) => ears.add(ear), removeListener: (ear: never) => ears.delete(ear) } } };
  try {
    assert.deepEqual(await roomPreferences.read(), DEFAULTS); const stop = roomPreferences.subscribe((value) => told.push(value.muted));
    roomPreferences.write({ ...DEFAULTS, sound: 0.2 }); roomPreferences.write({ ...DEFAULTS, sound: 0.3 }); await new Promise((resolve) => setTimeout(resolve, 5)); assert.deepEqual(told, [], 'its own changes come back to it unheard'); assert.equal((await roomPreferences.read()).sound, 0.3);
    await put({ 'pnc.salon': { ...DEFAULTS, muted: true } }); assert.deepEqual(told, [true], 'somebody else\'s do not'); await put({ other: 1 }); assert.equal(told.length, 1); stop(); assert.equal(ears.size, 0);
  } finally { root.chrome = was; }
});
