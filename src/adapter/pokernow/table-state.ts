import type { CardIdentity, Rect } from '../../types';
import { OWNED_SELECTOR, selectorProfiles } from './selectors';
import { isPainted, rectangle, readVisibleIdentity } from './snapshot';

/**
 * What is happening at the table, read from what the page already shows:
 * who is to act, who has folded or won, the bets in front of each seat and
 * the pot. This drives presentation only (chips, light, celebrations).
 */
export interface SeatState {
  /** PokerNow's seat position, 1–10; stable for as long as the player sits there. */
  position: number;
  /** The seat's name plate. */
  plate: Rect;
  you: boolean;
  deciding: boolean;
  winner: boolean;
  folded: boolean;
  /** The page says they are away: they keep their seat and their chips, and are dealt no cards. */
  away?: boolean;
  allIn: boolean;
  /** Chips committed this street, when the seat shows a bet. */
  bet?: number;
  betRect?: Rect;
  check: boolean;
  stack?: number;
  /** The figure on the winner's badge beside the stack; below zero on a loser's. */
  prize?: number;
  /** Face-down or face-up hole cards currently shown at the seat. */
  cards: Rect[];
  /** The player's clock has entered its warning phase. */
  urgent: boolean;
  /** Their clock is running. It stops the moment they act; the plate can stay lit for a second longer. */
  clock?: boolean;
  /** The name on the plate. Used on this page only, to give each player the same face every hand. */
  name?: string;
  /** Hole cards at the seat, in order: an identity where the face is showing, undefined where the back is. */
  hand?: (CardIdentity | undefined)[];
  /** Which of them the best hand is made of. */
  marks?: Mark[];
}

export interface TableState {
  table: Rect;
  seats: SeatState[];
  pot?: number;
  potRect?: Rect;
  bigBlind?: number;
  heroHand?: { position: number; hole: CardIdentity[]; board: CardIdentity[] };
  /** Cards on the first board. */
  boardCount: number;
  /** The board, or both of them together. */
  board?: Rect;
  /** Cards the site marks as part of the winning hand at showdown (board and hole cards). */
  winning?: Rect[];
  /** Community cards in order, public from the moment the site places them; undefined when one cannot be read. */
  community?: (CardIdentity | undefined)[];
  /** The second board of a Double Board hand, or of one run twice, each card with the column (0–4) it stands in. */
  second?: { at: number; card: CardIdentity | undefined; mark?: Mark }[];
  /** Seat position holding the dealer button. */
  button?: number;
  /** Empty chairs the page offers. */
  open?: number[];
  /** The table's cards use four colours. */
  fourColor?: boolean;
  /** The owner has stopped the game: clocks that are standing still do not mean that anybody has acted. */
  paused?: boolean;
  /** Which of the community cards the best hand is made of. */
  marks?: Mark[];
  /** The page is asking whether you want to show your cards; for each of them, whether you have. */
  showing?: boolean[];
}

/**
 * "1,250", "12.50", "3.4k" → number. Returns undefined for anything else. A
 * k, m or b counts as thousands, millions or billions only on its own: in
 * "3BB" (big blinds) the B is a unit, so that reads as 3, not 3 billion.
 */
export function parseChips(text: string | null | undefined): number | undefined {
  if (!text) return undefined;
  const match = /(-?\d[\d,]*(?:\.\d+)?)\s*(?:([kmb])(?![a-z]))?/i.exec(text.replace(/\s+/g, ' '));
  if (!match) return undefined;
  const value = Number(match[1]!.replace(/,/g, ''));
  if (!Number.isFinite(value)) return undefined;
  const scale = { k: 1e3, m: 1e6, b: 1e9 }[match[2]?.toLowerCase() ?? ''] ?? 1;
  return value * scale;
}

/**
 * Prefer the plain chip count. When the table is set to display big blinds the
 * site renders both forms and hides the plain one, which is the same number in
 * another unit rather than private information.
 */
function chipValue(container: Element | null): number | undefined {
  if (!container) return undefined;
  const plain = container.querySelector('.normal-value');
  return parseChips((plain ?? container).textContent);
}

/** At the showdown the site lifts the cards the best hand is made of, and dims the others. */
export type Mark = 'best' | 'spare' | undefined;
const markOf = (card: Element): Mark => (card.classList.contains('up') ? 'best' : card.classList.contains('hide') || card.classList.contains('semi-hide') ? 'spare' : undefined);

function readSeat(element: HTMLElement): SeatState | undefined {
  const position = Number(/(?:^|\s)table-player-(\d+)(?:\s|$)/.exec(element.className)?.[1]);
  if (!Number.isInteger(position) || position < 1 || position > 10) return undefined;
  const plateElement = element.querySelector<HTMLElement>('.table-player-infos-ctn') ?? element;
  const betElement = element.querySelector<HTMLElement>('.table-player-bet-value');
  const stackElement = element.querySelector<HTMLElement>('.table-player-stack');
  const check = Boolean(betElement?.classList.contains('check')), badge = element.querySelector('.table-player-stack-prize'), figure = chipValue(badge);
  const prize = figure !== undefined && badge!.classList.contains('red') ? -Math.abs(figure) : figure;
  const hand = element.querySelector<HTMLElement>('.table-player-cards:not(.hide-cards)');
  const held = hand ? Array.from(hand.querySelectorAll<HTMLElement>('.card-container')).filter((card) => { const rect = rectangle(card); return rect.width > 4 && rect.height > 4; }) : [];
  const cards = held.map(rectangle), profile = selectorProfiles.find((candidate) => candidate.id === 'pokernow')!;
  const name = element.querySelector('.table-player-name')?.textContent?.trim();
  // "Away" and "Away (Offline)"; somebody who is only offline is still being dealt in.
  const said = element.querySelector('.table-player-status-icon'), away = Boolean(said?.classList.contains('standing-up')) || [said, element.querySelector('.player-hand-message .name')].some((label) => /^\s*away\b/i.test(label?.textContent ?? ''));
  // The prize badge sits inside the stack; exclude it so the number read is the stack itself.
  const stackText = stackElement ? Array.from(stackElement.childNodes)
    .filter((node) => !(node.nodeType === 1 && (node as Element).classList.contains('table-player-stack-prize')))
    .map((node) => (node.nodeType === 1 ? ((node as Element).querySelector('.normal-value') ?? node).textContent : node.textContent) ?? '').join(' ') : '';
  return {
    position, plate: rectangle(plateElement),
    you: element.classList.contains('you-player'), deciding: element.classList.contains('decision-current'),
    winner: element.classList.contains('winner'), folded: element.classList.contains('fold'), ...(away ? { away } : {}),
    allIn: /all\s*in/i.test(stackText),
    ...(betElement && !check ? { bet: chipValue(betElement) } : {}),
    ...(betElement ? { betRect: rectangle(betElement) } : {}),
    check, stack: parseChips(stackText), ...(prize !== undefined ? { prize } : {}), cards,
    urgent: Boolean(element.querySelector('.time-to-talk .red')), clock: Boolean(element.querySelector('.time-to-talk')),
    ...(name ? { name } : {}), hand: held.map((card) => readVisibleIdentity(card, profile)), ...(held.some(markOf) ? { marks: held.map(markOf) } : {}),
  };
}

/**
 * The community boards, first to last. A hand has one, or two when it is played on a Double
 * Board or run twice: PokerNow then adds a second row of its own, `.table-cards.run-2`.
 */
function findBoards(table: HTMLElement): HTMLElement[] {
  const found = Array.from(table.querySelectorAll<HTMLElement>('.table-cards')).filter((element) => !element.closest(OWNED_SELECTOR)), run = (element: HTMLElement): number => Number(/(?:^|\s)run-(\d+)(?:\s|$)/.exec(element.className)?.[1] ?? 1);
  return found.filter((element) => !found.some((other) => other !== element && element.contains(other))).sort((a, b) => run(a) - run(b));
}
/** Which of the five columns each card of a board stands in. Run twice, the second board has only the cards that differ, and they belong under the ones they replace. */
function columnsOf(board: HTMLElement): { at: number; element: HTMLElement }[] {
  const shown = Array.from(board.querySelectorAll<HTMLElement>('.card-container')).map((element, at) => ({ at, element })).filter(({ element }) => !element.classList.contains('not-visible')).slice(0, 5), frame = rectangle(board);
  const stood = shown.map(({ element }) => { const rect = rectangle(element); return frame.width > 40 && rect.width > 4 ? Math.round((rect.x + rect.width / 2 - frame.x) / (frame.width / 5) - 0.5) : -1; });
  return stood.every((at, index) => at >= 0 && at < 5 && (index === 0 || at > stood[index - 1]!)) ? shown.map(({ element }, index) => ({ at: stood[index]!, element })) : shown;
}
function around(rects: Rect[]): Rect {
  const x = Math.min(...rects.map((rect) => rect.x)), y = Math.min(...rects.map((rect) => rect.y));
  return { x, y, width: Math.max(...rects.map((rect) => rect.x + rect.width)) - x, height: Math.max(...rects.map((rect) => rect.y + rect.height)) - y };
}

/** Something PokerNow writes across the table while the game is stopped. It uses the same place for other notices. */
function isPaused(document: Document): boolean {
  return Array.from(document.querySelectorAll<HTMLElement>('.room-owner-paused:not(.rh-message)')).some((element) => { const words = element.textContent ?? ''; return /paus/i.test(words) && !/(after|next|end of|will be)/i.test(words) && isPainted(element); });
}
/** The buttons that offer to show your hand once it is over: all of it, or a card at a time. */
function readShowing(document: Document, count: number): boolean[] | undefined {
  const offer = document.querySelector<HTMLElement>('.show-hand-buttons'); if (!offer || !isPainted(offer)) return undefined;
  const all = Boolean(offer.querySelector('.all-cards-button.active')), each = Array.from(offer.querySelectorAll('.cards button')); return Array.from({ length: count }, (_, index) => all || Boolean(each[index]?.classList.contains('active')));
}

export function readTableState(table: HTMLElement): TableState | undefined {
  const document = table.ownerDocument;
  const seats = Array.from(table.querySelectorAll<HTMLElement>('.table-player:not(.table-player-seat)'))
    .filter((element) => !element.closest(OWNED_SELECTOR) && isPainted(element))
    .map(readSeat).filter((seat): seat is SeatState => Boolean(seat));
  const potElement = table.querySelector<HTMLElement>('.table-pot-size');
  const main = potElement?.querySelector<HTMLElement>('.main-value') ?? null;
  const blinds = Array.from(document.querySelectorAll('.blind-value:not(.ante) .chips-value'));
  const bigBlind = chipValue(blinds[blinds.length - 1] ?? null);
  const boards = findBoards(table), boardCards = boards[0] ? Array.from(boards[0].querySelectorAll<HTMLElement>('.card-container:not(.not-visible)')) : [];
  const hero = table.querySelector<HTMLElement>('.table-player.you-player:not(.fold)');
  const profile = selectorProfiles.find(profile=>profile.id==='pokernow')!;
  const visible = (elements: Element[]): CardIdentity[] => elements.filter((element): element is HTMLElement=>element instanceof HTMLElement&&isPainted(element)).map(element=>readVisibleIdentity(element,profile)).filter((identity): identity is CardIdentity=>Boolean(identity));
  const hole=hero?visible(Array.from(hero.querySelectorAll('.table-player-cards:not(.hide-cards) .card-container'))):[];
  const board=visible(boardCards);
  const position=seats.find(seat=>seat.you&&!seat.folded)?.position, own=seats.find(seat=>seat.you), showing=own?.hand?.length?readShowing(document,own.hand.length):undefined;
  // At showdown the site lifts the cards that make the winning hand.
  const winning = Array.from(table.querySelectorAll<HTMLElement>('.card-container.up')).filter((element) => !element.closest(OWNED_SELECTOR) && isPainted(element)).map(rectangle).filter((rect) => rect.width > 4);
  const button = Number(/dealer-position-(\d+)/.exec(table.querySelector('.dealer-button-ctn')?.className ?? '')?.[1]);
  const open = Array.from(table.querySelectorAll('.table-player-seat')).map((element) => Number(/table-player-(\d+)/.exec(element.className)?.[1])).filter((value) => value >= 1 && value <= 10);
  return {
    ...(position&&hole.length===2&&board.length===boardCards.length&&boards.length===1?{heroHand:{position,hole,board}}:{}),
    table: rectangle(table), seats,
    ...(main ? { pot: chipValue(main), potRect: rectangle(potElement!) } : {}),
    ...(bigBlind && bigBlind > 0 ? { bigBlind } : {}),
    boardCount: boardCards.length,
    ...(boards.length ? { board: around(boards.map(rectangle)) } : {}),
    ...(winning.length ? { winning } : {}),
    ...(boardCards.some(markOf) ? { marks: boardCards.map(markOf) } : {}),
    community: boardCards.map((card) => readVisibleIdentity(card, profile, true)),
    ...(boards[1] ? { second: columnsOf(boards[1]).map(({ at, element }) => ({ at, card: readVisibleIdentity(element, profile, true), ...(markOf(element) ? { mark: markOf(element) } : {}) })) } : {}),
    ...(button >= 1 && button <= 10 ? { button } : {}), ...(open.length ? { open } : {}), fourColor: Boolean(table.closest('.four-color')), ...(isPaused(document) ? { paused: true } : {}), ...(showing ? { showing } : {}),
  };
}
