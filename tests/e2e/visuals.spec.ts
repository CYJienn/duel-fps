import { expect } from '@playwright/test';
import { aim, DUEL, duel, go, newPlayer, openProxy, originOf, test } from './helpers.ts';

test('the map, guns and opponent load, and the first shot does not freeze the game', async ({ browser }, info) => {
  test.setTimeout(100_000);
  const proxy = await openProxy(0);
  const { a, b, errors } = await duel(browser, proxy);
  await Promise.all([go(a, 7.5, 0), go(b, 11.7, 0)]);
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

test('the number while loading only goes up, also when a map is chosen in the middle of it', async ({ browser }) => {
  const proxy = await openProxy(0);
  const { page, errors } = await newPlayer(browser, proxy, [], { setup: { ...DUEL, map: 'random' } });
  await page.addInitScript(() => {
    const seen: number[] = ((window as any).seen = []);
    new MutationObserver(() => {
      const n = /Loading the map (\d+)%/.exec(document.querySelector('.loading')?.textContent ?? '');
      if (n && seen.at(-1) !== +n[1]!) seen.push(+n[1]!);
    }).observe(document, { childList: true, subtree: true, characterData: true });
  });
  // The guns are there early, the soldier is late.
  for (const [file, ms] of [['soldier.glb', 1500], ['props-light.exr', 700], ['hair.glb', 700]] as const) await page.route(`**/${file}`, async (r) => {
    await new Promise((go) => setTimeout(go, ms));
    await r.continue();
  });
  const late = page.waitForResponse('**/rifle.glb').then((r) => r.finished());
  await page.goto(`${originOf(proxy)}/?test`);
  await late;
  await page.getByRole('button', { name: 'Practice' }).click();
  await expect(page.getByRole('button', { name: 'Start' })).toBeEnabled({ timeout: 30_000 });
  const seen = await page.evaluate(() => (window as any).seen as number[]);
  expect(seen.length).toBeGreaterThan(5);
  expect(seen).toEqual([...seen].sort((a, b) => a - b));
  expect(errors).toEqual([]);
  proxy.close();
});

test('a player whose map does not load is told so, and the game shows no licences, but their page answers', async ({ browser }) => {
  const proxy = await openProxy(0);
  const { page } = await newPlayer(browser, proxy, [], { setup: DUEL });
  await page.route('**/assets/maps/depot/map.glb', (r) => r.abort());
  await page.goto(`${originOf(proxy)}/?test`);
  // The credits are in the README on GitHub and in a text file beside the game. The game itself does not show them.
  const nothing = (): Promise<void> => expect(page.getByText(/credits|licen[cs]e/i)).toHaveCount(0);
  await nothing();
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await nothing();
  const file = await page.request.get(new URL((await page.locator('link[rel=license]').getAttribute('href'))!, page.url()).href);
  expect(await file.text()).toContain('Microsoft Rocketbox');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('button', { name: 'Battle with friends' }).click();
  await expect(page.getByText('The map could not be loaded')).toBeVisible();
  proxy.close();
});
