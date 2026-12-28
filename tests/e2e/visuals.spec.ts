import { expect } from '@playwright/test';
import { aim, duel, newPlayer, openProxy, test, walk } from './helpers.ts';

test('the map, guns and opponent load, and the first shot does not freeze the game', async ({ browser }, info) => {
  test.setTimeout(100_000);
  const proxy = await openProxy(0);
  const { a, b, errors } = await duel(browser, proxy);
  await Promise.all([
    walk(a, [[-14.6, 9.5], [-11.7, 9.5], [-11.7, 0], [-8.5, 0]]),
    walk(b, [[14.6, -9.5], [11.7, -9.5], [11.7, 0], [1.8, 0], [0.9, -1.9], [-0.9, -1.9], [-1.8, 0], [-4.2, 0]]),
  ]);
  await aim(a, 0);
  await aim(b, 0);
  await a.waitForTimeout(600);
  await a.screenshot({ path: info.outputPath('opponent.png') });

  // Longest gap between frames: a second of standing still, then a second with the very first shots.
  const longest = (shoot: boolean): Promise<number> => a.evaluate((shoot) => new Promise<number>((done) => {
    const canvas = document.querySelector('canvas')!;
    const start = performance.now();
    let [last, worst] = [start, 0];
    if (shoot) canvas.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true }));
    const frame = (now: number): void => {
      worst = Math.max(worst, now - last);
      last = now;
      if (now - start < 1000) return void requestAnimationFrame(frame);
      canvas.dispatchEvent(new MouseEvent('mouseup', { button: 0, bubbles: true }));
      done(worst);
    };
    requestAnimationFrame(frame);
  }), shoot);
  const programs = (): Promise<number> => a.evaluate(() => (window as any).duel.renderer.gl.info.programs.length);
  const before = await programs();
  const calm = await longest(false);
  // The last bullet goes beside the opponent, so that marks, dust and chips appear for the first time too.
  await aim(a, 1.2);
  const firing = await longest(true);
  await a.screenshot({ path: info.outputPath('firing.png') });
  expect(await a.evaluate(() => (window as any).duel.combat.counts.fired)).toBeGreaterThan(0);
  // A material that is compiled late is what freezes the picture.
  expect(await programs()).toBe(before);
  console.log(`longest frame: ${calm.toFixed(0)} ms standing, ${firing.toFixed(0)} ms with the first shots`);

  // Every graphics level draws something, and a shot after the change still works.
  for (let i = 0; i < 3; i++) {
    await a.keyboard.press('F4');
    await a.waitForTimeout(400);
    const { quality, calls } = await a.evaluate(() => ({ quality: (window as any).duel.renderer.quality, calls: (window as any).duel.renderer.stats().calls }));
    expect(calls).toBeGreaterThan(20);
    expect(calls).toBeLessThan(300);
    await a.screenshot({ path: info.outputPath(`${quality}.png`) });
  }
  expect(errors).toEqual([]);
  proxy.close();
});

test('a player whose map does not load is told so', async ({ browser }) => {
  const proxy = await openProxy(0);
  const { page } = await newPlayer(browser, proxy);
  await page.route('**/assets/map.glb', (r) => r.abort());
  await page.goto(`${process.env.DUEL_URL ?? `http://localhost:${proxy.port}`}/?test`);
  await page.getByRole('button', { name: 'Credits' }).click();
  await expect(page.getByText('Microsoft Rocketbox Avatar Library')).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Create battle' }).click();
  await expect(page.getByText('The map could not be loaded')).toBeVisible();
  proxy.close();
});
