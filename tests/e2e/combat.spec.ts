import { expect, type Page } from '@playwright/test';
import { aim, duel, openProxy, phase, test, walk } from './helpers.ts';

interface CombatView {
  counts: { fired: number; hits: number; kills: number; hurt: number; enemyShots: number };
  hp: number;
  life: number;
  mags: [number, number];
  shotErrors: number[];
}
const combat = (page: Page): Promise<CombatView> =>
  page.evaluate(() => {
    const { game, combat } = (window as any).duel;
    const s = game.prediction.state;
    return { counts: { ...combat.counts }, hp: s.hp, life: s.life, mags: [...s.mags], shotErrors: game.stats.shotErrors } as any;
  });

for (const rtt of [0, 150]) {
  test(`shooting with ${rtt} ms added delay`, async ({ browser }) => {
    test.setTimeout(100_000);
    const proxy = await openProxy(rtt);
    const { a, b, errors } = await duel(browser, proxy);

    // Meet in the open space at the east end, 4 m apart.
    await Promise.all([
      walk(a, [[-14.6, 9.5], [-11.7, 9.5], [-11.7, 0], [-1.8, 0], [-0.9, 1.9], [0.9, 1.9], [1.8, 0], [7.5, 0]]),
      walk(b, [[14.6, -9.5], [11.7, -9.5], [11.7, 0]]),
    ]);
    await b.evaluate(() => ((window as any).duel.mouse.yaw = Math.PI / 2));

    // Ben strafes without stopping until the test ends.
    let strafing = true;
    const strafe = (async () => {
      for (let i = 0; strafing; i++) {
        const key = i % 2 ? 'KeyA' : 'KeyD';
        await b.keyboard.down(key);
        await b.waitForTimeout(650);
        await b.keyboard.up(key);
      }
    })();

    // Round 1 is played with pistols, so there is nothing to switch.
    const shoot = async (): Promise<void> => {
      await a.mouse.down();
      await a.mouse.up();
      await a.waitForTimeout(650);
    };

    await aim(a, 2);
    for (let i = 0; i < 8; i++) await shoot();
    await a.waitForTimeout(rtt + 200);
    const ahead = await combat(a);
    const health = await a.evaluate(() => {
      const { game } = (window as any).duel;
      return `ping ${game.ping.toFixed(0)} ms, worst snapshot gap ${Math.max(...game.stats.gaps).toFixed(0)} ms, ${game.stats.stalledTicks} steps not predicted`;
    });
    expect(ahead.counts.fired, health).toBe(8);
    expect(ahead.counts.hits).toBe(0);

    await aim(a, 0);
    let shots = 0;
    while (shots < 14 && (await combat(a)).counts.kills === 0) {
      await shoot();
      shots++;
      if (shots === 3 && rtt === 0) {
        await a.mouse.down();
        await a.waitForTimeout(40);
        await a.screenshot({ path: 'test-results/shooting.png' });
        await a.mouse.up();
        await b.screenshot({ path: 'test-results/being-hit.png' });
        await a.waitForTimeout(600);
        shots++;
      }
    }
    await a.waitForTimeout(rtt + 200);
    const after = await combat(a);
    const [dead] = [await combat(b)];
    const fired = after.counts.fired - 8;
    expect(after.counts.kills).toBe(1);
    // The last click may land after the kill. Every other shot must count.
    expect(after.counts.hits).toBeGreaterThanOrEqual(fired - 1);
    expect(dead.counts.hurt).toBe(after.counts.hits);
    expect(after.shotErrors, 'shots confirmed by the server').toHaveLength(after.counts.fired);
    expect(dead.counts.enemyShots, 'shots shown to the other player').toBe(after.counts.fired);
    strafing = false;
    await strafe;
    await expect.poll(async () => (await combat(b)).life, { timeout: 5000 }).toBe(1);
    expect((await combat(b)).hp).toBe(100);
    await phase(a, 'live');

    // A full rifle spray at a wall: every bullet drawn in the browser is where the server put it.
    await aim(a, null);
    await a.evaluate(() => Object.assign((window as any).duel.mouse, { yaw: -Math.PI / 2, pitch: 0 }));
    await a.keyboard.press('Digit1');
    await a.waitForTimeout(900);
    await a.mouse.down();
    await expect.poll(async () => (await combat(a)).mags[0], { timeout: 5000, intervals: [30] }).toBe(0);
    // Let go first: on a slow computer a picture takes longer than a reload, and the rifle would go on firing.
    await a.mouse.up();
    if (rtt === 0) await a.screenshot({ path: 'test-results/spray.png' });
    await a.waitForTimeout(rtt + 300);
    const end = await combat(a);
    expect(end.counts.fired - after.counts.fired).toBe(30);
    expect(end.shotErrors).toHaveLength(end.counts.fired);
    const worst = Math.max(...end.shotErrors);
    console.log(`[+${rtt} ms] 2 m ahead: 0 of 8 hit; on target: ${after.counts.hits} of ${fired} hit; ` +
      `${end.counts.fired} bullets, furthest from the server's ${(worst * 100).toFixed(1)} cm; ${health}`);
    expect(worst).toBeLessThan(0.05);
    expect(errors).toEqual([]);
    proxy.close();
  });
}
