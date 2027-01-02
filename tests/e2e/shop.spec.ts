import { expect, type Page } from '@playwright/test';
import { aim, buy, DUEL, duel, go, look, meet, newPlayer, openProxy, originOf, phase, test } from './helpers.ts';

const inGame = <T>(page: Page, read: string): Promise<T> => page.evaluate(`(() => { const { game, renderer, combat, mouse, practice } = window.duel; return ${read}; })()`) as Promise<T>;
/** The rows of the table: name, then what follows. */
const rows = (page: Page): Promise<string[][]> => page.locator('#table tbody tr').evaluateAll((list) => list.map((r) => [...r.children].map((c) => c.textContent!)));

/** Fires until the round is over. */
async function finish(shooter: Page): Promise<void> {
  await aim(shooter, 0, 1.25);
  await shooter.waitForTimeout(250);
  for (let i = 0; i < 45 && (await inGame<string>(shooter, 'game.phase')) === 'live'; i++) {
    await shooter.mouse.down();
    await shooter.waitForTimeout(60);
    await shooter.mouse.up();
    await shooter.waitForTimeout(190);
  }
  await aim(shooter, null);
}

test('deathmatch: money, the shop, a gun that changes hands, crosses and the table', async ({ browser }) => {
  test.setTimeout(150_000);
  const proxy = await openProxy(40);
  const { a, b, errors } = await duel(browser, proxy, { ...DUEL, mode: 'deathmatch' });
  // No bomb, and no word about one.
  for (const p of [a, b]) expect(await inGame(p, '[game.bomb, game.layout, game.money]')).toEqual([null, null, 800]);

  await meet(a, b);
  await finish(a);
  await phase(b, 'roundEnd', 2000);
  // After a round everybody reads who has won. The table comes only when somebody asks for it.
  await expect(a.locator('#banner')).toHaveText('You win the round');
  await expect(b.locator('#banner')).toHaveText('Ann wins the round');
  await a.waitForTimeout(1300);
  for (const p of [a, b]) await expect(p.locator('#table')).toBeHidden();
  await a.screenshot({ path: 'test-results/round-end.png' });
  // Money is only for the own team.
  for (const p of [a, b]) await p.keyboard.down('Tab');
  await expect(a.locator('#table')).toBeVisible();
  await expect.poll(() => rows(a)).toEqual([['Ann', '', '$4,650', '1', '0', '0'], ['Ben', '0', '1', '0']]);
  await expect.poll(() => rows(b)).toEqual([['Ben', '', '$2,700', '0', '1', '0'], ['Ann', '1', '0', '0']]);
  await a.screenshot({ path: 'test-results/results.png' });
  for (const p of [a, b]) await p.keyboard.up('Tab');
  await expect(a.locator('#table')).toBeHidden();
  // The body has gone, and both small maps have a cross.
  for (const p of [a, b]) expect(await inGame(p, 'game.floor.fallen.map((f) => f.seat)')).toEqual([5]);
  expect(await inGame(a, 'renderer.bodies.filter((o) => o.root.visible).length')).toBe(0);

  await Promise.all([phase(a, 'freeze'), phase(b, 'freeze')]);
  // Before the start the table is there as well, for as long as the key is held.
  await a.keyboard.down('Tab');
  await expect(a.locator('#table')).toBeVisible();
  await a.keyboard.up('Tab');
  await expect(a.locator('#table')).toBeHidden();
  expect(await inGame(a, 'game.floor.fallen')).toEqual([]);
  // The mouse belongs to the shop while it is open.
  await a.keyboard.press('KeyB');
  await expect(a.locator('#shop')).toBeVisible();
  await expect(a.locator('#buy-sniper')).toContainText('$2,500');
  await expect(a.locator('#buy-heavy')).toContainText('$3,000');
  expect(await inGame(a, 'mouse.locked')).toBe(false);
  await a.locator('#buy-vest').click();
  await expect(a.locator('#buy-vest')).toContainText('Yours');
  await a.screenshot({ path: 'test-results/shop.png' });
  await a.keyboard.press('Digit1');
  await expect(a.locator('#shop')).toBeHidden();
  await expect.poll(() => inGame(a, '[game.money, game.prediction.state.primary, game.prediction.state.armour, mouse.locked]')).toEqual([1300, 0, 100, true]);
  await expect(a.locator('.arm:visible')).toHaveCount(3);
  // The shop is still open when buying ends. The match goes on without a page in front of it, and the next key takes the mouse.
  await a.keyboard.press('KeyB');
  await expect(a.locator('#shop')).toBeVisible();
  // What costs more than the money that is left cannot be bought.
  await expect(a.locator('#buy-sniper')).toBeDisabled();
  await a.waitForFunction(() => !(window as any).duel.game.table.shop, null, { timeout: 40_000 });
  await expect(a.locator('#shop')).toBeHidden();
  await a.waitForTimeout(500);
  await expect(a.getByText('Click to play')).toBeHidden();
  await a.keyboard.press('KeyW');
  await expect.poll(() => inGame(a, 'mouse.locked')).toBe(true);
  await expect(a.locator('#hud')).not.toHaveClass(/handsoff/);

  // Ann throws the rifle away in the middle. Ben walks over it and has it.
  await Promise.all([phase(a, 'live'), phase(b, 'live')]);
  await go(a, 7.5, 0);
  await a.evaluate(() => ((window as any).duel.mouse.yaw = -Math.PI / 2));
  await a.waitForTimeout(100);
  await a.keyboard.press('KeyG');
  await expect.poll(() => inGame<unknown[]>(b, 'game.floor.items.map((i) => i.gun)')).toEqual([0]);
  await expect(a.locator('.arm:visible')).toHaveCount(2);
  const [x, z] = await inGame<[number, number]>(b, '[game.floor.items[0].x, game.floor.items[0].z]');
  expect(Math.hypot(x - 9.2, z)).toBeLessThan(1);
  // Ann goes out of the way, so that she does not take it back herself.
  await go(a, 4.6, 0);
  await go(b, x, z);
  await expect.poll(() => inGame(b, 'game.prediction.state.primary')).toBe(0);
  for (const p of [a, b]) await expect.poll(() => inGame<unknown[]>(p, 'game.floor.items')).toEqual([]);
  await expect(b.locator('#weapon')).toHaveText('Rifle');
  expect(errors).toEqual([]);
  proxy.close();
});

test('after the round is decided: a grenade, and the gun of the fallen for the next round', async ({ browser }) => {
  test.setTimeout(150_000);
  const proxy = await openProxy(40);
  const { a, b, errors } = await duel(browser, proxy, { ...DUEL, mode: 'deathmatch' });
  await buy(a, 6);
  await a.keyboard.press('KeyB');
  await expect.poll(() => inGame(a, 'mouse.locked')).toBe(true);
  await meet(a, b);
  await finish(a);
  await phase(a, 'roundEnd', 2000);
  await a.evaluate(() => {
    const { combat } = (window as any).duel;
    (window as any).burst = null;
    setInterval(() => ((window as any).burst ??= combat.radar.signs.find((s: any) => s.kind === 'blast') ? (window as any).duel.game.phase : null), 30);
  });
  await a.keyboard.press('Digit4');
  await expect(a.locator('#weapon')).toHaveText('Grenade');
  await a.waitForTimeout(600);
  await a.mouse.down();
  await a.waitForTimeout(300);
  await a.mouse.up();
  await expect.poll(() => a.evaluate(() => (window as any).burst), { timeout: 6000 }).toBe('roundEnd');
  await expect(a.locator('#banner')).toHaveText('You win the round');
  expect(await inGame(a, 'game.room.score')).toEqual([1, 0]);

  // Round 2: Ann has a sniper and Ben a rifle. He falls, and she takes it.
  await Promise.all([phase(a, 'freeze'), phase(b, 'freeze')]);
  await buy(a, 2);
  await buy(b, 1);
  await expect.poll(() => inGame(b, 'game.prediction.state.primary')).toBe(0);
  await expect.poll(() => inGame(a, 'game.prediction.state.primary')).toBe(3);
  await expect(a.locator('.arm').first().locator('.icon')).toHaveCount(1);
  for (const p of [a, b]) await expect(p.locator('#shop')).toBeHidden();
  await Promise.all([phase(a, 'live'), phase(b, 'live')]);
  await meet(a, b, 3, 6);
  await a.keyboard.press('Digit2');
  await a.waitForTimeout(500);
  await finish(a);
  await phase(a, 'roundEnd', 2000);
  await expect.poll(() => inGame<unknown[]>(a, 'game.floor.items.map((i) => i.gun)')).toEqual([0]);
  const [x, z] = await inGame<[number, number]>(a, '[game.floor.items[0].x, game.floor.items[0].z]');
  await go(a, x, z, 'roundEnd');
  await expect(a.locator('#task')).toContainText('swap your gun for the rifle');
  await a.screenshot({ path: 'test-results/after-the-round.png' });
  await a.keyboard.press('KeyE');
  await expect.poll(() => inGame(a, 'game.prediction.state.primary')).toBe(0);
  await expect(a.locator('.arm').first()).toContainText('Rifle');
  await expect(a.locator('.arm').first().locator('.icon')).toHaveCount(1);
  expect(await look(a)).toMatchObject({ phase: 'roundEnd' });
  await expect.poll(() => inGame<unknown[]>(a, 'game.floor.items.map((i) => i.gun)')).toEqual([3]);
  await Promise.all([phase(a, 'freeze'), phase(b, 'freeze')]);
  // She keeps it, and he starts with a pistol.
  await expect.poll(() => inGame(a, 'game.prediction.state.primary')).toBe(0);
  await expect.poll(() => inGame(b, 'game.prediction.state.primary')).toBe(null);
  expect(await inGame(a, 'game.room.score')).toEqual([2, 0]);
  expect(errors).toEqual([]);
  proxy.close();
});

test('the sniper: the scope fills the picture, one hit kills, and the machine gun holds a hundred', async ({ browser }) => {
  test.setTimeout(90_000);
  const proxy = await openProxy(0);
  const { page, errors } = await newPlayer(browser, proxy);
  await page.goto(`${originOf(proxy)}/?test`);
  await page.getByRole('button', { name: 'Practice' }).click();
  await page.getByRole('button', { name: 'Start' }).click({ timeout: 30_000 });
  await expect.poll(() => inGame(page, 'mouse.locked')).toBe(true);
  // In practice every gun is free.
  await buy(page, 2);
  await expect(page.locator('#weapon')).toHaveText('Sniper');
  await expect.poll(() => inGame(page, 'mouse.locked')).toBe(true);
  await page.waitForTimeout(1300);
  await page.mouse.move(400, 300);
  await page.mouse.click(400, 300, { button: 'right' });
  await expect(page.locator('#scope')).toBeVisible();
  expect(await inGame(page, 'renderer.viewmodel.scene.visible')).toBe(false);
  await expect.poll(async () => {
    await page.evaluate(() => {
      const { practice: p, mouse } = (window as any).duel;
      const s = p.prediction.state;
      const far = (v: any): number => Math.hypot(v.x - s.x, v.z - s.z);
      const v = p.views.filter((o: any) => o.alive).sort((m: any, n: any) => far(m) - far(n))[0];
      mouse.yaw = Math.atan2(s.x - v.x, s.z - v.z);
      mouse.pitch = Math.atan2(v.y + 1.25 - s.y - 1.63, far(v));
    });
    await page.waitForTimeout(80);
    await page.mouse.down();
    await page.waitForTimeout(40);
    await page.mouse.up();
    return inGame<number>(page, 'practice.score.kills');
  }, { intervals: [1500], timeout: 20_000 }).toBeGreaterThanOrEqual(2);
  // Every shot that hits a body kills.
  expect(await inGame<number>(page, 'practice.score.hits - practice.score.kills')).toBe(0);
  await page.screenshot({ path: 'test-results/scope.png' });

  // The wheel turns the scope between 2 and 8 times, and the mouse slows down with it.
  const zoom = (): Promise<number> => inGame<number>(page, 'mouse.zoom');
  const label = page.locator('#scope b');
  await expect(label).toHaveText('3.6×');
  await expect(page.locator('#scope span')).toHaveText(/Wheel up: closer\s+Wheel down: wider/);
  await page.mouse.wheel(0, -100);
  await expect(label).toHaveText('4.5×');
  await expect(page.locator('#scope span')).toBeEmpty();
  expect(await zoom()).toBeCloseTo(4.5, 1);
  for (let i = 0; i < 8; i++) await page.mouse.wheel(0, -100);
  await expect(label).toHaveText('8.0×');
  await page.screenshot({ path: 'test-results/scope-8.png' });
  for (let i = 0; i < 12; i++) await page.mouse.wheel(0, 100);
  await expect(label).toHaveText('2.0×');
  await page.screenshot({ path: 'test-results/scope-2.png' });
  // Without a wheel: + and - do the same.
  await page.keyboard.press('Equal');
  await expect(label).toHaveText('2.5×');
  await page.keyboard.press('Minus');
  await page.keyboard.press('Equal');
  await expect(label).toHaveText('2.5×');
  await page.mouse.click(400, 300, { button: 'right' });
  await expect(page.locator('#scope')).toBeHidden();
  // Outside the scope the wheel does nothing, and the next look through it is as the last one.
  await expect.poll(zoom).toBeCloseTo(1, 2);
  await page.mouse.wheel(0, -100);
  await page.mouse.click(400, 300, { button: 'right' });
  await expect(label).toHaveText('2.5×');
  await page.mouse.click(400, 300, { button: 'right' });
  await expect(page.locator('#scope')).toBeHidden();
  await buy(page, 3);
  await expect(page.locator('#weapon')).toHaveText('Machine gun');
  await expect(page.locator('#ammo')).toHaveText('100');
  expect(errors).toEqual([]);
  proxy.close();
});

test('the scope on a phone: + and - appear in it, and holding one goes on', async ({ browser }) => {
  test.setTimeout(90_000);
  const proxy = await openProxy(0);
  const { page, errors } = await newPlayer(browser, proxy, [], { phone: true });
  await page.goto(`${originOf(proxy)}/?test`);
  await page.getByRole('button', { name: 'Practice' }).tap();
  await page.getByRole('button', { name: 'Start' }).tap({ timeout: 30_000 });
  await expect(page.locator('#touch')).toBeVisible({ timeout: 20_000 });
  await page.locator('#touch button.shop').tap();
  await page.locator('#buy-sniper').tap();
  if (await page.locator('#shop').isVisible()) await page.locator('#close-shop').tap();
  await expect(page.locator('#weapon')).toHaveText('Sniper');
  const closer = page.getByRole('button', { name: 'Scope: closer' });
  const wider = page.getByRole('button', { name: 'Scope: wider' });
  await expect(closer).toBeHidden();
  await page.waitForTimeout(1300);
  await page.locator('#touch button.aim').tap();
  await expect(page.locator('#scope b')).toHaveText('3.6×');
  await expect(closer).toBeVisible();
  const fired = await inGame<number>(page, 'combat.counts.fired');
  await closer.tap();
  await expect(page.locator('#scope b')).toHaveText('4.5×');
  await page.screenshot({ path: 'test-results/phone-scope.png' });
  const box = (await wider.boundingBox())!;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2, id: 1 }] });
  await expect(page.locator('#scope b')).toHaveText('2.0×');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await closer.tap();
  await expect(page.locator('#scope b')).toHaveText('2.5×');
  expect(await inGame<number>(page, 'combat.counts.fired')).toBe(fired);
  // The next tap on the aim button closes the scope, and the two go with it.
  await page.locator('#touch button.aim').tap();
  await expect(page.locator('#scope')).toBeHidden();
  await expect(closer).toBeHidden();
  await expect(wider).toBeHidden();
  expect(errors).toEqual([]);
  proxy.close();
});
