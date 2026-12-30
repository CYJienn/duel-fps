import { evictDurableObject, runDurableObjectAlarm } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { Client, createRoom, expire, looping, startMatch, status, stubOf, until } from './helpers.ts';

describe('server life cycle', () => {
  it('stops the loop when both players close their tabs', async () => {
    const id = await createRoom();
    const [a, b] = await startMatch(id);
    expect(await looping(id)).toBe(true);
    a.ws.close();
    b.ws.close();
    await scheduler.wait(200);
    expect(await looping(id)).toBe(false);
  });

  it('keeps seats and positions through a restart in the middle of a pause', async () => {
    const id = await createRoom();
    const [a, b] = await startMatch(id);
    a.ws.close();
    await until(() => b.room()?.phase === 'paused');
    const { x } = b.snapshots.at(-1)!.you!;
    await evictDurableObject(stubOf(id), { webSockets: 'close' });
    const a2 = await Client.join(id, 'Ann', a.token);
    const b2 = await Client.join(id, 'Ben', b.token);
    expect([a2.seat, b2.seat]).toEqual([0, 5]);
    await until(() => a2.snapshots.length > 0 && b2.snapshots.length > 0);
    expect(b2.snapshots[0]!.you!.x).toBeCloseTo(x, 3);
  });

  it('a waiting lobby can sleep with its sockets open', async () => {
    const id = await createRoom();
    const a = await Client.join(id, 'Ann');
    await evictDurableObject(stubOf(id), { webSockets: 'hibernate' });
    const b = await Client.join(id, 'Ben');
    expect(b.seat).toBe(5);
    await until(() => a.room()?.seats[5]?.name === 'Ben');
    expect(a.closeCode).toBeNull();
  });

  it('unused rooms expire', async () => {
    const id = await createRoom();
    await expire(id, 'room');
    expect(await runDurableObjectAlarm(stubOf(id))).toBe(true);
    expect(await status(id)).toBe('expired');
  });
});
