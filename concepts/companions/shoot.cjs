const { chromium } = require('playwright');
(async () => {
  const keys = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  for (const k of keys) {
    const [model, query = ''] = k.split('?');
    const p = await b.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
    const errors = []; p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await p.goto(`http://127.0.0.1:8766/viewer.html?model=${model}&${query}`);
    try { await p.waitForFunction(() => globalThis.__done, null, { timeout: 60000 }); } catch { console.log(model, 'TIMEOUT', errors.join(' | ')); await p.close(); continue; }
    console.log(JSON.stringify(await p.evaluate(() => globalThis.__stats)), errors.length ? 'ERR ' + errors.join(' | ') : '');
    await p.locator('canvas').screenshot({ path: `shots/${model}${query ? '-' + query.replace(/[^a-z0-9]/gi, '') : ''}.png` });
    await p.close();
  }
  await b.close();
})();
