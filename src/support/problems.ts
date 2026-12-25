/**
 * What went wrong lately, kept on this computer so a report can say more than "it broke".
 * Only the extension's own faults are kept: never the site's, and never anything about a hand.
 */
export interface Problem { at: number; where: string; what: string; times: number }
export interface ProblemStore { read(): Promise<unknown>; write(list: Problem[]): Promise<void> }

export const PROBLEMS_KEY = 'pnc.problems';
const MOST = 20, KEEP = 14 * 86_400_000, LONG = 420;

/** Take out anything that could point at a person or a game. Places in our own files stay: they are what makes a fault findable. */
export function tidy(text: string): string {
  return text.replace(/chrome-extension:\/\/[a-z]+\//g, '').replace(/\b(?:https?|wss?|blob|data|file):\S+/gi, '(link)').replace(/\b(?:\w+\.)*pokernow\.(?:com|club)\S*/gi, '(link)')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '(email)').replace(/\s+/g, ' ').trim().slice(0, LONG);
}
/** An error in one line: its message and the first few places it passed through. */
export function explainError(error: unknown): string {
  if (!(error instanceof Error)) return tidy(typeof error === 'string' ? error : String((error as { message?: unknown } | null)?.message ?? error));
  const places = (error.stack ?? '').split('\n').filter((line) => /^\s*at /.test(line)).slice(0, 3).map((line) => line.trim());
  return tidy([`${error.name}: ${error.message}`, ...places].join(' '));
}

/** Whatever is in storage, only well-formed and recent entries come out. */
export function readProblems(value: unknown, now = Date.now()): Problem[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is Problem => typeof item === 'object' && item !== null && typeof item.where === 'string' && typeof item.what === 'string' && Number.isFinite(item.at) && Number.isInteger(item.times) && item.times > 0 && now - item.at < KEEP)
    .map(({ at, where, what, times }) => ({ at, where: tidy(where), what: tidy(what), times })).slice(-MOST);
}
/** Newest last. The same fault again is counted, not listed again. */
export function addProblem(list: readonly Problem[], next: Problem): Problem[] {
  const same = list.find((item) => item.where === next.where && item.what === next.what);
  return [...list.filter((item) => item !== same), { ...next, times: next.times + (same?.times ?? 0) }].slice(-MOST);
}

let hear: ((where: string, what: string) => void) | undefined, last = '';
/** Say in the console that something failed (once, if it goes on failing the same way), and remember it if this page keeps a list. */
export function noteProblem(where: string, error: unknown): void {
  try {
    const what = explainError(error), said = `${where} ${what}`;
    if (said !== last) console.warn(`[PokerNow Customizer] ${where}`, error);
    last = said; hear?.(where, what);
  } catch { /* Keeping notes must never be a problem of its own. */ }
}

export function problemStore(): ProblemStore | undefined {
  if (typeof chrome === 'undefined' || !chrome.storage?.local) return undefined;
  return { read: async () => (await chrome.storage.local.get(PROBLEMS_KEY))[PROBLEMS_KEY], write: (list) => chrome.storage.local.set({ [PROBLEMS_KEY]: list }) };
}

/**
 * Keep this page's problems: the ones our code reports, and errors nobody caught, if they come from our own files
 * (addresses starting with `own`). Writes are gathered, so a fault on every frame costs one write now and then.
 */
export function keepProblems(view: Window, own: string, store: ProblemStore | undefined): () => void {
  if (!store) return () => {};
  let waiting: Problem[] = [], timer: number | undefined, busy = false, wrote = false;
  const flush = async (): Promise<void> => {
    timer = undefined; const fresh = waiting; waiting = []; busy = true;
    try { await store.write(fresh.reduce(addProblem, readProblems(await store.read()))); wrote = true; } catch { /* Storage is full, or the extension was updated under this tab. */ }
    busy = false; if (waiting.length) plan();
  };
  const plan = (): void => { if (timer === undefined && !busy) timer = view.setTimeout(() => { void flush(); }, wrote ? 8000 : 500); };
  const add = (where: string, what: string): void => {
    if (/ResizeObserver loop|Extension context invalidated/.test(what)) return;
    waiting = addProblem(waiting, { at: Date.now(), where: tidy(where), what, times: 1 }); plan();
  };
  const thrown = (event: ErrorEvent): void => { if (event.filename?.startsWith(own)) add('Not caught', event.error ? explainError(event.error) : tidy(event.message)); };
  const rejected = (event: PromiseRejectionEvent): void => { const reason: unknown = event.reason; if (reason instanceof Error && reason.stack?.includes(own)) add('Not caught', explainError(reason)); };
  hear = add; view.addEventListener('error', thrown); view.addEventListener('unhandledrejection', rejected);
  return () => { if (hear === add) hear = undefined; view.removeEventListener('error', thrown); view.removeEventListener('unhandledrejection', rejected); view.clearTimeout(timer); };
}
