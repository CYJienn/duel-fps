import { describe, expect, it } from 'vitest';
import { MONEY, SNIPER, WEAPONS } from '../../src/shared/config.ts';
import { BTN } from '../../src/shared/movement.ts';
import type { FloorMessage, TableMessage } from '../../src/shared/protocol.ts';
import { begin, Client, createRoom, inSim, skip, startMatch, until } from './helpers.ts';

const table = (c: Client): TableMessage | undefined => c.messages.filter((m) => m.t === 'table').at(-1) as TableMessage | undefined;
const floor = (c: Client): FloorMessage | undefined => c.messages.filter((m) => m.t === 'floor').at(-1) as FloorMessage | undefined;

/** Two against two, all people, with one spectator. */
async function teams(query = 'size=2'): Promise<{ id: string; a: Client; b: Client; c: Client; d: Client; e: Client }> {
  const id = await createRoom(query);
  const [a, b, c, d, e] = [await Client.join(id, 'Ann'), await Client.join(id, 'Ben'), await Client.join(id, 'Cat'), await Client.join(id, 'Dan'), await Client.join(id, 'Eve')];
  await until(() => a.room()?.seats.filter(Boolean).length === 5);
  await begin(a, b, c, d, e);
  await until(() => [a, b, c, d, e].every((x) => table(x) !== undefined));
  return { id, a, b, c, d, e };
}

describe('money and the shop over the network', () => {
  it('shows money only to the own team, and never to spectators', async () => {
    const { id, a, b, c, e } = await teams();
    expect([a, b, c, e].map((x) => x.seat)).toEqual([0, 5, 1, 10]);
    await inSim(id, (sim) => void (sim.players[1]!.money = 1234));
    await until(() => table(a)!.money[1] === 1234);
    expect(table(a)!.money).toEqual([MONEY.start, 1234, null, null, null, null, null, null, null, null]);
    expect(table(b)!.money).toEqual([null, null, null, null, null, MONEY.start, MONEY.start, null, null, null]);
    expect(table(e)!.money.every((m) => m === null)).toBe(true);
    // Not in anything else that has been sent either.
    for (const x of [b, e]) expect(JSON.stringify(x.messages)).not.toContain('1234');
    // Kills, deaths and assists are for everybody.
    expect(table(b)!.tally.map((t) => t !== null)).toEqual([true, true, false, false, false, true, true, false, false, false]);
  });

  it('sells on the server: not without money, not twice, and not when it is closed', async () => {
    const id = await createRoom();
    const [a] = await startMatch(id);
    await until(() => table(a)?.shop === true);
    a.send({ t: 'buy', good: 'sniper' });
    a.send({ t: 'buy', good: 'laser' });
    a.send({ t: 'buy', good: 'vest' });
    a.send({ t: 'buy', good: 'vest' });
    await until(() => table(a)!.money[0] === MONEY.start - 650);
    expect(a.snapshots.at(-1)!.you).toMatchObject({ primary: null });
    await until(() => a.snapshots.at(-1)!.you!.armour === 100);
    await inSim(id, (sim) => void (sim.players[0]!.money = 6000));
    a.send({ t: 'buy', good: 'sniper' });
    await until(() => a.snapshots.at(-1)!.you!.primary === SNIPER);
    expect(a.snapshots.at(-1)!.you).toMatchObject({ slot: SNIPER, mags: [5, 13] });
    await until(() => table(a)!.money[0] === 6000 - WEAPONS[SNIPER].price);
    await skip(id);
    await until(() => a.room()?.phase === 'live');
    // Far from the start it is closed.
    await inSim(id, (sim) => void Object.assign(sim.players[0]!.state, { x: 0, z: 0 }));
    await until(() => table(a)!.shop === false);
    await inSim(id, (sim) => void (sim.players[0]!.money = 9000));
    a.send({ t: 'buy', good: 'rifle' });
    await scheduler.wait(150);
    expect(a.snapshots.at(-1)!.you!.primary).toBe(SNIPER);
  });

  it('a gun on the floor is shown to everybody, but before the start only to the own team', async () => {
    const { id, a, b, c, e } = await teams();
    // The others already have something, or they would take it at once.
    await inSim(id, (sim) => sim.seats.forEach((s) => void Object.assign(sim.players[s]!.state, { primary: 0, mags: [7, 13], spare: [11, 39] })));
    a.input(BTN.toss);
    await until(() => floor(c)!.items.length === 1);
    expect(floor(e)!.items).toHaveLength(1);
    expect(floor(b)!.items).toEqual([]);
    await skip(id);
    await until(() => floor(b)!.items.length === 1);
    // What is left in it is found out by whoever takes it.
    expect(Object.keys(floor(b)!.items[0]!).sort()).toEqual(['gun', 'id', 'x', 'y', 'z']);
  });
});

describe('where the attackers start', () => {
  it('is told to the attackers and to spectators, but not to the defenders', async () => {
    const { id, a, b, e } = await teams();
    const real = await inSim(id, (sim) => sim.match.layout);
    expect([a, b, e].map((x) => x.room()!.round!.layout)).toEqual([real, null, real]);
    expect(b.snapshots.at(-1)!.bomb).toBeNull();
    // The number that everybody gets for the spread of the bullets says nothing about it.
    const { seed, secret } = await inSim(id, (sim) => ({ seed: sim.seed, secret: (sim as unknown as { secret: number }).secret }));
    expect(b.room()!.seed).toBe(seed);
    expect(secret).not.toBe(seed);
    expect(JSON.stringify(b.messages)).not.toContain(String(secret));
  });
});

describe('deathmatch over the network', () => {
  it('has no bomb, and nobody is told where the others start', async () => {
    const { a, b, e } = await teams('size=2&mode=deathmatch');
    expect(a.room()!.setup.mode).toBe('deathmatch');
    expect([a, b].map((x) => x.room()!.round!.layout)).toEqual([null, null]);
    for (const x of [a, b, e]) expect(x.snapshots.at(-1)!.bomb).toBeNull();
  });

  it('marks where people have fallen, but no enemy whom our team has not taken down', async () => {
    const { id, a, b, c, e } = await teams('size=2&mode=deathmatch');
    await skip(id);
    await until(() => a.room()?.phase === 'live');
    await inSim(id, (sim) => {
      Object.assign(sim.players[0]!.state, { x: 7.5, z: 0, slot: 2, action: 0, actionTicks: 0 });
      Object.assign(sim.players[5]!.state, { x: 8.7, z: 0, hp: 20 });
    });
    await scheduler.wait(400);
    a.input(BTN.fire, 49152, 0, a.snapshots.at(-1)!.tick * 256);
    await until(() => [a, b, c, e].every((x) => floor(x)!.fallen.length === 1));
    expect(floor(c)!.fallen[0]).toMatchObject({ seat: 5, x: 8.7 });
    expect(table(c)!.tally[0]).toEqual([1, 0, 0]);
    expect(table(a)!.money[0]).toBe(MONEY.start + WEAPONS[2].reward);
    // Cat falls by a grenade of her own. Her team and the spectators see where, the others do not.
    await inSim(id, (sim) => (sim as unknown as { fell: (...a: unknown[]) => void }).fell(1, null, 5, false));
    await until(() => [a, c, e].every((x) => floor(x)!.fallen.length === 2));
    await scheduler.wait(200);
    expect(floor(b)!.fallen.map((f) => f.seat)).toEqual([5]);
  });
});
