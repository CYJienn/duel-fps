import { describe, expect, it } from 'vitest';
import { BTN } from '../../src/shared/movement.ts';
import { createRoom, skip, startMatch, until } from './helpers.ts';

describe('match', () => {
  it('moves players only after the countdown, and ignores claimed positions', async () => {
    const id = await createRoom();
    const [a, b] = await startMatch(id);
    const start = a.snapshots[0]!.you!;
    a.input(BTN.forward);
    await until(() => a.snapshots.some((s) => s.ackSeq === 2));
    expect(a.snapshots.at(-1)!.phase).toBe('freeze');
    expect(a.snapshots.at(-1)!.you!.x).toBeCloseTo(start.x, 5);
    await skip(id);
    await until(() => a.snapshots.at(-1)!.phase === 'live');
    for (let i = 0; i < 10; i++) {
      a.input(BTN.forward, 0);
      await scheduler.wait(33);
    }
    await until(() => a.snapshots.at(-1)!.ackSeq >= 20);
    const me = a.snapshots.at(-1)!;
    expect(me.you!.z).toBeLessThan(start.z - 0.3);
    expect(me.ping?.stamp).toBe(7);
    // Ben is behind three walls, so his browser is told nothing about it.
    expect(b.body(0)).toBeUndefined();
    expect(b.snapshots.at(-1)!.alive).toBe(1 | (1 << 5));
  });

  it('survives garbage without disconnecting anyone', async () => {
    const id = await createRoom();
    const [a] = await startMatch(id);
    for (const junk of ['{', '{"t":"win"}', 'x'.repeat(5000), new ArrayBuffer(3), new Uint8Array(200).fill(255).buffer, new ArrayBuffer(100_000)]) {
      a.ws.send(junk);
    }
    const n = a.snapshots.length;
    await until(() => a.snapshots.length > n + 5);
    expect(a.closeCode).toBeNull();
  });
});
