/** The built preview page (the replica table, dressed by the very Runtime the extension runs) in a real Chromium, for the test scripts. */
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.html': 'text/html', '.json': 'application/json', '.webp': 'image/webp' };

export async function replicaBrowser() {
  const { chromium } = createRequire(import.meta.url)('playwright'), root = path.resolve('dist');
  const server = createServer(async (request, response) => {
    if (request.url === '/favicon.ico') { response.writeHead(204).end(); return; }
    try {
      const file = path.resolve(root, `.${decodeURIComponent(new URL(request.url, 'http://localhost').pathname)}`);
      if (!file.startsWith(root + path.sep)) { response.writeHead(403).end(); return; }
      response.setHeader('Content-Type', TYPES[path.extname(file)] ?? 'application/octet-stream'); response.end(await readFile(file));
    } catch { response.writeHead(404).end(); }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({ headless: true, channel: 'chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  return {
    browser,
    /** A page with the table on it. Whatever goes wrong there is added to `errors`. */
    async open({ width = 1366, height = 768, query = 'players=6' }, errors = []) {
      const page = await browser.newPage({ viewport: { width, height } });
      page.on('pageerror', (error) => errors.push(error.message)); page.on('console', (message) => { if (message.type() === 'error' || /PokerNow Customizer/.test(message.text())) errors.push(message.text().slice(0, 200)); });
      await page.goto(`http://127.0.0.1:${server.address().port}/preview.html?${query}&quality=low&hint=0`); await page.waitForFunction(() => globalThis.__pncReplica); return page;
    },
    async close() { await browser.close(); server.close(); },
  };
}
export const bare = (page) => page.evaluate(() => { __pncReplica.runtime.configure(undefined, undefined); });
/** Put a theme on and wait until it is really there: the room open, the pet on the table. */
export async function wear(page, id) {
  await page.selectOption('select[aria-label="Room"]', id);
  if (id === 'room-salon') await page.waitForFunction(() => document.documentElement.getAttribute('data-pnc-scene') === 'salon', null, { timeout: 60000 });
  if (id === 'room-puppy' || id === 'room-cat') await page.waitForFunction(() => __pncReplica.runtime.companionDebug(), null, { timeout: 30000 });
}
/** Everything the extension may have put on the page outside its own overlay. */
export const traces = (page) => page.evaluate(() => JSON.stringify({ html: [...document.documentElement.attributes].map(({ name, value }) => `${name}=${value}`).filter((one) => /pnc/.test(one)), body: document.body.getAttribute('style') ?? '', sheets: document.querySelectorAll('style[data-pnc-owned]').length,
  marks: [...document.querySelectorAll('#main-container *')].filter((element) => [...element.attributes].some(({ name }) => /^data-pnc-/.test(name)) || [...element.style].some((name) => /^--pnc/.test(name))).length, canvases: document.querySelectorAll('canvas').length + __pncReplica.runtime.surface.querySelectorAll('canvas').length }));
