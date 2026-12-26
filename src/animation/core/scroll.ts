/**
 * Whether what scrolled carries `element` with it. PokerNow's chat and log scroll by themselves with
 * every message; that moves nothing on the table, and must not disturb anything that is happening there.
 * Anything that is not a scroll inside the page (a resize, the page itself) always counts.
 */
export function carries(event: Event | undefined, element: Element | undefined): boolean {
  const target = event?.target as Node | null | undefined;
  if (event?.type !== 'scroll' || target?.nodeType !== 1 || target === target.ownerDocument?.documentElement) return true;
  return Boolean(element && target.contains(element));
}
