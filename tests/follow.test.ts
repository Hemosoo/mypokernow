import test from 'node:test';
import assert from 'node:assert/strict';
import type { TableState } from '../src/adapter/pokernow/table-state';
import { Follower } from '../src/stage/follow';
import { posts, told, truly } from './ledger';
import { random, Table, type Frame, type Truth } from './poker';

function play(seed: number, hands: number, see: (frame: Frame, next: Frame | undefined, roll: () => number) => boolean): { hand: number; frames: string[]; expected: string[]; actual: string[] }[] {
  const roll = random(seed), eyes = random(seed ^ 0x5bd1e995), table = new Table(roll, roll() < 0.8), follower = new Follower(), wrong: { hand: number; frames: string[]; expected: string[]; actual: string[] }[] = [];
  for (let hand = 0; hand < hands; hand++) {
    const frames = table.hand(); let truth: Truth[] = [], actual: string[] = [], expected: string[] = []; const notes: string[] = [];
    frames.forEach((frame, index) => {
      truth.push(...frame.truth); if (index < frames.length - 1 && !see(frame, frames[index + 1], eyes)) { notes.push(`(${frame.note})`); return; }
      const actions = told(follower.read(frame.state)), real = truly(truth); notes.push(`${frame.note}: ${actions.join('; ')}   [${real.join('; ')}]`); actual.push(...actions); expected.push(...real); truth = [];
    });
    if (hand > 0 && JSON.stringify(posts(actual)) !== JSON.stringify(posts(expected))) wrong.push({ hand, frames: notes, expected, actual }); actual = expected = [];
  }
  return wrong;
}
const report = (seed: number, wrong: ReturnType<typeof play>): string => `seed ${seed}, hand ${wrong[0]!.hand}:\n${wrong[0]!.frames.join('\n')}`;

/** Plays at many tables, and shows the shortest hands that were not followed. */
function tables(count: number, hands: number, see: Parameters<typeof play>[2]): void {
  const bad: string[] = []; for (let seed = 1; seed <= count; seed++) { const wrong = play(seed, hands, see); if (wrong.length) bad.push(report(seed, wrong)); }
  assert.equal(bad.length, 0, `${bad.length} of ${count} tables went wrong (${count * hands} hands)\n${bad.sort((a, b) => a.length - b.length).slice(0, Number(process.env.SHOW ?? 3)).join('\n\n')}`);
}

test('every action of thousands of hands is noticed once and in order, whoever plays and whatever the page leaves out', () => { tables(800, 12, () => true); });
test('nor does it matter when two changes of the page that follow each other at once are read as one', () => { tables(800, 12, (frame, _, roll) => frame.hold > 0.1 || roll() < 0.3); });

test('a slow computer that misses short moments never makes anything up, and every chip still goes where it went', () => {
  const bad: string[] = [];
  for (let seed = 1; seed <= 800; seed++) {
    const roll = random(seed), eyes = random(seed ^ 0x2545f491), table = new Table(roll, roll() < 0.8), follower = new Follower(); table.habits.clocks = true;
    for (let hand = 0; hand < 8; hand++) {
      const notes: string[] = [], truth: string[] = [], seen: string[] = []; 
      table.hand().forEach((frame, index, all) => { const real = truly(frame.truth); truth.push(...real); if (index && index < all.length - 1 && frame.hold < 0.7 && eyes() < 0.4) { notes.push(`(${frame.note} [${real.join('; ')}])`); return; } const lines = told(follower.read(frame.state)); seen.push(...lines); notes.push(`${frame.note}: ${lines.join('; ')}   [${real.join('; ')}]`); });
      if (hand < 2) continue;
      const count = (lines: string[], start: string): Map<string, number> => { const sums = new Map<string, number>(); for (const line of lines) { const [kind, who, value] = line.split(' ') as [string, string, string?]; if (kind === start) sums.set(who, Math.round(((sums.get(who) ?? 0) + (value ? Number(value) : 1)) * 100) / 100); } return sums; };
      const say = (problem: string): void => { bad.push(`seed ${seed}, hand ${hand}: ${problem}\n${notes.join('\n')}`); };
      const checks = count(truth, 'check'); for (const [who, times] of count(seen, 'check')) if (times > (checks.get(who) ?? 0)) say(`${who} checked ${checks.get(who) ?? 0} times, not ${times}`);
      // (Somebody who sat down, was dealt in and folded before anybody looked has never been seen with cards.)
      const came = notes.some((note) => note.startsWith('(seats changed')), folds = JSON.stringify([...count(truth, 'fold')].sort()), folded = JSON.stringify([...count(seen, 'fold')].sort()); if (!came && folds !== folded) say(`folds ${folds} were read as ${folded}`);
      // What each put in, less what came back, blinds and antes included.
      const net = (lines: string[]): string => { const sums = count(lines, 'bet'); for (const [who, back] of count(lines, 'refund')) sums.set(who, Math.round(((sums.get(who) ?? 0) - back) * 100) / 100); for (const line of lines) if (line.startsWith('ante ')) for (const part of line.slice(5).split(',')) { const [who, value] = part.split(':') as [string, string]; sums.set(who, Math.round(((sums.get(who) ?? 0) + Number(value)) * 100) / 100); } return JSON.stringify([...sums].filter(([, value]) => value > 0.03).sort()); };
      // (Chips bought in the very moment antes are taken cannot be told from them.)
      if (!came && net(truth) !== net(seen)) say(`paid ${net(truth)}, read as ${net(seen)}`);
      const award = truth.find((line) => line.startsWith('award')), awarded = seen.filter((line) => line.startsWith('award')); if (awarded.length !== 1 || awarded[0] !== award) say(`${award} was read as ${awarded.join('; ') || 'nothing'}`);
    }
  }
  assert.equal(bad.length, 0, `${bad.length} problems\n${bad.sort((a, b) => a.length - b.length).slice(0, Number(process.env.SHOW ?? 3)).join('\n\n')}`);
});

export type { TableState };
