import { evictDurableObject, runDurableObjectAlarm, SELF } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { Client, createRoom, expire, inSim, looping, ORIGIN, skip, status, stubOf, until, winRound } from './helpers.ts';

async function startBotMatch(level: string, size = 1): Promise<{ id: string; a: Client }> {
  const id = await createRoom(`size=${size}&level=${level}`);
  const a = await Client.join(id, 'Ann');
  a.send({ t: 'start' });
  await until(() => a.snapshots.length > 0);
  return { id, a };
}
const levels = (id: string): Promise<(string | null)[]> => inSim(id, (sim) => sim.seats.map((s) => sim.players[s]!.bot?.spec.name ?? null));

describe('a match with bots', () => {
  it('fills every empty place, up to five against five', async () => {
    const { id, a } = await startBotMatch('hard', 5);
    expect(a.seat).toBe(0);
    expect(await levels(id)).toEqual([null, ...Array(9).fill('Hard bot')]);
    const names = a.room()!.seats.slice(0, 10).map((s) => s!.name);
    expect(new Set(names).size).toBe(10);
    // Four team-mates in every message, and no enemy: they are far away behind walls.
    expect(a.snapshots[0]!.bodies.map((b) => b.seat)).toEqual([1, 2, 3, 4]);
    expect(a.snapshots[0]!.alive).toBe(1023);
    // It waits on the floor for whoever comes first.
    expect(a.snapshots.at(-1)!.bomb).toMatchObject({ state: 'dropped', seat: null });
  });

  it('refuses levels, sizes and maps that do not exist', async () => {
    for (const q of ['level=god', 'mode=race', 'size=6', 'size=0', 'map=nowhere']) {
      expect((await SELF.fetch(`${ORIGIN}/api/rooms?${q}`, { method: 'POST', headers: { Origin: ORIGIN } })).status, q).toBe(400);
    }
  });

  it('changes level, size and map between matches, but not during one', async () => {
    const id = await createRoom('size=1&level=easy');
    const a = await Client.join(id, 'Ann');
    const setup = { size: 3, mode: 'deathmatch', map: 'depot', bots: true, level: 'expert' };
    a.send({ t: 'setup', setup });
    await until(() => a.room()?.setup.size === 3);
    a.send({ t: 'start' });
    await until(() => a.room()?.phase === 'freeze');
    a.send({ t: 'setup', setup: { ...setup, level: 'easy' } });
    await until(() => a.snapshots.length > 10);
    expect(a.room()!.setup).toEqual(setup);
    expect(await levels(id)).toEqual([null, ...Array(5).fill('Expert bot')]);
  });

  it('starts at once, and the bot leaves its spawn', async () => {
    const { id } = await startBotMatch('medium');
    expect(await looping(id)).toBe(true);
    await skip(id);
    const at = (): Promise<[number, number]> => inSim(id, (sim) => [sim.players[5]!.state.x, sim.players[5]!.state.z]);
    const home = await at();
    let away = 0;
    for (let i = 0; i < 40 && away < 3; i++) {
      await scheduler.wait(100);
      const now = await at();
      away = Math.hypot(now[0] - home[0], now[1] - home[1]);
    }
    expect(away).toBeGreaterThanOrEqual(3);
  });

  it.each([['', false], [' and a server restart', true]])('waits for a player who lost the connection%s, then goes on', async (_, restart) => {
    const { id, a } = await startBotMatch('medium');
    await skip(id);
    await until(() => a.room()?.phase === 'live');
    a.ws.close();
    await scheduler.wait(200);
    expect(await looping(id)).toBe(false);
    if (restart) await evictDurableObject(stubOf(id), { webSockets: 'close' });
    const back = await Client.join(id, 'Ann', a.token);
    await until(() => back.snapshots.length > 3);
    expect(back.seat).toBe(0);
    expect(await levels(id)).toEqual([null, 'Medium bot']);
  });

  it('plays again whenever the player wants', async () => {
    const { id, a } = await startBotMatch('easy');
    await inSim(id, (sim) => void (sim.match.score = [6, 2]));
    await winRound(id, a, 0);
    await skip(id);
    await until(() => a.room()?.phase === 'ended');
    expect(a.room()).toMatchObject({ score: [7, 2], end: { winner: 0, reason: 'score' } });
    expect(await looping(id)).toBe(false);
    a.send({ t: 'start' });
    await until(() => a.room()?.phase === 'freeze');
    expect(a.room()).toMatchObject({ match: 2, score: [0, 0] });
  });

  it('stops when the player leaves, and closes', async () => {
    const { id, a } = await startBotMatch('hard', 4);
    a.send({ t: 'leave' });
    await until(() => a.closeCode !== null);
    expect(await looping(id)).toBe(false);
    expect(await status(id)).toBe('open');
    await expire(id, 'room');
    await runDurableObjectAlarm(stubOf(id));
    expect(await status(id)).toBe('expired');
  });
});
