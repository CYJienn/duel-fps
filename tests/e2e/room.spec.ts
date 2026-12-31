import { expect, type Page } from '@playwright/test';
import { accept, begin, buy, create, DUEL, fetchBomb, go, look, meet, newPlayer, openProxy, phase, test, zoneSpot } from './helpers.ts';

const inGame = <T>(page: Page, read: string): Promise<T> => page.evaluate(`(() => { const { game, renderer, combat, mouse } = window.duel; return ${read}; })()`) as Promise<T>;
const option = (page: Page, name: string, value: string) => page.locator(`label:has(input[name=${name}][value="${value}"])`);

test('the room: ready, what guests see, a new host, and somebody is sent away', async ({ browser }) => {
  test.setTimeout(240_000);
  const proxy = await openProxy(30);
  const errors: string[] = [];
  const [{ page: a }, { page: b }, { page: c }] = [
    await newPlayer(browser, proxy, errors, { setup: { ...DUEL, size: 2 } }), await newPlayer(browser, proxy, errors), await newPlayer(browser, proxy, errors)];
  const link = await create(a, proxy, 'Ann');
  await accept(b, link, 'Ben');
  await accept(c, link, 'Cat');

  // Nobody is ready who has not said so, and it can be taken back.
  await expect(a.getByText('Cat and Ben are not ready yet.')).toBeVisible({ timeout: 40_000 });
  await expect(a.locator('#start')).toBeDisabled();
  await expect(a.locator('#ready')).toHaveCount(0);
  await expect(b.locator('#ready')).toBeVisible({ timeout: 40_000 });
  await b.locator('#ready').click();
  await expect(a.getByText('Cat is not ready yet.')).toBeVisible();
  await b.locator('#ready').click();
  await expect(a.getByText('Cat and Ben are not ready yet.')).toBeVisible();

  // Guests see every choice, and cannot change any of them.
  await expect(b.getByText('Only Ann can change what follows.')).toBeVisible();
  expect(await b.locator('.setup input').count()).toBeGreaterThan(15);
  expect(await b.locator('.setup :is(input, button):enabled').count()).toBe(0);
  await option(b, 'size', '5').click({ force: true });
  await option(a, 'length', '14').click();
  await option(a, 'first', '1').click();
  await option(a, 'party', 'true').click();
  for (const [name, value] of [['size', '2'], ['length', '14'], ['first', '1'], ['party', 'true']] as const) await expect(option(b, name, value).locator('input')).toBeChecked();
  await expect(b.locator('[id^=add-], [id^=kick-], [id^=host-]')).toHaveCount(0);
  await b.screenshot({ path: 'test-results/room-guest.png' });

  // The place of the host goes to Ben. The first press only asks.
  await a.locator('#host-5').click();
  await expect(a.locator('#host-5')).toHaveText('Give away host?');
  expect(await inGame(b, 'game.isOwner')).toBe(false);
  await a.locator('#host-5').click();
  await expect.poll(() => inGame(b, 'game.isOwner')).toBe(true);
  await expect(a.getByText('Only Ben can change what follows.')).toBeVisible();
  expect(await a.locator('.setup :is(input, button):enabled').count()).toBe(0);

  // Ben sends Cat away. She is told, and the link does not let her in again.
  await b.locator('#kick-1').click();
  await b.locator('#kick-1').click();
  await expect(c.getByText('The host has removed you')).toBeVisible();
  await expect(b.locator('#kick-1')).toHaveCount(0);
  await c.goto(`${link}?test`);
  await expect(c.getByText('The host has removed you')).toBeVisible({ timeout: 20_000 });
  // Also not as somebody who seems to come for the first time.
  await c.evaluate(() => sessionStorage.clear());
  await c.goto(`${link}?test`);
  await c.getByLabel('Your name').fill('Dan');
  await c.getByRole('button', { name: 'Join battle' }).click();
  await expect(c.getByText('The host has removed you')).toBeVisible({ timeout: 20_000 });
  expect(await inGame(b, 'game.room.seats.filter(Boolean).length')).toBe(2);

  await begin(b, a);
  for (const p of [a, b]) {
    expect(await inGame(p, '[game.room.round.length, game.room.round.first, game.team === game.attackers]')).toEqual([14, 1, p === b]);
    // The decoration hangs, and nobody can walk into it: it is only a picture.
    await expect.poll(() => inGame(p, 'renderer.world.festive.root.visible && renderer.world.festive.root.children.length > 2')).toBe(true);
  }
  expect(errors.filter((e) => !/WebSocket/.test(e))).toEqual([]);
  proxy.close();
});

test('armour without a helmet, a spectator above the map, and the bomb of a team that is down', async ({ browser }) => {
  test.setTimeout(200_000);
  const proxy = await openProxy(30);
  const errors: string[] = [];
  const [{ page: a }, { page: b }, { page: c }] = [
    await newPlayer(browser, proxy, errors, { setup: DUEL }), await newPlayer(browser, proxy, errors), await newPlayer(browser, proxy, errors)];
  const link = await create(a, proxy, 'Ann');
  await accept(b, link, 'Ben');
  await accept(c, link, 'Cat');
  expect((await look(c)).seat).toBe(10);
  await expect(a.locator('#start')).toBeDisabled();
  await b.locator('#ready').click({ timeout: 40_000 });
  await expect(a.locator('#start')).toBeEnabled({ timeout: 40_000 });
  await a.locator('#start').click();
  for (const p of [a, b, c]) await p.locator('#play').click({ timeout: 40_000 });

  // Ann buys only the vest. Her own screen says that her head is bare, and Ben sees it.
  await expect(a.locator('#helmet')).toContainText('No');
  await buy(a, 4);
  await expect.poll(() => inGame(a, '[game.prediction.state.armour, game.prediction.state.helmet]')).toEqual([100, false]);
  await a.keyboard.press('KeyB');
  await expect(a.locator('#armour')).toHaveText('100');
  await expect(a.locator('#helmet')).toContainText('No');
  await a.screenshot({ path: 'test-results/vest.png' });
  await phase(a, 'live', 30_000);
  await expect.poll(() => inGame(a, 'mouse.locked')).toBe(true);

  // Cat looks from above, moves over the map, comes closer, and goes back to the eyes of a player.
  await expect(c.locator('#watch')).toBeVisible();
  await c.keyboard.press('Space');
  await expect.poll(() => inGame(c, 'game.above !== null')).toBe(true);
  await expect(c.locator('#watch')).toContainText('From above');
  await expect(c.locator('.tag:visible')).toHaveCount(2);
  const place = (): Promise<[number, number, number]> => inGame(c, '[game.above.x, game.above.z, game.above.far]');
  const [x0, z0, far0] = await place();
  await c.keyboard.down('KeyD');
  await c.waitForTimeout(500);
  await c.keyboard.up('KeyD');
  await c.keyboard.down('KeyW');
  await c.waitForTimeout(500);
  await c.keyboard.up('KeyW');
  const [x1, z1] = await place();
  expect(Math.hypot(x1 - x0, z1 - z0)).toBeGreaterThan(3);
  await c.mouse.move(400, 300);
  await c.mouse.wheel(0, -600);
  await expect.poll(async () => (await place())[2]).toBeLessThan(far0 - 2);
  await c.screenshot({ path: 'test-results/above.png' });
  await c.locator('#watch-above').click();
  await expect.poll(() => inGame(c, 'game.above === null && game.eyes !== null')).toBe(true);
  await expect(c.locator('#watch')).toContainText(/Ann|Ben/);
  // The bar never lies on the health of the player whose eyes these are.
  const [bar, health] = await Promise.all(['#watch', '#health'].map(async (id) => (await c.locator(id).boundingBox())!));
  expect(bar!.y + bar!.height <= health!.y || bar!.x >= health!.x + health!.width).toBe(true);

  await meet(a, b, 5, 12);
  await expect.poll(() => inGame(b, '[game.views.get(0)?.helmet, renderer.bodyOf(0)?.helmet.some((o) => o.visible)]')).toEqual([false, false]);
  proxy.close();
  expect(errors).toEqual([]);
});

test('whoever plants and falls sees the bomb, and no enemy', async ({ browser }) => {
  test.setTimeout(150_000);
  const proxy = await openProxy(30);
  const errors: string[] = [];
  const [{ page: a }, { page: b }] = [await newPlayer(browser, proxy, errors, { setup: DUEL }), await newPlayer(browser, proxy, errors)];
  const link = await create(a, proxy, 'Ann');
  await accept(b, link, 'Ben');
  await begin(a, b);
  await buy(a, 6);
  await a.keyboard.press('KeyB');
  await phase(a, 'live', 30_000);
  await fetchBomb(a);
  const { name, at } = await zoneSpot(a);
  await go(a, ...at);
  await a.keyboard.down('KeyE');
  await expect.poll(() => inGame(a, 'game.bomb.state'), { timeout: 6000 }).toBe('planted');
  await a.keyboard.up('KeyE');
  // She holds a grenade until it goes off in her hand. Now nobody of her team is left, and the round goes on.
  await a.keyboard.press('Digit4');
  await a.waitForTimeout(600);
  await a.mouse.down();
  await expect(a.locator('#fuse')).toBeVisible();
  await expect(a.locator('#fuse')).toHaveClass('now', { timeout: 5000 });
  await expect(a.locator('#fuse')).toContainText('Throw it now!');
  await expect.poll(() => inGame<number>(a, 'game.prediction.state.hp'), { timeout: 3000 }).toBe(0);
  await a.mouse.up();
  await expect(a.locator('#fuse')).toBeHidden();
  await expect.poll(() => inGame(a, 'game.atBomb'), { timeout: 5000 }).toBe(true);
  await expect(a.locator('#watch')).toContainText(`Your bomb at ${name}`);
  expect(await inGame(a, 'game.phase')).toBe('live');
  const off = await inGame<number>(a, 'Math.hypot(renderer.camera.position.x - game.bomb.x, renderer.camera.position.z - game.bomb.z)');
  expect(off).toBeGreaterThan(0.5);
  expect(off).toBeLessThan(6);
  await a.screenshot({ path: 'test-results/own-bomb.png' });
  proxy.close();
  expect(errors).toEqual([]);
});
