import { Vector3 } from 'three';
import { createSalon as make } from '../src/salon/index';

/**
 * The Salon with its insides within reach, for `scripts/salon-test.mjs`. It takes the place
 * of the built room on the studio's page. Each check drives the room by hand, frame by frame,
 * and says what it found; what is acceptable is decided over there.
 */
type Any = any;
const page = globalThis as Any;
export const createSalon = (options: Any): Any => (page.__room = make(options));

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms)), up = (value: string): Any => ({ value, flipped: true });
const replica = (): Any => page.__pncReplica, room = (): Any => page.__room, scene = (): Any => replica().scenario.state;
/** Let the page notice what was changed on it. */
const tell = async (change?: () => void): Promise<void> => { change?.(); replica().scenario.render(); await sleep(90); };
const run = async (seconds: number, each?: (frame: number) => void, rate = 30): Promise<void> => { for (let frame = 0; frame < seconds * rate; frame++) { replica().step(1 / rate, 1, false); each?.(frame); if (frame % 60 === 59) await sleep(0); } };
const calm = (): void => { replica().scenario.stop(); for (const seat of scene().seats) Object.assign(seat, { deciding: false, timer: undefined, folded: false, bet: undefined, winner: false, gained: undefined }); };
const hands = (): void => { for (const seat of scene().seats) seat.cards = seat.you ? [up('Ah'), up('Jh')] : [{}, {}]; };

/** Which bone each point of somebody's skin mostly follows. */
const bones = (mesh: Any): string[] => { const { skinIndex, skinWeight, position } = mesh.geometry.attributes, names = mesh.skeleton.bones.map((bone: Any) => bone.name); return Array.from({ length: position.count }, (_, i) => { let best = 0, at = 0; for (let k = 0; k < 4; k++) { const weight = skinWeight.getComponent(i, k); if (weight > best) { best = weight; at = skinIndex.getComponent(i, k); } } return names[at] ?? ''; }); };

/** How deep the skin of the dealer's hands goes into the deck, in millimetres, through a whole hand. */
async function deck(): Promise<Record<string, number>> {
  calm(); const crowd = room().crowd, { dealer, pack } = crowd, skin: { mesh: Any; i: number }[] = dealer.meshes.flatMap((mesh: Any) => bones(mesh).flatMap((name, i) => (/^[LR]_(Hand|Finger)/.test(name) ? [{ mesh, i }] : []))), point = new Vector3(), into = pack.matrixWorld.clone(), worst: Record<string, number> = {};
  const deep = (): number => {
    let most = 0; dealer.root.updateWorldMatrix(true, true); for (const mesh of dealer.meshes) mesh.skeleton.update();
    for (const box of [pack, ...crowd.halves]) { if (!box.visible) continue; box.updateWorldMatrix(true, false); into.copy(box.matrixWorld).invert(); const { width, height, depth } = box.geometry.parameters; for (const { mesh, i } of skin) { mesh.getVertexPosition(i, point); point.applyMatrix4(mesh.matrixWorld).applyMatrix4(into); most = Math.max(most, Math.min(width / 2 - Math.abs(point.x), height / 2 - Math.abs(point.y), depth / 2 - Math.abs(point.z)) * 1000); } }
    return most;
  };
  const watch = async (name: string, seconds: number, change?: () => void): Promise<void> => { if (change) await tell(change); worst[name] = 0; await run(seconds, (frame) => { if (frame % 2 === 0) worst[name] = Math.max(worst[name]!, deep()); }); worst[name] = Math.round(worst[name]! * 10) / 10; };
  const state = scene(), board = (...cards: string[]): void => { state.board = cards.map(up); };
  await watch('clear', 3, () => replica().scenario.clear()); await watch('rest', 1.5); await watch('deal', 4, () => { calm(); hands(); });
  await watch('collect and flop', 5, () => { for (const seat of state.seats) seat.bet = undefined; state.pot = 200; board('Ks', '7c', '2d'); }); await watch('turn', 3, () => board('Ks', '7c', '2d', '9h')); await watch('river', 3, () => board('Ks', '7c', '2d', '9h', '3s'));
  await watch('push the pot', 4, () => { state.pot = 0; Object.assign(state.seats[3], { winner: true, gained: 200, stack: state.seats[3].stack + 200 }); }); await watch('clear and shuffle', 5, () => replica().scenario.clear());
  return worst;
}

const sides = new Map<Any, [Any, number, number, number, string][]>(), at = new Vector3();
/** Hands and forearms, triangle by triangle. */
const triangles = (body: Any): [Any, number, number, number, string][] => { let list = sides.get(body); if (list) return list; list = []; for (const mesh of body.meshes) { const own = bones(mesh).map((name) => /^([LR])_(Hand|Finger|Forearm)/.exec(name)?.[1] ?? ''), { index } = mesh.geometry; for (let i = 0; i < index.count; i += 3) { const [a, b, c] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)]; if (own[a] && own[a] === own[b] && own[b] === own[c]) list.push([mesh, a, b, c, own[a]!]); } } sides.set(body, list); return list; };
interface Column { x: number; z: number; top: number }
/** Somebody's own chips, as the columns they stand in. */
const columns = (chair: number): Column[] => { const found: Column[] = []; for (const { x, y, z } of room().director.chips.get(`stack:${chair}`)) { const same = found.find((one) => Math.hypot(one.x - x, one.z - z) < 0.01); if (same) same.top = Math.max(same.top, y + 0.0042); else found.push({ x, z, top: y + 0.0042 }); } return found; };
/** The deepest any point of these arms is in a stack: the shorter way out, up or sideways. */
const inside = (body: Any, stacks: Column[]): number => {
  let most = 0; for (const mesh of body.meshes) mesh.skeleton.update(); const seen = new Map<Any, Set<number>>(); for (const [mesh, a, b, c] of triangles(body)) { const set = seen.get(mesh) ?? new Set<number>(); seen.set(mesh, set.add(a).add(b).add(c)); }
  for (const [mesh, list] of seen) for (const i of list) { mesh.getVertexPosition(i, at); at.applyMatrix4(mesh.matrixWorld); for (const { x, z, top } of stacks) if (at.y < top) most = Math.max(most, Math.min(top - at.y, 0.0245 - Math.hypot(at.x - x, at.z - z)) * 1000); } return most;
};
/** The same for cards. */
const over = (cards: Any[], stacks: Column[]): number => { let most = 0; for (const { mesh } of cards) { if (!mesh.parent || !mesh.visible) continue; mesh.updateWorldMatrix(true, false); for (let i = -3; i <= 3; i++) for (let j = -4; j <= 4; j++) { at.set((i / 3) * 0.047, (j / 4) * 0.0657, 0).applyMatrix4(mesh.matrixWorld); for (const { x, z, top } of stacks) if (at.y < top) most = Math.max(most, Math.min(top - at.y, 0.0245 - Math.hypot(at.x - x, at.z - z)) * 1000); } } return most; };

/** How far two cards lying on the cloth overlap, seen from above (millimetres). */
const laps = (one: Any, two: Any): number => {
  if (Math.abs(one.mesh.position.y - two.mesh.position.y) > 0.02) return 0; const [a, b] = [one, two].map(({ mesh }) => { mesh.updateWorldMatrix(true, false); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => at.set(i! * 0.047, j! * 0.0657, 0).applyMatrix4(mesh.matrixWorld).toArray() as number[]); }); let least = Infinity;
  if (!a || !b) return 0; for (const side of [a, b]) for (const i of [0, 1]) { const x = side[i + 1]![0]! - side[i]![0]!, z = side[i + 1]![2]! - side[i]![2]!, long = Math.hypot(x, z), along = (corners: number[][]): number[] => corners.map((corner) => (corner[2]! * x - corner[0]! * z) / long), p = along(a), q = along(b); least = Math.min(least, Math.max(...p) - Math.min(...q), Math.max(...q) - Math.min(...p)); }
  return Math.max(0, least * 1000);
};

/** Folds from every chair, both ways: whose hands the cards pass through, how high they go, how far they turn, and how deep the hand that folds, or the cards, go into its owner's chips (millimetres), and how far the cards slide over anybody else's. With a small stack and a large one. */
async function folds(from: number, to: number): Promise<{ chair: number; style: string; through: string[]; high: number; turned: number; chips: number; over: number }[]> {
  calm(); const { crowd, director } = room(), found: { chair: number; style: string; through: string[]; high: number; turned: number; chips: number; over: number }[] = [], palm = new Vector3(), corner = [new Vector3(), new Vector3(), new Vector3()], into = crowd.pack.matrixWorld.clone();
  const crossed = (cards: Any[], chair: number): string[] => {
    const people: [string, Any][] = [['dealer', crowd.dealer], ...[...crowd.guests].filter(([other, guest]) => other !== chair && guest.body && guest.state === 'seated').map(([other, guest]): [string, Any] => [`chair ${other}`, guest.body])], hit: string[] = [];
    for (const [who, body] of people) for (const side of ['L', 'R']) {
      body.bones.get(`${side}_Hand`).getWorldPosition(palm); const near = cards.filter((card) => card.mesh.getWorldPosition(at).distanceTo(palm) < 0.3); if (!near.length) continue; for (const mesh of body.meshes) mesh.skeleton.update();
      for (const card of near) { card.mesh.updateWorldMatrix(true, false); into.copy(card.mesh.matrixWorld).invert(); if (triangles(body).some(([mesh, a, b, c, own]) => { if (own !== side) return false; const [p, q, r] = [a, b, c].map((i, k) => { mesh.getVertexPosition(i, corner[k]!); return corner[k]!.applyMatrix4(mesh.matrixWorld).applyMatrix4(into); }) as [Vector3, Vector3, Vector3]; return Math.min(p.z, q.z, r.z) < -0.0015 && Math.max(p.z, q.z, r.z) > 0.0015 && Math.abs(p.x + q.x + r.x) / 3 < 0.043 && Math.abs(p.y + q.y + r.y) / 3 < 0.0617; })) hit.push(`${who} ${side}`); }
    }
    return hit;
  };
  const { random } = Math;
  for (let chair = from; chair <= to; chair++) for (const [style, stack] of [['push', 940], ['push', 48650], ['throw', 48650]] as const) {
    await tell(() => replica().scenario.clear()); await run(0.7); await tell(() => { calm(); hands(); for (const one of scene().seats) one.stack = stack; }); await run(5);
    const sitter = director.last.view.sitters.get(chair), seat = sitter && scene().seats.find((one: Any) => one.position === sitter.position); if (!seat) continue;
    Math.random = () => (style === 'push' ? 0.1 : 0.9); director.folds = []; const mine: Any[] = [...director.holes.get(chair)], rest = mine[0].mesh.position.y, through = new Set<string>(); await tell(() => { seat.cards = []; seat.folded = true; });
    let used = '', high = 0, turned = 0, chips = 0, lap = 0, before: number | undefined; const others: Any[] = [...director.holes].filter(([other]: [number, Any]) => other !== chair).flatMap(([, list]: [number, Any]) => list); const facing = new Vector3(), body = chair ? crowd.guests.get(chair).body : crowd.you.body, stacks = columns(chair);
    await run(2.5, (frame) => {
      used ||= director.folds[0] ?? ''; if (frame % 3 === 0) chips = Math.max(chips, inside(body, stacks), over(mine, stacks)); const out = mine.filter((card) => card.mesh.parent && card.mesh.visible); if (!out.length) return; for (const card of out) for (const other of others) if (other.mesh.parent) lap = Math.max(lap, laps(card, other)); high = Math.max(high, out[0].mesh.position.y - rest);
      const { x, z } = facing.set(0, 1, 0).applyQuaternion(out[0].mesh.quaternion), heading = Math.atan2(x, z); if (before !== undefined) { const by = Math.abs(((heading - before + Math.PI * 3) % (Math.PI * 2)) - Math.PI); if (by < 2.6) turned += by; } before = heading; if (frame % 2 === 0) for (const who of crossed(out, chair)) through.add(who);
    }, 40);
    Math.random = random; found.push({ chair, style: used || 'none', through: [...through], high: Math.round(high * 1000), turned: Math.round((turned * 180) / Math.PI), chips: Math.round(chips), over: Math.round(lap) });
  }
  return found;
}

/**
 * Everybody at the table for the length of every way they sit and everything they do meanwhile, and then knocking and turning
 * their cards over, with as many chips as they can have in front of them: how deep an arm goes into them (millimetres). Who
 * sits where is a matter of chance, so each person is held against the chips the way they stand at your left and the way they
 * stand everywhere else, wherever they sit: `person/seat`. How far they lean in and where they look are chance as well,
 * so they are given: everybody looks as far to one side as a head goes, which must not take their arms along.
 */
async function chips(lean: number, turn: 1 | -1): Promise<{ people: number; found: Record<string, Record<string, number>> }> {
  calm(); hands(); const { crowd, director } = room(), found: Record<string, Record<string, number>> = {}; await tell(() => { for (const seat of scene().seats) seat.stack = 48650; }); await run(5);
  const people: [number, Any, number][] = [...crowd.guests].map(([chair, guest]: [number, Any]) => [chair, guest.body, guest.face]); for (const [chair, guest] of crowd.guests) { const { x, z, nx, nz } = director.seat(chair); Object.assign(guest, { aside: 1e9, glance: 1e9 }); guest.body.lean = lean; guest.body.gaze = new Vector3(x + turn * nz * 3 - nx * 0.6, 1.1, z - turn * nx * 3 - nz * 0.6); }
  const moved = (from: number, to: number): Column[] => { const one = director.seat(from), two = director.seat(to); return columns(from).map(({ x, z, top }) => { const dx = x - one.x, dz = z - one.z, deep = -(dx * one.nx + dz * one.nz), right = dx * one.nz - dz * one.nx; return { x: two.x - two.nx * deep + two.nz * right, z: two.z - two.nz * deep - two.nx * right, top }; }); };
  const stacks = people.flatMap(([chair, body, face]) => [1, 5].map((like): [string, Any, Column[]] => [`${face}/${like} in ${chair}`, body, moved(like, chair)]));
  const look = (name: string): void => { for (const [who, body, stack] of stacks) { const deep = Math.round(inside(body, stack)); if (deep > 0) (found[name] ??= {})[who] = Math.max(found[name]![who] ?? 0, deep); } };
  for (const name of crowd.ways) { const clip = crowd.clips.get(name); for (const [, body] of people) body.play(clip, { loop: true, fade: 0.5 }); /* At the pace of a screen: bodies have weight, and overshoot if time jumps. */ await run(clip.length + 0.5, (frame) => { if (frame > 20 && frame % 6 === 0) look(name); }); }
  for (const [, body] of people) body.play(crowd.clips.get('neutral'), { loop: true, fade: 0.4 }); await run(1); for (const [chair] of people) crowd.check(chair, 0); await run(2, (frame) => { if (frame % 2 === 0) look('knock'); });
  await run(1); const state = scene(); await tell(() => { let next = 0; const ranks = 'Qs Qd 7h 6h Kh 9s 8s 2c 2h 4d 4s 6c 7c Jc Js 3d 3h Ad As Qc'.split(' '); state.board = ['Ts', '5c', 'Kc', '9d', '2d'].map(up); for (const seat of state.seats) if (!seat.you) seat.cards = [up(ranks[next++]!), up(ranks[next++]!)]; }); await run(12, (frame) => { if (frame % 2 === 0) look('show'); }); return { people: new Set(people.map(([, , face]) => face)).size, found };
}

/** Everybody with a badge, most with an emoji, and the view swaying all the while: how far plates overlap, lie on the page's own controls or leap; then the same while the head turns. */
async function plates(open: boolean): Promise<Record<'swaying' | 'turning', { overlap: number; page: number; leap: number; frames: number; at: string }>> {
  calm(); hands(); const { head } = room(), state = scene(), names = ['Ak', 'Hide', 'Joe', 'MonkeyHost', 'Al', 'Christopher', 'Bo', 'T', 'Sam W', 'Quentin12'], ranks = 'Qs Qd 7h 6h Kh 9s 8s 2c 2h 4d 4s 6c 7c Jc Js 3d 3h Ad As Qc'.split(' ');
  await tell(() => { state.pot = 166; state.board = ['Ts', '5c', 'Kc'].map(up); state.seats.forEach((seat: Any, i: number) => { seat.name = names[i % 10]; seat.badges = { wins: ((i * 7) % 23) + 1, ...(i % 2 ? { buys: 1 + (i % 3) } : {}) }; if (i % 3 !== 2) seat.emoji = 'x'; if (i % 4 === 1) Object.assign(seat, { folded: true, cards: [] }); }); }); await run(7);
  if (open) { await tell(() => { state.board = ['Ts', '5c', 'Kc', '9d', '2s'].map(up); let next = 0; state.seats.forEach((seat: Any, i: number) => { if (seat.you || seat.folded) return; Object.assign(seat, { cards: [up(ranks[next++]!), up(ranks[next++]!)], handMessage: i % 2 ? 'Two Pair' : 'Pair, Q', odds: 10 + i }); }); }); await run(12); }
  const boxes = (el: Element, parts: string): DOMRect[] => [...el.querySelectorAll(parts)].map((part) => part.getBoundingClientRect()).filter((box) => box.width > 2 && box.height > 2 && box.left > -3000), meet = (a: DOMRect, b: DOMRect): number => Math.min(a.right - b.left, b.right - a.left, a.bottom - b.top, b.bottom - a.top);
  const read = (): Any[] => [...document.querySelectorAll('.table .table-player')].map((el) => { const plate = el.querySelector('.table-player-infos-ctn')?.getBoundingClientRect(); return plate && { name: el.querySelector('.table-player-name')!.textContent, seen: Number(getComputedStyle(el).opacity), x: (plate.left + plate.right) / 2, y: plate.bottom, parts: boxes(el, `.table-player-infos-ctn,.numbers-signal,.emoji-mood,.table-player-status-icon,.win-odds,.player-hand-message-ctn${el.classList.contains('you-player') ? '' : ',.table-player-cards:not(.hide-cards) .card-container.flipped'}`) }; }).filter(Boolean);
  const walls = [...document.querySelectorAll('button,a,input,textarea,form,[role="button"],.blind-value-ctn,.replica-chrome>*')].filter((el) => !el.closest('.table,[data-pnc-overlay],.replica-toolbar')).map((el) => el.getBoundingClientRect()).filter((box) => box.width > 3 && box.height > 3 && box.right > 0 && box.left < innerWidth && box.top < innerHeight && box.bottom > 0 && box.width * box.height < innerWidth * innerHeight * 0.3);
  const sweep = async (seconds: number, move: (part: number) => void): Promise<{ overlap: number; page: number; leap: number; frames: number; at: string }> => {
    const most = { overlap: 0, page: 0, leap: 0, frames: 0, at: '' }; let last: Any[] | undefined, before: Any[] | undefined;
    await run(seconds, (frame) => {
      const now = read(); let worst = 0; now.forEach((a, i) => { if (a.seen < 0.3) return; for (const box of a.parts) { for (const wall of walls) most.page = Math.max(most.page, meet(box, wall)); most.page = Math.max(most.page, -box.left, box.right - innerWidth, -box.top, box.bottom - innerHeight); } for (const b of now.slice(i + 1)) if (b.seen >= 0.3) for (const p of a.parts) for (const q of b.parts) if (meet(p, q) > worst) { worst = meet(p, q); if (worst > most.overlap) { most.overlap = worst; most.at = `${a.name} and ${b.name}`; } } }); if (worst > 6) most.frames++;
      // A leap is a change of pace no view makes from one frame to the next.
      if (last && before && now.length === last.length && now.length === before.length) now.forEach((a, i) => { const b = last![i], c = before![i]; if (Math.min(a.seen, b.seen, c.seen) >= 0.1) most.leap = Math.max(most.leap, Math.hypot(a.x - 2 * b.x + c.x, a.y - 2 * b.y + c.y)); }); before = last; last = now; move(frame / (seconds * 60));
    }, 60);
    for (const key of ['overlap', 'page', 'leap'] as const) most[key] = Math.round(most[key] * 10) / 10; return most;
  };
  const swaying = await sweep(6, (part) => { const t = part * Math.PI * 2; window.dispatchEvent(new PointerEvent('pointermove', { clientX: innerWidth * (0.5 + 0.48 * Math.sin(3 * t)), clientY: innerHeight * (0.5 + 0.46 * Math.sin(2 * t + 0.5)), bubbles: true })); });
  const turning = await sweep(5, (part) => head.turn(Math.sin(part * Math.PI * 2) * 0.03, 0)); head.reset(); return { swaying, turning };
}

/** People who are marked away: who is at the table, and whose chips are, as the page changes its mind. */
async function away(): Promise<Record<string, { gone: string[]; chips: boolean; named: boolean }>> {
  calm(); hands(); const { crowd, director } = room(), state = scene(), others: Any[] = state.seats.filter((seat: Any) => !seat.you), seen: Record<string, { gone: string[]; chips: boolean; named: boolean }> = {}, [first, second, third] = [others[1], others[4], others[2]];
  const look = (name: string): void => { const sitters: Any[] = [...director.view.sitters.values()], here = [...crowd.guests.values()].filter((guest: Any) => guest.body).map((guest: Any) => guest.name); seen[name] = { gone: sitters.filter((sitter) => !sitter.you && !here.includes(sitter.name)).map((sitter) => ({ [first.name]: 'first', [second.name]: 'second', [third.name]: 'third' })[sitter.name] ?? sitter.name).sort(), chips: sitters.every((sitter) => sitter.stack <= 0 || director.chips.get(`stack:${sitter.chair}`).length > 0), named: [...document.querySelectorAll('.table .table-player-infos-ctn')].filter((plate) => { const box = plate.getBoundingClientRect(); return box.left >= 0 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight; }).length === sitters.length }; };
  await tell(() => { Object.assign(first, { away: true, cards: [] }); Object.assign(second, { away: true, offline: true, cards: [] }); }); await run(14); look('two go away');
  await tell(() => { third.away = true; }); await run(4); look('a third says so in the middle of a hand'); await tell(() => { third.cards = []; }); await run(14); look('and goes when it is over');
  await tell(() => { first.away = false; }); await run(16); look('the first comes back');
  await tell(() => { first.away = true; }); await run(0.4); await tell(() => { first.away = false; }); await run(4); look('a word that flickers');
  await tell(() => { first.away = true; }); await run(3); await tell(() => { first.away = false; }); await run(26); look('back while still on the way out');
  await tell(() => { Object.assign(third, { away: false, offline: true }); }); await run(18); look('only offline'); return seen;
}

/** Standing behind a full table: how often a head comes before the community cards, one board or two. */
async function heads(two: boolean): Promise<{ covered: number; looked: number }> {
  calm(); hands(); await tell(() => { scene().board = ['Ts', '5c', 'Kc', '9d', '2s'].map(up); if (two) scene().second = ['Ah', '7c', '7d', '8s', '3h'].map(up); }); await run(5);
  const { camera, crowd, director } = room(), [a, , , d] = director.boardArea() as Vector3[], points = Array.from({ length: 11 * 7 }, (_, n) => new Vector3(a!.x + ((d!.x - a!.x) * (n % 11)) / 10, a!.y, a!.z + ((d!.z - a!.z) * Math.floor(n / 11)) / 6)), way = new Vector3(), to = new Vector3(); let covered = 0, looked = 0;
  await run(50, () => { looked++; if ([...crowd.guests.values()].some((guest: Any) => { if (!guest.body) return false; const head = guest.body.headAt().clone(); head.y += 0.095; return points.some((point) => { way.subVectors(point, camera.position); const far = way.length(); way.divideScalar(far); to.subVectors(head, camera.position); const along = to.dot(way); return along > 0 && along < far && to.addScaledVector(way, -along).length() < 0.13; }); })) covered++; }, 10);
  return { covered, looked };
}

/** When it shows who has won, where cards go that nobody has to see, and what is said beside your own. */
async function results(): Promise<Record<string, unknown>> {
  calm(); hands(); const { director } = room(), state = scene(), you: Any = state.seats.find((seat: Any) => seat.you), others: Any[] = state.seats.filter((seat: Any) => !seat.you), foe = others[3], seen: Record<string, unknown> = {};
  const el = (seat: Any): HTMLElement => document.querySelector(`.table-player-${seat.position}`)!, value = (seat: Any, name: string): string => getComputedStyle(el(seat)).getPropertyValue(name), chairOf = (seat: Any): number => [...director.view.sitters.values()].find((sitter: Any) => sitter.position === seat.position)!.chair, cards = (seat: Any): Any[] => director.holes.get(chairOf(seat)) ?? [], acted = (): string[] => replica().salon().acted, hint = (): Any => replica().salon().hint;
  const lit = (seat: Any): boolean => value(seat, '--pnc-won') === '1' && !/, 0\)/.test(getComputedStyle(el(seat).querySelector('.table-player-infos-ctn')!).boxShadow.split('px')[0]!), figure = (seat: Any): number => Number(getComputedStyle(el(seat).querySelector('.table-player-stack-prize') ?? document.body).maxWidth.replace('px', ''));
  const board = (...all: string[]): void => { state.board = all.map(up); };
  await tell(() => { state.pot = 160; board('Ts', '5c', 'Kc', '9d', '2s'); }); await run(7);
  // Beside your cards it says how to look at them, clear of everything else, and not while you do.
  const box = hint(), over = room().plates.occupied.filter((one: Any) => box.x < one.right && box.x + box.w > one.left && box.y < one.bottom && box.y + box.h > one.top).length; room().take(); await run(1); const held = hint().shown; room().letGo(1000); await run(2.5); seen.hint = { shown: box.shown, over, held, after: hint().shown };
  // You win against somebody who has to show as well, all in the same instant.
  others.forEach((seat) => { if (seat !== foe) Object.assign(seat, { folded: true, cards: [] }); }); await tell(); await run(5);
  Object.assign(foe, { cards: [up('Qs'), up('Jd')], handMessage: 'King High' }); Object.assign(you, { winner: true, gained: 160, stack: you.stack + 160 }); Object.assign(state, { pot: 0, potGone: true }); replica().scenario.render(); replica().step(1 / 60, 1, false); const instant = lit(you) || figure(you) > 0; await sleep(90);
  let early = false, late = 0, known = 0; await run(6, () => { const open = [you, foe].every((seat) => cards(seat).length === 2 && cards(seat).every((card) => card.turned)); if (value(you, '--pnc-won') === '1' && !open) early = true; if (open) { known++; if (value(you, '--pnc-won') !== '1') late++; } }); await sleep(500); seen.showdown = { instant, early, soon: known > 30 && late < 20, lit: lit(you), figure: figure(you) > 0 };
  // Somebody shows what they folded: beside their name, not on the table.
  const before = acted().length; await tell(() => { others[1].cards = [up('9h'), {}]; }); replica().step(1 / 60, 1, false); const moving = document.getAnimations().filter((one: Any) => /^pnc-late/.test(one.animationName) && el(others[1]).contains(one.effect.target)).length; await run(2); await sleep(400);
  seen.after = { acted: acted().slice(before), cards: cards(others[1]).length, moving: moving > 3, seen: getComputedStyle(el(others[1]).querySelector('.table-player-cards')!).opacity };
  // Everybody folds to somebody: their cards go while the pot comes. What they show then is beside their name too.
  await tell(() => { replica().scenario.clear(); hands(); Object.assign(state, { board: ['Ts', '5c', 'Kc'].map(up), pot: 200, potGone: false }); for (const seat of state.seats) Object.assign(seat, { winner: false, gained: undefined, folded: false, handMessage: undefined }); }); await run(12);
  await tell(() => { for (const seat of state.seats) if (seat !== foe) Object.assign(seat, { folded: true, cards: seat.you ? seat.cards : [] }); }); await run(6); const from = acted().length;
  await tell(() => { Object.assign(foe, { winner: true, gained: 200, stack: foe.stack + 200 }); Object.assign(state, { pot: 0, potGone: true }); }); let gone = Infinity, paid = Infinity; const stack = replica().salon().piles[`stack:${chairOf(foe)}`]; await run(5, (frame) => { if (!cards(foe).length) gone = Math.min(gone, frame / 30); if (replica().salon().piles[`stack:${chairOf(foe)}`] > stack) paid = Math.min(paid, frame / 30); }); const went = acted().slice(from).map((what) => what.split(' ')[0]);
  await tell(() => { foe.cards = [up('Qs'), up('Qd')]; }); await run(2); await sleep(400); seen.alone = { went, first: gone < paid, soon: gone < 1, shows: acted().slice(from).filter((what) => what.startsWith('show')).length, cards: cards(foe).length, seen: getComputedStyle(el(foe).querySelector('.table-player-cards')!).opacity };
  return seen;
}

/** Your cards picked up and put down, at leisure and in a hurry: how far, in millimetres, each hand's nearest finger is from them while they are off the cloth, and how long it takes. */
async function grip(): Promise<Record<string, { left: number; right: number; up: number; down: number }>> {
  calm(); hands(); const { crowd, director } = room(), found: Record<string, { left: number; right: number; up: number; down: number }> = {}, at = new Vector3(), top = crowd.manifest.table.top, you: Any = scene().seats.find((seat: Any) => seat.you);
  const near = (side: 'L' | 'R'): number => Math.min(...['12', '22', '32', '42', '02'].flatMap((joint) => director.hero().map(({ mesh }: Any) => { mesh.updateWorldMatrix(true, false); mesh.worldToLocal(crowd.you.body.bones.get(`${side}_Finger${joint}`).getWorldPosition(at)); return Math.hypot(Math.max(0, Math.abs(at.x) - 0.047), Math.max(0, Math.abs(at.y) - 0.0658), at.z); })));
  for (const cards of [2, 4]) {
    await tell(() => { replica().scenario.clear(); hands(); you.cards = ['Ah', 'Jh', 'Td', '9c'].slice(0, cards).map(up); }); await run(9);
    for (const [name, held] of [['look', 1.2], ['glance', 0.4], ['flick', 0.25]] as const) {
      const seen = { left: 0, right: 0, up: 0, down: 0 }, watch = (): void => { if (!director.hero().some(({ mesh }: Any) => mesh.position.y > top + 0.012)) return; seen.left = Math.max(seen.left, Math.round(near('L') * 1000)); seen.right = Math.max(seen.right, Math.round(near('R') * 1000)); };
      room().peeking = true; await run(held, (frame) => { watch(); if (!seen.up && room().peel > 0.95) seen.up = Math.round((frame + 1) / 0.06); }, 60); room().peeking = false; await run(1.5, (frame) => { watch(); if (!seen.down && room().peel < 0.03) seen.down = Math.round((frame + 1) / 0.06); }, 60); found[`${name} at ${cards}`] = seen;
    }
  } return found;
}

page.__roomChecks = { deck, folds, chips, plates, away, heads, results, grip };
