/**
 * Give the next version its number, everywhere it is written.
 *
 *   node scripts/version.mjs 0.6.0
 *
 * Chrome compares versions number by number and refuses an update that is not higher.
 */
import { readFile, writeFile } from 'node:fs/promises';

const next = process.argv[2], was = JSON.parse(await readFile('manifest.json', 'utf8')).version, parts = (version) => version.split('.').map(Number);
if (!/^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(next ?? '')) { console.error(`Which version? It is ${was} now. For example: node scripts/version.mjs ${parts(was).with(1, parts(was)[1] + 1).with(2, 0).join('.')}`); process.exit(1); }
const [a, b] = [parts(next), parts(was)], first = a.findIndex((part, index) => part !== b[index]); if (first < 0 || a[first] < b[first]) { console.error(`${next} is not higher than ${was}.`); process.exit(1); }
const change = async (file, pattern, times = 1) => { const text = await readFile(file, 'utf8'); let left = times; const done = text.replace(pattern, (all, before, after) => (left-- > 0 ? `${before}${next}${after}` : all)); if (left > 0) throw new Error(`${file} does not name version ${was} where it should.`); return [file, done]; };
const old = was.replaceAll('.', '\\.'), json = new RegExp(`("version": ")${old}(")`, 'g');
// All of them are worked out before any is written, so a mistake leaves nothing half done.
for (const [file, text] of await Promise.all([change('manifest.json', json), change('package.json', json), change('package-lock.json', json, 2), change('src/version.ts', new RegExp(`(VERSION = ')${old}(')`, 'g'))])) await writeFile(file, text);
console.log(`${was} is now ${next}. Write down what is new in CHANGELOG.md.`);
