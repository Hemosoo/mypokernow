import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Scene } from 'three';
import { Director, type Cast } from '../src/salon/game/director';
import { chairOf } from '../src/salon/game/seating';
import { random, Table, type Frame, type Habits, type Truth } from './poker';

/** Enough of a page to draw card faces on: nothing here looks at them. */
const pen: unknown = new Proxy(() => {}, { get: (_, key) => (key === 'measureText' ? () => ({ width: 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2, actualBoundingBoxLeft: 0, actualBoundingBoxRight: 10 }) : key === 'createLinearGradient' || key === 'createRadialGradient' ? () => ({ addColorStop: () => {} }) : key === 'getImageData' ? (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : key === Symbol.toPrimitive ? () => 0 : () => {}), set: () => true, apply: () => undefined });
const paper = { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => pen }) } as unknown as Document;
(globalThis as { Path2D?: unknown }).Path2D ??= class { addPath(): void {} arc(): void {} moveTo(): void {} lineTo(): void {} closePath(): void {} rect(): void {} bezierCurveTo(): void {} };
const manifest = JSON.parse(readFileSync('public/salon/salon.json', 'utf8'));

interface Seen { at: number; what: string; chair?: number }
/** The real director, playing what a table shows, with its own clock; everything it asks of the people at the table is written down. */
class Watch {
  readonly log: Seen[] = [];
  readonly director: Director;
  time = 0;
  constructor() {
    const note = (what: string, chair: number | undefined, delay = 0): void => { this.log.push({ at: this.director.show.now + delay, what, ...(chair === undefined ? {} : { chair }) }); };
    const cast: Partial<Cast> = { check: (chair, delay) => note('check', chair, delay), fold: (chair, delay) => note('fold', chair, delay), bet: (chair, delay) => note('bet', chair, delay), back: (chair, delay) => note('back', chair, delay), show: (chair, delay) => note('show', chair, delay), push: (chair, delay) => note('push', chair, delay), collect: (_, delay) => note('collect', undefined, delay), street: (_, delay) => note('flop', undefined, delay), snap: (_, delay) => note('card', undefined, delay), deal: (_, begin) => note('deal', undefined, begin), clear: (_, delay) => note('clear', undefined, delay) };
    this.director = new Director(paper, new Scene(), manifest, 1, { cast });
  }
  run(seconds: number): void { for (let left = seconds; left > 1e-6; left -= 1 / 30) { this.director.update(Math.min(left, 1 / 30)); this.time += 1 / 30; } }
  see(frame: Frame): void { this.director.read(frame.state); this.run(frame.hold); }
}
export { Watch, chairOf, random, Table };
export type { Habits, Truth };

const seats = (frames: Frame[], type: Truth['type']): number[] => frames.flatMap((frame) => frame.truth.flatMap((event) => (event.type === type && 'seat' in event ? [event.seat] : [])));

test('whole hands are acted out by the people at the table: once, in order, and to the last chip', () => {
  const bad: string[] = [];
  for (let seed = Number(process.env.FROM ?? 1); seed <= Number(process.env.SEEDS ?? 150); seed++) {
    const roll = random(seed * 7), table = new Table(roll, roll() < 0.8), watch = new Watch(); if (seed % 2) Object.assign(table.habits, { prizes: true, stackAtOnce: false }); for (const frame of table.hand()) watch.see(frame); watch.run(6);
    for (let hand = 1; hand < 7; hand++) {
      watch.log.length = 0; watch.director.slips.piles.length = 0; const slips = { ...watch.director.slips }, { viewpoint: stood, spectator: watched } = watch.director.view!, frames = table.hand(), lines: string[] = [], hero = table.you ? frames[0]!.state.seats.find((seat) => seat.you)?.position : undefined;
      for (const frame of frames) { const from = watch.log.length, at = watch.director.show.now; watch.see(frame); lines.push(`${at.toFixed(1)} ${frame.note} [${frame.truth.map((event) => `${event.type}${'seat' in event ? ` ${event.seat}` : ''}`).join(', ')}] -> ${watch.log.slice(from).map((seen) => `${seen.what}${seen.chair === undefined ? '' : ` c${seen.chair}`}@${seen.at.toFixed(1)}`).join(', ')}`); }
      watch.run(9); const view = watch.director.view!, say = (problem: string): void => { bad.push(`seed ${seed}, hand ${hand}, viewpoint ${view.viewpoint}: ${problem}\n${lines.join('\n')}\n${JSON.stringify(watch.log.slice(-6))}`); }, chair = (seat: number): number => chairOf(seat, view.viewpoint);
      for (const type of ['check', 'fold'] as const) { const done = watch.log.filter((seen) => seen.what === type).map((seen) => seen.chair), real = seats(frames, type).map(chair); if (type === 'check' ? JSON.stringify(done) !== JSON.stringify(real) : real.some((who) => !done.includes(who))) say(`${type}: ${real} was acted out as ${done}`); }
      const bets = watch.log.filter((seen) => seen.what === 'bet').length, real = seats(frames, 'bet').length + new Set(seats(frames, 'ante')).size; if (bets !== real) say(`${real} bets and antes were acted out as ${bets}`);
      const shows = watch.log.filter((seen) => seen.what === 'show'), open = [...new Set(seats(frames.filter((frame) => frame.note !== 'shown by choice'), 'show'))], shown = open.map(chair); if (shown.some((who) => !shows.some((seen) => seen.chair === who)) || shows.some((seen) => !shown.includes(seen.chair!))) say(`hands turned over: ${shown}, acted out: ${shows.map((seen) => seen.chair)}`);
      const push = watch.log.find((seen) => seen.what === 'push'); if (!push) say('nobody was paid'); else { if (shows.some((seen) => seen.at > push.at - 0.5)) say('paid before the last hand could be read'); const last = watch.log.filter((seen) => ['collect', 'card', 'flop', 'back'].includes(seen.what)).at(-1); if (last && last.at > push.at && !frames.some((frame) => frame.note === 'rabbit')) say(`${last.what} after the pot had gone`); }
      // What is shown once the cards have left the table is seen beside a name, not acted out. Whoever wins because everyone else folded gives up their cards while the pot comes.
      const won = frames.flatMap((frame) => frame.truth).find((event) => event.type === 'award');
      if (push && won?.type === 'award' && !won.contested) { const dealt = watch.log.find((seen) => seen.what === 'deal')?.at ?? 0, given = watch.log.filter((seen) => seen.what === 'fold' && seen.at > dealt && seen.chair === chair(won.seats[0]!)); if (given.length !== 1 || Math.abs(given[0]!.at - push.at) > 0.9) say(`the winner's cards went at ${given.map((seen) => seen.at.toFixed(1))}, the pot at ${push.at.toFixed(1)}`); if ((watch.director as unknown as { holes: Map<number, unknown[]> }).holes.get(chair(won.seats[0]!))?.length) say('the winner still has cards in front of them'); }
      // Chips that were bought are simply there; and where the page does not say who gets what, nobody can know until the next hand.
      if (table.habits.prizes && !frames.some((frame) => frame.note === 'seats changed') && watch.director.slips.piles.length) say(`piles set right: ${watch.director.slips.piles.join('; ')}`); if (watch.director.slips.wrong > slips.wrong) say('the table had to be put right'); if (watch.director.slips.lost > slips.lost && stood === view.viewpoint && watched === view.spectator) say('lost the thread'); if (watch.director.slips.late > slips.late) say('fell too far behind');
      void hero;
    }
  }
  assert.equal(bad.length, 0, `${bad.length} problems\n${bad.sort((a, b) => a.length - b.length).slice(0, Number(process.env.SHOW ?? 3)).join('\n\n')}`);
});

test('looking away and coming back at any moment shows the table as it is now, and goes on from there', () => {
  const bad: string[] = [];
  for (let seed = 1; seed <= 120; seed++) {
    const roll = random(seed * 13), table = new Table(roll, roll() < 0.8), watch = new Watch(), eyes = random(seed * 31); let away = 0; Object.assign(table.habits, { prizes: true, stackAtOnce: false });
    for (let hand = 0; hand < 6; hand++) {
      const lines: string[] = [];
      for (const frame of table.hand()) {
        if (away > 0) { away--; lines.push(`(${frame.note})`); continue; }
        watch.see(frame); lines.push(frame.note); if (eyes() < 0.06) { away = 1 + Math.floor(eyes() * 12); watch.director.lookAway(); lines.push('AWAY'); }
        if (eyes() < 0.05) { watch.run(8); const { director } = watch, view = director.view!; for (const sitter of view.sitters.values()) if ((director.counted()[`stack:${sitter.chair}`] ?? 0) <= 0 && sitter.stack >= 1) bad.push(`seed ${seed}, hand ${hand}: no chips in front of chair ${sitter.chair}\n${lines.join(', ')}`); if (director.boardCards().length !== view.board.length + view.second.size) bad.push(`seed ${seed}, hand ${hand}: ${director.boardCards().length} cards on the table\n${lines.join(', ')}`); }
      }
      if (watch.director.slips.wrong) { bad.push(`seed ${seed}, hand ${hand}: had to be put right\n${lines.join(', ')}`); break; }
    }
  }
  assert.equal(bad.length, 0, `${bad.length} problems\n${bad.sort((a, b) => a.length - b.length).slice(0, 4).join('\n\n')}`);
});
