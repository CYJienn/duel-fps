import { expect, type Page } from '@playwright/test';
import { accept, create, look, newPlayer, openProxy, originOf, phase, test } from './helpers.ts';

const duelOf = <T>(page: Page, read: string): Promise<T> => page.evaluate(`(() => { const { practice, mouse, keyboard, combat, game } = window.duel; return ${read}; })()`) as Promise<T>;
const place = (page: Page): Promise<[number, number]> => duelOf(page, '[practice.prediction.state.x, practice.prediction.state.z]');
const moved = async (page: Page, from: [number, number]): Promise<number> => {
  const [x, z] = await place(page);
  return Math.hypot(x - from[0], z - from[1]);
};
/** Keeps the crosshair on the head of a living bot. */
const aimAtHeads = (page: Page): Promise<void> => page.evaluate(() => {
  const { practice: p, mouse } = (window as any).duel;
  const frame = (): void => {
    const v = p.views.find((x: any) => x.alive);
    const s = p.prediction.state;
    if (v) {
      mouse.yaw = Math.atan2(s.x - v.x, s.z - v.z);
      mouse.pitch = Math.atan2(v.y + 1.68 - s.y - 1.63, Math.hypot(v.x - s.x, v.z - s.z));
    }
    if (p.phase === 'playing') requestAnimationFrame(frame);
  };
  frame();
});

test('practice: points, own keys and sensitivity, and both stay for a real match', async ({ browser }) => {
  test.setTimeout(100_000);
  const proxy = await openProxy(0);
  const { page, errors } = await newPlayer(browser, proxy);
  const calls: string[] = [];
  page.on('request', (r) => r.url().includes('/api/') && calls.push(r.url()));
  page.on('websocket', (w) => calls.push(w.url()));
  await page.goto(`${originOf(proxy)}/?test`);
  await page.getByRole('button', { name: 'Practice' }).click();
  await expect(page.getByRole('button', { name: 'Start' })).toBeEnabled({ timeout: 30_000 });
  await page.getByRole('radio', { name: 'Both' }).click();
  await expect(page.getByText('Half of them move')).toBeVisible();

  // Mouse and keys, on the same page.
  await page.getByLabel('Exact mouse sensitivity').fill('1.23');
  await page.locator('summary').click();
  const key = (action: string) => page.getByRole('button', { name: new RegExp(`^${action}: `) });
  await key('Move forward').click();
  await page.keyboard.press('KeyE');
  await expect(key('Move forward')).toHaveText('E');
  await expect(page.locator('.keyline')).toContainText('E A S D move');
  // Taken keys change places. The browser's own keys are refused.
  await key('Reload').click();
  await page.keyboard.press('ControlLeft');
  await expect(page.getByRole('status')).toContainText('cannot be used');
  await page.keyboard.press('Space');
  await expect(page.getByRole('status')).toContainText('"Jump" now uses R');
  await key('Crouch').click({ button: 'left' });
  await key('Crouch').click({ button: 'right' });
  await expect(key('Crouch')).toHaveText('Right click');
  // A click somewhere else is only a click, and Esc changes nothing.
  await key('Pistol').click();
  await page.getByRole('radio', { name: 'No limit' }).click();
  await expect(page.getByRole('radio', { name: 'No limit' })).toBeChecked();
  await expect(key('Pistol')).toHaveText('2');
  await key('Pistol').click();
  await page.keyboard.press('Escape');
  await expect(key('Pistol')).toHaveText('2');
  await page.screenshot({ path: 'test-results/practice-start.png' });

  await page.getByRole('button', { name: 'Start' }).click();
  await expect.poll(() => duelOf(page, 'mouse.locked')).toBe(true);
  await expect(page.locator('#score')).toContainText('Points');
  const from = await place(page);
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(300);
  await page.keyboard.up('KeyW');
  expect(await moved(page, from)).toBe(0);
  await page.keyboard.down('KeyE');
  await expect.poll(() => moved(page, from)).toBeGreaterThan(1);
  await page.keyboard.up('KeyE');
  await page.mouse.down({ button: 'right' });
  await expect.poll(() => duelOf<number>(page, 'practice.prediction.state.crouch')).toBe(9);
  await page.mouse.up({ button: 'right' });

  await aimAtHeads(page);
  await expect.poll(async () => {
    await page.mouse.down();
    await page.waitForTimeout(60);
    await page.mouse.up();
    return duelOf<number>(page, 'practice.score.kills');
  }, { intervals: [350], timeout: 30_000 }).toBeGreaterThanOrEqual(3);
  await page.screenshot({ path: 'test-results/practice-play.png' });
  const score = await duelOf<{ points: number; hits: number; heads: number }>(page, 'practice.score');
  expect(score.points).toBeGreaterThanOrEqual(3 * 100);
  // Nobody shoots back, and nothing goes to the server.
  expect(await duelOf(page, '[combat.counts.hurt, combat.counts.enemyShots, practice.prediction.state.hp]')).toEqual([0, 0, 100]);
  expect(calls).toEqual([]);

  await page.evaluate(() => document.exitPointerLock());
  await expect(page.getByRole('heading', { name: 'Practice paused' })).toBeVisible();
  await expect(page.getByText(/^\d+ points\. \d+ kills/)).toBeVisible();
  await page.screenshot({ path: 'test-results/practice-paused.png' });
  await page.getByRole('button', { name: 'Leave practice' }).click();

  // The same keys and the same sensitivity in a match, also after a new visit.
  await page.reload();
  await page.getByRole('button', { name: 'Play against the bot' }).click();
  await expect(page.getByRole('button', { name: 'Start' })).toBeEnabled({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.locator('.keyline')).toContainText('E A S D move');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await phase(page, 'live');
  expect(await duelOf(page, 'mouse.sensitivity')).toBe(1.23);
  const start = (await look(page)).me!;
  await page.keyboard.down('KeyE');
  await expect.poll(async () => {
    const { me } = await look(page);
    return Math.hypot(me!.x - start.x, me!.z - start.z);
  }).toBeGreaterThan(1);
  await page.keyboard.up('KeyE');
  expect(errors).toEqual([]);
  proxy.close();
});

test('a timed practice round ends with a result and keeps the best score', async ({ browser }) => {
  const proxy = await openProxy(0);
  const { page, errors } = await newPlayer(browser, proxy);
  await page.goto(`${originOf(proxy)}/?test`);
  await page.getByRole('button', { name: 'Practice' }).click();
  await expect(page.getByRole('radio', { name: 'Standing' })).toBeChecked();
  await page.getByRole('button', { name: 'Start' }).click({ timeout: 30_000 });
  await expect.poll(() => duelOf(page, 'mouse.locked')).toBe(true);
  await expect(page.locator('#clock')).toHaveText('1:00');
  await aimAtHeads(page);
  await expect.poll(async () => {
    await page.mouse.click(400, 300);
    return duelOf<number>(page, 'practice.score.kills');
  }, { intervals: [350], timeout: 20_000 }).toBeGreaterThanOrEqual(1);
  // Not the whole minute: the unit tests play that.
  await page.evaluate(() => ((window as any).duel.practice.left = 20));
  await expect(page.getByText('This is your best score with these bots.')).toBeVisible();
  const points = await duelOf<number>(page, 'practice.score.points');
  await expect(page.getByRole('heading', { name: `${points} points` })).toBeVisible();
  expect(await duelOf(page, 'mouse.locked')).toBe(false);
  await page.screenshot({ path: 'test-results/practice-over.png' });
  await page.getByRole('button', { name: 'Practise again' }).click();
  await expect.poll(() => duelOf(page, 'practice.phase')).toBe('playing');
  expect(await duelOf(page, 'practice.score.points')).toBe(0);
  expect(await page.evaluate(() => localStorage.getItem('duel:best:still'))).toBe(String(points));

  // A match straight afterwards draws one opponent again, with the small sharp shadow.
  const drawn = (): Promise<number[]> => page.evaluate(() => {
    const { renderer: r } = (window as any).duel;
    return [r.bodies.filter((b: any) => b.root.visible).length, r.world.key.shadow.camera.right];
  });
  expect((await drawn())[1]).toBeGreaterThan(10);
  await page.evaluate(() => document.exitPointerLock());
  await page.getByRole('button', { name: 'Leave practice' }).click();
  await page.getByRole('button', { name: 'Play against the bot' }).click();
  await page.getByRole('button', { name: 'Start' }).click({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await phase(page, 'live');
  expect(await drawn()).toEqual([1, 1.9]);
  await expect(page.locator('#score')).not.toContainText('Points');
  await page.screenshot({ path: 'test-results/after-practice.png' });
  expect(errors).toEqual([]);
  proxy.close();
});

test('how to play: on the start page, and once before a duel', async ({ browser }) => {
  const proxy = await openProxy(0);
  const [{ page: a, errors }, { page: b, errors: others }] = [await newPlayer(browser, proxy), await newPlayer(browser, proxy)];
  await a.goto(`${originOf(proxy)}/?test`);
  await a.getByRole('button', { name: 'How to play' }).click();
  const video = a.locator('video');
  await expect(a.getByText('The first to win 7 rounds wins the duel.')).toBeVisible();
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime), { timeout: 15_000 }).toBeGreaterThan(0.5);
  expect(await video.evaluate((v: HTMLVideoElement) => [Math.round(v.duration * 10) / 10, v.videoWidth, v.loop])).toEqual([22.5, 1280, true]);
  await expect(a.locator('.caption')).toContainText('Move with W A S D');
  // The text follows the video.
  await video.evaluate((v: HTMLVideoElement) => (v.currentTime = 10));
  await expect(a.locator('.caption')).toContainText('R reloads');
  // On this page it starts again by itself, more than once.
  await video.evaluate((v: HTMLVideoElement) => {
    (window as any).starts = 0;
    v.playbackRate = 12;
    v.addEventListener('seeked', () => (window as any).starts++);
  });
  await expect.poll(() => a.evaluate(() => (window as any).starts), { timeout: 15_000 }).toBeGreaterThanOrEqual(3);
  await a.getByRole('button', { name: 'Back', exact: true }).click();

  const link = await create(a, proxy, 'Ann', false);
  await accept(b, link, 'Ben');
  await a.getByRole('button', { name: 'Ready', exact: true }).click();
  const skip = a.getByRole('button', { name: 'Skip' });
  await expect(skip).toBeInViewport({ ratio: 1 });
  const [box, panel] = [(await skip.boundingBox())!, (await a.locator('.panel').boundingBox())!];
  expect(panel.x + panel.width - box.x - box.width).toBeLessThan(40);
  expect(panel.y + panel.height - box.y - box.height).toBeLessThan(40);
  await expect(b.getByText('not ready').first()).toBeVisible();
  await a.screenshot({ path: 'test-results/briefing.png' });

  // Ben watches to the end and is ready without a click.
  await b.getByRole('button', { name: 'Ready', exact: true }).click();
  await b.locator('video').evaluate((v: HTMLVideoElement) => (v.playbackRate = 8));
  await expect(b.getByRole('button', { name: 'Not ready' })).toBeVisible({ timeout: 20_000 });
  // Ann hears about it without losing her place.
  await expect(a.getByText('Ben is ready.')).toBeVisible();
  await expect(skip).toBeVisible();
  expect((await look(a)).phase).toBe('lobby');
  await skip.click();
  for (const p of [a, b]) await expect(p.getByRole('heading', { name: 'Click to play' })).toBeVisible();
  expect([errors, others]).toEqual([[], []]);
  proxy.close();
});

test('a connection that breaks while somebody reads brings them back to the lobby', async ({ browser }) => {
  const proxy = await openProxy(0);
  const [{ page: a }, { page: b }] = [await newPlayer(browser, proxy), await newPlayer(browser, proxy)];
  await accept(b, await create(a, proxy, 'Ann'), 'Ben');
  await a.getByRole('button', { name: 'Settings' }).click();
  await b.getByRole('button', { name: 'Ready', exact: true }).click();
  await expect(b.getByRole('button', { name: 'Skip' })).toBeVisible();
  proxy.cut();
  for (const p of [a, b]) await expect(p.getByRole('button', { name: 'Ready', exact: true })).toBeVisible({ timeout: 10_000 });
  proxy.close();
});
