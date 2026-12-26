import { OWNED_SELECTOR } from './selectors';

/**
 * Something PokerNow has drawn over the table (its options, the ledger, the chat) is not the room, even between its buttons.
 * The page's bare containers, which only hold the table or show nothing themselves, are.
 */
export function covers(target: Element): boolean {
  const table = target.ownerDocument.querySelector('.table'), view = target.ownerDocument.defaultView; if (!table || !view || table.contains(target)) return false;
  for (let node: Element | null = target; node && !node.contains(table); node = node.parentElement) {
    const { backgroundColor, backgroundImage } = view.getComputedStyle(node), alpha = /^rgba\(.*[,/]\s*([\d.]+)\)$/.exec(backgroundColor);
    if ((backgroundImage && backgroundImage !== 'none') || (backgroundColor && backgroundColor !== 'transparent' && (alpha ? Number(alpha[1]) > 0.04 : true))) return true;
  }
  return false;
}

/** A window of PokerNow's own lies over the middle of the table: its options, the ledger, a question it is asking. */
export function windowOver(table: HTMLElement): boolean {
  const { ownerDocument: document } = table; if (typeof document.elementFromPoint !== 'function') return false;
  const { left, top, width, height } = table.getBoundingClientRect();
  return [0.3, 0.5, 0.7].filter((across) => { const at = document.elementFromPoint(left + width * across, top + height * 0.45); return at && !at.closest(OWNED_SELECTOR) && covers(at); }).length > 1;
}
