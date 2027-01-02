import http from 'node:http';
import net from 'node:net';
import { test as base, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
// @ts-expect-error plain JavaScript tool without types
import { createDelayProxy } from '../../tools/delay-proxy.mjs';
import { BODY } from '../../src/shared/config.ts';
import { inside, MAPS, middleOfRect, type MapId, type Vec3 } from '../../src/shared/map.ts';
import { navOf } from '../../src/shared/nav.ts';
import type { Setup } from '../../src/shared/protocol.ts';

/** Set DUEL_URL to run the same tests against a deployed site. */
export const LIVE = process.env.DUEL_URL ? new URL(process.env.DUEL_URL).origin : null;

/**
 * Set DUEL_NO_PICTURE=1 on a computer without a graphics chip. The 3D scene is then prepared but not drawn, which is
 * the only part that is too slow there. Rules, input, network, sound and menus run as always and no limit changes.
 * Such a run says nothing about how the game looks or how fast it draws.
 */
const NO_PICTURE = process.env.DUEL_NO_PICTURE === '1';

/** On the live site the graphics download shares the slowed connection with the first messages. */
const JOIN_MS = LIVE ? 20_000 : 5000;

const contexts: BrowserContext[] = [];
/** Closes the players' browsers after every test. Left open, their 3D pages pile up and choke the computer. */
export const test = base.extend<{ tidy: void }>({
  tidy: [async ({}, use) => {
    await use();
    await Promise.all(contexts.splice(0).map((c) => c.close()));
  }, { auto: true }],
});

export interface Proxy {
  port: number;
  freeze(ms: number): void;
  cut(): void;
  close(): void;
}
export async function openProxy(rtt: number, jitter = 0, kbps = 0): Promise<Proxy> {
  const target = LIVE ? await openTunnel() : 4173;
  return createDelayProxy({ target, port: 0, rtt, jitter, kbps }) as Promise<Proxy>;
}

/** Lets the browser reach the live site through the delay proxy with its encryption untouched. */
async function openTunnel(): Promise<number> {
  const { hostname } = new URL(LIVE!);
  const server = http.createServer((_, res) => res.writeHead(403).end());
  server.on('connect', (req, client, head) => {
    if (req.url !== `${hostname}:443`) return client.end('HTTP/1.1 403 Forbidden\r\n\r\n');
    const upstream = net.connect(443, hostname, () => {
      upstream.setNoDelay(true);
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      upstream.write(head);
      upstream.pipe(client).pipe(upstream);
    });
    upstream.on('error', () => client.destroy());
    client.on('error', () => upstream.destroy());
  });
  await new Promise<void>((done) => server.listen(0, 'localhost', done));
  server.unref();
  return (server.address() as net.AddressInfo).port;
}

export const originOf = (proxy: Proxy): string => LIVE ?? `http://localhost:${proxy.port}`;

export interface View {
  link: string;
  phase: string;
  map: MapId;
  seat: number;
  ping: number;
  me: { x: number; y: number; z: number; speed: number } | null;
  opponent: { x: number; y: number; z: number; yaw: number } | null;
  yaw: number;
  gaps: number[];
  corrections: number[];
  interp: number;
  locked: boolean;
}

export const look = (page: Page): Promise<View> =>
  page.evaluate(() => {
    const { game, mouse } = (window as any).duel;
    const s = game?.prediction.state;
    return {
      link: game?.link, phase: game?.phase, map: game?.room?.map, seat: game?.seat, ping: game?.ping,
      me: s && { x: s.x, y: s.y, z: s.z, speed: Math.hypot(s.vx, s.vz) },
      opponent: game?.opponentView, yaw: mouse.yaw, gaps: game?.stats.gaps,
      corrections: game?.prediction.corrections, interp: game?.clock.delayMs, locked: mouse.locked,
    };
  });

export const phase = (page: Page, want: string, timeout = 15_000): Promise<void> =>
  expect.poll(async () => (await look(page)).phase, { timeout, intervals: [50] }).toBe(want);

/** Exactly the zone that is closed this round is painted red on the floor, for those who may know it. */
export const closedOnFloor = (page: Page): Promise<boolean> => page.evaluate(`(() => {
  const { game, renderer } = window.duel;
  const red = [...renderer.world.marking.paints].filter(([, m]) => m.uniforms.colour.value.g < 0.5).map(([name]) => name);
  // The defenders are not told which one it is.
  return !!game.room.round && red.join() === (game.layout?.closed ?? '');
})()`) as Promise<boolean>;

/** What the owner of a room has chosen before. Without one the page starts as it does for everybody. */
export const DUEL: Setup = { size: 1, mode: 'classic', map: 'depot', length: 7, first: 0, newYear: false };

/** briefed: has seen the guide before. */
export async function newPlayer(browser: Browser, proxy: Proxy, errors: string[] = [], o: { setup?: Setup; briefed?: boolean; phone?: boolean } = {}): Promise<{ page: Page; errors: string[] }> {
  const context = await browser.newContext({
    ...(LIVE ? { proxy: { server: `http://localhost:${proxy.port}` } } : {}),
    ...(o.phone ? { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 } : {}),
  });
  if (NO_PICTURE) await context.addInitScript(() => {
    for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced'] as const) WebGL2RenderingContext.prototype[k] = () => undefined;
  });
  await context.addInitScript(({ setup, briefed }) => {
    // What the browser reports as mouse movement, for the case that a view turns and nobody knows why.
    const moves: string[] = ((window as any).moves = []);
    addEventListener('mousemove', (e) => {
      if (e.movementX || e.movementY) moves.push(`${Math.round(performance.now())} ms: ${e.movementX}, ${e.movementY} at ${e.clientX}, ${e.clientY}${document.pointerLockElement ? ' locked' : ''}`);
    }, true);
    // Who ends a connection, and whether messages or pictures had stopped before.
    let [frameAt, longest] = [performance.now(), 0];
    const frame = (now: number): void => {
      longest = Math.max(longest, now - frameAt);
      frameAt = now;
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    const Socket = window.WebSocket;
    window.WebSocket = class extends Socket {
      constructor(url: string | URL, protocols?: string | string[]) {
        super(url, protocols);
        let messageAt = performance.now();
        const tell = (what: string): void => console.log(`connection: ${what}; last message ${Math.round(performance.now() - messageAt)} ms ago, last picture ${Math.round(performance.now() - frameAt)} ms ago, longest time without a picture ${Math.round(longest)} ms`);
        const close = this.close.bind(this);
        this.close = (...a) => {
          tell('the page hangs up');
          close(...a);
        };
        this.addEventListener('message', () => (messageAt = performance.now()));
        this.addEventListener('close', (e) => tell(`closed with code ${e.code}`));
      }
    };
    if (localStorage.getItem('test')) return;
    localStorage.setItem('test', '1');
    if (setup) localStorage.setItem('duel:setup', JSON.stringify(setup));
    if (briefed) localStorage.setItem('duel:briefed', 'true');
  }, { setup: o.setup ?? null, briefed: o.briefed ?? true });
  contexts.push(context);
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  // A match that pauses without a line here was paused by the server itself, for example because it restarted.
  const start = Date.now();
  page.on('websocket', (ws) => ws.on('close', () => {
    if (!page.isClosed()) console.log(`  connection closed ${((Date.now() - start) / 1000).toFixed(1)} s after this page opened`);
  }));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
    if (m.text().startsWith('connection: ')) console.log(`  ${((Date.now() - start) / 1000).toFixed(1)} s, ${m.text()}`);
  });
  return { page, errors };
}

export async function create(page: Page, proxy: Proxy, name: string, open = true): Promise<string> {
  if (open) await page.goto(`${originOf(proxy)}/?test`);
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Battle with friends' }).click();
  await expect(page.getByLabel('Invite link')).toBeVisible({ timeout: JOIN_MS });
  return page.getByLabel('Invite link').inputValue();
}

export async function accept(page: Page, link: string, name: string, open = true): Promise<void> {
  if (open) await page.goto(`${link}?test`);
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Join battle' }).click();
  await expect(page.getByLabel('Invite link')).toBeVisible({ timeout: JOIN_MS });
}

/** Everybody who plays says that they are ready, the owner starts, and all click into the game. */
export async function begin(owner: Page, ...others: Page[]): Promise<void> {
  for (const p of others) {
    // The button comes when the map is there. Whoever only watches has none.
    const button = p.locator('#ready:not(.isready)');
    await expect(button.or(p.getByText('starts the battle.')).or(p.locator('.isready'))).toBeVisible({ timeout: 40_000 });
    if (await button.isVisible()) await button.click();
  }
  await expect(owner.locator('#start')).toBeEnabled({ timeout: 40_000 });
  await owner.locator('#start').click();
  for (const p of [owner, ...others]) {
    await p.locator('#play').click({ timeout: 40_000 });
    await expect.poll(async () => (await look(p)).locked).toBe(true);
  }
}

/** Two players in a running match with the mouse captured. Ann attacks in the first half. */
export async function duel(browser: Browser, proxy: Proxy, setup: Setup = DUEL): Promise<{ a: Page; b: Page; link: string; errors: string[] }> {
  const errors: string[] = [];
  const [pa, pb] = [await newPlayer(browser, proxy, errors, { setup }), await newPlayer(browser, proxy, errors)];
  const [a, b] = [pa.page, pb.page];
  const link = await create(a, proxy, 'Ann');
  await accept(b, link, 'Ben');
  await begin(a, b);
  await Promise.all([phase(a, 'live'), phase(b, 'live')]);
  return { a, b, link, errors };
}

/** Runs along a list of points by steering the mouse direction while W is held. Ends early when this part of the round or the life does. */
export async function walk(page: Page, points: [number, number][], during = 'live'): Promise<void> {
  await page.keyboard.down('KeyW');
  const stuck = await page.evaluate(async ({ points, during }) => {
    const { game, mouse } = (window as any).duel;
    for (const [x, z] of points) {
      const start = performance.now();
      const there = await new Promise<string>((done) => {
        const frame = (): void => {
          const s = game.prediction.state;
          if (!s || s.hp <= 0 || game.phase !== during) return done('over');
          if (Math.hypot(x - s.x, z - s.z) < 0.3) return done('');
          if (performance.now() - start > 15_000) return done(`stuck at ${s.x.toFixed(1)}, ${s.z.toFixed(1)} on the way to ${x.toFixed(1)}, ${z.toFixed(1)}`);
          mouse.yaw = Math.atan2(s.x - x, s.z - z);
          requestAnimationFrame(frame);
        };
        frame();
      });
      if (there) return there === 'over' ? '' : there;
    }
    return '';
  }, { points, during });
  await page.keyboard.up('KeyW');
  expect(stuck).toBe('');
}

const spotOf = async (page: Page): Promise<{ map: MapId; at: Vec3 }> => {
  const { map, me } = await look(page);
  return { map, at: [me!.x, me!.y, me!.z] };
};

/** Runs the shortest way to a place, whatever the map and the spawn. */
export async function go(page: Page, x: number, z: number, during = 'live'): Promise<void> {
  const { map, at } = await spotOf(page);
  const way = navOf(MAPS[map]).findPath(at, [x, 0, z]);
  expect(way, `a way to ${x}, ${z}`).not.toBeNull();
  await walk(page, [...way!.map((p): [number, number] => [p[0], p[2]]), [x, z]], during);
}

/** Runs to the bomb, unless this player has it already. */
export async function fetchBomb(page: Page): Promise<void> {
  const at = await page.evaluate(() => {
    const { bomb } = (window as any).duel.game;
    return bomb?.state === 'dropped' ? [bomb.x, bomb.z] as [number, number] : null;
  });
  if (at) await go(page, ...at);
  await expect.poll(() => page.evaluate(() => {
    const { bomb, seat } = (window as any).duel.game;
    return bomb?.state === 'carried' && bomb.seat === seat;
  })).toBe(true);
}

/** Buys the thing with this number in the shop. The mouse is captured again afterwards. */
export async function buy(page: Page, n: number): Promise<void> {
  await page.waitForFunction(() => {
    const { game, practice } = (window as any).duel;
    return practice || game.table.shop;
  });
  await page.keyboard.press('KeyB');
  await expect(page.locator('#shop')).toBeVisible();
  await page.keyboard.press(`Digit${n}`);
}

/** Brings both players to places on the way between them from which they see each other, at least so many metres apart. */
export async function meet(a: Page, b: Page, least = 5, most = 12): Promise<void> {
  const [from, to] = [await spotOf(a), await spotOf(b)];
  const nav = navOf(MAPS[from.map]);
  const corners = [from.at, ...nav.findPath(from.at, to.at)!];
  const way: Vec3[] = [];
  for (let i = 1; i < corners.length; i++) {
    const [p, q] = [corners[i - 1]!, corners[i]!];
    const n = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[2] - p[2]) / 0.5));
    for (let k = 0; k < n; k++) way.push([p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n, p[2] + ((q[2] - p[2]) * k) / n]);
  }
  const eye = ([x, y, z]: Vec3): Vec3 => [x, y + BODY.standEye, z];
  /** Also from a little beside these places: nobody stops exactly on them, and the edge of a wall must not cover half of somebody. */
  const open = (p: Vec3, q: Vec3): boolean => {
    const far = Math.hypot(q[0] - p[0], q[2] - p[2]);
    const [sx, sz] = [-(q[2] - p[2]) / far, (q[0] - p[0]) / far];
    const beside = ([x, y, z]: Vec3, m: number): Vec3 => [x + sx * m, y, z + sz * m];
    return [-0.45, 0, 0.45].every((m) => [-0.45, 0, 0.45].every((n) => {
      const [from, to] = [beside(p, m), beside(q, n)];
      return nav.clearView(eye(from), eye(to)) && nav.clearView(eye(from), [to[0], to[1] + 0.6, to[2]]);
    }));
  };
  let best: [Vec3, Vec3] | null = null;
  let off = Infinity;
  for (let i = 0; i < way.length; i++) {
    for (let j = i + 1; j < way.length; j++) {
      const [p, q] = [way[i]!, way[j]!];
      const far = Math.hypot(p[0] - q[0], p[2] - q[2]);
      const uneven = Math.abs(i + j - way.length);
      if (far < least || far > most || uneven >= off || !open(p, q)) continue;
      [best, off] = [[p, q], uneven];
    }
  }
  expect(best, 'two places in sight of each other').not.toBeNull();
  await Promise.all([go(a, best![0][0], best![0][2]), go(b, best![1][0], best![1][2])]);
}

/** Starts or, with null, stops running to a place without waiting for the end, so that a test can watch out meanwhile. */
export async function steer(page: Page, to: [number, number] | null): Promise<void> {
  if (!to) await page.keyboard.up('KeyW');
  const { map, at } = await spotOf(page);
  const way = to && navOf(MAPS[map]).findPath(at, [to[0], 0, to[1]])!.map((p) => [p[0], p[2]]);
  await page.evaluate((way) => {
    const w = window as any;
    const { game, mouse } = w.duel;
    const fresh = !w.way;
    w.way = way;
    if (!way || !fresh) return;
    const frame = (): void => {
      if (!w.way) return;
      const s = game.prediction.state;
      const next = w.way[0];
      if (s && next) {
        if (Math.hypot(next[0] - s.x, next[1] - s.z) < 0.3) w.way.shift();
        else mouse.yaw = Math.atan2(s.x - next[0], s.z - next[1]);
      }
      requestAnimationFrame(frame);
    };
    frame();
  }, way);
  if (to) await page.keyboard.down('KeyW');
}
export const arrived = (page: Page): Promise<boolean> => page.evaluate(() => (window as any).way?.length === 0);

/** A free spot in the nearest zone where the bomb can be planted in this round. */
export async function zoneSpot(page: Page): Promise<{ name: string; at: [number, number] }> {
  const { map, at } = await spotOf(page);
  const closed = await page.evaluate(() => (window as any).duel.game.layout.closed as string | null);
  const nav = navOf(MAPS[map]);
  const spots = MAPS[map].zones.filter((z) => z.name !== closed).map((z) => {
    const [x, , zz] = [middleOfRect(z.at)[0], 0, middleOfRect(z.at)[1]];
    const off = (p: Vec3): number => Math.hypot(p[0] - x, p[2] - zz);
    const spot = nav.reachable().filter((p) => inside(z.at, p[0], p[2])).sort((p, q) => off(p) - off(q))[0]!;
    return { name: z.name as string, at: [spot[0], spot[2]] as [number, number], far: nav.walk(at, spot) };
  });
  return spots.sort((p, q) => p.far - q.far)[0]!;
}

/** Whether nothing solid stands between the player and a point. */
export async function inSight(page: Page, to: Vec3): Promise<boolean> {
  const { map, at } = await spotOf(page);
  return navOf(MAPS[map]).clearView([at[0], at[1] + BODY.standEye, at[2]], to);
}

/** Keeps the crosshair on the opponent as drawn on this screen, plus some metres to the side. Null stops. */
export const aim = (page: Page, lead: number | null, height = 1.3): Promise<void> =>
  page.evaluate(({ lead, height }) => {
    const { game, mouse } = (window as any).duel;
    const { yaw, pitch } = mouse;
    delete mouse.yaw;
    delete mouse.pitch;
    Object.assign(mouse, { yaw, pitch });
    if (lead === null) return;
    const to = (): [number, number, number] => {
      const s = game.prediction.state;
      const v = game.opponentView ?? s;
      return [v.x - s.x, v.y + height - s.y - 1.63, v.z + lead - s.z];
    };
    Object.defineProperty(mouse, 'yaw', { configurable: true, set() {}, get() { const [x, , z] = to(); return Math.atan2(-x, -z); } });
    Object.defineProperty(mouse, 'pitch', { configurable: true, set() {}, get() { const [x, y, z] = to(); return Math.atan2(y, Math.hypot(x, z)); } });
  }, { lead, height });
