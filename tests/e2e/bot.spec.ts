import { expect } from '@playwright/test';
import { clearView } from '../../src/server/bot/nav.ts';
import { aim, look, newPlayer, openProxy, originOf, phase, test } from './helpers.ts';

const score = (page: Parameters<typeof look>[0]): Promise<string> => page.evaluate(() => (window as any).duel.game.room.score.join(':'));

test('one player alone: choose a level, fight the bot, and play again', async ({ browser }) => {
  test.setTimeout(150_000);
  const proxy = await openProxy(0);
  const { page, errors } = await newPlayer(browser, proxy);
  await page.goto(`${originOf(proxy)}/?test`);
  await page.getByLabel('Your name').fill('Ann');
  await expect(page.getByRole('radio', { name: 'Easy' })).toBeChecked();
  await page.getByRole('radio', { name: 'Expert' }).click();
  await expect(page.getByText('goes for the head')).toBeVisible();
  await page.screenshot({ path: 'test-results/bot-home.png' });
  await page.getByRole('button', { name: 'Play against the bot' }).click();

  await expect(page.getByRole('heading', { name: 'You against Expert bot' })).toBeVisible();
  await expect(page.getByLabel('Invite link')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Start' })).toBeEnabled({ timeout: 30_000 });
  await page.screenshot({ path: 'test-results/bot-lobby.png' });
  // With the keyboard, one step at a time, without losing the place.
  await page.getByRole('radio', { name: 'Expert' }).focus();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByText('Hard bot')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByText('Expert bot')).toBeVisible();

  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect.poll(async () => (await look(page)).locked).toBe(true);
  await phase(page, 'live');
  const start = (await look(page)).opponent!;
  await expect.poll(async () => {
    const { opponent } = await look(page);
    return Math.hypot(opponent!.x - start.x, opponent!.z - start.z);
  }).toBeGreaterThan(4);
  // Ann does nothing, so the bot has to find her. At the latest it is shown the way after 45 s.
  await phase(page, 'roundEnd', 60_000);
  expect(await score(page)).toBe('0:1');
  await expect(page.getByText('Expert bot killed you')).toBeVisible();
  await page.screenshot({ path: 'test-results/bot-lost.png' });

  await page.reload();
  await page.getByRole('button', { name: 'Play', exact: true }).click({ timeout: 30_000 });
  await phase(page, 'live');
  expect(await score(page)).toBe('0:1');

  await page.keyboard.press('Escape');
  await page.evaluate(() => document.exitPointerLock());
  await page.getByRole('button', { name: 'Leave duel' }).click();
  await expect(page.getByText('You left the duel')).toBeVisible();
  await page.getByRole('button', { name: 'Main menu' }).click();
  await expect(page.getByRole('radio', { name: 'Expert' })).toBeChecked();
  expect(errors).toEqual([]);
  proxy.close();
});

test('a player who aims well beats the easy bot', async ({ browser }) => {
  test.setTimeout(200_000);
  const proxy = await openProxy(60);
  const { page, errors } = await newPlayer(browser, proxy);
  await page.goto(`${originOf(proxy)}/?test`);
  await page.getByRole('button', { name: 'Play against the bot' }).click();
  await page.getByRole('button', { name: 'Start' }).click({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  let pictures = 0;
  // Two of the first three rounds, so that one lucky bullet of the bot does not decide the test.
  for (let n = 1; n <= 3; n++) {
    await phase(page, 'live');
    await aim(page, 0, 1.25);
    for (let v = await look(page); v.phase === 'live'; v = await look(page)) {
      const [me, foe] = [v.me!, v.opponent!];
      if (!clearView([me.x, me.y + 1.6, me.z], [foe.x, foe.y + 1.3, foe.z])) {
        await page.waitForTimeout(30);
        continue;
      }
      if (pictures < 2 && Math.hypot(me.x - foe.x, me.z - foe.z) < 12) await page.screenshot({ path: `test-results/bot-fight-${++pictures}.png` });
      await page.mouse.down();
      await page.waitForTimeout(60);
      await page.mouse.up();
      await page.waitForTimeout(190);
    }
    await aim(page, null);
    console.log(`round ${n}: ${await score(page)}`);
    if (n < 3) await phase(page, 'freeze');
  }
  expect(Number((await score(page)).split(':')[0])).toBeGreaterThanOrEqual(2);
  expect(errors).toEqual([]);
  proxy.close();
});
