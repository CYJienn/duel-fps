import { expect, type Page } from '@playwright/test';
import { aim, duel, go, newPlayer, openProxy, originOf, test } from './helpers.ts';

/** The weapons at the bottom right: [key, name, lit up, not to be had now]. */
const list = (page: Page): Promise<unknown> => page.locator('.arm:visible').evaluateAll((rows) =>
  rows.map((r) => [r.querySelector('kbd')!.textContent, r.querySelector('span')!.textContent, r.classList.contains('now'), r.classList.contains('none')]));
/** The messages at the top right: what each line shows, from left to right. */
const kills = (page: Page): Promise<string[]> => page.locator('.killed').evaluateAll((lines) =>
  lines.map((l) => [...l.children].map((c) => c.textContent || c.classList[1]).join(' ')));
const zoom = (page: Page): Promise<number> => page.evaluate(() =>
  Math.tan((73.7 * Math.PI) / 360) / Math.tan(((window as any).duel.renderer.camera.fov * Math.PI) / 360));
/** The crosshair is made of four lines around a point without a size, so the browser would call it hidden. */
const crosshair = (page: Page): Promise<boolean> => page.evaluate(() => !document.getElementById('crosshair')!.hidden);
const box = async (page: Page, id: string): Promise<{ x: number; y: number; width: number; height: number }> => (await page.locator(id).boundingBox())!;

test('knife, zoom with the pistol, the weapon list and the kill message in a duel', async ({ browser }) => {
  test.setTimeout(90_000);
  const proxy = await openProxy(40);
  const { a, b, errors } = await duel(browser, proxy);
  // Nobody has a big gun in round 1, and nobody can pay for one.
  expect(await list(a)).toEqual([['2', 'Pistol', true, false], ['3', 'Knife', false, false]]);
  expect((await box(a, '#arms')).y + (await box(a, '#arms')).height).toBeLessThanOrEqual((await box(a, '#gun')).y);

  // One click brings the pistol to the eye, and the next one takes it down. It has no sight, so the crosshair stays.
  expect(await zoom(a)).toBeCloseTo(1, 2);
  await a.mouse.move(400, 300);
  await a.mouse.click(400, 300, { button: 'right' });
  await expect.poll(() => zoom(a)).toBeCloseTo(1.3, 2);
  await a.waitForTimeout(400);
  expect(await zoom(a)).toBeCloseTo(1.3, 2);
  expect(await crosshair(a)).toBe(true);
  await a.screenshot({ path: 'test-results/pistol-aim.png' });
  // Whether the button is held makes no difference.
  await a.mouse.down({ button: 'right' });
  await expect.poll(() => zoom(a)).toBeCloseTo(1, 2);
  await a.waitForTimeout(300);
  expect(await zoom(a)).toBeCloseTo(1, 2);
  await a.mouse.up({ button: 'right' });
  await a.mouse.down({ button: 'right' });
  await expect.poll(() => zoom(a)).toBeCloseTo(1.3, 2);
  await a.mouse.up({ button: 'right' });
  await a.waitForTimeout(300);
  expect(await zoom(a)).toBeCloseTo(1.3, 2);
  // Crouching is on Shift now, and walking silently on C.
  const crouch = (): Promise<number> => a.evaluate(() => (window as any).duel.game.prediction.state.crouch);
  await a.keyboard.down('ShiftLeft');
  await expect.poll(crouch).toBe(9);
  await a.keyboard.up('ShiftLeft');
  await expect.poll(crouch).toBe(0);
  await a.keyboard.press('KeyC', { delay: 250 });
  expect(await crouch()).toBe(0);

  await a.keyboard.press('Digit3');
  await expect.poll(() => list(a)).toEqual([['2', 'Pistol', false, false], ['3', 'Knife', true, false]]);
  await expect(a.locator('#weapon')).toHaveText('Knife');
  // Another weapon comes out at the hip, also when the first one comes back.
  await expect.poll(() => zoom(a)).toBeCloseTo(1, 2);
  await expect(a.locator('#ammo')).toBeHidden();
  await Promise.all([go(a, 7.5, 0), go(b, 11.7, 0)]);
  await b.evaluate(() => ((window as any).duel.mouse.yaw = Math.PI / 2));
  await aim(a, 0);
  const counts = (page: Page): Promise<any> => page.evaluate(() => ({ ...(window as any).duel.combat.counts }));
  // Four metres is too far.
  await a.mouse.click(400, 300);
  await a.waitForTimeout(700);
  await b.screenshot({ path: 'test-results/knife-seen.png' });
  expect(await counts(a)).toMatchObject({ fired: 1, hits: 0, kills: 0 });
  await a.keyboard.down('KeyW');
  await expect.poll(() => a.evaluate(() => {
    const { game } = (window as any).duel;
    return Math.hypot(game.prediction.state.x - game.opponentView.x, game.prediction.state.z - game.opponentView.z);
  }), { intervals: [15] }).toBeLessThan(1.5);
  await a.keyboard.up('KeyW');
  // Let go first: on a slow computer a picture takes longer than a slice, and a held button slices again.
  await a.mouse.down();
  await a.mouse.up();
  await a.waitForTimeout(70);
  await a.screenshot({ path: 'test-results/knife-slice.png' });
  // From the front one slice is not enough, two are. Ben looks at Ann.
  await expect.poll(() => counts(a)).toMatchObject({ hits: 1, kills: 0 });
  expect(await b.evaluate(() => (window as any).duel.game.prediction.state.hp)).toBe(45);
  expect(await kills(a)).toEqual([]);
  await a.waitForTimeout(500);
  await a.mouse.down();
  await a.mouse.up();
  await expect.poll(() => kills(a)).toEqual(['You knife Ben']);
  await expect.poll(() => kills(b)).toEqual(['Ann knife You']);
  await a.screenshot({ path: 'test-results/knife-kill.png' });
  expect(await counts(a)).toMatchObject({ hits: 2, kills: 1 });
  expect((await box(a, '#kills')).y).toBeGreaterThanOrEqual((await box(a, '#ping')).y + (await box(a, '#ping')).height);
  // The message leaves by itself.
  await expect.poll(() => kills(a), { timeout: 7000 }).toEqual([]);
  expect(errors).toEqual([]);
  proxy.close();
});

test('the red dot sight of the rifle and the headshot sign, in practice', async ({ browser }) => {
  test.setTimeout(90_000);
  const proxy = await openProxy(0);
  const { page, errors } = await newPlayer(browser, proxy);
  await page.goto(`${originOf(proxy)}/?test`);
  await page.getByRole('button', { name: 'Practice' }).click();
  await page.getByRole('button', { name: 'Start' }).click({ timeout: 30_000 });
  await expect.poll(() => page.evaluate(() => (window as any).duel.mouse.locked)).toBe(true);
  expect(await list(page)).toEqual([['1', 'Rifle', true, false], ['2', 'Pistol', false, false], ['3', 'Knife', false, false], ['4', 'Grenade', false, false], ['5', 'Flashbang', false, false]]);

  // The dot takes the place of the crosshair.
  await page.mouse.move(400, 300);
  await page.mouse.click(400, 300, { button: 'right' });
  await expect.poll(() => zoom(page)).toBeCloseTo(1.7, 2);
  expect(await crosshair(page)).toBe(false);
  /** Looks at the head of the nearest bot in sight, or stands right in front of one. */
  const face = (near: boolean): Promise<void> => page.evaluate((near) => {
    const { practice: p, mouse } = (window as any).duel;
    const s = p.prediction.state;
    const far = (v: any): number => Math.hypot(v.x - s.x, v.z - s.z);
    const v = p.views.filter((x: any) => x.alive).sort((a: any, b: any) => far(a) - far(b))[0];
    // Nothing of practice is on the server, so the test may put us anywhere.
    if (near) Object.assign(s, { x: v.x - Math.sin(v.yaw) * 1.1, z: v.z - Math.cos(v.yaw) * 1.1, vx: 0, vz: 0 });
    mouse.yaw = Math.atan2(s.x - v.x, s.z - v.z);
    mouse.pitch = Math.atan2(v.y + (near ? 1.3 : 1.68) - s.y - 1.63, far(v));
  }, near);
  await page.waitForTimeout(300);
  await face(false);
  await page.waitForTimeout(150);
  await page.screenshot({ path: 'test-results/rifle-aim.png' });
  await expect.poll(async () => {
    await face(false);
    await page.mouse.down();
    await page.waitForTimeout(40);
    await page.mouse.up();
    return kills(page);
  }, { intervals: [500], timeout: 20_000 }).toContain('You rifle bullseye Bot');
  await page.screenshot({ path: 'test-results/headshot.png' });
  await page.mouse.click(400, 300, { button: 'right' });
  await expect.poll(() => zoom(page)).toBeCloseTo(1, 2);
  await expect.poll(() => crosshair(page)).toBe(true);

  // The right button slices as well.
  await page.keyboard.press('Digit3');
  await expect.poll(async () => {
    await face(true);
    await page.waitForTimeout(60);
    await page.mouse.click(400, 300, { button: 'right' });
    return kills(page);
  }, { intervals: [500], timeout: 20_000 }).toContain('You knife Bot');
  expect(errors).toEqual([]);
  proxy.close();
});

test('the crosshair and the red dot are where the bullets go, also in a long burst', async ({ browser }) => {
  test.setTimeout(90_000);
  const proxy = await openProxy(0);
  const { page, errors } = await newPlayer(browser, proxy);
  await page.goto(`${originOf(proxy)}/?test`);
  await page.getByRole('button', { name: 'Practice' }).click();
  await page.getByRole('button', { name: 'Start' }).click({ timeout: 30_000 });
  await expect.poll(() => page.evaluate(() => (window as any).duel.mouse.locked)).toBe(true);
  await page.waitForTimeout(900);
  // For every bullet: how far it goes from what is shown, in degrees, and how far it may because bullets spread.
  await page.evaluate(() => {
    const { combat, renderer } = (window as any).duel;
    const fired = combat.fired.bind(combat);
    (window as any).shots = [];
    combat.fired = (shot: any) => {
      const { camera } = renderer;
      const [x, y, z] = shot.dir;
      const q = camera.quaternion.clone().invert();
      const d = camera.position.clone().set(x, y, z).applyQuaternion(q);
      const per = innerHeight / 2 / Math.tan((camera.fov * Math.PI) / 360);
      const cross = document.getElementById('crosshair')!;
      const [cx = 0, cy = 0] = cross.hidden ? [0, 0] : (cross.style.translate || '0 0').split(' ').map(parseFloat);
      const off = Math.hypot((d.x / -d.z) * per - cx, -(d.y / -d.z) * per - cy) / per;
      (window as any).shots.push({ off: (off * 180) / Math.PI, climb: Math.hypot(cx, cy) / per, gap: parseFloat(cross.style.getPropertyValue('--gap')), slot: shot.slot });
      fired(shot);
    };
  });
  const burst = async (): Promise<{ off: number; climb: number; gap: number }[]> => {
    await page.evaluate(() => ((window as any).shots.length = 0));
    await page.mouse.down();
    await page.waitForTimeout(1500);
    await page.mouse.up();
    await page.waitForTimeout(700);
    return page.evaluate(() => (window as any).shots);
  };
  await page.mouse.move(400, 300);
  const hip = await burst();
  expect(hip.length).toBeGreaterThan(10);
  // Standing still they spread by less than one degree.
  expect(Math.max(...hip.map((s) => s.off)), JSON.stringify(hip.map((s) => s.off.toFixed(2)))).toBeLessThan(1.4);
  // The crosshair really climbs, and comes back.
  expect(Math.max(...hip.map((s) => s.climb))).toBeGreaterThan(0.03);
  await expect.poll(() => page.evaluate(() => Math.max(...document.getElementById('crosshair')!.style.translate.split(' ').map((v) => Math.abs(parseFloat(v)))))).toBeLessThan(1);
  await page.keyboard.press('KeyR');
  await page.waitForTimeout(2800);
  await page.mouse.click(400, 300, { button: 'right' });
  await expect.poll(() => zoom(page)).toBeCloseTo(1.7, 2);
  const eye = await burst();
  expect(eye.length).toBeGreaterThan(10);
  expect(Math.max(...eye.map((s) => s.off)), JSON.stringify(eye.map((s) => s.off.toFixed(2)))).toBeLessThan(1.1);
  await page.mouse.click(400, 300, { button: 'right' });
  // Whoever runs sees it open.
  const gap = (): Promise<number> => page.evaluate(() => parseFloat(document.getElementById('crosshair')!.style.getPropertyValue('--gap')));
  await expect.poll(gap).toBeLessThan(20);
  const still = await gap();
  await page.keyboard.down('KeyD');
  await expect.poll(gap).toBeGreaterThan(still * 2.5);
  await page.keyboard.up('KeyD');
  expect(errors).toEqual([]);
  proxy.close();
});
