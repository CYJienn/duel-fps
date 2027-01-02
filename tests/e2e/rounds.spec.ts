import { expect, type Page } from '@playwright/test';
import { aim, duel, fetchBomb, go, look, meet, openProxy, phase, test, walk, zoneSpot } from './helpers.ts';
import { MAPS, type Vec3 } from '../../src/shared/map.ts';
import { navOf } from '../../src/shared/nav.ts';

interface RoundLook {
  round: number;
  attacking: boolean;
  /** Radians between the view and the way out of the spawn. */
  turned: number;
  /** Metres from the spawn. */
  off: number;
  slot: number;
  helmet: boolean;
  hp: number[];
  title: string;
  detail: string;
  clock: string;
  score: string;
  bomb: string;
}
const round = (page: Page): Promise<RoundLook> =>
  page.evaluate(() => {
    const { game, mouse } = (window as any).duel;
    const s = game.prediction.state;
    const text = (id: string): string => document.getElementById(id)!.textContent!;
    const attacking = game.attackers === game.team;
    // Any of the team's places in this layout: which one it is changes from round to round.
    const far = (p: { x: number; z: number }): number => Math.hypot(s.x - p.x, s.z - p.z);
    const spawn = game.map.layouts.flatMap((l: any) => l[attacking ? 'attack' : 'defend']).sort((p: any, q: any) => far(p) - far(q))[0];
    const turn = mouse.yaw - (spawn?.yaw ?? 0);
    return {
      round: game.room.round?.number, attacking, turned: Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))), off: spawn ? far(spawn) : -1,
      slot: s.slot, helmet: s.helmet, hp: [s.hp, s.armour], title: text('banner'), detail: text('detail'), clock: text('clock'),
      score: `${text('our-score')}:${text('their-score')}`, bomb: game.bomb?.state ?? '',
    };
  });

/** Both walk until they see each other, then the shooter fires at the other player's chest until the round is over. */
async function fight(shooter: Page, target: Page): Promise<void> {
  await meet(shooter, target);
  await aim(shooter, 0, 1.25);
  await shooter.waitForTimeout(250);
  for (let i = 0; i < 45 && (await look(shooter)).phase === 'live'; i++) {
    await shooter.mouse.down();
    await shooter.waitForTimeout(60);
    await shooter.mouse.up();
    await shooter.waitForTimeout(190);
  }
  await aim(shooter, null);
}

for (const rtt of [0, 150]) {
  test(`a full match to 7 and a second one with ${rtt} ms added delay`, async ({ browser }) => {
    test.setTimeout(400_000);
    const proxy = await openProxy(rtt);
    const { a, b, errors } = await duel(browser, proxy);
    const started = Date.now();
    const score = [0, 0];
    // Ben wins rounds 2 and 5.
    const winners = [0, 1, 0, 0, 1, 0, 0, 0, 0];
    for (const [i, winner] of winners.entries()) {
      const n = i + 1;
      await Promise.all([phase(a, 'live'), phase(b, 'live')]);
      // The message of the server arrives a moment before the frame that takes the title away.
      for (const p of [a, b]) await expect.poll(async () => (await round(p)).title, { timeout: 500, intervals: [20] }).toBe('');
      const [va, vb] = [await round(a), await round(b)];
      // Nobody buys anything here, so everybody has a pistol and no armour in every round.
      const start = { round: n, slot: 1, helmet: false, hp: [100, 0], title: '' };
      expect(va, `round ${n}`).toMatchObject({ ...start, attacking: n <= 6, score: score.join(':') });
      expect(vb, `round ${n}`).toMatchObject({ ...start, attacking: n > 6, score: score.join(':') });
      // Nobody has touched anything yet: both stand at their spawn and look out of it, except in round 1 where Play was clicked.
      for (const v of [va, vb]) {
        expect(v.off, `place in round ${n}`).toBeLessThan(0.1);
        if (n > 1 && v.turned >= 0.01) for (const p of [a, b]) console.log(await p.evaluate(() => `now ${Math.round(performance.now())} ms, mouse: ${(window as any).moves.slice(-12).join(' | ')}`));
        if (n > 1) expect(v.turned, `view in round ${n}`).toBeLessThan(0.01);
      }

      await (winner === 0 ? fight(a, b) : fight(b, a));
      await Promise.all([phase(a, 'roundEnd', 2000), phase(b, 'roundEnd', 2000)]);
      score[winner]!++;
      const last = n === winners.length;
      const [win, lose] = winner === 0 ? [a, b] : [b, a];
      const what = last ? 'match' : 'round';
      await expect.poll(async () => (await round(win)).title, { intervals: [50] }).toBe(`You win the ${what}`);
      await expect.poll(async () => (await round(lose)).title, { intervals: [50] }).toBe(`${win === a ? 'Ann' : 'Ben'} wins the ${what}`);
      // Team Teal stands on the left for everybody.
      for (const p of [a, b]) await expect.poll(async () => (await round(p)).score, { intervals: [50] }).toBe(score.join(':'));
      if (rtt === 0 && n === 2) {
        await b.screenshot({ path: 'test-results/round-won.png' });
        await a.screenshot({ path: 'test-results/round-lost.png' });
      }
      if (n === 6) {
        await phase(b, 'freeze');
        await expect.poll(async () => (await round(b)).detail).toContain('Sides changed. Pistol round. Pick up the bomb and plant it at');
        if (rtt === 0) await b.screenshot({ path: 'test-results/round-start.png' });
      }
    }
    console.log(`[+${rtt} ms] match to 7 took ${((Date.now() - started) / 1000).toFixed(0)} s, score ${score.join(' : ')}`);

    await expect(a.getByText('You win 7 : 2')).toBeVisible({ timeout: 9000 });
    await expect(b.getByText('You lose 2 : 7')).toBeVisible();
    expect((await look(a)).locked).toBe(false);
    if (rtt === 0) await b.screenshot({ path: 'test-results/match-end.png' });
    // Ben has to be ready again for the next match.
    await expect(a.locator('#start')).toBeDisabled();
    await b.locator('#ready').click();
    await a.getByRole('button', { name: 'Play again', exact: true }).click();
    for (const p of [a, b]) await p.locator('#play').click();
    await Promise.all([phase(a, 'live'), phase(b, 'live')]);
    expect(await round(a)).toMatchObject({ round: 1, slot: 1, score: '0:0', attacking: true });
    await fight(b, a);
    await expect.poll(async () => (await round(b)).score, { intervals: [50] }).toBe('0:1');
    expect(errors).toEqual([]);
    proxy.close();
  });
}

test('the bomb: planted and defused, then planted and gone off, then not planted in time', async ({ browser }) => {
  test.setTimeout(330_000);
  const proxy = await openProxy(40);
  const { a, b, errors } = await duel(browser, proxy);
  const plant = async (): Promise<[number, number]> => {
    await fetchBomb(a);
    const { name, at } = await zoneSpot(a);
    await go(a, ...at);
    await expect(a.locator('#task')).toBeVisible();
    await expect(a.locator('#task')).toContainText('Hold E to plant the bomb');
    await a.keyboard.down('KeyE');
    await expect(a.locator('#task')).toContainText('Planting the bomb');
    await a.screenshot({ path: 'test-results/planting.png' });
    await expect.poll(async () => (await round(a)).bomb, { timeout: 5000 }).toBe('planted');
    await a.keyboard.up('KeyE');
    // Everybody is told where it is. How long it still ticks nobody reads: a sign blinks with the beeps.
    for (const p of [a, b]) {
      await expect(p.locator('#bomb')).toContainText(name);
      await expect(p.locator('#clock')).toBeEmpty();
      await expect(p.locator('#score .fuse')).toBeVisible();
      await p.waitForFunction(() => document.getElementById('score')!.classList.contains('lit'));
      await p.waitForFunction(() => !document.getElementById('score')!.classList.contains('lit'));
      await p.screenshot({ path: `test-results/planted-${p === a ? 'attacker' : 'defender'}.png` });
    }
    return at;
  };

  const first = await plant();
  await a.mouse.move(300, 300);
  await go(b, ...first);
  // A step back, still within reach, and a look at the floor.
  await b.keyboard.down('KeyS');
  await b.waitForFunction(() => {
    const { bomb, prediction } = (window as any).duel.game;
    return Math.hypot(bomb.x - prediction.state.x, bomb.z - prediction.state.z) > 0.55;
  }, null, { polling: 'raf', timeout: 5000 });
  await b.keyboard.up('KeyS');
  await b.evaluate(() => {
    const { game, mouse } = (window as any).duel;
    const { x, y, z } = game.prediction.state;
    const { bomb } = game;
    mouse.yaw = Math.atan2(x - bomb.x, z - bomb.z);
    mouse.pitch = Math.atan2(bomb.y - y - 1.6, Math.max(0.3, Math.hypot(bomb.x - x, bomb.z - z)));
  });
  await b.waitForTimeout(400);
  await b.screenshot({ path: 'test-results/bomb.png' });
  await expect(b.locator('#task')).toBeVisible();
  await expect(b.locator('#task')).toContainText('Hold E to defuse the bomb');
  // Ann stands beside it. She hears every try, and nothing on her screen tells her.
  const tries = (p: Page, whose: 'own' | 'other'): Promise<number> => p.evaluate((w) => (window as any).duel.audio.counts[`${w}-defuse`] ?? 0, whose);
  const told = (): Promise<string[]> => a.evaluate(() => ['bomb', 'task', 'note', 'title', 'detail'].map((id) => document.getElementById(id)).map((e) => (e && e.checkVisibility() ? e.textContent! : '')));
  const before = await told();
  expect([await tries(a, 'other'), await tries(b, 'own')]).toEqual([0, 0]);
  // Letting go too early starts it from the beginning.
  await b.keyboard.down('KeyE');
  await b.waitForTimeout(3000);
  expect([await tries(a, 'other'), await tries(b, 'own'), await tries(b, 'other')]).toEqual([1, 1, 0]);
  expect(await told()).toEqual(before);
  await a.screenshot({ path: 'test-results/being-defused.png' });
  await b.keyboard.up('KeyE');
  await b.waitForTimeout(400);
  const begun = Date.now();
  await b.keyboard.down('KeyE');
  await b.waitForTimeout(2500);
  await b.screenshot({ path: 'test-results/defusing.png' });
  expect([await tries(a, 'other'), await tries(b, 'own')]).toEqual([2, 2]);
  expect(await told()).toEqual(before);
  await phase(b, 'roundEnd', 9000);
  await b.keyboard.up('KeyE');
  expect(Date.now() - begun).toBeGreaterThan(6500);
  await expect.poll(async () => (await round(b)).title).toBe('You win the round');
  expect((await round(a)).detail).toBe('The bomb was defused');

  await Promise.all([phase(a, 'live'), phase(b, 'live')]);
  const second = await plant();
  // As far away as Ann can get, and Ben close enough to die.
  const { map, me } = await look(a);
  const nav = navOf(MAPS[map]);
  // Always asked for the way to the same place, or the search takes seconds and this process, which carries the messages, stands still.
  const far = (p: Vec3): number => nav.walk(p, [me!.x, me!.y, me!.z]);
  const away = nav.reachable().filter((p) => Math.hypot(p[0] - second[0], p[2] - second[1]) > 20).sort((p, q) => far(p) - far(q))[0]!;
  await Promise.all([go(a, away[0], away[2]), go(b, ...second)]);
  await phase(a, 'roundEnd', 45_000);
  await a.screenshot({ path: 'test-results/explosion.png' });
  await expect.poll(async () => (await round(a)).title).toBe('You win the round');
  const [va, vb] = [await round(a), await round(b)];
  expect(va.detail).toBe('The bomb has gone off');
  expect([va.hp[0], vb.hp[0]]).toEqual([100, 0]);
  await b.waitForTimeout(700);
  await b.screenshot({ path: 'test-results/killed-by-the-bomb.png' });

  await Promise.all([phase(a, 'live'), phase(b, 'live')]);
  await walk(a, []);
  await phase(a, 'roundEnd', 80_000);
  await expect.poll(async () => (await round(b)).title).toBe('You win the round');
  const late = await round(a);
  expect([late.title, late.detail, late.clock]).toEqual(['Ben wins the round', 'The bomb was not planted in time', '0:00']);
  expect(late.score).toBe('1:2');
  expect(errors).toEqual([]);
  proxy.close();
});
