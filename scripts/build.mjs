import { build as viteBuild } from 'vite';
import { build } from 'esbuild';
import { copyFile, mkdir } from 'node:fs/promises';
await import('./generate-icons.mjs');
await viteBuild();
await build({entryPoints: ['src/content/index.ts'], bundle: true, format: 'iife', target: 'chrome120', outfile: 'dist/content.js', sourcemap: true, minify: true});
// The 3D module (Three.js: the companions and the Anime room's cinema) ships on its own; content.js imports it only when a theme needs it.
await build({entryPoints: ['src/puppy/index.ts'], bundle: true, format: 'esm', target: 'chrome120', outfile: 'dist/puppy.js', sourcemap: true, minify: true, legalComments: 'linked'});
// The Salon: the first-person room. Its meshes and textures are copied from public/salon by Vite.
await build({entryPoints: ['src/salon/index.ts'], bundle: true, format: 'esm', target: 'chrome120', outfile: 'dist/salon.js', sourcemap: true, minify: true, legalComments: 'linked'});
await build({entryPoints: ['src/background/index.ts'], bundle: true, format: 'esm', target: 'chrome120', outfile: 'dist/background.js', sourcemap: true, minify: true});
await mkdir('dist', {recursive:true});
await copyFile('manifest.json','dist/manifest.json');

await copyFile('THIRD_PARTY_NOTICES.md','dist/THIRD_PARTY_NOTICES.md');
