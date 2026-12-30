import { SELF } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { Client, ORIGIN, createRoom, status, until } from './helpers.ts';

describe('invite link', () => {
  it('looking at a room never takes a seat; two people play, four watch, and the seventh is refused', async () => {
    const id = await createRoom();
    for (let i = 0; i < 3; i++) expect(await status(id)).toBe('open');
    const a = await Client.join(id, 'Ann');
    const b = await Client.join(id, 'Ben');
    expect([a.seat, b.seat]).toEqual([0, 5]);
    for (let i = 0; i < 4; i++) {
      expect(await status(id)).toBe('open');
      expect((await Client.join(id, `Fan ${i}`)).seat).toBe(10 + i);
    }
    expect(await status(id)).toBe('full');
    const c = await Client.join(id, 'Cat');
    expect(c.messages[0]).toEqual({ t: 'refused', code: 'full' });
    await until(() => c.closeCode === 4000);
  });

  it('refuses unknown rooms, foreign websites and old clients', async () => {
    const id = await createRoom();
    expect(await status('A'.repeat(22))).toBe('expired');
    const ws = (room: string, origin?: string) =>
      SELF.fetch(`${ORIGIN}/api/rooms/${room}/ws`, { headers: { Upgrade: 'websocket', ...(origin ? { Origin: origin } : {}) } });
    expect((await ws('A'.repeat(22), ORIGIN)).status).toBe(404);
    expect((await ws(id, 'https://evil.test')).status).toBe(403);
    expect((await ws(id)).status).toBe(403);
    expect((await SELF.fetch(`${ORIGIN}/api/rooms`, { method: 'POST', headers: { Origin: 'https://evil.test' } })).status).toBe(403);
    expect((await Client.join(id, 'Old', undefined, { protocol: 0 })).messages[0]).toEqual({ t: 'refused', code: 'version' });
    expect((await Client.join(id, 'Map', undefined, { mapHash: 'nope' })).messages[0]).toEqual({ t: 'refused', code: 'map' });
    expect(await status(id)).toBe('open');
  });

  it('limits how fast one address can create rooms', async () => {
    const make = () => SELF.fetch(`${ORIGIN}/api/rooms`, { method: 'POST', headers: { Origin: ORIGIN, 'CF-Connecting-IP': '203.0.113.9' } });
    const codes = [];
    for (let i = 0; i < 12; i++) codes.push((await make()).status);
    expect(codes.filter((c) => c === 201)).toHaveLength(10);
    expect(codes.at(-1)).toBe(429);
  });
});
