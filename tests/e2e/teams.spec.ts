import { expect, type Page } from '@playwright/test';
import { accept, closedOnFloor, create, inSight, look, newPlayer, openProxy, originOf, phase, steer, test } from './helpers.ts';

const inGame = <T>(page: Page, read: string): Promise<T> => page.evaluate(`(() => { const { game, renderer, combat, touch, keyboard } = window.duel; return ${read}; })()`) as Promise<T>;

test('friends choose places, swap, watch, and bots fill the rest', async ({ browser }) => {
  test.setTimeout(240_000);
  const proxy = await openProxy(30);
  const errors: string[] = [];
  const [{ page: a }, { page: b }, { page: c }] = [
    await newPlayer(browser, proxy, errors, { setup: { size: 2, mode: 'classic', map: 'harbour' } }), await newPlayer(browser, proxy, errors), await newPlayer(browser, proxy, errors)];
  const link = await create(a, proxy, 'Ann');
  await accept(b, link, 'Ben');
  await accept(c, link, 'Cat');
  expect(await Promise.all([a, b, c].map(async (p) => (await look(p)).seat))).toEqual([0, 5, 1]);
  await expect(a.locator('#sit-6')).toHaveText('Join');
  // The last place stays empty until the host puts a bot there.
  await expect(a.locator('#add-6')).toHaveText('Add bot');
  await expect(a.locator('[id^=add-]')).toHaveCount(1);

  // Only the host chooses. Everybody sees the choice at once.
  await expect(b.locator('.setup')).toHaveCount(0);
  await expect(b.getByText('Ann can change this and add bots.')).toBeVisible();
  await expect(b.locator('[id^=add-], #fill')).toHaveCount(0);
  await a.locator('label:has(input[name=size][value="3"])').click();
  await expect(b.getByText('3 against 3').first()).toBeVisible();
  await a.locator('label:has(input[name=map][value="oldtown"])').click();
  await expect(b.getByText(/Old Town/).first()).toBeVisible();

  // Cat goes to the other team by herself, then only watches. Then she asks Ann for her place.
  await c.locator('#sit-6').click();
  await expect.poll(async () => (await look(c)).seat).toBe(6);
  await c.locator('#sit-10').click();
  await expect.poll(async () => (await look(c)).seat).toBe(10);
  await c.locator('#sit-0').click();
  await expect(a.getByText('wants your place')).toBeVisible();
  await a.screenshot({ path: 'test-results/swap.png' });
  await a.locator('#sit-10').click();
  await expect.poll(async () => [(await look(a)).seat, (await look(c)).seat]).toEqual([10, 0]);
  // Bots: one that is expert, one that is hard, taken away again, and the rest at once. Everybody sees each of them.
  await a.locator('label:has(input[name=level][value="hard"])').click();
  await a.locator('#add-6').click();
  await a.locator('#level-6').selectOption('expert');
  await a.locator('#add-7').click();
  await expect(b.getByText('Bot, expert')).toBeVisible();
  await expect(b.getByText('Bot, hard')).toBeVisible();
  await a.locator('#remove-7').click();
  await expect(b.getByText('Bot, hard')).toHaveCount(0);
  await a.locator('label:has(input[name=level][value="easy"])').click();
  await a.locator('#fill').click();
  // The buttons are for all bots at once, the list beside a name is for one.
  await expect(b.getByText('Bot, easy')).toHaveCount(4);
  await a.locator('#level-6').selectOption('expert');
  await expect(b.getByText('Bot, easy')).toHaveCount(3);
  await expect(a.locator('#fill')).toBeDisabled();
  await a.screenshot({ path: 'test-results/bots.png' });
  // The host stays the host, also while watching.
  await expect(a.locator('#start')).toBeEnabled({ timeout: 40_000 });
  await a.locator('#start').click();
  for (const p of [a, b, c]) await p.locator('#play').click({ timeout: 40_000 });
  // Teal has Cat and two bots, orange has Ben and two bots.
  expect(await inGame(c, 'game.room.seats.slice(0, 10).map((p) => p && (p.bot ?? p.name))')).toEqual(['Cat', 'easy', 'easy', null, null, 'Ben', 'expert', 'easy', null, null]);
  // Cat always sees her team, on the small map and by name. Nobody has a helmet in the first round.
  await phase(c, 'live', 30_000);
  for (const p of [a, b, c]) await expect.poll(() => closedOnFloor(p)).toBe(true);
  // Ben defends. He is not told where the others start.
  expect(await Promise.all([a, b, c].map((p) => inGame(p, 'game.layout !== null')))).toEqual([true, false, true]);
  expect(await inGame(c, '[1, 2].every((s) => game.views.has(s))')).toBe(true);
  expect(await inGame(c, '[...game.views.values()].some((v) => v.helmet)')).toBe(false);
  await expect(c.locator('#radar')).toBeVisible();
  await c.screenshot({ path: 'test-results/team-start.png' });
  const small = (await c.locator('#radar').boundingBox())!;
  await c.keyboard.press('KeyM');
  await expect.poll(async () => (await c.locator('#radar').boundingBox())!.width).toBeGreaterThan(small.width * 2);
  await c.screenshot({ path: 'test-results/big-map.png' });
  await c.keyboard.press('KeyM');
  await c.keyboard.down('Tab');
  await expect(c.locator('#table')).toBeVisible();
  await expect(c.locator('#table tbody tr')).toHaveCount(6);
  await c.screenshot({ path: 'test-results/table.png' });
  await c.keyboard.up('Tab');
  await expect(c.locator('#table')).toBeHidden();

  // Ann watches a player through their eyes and can change to the next.
  await expect(a.locator('#watch')).toBeVisible();
  const eyes = await inGame<number>(a, 'game.eyes.seat');
  // With the buttons beside the name. A click anywhere else changes nothing.
  await a.mouse.click(400, 300);
  await a.locator('#watch-next').click();
  // Three windows on one laptop make its first seconds slow, also for the server. So there is time.
  await expect.poll(() => inGame<number>(a, 'game.eyes.seat'), { timeout: 20_000 }).not.toBe(eyes);
  const second = await inGame<number>(a, 'game.eyes.seat');
  await a.keyboard.press('ArrowLeft');
  await expect.poll(() => inGame<number>(a, 'game.eyes.seat'), { timeout: 20_000 }).not.toBe(second);
  await a.screenshot({ path: 'test-results/watching.png' });

  // Ben refreshes in the middle of a round and still sees which zone is closed.
  await b.reload();
  await expect.poll(() => closedOnFloor(b).catch(() => false), { timeout: 40_000 }).toBe(true);
  await b.locator('#play').click({ timeout: 40_000 });

  // Cat runs to Ben, who stands still, and shoots when she sees him, unless a bot is faster. Whoever dies watches the team, and the bodies go after a second.
  const gone = (p: Page): Promise<boolean> => inGame<boolean>(p, 'game.phase === "live" && !game.isAlive(game.seat)');
  let dead: Page | null = null;
  for (const end = Date.now() + 150_000; !dead && Date.now() < end; await c.waitForTimeout(200)) {
    dead = (await gone(c)) ? c : (await gone(b)) ? b : null;
    const enemy = (await look(b)).me;
    if (dead || !enemy || (await look(c)).phase !== 'live') continue;
    const chest: [number, number, number] = [enemy.x, enemy.y + 1.2, enemy.z];
    if (Math.hypot(chest[0] - (await look(c)).me!.x, chest[2] - (await look(c)).me!.z) > 12 || !(await inSight(c, chest))) {
      await steer(c, [enemy.x, enemy.z]);
      continue;
    }
    await steer(c, null);
    await c.evaluate(([x, y, z]) => {
      const { game, mouse } = (window as any).duel;
      const s = game.prediction.state;
      mouse.yaw = Math.atan2(s.x - x!, s.z - z!);
      mouse.pitch = Math.atan2(y! - s.y - 1.6, Math.hypot(s.x - x!, s.z - z!));
    }, chest);
    await c.mouse.down();
    await c.waitForTimeout(120);
    await c.mouse.up();
  }
  await steer(c, null);
  if (!dead) throw new Error('Nobody died in 150 s');
  await dead.waitForTimeout(2600);
  await dead.screenshot({ path: 'test-results/dead.png' });
  if ((await look(dead)).phase === 'live') {
    await expect(dead.locator('#watch')).toBeVisible();
    expect(await inGame(dead, 'game.eyes.seat !== game.seat && Math.floor(game.eyes.seat / 5) === Math.floor(game.seat / 5)')).toBe(true);
  }
  // The body has gone, and a cross on the small map of both teams shows where it was.
  const fell = dead === c ? 0 : 5;
  for (const p of [a, b, c]) {
    await expect.poll(() => inGame<boolean>(p, `game.phase !== 'live' || game.floor.fallen.some((f) => f.seat === ${fell})`)).toBe(true);
    const bodies = (of: string): Promise<number> => inGame<number>(p, `[...game.views.values()].filter((v) => !v.alive && ${of} && renderer.bodyOf(v.seat)?.root.visible).length`);
    expect(await bodies(`v.seat === ${fell}`)).toBe(0);
    // A bot may have fallen a moment ago. Its body has a second as well, and no longer.
    await expect.poll(() => bodies(`v.seat !== ${fell}`), { timeout: 2500, intervals: [100] }).toBe(0);
  }
  await a.screenshot({ path: 'test-results/bodies.png' });
  expect(errors).toEqual([]);
  proxy.close();
});

test('a phone: every button is in reach, two thumbs move, turn and shoot', async ({ browser }) => {
  test.setTimeout(120_000);
  const proxy = await openProxy(0);
  const { page, errors } = await newPlayer(browser, proxy, [], { setup: { size: 2, mode: 'classic', map: 'depot' }, phone: true });
  await page.goto(`${originOf(proxy)}/?test`);
  // The start page fits: nothing is cut off at the sides.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/phone-home.png' });
  await page.getByRole('button', { name: 'Play against bots' }).tap();
  await expect(page.locator('#start')).toBeEnabled({ timeout: 40_000 });
  await page.screenshot({ path: 'test-results/phone-lobby.png' });
  await page.locator('#start').tap();
  await expect(page.getByRole('heading', { name: 'Tap to play' })).toBeVisible({ timeout: 20_000 });
  await page.locator('#play').tap();
  await expect(page.locator('#touch')).toBeVisible();
  await phase(page, 'live');
  await page.screenshot({ path: 'test-results/phone-play.png' });

  // Buttons: inside the screen, large enough for a thumb, and none on top of another.
  // All of them at once, also those that are there only when they can do something.
  const boxes = await page.locator('#touch button').evaluateAll((list) => list.map((e) => {
    (e as HTMLButtonElement).hidden = false;
    const r = e.getBoundingClientRect();
    return { name: e.getAttribute('aria-label')!, x: r.x, y: r.y, w: r.width, h: r.height };
  }));
  expect(boxes.length).toBe(12);
  const { width, height } = page.viewportSize()!;
  for (const [i, p] of boxes.entries()) {
    expect(p.x >= 0 && p.y >= 0 && p.x + p.w <= width && p.y + p.h <= height, `${p.name} is on the screen`).toBe(true);
    expect(Math.min(p.w, p.h), `${p.name} is large enough`).toBeGreaterThanOrEqual(44);
    for (const q of boxes.slice(i + 1)) {
      const apart = Math.hypot(p.x + p.w / 2 - q.x - q.w / 2, p.y + p.h / 2 - q.y - q.h / 2) - (Math.min(p.w, p.h) + Math.min(q.w, q.h)) / 2;
      expect(apart, `${p.name} and ${q.name}`).toBeGreaterThanOrEqual(0);
    }
  }

  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...points: { x: number; y: number; id: number }[]): Promise<unknown> => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  const from = (await look(page)).me!;
  // Left thumb up: runs forwards. The right thumb turns the view at the same time.
  await touch('touchStart', { x: 200, y: 260, id: 1 });
  await touch('touchMove', { x: 200, y: 200, id: 1 });
  await expect.poll(async () => {
    const { me } = await look(page);
    return Math.hypot(me!.x - from.x, me!.z - from.z);
  }).toBeGreaterThan(1);
  const { yaw } = await look(page);
  await touch('touchStart', { x: 200, y: 200, id: 1 }, { x: 520, y: 150, id: 2 });
  for (let x = 530; x <= 600; x += 10) await touch('touchMove', { x: 200, y: 200, id: 1 }, { x, y: 150, id: 2 });
  expect((await look(page)).yaw).toBeLessThan(yaw - 0.1);
  await page.screenshot({ path: 'test-results/phone-thumbs.png' });
  await touch('touchEnd');
  await expect.poll(async () => (await look(page)).me!.speed).toBeLessThan(0.1);

  // The shop: armour for the money of the first round. Tapping it shoots nobody.
  const before = await inGame<number>(page, 'combat.counts.fired');
  await page.locator('#touch button.shop').tap();
  await expect(page.locator('#shop')).toBeVisible();
  await expect(page.locator('#shop button')).toHaveCount(8);
  for (const row of await page.locator('#shop button').all()) await expect(row).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: 'test-results/phone-shop.png' });
  await page.locator('#buy-vest').tap();
  await expect.poll(() => inGame<number[]>(page, '[game.money, game.prediction.state.armour]')).toEqual([150, 100]);
  await page.locator('#close-shop').tap();
  await expect(page.locator('#shop')).toBeHidden();
  expect(await inGame<number>(page, 'combat.counts.fired')).toBe(before);

  // The fire button shoots, the aim button brings the gun to the eye and back.
  const fired = await inGame<number>(page, 'combat.counts.fired');
  await page.locator('#touch .fire:not(.left)').tap();
  await expect.poll(() => inGame<number>(page, 'combat.counts.fired')).toBeGreaterThan(fired);
  await page.locator('#touch button.menu').tap();
  await expect(page.getByRole('heading', { name: 'Tap to play' })).toBeVisible();
  await expect(page.locator('#touch')).toBeHidden();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: 'test-results/phone-upright.png' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
  proxy.close();
});

test('the character page changes the soldier, and the choice stays', async ({ browser }) => {
  const proxy = await openProxy(0);
  const { page, errors } = await newPlayer(browser, proxy);
  await page.goto(`${originOf(proxy)}/?test`);
  await page.getByRole('button', { name: 'Your character' }).click();
  await expect.poll(() => inGame<boolean>(page, 'renderer.map !== null'), { timeout: 40_000 }).toBe(true);
  await page.locator('label:has(input[name=skin])').nth(7).click();
  await page.locator('label:has(input[name=body][value=female])').click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/character.png' });
  await page.getByRole('button', { name: 'Done' }).click();
  await page.reload();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('duel:look')!))).toEqual({ body: 'female', skin: 7 });
  await page.getByRole('button', { name: 'Your character' }).click();
  await expect(page.locator('input[name=skin]').nth(7)).toBeChecked();
  expect(errors).toEqual([]);
  proxy.close();
});
