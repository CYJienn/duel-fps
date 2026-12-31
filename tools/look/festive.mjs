// Finds places for the Chinese New Year decoration on a map and writes src/client/render/festive/<map>.json.
// Usage: node tools/look/festive.mjs <depot | harbour | oldtown>
// Run it again after the look of a map has changed. A unit test checks that nothing hangs between two players.
import { writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
const map = process.argv[2];
const WANT = {
  // high: at which heights a rope may hang. Indoors just below the ceiling.
  depot: { ropes: 14, doors: 7, papers: 18, years: 5, high: [3.95, 5.1] },
  harbour: { ropes: 12, doors: 7, papers: 16, years: 5, high: [4.4, 5.2, 6] },
  oldtown: { ropes: 13, doors: 7, papers: 18, years: 5, high: [4.3, 5, 5.7] },
}[map];
if (!WANT) throw new Error('Say depot, harbour or oldtown.');
const PORT = +(process.env.LOOK_PORT ?? 4193);
const server = await createServer({ configFile: false, root: process.cwd(), publicDir: 'public', logLevel: 'error', server: { port: PORT } });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', args: ['--force_high_performance_gpu'] });
try {
  const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
  page.setDefaultTimeout(0);
  page.on('pageerror', (e) => console.log('ERROR', e.message));
  await page.goto(`http://localhost:${PORT}/tools/look/index.html?quality=low&map=${map}`);
  await page.waitForFunction(() => 'loading' in window);
  await page.evaluate(() => window.loading);
  const { found, plan } = await page.evaluate((w) => window.festive(w), WANT);
  const rows = (list) => (list.length === 0 ? '[]' : `[\n${list.map((r) => `    ${JSON.stringify(r)}`).join(',\n')}\n  ]`);
  writeFileSync(`src/client/render/festive/${map}.json`, `{\n${Object.entries(plan).map(([k, v]) => `  "${k}": ${rows(v)}`).join(',\n')}\n}\n`);
  console.log(`${map}: ${found} possible ropes;`, Object.entries(plan).map(([k, v]) => `${v.length} ${k}`).join(', '));
} finally {
  await browser.close();
  await server.close();
}
