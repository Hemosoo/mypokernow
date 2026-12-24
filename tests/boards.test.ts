import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readTableState } from '../src/adapter/pokernow/table-state';
import { VisualDiffer } from '../src/adapter/pokernow/diff';
import { takeSnapshot } from '../src/adapter/pokernow/snapshot';
import { renderReplica, type ReplicaCard, type ReplicaState } from '../src/replica/markup';
import type { VisualEventType } from '../src/types';

const up = (codes: string): ReplicaCard[] => codes.split(' ').filter(Boolean).map((value) => ({ value, flipped: true }));
const box = (x: number, y: number, width: number, height: number): DOMRect => ({ x, y, width, height, left: x, top: y, right: x + width, bottom: y + height, toJSON: () => ({}) });

/** The replica in a page without a layout engine: boards are 500 px wide and stand their cards in five columns of 100. */
function onTable(run: (show: (change: Partial<ReplicaState>) => HTMLElement, document: Document) => void): void {
  const { JSDOM } = createRequire(import.meta.url)('jsdom');
  const dom = new JSDOM('<!doctype html><body><main></main></body>', { pretendToBeVisual: true }), { window } = dom, names = ['HTMLElement', 'Element', 'getComputedStyle'] as const;
  const before = names.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const);
  for (const name of names) Object.defineProperty(globalThis, name, { value: name === 'getComputedStyle' ? window.getComputedStyle.bind(window) : window[name], configurable: true, writable: true });
  window.HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement): DOMRect {
    const row = this.closest('.table-cards'); if (!row || this.closest('.table-player')) return this.matches('.table-player') ? box(Number(/table-player-(\d+)/.exec(this.className)?.[1] ?? 0) * 120, 0, 110, 60) : box(0, 0, 70, 90);
    const top = row.classList.contains('run-2') ? 200 : 100; if (this === row) return box(0, top, 500, 90);
    const card = this.closest('.card-container'), at = card ? [...row.querySelectorAll('.card-container')].indexOf(card) : 0; return box(at * 100 + 15, top, 70, 90);
  };
  const state: ReplicaState = { orientation: 'landscape', blinds: [10, 20], pot: 100, board: [], seats: [1, 4, 7].map((position, index) => ({ id: `s${position}`, position, name: `Player ${position}`, stack: 500, you: index === 0 })) } as unknown as ReplicaState;
  try {
    run((change) => { Object.assign(state, change); renderReplica(window.document.querySelector('main')!, state); return window.document.querySelector('.table') as HTMLElement; }, window.document);
  } finally { for (const [name, descriptor] of before) if (descriptor) Object.defineProperty(globalThis, name, descriptor); else Reflect.deleteProperty(globalThis, name); window.close(); }
}
const names = (cards: ({ rank: string; suit: string } | undefined)[] | undefined): string[] => (cards ?? []).map((card) => (card ? `${card.rank}${card.suit[0]}` : '?'));

test('both boards of a double-board hand are read, street by street, for a spectator as for a player', () => onTable((show, document) => {
  for (const you of [true, false]) {
    let table = show({ board: up('As Kh 7c'), second: up('2h Td 9s') }); if (!you) { table.querySelector('.you-player')?.classList.remove('you-player'); }
    const flop = readTableState(table)!;
    assert.deepEqual(names(flop.community), ['As', 'Kh', '7c']); assert.deepEqual(flop.second!.map(({ at }) => at), [0, 1, 2]); assert.deepEqual(names(flop.second!.map(({ card }) => card)), ['2h', '10d', '9s']);
    assert.equal(flop.board!.height, 190, 'the area covers both rows');
    table = show({ board: up('As Kh 7c Qd 8h'), second: up('2h Td 9s 4c Js') });
    const river = readTableState(table)!; assert.equal(river.boardCount, 5); assert.deepEqual(river.second!.map(({ at }) => at), [0, 1, 2, 3, 4]); assert.equal(river.heroHand, undefined, 'no single made hand to light up');
  }
  assert.equal(takeSnapshot(document), undefined, 'the flat themes leave dealing two boards to the page');
}));

test('a hand run twice keeps the second board under the columns it replaces', () => onTable((show) => {
  const table = show({ board: up('As Kh 7c Qd 8h'), second: [{}, {}, {}, ...up('4c Js')] as ReplicaCard[] }), state = readTableState(table)!;
  assert.deepEqual(state.second!.map(({ at }) => at), [3, 4]); assert.deepEqual(names(state.second!.map(({ card }) => card)), ['4c', 'Js']);
  assert.deepEqual(readTableState(show({ second: undefined }))!.second, undefined);
}));

test('one board of Omaha plays its streets, and leaves dealing four cards to the page', () => onTable((show, document) => {
  const differ = new VisualDiffer(), seen: VisualEventType[] = [], look = (change: Partial<ReplicaState>): void => { show(change); seen.push(...differ.observe(takeSnapshot(document)!).map((event) => event.type)); };
  const seats = (cards: ReplicaCard[] | undefined): ReplicaState['seats'] => [1, 4, 7].map((position, index) => ({ id: `s${position}`, position, name: `Player ${position}`, stack: 500, you: index === 0, ...(cards ? { cards } : {}) })) as unknown as ReplicaState['seats'];
  look({ seats: seats(undefined), board: [], second: undefined }); look({ seats: seats([{}, {}, {}, {}] as ReplicaCard[]) }); look({ board: up('As Kh 7c') }); look({ board: up('As Kh 7c Qd') }); look({ board: up('As Kh 7c Qd 8h') });
  assert.deepEqual(seen, ['TABLE_READY', 'FLOP_REVEALED', 'TURN_REVEALED', 'RIVER_REVEALED']);
}));
