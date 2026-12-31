// Does a headshot on the screen count as one? Usage: node tools/look/heads.mjs [--bare] [--woman] [file with an earlier recording]
// --bare measures the head without a helmet, as in pistol rounds.
// Looks along lines, 1 cm apart, at the drawn head and around it, and compares what they meet with the hitboxes.
// What was seen is kept in .wrangler/heads.json, so other hitboxes can be tried without the browser.
import { readFileSync, writeFileSync } from 'node:fs';
import { hitPlayer, localHitboxes } from '../../src/shared/hitboxes.ts';
const BARE = process.argv.includes('--bare');
const given = process.argv.slice(2).find((a) => !a.startsWith('--'));
const WOMAN = process.argv.includes('--woman');
const KEPT = `.wrangler/heads${WOMAN ? '-woman' : ''}${BARE ? '-bare' : ''}.json`;
const HALF = 26;
const RAD = Math.PI / 180;
const stand = { x: 0, y: 0, z: 0, yaw: 0 };
/** Six moments of a stride. */
const moments = [0.9, 1, 1.1, 1.2, 1.3, 1.4];
const run = (vx, vz, more = {}) => moments.map((seconds) => ({ ...stand, vx, vz, seconds, ...more }));
const POSES = {
  'standing, rifle': [stand],
  'standing, pistol': [{ ...stand, slot: 1 }],
  'standing, knife': [{ ...stand, slot: 2 }],
  'reloading the rifle': [0.2, 0.5, 0.8].map((reload) => ({ ...stand, reload })),
  'running forward': run(0, -5.46),
  'running back': run(0, 5.46),
  'running right': run(5.46, 0),
  'running left': run(-5.46, 0),
  'running diagonally': run(3.86, -3.86),
  'walking': run(0, -2.3),
  'half crouched': [{ ...stand, crouch: 4.5 }],
  'crouched': [{ ...stand, crouch: 9 }],
  'crouched, moving': run(1.85, 0, { crouch: 9 }),
  'looking 15 degrees up': [{ ...stand, pitch: 15 * RAD }],
  'looking 15 degrees down': [{ ...stand, pitch: -15 * RAD }],
  'looking 35 degrees up': [{ ...stand, pitch: 35 * RAD }],
  'looking 35 degrees down': [{ ...stand, pitch: -35 * RAD }],
  'crouched, looking up': [{ ...stand, crouch: 9, pitch: 15 * RAD }],
  'crouched, looking down': [{ ...stand, crouch: 9, pitch: -15 * RAD }],
};
/** Seen from the front, half from the side, from the side and from behind, 12 m away. */
const from = [0, 45, 90, 180, 270, 315].map((a) => [-12 * Math.sin(a * RAD), 1.63, -12 * Math.cos(a * RAD)]);

async function record() {
  const { chromium } = await import('@playwright/test');
  const { createServer } = await import('vite');
  const server = await createServer({ configFile: false, root: process.cwd(), logLevel: 'error', server: { port: +(process.env.LOOK_PORT ?? 4193) } });
  await server.listen();
  const browser = await chromium.launch({ channel: 'chrome', args: ['--force_high_performance_gpu'] });
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
    page.on('pageerror', (e) => console.log('ERROR', e.message));
    await page.goto(`http://localhost:${process.env.LOOK_PORT ?? 4193}/tools/look/index.html?quality=low`);
    await page.waitForFunction(() => 'loading' in window);
    await page.evaluate(() => window.loading);
    const all = {};
    for (const [name, foes] of Object.entries(POSES)) {
      all[name] = await page.evaluate(([list, eyes]) => list.map((foe) => ({ foe, ...window.heads({ foe, from: eyes }) })), [foes.map((f) => ({ ...f, bare: BARE, look: { body: WOMAN ? 'female' : 'male' } })), from]);
    }
    writeFileSync(KEPT, JSON.stringify(all));
    return all;
  } finally {
    await browser.close();
    await server.close();
  }
}

const norm = (v) => v.map((n) => n / Math.hypot(...v));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** The direction of every line, in the order of the cells. */
export function lines(eye, aim) {
  const to = aim.map((n, i) => n - eye[i]);
  const dir = norm(to);
  const right = norm(cross(dir, [0, 1, 0]));
  const up = cross(right, dir);
  const out = [];
  for (let y = -HALF; y <= HALF; y++) for (let x = -HALF; x <= HALF; x++) out.push(norm(to.map((n, i) => n + (right[i] * x + up[i] * y) / 100)));
  return out;
}
const SHOWN = ['air', 'head', 'neck', 'body'];
export function count(moments_) {
  const c = {};
  for (const { foe, views } of moments_) {
    const pose = { ...foe, crouch: foe.crouch ?? 0, pitch: foe.pitch ?? 0, slot: foe.slot ?? 0, helmet: !foe.bare };
    views.forEach(({ aim, cells }, i) => lines(from[i], aim).forEach((dir, k) => {
      const key = `${SHOWN[cells[k]]}>${hitPlayer(from[i], dir, pose, 100)?.part ?? 'miss'}`;
      c[key] = (c[key] ?? 0) + 1 / moments_.length;
    }));
  }
  return c;
}
const sum = (o, test) => Object.entries(o).reduce((n, [k, v]) => n + (test(...k.split('>')) ? v : 0), 0);
const pct = (a, b) => `${((100 * a) / Math.max(1, b)).toFixed(0)}%`.padStart(5);
const row = (name, c) => {
  const seen = sum(c, (s) => s === 'head');
  const game = sum(c, (_, g) => g === 'head');
  console.log(name.padEnd(26), pct(sum(c, (s, g) => s === 'head' && g === 'head'), seen), pct(sum(c, (s, g) => s === 'head' && g !== 'head' && g !== 'miss'), seen), pct(sum(c, (s, g) => s === 'head' && g === 'miss'), seen),
    '  |', ...['head', 'neck', 'body', 'air'].map((x) => pct(sum(c, (s, g) => g === 'head' && s === x), game)));
};
if (import.meta.main) {
  const all = given ? JSON.parse(readFileSync(given, 'utf8')) : await record();
  console.log(' '.repeat(26), ' drawn head, the game says   |  the game says head, drawn there');
  console.log(' '.repeat(26), ' head  body  miss   |  head  neck  body   air');
  const total = {};
  const middles = [];
  for (const [name, list] of Object.entries(all)) {
    const c = count(list);
    for (const [k, v] of Object.entries(c)) total[k] = (total[k] ?? 0) + v;
    row(name, c);
    const mean = (get) => list.reduce((n, m) => n + get(m), 0) / list.length;
    const ball = localHitboxes(list[0].foe.crouch ?? 0, list[0].foe.pitch ?? 0, !list[0].foe.bare)[0];
    const middle = [0, 1, 2].map((i) => mean((m) => m.centre[i] - (i === 2 ? -1 : 1) * (ball.a[i] + ball.b[i]) / 2) * 100);
    middles.push(`${name.padEnd(26)} ${middle.map((n) => n.toFixed(1).padStart(6)).join(' ')}   |  ${[0, 1, 2].map((i) => (mean((m) => m.size[i]) * 100).toFixed(0).padStart(4)).join(' ')}`);
  }
  row('ALL', total);
  console.log(`\n${' '.repeat(26)} drawn head from the hitbox | size of the head, cm\n${' '.repeat(26)}  right     up   back   | wide high deep`);
  console.log(middles.join('\n'));
}
