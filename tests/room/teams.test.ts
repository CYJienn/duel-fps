import { evictDurableObject, runDurableObjectAlarm } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { DEFAULT_LOOK, usualHair } from '../../src/shared/look.ts';
import { freshPlayer } from '../../src/shared/player.ts';
import { HOME } from '../../src/shared/map.ts';
import { BTN } from '../../src/shared/movement.ts';
import { Client, createRoom, expire, inSim, looping, skip, stubOf, until } from './helpers.ts';

const join = async (id: string, ...names: string[]): Promise<Client[]> => {
  const out: Client[] = [];
  for (const n of names) out.push(await Client.join(id, n));
  await until(() => out.every((c) => c.room()?.seats.filter((s) => s?.connected && !s.bot).length === names.length));
  return out;
};
const names = (c: Client): (string | undefined)[] => c.room()!.seats.map((s) => s?.name);

describe('the lobby', () => {
  it('puts friends into the teams in turn, and lets everybody move', async () => {
    const id = await createRoom('size=2');
    const [a, b, c, d, e] = await join(id, 'Ann', 'Ben', 'Cat', 'Dan', 'Eve') as [Client, Client, Client, Client, Client];
    expect([a, b, c, d, e].map((x) => x.seat)).toEqual([0, 5, 1, 6, 10]);
    // A free place is taken at once.
    c.send({ t: 'sit', seat: 12 });
    await until(() => c.seat === 12);
    e.send({ t: 'sit', seat: 1 });
    await until(() => e.seat === 1);
    expect(names(a)).toEqual(['Ann', 'Eve', undefined, undefined, undefined, 'Ben', 'Dan', undefined, undefined, undefined, undefined, undefined, 'Cat', undefined]);
    // Two people swap when both want it.
    a.send({ t: 'sit', seat: 5 });
    await until(() => b.room()?.seats[0]?.wants === 5);
    expect(a.seat).toBe(0);
    b.send({ t: 'sit', seat: 0 });
    await until(() => a.seat === 5 && b.seat === 0 && a.room()!.seats[5]!.name === 'Ann');
    expect(a.room()!.owner).toBe(5);
    // Places that this size does not have.
    a.send({ t: 'sit', seat: 9 });
    await scheduler.wait(100);
    expect(a.seat).toBe(5);
  });

  it('belongs to its owner, and passes on when they leave', async () => {
    const id = await createRoom('size=1');
    const [a, b, c] = await join(id, 'Ann', 'Ben', 'Cat') as [Client, Client, Client];
    b.send({ t: 'setup', setup: { size: 5, map: 'random' } });
    b.send({ t: 'bot', seat: null, level: 'easy' });
    b.send({ t: 'start' });
    await scheduler.wait(150);
    expect(a.room()).toMatchObject({ phase: 'lobby', owner: 0, setup: { size: 1 } });
    expect(a.room()!.seats.some((x) => x?.bot)).toBe(false);
    a.send({ t: 'leave' });
    await until(() => b.room()?.owner === 5);
    b.send({ t: 'setup', setup: { size: 3, map: 'random' } });
    await until(() => c.room()?.setup.size === 3);
  });

  it('moves people who have no place any more in a smaller match', async () => {
    const id = await createRoom('size=2');
    const [a, b, c] = await join(id, 'Ann', 'Ben', 'Cat') as [Client, Client, Client];
    expect(c.seat).toBe(1);
    a.send({ t: 'setup', setup: { size: 1, map: 'depot' } });
    await until(() => c.seat === 10);
    expect([a.seat, b.seat]).toEqual([0, 5]);
  });

  it('keeps the look that somebody has chosen, and mends nonsense', async () => {
    const id = await createRoom('size=1');
    const a = await Client.join(id, 'Ann', undefined, { look: { body: 'female', skin: 7 } });
    await until(() => a.room() !== undefined);
    expect(a.room()!.seats[0]!.look).toEqual({ ...DEFAULT_LOOK, body: 'female', skin: 7, hair: usualHair('female') });
    const mine = { body: 'female', skin: 1, hair: 9, hairColour: 11, eyes: 4, eyeColour: 7, nose: 2, mouth: 3, shirt: 8, shoes: 4, gun: 9, bands: 6 };
    a.send({ t: 'look', look: mine });
    await until(() => a.room()!.seats[0]!.look.hair === 9);
    expect(a.room()!.seats[0]!.look).toEqual(mine);
    a.send({ t: 'look', look: { body: 'dragon', skin: 99, gun: '4', bands: -1 } });
    await until(() => a.room()!.seats[0]!.look.body === 'male');
    expect(a.room()!.seats[0]!.look).toEqual(DEFAULT_LOOK);
  });

  it('needs somebody in both teams when there are no bots', async () => {
    const id = await createRoom('size=2');
    const [a, b] = await join(id, 'Ann', 'Ben') as [Client, Client];
    b.send({ t: 'sit', seat: 1 });
    await until(() => b.seat === 1);
    a.send({ t: 'start' });
    await scheduler.wait(100);
    expect(a.room()!.phase).toBe('lobby');
    b.send({ t: 'sit', seat: 6 });
    await until(() => b.seat === 6);
    a.send({ t: 'start' });
    await until(() => a.snapshots.length > 0);
    expect(await inSim(id, (sim) => [...sim.seats])).toEqual([0, 6]);
  });
});

describe('a team match', () => {
  const start = async (...people: string[]): Promise<{ id: string; all: Client[] }> => {
    const id = await createRoom('size=2&bots=easy');
    const all = await join(id, ...people);
    all[0]!.send({ t: 'start' });
    await until(() => all.every((c) => c.snapshots.length > 0));
    return { id, all };
  };

  it('goes on with a bot when somebody drops out, who gets the place back', async () => {
    const { id, all: [a, b] } = await start('Ann', 'Ben') as { id: string; all: [Client, Client] };
    b.ws.close();
    await until(() => a.room()?.seats[5]?.connected === false);
    expect(await looping(id)).toBe(true);
    expect(await inSim(id, (sim) => sim.players[5]!.bot !== null)).toBe(true);
    const back = await Client.join(id, 'Ben', b.token);
    expect(back.seat).toBe(5);
    expect(await inSim(id, (sim) => sim.players[5]!.bot)).toBeNull();
  });

  it('gives the place to a bot for good after 30 s, and ends when nobody is left', async () => {
    const { id, all: [a, b] } = await start('Ann', 'Ben') as { id: string; all: [Client, Client] };
    b.ws.close();
    await until(() => a.room()?.seats[5]?.connected === false);
    await expire(id, 'hold');
    await runDurableObjectAlarm(stubOf(id));
    await until(() => a.room()?.seats[5]?.bot === 'easy');
    expect(await looping(id)).toBe(true);
    a.ws.close();
    await scheduler.wait(200);
    expect(await looping(id)).toBe(false);
  });

  it('a newcomer watches first and takes over from a bot in the next round', async () => {
    const { id, all: [a] } = await start('Ann') as { id: string; all: [Client] };
    const b = await Client.join(id, 'Ben');
    expect(b.seat).toBe(10);
    await until(() => b.snapshots.length > 2);
    // Somebody who watches sees all four, and looks through the eyes of one of them.
    expect(b.snapshots.at(-1)!.bodies.map((x) => x.seat)).toEqual([0, 1, 5, 6]);
    expect(b.snapshots.at(-1)!.you).toBeNull();
    b.send({ t: 'watch', seat: 6 });
    await until(() => b.snapshots.at(-1)!.eyes?.seat === 6);
    expect(b.room()!.seats[10]!.wants).toBe(5);
    await skip(id);
    await until(() => a.room()!.phase === 'live');
    expect(b.seat).toBe(10);
    await inSim(id, (sim) => sim.alive(1).forEach((s) => void (sim.players[s]!.state.hp = 0)));
    await until(() => a.room()!.phase === 'roundEnd');
    await skip(id);
    await until(() => b.seat === 5);
    b.snapshots = [];
    await until(() => b.snapshots.length > 1);
    expect(b.snapshots.at(-1)!.you).toMatchObject({ hp: 100 });
    expect(await inSim(id, (sim) => sim.players[5]!.bot)).toBeNull();
  });

  /** Ann leaves her place to a bot and only watches. */
  const onlyWatching = async (): Promise<{ id: string; a: Client }> => {
    const { id, all: [a] } = await start('Ann') as { id: string; all: [Client] };
    a.send({ t: 'sit', seat: 10 });
    await until(() => a.seat === 10);
    expect(await looping(id)).toBe(true);
    return { id, a };
  };

  it('stops when the last one who only watched has gone, and goes on when they come back in time', async () => {
    const { id, a } = await onlyWatching();
    a.ws.close();
    await scheduler.wait(200);
    expect(await looping(id)).toBe(false);
    const back = await Client.join(id, 'Ann', a.token);
    expect(back.seat).toBe(10);
    await until(() => back.snapshots.length > 1);
    expect(await looping(id)).toBe(true);
    back.ws.close();
    await scheduler.wait(200);
    await expire(id, 'hold');
    await runDurableObjectAlarm(stubOf(id));
    const b = await Client.join(id, 'Ben');
    await until(() => b.room()?.phase === 'ended');
  });

  it('stops at once when the last one who only watched leaves', async () => {
    const { id, a } = await onlyWatching();
    a.send({ t: 'leave' });
    await scheduler.wait(200);
    expect(await looping(id)).toBe(false);
  });

  it('waits when one player leaves while the other one is away', async () => {
    const { id, all: [a, b] } = await start('Ann', 'Ben') as { id: string; all: [Client, Client] };
    b.ws.close();
    await until(() => a.room()?.seats[5]?.connected === false);
    a.send({ t: 'leave' });
    await scheduler.wait(200);
    expect(await looping(id)).toBe(false);
    const back = await Client.join(id, 'Ben', b.token);
    await until(() => back.snapshots.length > 1);
    expect(back.snapshots.at(-1)!.you).not.toBeNull();
  });

  it('goes on after a restart of the server when everybody only watches', async () => {
    const { id, a } = await onlyWatching();
    await evictDurableObject(stubOf(id), { webSockets: 'close' });
    const back = await Client.join(id, 'Ann', a.token);
    expect(back.seat).toBe(10);
    await until(() => back.snapshots.length > 1);
    expect(back.room()!.phase).toBe('freeze');
  });

  it('keeps somebody who took an empty place just before a restart of the server', async () => {
    const id = await createRoom('size=2&bots=easy');
    const a = await Client.join(id, 'Ann');
    a.send({ t: 'bot', seat: 1, level: null });
    await until(() => a.room()?.seats[1] === null);
    a.send({ t: 'start' });
    await until(() => a.room()?.phase === 'freeze');
    const b = await Client.join(id, 'Ben');
    b.send({ t: 'sit', seat: 1 });
    await until(() => b.seat === 1);
    expect(await inSim(id, (sim) => [...sim.seats])).toEqual([0, 1, 5, 6]);
    await evictDurableObject(stubOf(id), { webSockets: 'close' });
    const [a2, b2] = [await Client.join(id, 'Ann', a.token), await Client.join(id, 'Ben', b.token)];
    expect([a2.seat, b2.seat]).toEqual([0, 1]);
    await until(() => a2.snapshots.length > 1 && b2.snapshots.length > 1);
    expect(b2.snapshots.at(-1)!.you).toMatchObject({ hp: 100 });
    expect(await inSim(id, (sim) => [...sim.seats])).toEqual([0, 1, 5, 6]);
  });

  it('shows the dead what a living team-mate sees, and nobody what is behind a wall', async () => {
    const { id, all: [a, b] } = await start('Ann', 'Ben') as { id: string; all: [Client, Client] };
    await inSim(id, (sim) => {
      for (const s of sim.seats) sim.players[s]!.bot = null;
      sim.match.phaseEndTick = 0;
      const put = (seat: number, x: number, z: number): void => void Object.assign(sim.players[seat]!.state, freshPlayer(HOME.spawns[0]), { x, z });
      put(0, -16.5, 0);
      put(1, 7.5, 0);
      put(5, 11.7, 0);
      put(6, 16.5, 0);
    });
    await until(() => a.room()?.phase === 'live');
    await scheduler.wait(900);
    // Ann stands in the far room. Her team-mate sees Ben, but her own browser is not told where he is.
    expect(a.snapshots.at(-1)!.bodies.map((x) => x.seat)).toEqual([1]);
    expect(b.snapshots.at(-1)!.bodies.map((x) => x.seat)).toEqual([1, 6]);
    await inSim(id, (sim) => {
      sim.players[0]!.state.hp = 0;
      sim.players[0]!.diedAt = sim.tick - 200;
    });
    await until(() => a.snapshots.at(-1)!.eyes?.seat === 1);
    expect(a.snapshots.at(-1)!.bodies.map((x) => x.seat)).toContain(5);
    // The dead may not choose an enemy.
    a.send({ t: 'watch', seat: 5 });
    a.input(BTN.fire);
    await scheduler.wait(150);
    expect(a.snapshots.at(-1)!.eyes?.seat).toBe(1);
  });
});
