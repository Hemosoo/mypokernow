/**
 * A few words over the page when the extension cannot do what was asked of it. It takes no
 * clicks, so PokerNow's controls work straight through it, and leaves by itself.
 */
const SECONDS = 14;

/** What to tell the player when the first-person room could not open, in their terms rather than the browser's. */
export function salonNotice(reason: string): string {
  if (/webgl|draw 3D/i.test(reason)) return 'The Salon needs 3D graphics, which are off in this browser, so here is the flat table. To turn them on: Chrome Settings, System, “Use graphics acceleration when available”, then relaunch Chrome.';
  if (/graphics card/i.test(reason)) return 'The graphics card stopped drawing The Salon, so the flat table is back. Reload the page to try again.';
  return 'The Salon could not open here, so this is the flat table. Reload the page to try again.';
}

/** Show `text` near the top of the page. Returns a function that takes it away at once. */
export function showNotice(document: Document, text: string, seconds = SECONDS): () => void {
  const host = document.createElement('div'), view = document.defaultView; host.setAttribute('data-pnc-notice', '');
  host.style.cssText = 'all:initial;position:fixed;inset:12px 0 auto;z-index:2147483000;display:flex;justify-content:center;pointer-events:none';
  const note = document.createElement('div'); note.setAttribute('role', 'status'); note.textContent = text;
  note.style.cssText = 'max-width:min(460px,calc(100vw - 32px));box-sizing:border-box;padding:11px 16px;border-radius:10px;background:rgba(16,14,13,.94);color:#f3ece0;box-shadow:0 8px 30px rgba(0,0,0,.45),inset 0 0 0 1px rgba(255,235,200,.14);font:500 13px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;text-align:center';
  host.attachShadow({ mode: 'closed' }).append(note); document.documentElement.append(host);
  const timer = view?.setTimeout(() => host.remove(), seconds * 1000);
  return () => { if (timer !== undefined) view?.clearTimeout(timer); host.remove(); };
}
