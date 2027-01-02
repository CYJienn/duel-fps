import { describe, expect, it } from 'vitest';
import { Flights } from '../../src/client/net/flights.ts';
import { throwPose } from '../../src/client/render/reload.ts';
import { Simulation } from '../../src/server/simulation.ts';
import { BLAST, BLIND, FLASHBANG, GRENADE, KNIFE, MONEY, PISTOL, RIFLE, THROW, TICK_RATE, WEAPONS, type Mode, type TeamSize, type ThrownSlot } from '../../src/shared/config.ts';
import { blastFor } from '../../src/shared/damage.ts';
import { blindMs, flightOf, landing, startOf, stepFlight, whiteness } from '../../src/shared/grenade.ts';
import { HOME, MAP_IDS, MAPS, type GameMap, type Solid, type Vec3 } from '../../src/shared/map.ts';
import { packPitch, packYaw } from '../../src/shared/math.ts';
import { BTN } from '../../src/shared/movement.ts';
import { navOf } from '../../src/shared/nav.ts';
import { freshPlayer, NOTHING, stepPlayer, type PlayerState } from '../../src/shared/player.ts';
import type { GameEvent } from '../../src/shared/protocol.ts';
import { shotRandom } from '../../src/shared/rng.ts';
import { mostOf } from '../../src/shared/shop.ts';
import { ACTION, fuseTicks, isBurning, isThrow, throwFrom, type Throw } from '../../src/shared/weapons.ts';

const RAD = Math.PI / 180;
const EAST = -Math.PI / 2;
const FLOOR: Solid = { id: 'floor', mat: 'floor', min: [-60, -1, -60], max: [60, 0, 60] };
const box = (min: Vec3, max: Vec3): Solid => ({ id: 'box', mat: 'cover', min, max });
/** A wide floor with nothing on it but these. */
const field = (...solids: Solid[]): GameMap => ({ ...HOME, solids: [FLOOR, ...solids], bounds: [-60, -60, 60, 60] });

/** A match on an empty floor. Everybody stands where the test puts them. */
function match(size: TeamSize = 2, map: GameMap = field(), mode: Mode = 'deathmatch') {
  const sim = new Simulation({ seed: 5, map, size, mode });
  while (sim.match.phase !== 'live') sim.step();
  sim.seats.forEach((s, i) => put(s, -40 + i * 6, 40));
  function put(seat: number, x: number, z: number, yaw = 0): void {
    Object.assign(sim.players[seat]!.state, { x, y: 0, z, vx: 0, vz: 0 });
    sim.players[seat]!.yaw = packYaw(yaw);
  }
  const events = new Map<number, GameEvent[]>(sim.seats.map((s) => [s, []]));
  /** Steps with buttons for one player, and collects what everybody was told. */
  const run = (ticks: number, seat = 0, buttons = 0, yaw = 0, pitch = 0): void => {
    for (let i = 0; i < ticks; i++) {
      const { queue } = sim.players[seat]!;
      queue.push([{ seq: queue.ackSeq + 1, buttons, yaw: packYaw(yaw), pitch: packPitch(pitch), viewTime: sim.tick * 256 }]);
      sim.step();
      for (const s of sim.seats) {
        events.get(s)!.push(...sim.players[s]!.events);
        sim.players[s]!.events = [];
      }
    }
  };
  /** Lets a grenade go off here at once. */
  const bang = (slot: ThrownSlot, at: Vec3, yaw = 0): void => {
    sim.grenades.push({ ...flightOf(slot, at, [0, 0, 0], 1, true), id: 200, seat: 0, told: new Set() });
    run(1, 0, 0, yaw);
  };
  const give = (seat: number, pouch: [number, number]): void => void Object.assign(sim.players[seat]!.state, { pouch });
  const of = <T extends GameEvent['t']>(seat: number, t: T) => events.get(seat)!.filter((e): e is Extract<GameEvent, { t: T }> => e.t === t);
  return { sim, put, run, bang, give, of, hp: (s: number) => sim.players[s]!.state.hp };
}

describe('throwing', () => {
  const me = (pouch: [number, number] = [1, 2]): PlayerState => ({ ...freshPlayer(HOME.spawns[0], { ...NOTHING, primary: RIFLE, pouch }), x: 4.6, z: 0 });
  /** Steps until a grenade leaves the hand, or for this long. */
  const press = (p: PlayerState, buttons: number, ticks: number): Throw | null => {
    for (let i = 0; i < ticks; i++) {
      const shot = stepPlayer(HOME, p, buttons, packYaw(EAST), 0, 1, 0);
      if (shot && isThrow(shot)) return shot;
    }
    return null;
  };

  it('comes out with its own key, flies when the button is let go, and is gone', () => {
    const p = me();
    press(p, BTN.slot4, 1);
    expect(p.slot).toBe(GRENADE);
    press(p, 0, 40);
    // As long as the button is held it stays in the hand, and the fuse burns.
    expect(press(p, BTN.fire, 120)).toBe(null);
    expect(p).toMatchObject({ action: ACTION.pin, pouch: [1, 2] });
    const shot = press(p, 0, 1)!;
    expect(shot).toMatchObject({ slot: GRENADE, burnt: false });
    const pin = Math.round((THROW.pinMs / 1000) * TICK_RATE);
    expect(shot.left).toBe(fuseTicks(GRENADE) - (120 - pin));
    expect(Math.hypot(...shot.vel)).toBeCloseTo(THROW.speed, 1);
    expect(p.pouch).toEqual([0, 2]);
    // The hand is empty for a moment and then takes the rifle again.
    press(p, 0, 60);
    expect(p).toMatchObject({ slot: RIFLE, action: ACTION.none });
    press(p, BTN.slot4, 5);
    expect(p.slot).toBe(RIFLE);
  });

  it('a short click is enough, and the aim button throws gently', () => {
    const p = me();
    press(p, BTN.slot5, 1);
    press(p, 0, 40);
    press(p, BTN.fire, 1);
    const hard = press(p, 0, 30)!;
    expect(hard.slot).toBe(FLASHBANG);
    // The second one of the same kind comes into the hand by itself.
    press(p, 0, 60);
    expect(p).toMatchObject({ slot: FLASHBANG, pouch: [1, 1] });
    press(p, BTN.aim, 1);
    const soft = press(p, 0, 30)!;
    const way = (s: Throw): number => landing(field(), startOf(field(), { ...s, origin: [0, 1.63, 0] }))[0];
    expect(way(soft)).toBeGreaterThan(2);
    expect(way(soft)).toBeLessThan(way(hard) / 2);
    expect(p.pouch).toEqual([1, 0]);
  });

  it('a short click burns next to nothing of the fuse', () => {
    const p = me();
    press(p, BTN.slot4, 1);
    press(p, 0, 40);
    press(p, BTN.fire, 1);
    expect(isBurning(p)).toBe(false);
    expect(press(p, 0, 30)!.left).toBe(fuseTicks(GRENADE));
  });

  it('another weapon only helps as long as the pin is in', () => {
    const p = me();
    press(p, BTN.slot4, 1);
    press(p, 0, 40);
    press(p, BTN.fire, 8);
    expect(press(p, BTN.fire | BTN.slot2, 1)).toBe(null);
    expect(press(p, 0, 60)).toBe(null);
    expect(p).toMatchObject({ slot: PISTOL, pouch: [1, 2] });
    // Once it is out there is no way back.
    press(p, BTN.slot4, 1);
    press(p, 0, 40);
    press(p, BTN.fire, 30);
    expect(press(p, BTN.fire | BTN.slot2, 1)).toBe(null);
    expect(p).toMatchObject({ slot: GRENADE, action: ACTION.pin });
    expect(press(p, BTN.slot2, 1)).toMatchObject({ slot: GRENADE });
  });

  it('goes off in the hand of whoever holds it too long', () => {
    for (const slot of [GRENADE, FLASHBANG] as const) {
      const t = match();
      t.put(0, 0, 0, EAST);
      t.put(1, 1.5, 0, EAST);
      t.put(5, 3, 0, -EAST);
      t.give(0, [1, 1]);
      Object.assign(t.sim.players[0]!.state, { armour: 100, helmet: true });
      t.run(1, 0, slot === GRENADE ? BTN.slot4 : BTN.slot5, EAST);
      t.run(40, 0, 0, EAST);
      t.run(fuseTicks(slot) + 12, 0, BTN.fire, EAST);
      expect([t.hp(0), t.of(0, 'burst').length]).toEqual([100, 0]);
      t.run(6, 0, BTN.fire, EAST);
      expect(t.of(0, 'burst').length).toBe(1);
      const { x, z } = t.of(0, 'burst')[0]!;
      expect(Math.hypot(x, z)).toBeLessThan(0.4);
      if (slot === GRENADE) {
        expect([t.hp(0), t.hp(1)]).toEqual([0, 100]);
        expect(t.hp(5)).toBeLessThan(60);
        expect(t.of(1, 'kill')).toMatchObject([{ seat: null, victim: 0 }]);
      } else {
        expect(t.of(0, 'blinded')[0]!.ms).toBe(BLIND.mostMs);
        expect(t.hp(0)).toBe(100);
      }
      expect(t.sim.players[0]!.state.pouch[slot === GRENADE ? 0 : 1]).toBe(0);
    }
  });

  it('carries on without a gun, and never throws before the start', () => {
    const p = { ...freshPlayer(HOME.spawns[0], { ...NOTHING, pouch: [1, 0] }), mags: [0, 0] as [number, number], spare: [0, 0] as [number, number] };
    press(p, BTN.slot4, 1);
    press(p, 0, 40);
    press(p, BTN.fire, 20);
    expect(press(p, 0, 1)).not.toBe(null);
    press(p, 0, 60);
    expect(p.slot).toBe(KNIFE);

    const sim = new Simulation({ seed: 1, map: HOME, size: 1 });
    sim.players[0]!.state.pouch = [1, 0];
    const step = (buttons: number): void => {
      const { queue } = sim.players[0]!;
      queue.push([{ seq: queue.ackSeq + 1, buttons, yaw: 0, pitch: 0, viewTime: sim.tick * 256 }]);
      sim.step();
    };
    step(BTN.slot4);
    for (let i = 0; i < 90; i++) step(i % 30 < 20 ? BTN.fire : 0);
    expect(sim.match.phase).toBe('freeze');
    expect(sim.players[0]!.state).toMatchObject({ slot: GRENADE, pouch: [1, 0] });
    expect(sim.grenades).toEqual([]);
  });

  it('a short break in the connection does not throw what is in the hand, and the fuse waits', () => {
    const t = match();
    t.give(0, [1, 0]);
    t.run(1, 0, BTN.slot4);
    t.run(40);
    t.run(30, 0, BTN.fire);
    const { actionTicks } = t.sim.players[0]!.state;
    for (let i = 0; i < 240; i++) t.sim.step();
    expect(t.sim.grenades.length).toBe(0);
    expect(t.sim.players[0]!.state).toMatchObject({ pouch: [1, 0], actionTicks });
  });

  it('the hands go back, and forward with the throw', () => {
    expect(throwPose(-1, 1e9)).toEqual({ back: 0, ahead: 0, pull: 0 });
    expect(throwPose(400, 1e9)).toMatchObject({ back: 1, ahead: 0, pull: 0 });
    expect(throwPose(95, 1e9).pull).toBeGreaterThan(0.9);
    expect(throwPose(-1, 100)).toMatchObject({ back: 0, ahead: 1 });
  });
});

describe('flight', () => {
  it('bounces off a wall, loses speed and comes to rest on the floor', () => {
    const map = field(box([5, 0, -5], [6, 4, 5]));
    const f = flightOf(GRENADE, [0, 1.6, 0], [12, 3, 0], fuseTicks(GRENADE));
    let [far, hits] = [0, 0];
    while (f.left > 0) {
      if (stepFlight(map, f) > 0) hits++;
      far = Math.max(far, f.x);
    }
    expect(far).toBeLessThanOrEqual(5);
    expect(far).toBeGreaterThan(4.9);
    expect(hits).toBeGreaterThanOrEqual(2);
    expect(f.x).toBeLessThan(4.5);
    expect(f.y).toBeCloseTo(THROW.radiusM, 1);
  });

  it('never ends in a wall, below the floor or outside, on any map', () => {
    for (const id of MAP_IDS) {
      const map = MAPS[id];
      const random = shotRandom(9, 1, 1);
      const cells = navOf(map).reachable();
      const [west, north, east, south] = map.bounds;
      for (let n = 0; n < 160; n++) {
        const p = cells[Math.floor(random() * cells.length)]!;
        const { dir, vel } = throwFrom({ vx: 0, vz: 0 }, random() * 7, (random() - 0.4) * 2.4, random() < 0.3);
        const slot = random() < 0.5 ? GRENADE : FLASHBANG;
        const f = startOf(map, { slot, origin: [p[0], p[1] + 1.63, p[2]], dir, vel, left: fuseTicks(slot) });
        while (f.left > 0) stepFlight(map, f);
        const where = `${id}: ${[f.x, f.y, f.z].map((v) => v.toFixed(2)).join(', ')}`;
        expect(f.x > west && f.x < east && f.z > north && f.z < south && f.y > -0.5, where).toBe(true);
        for (const s of map.solids) {
          if (s.ramp) continue;
          const deep = Math.min(f.x - s.min[0], s.max[0] - f.x, f.y - s.min[1], s.max[1] - f.y, f.z - s.min[2], s.max[2] - f.z);
          expect(deep, `${where} in ${s.id}`).toBeLessThan(0.02);
        }
      }
    }
  });

  it('looks the same on every screen as on the server, also when somebody hears of it late', () => {
    const map = MAPS.depot;
    const { dir, vel } = throwFrom({ vx: 3, vz: -2 }, 2, 0.3, false);
    const from = navOf(map).reachable()[300]!;
    const server = startOf(map, { slot: GRENADE, origin: [from[0], from[1] + 1.63, from[2]], dir, vel, left: 100 });
    const [own, other] = [new Flights(), new Flights()];
    own.own(0, { ...server });
    const quiet = (): void => undefined;
    for (let i = 0; i < 20; i++) stepFlight(map, server);
    for (let i = 0; i < 26; i++) own.step(map, quiet);
    const news = { t: 'thrown', id: 4, seat: 0, slot: GRENADE, left: server.left, at: [server.x, server.y, server.z], vel: [server.vx, server.vy, server.vz] } as const;
    own.add(map, news, true);
    other.add(map, { ...news, at: [...news.at], vel: [...news.vel] }, false);
    expect(own.list.length).toBe(1);
    for (let i = 0; i < 30; i++) stepFlight(map, server);
    for (let i = 0; i < 24; i++) own.step(map, quiet);
    for (let i = 0; i < 30; i++) other.step(map, quiet);
    for (const { f } of [own.list[0]!, other.list[0]!]) expect(Math.hypot(f.x - server.x, f.y - server.y, f.z - server.z)).toBeLessThan(0.03);
    own.burst(4, 0, GRENADE);
    expect(own.list).toEqual([]);
  });
});

describe('the blast', () => {
  it('is a small circle as in CS:GO: never deadly for somebody with full health, and weaker with every step', () => {
    const bare = Array.from({ length: BLAST.reachM + 1 }, (_, d) => blastFor(d, 0).hp);
    expect(bare[0]).toBe(98);
    bare.slice(1).forEach((hp, i) => expect(hp).toBeLessThan(bare[i]!));
    expect(bare.at(-1)).toBe(0);
    expect(blastFor(0, 100).hp).toBe(57);
    // Close to it a second one kills, with armour too. Seven metres away there is hardly anything left.
    expect(blastFor(2, 0).hp).toBeGreaterThan(70);
    expect(blastFor(1, 100).hp + blastFor(1, 100 - blastFor(1, 100).armour).hp).toBeGreaterThanOrEqual(100);
    expect(blastFor(5, 0).hp).toBeLessThan(30);
    expect(blastFor(7, 0).hp).toBeLessThan(8);
    expect(blastFor(BLAST.reachM, 100)).toEqual({ hp: 0, armour: 0, armoured: false });
  });

  it('hurts enemies and whoever threw it, but no team-mates, and pays for a kill', () => {
    const t = match();
    t.put(0, 0, 0);
    t.put(1, 1, 1.5);
    t.put(5, 2, 0);
    t.sim.players[5]!.state.hp = 30;
    const { money } = t.sim.players[0]!;
    t.bang(GRENADE, [1, 0.06, 0]);
    expect(t.hp(1)).toBe(100);
    expect(t.hp(5)).toBe(0);
    expect(t.hp(0)).toBeLessThan(40);
    expect(t.hp(0)).toBeGreaterThan(0);
    expect(t.sim.players[0]!.tally).toMatchObject({ kills: 1, deaths: 0 });
    expect(t.sim.players[0]!.money).toBe(money + WEAPONS[GRENADE].reward);
    expect(t.of(0, 'hit')).toMatchObject([{ blast: true, kill: true }]);
    expect(t.of(6, 'kill')).toEqual([{ t: 'kill', seat: 0, victim: 5, weapon: GRENADE, headshot: false, helpers: [], streak: 1 }]);
    // The red mark points at the grenade, not at the thrower.
    expect(t.of(0, 'damaged').length).toBe(1);
  });

  it('whoever kills only themselves gets nothing for it', () => {
    const t = match();
    t.put(0, 0, 0);
    t.sim.players[0]!.state.hp = 20;
    const { money } = t.sim.players[0]!;
    t.bang(GRENADE, [0.5, 0.06, 0]);
    expect(t.hp(0)).toBe(0);
    expect(t.sim.players[0]).toMatchObject({ money, tally: { kills: 0, deaths: 1 } });
    expect(t.of(1, 'kill')).toEqual([{ t: 'kill', seat: null, victim: 0, weapon: GRENADE, headshot: false, helpers: [], streak: 0 }]);
  });

  it('is stopped by a wall, but not by a low box', () => {
    for (const [height, hurt] of [[3, false], [0.8, true]] as const) {
      const t = match(2, field(box([1, 0, -4], [1.3, height, 4])));
      t.put(5, 2, 0);
      t.bang(GRENADE, [0, 0.06, 0]);
      expect(t.hp(5) < 100, `${height} m`).toBe(hurt);
    }
  });

  it('still hurts and blinds after the round is decided, but the score stays', () => {
    const t = match(2);
    t.put(0, 0, 0);
    t.put(5, 2, 0);
    t.put(6, 30, 30);
    t.sim.players[5]!.state.hp = 30;
    t.sim.match.phaseEndTick = t.sim.tick + 1;
    t.run(1);
    expect(t.sim.match).toMatchObject({ phase: 'roundEnd', score: [1, 0], result: { winner: 0, reason: 'time' } });
    t.bang(FLASHBANG, [4, 0.5, 0], EAST);
    expect(t.of(0, 'blinded').length).toBe(1);
    t.bang(GRENADE, [1.5, 0.06, 0]);
    expect(t.hp(5)).toBe(0);
    expect(t.hp(0)).toBeLessThan(100);
    expect(t.sim.players[0]!.tally.kills).toBe(1);
    expect(t.sim.match).toMatchObject({ phase: 'roundEnd', score: [1, 0], result: { winner: 0, reason: 'time' } });
  });
});

describe('the flash', () => {
  const eye: Vec3 = [0, 1.63, 0];
  it('blinds whoever looks at it from close by the longest', () => {
    const at: Vec3 = [5, 0.5, 0];
    const looking = blindMs([], eye, EAST, 0, at);
    const beside = blindMs([], eye, EAST + 80 * RAD, 0, at);
    const away = blindMs([], eye, EAST + Math.PI, 0, at);
    expect(looking).toBe(BLIND.mostMs);
    expect(beside).toBeLessThan(looking);
    expect(away).toBeLessThan(beside);
    expect(away).toBeLessThan(BLIND.mostMs * 0.2);
    expect(blindMs([], eye, EAST, 0, [36, 0.5, 0])).toBeLessThan(looking * 0.7);
    expect(blindMs([], eye, EAST, 0, [BLIND.farM + 1, 0.5, 0])).toBe(0);
    expect(blindMs([box([2, 0, -3], [2.2, 3, 3])], eye, EAST, 0, at)).toBe(0);
  });

  it('is white at first and then comes back', () => {
    expect([3800, 3000, 2300].map((left) => whiteness(left, 3800))).toEqual([1, 1, 1]);
    const back = [2000, 1500, 1000, 500, 0].map((left) => whiteness(left, 3800));
    expect(back).toEqual([...back].sort((a, b) => b - a));
    expect(back.at(-1)).toBe(0);
    expect(whiteness(0, 0)).toBe(0);
  });

  it('blinds friend and enemy alike, and hurts nobody', () => {
    const t = match();
    t.put(0, 0, 0, EAST);
    t.put(1, 0, 2, EAST);
    t.put(5, 8, 0, -EAST);
    t.put(6, 8, 3, EAST);
    t.run(1, 0, 0, EAST);
    t.bang(FLASHBANG, [4, 0.5, 0], EAST);
    const ms = [0, 1, 5, 6].map((s) => t.of(s, 'blinded')[0]?.ms ?? 0);
    expect(ms[0]).toBe(BLIND.mostMs);
    expect(ms[1]).toBeGreaterThan(2500);
    expect(ms[2]).toBeGreaterThan(2500);
    // This one looks the other way.
    expect(ms[3]).toBeLessThan(BLIND.mostMs * 0.2);
    expect([0, 1, 5, 6].map(t.hp)).toEqual([100, 100, 100, 100]);
  });
});

describe('who knows about a grenade', () => {
  it('team-mates at once, enemies only when they see or hear it, and everybody when it goes off', () => {
    const wall = box([15, 0, -20], [15.4, 6, 20]);
    const t = match(2, field(wall));
    t.put(0, 0, 0);
    t.put(1, -30, 0);
    t.put(5, 30, 0);
    t.put(6, 10, 6);
    t.give(0, [1, 0]);
    t.run(1, 0, BTN.slot4, EAST);
    t.run(40, 0, 0, EAST);
    t.run(20, 0, BTN.fire, EAST);
    t.run(3, 0, 0, EAST);
    expect(t.of(0, 'thrown').length).toBe(1);
    expect(t.of(1, 'thrown').length).toBe(1);
    expect(t.of(6, 'thrown').length).toBe(1);
    expect(t.of(5, 'thrown').length).toBe(0);
    t.run(TICK_RATE * 4, 0, 0, EAST);
    // Nobody is told twice. Behind the wall it is only heard when it goes off.
    expect([0, 1, 5, 6].map((s) => t.of(s, 'thrown').length)).toEqual([1, 1, 0, 1]);
    expect([0, 1, 5, 6].map((s) => t.of(s, 'burst').length)).toEqual([1, 1, 1, 1]);
    const [{ x }] = t.of(5, 'burst') as [Extract<GameEvent, { t: 'burst' }>];
    expect(x).toBeLessThan(15);
    expect(t.sim.grenades).toEqual([]);
  });
});

describe('what is carried', () => {
  it('is bought up to a limit, kept by the living and lost by the dead', () => {
    const sim = new Simulation({ seed: 3, map: HOME, size: 2 });
    const p = sim.players[0]!;
    p.money = sim.players[1]!.money = 5000;
    // Four things in all, and two of them can be flashbangs.
    expect(['grenade', 'flash', 'flash', 'flash', 'grenade', 'grenade'].map((g) => sim.buy(0, g as 'grenade'))).toEqual([true, true, true, false, true, false]);
    expect(p.money).toBe(5000 - 2 * WEAPONS[GRENADE].price - 2 * WEAPONS[FLASHBANG].price);
    expect(sim.buy(1, 'grenade')).toBe(true);
    // Buying does not take it out of the pocket.
    expect(p.state).toMatchObject({ slot: PISTOL, pouch: [2, 2] });
    const next = (phase: string): void => {
      for (let i = 0; i < 20_000 && sim.match.phase !== phase; i++) sim.step();
    };
    next('live');
    for (const s of [1, 5, 6]) sim.players[s]!.state.hp = 0;
    next('roundEnd');
    next('freeze');
    expect(sim.players[0]!.state.pouch).toEqual([2, 2]);
    expect(sim.players[1]!.state.pouch).toEqual([0, 0]);
    expect(MONEY.start).toBeGreaterThan(WEAPONS[GRENADE].price + WEAPONS[FLASHBANG].price);
  });

  it('can also be four grenades, or three and a flashbang', () => {
    expect([[0, 0], [0, 1], [0, 2], [4, 0], [3, 1]].map(([a, b]) => [mostOf(GRENADE, [a!, b!]), mostOf(FLASHBANG, [a!, b!])])).toEqual([[4, 2], [3, 2], [2, 2], [4, 0], [3, 1]]);
    const sim = new Simulation({ seed: 3, map: HOME, size: 1 });
    sim.players[0]!.money = 5000;
    expect(Array.from({ length: 5 }, () => sim.buy(0, 'grenade'))).toEqual([true, true, true, true, false]);
    expect(sim.buy(0, 'flash')).toBe(false);
    expect(sim.players[0]!.state.pouch).toEqual([4, 0]);
  });

  it('survives a pause of the match', () => {
    const sim = new Simulation({ seed: 3, map: HOME, size: 1 });
    sim.buy(0, 'flash');
    const again = new Simulation({ seed: 3, map: HOME, size: 1 }, JSON.parse(JSON.stringify(sim.save())));
    expect(again.players[0]!.state.pouch).toEqual([0, 1]);
  });
});
