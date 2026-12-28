// Brightness against Blender's pictures, and time for each frame. Usage: node tools/look/measure.mjs <bake folder> [gpu: high|low]
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
const [folder, gpu = 'high'] = process.argv.slice(2);
const temp = '.wrangler/look';
mkdirSync(temp, { recursive: true });
const server = await createServer({ configFile: false, root: process.cwd(), logLevel: 'error', server: { port: 4194 } });
await server.listen();
// Asking Chrome for the slower chip does not work on Windows. Naming it by its Windows number does.
const intel = () => {
  const out = execFileSync('powershell', ['-NoProfile', '-Command', "Get-ChildItem 'HKLM:\\SOFTWARE\\Microsoft\\DirectX' | ForEach-Object { $p = Get-ItemProperty $_.PSPath; if ($p.Description -like '*Intel*') { \"$([int64]($p.AdapterLuid -shr 32)),$([int64]($p.AdapterLuid -band 0xffffffffL))\" } }"], { encoding: 'utf8' }).trim();
  if (!/^\d+,\d+$/.test(out)) throw new Error('No Intel graphics chip found.');
  return out;
};
const chosen = { high: ['--force_high_performance_gpu'], low: gpu === 'low' ? [`--use-adapter-luid=${intel()}`] : [] };
const browser = await chromium.launch({ channel: 'chrome', args: chosen[gpu] });
const VIEWS = { mid: [[-11.5, 1.63, 0.6], [8, 1.4, -0.3]], lane: [[-8.9, 1.63, 11.0], [6, 1.3, 7.5]] };
const SPOTS = [
  { at: [-11.5, 1.63, 0.6], yaw: -1.52 }, { at: [-8.9, 1.63, 11], yaw: -1.34 }, { at: [16.5, 1.63, 11], yaw: 0.9 },
];
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  page.on('pageerror', (e) => console.log('ERROR', e.message));
  await page.goto('http://localhost:4194/tools/look/index.html');
  await page.waitForFunction(() => 'loading' in window);
  await page.evaluate(() => window.loading);
  console.log('graphics chip:', await page.evaluate(() => window.r.gpu), '| pictures:', (await page.evaluate(() => window.pictures())).toFixed(0), 'MB');
  if (gpu === 'high') {
    for (const f of ['blender-mid', 'blender-lane', 'map-clean', 'props-clean']) copyFileSync(`${folder}/${f}.exr`, `${temp}/${f}.exr`);
    const compare = async (what) => {
      for (const [name, [eye, at]] of Object.entries(VIEWS)) {
        const { picture, ...rest } = await page.evaluate(([u, e, a]) => window.compare(u, e, a), [`/${temp}/blender-${name}.exr`, eye, at]);
        writeFileSync(`.wrangler/brightness-${what}-${name}.png`, Buffer.from(picture.split(',')[1], 'base64'));
        console.log(`brightness, ours / Blender, ${what}, ${name}:`, JSON.stringify(rest));
      }
    };
    await compare('as-played');
    // Blender's picture has no painted dirt and no corner darkening, so the fair comparison leaves them out here too.
    await page.evaluate((t) => window.plain({ ao: 0, map: `/${t}/map-clean.exr`, props: `/${t}/props-clean.exr` }), temp);
    await compare('light-only');
  }
  for (const q of ['low', 'medium', 'high']) {
    const out = [];
    for (const [i, s] of SPOTS.entries()) {
      // An opponent close by and a muzzle flash: the most expensive moment of a duel.
      const shot = { ...s, fire: true, foe: { x: s.at[0] - Math.sin(s.yaw) * 4, y: 0, z: s.at[2] - Math.cos(s.yaw) * 4, yaw: s.yaw + 3, vx: 2 } };
      out.push(await page.evaluate(async ([level, shot, first]) => {
        if (first) window.r.setQuality(level);
        window.look(shot);
        const ms = window.r.benchmark(60);
        window.r.gl.info.reset();
        window.r.draw();
        return { ms: +ms.toFixed(2), ...window.r.stats() };
      }, [q, shot, i === 0]));
    }
    console.log(q.padEnd(7), out.map((o) => `${o.ms} ms, ${o.calls} calls, ${Math.round(o.triangles / 1000)}k triangles`).join(' | '));
  }
} finally {
  await browser.close();
  await server.close();
  rmSync(temp, { recursive: true, force: true });
}
