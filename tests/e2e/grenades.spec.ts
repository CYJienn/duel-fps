import { expect, type Page } from '@playwright/test';
import { MAPS } from '../../src/shared/map.ts';
import { navOf } from '../../src/shared/nav.ts';
import { accept, aim, buy, create, DUEL, duel, go, look, meet, newPlayer, openProxy, phase, test } from './helpers.ts';

const inGame = <T>(page: Page, read: string): Promise<T> => page.evaluate(`(() => { const { game, renderer, combat, mouse, keyboard, hud } = window.duel; return ${read}; })()`) as Promise<T>;
const GREEN = '#5be08a';
/** The colour of every sign that the small map has drawn since this was called, and how white the screen has been. */
const watchRadar = (page: Page): Promise<void> => page.evaluate(() => {
  const w = window as any;
  w.shown = new Set<string>();
  const { combat } = w.duel;
  const draw = combat.radar.draw.bind(combat.radar);
  combat.radar.draw = (what: Path2D, x: number, y: number, size: number, colour: string, strength?: number): void => {
    w.shown.add(colour);
    draw(what, x, y, size, colour, strength);
  };
  const frame = (): void => {
    w.brightest = Math.max(w.brightest ?? 0, document.getElementById('glare')!.hidden ? 0 : +document.getElementById('glare')!.style.opacity);
    requestAnimationFrame(frame);
  };
  frame();
});
const shown = (page: Page): Promise<string[]> => page.evaluate(() => [...(window as any).shown].sort());

test('grenade and flashbang: bought, thrown, seen on both small maps, and felt', async ({ browser }) => {
  test.setTimeout(120_000);
  const proxy = await openProxy(40);
  const { a, b, errors } = await duel(browser, proxy, { ...DUEL, mode: 'deathmatch' });
  await buy(a, 6);
  await expect(a.locator('#buy-grenade')).toContainText('1 of 4');
  await a.keyboard.press('Digit7');
  await expect(a.locator('#buy-flash')).toContainText('1 of 2');
  await expect.poll(() => inGame(a, '[game.money, ...game.prediction.state.pouch]')).toEqual([300, 1, 1]);
  await a.screenshot({ path: 'test-results/shop-grenades.png' });
  await a.keyboard.press('KeyB');
  await expect.poll(() => inGame(a, 'mouse.locked')).toBe(true);
  await expect(a.locator('.arm:visible')).toHaveCount(4);

  await meet(a, b, 5, 9);
  for (const p of [a, b]) await watchRadar(p);
  await Promise.all([aim(a, 0, 0.6), aim(b, 0, 1.2)]);
  await a.keyboard.press('Digit5');
  await expect(a.locator('#weapon')).toHaveText('Flashbang');
  await a.waitForTimeout(600);
  // With the other button it falls between the two and does not fly past them.
  await a.mouse.down({ button: 'right' });
  await a.waitForTimeout(350);
  // Nothing flies as long as the button is held. The ring shows how much of the fuse has burnt.
  expect(await inGame(a, '[game.flights.list.length, game.prediction.state.pouch[1]]')).toEqual([0, 1]);
  await expect(a.locator('#fuse')).toBeVisible();
  const left = async (): Promise<number> => parseFloat((await a.locator('#fuse b').textContent())!);
  const first = await left();
  expect(first).toBeLessThan(2.4);
  await a.waitForTimeout(400);
  expect(await left()).toBeLessThan(first - 0.2);
  expect(await a.locator('#fuse').evaluate((e) => +getComputedStyle(e).getPropertyValue('--share'))).toBeGreaterThan(0.1);
  await a.screenshot({ path: 'test-results/fuse.png' });
  await a.mouse.up({ button: 'right' });
  await expect.poll(() => inGame<number>(b, 'game.flights.list.length')).toBe(1);
  // It goes on counting beside the crosshair until it goes off, but only for whoever threw it.
  await expect(a.locator('#fuse')).toHaveClass(/flying/);
  await expect(a.locator('#fuse')).toBeVisible();
  const flying = await left();
  expect(flying).toBeLessThan(2);
  await a.screenshot({ path: 'test-results/flash-flying.png' });
  await expect(b.locator('#fuse')).toBeHidden();
  await expect(a.locator('#fuse')).toContainText('Look away!', { timeout: 2500 });
  expect(await left()).toBeLessThan(flying);
  // Both look at it, so both see nothing but white, and then again everything.
  await expect(b.locator('#glare')).toBeVisible();
  await expect(a.locator('#fuse')).toBeHidden();
  for (const p of [a, b]) await expect.poll(() => p.evaluate(() => (window as any).brightest)).toBeGreaterThan(0.9);
  await b.screenshot({ path: 'test-results/blind.png' });
  expect(await b.locator('#glare').evaluate((e) => getComputedStyle(e).backgroundColor)).toBe('rgb(255, 255, 255)');
  await expect(b.locator('#glare')).toBeHidden({ timeout: 8000 });
  expect(await inGame(b, 'game.prediction.state.hp')).toBe(100);

  // The hand takes the pistol again by itself. Neither its shot nor steps are ever on the small map of the other one.
  await expect(a.locator('#weapon')).toHaveText('Pistol');
  await aim(a, 3);
  await a.waitForTimeout(100);
  await a.mouse.click(400, 300);
  const at = await look(a);
  await aim(a, null);
  // Some steps to a side where no wall is, and back. Hard against a wall there may be none.
  const { x, y, z } = at.me!;
  const side = [2.5, 1.5].flatMap((m) => [[x - m, z], [x + m, z], [x, z - m], [x, z + m]] as const).find(([sx, sz]) => navOf(MAPS[at.map]).walkable([x, y, z], [sx, y, sz])) ?? [x, z];
  await go(a, ...side);
  await go(a, x, z);

  await a.keyboard.press('Digit4');
  await expect(a.locator('#weapon')).toHaveText('Grenade');
  await a.waitForTimeout(600);
  await aim(a, 0, 0.2);
  await a.mouse.down({ button: 'right' });
  await a.waitForTimeout(300);
  await a.mouse.up({ button: 'right' });
  await expect(a.locator('#fuse')).toHaveClass(/flying/);
  await expect(a.locator('#fuse')).toContainText('Grenade');
  await expect.poll(() => inGame<number>(b, 'game.prediction.state.hp'), { timeout: 9000 }).toBeLessThan(100);
  await a.screenshot({ path: 'test-results/burst.png' });
  await a.waitForTimeout(200);
  // Whoever threw them sees them in green. The enemy sees nothing at all on the small map.
  expect(await shown(a)).toContain(GREEN);
  expect(await shown(b)).toEqual([]);
  await expect(a.locator('.arm:visible')).toHaveCount(2);
  expect(errors).toEqual([]);
  proxy.close();
});

test('sprint: twice the forward key, for as long as it stays down', async ({ browser }) => {
  test.setTimeout(90_000);
  const proxy = await openProxy(40);
  const { a, errors } = await duel(browser, proxy, { ...DUEL, mode: 'deathmatch' });
  await go(a, 7.5, 0);
  const speed = async (): Promise<number> => (await look(a)).me!.speed;
  const run = await inGame<number>(a, '6.1');
  /** The fastest of a short run to the west and back, starting with these keys. */
  const fastest = async (yaw: number, start: () => Promise<void>): Promise<number> => {
    await inGame(a, `(mouse.yaw = ${yaw})`);
    await start();
    let most = 0;
    for (let i = 0; i < 12; i++) {
      await a.waitForTimeout(40);
      most = Math.max(most, await speed());
    }
    await a.keyboard.up('KeyW');
    await expect.poll(speed).toBeLessThan(0.2);
    return most;
  };
  const [west, east] = [Math.PI / 2, -Math.PI / 2];
  expect(await fastest(west, () => a.keyboard.down('KeyW'))).toBeLessThan(run + 0.1);
  await a.waitForTimeout(400);
  expect(await fastest(east, async () => {
    await a.keyboard.press('KeyW');
    await a.keyboard.down('KeyW');
  })).toBeGreaterThan(run * 1.2);
  // Two presses with a pause between them are an ordinary run.
  await a.waitForTimeout(400);
  expect(await fastest(west, async () => {
    await a.keyboard.press('KeyW');
    await a.waitForTimeout(500);
    await a.keyboard.down('KeyW');
  })).toBeLessThan(run + 0.1);
  // Aiming ends it.
  await a.waitForTimeout(400);
  await inGame(a, `(mouse.yaw = ${east})`);
  await a.keyboard.press('KeyW');
  await a.keyboard.down('KeyW');
  await expect.poll(() => inGame(a, 'keyboard.sprinting')).toBe(true);
  await a.mouse.down({ button: 'right' });
  await expect.poll(() => inGame(a, '[keyboard.sprinting, keyboard.aiming]')).toEqual([false, true]);
  await a.mouse.up({ button: 'right' });
  await a.keyboard.up('KeyW');
  // And a sprint ends the aiming.
  await a.waitForTimeout(400);
  await a.keyboard.press('KeyW');
  await a.keyboard.down('KeyW');
  await expect.poll(() => inGame(a, '[keyboard.sprinting, keyboard.aiming]')).toEqual([true, false]);
  await a.keyboard.up('KeyW');
  // The server agrees with every step of it.
  expect((await look(a)).corrections.filter((c) => c > 0.02)).toEqual([]);
  expect(errors).toEqual([]);
  proxy.close();
});

test('a phone: buys and throws a grenade, sprints, and opens the table with a tap', async ({ browser }) => {
  test.setTimeout(120_000);
  const proxy = await openProxy(0);
  const errors: string[] = [];
  const { page: a } = await newPlayer(browser, proxy, errors, { setup: { ...DUEL, mode: 'deathmatch' }, phone: true });
  const { page: b } = await newPlayer(browser, proxy, errors);
  const link = await create(a, proxy, 'Ann');
  await accept(b, link, 'Ben');
  await b.locator('#ready').click({ timeout: 40_000 });
  await expect(a.locator('#start')).toBeEnabled({ timeout: 40_000 });
  await a.locator('#start').tap();
  await a.locator('#play').tap({ timeout: 40_000 });
  await b.locator('#play').click({ timeout: 40_000 });
  await phase(a, 'freeze');

  await a.locator('#touch button.shop').tap();
  // Seven things and the button that closes it, all of them on the screen without scrolling.
  await expect(a.locator('#shop button')).toHaveCount(8);
  for (const row of await a.locator('#shop button').all()) await expect(row).toBeInViewport({ ratio: 1 });
  expect(await a.locator('#shop').evaluate((e) => e.scrollHeight <= e.clientHeight + 1)).toBe(true);
  await a.locator('#buy-grenade').tap();
  await a.locator('#buy-flash').tap();
  await expect.poll(() => inGame(a, '[game.money, ...game.prediction.state.pouch]')).toEqual([300, 1, 1]);
  await a.screenshot({ path: 'test-results/phone-shop-grenades.png' });
  await a.locator('#close-shop').tap();

  // The table stays until the next tap, so that both thumbs are free.
  await a.locator('#touch button.scores').tap();
  await expect(a.locator('#table')).toBeVisible();
  await a.waitForTimeout(500);
  await expect(a.locator('#table')).toBeVisible();
  await expect(a.locator('#touch button.scores')).toBeInViewport({ ratio: 1 });
  await a.screenshot({ path: 'test-results/phone-table.png' });
  await a.locator('#touch button.scores').tap();
  await expect(a.locator('#table')).toBeHidden();

  await phase(a, 'live');
  // Four weapons fit between the thumbs, large enough, and none lies under a button.
  const boxes = (what: string): Promise<{ x: number; y: number; r: number; b: number }[]> => a.locator(what).evaluateAll((l) => l.filter((e) => !(e as HTMLElement).hidden)
    .map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0).map((r) => ({ x: r.x, y: r.y, r: r.right, b: r.bottom })));
  const arms = await boxes('.arm');
  expect(arms.length).toBe(4);
  for (const m of arms) {
    expect(Math.min(m.r - m.x, m.b - m.y)).toBeGreaterThanOrEqual(44);
    for (const t of await boxes('#touch button')) expect(m.r <= t.x || t.r <= m.x || m.b <= t.y || t.b <= m.y, JSON.stringify([m, t])).toBe(true);
  }

  // Twice up with the left thumb.
  const cdp = await a.context().newCDPSession(a);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...points: { x: number; y: number }[]): Promise<unknown> => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  const push = async (): Promise<void> => {
    await touch('touchStart', { x: 200, y: 260 });
    await touch('touchMove', { x: 200, y: 200 });
  };
  await push();
  await a.waitForTimeout(80);
  expect(await inGame(a, 'keyboard.sprinting')).toBe(false);
  await touch('touchEnd');
  await push();
  await expect.poll(() => inGame(a, 'keyboard.sprinting')).toBe(true);
  await a.screenshot({ path: 'test-results/phone-sprint.png' });
  await touch('touchEnd');
  await expect.poll(() => inGame(a, 'keyboard.sprinting')).toBe(false);

  // Tapping the grenade takes it, holding the fire button pulls the pin, and letting go throws.
  await a.locator('.arm').nth(3).tap();
  await expect.poll(() => inGame(a, 'game.prediction.state.slot')).toBe(5);
  await a.waitForTimeout(600);
  const fire = (await a.locator('#touch .fire:not(.left)').boundingBox())!;
  await touch('touchStart', { x: fire.x + 40, y: fire.y + 40 });
  await a.waitForTimeout(400);
  expect(await inGame(a, 'game.flights.list.length')).toBe(0);
  await touch('touchEnd');
  await expect.poll(() => inGame(a, 'game.prediction.state.pouch[0]')).toBe(0);
  await expect.poll(() => a.evaluate(() => (window as any).duel.audio.status), { timeout: 5000 }).toBeTruthy();
  await expect.poll(() => inGame<{ kind: string }[]>(a, 'combat.radar.signs').then((l) => l.map((s) => s.kind)), { timeout: 9000 }).toContain('blast');
  expect(errors).toEqual([]);
  proxy.close();
});
