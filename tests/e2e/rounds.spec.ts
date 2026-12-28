import { expect, type Page } from '@playwright/test';
import { aim, duel, look, openProxy, phase, test, walk } from './helpers.ts';

interface RoundLook {
  round: number;
  x: number;
  facing: number;
  slot: number;
  helmet: boolean;
  hp: number[];
  title: string;
  detail: string;
  clock: string;
  score: string;
}
const round = (page: Page): Promise<RoundLook> =>
  page.evaluate(() => {
    const { game, mouse } = (window as any).duel;
    const s = game.prediction.state;
    const text = (id: string): string => document.getElementById(id)!.textContent!;
    return {
      round: game.room.round?.number, x: s.x, facing: -Math.sin(mouse.yaw), slot: s.slot, helmet: s.helmet, hp: [s.hp, s.armour],
      title: text('banner'), detail: text('detail'), clock: text('clock'), score: `${text('our-score')}:${text('their-score')}`,
    } as any;
  });

const turned = (points: [number, number][], side: number): [number, number][] => points.map(([x, z]) => [x * side, z * side]);
/** Out of the spawn into one end of the middle lane, against its south wall. side is -1 for the west spawn. */
const toLane = (side: number): [number, number][] =>
  [...turned([[14.6, -9.8], [11.7, -9.8]], side), [11.7 * side, 1.5], [8.5 * side, 2.45]];

/** Both walk into the middle lane, then the shooter fires at the other player's chest until the round is over. */
async function fight(shooter: Page, target: Page): Promise<void> {
  const [s, t] = [Math.sign((await round(shooter)).x), Math.sign((await round(target)).x)];
  await Promise.all([
    walk(shooter, toLane(s)),
    walk(target, toLane(t)),
  ]);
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
  test(`a full match to 7 and a rematch with ${rtt} ms added delay`, async ({ browser }) => {
    test.setTimeout(300_000);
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
      const pistols = n === 1 || n === 7;
      const west = n % 2 === 1;
      expect(va, `round ${n}`).toMatchObject({ round: n, slot: pistols ? 1 : 0, helmet: !pistols, hp: [100, 100], title: '', score: score.join(':') });
      expect([Math.sign(va.x), Math.sign(vb.x)], `sides in round ${n}`).toEqual(west ? [-1, 1] : [1, -1]);
      // Nobody has touched the mouse yet: both must look out of their spawn, except in round 1 where Play was clicked.
      if (n > 1) expect([va.facing, vb.facing].map(Math.round), `view in round ${n}`).toEqual(west ? [1, -1] : [-1, 1]);

      await (winner === 0 ? fight(a, b) : fight(b, a));
      await Promise.all([phase(a, 'roundEnd', 2000), phase(b, 'roundEnd', 2000)]);
      score[winner]!++;
      const last = n === winners.length;
      const [win, lose] = winner === 0 ? [a, b] : [b, a];
      const what = last ? 'match' : 'round';
      await expect.poll(async () => (await round(win)).title, { intervals: [50] }).toBe(`You win the ${what}`);
      await expect.poll(async () => (await round(lose)).title, { intervals: [50] }).toBe(`You lose the ${what}`);
      expect((await round(a)).score).toBe(score.join(':'));
      expect((await round(b)).score).toBe([...score].reverse().join(':'));
      if (rtt === 0 && n === 2) {
        await b.screenshot({ path: 'test-results/round-won.png' });
        await a.screenshot({ path: 'test-results/round-lost.png' });
        await phase(a, 'freeze');
        await a.waitForTimeout(400);
        await a.screenshot({ path: 'test-results/round-start.png' });
      }
    }
    console.log(`[+${rtt} ms] match to 7 took ${((Date.now() - started) / 1000).toFixed(0)} s, score ${score.join(' : ')}`);

    await expect(a.getByText('You win 7 : 2')).toBeVisible({ timeout: 6000 });
    await expect(b.getByText('You lose 2 : 7')).toBeVisible();
    expect((await look(a)).locked).toBe(false);
    await a.getByRole('button', { name: 'Rematch', exact: true }).click();
    await expect(b.getByText('wants a rematch')).toBeVisible();
    if (rtt === 0) await b.screenshot({ path: 'test-results/match-end.png' });
    await b.getByRole('button', { name: 'Rematch', exact: true }).click();
    for (const p of [a, b]) await p.getByRole('button', { name: 'Play' }).click();
    await Promise.all([phase(a, 'live'), phase(b, 'live')]);
    expect(await round(a)).toMatchObject({ round: 1, slot: 1, score: '0:0' });
    expect(Math.sign((await round(a)).x)).toBe(-1);
    await fight(b, a);
    await expect.poll(async () => (await round(b)).score, { intervals: [50] }).toBe('1:0');
    expect(errors).toEqual([]);
    proxy.close();
  });
}

test('a round without a kill shows both positions at 45 s and is decided by health at 60 s', async ({ browser }) => {
  test.setTimeout(110_000);
  const proxy = await openProxy(40);
  const { a, b, errors } = await duel(browser, proxy);
  // Ben's screen has a marker from 45 s on. Before that there is none, also not in the page.
  const marker = (p: Page): Promise<boolean> => p.evaluate(() => !document.getElementById('enemy')!.hidden);
  await Promise.all([walk(a, toLane(-1)), walk(b, toLane(1))]);
  await aim(a, 0, 1.25);
  await a.waitForTimeout(300);
  for (let i = 0; i < 12 && (await round(b)).hp[0] === 100; i++) {
    await a.mouse.down();
    await a.mouse.up();
    await a.waitForTimeout(500);
  }
  await aim(a, null);
  const hurt = (await round(b)).hp[0]!;
  expect(hurt).toBeLessThan(100);
  expect(hurt).toBeGreaterThan(0);
  // Ben hides behind the spawn wall again and turns his back.
  await walk(b, [[11.7, 1], [11.7, -9.8], [14.6, -9.8], [15.5, -4]]);

  let before = false;
  let first = '';
  await expect.poll(async () => {
    const [seen, { clock }] = [await marker(a), await round(a)];
    if (!seen && Number(clock.slice(2)) > 16) before = true;
    if (seen && !first) first = clock;
    return seen;
  }, { timeout: 50_000, intervals: [100] }).toBe(true);
  expect(before).toBe(true);
  expect(['0:15', '0:14']).toContain(first);
  expect(await marker(b)).toBe(true);
  await a.screenshot({ path: 'test-results/reveal.png' });
  await b.screenshot({ path: 'test-results/reveal-behind.png' });

  await Promise.all([phase(a, 'roundEnd', 20_000), phase(b, 'roundEnd', 20_000)]);
  await expect.poll(async () => (await round(a)).title, { intervals: [50] }).toBe('You win the round');
  expect((await round(a)).detail).toBe(`Time is up. Health 100 against ${hurt}`);
  expect((await round(b)).detail).toBe(`Time is up. Health ${hurt} against 100`);
  expect((await round(a)).clock).toBe('0:00');
  expect(await marker(a)).toBe(false);
  await a.screenshot({ path: 'test-results/time-up.png' });
  expect(errors).toEqual([]);
  proxy.close();
});
