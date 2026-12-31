import { expect } from '@playwright/test';
import { aim, arrived, buy, DUEL, inSight, look, newPlayer, openProxy, originOf, phase, steer, test, zoneSpot } from './helpers.ts';

const score = (page: Parameters<typeof look>[0]): Promise<string> => page.evaluate(() => (window as any).duel.game.room.score.join(':'));

test('one player alone: choose a level, fight the bot, and play again', async ({ browser }) => {
  test.setTimeout(150_000);
  const proxy = await openProxy(0);
  const { page, errors } = await newPlayer(browser, proxy, [], { setup: DUEL });
  await page.goto(`${originOf(proxy)}/?test`);
  await page.getByLabel('Your name').fill('Ann');
  await expect(page.getByRole('radio', { name: '1v1' })).toBeChecked();
  await page.screenshot({ path: 'test-results/bot-home.png' });
  await page.getByRole('button', { name: 'Play against bots' }).click();

  await expect(page.getByRole('heading', { name: '1 against 1' })).toBeVisible();
  // The bot is there already. How good it is stands beside its name.
  await expect(page.locator('#level-5')).toHaveValue('easy');
  await page.getByRole('radio', { name: 'Expert' }).click();
  await expect(page.locator('#level-5')).toHaveValue('expert');
  await expect.poll(() => page.evaluate(() => (window as any).duel.game.room.seats[5].bot)).toBe('expert');
  await page.screenshot({ path: 'test-results/bot-lobby.png' });
  // With the keyboard, one step at a time, without losing the place.
  await page.getByRole('radio', { name: '1v1' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('heading', { name: '2 against 2' })).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('heading', { name: '1 against 1' })).toBeVisible();
  await expect(page.getByRole('radio', { name: '1v1' })).toBeChecked();
  await expect(page.locator('#level-5')).toHaveValue('expert');

  await expect(page.locator('#start')).toBeEnabled({ timeout: 30_000 });
  await page.locator('#start').click();
  await page.locator('#play').click();
  await expect.poll(async () => (await look(page)).locked).toBe(true);
  await phase(page, 'live');
  // Ann has the bomb and does nothing. The bot guards the zones and may find her; if not, her time runs out.
  await phase(page, 'roundEnd', 90_000);
  expect(await score(page)).toBe('0:1');
  await expect(page.locator('#banner')).toHaveText(/ wins the round$/);
  await page.screenshot({ path: 'test-results/bot-lost.png' });

  await page.reload();
  await page.locator('#play').click({ timeout: 30_000 });
  await phase(page, 'live');
  expect(await score(page)).toBe('0:1');

  await page.keyboard.press('Escape');
  await page.evaluate(() => document.exitPointerLock());
  await page.getByRole('button', { name: 'Leave battle' }).click();
  await expect(page.getByText('You left the battle')).toBeVisible();
  await page.getByRole('button', { name: 'Main menu' }).click();
  // The next battle starts with the same choices.
  await page.getByRole('button', { name: 'Play against bots' }).click();
  await expect(page.getByRole('radio', { name: 'Expert' })).toBeChecked();
  expect(errors).toEqual([]);
  proxy.close();
});

test('a player who aims well beats the easy bot', async ({ browser }) => {
  test.setTimeout(240_000);
  const proxy = await openProxy(60);
  const { page, errors } = await newPlayer(browser, proxy, [], { setup: DUEL });
  await page.goto(`${originOf(proxy)}/?test`);
  await page.getByRole('button', { name: 'Play against bots' }).click();
  await page.locator('#start').click({ timeout: 30_000 });
  await page.locator('#play').click();
  let pictures = 0;
  // Two of the first three rounds, so that one lucky bullet of the bot does not decide the test.
  for (let n = 1; n <= 3; n++) {
    // The bot goes shopping, so Ann does as well: armour first, then the rifle, which closes the shop.
    await phase(page, 'freeze');
    const dollars = await page.evaluate(() => (window as any).duel.game.money as number);
    await buy(page, dollars >= 3700 ? 5 : 4);
    await page.waitForTimeout(150);
    await page.keyboard.press(dollars >= 3350 ? 'Digit1' : 'KeyB');
    await expect(page.locator('#shop')).toBeHidden();
    await phase(page, 'live');
    // Ann brings the bomb to a zone and plants it. The bot stops her or comes to defuse it, so they meet.
    const { at } = await zoneSpot(page);
    let doing: 'nothing' | 'running' | 'planting' | 'shooting' = 'nothing';
    const lying = (): Promise<[number, number] | null> => page.evaluate(() => {
      const { bomb } = (window as any).duel.game;
      return bomb?.state === 'dropped' ? [bomb.x, bomb.z] : null;
    });
    for (let v = await look(page); v.phase === 'live'; v = await look(page)) {
      const [me, foe] = [v.me!, v.opponent];
      if (!foe || !(await inSight(page, [foe.x, foe.y + 1.3, foe.z]))) {
        if (doing === 'shooting') await aim(page, null);
        if (doing === 'nothing' || doing === 'shooting') {
          await steer(page, await lying() ?? at);
          doing = 'running';
        } else if (doing === 'running' && await arrived(page) && !(await lying())) {
          if (Math.hypot(me.x - at[0], me.z - at[1]) > 1) {
            await steer(page, at);
            continue;
          }
          await steer(page, null);
          await page.keyboard.down('KeyE');
          doing = 'planting';
        }
        await page.waitForTimeout(40);
        continue;
      }
      if (doing !== 'shooting') {
        await page.keyboard.up('KeyE');
        await steer(page, null);
        await aim(page, 0, 1.25);
        doing = 'shooting';
      }
      if (pictures < 2 && Math.hypot(me.x - foe.x, me.z - foe.z) < 12) await page.screenshot({ path: `test-results/bot-fight-${++pictures}.png` });
      await page.mouse.down();
      await page.waitForTimeout(60);
      await page.mouse.up();
      await page.waitForTimeout(190);
    }
    await page.keyboard.up('KeyE');
    await steer(page, null);
    await aim(page, null);
    console.log(`round ${n}: ${await score(page)}`);
  }
  expect(Number((await score(page)).split(':')[0])).toBeGreaterThanOrEqual(2);
  expect(errors).toEqual([]);
  proxy.close();
});
