import { expect } from '@playwright/test';
import { accept, aim, closedOnFloor, create, DUEL, duel, go, LIVE, look, meet, newPlayer, openProxy, originOf, phase, test, type Proxy } from './helpers.ts';

const stats = (v: number[]): string => {
  const s = [...v].sort((x, y) => x - y);
  const q = (p: number): string => (s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? 0).toFixed(1);
  return `median ${q(0.5)}, p95 ${q(0.95)}, worst ${q(1)} ms`;
};

for (const rtt of [0, 150]) {
  test.describe(`${rtt} ms added delay`, () => {
    let proxy: Proxy;
    test.beforeAll(async () => {
      proxy = await openProxy(rtt);
    });
    test.afterAll(() => proxy.close());

    test('own movement is instant and the opponent sees the same thing', async ({ browser }) => {
      test.setTimeout(120_000);
      const { a, b, errors } = await duel(browser, proxy);
      // Nobody is told about players behind walls, so both go where they see each other.
      await Promise.all([go(a, 7.5, 0), go(b, 11.7, 0)]);

      // Mouse: 100 counts at sensitivity 2 is 4.4 degrees.
      await a.mouse.move(400, 270);
      const yaw1 = (await look(a)).yaw;
      await a.mouse.move(500, 270);
      expect(((yaw1 - (await look(a)).yaw) * 180) / Math.PI).toBeCloseTo(4.4, 3);

      // The first movement appears long before the server could have answered.
      await a.evaluate(() => {
        const w = window as any;
        const from = { ...w.duel.game.prediction.state };
        let pressed = 0;
        addEventListener('keydown', () => (pressed = performance.now()), { once: true });
        const check = (): void => {
          const s = w.duel.game.prediction.state;
          if (pressed && Math.hypot(s.x - from.x, s.z - from.z) > 0.001) w.reaction = performance.now() - pressed;
          else requestAnimationFrame(check);
        };
        check();
      });
      await a.keyboard.press('KeyS', { delay: 200 });
      const reaction = await a.evaluate(() => (window as any).reaction as number);
      expect(reaction).toBeLessThan(60);

      // Record what Ben's screen shows while Ann strafes, jumps, crouches and scrapes along walls.
      await b.evaluate(() => {
        const w = window as any;
        w.track = [];
        const frame = (): void => {
          const v = w.duel.game.opponentView;
          if (v) w.track.push([performance.now(), v.x, v.y, v.z]);
          requestAnimationFrame(frame);
        };
        frame();
      });
      for (const p of [a, b]) await p.evaluate(() => {
        // Measure play only. Loading the match pauses the page for a moment, during the countdown.
        const { prediction, stats } = (window as any).duel.game;
        prediction.corrections.length = 0;
        stats.gaps.length = 0;
      });
      const keys = ['KeyS', 'KeyD', 'KeyW', 'KeyA'];
      for (let i = 0; i < 12; i++) {
        const key = keys[i % 4]!;
        await a.keyboard.down(key);
        await b.keyboard.down(keys[(i + 1) % 4]!);
        if (i % 3 === 0) await a.keyboard.press('Space', { delay: 40 });
        if (i % 4 === 1) await a.keyboard.press('ShiftLeft', { delay: 200 });
        await a.waitForTimeout(350);
        await a.keyboard.up(key);
        await b.keyboard.up(keys[(i + 1) % 4]!);
      }
      // Back to where they see each other, because the moves may have ended behind a corner.
      await Promise.all([go(a, 7.5, 0), go(b, 11.7, 0)]);
      await a.waitForTimeout(900);
      const [va, vb] = [await look(a), await look(b)];

      // At rest both screens agree on where Ann and Ben stand.
      expect(Math.hypot(va.me!.x - vb.opponent!.x, va.me!.z - vb.opponent!.z)).toBeLessThan(0.01);
      expect(Math.hypot(vb.me!.x - va.opponent!.x, vb.me!.z - va.opponent!.z)).toBeLessThan(0.01);

      // No visible jumps in the opponent: never faster than a run with the pistol plus a little slack.
      const track = await b.evaluate(() => (window as any).track as number[][]);
      let jump = 0;
      let where = '';
      for (let i = 1; i < track.length; i++) {
        const [p, q] = [track[i - 1]!, track[i]!];
        const extra = Math.hypot(q[1]! - p[1]!, q[3]! - p[3]!) - (6.2 * (q[0]! - p[0]!)) / 1000;
        if (extra > jump) {
          jump = extra;
          where = `at frame ${i} of ${track.length}, which took ${(q[0]! - p[0]!).toFixed(0)} ms`;
        }
      }
      const corrections = [...va.corrections, ...vb.corrections];
      console.log(`[+${rtt} ms] key to movement ${reaction.toFixed(0)} ms; ping ${va.ping.toFixed(0)}/${vb.ping.toFixed(0)} ms; snapshot gap ${stats(vb.gaps)}; ` +
        `corrections over 2 cm: ${corrections.length}; interpolation ${vb.interp.toFixed(0)} ms; ` +
        `largest opponent jump ${(jump * 100).toFixed(1)} cm ${where}`);
      expect(va.ping).toBeGreaterThanOrEqual(rtt);
      expect(va.ping).toBeLessThan(rtt + (LIVE ? 120 : 60));
      expect(corrections.filter((c) => c > 0.3)).toHaveLength(0);
      expect(jump).toBeLessThan(0.25);
      expect(errors).toEqual([]);
      if (rtt === 0) {
        await a.keyboard.press('F3');
        await a.waitForTimeout(700);
        await a.screenshot({ path: 'test-results/match.png' });
      }
    });

    test('refreshing in the middle returns the same seat', async ({ browser }) => {
      const { a, b } = await duel(browser, proxy);
      await a.keyboard.down('KeyA');
      await a.waitForTimeout(600);
      await a.keyboard.up('KeyA');
      await a.waitForTimeout(700);
      const before = await look(a);
      await a.reload();
      await expect.poll(async () => ['freeze', 'live'].includes((await look(a)).phase), { timeout: 15_000 }).toBe(true);
      const after = await look(a);
      expect(after.seat).toBe(before.seat);
      const turned = after.yaw - before.yaw;
      expect(Math.abs(Math.atan2(Math.sin(turned), Math.cos(turned)))).toBeLessThan(0.001);
      await expect.poll(async () => (await look(a)).me?.z).toBeCloseTo(before.me!.z, 1);
      await Promise.all([phase(a, 'live'), phase(b, 'live')]);
      await expect(a.getByRole('button', { name: 'Play' })).toBeVisible();
      // Whoever comes back in the middle of a round also sees which zone is closed.
      for (const p of [a, b]) await expect.poll(() => closedOnFloor(p)).toBe(true);
    });

    test('a dropped connection reconnects by itself', async ({ browser }) => {
      const { a, b } = await duel(browser, proxy);
      proxy.cut();
      await expect.poll(async () => (await look(a)).link, { intervals: [20] }).not.toBe('joined');
      await Promise.all([phase(a, 'live'), phase(b, 'live')]);
      expect([(await look(a)).seat, (await look(b)).seat]).toEqual([0, 5]);
    });
  });
}

test('a 1.5 s freeze recovers without a disconnect', async ({ browser }) => {
  const proxy = await openProxy(40);
  const { a, b } = await duel(browser, proxy);
  // Nobody is told where a hidden player is, so Ben has to see Ann. She walks towards him.
  await meet(a, b, 8, 14);
  await aim(a, 0);
  await aim(a, null);
  await a.keyboard.down('KeyW');
  await a.waitForTimeout(300);
  proxy.freeze(1500);
  await a.waitForTimeout(700);
  await a.keyboard.up('KeyW');
  await a.waitForTimeout(2300);
  const [va, vb] = [await look(a), await look(b)];
  expect([va.link, vb.link, va.phase]).toEqual(['joined', 'joined', 'live']);
  expect(Math.max(...va.gaps)).toBeGreaterThan(1300);
  expect(Math.hypot(va.me!.x - vb.opponent!.x, va.me!.z - vb.opponent!.z)).toBeLessThan(0.02);
  await a.waitForTimeout(500);
  expect((await look(a)).ping).toBeLessThan(120);
  proxy.close();
});

test('a page that hangs for six seconds does not blame the server and stays connected', async ({ browser }) => {
  const proxy = await openProxy(0);
  const { a, b, errors } = await duel(browser, proxy);
  let again = 0;
  a.on('websocket', () => again++);
  for (let i = 0; i < 2; i++) {
    await a.evaluate(() => {
      const end = performance.now() + 6000;
      while (performance.now() < end);
    });
    await a.waitForTimeout(1500);
    expect((await look(a)).link).toBe('joined');
  }
  expect(again).toBe(0);
  expect((await look(b)).phase).toBe('live');
  expect(errors).toEqual([]);
  proxy.close();
});

test('names are only text, opening the link takes no seat, and a full room says so', async ({ browser }) => {
  const proxy = await openProxy(0);
  const ann = await newPlayer(browser, proxy, [], { setup: DUEL });
  await ann.page.goto(`${originOf(proxy)}/?test`);
  await ann.page.screenshot({ path: 'test-results/home.png' });
  const link = await create(ann.page, proxy, '<b>Ann</b>');
  await expect(ann.page.getByText('<b>Ann</b> (you)')).toBeVisible();
  const visitor = await newPlayer(browser, proxy);
  await visitor.page.goto(link);
  await expect(visitor.page.getByRole('button', { name: 'Join battle' })).toBeVisible();
  await expect(ann.page.locator('.players .who:not(.wait)')).toHaveCount(1);
  const ben = await newPlayer(browser, proxy);
  await accept(ben.page, link, 'Ben');
  await ann.page.screenshot({ path: 'test-results/lobby.png' });
  await ben.page.getByRole('button', { name: 'Leave' }).click();
  await expect(ben.page.getByText('You left the battle')).toBeVisible();
  await expect(ann.page.getByText('Waiting for your friends')).toBeVisible();

  // The room tests fill all 14 places. Here only the page is checked.
  const late = await newPlayer(browser, proxy);
  await late.page.route(/\/api\/rooms\/[^/]+$/, (r) => r.fulfill({ json: { status: 'full', map: null } }));
  await late.page.goto(link);
  await expect(late.page.getByText('Room full')).toBeVisible();
  proxy.close();
});

test('on a slow connection, creating and joining a battle do not wait for the graphics', async ({ browser }) => {
  // 6 Mbit/s: the graphics need more than half a minute.
  const proxy = await openProxy(40, 0, 6000);
  const [{ page: a }, { page: b }] = [await newPlayer(browser, proxy, [], { setup: DUEL }), await newPlayer(browser, proxy)];
  await a.goto(`${originOf(proxy)}/?test`);
  // By now every connection that the graphics may use is busy.
  await a.waitForTimeout(1500);
  let start = Date.now();
  const link = await create(a, proxy, 'Ann', false);
  const created = Date.now() - start;
  await b.goto(`${link}?test`);
  await b.waitForTimeout(1500);
  start = Date.now();
  await accept(b, link, 'Ben', false);
  const joined = Date.now() - start;
  console.log(`slow connection: created in ${created} ms, joined in ${joined} ms, ${await a.evaluate(() => (window as any).duel.renderer.map) ? 'graphics already there' : 'graphics still loading'}`);
  expect(created).toBeLessThan(3000);
  expect(joined).toBeLessThan(4000);
  expect(await a.evaluate(() => (window as any).duel.renderer.map)).toBe(null);
  proxy.close();
});
