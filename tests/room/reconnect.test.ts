import { runDurableObjectAlarm } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { BTN } from '../../src/shared/movement.ts';
import { begin, Client, createRoom, expire, looping, skip, startMatch, status, stubOf, until } from './helpers.ts';

describe('reconnect', () => {
  it('a refresh pauses the match, then returns the same seat, view and position', async () => {
    const id = await createRoom();
    const [a, b] = await startMatch(id);
    const { z } = a.snapshots[0]!.you!;
    await skip(id);
    await until(() => a.snapshots.at(-1)!.phase === 'live');
    for (let i = 0; i < 10; i++) {
      a.input(BTN.forward, 1000);
      await scheduler.wait(33);
    }
    await until(() => a.snapshots.at(-1)!.ackSeq >= 20);
    a.ws.close();
    await until(() => b.room()?.phase === 'paused');
    expect(await looping(id)).toBe(false);
    expect(b.room()!.seats[0]!.holdMs).toBeGreaterThan(29_000);

    // Nobody else gets the place meanwhile.
    expect((await Client.join(id, 'Cat')).seat).toBe(10);

    const again = await Client.join(id, 'Ann', a.token);
    expect(again.seat).toBe(0);
    expect(again.view).toMatchObject({ yaw: 1000, life: 0 });
    await until(() => again.snapshots.length > 0);
    expect(again.snapshots[0]!.phase).toBe('freeze');
    expect(again.snapshots[0]!.you!.z).toBeLessThan(z - 0.2);
    expect(await looping(id)).toBe(true);
  });

  it('opening the same seat in a second tab replaces the first', async () => {
    const id = await createRoom();
    const a = await Client.join(id, 'Ann');
    const a2 = await Client.join(id, 'Ann', a.token);
    expect(a2.seat).toBe(0);
    await until(() => a.closeCode === 4001 && a2.room() !== undefined);
    expect(a2.room()!.seats[0]!.connected).toBe(true);
  });

  it('forfeits after the hold time, and the room can be used again', async () => {
    const id = await createRoom();
    const [a, b] = await startMatch(id);
    a.ws.close();
    await until(() => b.room()?.phase === 'paused');
    await expire(id, 'hold');
    expect(await runDurableObjectAlarm(stubOf(id))).toBe(true);
    await until(() => b.room()?.phase === 'ended');
    expect(b.room()!.end).toEqual({ winner: 1, reason: 'forfeit' });
    expect(await status(id)).toBe('open');
    const c = await Client.join(id, 'Cat');
    expect(c.seat).toBe(0);
    // The room now belongs to the one who stayed.
    c.send({ t: 'start' });
    await scheduler.wait(100);
    expect(b.room()!.phase).toBe('ended');
    await begin(b, c);
    await until(() => c.snapshots.length > 0);
    expect(await looping(id)).toBe(true);
  });

  it('leaving on purpose ends the match at once', async () => {
    const id = await createRoom();
    const [a, b] = await startMatch(id);
    a.send({ t: 'leave' });
    await until(() => b.room()?.phase === 'ended');
    expect(b.room()!.end).toEqual({ winner: 1, reason: 'left' });
    expect(await looping(id)).toBe(false);
  });
});
