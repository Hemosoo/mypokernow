/**
 * Check dist/ against everything the Chrome Web Store and our own promises ask for, and only then zip it.
 *
 *   npm run build && node scripts/package.mjs [file.zip]
 *
 * It uploads nothing. The same dist/ always gives the same zip, byte for byte.
 */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { crc32, deflateRawSync } from 'node:zlib';

const out = process.argv[2] ?? 'pokernow-customizer.zip', files = new Map(), wrong = [];
for (const entry of await readdir('dist', { recursive: true, withFileTypes: true })) if (entry.isFile()) { const file = path.join(entry.parentPath, entry.name); files.set(path.relative('dist', file).split(path.sep).join('/'), await readFile(file)); }
const must = (right, problem) => { if (!right) wrong.push(problem); }, json = async (file) => JSON.parse(await readFile(file, 'utf8')), same = (one, other) => JSON.stringify(one) === JSON.stringify(other);
const manifest = JSON.parse(files.get('manifest.json') ?? '{}'), text = [...files].filter(([name]) => /\.(js|html|css|json)$/.test(name)).map(([name, body]) => [name, body.toString('utf8')]);

// Asks for what it uses and nothing more. Adding to these lists makes Chrome ask everybody again, and has to be explained in the listing.
must(manifest.manifest_version === 3, 'Not a Manifest V3 extension.');
must(same(manifest.permissions, ['storage']), `Permissions changed: ${manifest.permissions}.`);
must(!manifest.host_permissions && !manifest.optional_permissions && !manifest.optional_host_permissions && !manifest.externally_connectable, 'It asks for something new.');
must(manifest.content_scripts?.length === 1 && same(manifest.content_scripts[0].matches, ['https://www.pokernow.com/games/*', 'https://pokernow.com/games/*']), 'It runs on other pages than PokerNow games.');
must(/script-src 'self';/.test(manifest.content_security_policy?.extension_pages ?? '') && /connect-src 'self'/.test(manifest.content_security_policy?.extension_pages ?? ''), 'The studio may load or call something from outside.');
// What the store refuses.
must(manifest.name?.length <= 75, 'The name is longer than 75 characters.'); must(manifest.description?.length <= 132, `The description is ${manifest.description?.length} characters; 132 is the most.`);
must(/unofficial/i.test(`${manifest.name} ${manifest.description}`), 'Neither the name nor the description says that it is unofficial.');
for (const size of ['16', '32', '48', '128']) { const icon = files.get(manifest.icons?.[size]); must(icon?.readUInt32BE(16) === Number(size) && icon.readUInt32BE(20) === Number(size), `The ${size} px icon is missing or another size.`); }
for (const file of [manifest.background?.service_worker, ...(manifest.content_scripts?.[0].js ?? []), ...(manifest.web_accessible_resources?.flatMap(({ resources }) => resources) ?? [])]) must(file.endsWith('*') ? [...files.keys()].some((name) => name.startsWith(file.slice(0, -1))) : files.has(file), `${file} is not in the package.`);
// One version everywhere.
for (const [file, version] of [['package.json', (await json('package.json')).version], ['package-lock.json', (await json('package-lock.json')).version], ['src/version.ts', /VERSION = '([^']+)'/.exec(await readFile('src/version.ts', 'utf8'))?.[1]]]) must(version === manifest.version, `${file} says ${version}, the manifest ${manifest.version}.`);
// No code from elsewhere, nothing left over from making it.
const KNOWN = /^https?:\/\/(www\.w3\.org|json-schema\.org|jcgt\.org|react\.dev\/errors|github\.com\/Hemosoo\/mypokernow)/;
for (const [name, body] of text) {
  must(!/sourceMappingURL/.test(body), `${name} points to a source map.`);
  must(!/\bnew Function\(|[^.\w]eval\(|importScripts\(/.test(body), `${name} runs code from text.`);
  must(!/new WebSocket|XMLHttpRequest|sendBeacon|EventSource\(/.test(body), `${name} can open a connection.`);
  must(!/localhost|127\.0\.0\.1/.test(body) || /^assets\/|^content\.js$/.test(name), `${name} names a development address.`);
  for (const [address] of body.matchAll(/https?:\/\/[\w./-]+/g)) must(KNOWN.test(address) || /pokernow\.com/.test(address), `${name} names ${address}.`);
}
for (const name of files.keys()) must(!/\.(map|ts|tsx|md5|psd|blend|py|log|env)$|(^|\/)\.|node_modules/.test(name), `${name} does not belong in it.`);
for (const name of ['LICENSE', 'THIRD_PARTY_NOTICES.md']) must(files.has(name), `${name} is missing.`);
if (wrong.length) { console.error([`Not packaged. ${wrong.length} thing${wrong.length > 1 ? 's' : ''} to put right:`, ...wrong.map((one) => `- ${one}`)].join('\n')); process.exit(1); }

/** A plain zip: the store and every unzip tool read it, and there is no clock in it. */
const local = [], central = []; let at = 0;
for (const [name, body] of [...files].sort(([a], [b]) => (a < b ? -1 : 1))) {
  const packed = deflateRawSync(body, { level: 9 }), smaller = packed.length < body.length, data = smaller ? packed : body, label = Buffer.from(name), head = Buffer.alloc(26);
  head.writeUInt16LE(20, 0); head.writeUInt16LE(0x0800, 2); head.writeUInt16LE(smaller ? 8 : 0, 4); head.writeUInt16LE(0, 6); head.writeUInt16LE(0x21, 8); head.writeUInt32LE(crc32(body), 10); head.writeUInt32LE(data.length, 14); head.writeUInt32LE(body.length, 18); head.writeUInt16LE(label.length, 22);
  const more = Buffer.alloc(14); more.writeUInt32LE(at, 10);
  local.push(Buffer.from('PK\x03\x04', 'latin1'), head, label, data); central.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), head, more, label); at += 30 + label.length + data.length;
}
const index = Buffer.concat(central), end = Buffer.alloc(22); end.write('PK\x05\x06', 'latin1'); end.writeUInt16LE(files.size, 8); end.writeUInt16LE(files.size, 10); end.writeUInt32LE(index.length, 12); end.writeUInt32LE(at, 16);
const zip = Buffer.concat([...local, index, end]); await writeFile(out, zip);
console.log(`${out}: version ${manifest.version}, ${files.size} files, ${(zip.length / 1e6).toFixed(1)} MB. Permissions: ${manifest.permissions.join(', ')}.`);
