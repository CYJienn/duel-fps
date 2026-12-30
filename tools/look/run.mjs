// Takes pictures of the graphics. Usage: node tools/look/run.mjs <shots.json> <output folder> [width] [height] [quality]
import { readFileSync, mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
const [file, out, w = '1280', h = '720', quality = 'medium'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const server = await createServer({ configFile: false, root: process.cwd(), publicDir: process.env.LOOK_PUBLIC ?? 'public', logLevel: 'error', server: { port: +(process.env.LOOK_PORT ?? 4192) } });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', args: ['--force_high_performance_gpu'] });
try {
  const page = await browser.newPage({ viewport: { width: +w, height: +h } });
  page.on('pageerror', (e) => console.log('ERROR', e.message));
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log(`${m.type()}:`, m.text().slice(0, 700)); });
  await page.goto(`http://localhost:${process.env.LOOK_PORT ?? 4192}/tools/look/index.html?quality=${quality}&map=${process.env.LOOK_MAP ?? 'depot'}`);
  await page.waitForFunction(() => 'loading' in window);
  const start = Date.now();
  await page.evaluate(() => window.loading);
  console.log(`loaded in ${((Date.now() - start) / 1000).toFixed(1)} s on`, await page.evaluate(() => window.r.gpu));
  for (const [name, shot] of Object.entries(JSON.parse(readFileSync(file, 'utf8')))) {
    await page.evaluate((s) => window.look(s), shot);
    await page.screenshot({ path: `${out}/${name}.png` });
    if (shot.foe && process.argv.includes('--measure')) {
      const m = await page.evaluate(() => window.measure());
      console.log(name.padEnd(12), 'lowest', m.low.toFixed(3), 'highest', m.high.toFixed(3), 'head bone', m.head.map((n) => n.toFixed(2)).join(' '));
    }
  }
  console.log(JSON.stringify(await page.evaluate(() => window.r.stats())));
  if (process.argv.includes('--gaps')) {
    const { compared, list } = await page.evaluate(() => window.gaps(20000, 0.25));
    console.log(`${compared} looks compared with the walls that stop players, ${list.length} places differ`);
    for (const l of list.slice(0, 40)) console.log('  ', l);
  }
  if (process.argv.includes('--bounce')) for (const at of [[-2.2, 1.9, 0], [-11.5, 1.5, 0.6], [-8.9, 1.5, 11], [-16, 1.5, 0], [0, 1.5, 9], [-13.9, 1.5, -6]]) console.log('bounced light at', at.join(' '), (await page.evaluate((a) => window.bounce(a), at)).toFixed(2));
} finally {
  await browser.close();
  await server.close();
}
