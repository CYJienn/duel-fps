import { describe, expect, it } from 'vitest';
import { Simulation } from '../../src/server/simulation.ts';
import { ARMOUR, BOMB, COMBAT, FLASHBANG, FLOOR, GRENADE, HEAVY, KNIFE, MATCH, MONEY, RIFLE, SHOP, SNIPER, TICK_RATE, WEAPONS, type Mode, type TeamSize } from '../../src/shared/config.ts';
import { HOME, MAP_IDS, MAPS, type GameMap } from '../../src/shared/map.ts';
import { packYaw } from '../../src/shared/math.ts';
import { BTN } from '../../src/shared/movement.ts';
import { FULL_KIT, NOTHING } from '../../src/shared/player.ts';
import { GOODS, lossMoney, priceFor, wishes } from '../../src/shared/shop.ts';
import { ammoOf } from '../../src/shared/weapons.ts';

const newSim = (size: TeamSize = 2, mode: Mode = 'classic', map: GameMap = HOME, seed = 1): Simulation => new Simulation({ seed, map, size, mode });
const run = (sim: Simulation, phase: string): void => {
  for (let i = 0; i < 20_000 && sim.match.phase !== phase; i++) sim.step();
  expect(sim.match.phase).toBe(phase);
};
const push = (sim: Simulation, seat: number, buttons: number, yaw = 0): void => {
  const { queue } = sim.players[seat]!;
  queue.push([{ seq: queue.ackSeq + 1, buttons, yaw: packYaw(yaw), pitch: 0, viewTime: sim.tick * 256 }]);
};
/** Pressed for one step and let go. */
const press = (sim: Simulation, seat: number, buttons: number, yaw = 0): void => {
  push(sim, seat, buttons, yaw);
  sim.step();
  push(sim, seat, 0, yaw);
  sim.step();
};
const put = (sim: Simulation, seat: number, x: number, z: number): void => void Object.assign(sim.players[seat]!.state, { x, y: 0, z, vx: 0, vz: 0 });
/** Ends the round at once: every player of this team falls. */
const lose = (sim: Simulation, team: 0 | 1): void => {
  if (sim.match.phase === 'freeze') run(sim, 'live');
  for (const s of sim.seats) if ((s < 5 ? 0 : 1) === team) sim.players[s]!.state.hp = 0;
  run(sim, 'roundEnd');
  // Nobody touches a key here. That must not end the match.
  sim.match.idleRounds = 0;
};
/** Shots meet people where they were a moment ago, so everybody has to stand still first. */
const settle = (sim: Simulation): void => {
  for (let i = 0; i < TICK_RATE; i++) sim.step();
};
const money = (sim: Simulation): number[] => sim.seats.map((s) => sim.players[s]!.money);

describe('money', () => {
  it('starts small, and pays for winning, for losing and for staying alive', () => {
    const sim = newSim();
    expect(money(sim)).toEqual([800, 800, 800, 800]);
    run(sim, 'live');
    sim.players[1]!.state.hp = 0;
    lose(sim, 1);
    // One winner is alive and one is not.
    expect(money(sim)).toEqual([800 + MONEY.win + MONEY.survive, 800 + MONEY.win, 800 + MONEY.loss[0], 800 + MONEY.loss[0]]);
    run(sim, 'freeze');
    lose(sim, 1);
    expect(sim.players[5]!.money).toBe(800 + lossMoney(1) + lossMoney(2));
  });

  it('pays more for every loss in a row, up to a limit, and never more than fits the purse', () => {
    expect([1, 2, 3, 4, 5, 9].map(lossMoney)).toEqual([1900, 2400, 2900, 3400, 3400, 3400]);
    const sim = newSim(1);
    sim.players[0]!.money = MONEY.most - 10;
    lose(sim, 1);
    expect(sim.players[0]!.money).toBe(MONEY.most);
  });

  it('pays for a kill, and the most for one with the knife', () => {
    for (const slot of [KNIFE, 1] as const) {
      const sim = newSim(1);
      run(sim, 'live');
      put(sim, 0, 7.5, 0);
      put(sim, 5, 8.8, 0);
      Object.assign(sim.players[0]!.state, { slot, action: 0, actionTicks: 0 });
      sim.players[5]!.state.hp = 5;
      settle(sim);
      push(sim, 0, BTN.fire, -Math.PI / 2);
      sim.step();
      expect(sim.players[5]!.state.hp).toBe(0);
      expect(sim.players[0]!.money).toBe(800 + WEAPONS[slot].reward + MONEY.win + MONEY.survive);
    }
    expect(WEAPONS[KNIFE].reward).toBeGreaterThan(WEAPONS[RIFLE].reward);
  });

  it('starts again when the sides change, and when it is 6 to 6', () => {
    const sim = newSim(1);
    for (let round = 1; round <= 12; round++) {
      if (round === 7) expect(money(sim)).toEqual([MONEY.start, MONEY.start]);
      sim.players[0]!.state.primary = RIFLE;
      lose(sim, round % 2 === 1 ? 1 : 0);
      run(sim, 'freeze');
      if (round === 6 || round === 12) expect(sim.players.filter(Boolean).every((p) => p.state.primary === null && p.state.armour === 0)).toBe(true);
    }
    expect(sim.match).toMatchObject({ round: 13, score: [6, 6] });
    expect(money(sim)).toEqual([MONEY.extra, MONEY.extra]);
  });
});

describe('the shop', () => {
  it('has a price for everything that is not owned yet', () => {
    expect(GOODS.map((g) => priceFor(g, NOTHING))).toEqual([WEAPONS[RIFLE].price, WEAPONS[SNIPER].price, WEAPONS[HEAVY].price, ARMOUR.vest, ARMOUR.full, WEAPONS[GRENADE].price, WEAPONS[FLASHBANG].price]);
    expect(GOODS.map((g) => priceFor(g, { ...FULL_KIT, pouch: [2, 2] }))).toEqual([null, WEAPONS[SNIPER].price, WEAPONS[HEAVY].price, null, null, null, null]);
    // Only the part that is missing is paid for.
    expect(priceFor('full', { ...NOTHING, armour: COMBAT.armour })).toBe(ARMOUR.helmet);
    expect(priceFor('full', { ...NOTHING, armour: 40, helmet: true })).toBe(ARMOUR.vest);
    // The sniper is hard to use, so it is a little cheaper than the rifle. The machine gun is a little dearer.
    const [sniper, rifle, heavy] = ([SNIPER, RIFLE, HEAVY] as const).map((g) => WEAPONS[g].price) as [number, number, number];
    expect(sniper).toBeLessThan(rifle);
    expect(heavy).toBeGreaterThan(rifle);
    expect(heavy - sniper).toBeLessThanOrEqual(1000);
    // Nobody can buy a big gun in a pistol round, but everybody a vest.
    expect(Math.min(...([RIFLE, SNIPER, HEAVY] as const).map((g) => WEAPONS[g].price))).toBeGreaterThan(MONEY.start);
    expect(ARMOUR.vest).toBeLessThanOrEqual(MONEY.start);
  });

  it('sells only what somebody can pay', () => {
    const sim = newSim();
    expect(sim.buy(0, 'rifle')).toBe(false);
    expect(sim.buy(0, 'vest')).toBe(true);
    expect(sim.buy(0, 'vest')).toBe(false);
    expect(sim.players[0]).toMatchObject({ money: MONEY.start - ARMOUR.vest, state: { armour: COMBAT.armour, helmet: false, primary: null } });
    sim.players[1]!.money = 9000;
    expect([sim.buy(1, 'sniper'), sim.buy(1, 'full')]).toEqual([true, true]);
    expect(sim.players[1]).toMatchObject({ money: 9000 - WEAPONS[SNIPER].price - ARMOUR.full, state: { primary: SNIPER, slot: SNIPER, armour: 100, helmet: true } });
    expect(ammoOf(sim.players[1]!.state, SNIPER)).toEqual({ mag: 5, spare: 15 });
  });

  it('is open before the start, then for a while close to the start, and never for the dead', () => {
    const sim = newSim(1);
    expect(sim.canShop(0)).toBe(true);
    run(sim, 'live');
    expect(sim.canShop(0)).toBe(true);
    const { x, z } = sim.players[0]!.state;
    put(sim, 0, x + SHOP.reachM + 1, z);
    expect(sim.canShop(0)).toBe(false);
    put(sim, 0, x, z);
    for (let i = 0; i < (SHOP.liveMs / 1000) * TICK_RATE - 5; i++) sim.step();
    expect(sim.canShop(0)).toBe(true);
    for (let i = 0; i < 10; i++) sim.step();
    expect(sim.canShop(0)).toBe(false);
    const other = newSim(1);
    other.players[0]!.state.hp = 0;
    expect(other.canShop(0)).toBe(false);
  });

  it('is not opened again by a pause in the middle of a round, but keeps the time it had left', () => {
    /** Pauses like a duel whose player reloads the page, and goes on. */
    const pause = (sim: Simulation): Simulation => new Simulation({ seed: 1, map: HOME, size: 1 }, structuredClone(sim.save()));
    const shopTicks = (SHOP.liveMs / 1000) * TICK_RATE;
    const steps = (sim: Simulation, n: number): void => {
      for (let i = 0; i < n; i++) sim.step();
    };

    const late = newSim(1);
    late.players[0]!.money = 9000;
    run(late, 'live');
    steps(late, shopTicks + 60);
    const lateBack = pause(late);
    expect(lateBack.match.phase).toBe('freeze');
    expect([lateBack.canShop(0), lateBack.buy(0, 'full')]).toEqual([false, false]);
    run(lateBack, 'live');
    expect(lateBack.canShop(0)).toBe(false);

    const early = newSim(1);
    run(early, 'live');
    steps(early, shopTicks - 100);
    const earlyBack = pause(early);
    expect(earlyBack.canShop(0)).toBe(true);
    // Only near the start, also while everybody waits to go on.
    const { x, z } = earlyBack.players[0]!.state;
    put(earlyBack, 0, x + SHOP.reachM + 1, z);
    expect(earlyBack.canShop(0)).toBe(false);
    put(earlyBack, 0, x, z);
    run(earlyBack, 'live');
    steps(earlyBack, 90);
    expect(earlyBack.canShop(0)).toBe(true);
    steps(earlyBack, 20);
    expect(earlyBack.canShop(0)).toBe(false);

    // A pause before the start takes nothing away, and the next round has its shop as always.
    const fresh = pause(newSim(1));
    run(fresh, 'live');
    steps(fresh, shopTicks - 5);
    expect(fresh.canShop(0)).toBe(true);
    lose(lateBack, 1);
    run(lateBack, 'freeze');
    expect(lateBack.canShop(0)).toBe(true);
  });

  it('leaves the gun, the armour and the ammunition to those who lived, and nothing to the others', () => {
    const sim = newSim();
    for (const s of sim.seats) {
      sim.players[s]!.money = 9000;
      sim.buy(s, 'heavy');
      sim.buy(s, 'full');
    }
    run(sim, 'live');
    Object.assign(sim.players[0]!.state, { hp: 12, armour: 30, mags: [3, 13], spare: [10, 39] });
    lose(sim, 1);
    run(sim, 'freeze');
    expect(sim.players[0]!.state).toMatchObject({ hp: 100, armour: 30, helmet: true, primary: HEAVY, slot: HEAVY, mags: [100, 13], spare: [100, 39] });
    for (const s of [5, 6]) expect(sim.players[s]!.state).toMatchObject({ hp: 100, armour: 0, helmet: false, primary: null, slot: 1 });
    // The guns of the fallen are gone with the round.
    expect(sim.items).toEqual([]);
  });

  it('gives a round that starts over the same things back, also to the dead', () => {
    const sim = newSim(1);
    sim.players[0]!.money = 9000;
    sim.buy(0, 'rifle');
    run(sim, 'live');
    const back = new Simulation({ seed: 1, map: HOME, size: 1 }, structuredClone(sim.checkpoint()));
    expect(back.players[0]).toMatchObject({ money: 9000 - WEAPONS[RIFLE].price, state: { primary: RIFLE } });
    // Nothing is lost through a pause either, also not what lies on the floor.
    press(sim, 0, BTN.toss);
    const paused = new Simulation({ seed: 1, map: HOME, size: 1 }, structuredClone(sim.save()));
    expect(paused.items).toEqual(sim.items);
    expect(paused.players[0]).toMatchObject({ money: 9000 - WEAPONS[RIFLE].price, state: { primary: null } });
  });

  it('gives bots sensible wishes', () => {
    expect(wishes(800, 0.45)).toEqual(['rifle', 'full', 'vest']);
    // Something to throw comes last, and not for everybody.
    expect(wishes(800, 0.61)).toEqual(['rifle', 'full', 'vest', 'grenade', 'flash']);
    expect(wishes(9000, 0.05)[0]).toBe('sniper');
    expect(wishes(9000, 0.95)[0]).toBe('heavy');
  });
});

describe('guns on the floor', () => {
  const armed = (mode: Mode = 'classic'): Simulation => {
    const sim = newSim(2, mode);
    run(sim, 'live');
    // Everybody far apart. The tests bring them together.
    put(sim, 0, 7.5, 0);
    put(sim, 1, 11.5, 3);
    sim.players[0]!.money = 9000;
    sim.players[0]!.home = { x: 7.5, z: 0 };
    expect(sim.buy(0, 'rifle')).toBe(true);
    Object.assign(sim.players[0]!.state, { mags: [17, 13], spare: [60, 39] });
    return sim;
  };

  it('a dropped gun flies ahead and is taken by whoever walks over it, with its ammunition', () => {
    for (const taker of [1, 5]) {
      const sim = armed();
      press(sim, 0, BTN.toss);
      expect(sim.players[0]!.state).toMatchObject({ primary: null, slot: 1 });
      const [item] = sim.items;
      expect(item).toMatchObject({ gun: RIFLE, mag: 17, spare: 60, by: 0, y: 0 });
      expect(Math.hypot(item!.x - 7.5, item!.z)).toBeCloseTo(FLOOR.throwM, 1);
      // It is seen by everybody.
      put(sim, taker, item!.x + 0.4, item!.z);
      sim.step();
      expect(sim.items).toEqual([]);
      expect(sim.players[taker]!.state).toMatchObject({ primary: RIFLE, mags: [17, 13], spare: [60, 39] });
    }
  });

  it('does not jump back into the hands that dropped it, but can be fetched after a moment', () => {
    const sim = armed();
    press(sim, 0, BTN.toss);
    put(sim, 0, sim.items[0]!.x, sim.items[0]!.z);
    sim.step();
    expect(sim.items).toHaveLength(1);
    for (let i = 0; i < (FLOOR.blockMs / 1000) * TICK_RATE + 2; i++) sim.step();
    expect(sim.items).toEqual([]);
    expect(sim.players[0]!.state.primary).toBe(RIFLE);
  });

  it('never leaves the hand by itself: with a big gun the use key exchanges the two', () => {
    const sim = armed();
    sim.items.push({ id: 90, gun: SNIPER, x: 7.6, y: 0, z: 0.2, mag: 2, spare: 5, by: 6 });
    for (let i = 0; i < 30; i++) sim.step();
    expect(sim.players[0]!.state.primary).toBe(RIFLE);
    press(sim, 0, BTN.use);
    expect(sim.players[0]!.state).toMatchObject({ primary: SNIPER, slot: SNIPER, mags: [2, 13], spare: [5, 39] });
    expect(sim.items).toMatchObject([{ gun: RIFLE, mag: 17, spare: 60 }]);
    // Holding the key does not swap back and forth.
    for (let i = 0; i < 90; i++) {
      push(sim, 0, BTN.use);
      sim.step();
    }
    expect(sim.items).toHaveLength(1);
  });

  it('after the round is decided it can still be handed over, or taken from the fallen, and is kept for the next round', () => {
    const sim = armed();
    Object.assign(sim.players[5]!.state, { primary: SNIPER, mags: [3, 13], spare: [7, 39] });
    lose(sim, 1);
    expect(sim.match).toMatchObject({ phase: 'roundEnd', score: [1, 0] });
    sim.items.push({ id: 90, gun: SNIPER, x: 7.6, y: 0, z: 0.2, mag: 3, spare: 7, by: 5 });
    press(sim, 0, BTN.use);
    expect(sim.players[0]!.state).toMatchObject({ primary: SNIPER, mags: [3, 13] });
    // The rifle is for the team-mate, who has nothing and only walks over it.
    const [rifle] = sim.items;
    expect(rifle).toMatchObject({ gun: RIFLE, by: 0 });
    put(sim, 1, rifle!.x, rifle!.z);
    sim.step();
    expect(sim.items).toEqual([]);
    press(sim, 0, BTN.toss, Math.PI);
    expect(sim.players[0]!.state.primary).toBe(null);
    for (let i = 0; i < (FLOOR.blockMs / 1000) * TICK_RATE + 2; i++) sim.step();
    put(sim, 0, sim.items[0]!.x, sim.items[0]!.z);
    sim.step();
    run(sim, 'freeze');
    expect([0, 1, 5, 6].map((s) => sim.players[s]!.state.primary)).toEqual([SNIPER, RIFLE, null, null]);
  });

  it('stays where its owner has fallen, and stays inside the walls', () => {
    const sim = armed();
    sim.players[0]!.state.hp = 5;
    put(sim, 5, 11.7, 0);
    settle(sim);
    push(sim, 5, BTN.fire, Math.PI / 2);
    sim.step();
    expect(sim.players[0]!.state).toMatchObject({ hp: 0, primary: null });
    expect(sim.items).toMatchObject([{ gun: RIFLE, x: sim.players[0]!.state.x, by: 0 }]);
    expect(sim.fallen).toMatchObject([{ seat: 0 }]);

    // Thrown at a wall it stops in front of it.
    for (const map of MAP_IDS.map((id) => MAPS[id])) for (let turn = 0; turn < 8; turn++) {
      const s = newSim(1, 'classic', map);
      const { state } = s.players[0]!;
      Object.assign(state, { primary: RIFLE });
      press(s, 0, BTN.toss, (turn * Math.PI) / 4);
      const { x, z } = s.items[0]!;
      expect(map.solids.some((w) => x > w.min[0] && x < w.max[0] && z > w.min[2] && z < w.max[2] && w.min[1] < 0.5 && w.max[1] > 0.5), `${map.id} ${turn}`).toBe(false);
    }
  });

  it('never fills the floor', () => {
    const sim = armed();
    for (let i = 0; i < FLOOR.most + 6; i++) {
      sim.players[0]!.state.primary = RIFLE;
      press(sim, 0, BTN.toss, i);
    }
    expect(sim.items).toHaveLength(FLOOR.most);
  });
});

describe('the bomb at the start of a round', () => {
  it('lies in front of the attackers, out of reach but close, on every map and layout', () => {
    for (const id of MAP_IDS) {
      const seen = new Set<number>();
      for (let seed = 1; seed < 60 && seen.size < MAPS[id].layouts.length; seed++) {
        const sim = newSim(5, 'classic', MAPS[id], seed);
        seen.add(sim.match.layout);
        const { bomb } = sim.match;
        expect(bomb).toMatchObject({ state: 'dropped', seat: null });
        const far = sim.layout.attack.map((s) => Math.hypot(s.x - bomb.x, s.z - bomb.z));
        expect(Math.min(...far), id).toBeGreaterThan(BOMB.pickupM);
        expect(Math.min(...far), id).toBeLessThan(5);
      }
      expect(seen.size).toBe(MAPS[id].layouts.length);
    }
  });

  it('belongs to the first attacker who walks over it, and to no defender', () => {
    const sim = newSim();
    run(sim, 'live');
    const { bomb } = sim.match;
    put(sim, 5, bomb.x, bomb.z);
    sim.step();
    expect(bomb.state).toBe('dropped');
    put(sim, 1, bomb.x + 0.5, bomb.z);
    sim.step();
    expect(bomb).toMatchObject({ state: 'carried', seat: 1 });
  });
});

describe('deathmatch', () => {
  it('has no bomb: nothing lies on the floor and nothing can be planted', () => {
    const sim = newSim(1, 'deathmatch');
    run(sim, 'live');
    expect(sim.snapshotFor(0, 0).bomb).toBeNull();
    const [x0, z0, x1, z1] = HOME.zones[0]!.at as [number, number, number, number];
    put(sim, 0, (x0 + x1) / 2, (z0 + z1) / 2);
    for (let i = 0; i < 5 * TICK_RATE; i++) {
      push(sim, 0, BTN.use);
      sim.step();
    }
    expect(sim.players[0]!.state.use).toBe(0);
    expect(sim.match.phase).toBe('live');
  });

  it('goes to the last team alive', () => {
    const sim = newSim(2, 'deathmatch');
    lose(sim, 0);
    expect(sim.match).toMatchObject({ score: [0, 1], result: { winner: 1, reason: 'kill' } });
  });

  it('at the end of the time the larger team wins, then the healthier one, then nobody', () => {
    for (const [hp, winner] of [[[100, 100, 100, 0], 0], [[50, 50, 60, 100], 1], [[80, 100, 100, 80], null]] as const) {
      const sim = newSim(2, 'deathmatch');
      run(sim, 'live');
      sim.seats.forEach((s, i) => (sim.players[s]!.state.hp = hp[i]!));
      sim.match.phaseEndTick = sim.tick + 1;
      sim.step();
      expect(sim.match.result).toEqual({ winner, reason: 'time' });
      expect(sim.match.score).toEqual([winner === 0 ? 1 : 0, winner === 1 ? 1 : 0]);
      // Without a winner everybody is paid like a loser, and the match goes on.
      if (winner === null) expect(sim.players[0]!.money).toBe(800 + MONEY.loss[0] + MONEY.survive);
      run(sim, 'freeze');
      expect(sim.match.round).toBe(2);
    }
  });

  it('shows everybody near the end of the time, so that nobody can hide', () => {
    const sim = newSim(1, 'deathmatch');
    run(sim, 'live');
    expect(sim.snapshotFor(0, 0).marks).toEqual([]);
    sim.tick = sim.match.phaseEndTick - Math.round((MATCH.revealMs / 1000) * TICK_RATE) + 2;
    sim.step();
    expect(sim.snapshotFor(0, 0).marks.map((m) => m.seat)).toEqual([5]);
    expect(newSim(1).snapshotFor(0, 0).marks).toEqual([]);
  });
});
