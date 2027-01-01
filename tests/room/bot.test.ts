import { evictDurableObject, runDurableObjectAlarm, SELF } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { begin, Client, createRoom, expire, inSim, looping, ORIGIN, skip, status, stubOf, until, winRound } from './helpers.ts';

async function startBotMatch(level: string, size = 1): Promise<{ id: string; a: Client }> {
  const id = await createRoom(`size=${size}&bots=${level}`);
  const a = await Client.join(id, 'Ann');
  a.send({ t: 'start' });
  await until(() => a.snapshots.length > 0);
  return { id, a };
}
const levels = (id: string): Promise<(string | null)[]> => inSim(id, (sim) => sim.seats.map((s) => sim.players[s]!.bot?.spec.name ?? null));

describe('a match with bots', () => {
  it('can take every place, up to five against five', async () => {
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
    for (const q of ['bots=god', 'bots=1', 'mode=race', 'size=6', 'size=0', 'map=nowhere', 'length=9', 'first=2', 'first=me']) {
      expect((await SELF.fetch(`${ORIGIN}/api/rooms?${q}`, { method: 'POST', headers: { Origin: ORIGIN } })).status, q).toBe(400);
    }
  });

  const bots = (c: Client): (string | null)[] => c.room()!.seats.slice(0, 10).map((s) => (s?.gone ? 'gone' : s ? (s.bot ?? s.name) : null));

  it('places without a person stay empty until the owner puts a bot there, each as good as they want', async () => {
    const id = await createRoom('size=3');
    const [a, b] = [await Client.join(id, 'Ann'), await Client.join(id, 'Ben')];
    await until(() => a.room()?.seats[5]?.name === 'Ben');
    expect(bots(a)).toEqual(['Ann', null, null, null, null, 'Ben', null, null, null, null]);
    a.send({ t: 'bot', seat: 6, level: 'expert' });
    a.send({ t: 'bot', seat: 1, level: 'easy' });
    // Not on a person, not on a place that this size does not have, not among the spectators, and nothing that does not exist.
    for (const [seat, level] of [[5, 'easy'], [0, 'easy'], [4, 'easy'], [11, 'easy'], [2, 'god'], [99, 'easy']]) a.send({ t: 'bot', seat, level });
    b.send({ t: 'bot', seat: 7, level: 'hard' });
    await until(() => a.room()?.seats[1]?.bot === 'easy');
    await scheduler.wait(100);
    expect(bots(a)).toEqual(['Ann', 'easy', null, null, null, 'Ben', 'expert', null, null, null]);
    a.send({ t: 'bot', seat: 1, level: 'medium' });
    await until(() => a.room()?.seats[1]?.bot === 'medium');
    await begin(a, b);
    await until(() => a.snapshots.length > 0);
    expect(await inSim(id, (sim) => [...sim.seats])).toEqual([0, 1, 5, 6]);
    expect(await levels(id)).toEqual([null, 'Medium bot', null, 'Expert bot']);
    // Nothing of this can be changed while a match runs.
    a.send({ t: 'bot', seat: null, level: 'easy' });
    a.send({ t: 'bot', seat: 6, level: null });
    a.send({ t: 'setup', setup: { size: 5, mode: 'classic', map: 'depot' } });
    await scheduler.wait(150);
    expect(a.room()!.setup.size).toBe(3);
    expect(bots(a)).toEqual(['Ann', 'medium', null, null, null, 'Ben', 'expert', null, null, null]);
  });

  it('fills all empty places at once, and takes all bots away again', async () => {
    const id = await createRoom('size=2');
    const a = await Client.join(id, 'Ann');
    a.send({ t: 'bot', seat: 6, level: 'expert' });
    a.send({ t: 'bot', seat: null, level: 'hard' });
    await until(() => a.room()?.seats[5]?.bot === 'hard');
    // The one who was there stays as they are.
    expect(bots(a).filter(Boolean)).toEqual(['Ann', 'hard', 'hard', 'expert']);
    // A friend comes before a bot, but takes an empty place first.
    a.send({ t: 'bot', seat: 1, level: null });
    await until(() => a.room()?.seats[1] === null);
    const b = await Client.join(id, 'Ben');
    expect(b.seat).toBe(1);
    const c = await Client.join(id, 'Cat');
    expect(c.seat).toBe(5);
    // In a smaller match people keep a place, and bots make room for them.
    a.send({ t: 'setup', setup: { size: 1, mode: 'classic', map: 'depot' } });
    await until(() => a.room()?.setup.size === 1);
    expect(bots(a).filter(Boolean)).toEqual(['Ann', 'Cat']);
    a.send({ t: 'setup', setup: { size: 3, mode: 'classic', map: 'depot' } });
    a.send({ t: 'bot', seat: null, level: 'easy' });
    await until(() => bots(a).filter((x) => x === 'easy').length === 4);
    a.send({ t: 'bot', seat: null, level: null });
    await until(() => bots(a).filter(Boolean).length === 2);
    // Without anybody on the other side nothing starts.
    c.send({ t: 'sit', seat: 1 });
    await until(() => c.seat === 1);
    a.send({ t: 'start' });
    await scheduler.wait(100);
    expect(a.room()!.phase).toBe('lobby');
  });

  it('a bot finishes the match for somebody who leaves, and then the place is empty again', async () => {
    const id = await createRoom('size=2');
    const [a, b] = [await Client.join(id, 'Ann'), await Client.join(id, 'Ben')];
    a.send({ t: 'bot', seat: 6, level: 'hard' });
    await begin(a, b);
    await until(() => a.snapshots.length > 0);
    b.send({ t: 'leave' });
    await until(() => a.room()?.seats[5]?.gone === true);
    // As good as the others.
    expect(await levels(id)).toEqual([null, 'Hard bot', 'Hard bot']);
    await inSim(id, (sim) => void (sim.match.score = [6, 2]));
    await winRound(id, a, 0);
    await skip(id);
    await until(() => a.room()?.phase === 'ended');
    // Its row stays in the result, but the place is free for the next friend.
    expect(bots(a)).toEqual(['Ann', null, null, null, null, 'gone', 'hard', null, null, null]);
    const c = await Client.join(id, 'Cat');
    expect(c.seat).toBe(5);
    c.send({ t: 'leave' });
    await until(() => a.room()?.seats[5] === null);
    a.send({ t: 'start' });
    await until(() => a.room()?.phase === 'freeze');
    expect(await levels(id)).toEqual([null, 'Hard bot']);
  });

  it('a friend who comes late gets an empty place at the start of the next round', async () => {
    const id = await createRoom('size=2&mode=deathmatch&map=depot');
    const a = await Client.join(id, 'Ann');
    a.send({ t: 'bot', seat: 5, level: 'easy' });
    a.send({ t: 'start' });
    await until(() => a.snapshots.length > 0);
    await inSim(id, (sim) => void (sim.players[5]!.money = 5000));
    const b = await Client.join(id, 'Ben');
    expect([b.seat, b.room()!.seats[10]!.wants]).toEqual([10, 6]);
    await skip(id);
    await until(() => a.room()?.phase === 'live');
    expect(await inSim(id, (sim) => [...sim.seats])).toEqual([0, 5]);
    await inSim(id, (sim) => void (sim.players[5]!.state.hp = 0));
    await until(() => a.room()?.phase === 'roundEnd');
    await skip(id);
    await until(() => b.seat === 6);
    expect(await inSim(id, (sim) => [...sim.seats])).toEqual([0, 5, 6]);
    b.snapshots = [];
    await until(() => b.snapshots.length > 1);
    expect(b.snapshots.at(-1)!.you).toMatchObject({ hp: 100, primary: null });
    // About as much money as the rest of the team, and the bot stays where it was.
    expect(await inSim(id, (sim) => sim.players[6]!.money)).toBeGreaterThan(5000);
    expect(await levels(id)).toEqual([null, 'Easy bot', null]);
    await skip(id);
    await until(() => a.room()?.phase === 'live');
    // And they really play: the round needs both of them down.
    await inSim(id, (sim) => void (sim.players[5]!.state.hp = 0));
    await scheduler.wait(100);
    expect(a.room()!.phase).toBe('live');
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
