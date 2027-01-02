import { expect, type Page } from '@playwright/test';
import { accept, closedOnFloor, create, DUEL, inSight, look, newPlayer, openProxy, originOf, phase, steer, test } from './helpers.ts';

const inGame = <T>(page: Page, read: string): Promise<T> => page.evaluate(`(() => { const { game, renderer, combat, touch, keyboard } = window.duel; return ${read}; })()`) as Promise<T>;

test('friends choose places, swap, watch, and bots fill the rest', async ({ browser }) => {
  test.setTimeout(240_000);
  const proxy = await openProxy(30);
  const errors: string[] = [];
  const [{ page: a }, { page: b }, { page: c }] = [
    await newPlayer(browser, proxy, errors, { setup: { ...DUEL, size: 2, map: 'harbour' } }), await newPlayer(browser, proxy, errors), await newPlayer(browser, proxy, errors)];
  const link = await create(a, proxy, 'Ann');
  await accept(b, link, 'Ben');
  await accept(c, link, 'Cat');
  expect(await Promise.all([a, b, c].map(async (p) => (await look(p)).seat))).toEqual([0, 5, 1]);
  await expect(a.locator('#sit-6')).toHaveText('Join');
  // The last place stays empty until the host puts a bot there.
  await expect(a.locator('#add-6')).toHaveText('Add bot');
  await expect(a.locator('[id^=add-]')).toHaveCount(1);

  // Only the host chooses. Everybody sees the choice at once.
  await expect(b.getByText('Only Ann can change what follows.')).toBeVisible();
  await expect(b.locator('[id^=add-]')).toHaveCount(0);
  await expect(b.locator('#fill')).toBeDisabled();
  await a.locator('label:has(input[name=size][value="3"])').click();
  await expect(b.locator('input[name=size][value="3"]')).toBeChecked();
  await a.locator('label:has(input[name=map][value="oldtown"])').click();
  await expect(b.locator('input[name=map][value="oldtown"]')).toBeChecked();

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
  const bots = (level: string) => b.locator('li.bot').filter({ hasText: level });
  await expect(bots('Expert')).toBeVisible();
  await expect(bots('Expert')).toContainText('BOT');
  await expect(bots('Hard')).toBeVisible();
  await a.locator('#remove-7').click();
  await expect(bots('Hard')).toHaveCount(0);
  await a.locator('label:has(input[name=level][value="easy"])').click();
  await a.locator('#fill').click();
  // The buttons are for all bots at once, the list beside a name is for one.
  await expect(bots('Easy')).toHaveCount(4);
  await a.locator('#level-6').selectOption('expert');
  await expect(bots('Easy')).toHaveCount(3);
  await expect(a.locator('#fill')).toBeDisabled();
  await a.screenshot({ path: 'test-results/bots.png' });
  // The host stays the host, also while watching.
  for (const p of [b, c]) await p.locator('#ready').click({ timeout: 40_000 });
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
    // Through the eyes of a friend. A bot can also have shot the whole team by now: then there are no eyes left, and the bomb is shown.
    expect(await inGame(dead, `game.eyes ? game.eyes.seat !== game.seat && Math.floor(game.eyes.seat / 5) === Math.floor(game.seat / 5)
      : [...game.views.values()].every((v) => !v.alive || Math.floor(v.seat / 5) !== Math.floor(game.seat / 5))`)).toBe(true);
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
  const { page, errors } = await newPlayer(browser, proxy, [], { setup: { ...DUEL, size: 2 }, phone: true });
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
  // All of them at once, also those that are there only when they can do something. In the scope, two are there instead of two others.
  const { width, height } = page.viewportSize()!;
  for (const scoped of [true, false]) {
    const boxes = await page.locator('#touch button').evaluateAll((list, on) => list.map((e) => {
      const { classList } = document.getElementById('touch')!;
      const was = classList.contains('scoped');
      classList.toggle('scoped', on);
      (e as HTMLButtonElement).hidden = false;
      const r = e.getBoundingClientRect();
      classList.toggle('scoped', was);
      return { name: e.getAttribute('aria-label')!, x: r.x, y: r.y, w: r.width, h: r.height };
    }).filter((b) => b.w > 0), scoped);
    expect(boxes.length).toBe(12);
    expect(boxes.some((b) => b.name === 'Scope: closer')).toBe(scoped);
    for (const [i, p] of boxes.entries()) {
      expect(p.x >= 0 && p.y >= 0 && p.x + p.w <= width && p.y + p.h <= height, `${p.name} is on the screen`).toBe(true);
      expect(Math.min(p.w, p.h), `${p.name} is large enough`).toBeGreaterThanOrEqual(44);
      for (const q of boxes.slice(i + 1)) {
        const apart = Math.hypot(p.x + p.w / 2 - q.x - q.w / 2, p.y + p.h / 2 - q.y - q.h / 2) - (Math.min(p.w, p.h) + Math.min(q.w, q.h)) / 2;
        expect(apart, `${p.name} and ${q.name}`).toBeGreaterThanOrEqual(0);
      }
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

for (const phone of [false, true]) {
  test(`the character page${phone ? ' on a phone' : ''}: every part changes the soldier, and the choices stay`, async ({ browser }) => {
    test.setTimeout(120_000);
    const proxy = await openProxy(0);
    const { page, errors } = await newPlayer(browser, proxy, [], { phone });
    await page.goto(`${originOf(proxy)}/?test`);
    await page.getByRole('button', { name: 'Your character' }).click();
    await expect.poll(() => inGame<boolean>(page, 'renderer.map !== null'), { timeout: 60_000 }).toBe(true);
    /** One page of choices. Whatever does not fit scrolls, and the buttons below stay in reach. */
    const open = async (part: string): Promise<void> => {
      await page.locator(`label:has(input[name=part][value=${part}])`).click();
      await expect(page.getByRole('button', { name: 'Done' })).toBeInViewport({ ratio: 1 });
      expect(await page.evaluate(() => document.querySelector('.page')!.scrollWidth <= document.querySelector('.page')!.clientWidth)).toBe(true);
    };
    const pick = (what: string, value: number | string): Promise<void> => page.locator(`label:has(input[name=${what}][value="${value}"])`).click();
    const photo = async (part: string): Promise<void> => {
      await page.waitForTimeout(700);
      await page.screenshot({ path: `test-results/character-${phone ? 'phone-' : ''}${part}.png` });
    };
    const soldier = <T>(what: string): Promise<T> => inGame<T>(page, `renderer.bodyOf(0).${what}`);
    await page.locator('label:has(input[name=body][value=female])').click();
    await pick('skin', 7);
    await photo('body');
    await open('hair');
    await pick('hair', 8);
    await pick('hairColour', 7);
    await photo('hair');
    // The ponytail hangs on the head now.
    await expect.poll(() => soldier('hair.visible')).toBe(true);
    await open('face');
    const plain = await soldier<string>('meshes.find((m) => m.geometry.userData.face).geometry.uuid');
    for (const [what, value] of [['eyes', 1], ['eyeColour', 4], ['nose', 2], ['mouth', 1]] as const) await pick(what, value);
    await photo('face');
    await expect.poll(() => soldier('meshes.find((m) => m.geometry.userData.face).geometry.uuid')).not.toBe(plain);
    await open('clothes');
    for (const [what, value] of [['shirt', 6], ['shoes', 5], ['bands', 8]] as const) await pick(what, value);
    await photo('clothes');
    await open('gun');
    await pick('gun', 7);
    await photo('gun');
    await page.getByRole('button', { name: 'Done' }).click();
    await page.reload();
    const chosen = { body: 'female', skin: 7, hair: 8, hairColour: 7, eyes: 1, eyeColour: 4, nose: 2, mouth: 1, shirt: 6, shoes: 5, gun: 7, bands: 8 };
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('duel:look')!))).toEqual(chosen);
    await page.getByRole('button', { name: 'Your character' }).click();
    await expect(page.locator('input[name=skin]').nth(7)).toBeChecked();
    // Everybody in the room gets the same choices from the server.
    await page.getByRole('button', { name: 'Done' }).click();
    await page.getByRole('button', { name: 'Battle with friends' }).click();
    await expect.poll(() => inGame(page, 'game?.room?.seats[0]?.look')).toEqual(chosen);
    expect(errors).toEqual([]);
    proxy.close();
  });
}

for (const phone of [false, true]) {
  test(`news about kills and an ACE${phone ? ' on a phone, beside the buttons for the thumbs' : ''}`, async ({ browser }) => {
    test.setTimeout(120_000);
    const proxy = await openProxy(0);
    const { page, errors } = await newPlayer(browser, proxy, [], { phone, setup: { ...DUEL, size: 5 } });
    await page.goto(`${originOf(proxy)}/?test`);
    await page.getByRole('button', { name: 'Play against bots' }).click();
    await expect(page.locator('#start')).toBeEnabled({ timeout: 40_000 });
    await page.locator('#start').click();
    await page.locator('#play').click();
    await phase(page, 'live');
    // The same messages that the server sends. Who has helped comes right after the killer.
    const event = (e: object): Promise<void> => page.evaluate((e) => (window as any).duel.combat.event(e), e);
    await event({ t: 'kill', seat: 6, victim: 1, weapon: 3, headshot: true, helpers: [5, 7, 8], streak: 1 });
    await event({ t: 'kill', seat: 0, victim: 6, weapon: 0, headshot: false, helpers: [2], streak: 2 });
    const lines = page.locator('.killed');
    await expect(lines).toHaveCount(2);
    const name = (seat: number): Promise<string> => inGame<string>(page, `game.nameOf(${seat})`);
    expect(await lines.nth(1).locator('span').allTextContents()).toEqual(['You', await name(2), await name(6)]);
    expect(await lines.nth(0).locator('span').allTextContents()).toEqual(await Promise.all([6, 5, 7, 8, 1].map(name)));
    const { width } = page.viewportSize()!;
    const boxes = await Promise.all((await lines.all()).map((l) => l.boundingBox()));
    for (const b of boxes) expect(b!.x >= 0 && b!.x + b!.width <= width).toBe(true);
    if (phone) for (const button of await page.locator('#touch button:visible').all()) {
      const t = (await button.boundingBox())!;
      for (const b of boxes) expect(t.x >= b!.x + b!.width || b!.x >= t.x + t.width || t.y >= b!.y + b!.height || b!.y >= t.y + t.height, `${await button.getAttribute('aria-label')} is free`).toBe(true);
    }
    // The second enemy in a round is counted. The third glows, and the fourth and fifth more and more.
    await expect(lines.nth(0).locator('.many')).toHaveCount(0);
    await expect(lines.nth(1).locator('.many')).toHaveText('(2)');
    const glow = (i: number): Promise<number> => lines.nth(i).evaluate((e) => parseFloat(getComputedStyle(e).getPropertyValue('--g')) || 0);
    expect(await glow(1)).toBe(0);
    for (const [i, victim] of [7, 8, 9].entries()) await event({ t: 'kill', seat: 0, victim, weapon: i === 2 ? 2 : 0, headshot: i > 0, helpers: [], streak: 3 + i });
    await expect(lines.last().locator('.many')).toHaveText('(5)');
    await expect(lines.last()).toHaveAttribute('aria-label', /^You \(5\) killed .*: knife, from behind$/);
    await expect(lines.last().locator('.bullseye')).toBeVisible();
    await expect(page.locator('#note')).toHaveText('Stabbed from behind');
    const last = await lines.count();
    const shine = [await glow(last - 3), await glow(last - 2), await glow(last - 1)];
    expect(shine[0]).toBeGreaterThan(0);
    expect(shine[1]).toBeGreaterThan(shine[0]!);
    expect(shine[2]).toBeGreaterThan(shine[1]!);
    for (const l of await lines.all()) {
      const box = (await l.boundingBox())!;
      expect(box.x >= 0 && box.x + box.width <= width, JSON.stringify(box)).toBe(true);
    }
    await page.waitForTimeout(450);
    await page.screenshot({ path: `test-results/streak${phone ? '-phone' : ''}.png` });
    // One second, in the colour of the team.
    await event({ t: 'ace', seat: 6 });
    await expect(page.locator('#ace')).toHaveClass('team1');
    await expect(page.locator('#ace')).toContainText(`${await name(6)} took down the whole team`);
    await expect(page.locator('#note')).toBeHidden();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `test-results/ace${phone ? '-phone' : ''}.png` });
    await expect(page.locator('#ace')).toBeHidden({ timeout: 2000 });
    expect(errors).toEqual([]);
    proxy.close();
  });
}
