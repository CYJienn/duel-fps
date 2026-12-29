import http from 'node:http';
import net from 'node:net';
import { test as base, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
// @ts-expect-error plain JavaScript tool without types
import { createDelayProxy } from '../../tools/delay-proxy.mjs';

/** Set DUEL_URL to run the same tests against a deployed site. */
export const LIVE = process.env.DUEL_URL ? new URL(process.env.DUEL_URL).origin : null;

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
      link: game?.link, phase: game?.phase, seat: game?.seat, ping: game?.ping,
      me: s && { x: s.x, y: s.y, z: s.z, speed: Math.hypot(s.vx, s.vz) },
      opponent: game?.opponentView, yaw: mouse.yaw, gaps: game?.stats.gaps,
      corrections: game?.prediction.corrections, interp: game?.clock.delayMs, locked: mouse.locked,
    };
  });

export const phase = (page: Page, want: string, timeout = 15_000): Promise<void> =>
  expect.poll(async () => (await look(page)).phase, { timeout, intervals: [50] }).toBe(want);

export async function newPlayer(browser: Browser, proxy: Proxy, errors: string[] = []): Promise<{ page: Page; errors: string[] }> {
  const context = await browser.newContext(LIVE ? { proxy: { server: `http://localhost:${proxy.port}` } } : {});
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
  });
  return { page, errors };
}

export async function create(page: Page, proxy: Proxy, name: string, open = true): Promise<string> {
  if (open) await page.goto(`${originOf(proxy)}/?test`);
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Create battle' }).click();
  await expect(page.getByText('Waiting for your opponent')).toBeVisible({ timeout: JOIN_MS });
  return page.getByLabel('Invite link').inputValue();
}

export async function accept(page: Page, link: string, name: string, open = true): Promise<void> {
  if (open) await page.goto(`${link}?test`);
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Join duel' }).click();
  await expect(page.getByText('Ready up')).toBeVisible({ timeout: JOIN_MS });
}

/** Clicks Ready and skips the guide that follows the first time. */
export async function ready(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Ready', exact: true }).click();
  await page.getByRole('button', { name: 'Skip' }).click();
}

/** Two players in a running match with the mouse captured. */
export async function duel(browser: Browser, proxy: Proxy): Promise<{ a: Page; b: Page; link: string; errors: string[] }> {
  const errors: string[] = [];
  const [pa, pb] = [await newPlayer(browser, proxy, errors), await newPlayer(browser, proxy, errors)];
  const [a, b] = [pa.page, pb.page];
  const link = await create(a, proxy, 'Ann');
  await accept(b, link, 'Ben');
  await ready(a);
  await ready(b);
  for (const p of [a, b]) {
    await p.getByRole('button', { name: 'Play' }).click();
    await expect.poll(async () => (await look(p)).locked).toBe(true);
  }
  await Promise.all([phase(a, 'live'), phase(b, 'live')]);
  return { a, b, link, errors };
}

/** Runs along a list of points by steering the mouse direction while W is held. */
export async function walk(page: Page, points: [number, number][]): Promise<void> {
  await page.keyboard.down('KeyW');
  await page.evaluate(async (points) => {
    const { game, mouse } = (window as any).duel;
    for (const [x, z] of points) {
      await new Promise<void>((done) => {
        const frame = (): void => {
          const s = game.prediction.state;
          if (Math.hypot(x - s.x, z - s.z) < 0.3) return done();
          mouse.yaw = Math.atan2(s.x - x, s.z - z);
          requestAnimationFrame(frame);
        };
        frame();
      });
    }
  }, points);
  await page.keyboard.up('KeyW');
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
