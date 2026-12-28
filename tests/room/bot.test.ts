import { evictDurableObject, runDurableObjectAlarm, SELF } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { MAP } from '../../src/shared/map.ts';
import { Client, createRoom, expire, inSim, looping, ORIGIN, skip, status, stubOf, until, winRound } from './helpers.ts';

async function startBotMatch(level: string): Promise<{ id: string; a: Client }> {
  const id = await createRoom(level);
  const a = await Client.join(id, 'Ann');
  a.send({ t: 'ready', value: true });
  await until(() => a.snapshots.length > 0);
  return { id, a };
}

describe('a room with a bot', () => {
  it('needs one player, and is full with one', async () => {
    const id = await createRoom('hard');
    expect(await status(id)).toBe('open');
    const a = await Client.join(id, 'Ann');
    await until(() => a.room() !== undefined);
    expect(a.seat).toBe(0);
    expect(a.room()!.players[1]).toEqual({ name: 'Hard bot', connected: true, ready: true, bot: 'hard' });
    expect(a.room()!.players[0]!.bot).toBeNull();
    expect(await looping(id)).toBe(false);
    expect(await status(id)).toBe('full');
    const b = await Client.join(id, 'Ben');
    expect(b.messages[0]).toEqual({ t: 'refused', code: 'full' });
  });

  it('refuses levels that do not exist', async () => {
    const r = await SELF.fetch(`${ORIGIN}/api/rooms?bot=god`, { method: 'POST', headers: { Origin: ORIGIN } });
    expect(r.status).toBe(400);
  });

  it('changes the level between matches, but not during one', async () => {
    const id = await createRoom('easy');
    const a = await Client.join(id, 'Ann');
    a.send({ t: 'level', level: 'expert' });
    await until(() => a.room()?.players[1]?.bot === 'expert');
    a.send({ t: 'ready', value: true });
    await until(() => a.room()?.phase === 'freeze');
    a.send({ t: 'level', level: 'easy' });
    await until(() => a.snapshots.length > 10);
    expect(a.room()!.players[1]!.name).toBe('Expert bot');
  });

  it('starts at once, and the bot comes out of its spawn', async () => {
    const { id, a } = await startBotMatch('medium');
    expect(await looping(id)).toBe(true);
    await skip(id);
    const home = MAP.spawns[1];
    await until(() => {
      const foe = a.snapshots.at(-1)!.opponent!;
      return Math.hypot(foe.x - home.x, foe.z - home.z) > 3;
    });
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
    expect(await inSim(id, (sim) => sim.players.map((p) => p.bot?.spec.name ?? null))).toEqual([null, 'Medium bot']);
  });

  it('plays again whenever the player wants', async () => {
    const { id, a } = await startBotMatch('easy');
    await inSim(id, (sim) => void (sim.match.score = [6, 2]));
    await winRound(id, a, 0);
    await skip(id);
    await until(() => a.room()?.phase === 'ended');
    expect(a.room()!.score).toEqual([7, 2]);
    expect(await looping(id)).toBe(false);
    expect(a.room()!.players.map((p) => p!.ready)).toEqual([false, true]);
    a.send({ t: 'ready', value: true });
    await until(() => a.room()?.phase === 'freeze');
    expect(a.room()!.match).toBe(2);
  });

  it('stops when the player leaves, and closes', async () => {
    const { id, a } = await startBotMatch('hard');
    a.send({ t: 'leave' });
    await until(() => a.closeCode !== null);
    expect(await looping(id)).toBe(false);
    expect(await status(id)).toBe('open');
    await expire(id, 'room');
    await runDurableObjectAlarm(stubOf(id));
    expect(await status(id)).toBe('expired');
  });
});
