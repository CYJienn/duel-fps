import { runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { begin, Client, createRoom, inSim, looping, skip, startMatch, status, stubOf, until, winRound } from './helpers.ts';

const stored = (id: string): Promise<any> => runInDurableObject(stubOf(id), (_, state) => state.storage.get('room'));

describe('rounds over the network', () => {
  it('plays to 7, stops the server loop, and starts a rematch from 0 : 0', async () => {
    const id = await createRoom();
    const [a, b] = await startMatch(id);
    const winners = [0, 1, 0, 0, 1, 0, 0, 0, 0] as const;
    for (const [i, seat] of winners.entries()) {
      await winRound(id, a, seat);
      const score = [0, 1].map((s) => winners.slice(0, i + 1).filter((w) => w === s).length);
      expect(a.room()).toMatchObject({ score, round: { number: i + 1, result: { winner: seat } } });
      await skip(id);
      if (i < winners.length - 1) await until(() => a.room()!.phase === 'freeze');
    }
    await until(() => a.room()!.phase === 'ended' && b.room()!.phase === 'ended');
    expect(b.room()).toMatchObject({ score: [7, 2], round: null, end: { winner: 0, reason: 'score' } });
    expect(await looping(id)).toBe(false);

    const { match, seed } = a.room()!;
    a.snapshots = [];
    // Only the owner starts the next one.
    b.send({ t: 'start' });
    await scheduler.wait(100);
    expect(b.room()!.phase).toBe('ended');
    // Nobody is ready any more after a match.
    expect(b.room()!.seats[5]!.ready).toBe(false);
    await begin(a, b);
    await until(() => a.snapshots.length > 0 && a.room()!.phase === 'freeze');
    expect(a.room()).toMatchObject({ score: [0, 0], match: match + 1, end: null, round: { number: 1 } });
    expect(a.room()!.seed).not.toBe(seed);
    expect(a.snapshots[0]!.you).toMatchObject({ hp: 100, slot: 1, life: 0 });
    expect(await looping(id)).toBe(true);
  }, 20_000);

  it('a crash in the middle of a round keeps seats and score, and starts the round over', async () => {
    const id = await createRoom();
    const [a, b] = await startMatch(id);
    await winRound(id, a, 1);
    await skip(id);
    await until(() => a.room()!.phase === 'freeze');
    await skip(id);
    await until(() => a.room()!.phase === 'live');
    await inSim(id, (sim) => Object.assign(sim.players[0]!.state, { hp: 20, x: 0 }));
    await until(() => a.snapshots.at(-1)!.you!.hp === 20);
    // Only what is on disk survives.
    expect((await stored(id)).saved).toMatchObject({ players: null, match: { score: [0, 1], round: 2 } });
    await runInDurableObject(stubOf(id), (_, state) => state.abort('crash')).catch(() => {});
    await until(() => a.closeCode !== null && b.closeCode !== null);
    const [a2, b2] = [await Client.join(id, 'Ann', a.token), await Client.join(id, 'Ben', b.token)];
    await until(() => a2.snapshots.length > 0 && b2.snapshots.length > 0 && a2.room()!.phase === 'freeze');
    expect([a2.seat, b2.seat]).toEqual([0, 5]);
    expect(a2.room()).toMatchObject({ score: [0, 1], round: { number: 2, liveTicks: 4500 } });
    expect(a2.snapshots[0]!.you).toMatchObject({ hp: 100, slot: 1 });
    expect(Math.abs(a2.snapshots[0]!.you!.x)).toBeGreaterThan(15);
  });

  it('a restart with open connections also starts the round over', async () => {
    const id = await createRoom();
    const [a, b] = await startMatch(id);
    await winRound(id, a, 0);
    await skip(id);
    await until(() => a.room()!.phase === 'freeze' && a.room()!.round!.number === 2);
    await runInDurableObject(stubOf(id), async (o) => {
      const room = o as unknown as { stopLoop(): void; sim: null; recover(): Promise<void> };
      room.stopLoop();
      room.sim = null;
      await room.recover();
    });
    [a.snapshots, b.snapshots] = [[], []];
    await until(() => a.snapshots.length > 0 && b.snapshots.length > 0);
    expect(a.room()).toMatchObject({ phase: 'freeze', score: [1, 0], round: { number: 2 } });
    expect(a.messages.some((m) => m.t === 'room' && m.phase === 'paused')).toBe(true);
    expect(a.closeCode).toBeNull();
  });

  it('closing the page during the final result does not change who won', async () => {
    const id = await createRoom();
    const [a, b] = await startMatch(id);
    await inSim(id, (sim) => (sim.match.score = [7, 6]));
    await winRound(id, b, 0);
    a.ws.close();
    await until(() => b.room()!.phase === 'ended');
    expect(b.room()).toMatchObject({ score: [8, 6], end: { winner: 0, reason: 'score' } });
    expect(await looping(id)).toBe(false);
  });

  it('leaving in the middle keeps the score on the end screen, and a new friend can join', async () => {
    const id = await createRoom();
    const [a, b] = await startMatch(id);
    await winRound(id, a, 0);
    a.send({ t: 'leave' });
    await until(() => b.room()!.phase === 'ended');
    expect(b.room()).toMatchObject({ score: [1, 0], end: { winner: 1, reason: 'left' } });
    expect(await status(id)).toBe('open');
    const c = await Client.join(id, 'Cat');
    await until(() => c.room() !== undefined);
    expect([c.seat, c.room()!.owner]).toEqual([0, 5]);
    // The result stays until the next match starts.
    expect(c.room()).toMatchObject({ phase: 'ended', score: [1, 0] });
  });

  it('stops by itself when nobody plays', async () => {
    const id = await createRoom();
    const [a] = await startMatch(id);
    for (let i = 0; i < 3; i++) {
      await until(() => a.room()!.phase === 'freeze' && a.snapshots.at(-1)!.phase === 'freeze');
      await skip(id);
      await until(() => a.room()!.phase === 'live');
      await skip(id);
      await until(() => a.room()!.phase === 'roundEnd');
      expect(a.room()!.round!.result).toMatchObject({ winner: 1, reason: 'time' });
      await skip(id);
    }
    await until(() => a.room()!.phase === 'ended');
    expect(a.room()!.end).toEqual({ winner: null, reason: 'idle' });
    expect(await looping(id)).toBe(false);
  });
});
