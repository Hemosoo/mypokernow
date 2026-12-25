import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DEFAULTS } from '../src/salon/preferences';
import { addProblem, explainError, keepProblems, noteProblem, readProblems, tidy, type Problem } from '../src/support/problems';
import { describe, REPO, reportLink, titleOf, written, type Facts } from '../src/support/report';
import { createDefaultLibrary } from '../src/themes/defaults';
import { VERSION } from '../src/version';

const wait = (ms: number): Promise<void> => new Promise((done) => { setTimeout(done, ms); });
const problem = (what: string, times = 1, at = Date.now()): Problem => ({ at, where: 'Not caught', what, times });
const facts = (change: Partial<Facts> = {}): Facts => ({ version: VERSION, extension: true, library: createDefaultLibrary(), room: DEFAULTS, computer: ['Browser: Fixture 1'], systemReducedMotion: false, problems: [],
  tables: [{ state: 'ready', reason: 'Table appearance is active.', tableCount: 1, boardCount: 2, seatCount: 6, cardCount: 14, observedAt: 0, version: VERSION }], ...change });
const fields = (url: string): Record<string, string> => Object.fromEntries(new URL(url).searchParams);

test('one version, everywhere it is written', async () => {
  for (const file of ['manifest.json', 'package.json', 'package-lock.json']) assert.equal(JSON.parse(await readFile(file, 'utf8')).version, VERSION, file);
});

test('kept problems name our own files, never a game, a link or a person', () => {
  const error = new TypeError('Cannot read https://www.pokernow.com/games/pglSecret for ann@example.com');
  error.stack = 'TypeError: x\n    at draw (chrome-extension://abcdefghijklmnop/content.js:1:234)\n    at two (chrome-extension://abcdefghijklmnop/content.js:2:9)\n    at a (b:1)\n    at fourth (b:2)';
  const line = explainError(error);
  assert.match(line, /^TypeError: Cannot read \(link\) for \(email\) at draw \(content\.js:1:234\) at two/); assert.doesNotMatch(line, /pglSecret|example|abcdefgh|fourth/);
  assert.equal(tidy('see pokernow.com/games/pgl123 now'), 'see (link) now'); assert.ok(tidy('x'.repeat(5000)).length <= 420);
  assert.equal(explainError('plain'), 'plain'); assert.equal(explainError(undefined), 'undefined'); assert.equal(explainError({ message: 'like an error' }), 'like an error');
});

test('the same fault is counted, old ones are forgotten, and junk in storage is ignored', () => {
  let list: Problem[] = []; for (let i = 0; i < 30; i++) list = addProblem(list, problem(`fault ${i}`)); assert.equal(list.length, 20); assert.equal(list.at(-1)!.what, 'fault 29');
  list = addProblem(list, problem('fault 15')); assert.equal(list.length, 20); assert.deepEqual([list.at(-1)!.what, list.at(-1)!.times], ['fault 15', 2]);
  assert.deepEqual(readProblems([null, 4, { at: 'x' }, problem('old', 1, Date.now() - 15 * 86_400_000), problem('new'), { ...problem('odd'), times: -1 }]).map((item) => item.what), ['new']);
  assert.deepEqual(readProblems('nonsense'), []);
});

test('only our own uncaught errors are kept, and a storm of them is one write', async () => {
  const view = new EventTarget() as unknown as Window & EventTarget; Object.assign(view, { setTimeout: (run: () => void) => setTimeout(run, 5), clearTimeout });
  const own = 'chrome-extension://fixture/'; let saved: Problem[] = [], writes = 0;
  const stop = keepProblems(view, own, { read: async () => saved, write: async (list) => { saved = list; writes++; } });
  const thrown = (filename: string, message: string): void => { view.dispatchEvent(Object.assign(new Event('error'), { filename, message })); };
  const warn = console.warn; let warned = 0; console.warn = () => { warned++; };
  try {
    thrown('https://www.pokernow.com/app.js', 'the site’s own trouble'); thrown(`${own}index.html`, 'ResizeObserver loop completed with undelivered notifications.');
    for (let i = 0; i < 500; i++) thrown(`${own}content.js`, 'ours');
    for (let i = 0; i < 3; i++) noteProblem('The Salon could not open.', 'no WebGL');
    await wait(40);
    assert.deepEqual(saved.map(({ where, what, times }) => [where, what, times]), [['Not caught', 'ours', 500], ['The Salon could not open.', 'no WebGL', 3]]); assert.equal(writes, 1); assert.equal(warned, 1, 'said once, counted three times');
    stop(); thrown(`${own}content.js`, 'after'); noteProblem('After', 'x'); await wait(20); assert.equal(writes, 1, 'nothing is kept after the page is left');
  } finally { console.warn = warn; }
});

test('a report describes the setup without naming what is private', () => {
  const library = createDefaultLibrary(); library.settings.activeThemeId = 'room-salon';
  const text = describe(facts({ library, problems: [problem('first'), problem('second', 3)] }));
  assert.match(text, /Theme: The Salon\n/); assert.match(text, /The Salon: graphics auto, sound on/); assert.match(text, /PokerNow tab: ready; tables 1, seats 6, boards 2, cards 14/);
  assert.ok(text.indexOf('second (3 times)') < text.indexOf('caught first'), 'newest first');
  const own = createDefaultLibrary(), mine = { ...structuredClone(own.themes.find((theme) => theme.id === 'room-puppy')!), id: 'mine', name: 'Ann and Bob’s home game' }; own.themes.push(mine); own.settings.activeThemeId = 'mine';
  const about = describe(facts({ library: own, tables: [] })); assert.match(about, /Theme: their own, with a puppy/); assert.doesNotMatch(about, /Ann/); assert.match(about, /none answered/); assert.doesNotMatch(about, /The Salon:/);
  assert.match(describe(facts({ tables: [{ ...facts().tables[0]!, version: '0.1.0' }] })), /still on version 0\.1\.0/);
});

test('the link fills in GitHub’s form and always fits, even for someone who has to sign in first', async () => {
  const details = describe(facts({ problems: Array.from({ length: 20 }, (_, i) => problem(`fault ${i} ${'detail '.repeat(40)}`)) }));
  const short = reportLink('problem', 'The river card is blank & "stuck" #3\nIt was a bomb pot 🃏', describe(facts()));
  assert.ok(short.complete); assert.ok(short.url.startsWith(`${REPO}/issues/new?`));
  assert.deepEqual(fields(short.url), { template: 'problem.yml', title: 'The river card is blank & "stuck" #3', what: 'The river card is blank & "stuck" #3\nIt was a bomb pot 🃏', details: describe(facts()) });
  assert.deepEqual(Object.keys(fields(reportLink('idea', 'Snow', '').url)), ['template', 'title', 'what']);
  const size = (url: string): number => encodeURIComponent(url).length;
  const noisy = reportLink('problem', 'Short words', details); assert.ok(size(noisy.url) <= 7400); assert.ok(noisy.complete, 'old problems make way for words'); assert.equal(fields(noisy.url).what, 'Short words'); assert.match(fields(noisy.url).details!, /fault 19/);
  for (const text of ['word '.repeat(3000), '🃏'.repeat(3000), '牌'.repeat(3000), 'broken \uD83C half '.repeat(900)]) {
    const long = reportLink('problem', text, details); assert.equal(long.complete, false); assert.ok(size(long.url) <= 7400 && size(long.url) > 6800, String(size(long.url))); assert.match(fields(long.url).what!, /cut short here/); assert.match(fields(long.url).details!, /Version/);
    assert.ok(written('problem', text, details).includes(text.trim()), 'the copied report is whole');
  }
  assert.equal(titleOf('  One line\nand more'), 'One line'); assert.ok(titleOf('many words '.repeat(30)).length <= 80);
  // The names used in the link are the names in the forms, and the forms' labels are ones the repository has.
  for (const [kind, ids] of [['problem', ['what', 'details']], ['idea', ['what']]] as const) {
    const form = await readFile(`.github/ISSUE_TEMPLATE/${kind}.yml`, 'utf8'); assert.deepEqual([...form.matchAll(/^ {4}id: (\w+)$/gm)].map((match) => match[1]), ids);
  }
});
