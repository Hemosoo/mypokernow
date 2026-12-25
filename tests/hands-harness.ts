import { readTableState, type TableState } from '../src/adapter/pokernow/table-state';
import { renderReplica, type ReplicaCard, type ReplicaState } from '../src/replica/markup';
import { buildSkinCss, SKIN_ATTRIBUTE } from '../src/skin/css';
import { hudCss, SCENE_ATTRIBUTE } from '../src/salon/hud/css';
import { Follower } from '../src/stage/follow';
import { builtInTheme } from '../src/themes/defaults';
import type { CardIdentity } from '../src/types';
import { posts, told, truly } from './ledger';
import { random, Table, type Frame, type Truth } from './poker';

/**
 * Whole random hands on the page itself: a rules engine plays, the page is drawn the way
 * PokerNow draws it, and the extension reads it back. Every reading has to be exactly what is
 * on the table, and what is made of the readings exactly what happened, whether the page is
 * bare or dressed by one of our themes.
 */
const codeOf = (card: CardIdentity): string => `${card.rank === '10' ? 'T' : card.rank}${card.suit[0]}`;
const cardOf = (card: CardIdentity | undefined): ReplicaCard => (card ? { value: codeOf(card), flipped: true } : {});
export function drawn(state: TableState, blinds: [number, number], inBlinds = false): ReplicaState {
  return {
    inBlinds,
    orientation: 'landscape', blinds, openSeats: [], ...(state.button ? { dealer: state.button } : {}), pot: state.pot ?? 0, potGone: state.pot === undefined, ...(state.paused ? { paused: true } : {}), ...(state.showing ? { showing: state.showing } : {}),
    board: (state.community ?? []).map(cardOf), ...(state.second ? { second: Array.from({ length: 5 }, (_, at) => cardOf(state.second!.find((one) => one.at === at)?.card)) } : {}),
    seats: state.seats.map((seat) => ({
      position: seat.position, id: `${seat.position}`, name: seat.name ?? '', you: seat.you, deciding: seat.deciding, winner: seat.winner, folded: seat.folded, stack: (seat.stack ?? 0) + (seat.bet ?? 0) + (seat.prize ?? 0), cards: (seat.hand ?? []).map(cardOf),
      ...(seat.check ? { bet: 'check' as const } : seat.bet !== undefined ? { bet: seat.bet } : {}), ...(seat.prize !== undefined ? { gained: seat.prize } : {}), ...(!seat.allIn ? { busted: true } : {}), ...(seat.clock ? { timer: { normal: 60, bank: 40 } } : {}),
    })),
  };
}
/** What there is to read, without where it stands. */
function plain(state: TableState | undefined): string {
  if (!state) return 'nothing'; const card = (one: CardIdentity | undefined): string => (one ? codeOf(one) : '?'), cents = (value: number | undefined): string => (value === undefined ? '-' : String(Math.round(value * 100) / 100));
  return JSON.stringify({ pot: cents(state.pot), blind: cents(state.bigBlind), button: state.button, board: (state.community ?? []).map(card).join(' '), second: (state.second ?? []).map((one) => `${one.at}${card(one.card)}`).join(' '), paused: Boolean(state.paused), showing: state.showing ?? null,
    seats: [...state.seats].sort((a, b) => a.position - b.position).map((seat) => [seat.position, seat.name, cents(seat.allIn ? undefined : seat.stack), cents(seat.bet), seat.check ? 'check' : '', seat.allIn ? 'all in' : '', seat.folded ? 'fold' : '', seat.winner ? 'won' : '', cents(seat.prize || undefined), seat.deciding ? 'turn' : '', seat.clock ? 'clock' : '', seat.you ? 'you' : '', (seat.hand ?? []).map(card).join(' ')].join('|')) });
}

const root = document.createElement('div'); document.body.append(root); document.body.style.cssText = 'margin:0;background:#111'; root.style.cssText = 'position:fixed;inset:0';
const dress = document.createElement('style'); document.head.append(dress);
const LOOKS = ['bare', 'room-salon', 'room-monte-carlo', 'room-breach'];
function wear(look: string): void {
  const html = document.documentElement, theme = builtInTheme(look); html.removeAttribute(SCENE_ATTRIBUTE); if (!theme) { dress.textContent = ''; html.removeAttribute(SKIN_ATTRIBUTE); return; }
  html.setAttribute(SKIN_ATTRIBUTE, theme.id); dress.textContent = buildSkinCss(theme); if (theme.scene) { html.setAttribute(SCENE_ATTRIBUTE, theme.scene); dress.textContent += hudCss(); }
}

export interface Played { hands: number; frames: number; wrong: string[] }
function run(from: number, tables: number, hands: number): Played {
  const result: Played = { hands: 0, frames: 0, wrong: [] };
  for (let seed = from; seed < from + tables; seed++) {
    const roll = random(seed), table = new Table(roll, roll() < 0.8), follower = new Follower(); wear(LOOKS[seed % LOOKS.length]!); root.replaceChildren();
    for (let hand = 0; hand < hands; hand++) {
      const actual: string[] = [], truth: Truth[] = [], notes: string[] = []; let misread = '';
      for (const frame of table.hand() as Frame[]) {
        const big = frame.state.bigBlind ?? 20; renderReplica(root, drawn(frame.state, [big / 2, big], seed % 3 === 0)); const seen = readTableState(root.querySelector<HTMLElement>('.table')!); result.frames++;
        const is = plain(seen), should = plain({ ...frame.state, bigBlind: big }); if (is !== should && !misread) misread = `${frame.note}\n  page ${should}\n  read ${is}`;
        const lines = seen ? told(follower.read(seen)) : []; actual.push(...lines); truth.push(...frame.truth); notes.push(`${frame.note}: ${lines.join('; ')}`);
      }
      result.hands++; const expected = truly(truth), name = `table ${seed} (${LOOKS[seed % LOOKS.length]}), hand ${hand}`; if (misread) result.wrong.push(`${name}: misread at ${misread}`);
      else if (hand > 0 && JSON.stringify(posts(actual)) !== JSON.stringify(posts(expected))) result.wrong.push(`${name}:\n${notes.join('\n')}\nexpected ${expected.join('; ')}`);
    }
  }
  return result;
}
Object.assign(globalThis, { __pncHands: { run } });
