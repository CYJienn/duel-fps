// Films the scripted match, one picture after the other, so the video never stutters whatever the computer does.
// Usage: node tools/demo/record.mjs <empty folder for the pictures> [first second] [last second] [pictures per second]
// Two halves can be filmed at the same time: give each its own DEMO_PORT.
// Without a graphics chip a picture in high quality takes 15 s. DEMO_QUALITY=medium or low is faster.
// The page is small and its dots are fine, so the numbers on screen stay readable in a small video.
// Then: blender -b --factory-startup -P tools/demo/encode.py -- <that folder> public/assets/demo.mp4
import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
const [out, from = '0', to = 'Infinity', rate = '30'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const PORT = +(process.env.DEMO_PORT ?? 4194);
const { DEMO_SECONDS } = await import('../../src/client/ui/demo.ts');
const server = await createServer({ configFile: false, root: process.cwd(), logLevel: 'error', server: { port: PORT } });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', args: ['--force_high_performance_gpu'] });
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 4 / 3 });
  page.on('pageerror', (e) => console.log('ERROR', e.message));
  await page.goto(`http://localhost:${PORT}/tools/demo/index.html?quality=${process.env.DEMO_QUALITY ?? 'high'}`);
  await page.waitForFunction(() => 'loading' in window, null, { timeout: 15000 });
  await page.evaluate(() => window.loading);
  const ticks = 60 / +rate;
  const end = Math.min(DEMO_SECONDS, +to);
  let n = 0;
  for (let i = 1; i <= Math.round(end * +rate); i++) {
    await page.evaluate(([t, show]) => window.next(t, show), [ticks, i > from * rate]);
    if (i <= from * rate) continue;
    n++;
    await page.screenshot({ path: `${out}/${String(i).padStart(4, '0')}.jpg`, type: 'jpeg', quality: 96 });
  }
  console.log(`${n} pictures`);
} finally {
  await browser.close();
  await server.close();
}
