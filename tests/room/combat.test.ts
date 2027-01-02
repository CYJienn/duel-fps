import { runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { packPitch, packYaw } from '../../src/shared/math.ts';
import { BTN } from '../../src/shared/movement.ts';
import type { GameEvent } from '../../src/shared/protocol.ts';
import { HOME } from '../../src/shared/map.ts';
import { freshPlayer } from '../../src/shared/player.ts';
import { Client, createRoom, inSim, startMatch, stubOf, until } from './helpers.ts';

const events = (c: Client): GameEvent[] => c.snapshots.flatMap((s) => s.events);
const EAST = packYaw(-Math.PI / 2);

/** Skips the countdown, hands out rifles and puts both players face to face. */
async function faceOff(id: string): Promise<[Client, Client]> {
  const [a, b] = await startMatch(id);
  await inSim(id, (sim) => {
    sim.match.phaseEndTick = 0;
    sim.players[0]!.state = { ...freshPlayer(HOME.spawns[0]), x: 7.5, z: 0 };
    sim.players[5]!.state = { ...freshPlayer(HOME.spawns[1]), x: 11.7, z: 0 };
  });
  await until(() => a.snapshots.at(-1)!.phase === 'live' && (a.body(5)?.x ?? 0) > 11);
  await scheduler.wait(450);
  return [a, b];
}
const shoot = (c: Client): void => c.input(BTN.fire, EAST, packPitch(-0.08), c.snapshots.at(-1)!.tick * 256);

describe('combat over the network', () => {
  it('decides hits on the server and tells both players', async () => {
    const id = await createRoom();
    const [a, b] = await faceOff(id);
    shoot(a);
    await until(() => events(a).some((e) => e.t === 'hit') && events(b).some((e) => e.t === 'damaged'));
    const hit = events(a).find((e) => e.t === 'hit')!;
    expect(hit).toMatchObject({ armoured: true, kill: false });
    await until(() => b.snapshots.at(-1)!.you!.hp < 100);
    expect(b.snapshots.at(-1)!.you!.hp).toBe(100 - (hit.t === 'hit' ? hit.damage : 0));
    expect(a.snapshots.at(-1)!.you!.mags[0]).toBe(29);
    expect(events(b).filter((e) => e.t === 'shot')).toHaveLength(1);
    // Health of an enemy is nobody's business.
    expect(a.body(5)!.hp).toBe(0);
  });

  it('a kill wins the round, and whoever lived keeps the gun for the next one', async () => {
    const id = await createRoom();
    const [a, b] = await faceOff(id);
    await inSim(id, (sim) => (sim.players[5]!.state.hp = 1));
    shoot(a);
    await until(() => events(b).some((e) => e.t === 'kill'));
    await until(() => a.room()!.phase === 'roundEnd' && b.room()!.phase === 'roundEnd');
    expect(a.room()).toMatchObject({ score: [1, 0], round: { number: 1, result: { winner: 0, reason: 'kill' } } });
    expect(a.body(5)!.alive).toBe(false);
    expect(a.room()!.seats[0]).toMatchObject({ kills: 1, deaths: 0 });
    expect(a.room()!.seats[5]).toMatchObject({ kills: 0, deaths: 1 });
    // The full 7 s after the round.
    await until(() => b.snapshots.at(-1)!.you!.hp === 100, 9000);
    expect(a.snapshots.at(-1)!.you).toMatchObject({ life: 1, slot: 0, primary: 0, helmet: true });
    expect(b.snapshots.at(-1)!.you).toMatchObject({ life: 1, slot: 1, primary: null, helmet: false });
    await until(() => b.room()!.phase === 'freeze');
    expect(b.room()).toMatchObject({ score: [1, 0], round: { number: 2, liveTicks: 4500, result: null } });
  }, 20_000);

  it('keeps health, ammunition, score and time through a reconnect', async () => {
    const id = await createRoom();
    const [a, b] = await faceOff(id);
    await inSim(id, (sim) => {
      Object.assign(sim.players[5]!.state, { hp: 37, armour: 12, slot: 1, mags: [4, 9] });
      sim.match.score = [2, 3];
      sim.match.phaseEndTick = sim.tick + 1200;
    });
    b.ws.close();
    await until(() => a.room()?.phase === 'paused');
    const back = await Client.join(id, 'Ben', b.token);
    await until(() => back.snapshots.length > 0);
    expect(back.snapshots.at(-1)!.you).toMatchObject({ hp: 37, armour: 12, slot: 1, mags: [4, 9] });
    expect(back.room()!.score).toEqual([2, 3]);
    const { liveTicks } = back.room()!.round!;
    expect(liveTicks).toBeGreaterThan(1100);
    expect(liveTicks).toBeLessThanOrEqual(1200);
    expect(back.room()!.seed).toBe(a.room()!.seed);
  });

  it('empties a room left over from an older version of the game', async () => {
    const id = await createRoom();
    const a = await Client.join(id, 'Ann');
    await runInDurableObject(stubOf(id), async (o, state) => {
      const { room } = o as unknown as { room: { protocol: number } };
      room.protocol = 1;
      await state.storage.put('room', room);
      await (o as unknown as { recover(): Promise<void> }).recover();
    });
    await until(() => a.closeCode === 4000);
    expect(a.messages.at(-1)).toEqual({ t: 'refused', code: 'version' });
    expect((await Client.join(id, 'Ann')).seat).toBe(0);
  });
});
