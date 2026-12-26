/**
 * dist/ is the extension exactly as people get it: nothing for debugging in it, so what is tested is what ships.
 * The maps that turn a stack trace from a report back into our source go to maps/ instead.
 * `npm run build -- --debug` leaves them where a browser's developer tools look for them.
 */
import { build as viteBuild } from 'vite';
import { build } from 'esbuild';
import { copyFile, mkdir, readdir, rename, rm } from 'node:fs/promises';
import path from 'node:path';

const debug = process.argv.includes('--debug');
await import('./generate-icons.mjs');
await viteBuild({ build: { sourcemap: debug ? true : 'hidden' } });
const bundle = (entry, outfile, format = 'esm') => build({ entryPoints: [entry], bundle: true, format, target: 'chrome120', outfile, sourcemap: debug ? true : 'external', minify: true, legalComments: 'linked' });
await Promise.all([
  bundle('src/content/index.ts', 'dist/content.js', 'iife'),
  bundle('src/background/index.ts', 'dist/background.js'),
  // The 3D module (Three.js: the companions and the Anime room's cinema) ships on its own; content.js imports it only when a theme needs it.
  bundle('src/puppy/index.ts', 'dist/puppy.js'),
  // The Salon: the first-person room. Its meshes and textures are copied from public/salon by Vite.
  bundle('src/salon/index.ts', 'dist/salon.js'),
  copyFile('manifest.json', 'dist/manifest.json'), copyFile('THIRD_PARTY_NOTICES.md', 'dist/THIRD_PARTY_NOTICES.md'), copyFile('LICENSE', 'dist/LICENSE'),
]);
if (!debug) {
  await rm('maps', { recursive: true, force: true }); await mkdir('maps');
  for (const file of await readdir('dist', { recursive: true })) if (file.endsWith('.map')) await rename(path.join('dist', file), path.join('maps', path.basename(file)));
}
