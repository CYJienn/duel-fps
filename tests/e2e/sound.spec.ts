import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { accept, create, DUEL, duel, go, look, newPlayer, openProxy, originOf, test } from './helpers.ts';

/** Notes every noise of the opponent, and how far it was from the opponent on screen. Null: heard, but behind a wall. */
const record = (page: Page): Promise<void> => page.evaluate(() => {
  const w = window as any;
  const { audio, game } = w.duel;
  w.heard = [];
  const noise = audio.noise.bind(audio);
  audio.noise = (what: string, slot: number, ground: string, at: number[] | null) => {
    const v = game.opponentView;
    if (at) w.heard.push({ what, ground, off: v ? Math.hypot(at[0]! - v.x, at[2]! - v.z) : null, at: performance.now() });
    noise(what, slot, ground, at);
  };
});
const heard = (page: Page): Promise<{ what: string; ground: string; off: number | null; at: number }[]> => page.evaluate(() => (window as any).heard);
const clear = (page: Page): Promise<void> => page.evaluate(() => void ((window as any).heard.length = 0));

for (const rtt of [0, 150]) {
  test(`+${rtt} ms: running is heard where the opponent is seen, walking is not heard`, async ({ browser }) => {
    test.setTimeout(120_000);
    const proxy = await openProxy(rtt);
    const { a, b, errors } = await duel(browser, proxy);
    await record(a);
    const pace = async (ms: number, extra?: string): Promise<void> => {
      if (extra) await b.keyboard.down(extra);
      for (let t = 0; t < ms; t += 600) {
        const key = (t / 600) % 2 ? 'KeyS' : 'KeyW';
        await b.keyboard.down(key);
        await b.waitForTimeout(600);
        await b.keyboard.up(key);
      }
      if (extra) await b.keyboard.up(extra);
    };
    // From the two spawns, 33 m apart and behind walls, nothing may arrive.
    await pace(2400);
    await a.waitForTimeout(rtt + 200);
    expect(await heard(a)).toEqual([]);

    // Both run to the middle, where Ben stops 13 m away from Ann.
    await Promise.all([go(a, -1.8, 0), go(b, 11.7, 0)]);
    await clear(a);
    await pace(2400);
    await a.waitForTimeout(rtt + 250);
    const steps = (await heard(a)).filter((h): h is typeof h & { off: number } => h.what === 'step' && h.off !== null);
    const where = [await look(a), await look(b)].map((v) => v.me!);
    const apart = Math.hypot(where[0]!.x - where[1]!.x, where[0]!.z - where[1]!.z);
    console.log(`[+${rtt} ms] ${steps.length} steps heard, at the end ${apart.toFixed(1)} m; furthest from the picture ${(Math.max(0, ...steps.map((s) => s.off)) * 100).toFixed(1)} cm`);
    expect(steps.length).toBeGreaterThanOrEqual(3);
    expect(Math.max(...steps.map((s) => s.off))).toBeLessThan(0.25);

    // Same place, now slowly: silence.
    await clear(a);
    await pace(2400, 'ShiftLeft');
    await a.waitForTimeout(rtt + 200);
    expect(await heard(a)).toEqual([]);

    // Own sounds do not wait for the server.
    const own = await b.evaluate(() => ({ ...(window as any).duel.audio.counts }));
    expect(own['own-step']).toBeGreaterThan(5);
    expect(errors).toEqual([]);
    proxy.close();
  });
}

test('each ear gets the right sound, distance and walls included', async ({ browser }) => {
  const proxy = await openProxy(0);
  const { page, errors } = await newPlayer(browser, proxy);
  await page.goto(`${originOf(proxy)}/?test`);
  await expect.poll(() => page.evaluate(() => (window as any).duel.audio.loaded), { timeout: 20_000 }).toBe(true);
  const levels = await page.evaluate(async () => {
    const { audio } = (window as any).duel;
    const db = (n: number): number => 10 * Math.log10(n + 1e-12);
    const measure = async (play: (e: any) => void): Promise<{ left: number; right: number; both: number; dull: number }> => {
      let [l, r, low, all] = [0, 0, 0, 0];
      // The game picks a recording and a pitch by chance. Here every place gets the same ones, or a loud step far away is compared with a quiet one nearby.
      let seed = 1;
      Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 5; i++) {
        const ears = await audio.render(1.2, play);
        for (const [k, c] of ears.entries()) {
          let lp = 0;
          for (const v of c) {
            if (k === 0) l += v * v;
            else r += v * v;
            lp += 0.18 * (v - lp);
            low += lp * lp;
            all += v * v;
          }
        }
      }
      return { left: db(l), right: db(r), both: db(l + r), dull: low / all };
    };
    /** Listening from the middle of the open east part, looking north. dx is to the right. */
    const step = (dx: number, dz: number) => (e: any): void => {
      e.update([7, 1.63, 0], 0, 0, null);
      e.noise('step', 0, 'stone', [7 + dx, 0, dz]);
    };
    const shot = (dx: number, dz: number) => (e: any): void => {
      e.update([7, 1.63, 0], 0, 0, null);
      e.otherShot(0, [7 + dx, 1.4, dz]);
    };
    const wall = (kind: 'step' | 'shot') => (e: any): void => {
      e.update([-16, 1.63, 0], -Math.PI / 2, 0, null);
      if (kind === 'step') e.noise('step', 0, 'stone', [-11, 0, 0]);
      else e.otherShot(0, [-11, 1.4, 0]);
    };
    return {
      stepRight: await measure(step(2.4, 0)), stepLeft: await measure(step(-2.4, 0)), stepNear: await measure(step(1.5, 0)), stepFar: await measure(step(5, 0)),
      shotRight: await measure(shot(2.4, 0)), shotLeft: await measure(shot(-2.4, 0)), shotAt5: await measure(shot(5, 0)),
      stepWall: await measure(wall('step')), shotWall: await measure(wall('shot')),
      silence: await measure(() => undefined),
    };
  });
  const show = (n: number): string => n.toFixed(1);
  console.log(`step: right ear minus left ear ${show(levels.stepRight.right - levels.stepRight.left)} dB from the right, ${show(levels.stepLeft.right - levels.stepLeft.left)} dB from the left; ` +
    `behind a wall ${show(levels.stepFar.both - levels.stepWall.both)} dB quieter; shot behind a wall ${show(levels.shotAt5.both - levels.shotWall.both)} dB quieter`);
  expect(levels.stepRight.right - levels.stepRight.left).toBeGreaterThan(2.5);
  expect(levels.stepLeft.left - levels.stepLeft.right).toBeGreaterThan(2.5);
  expect(levels.shotRight.right - levels.shotRight.left).toBeGreaterThan(2.5);
  expect(levels.shotLeft.left - levels.shotLeft.right).toBeGreaterThan(2.5);
  expect(levels.stepNear.both - levels.stepFar.both).toBeGreaterThan(1.5);
  expect(levels.stepFar.both - levels.stepWall.both).toBeGreaterThan(5);
  expect(levels.shotAt5.both - levels.shotWall.both).toBeGreaterThan(4);
  expect(levels.stepWall.dull).toBeGreaterThan(levels.stepFar.dull);
  expect(levels.silence.both).toBeLessThan(-100);
  expect(errors).toEqual([]);
  proxy.close();
});

test('settings are kept, and the start of the match closes them', async ({ browser }) => {
  const proxy = await openProxy(0);
  const [{ page: a, errors }, { page: b }] = [await newPlayer(browser, proxy, [], { setup: DUEL }), await newPlayer(browser, proxy)];
  await a.goto(`${originOf(proxy)}/?test`);
  await a.getByRole('button', { name: 'Settings' }).click();
  await a.getByLabel('Exact mouse sensitivity').fill('1.37');
  await a.getByLabel(/^Volume/).fill('0.35');
  await a.getByLabel('Sound for').selectOption('speakers');
  await a.getByLabel('Crosshair').selectOption('cyan');
  await a.getByLabel('Graphics').selectOption('low');
  await a.screenshot({ path: 'test-results/settings.png' });
  await a.reload();
  const now = await a.evaluate(() => {
    const { mouse, audio, renderer } = (window as any).duel;
    return [mouse.sensitivity, audio.volume, audio.output, renderer.quality, getComputedStyle(document.documentElement).getPropertyValue('--aim')];
  });
  expect(now).toEqual([1.37, 0.35, 'speakers', 'low', '#5ff2ff']);

  const link = await create(a, proxy, 'Ann');
  await a.getByRole('button', { name: 'Settings' }).click();
  await accept(b, link, 'Ben');
  // Ben arriving does not close Ann's settings.
  await expect(a.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await a.getByRole('button', { name: 'Back', exact: true }).click();
  // The start of the match closes Ben's.
  await b.locator('#ready').click({ timeout: 40_000 });
  await expect(b.locator('#ready')).toHaveClass(/isready/);
  await b.getByRole('button', { name: 'Settings' }).click();
  await expect(a.locator('#start')).toBeEnabled({ timeout: 40_000 });
  await a.locator('#start').click();
  await expect(b.getByRole('heading', { name: 'Click to play' })).toBeVisible({ timeout: 10_000 });
  await b.screenshot({ path: 'test-results/click-to-play.png' });
  // The countdown is running, so the button must be in view without scrolling, even in a small window.
  await expect(b.locator('#play')).toBeInViewport({ ratio: 1 });
  await a.locator('#play').click();
  // Creating, joining and playing are clicks, so sound is running by now.
  await expect.poll(() => a.evaluate(() => (window as any).duel.audio.status)).toMatch(/^running, speakers/);
  expect(errors).toEqual([]);
  proxy.close();
});
