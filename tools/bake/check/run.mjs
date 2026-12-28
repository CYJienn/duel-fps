// Compares the baked test room in the browser with Blender's own picture. Run tools/bake/room.py first.
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
const server = await createServer({ configFile: false, root: process.cwd(), logLevel: 'error', server: { port: 4191, fs: { strict: false } } });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome' });
try {
  for (const patch of [false, true]) {
    const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
    page.on('pageerror', (e) => console.log('ERROR', e.message));
    page.on('console', (m) => { if (m.type() === 'error') console.log('console:', m.text().slice(0, 600)); });
    await page.goto('http://localhost:4191/tools/bake/check/index.html');
    await page.waitForFunction(() => 'compare' in window);
    const r = await page.evaluate((p) => window.compare(p), patch);
    console.log(patch ? 'WITH the fix' : 'WITHOUT the fix (three.js as it comes)');
    for (const [k, v] of Object.entries(r)) console.log('  ', k.padEnd(13), JSON.stringify(v));
    await page.screenshot({ path: `.wrangler/bake-room/game-${patch ? 'fixed' : 'plain'}.png` });
  }
} finally {
  await browser.close();
  await server.close();
}
