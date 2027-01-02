import { describe, expect, it } from 'vitest';
import { Bot } from '../../src/server/bot/bot.ts';
import { Simulation } from '../../src/server/simulation.ts';
import { BODY, BOT, BOT_LEVELS, GRENADE, TICK_RATE, type BotLevel } from '../../src/shared/config.ts';
import { flightOf } from '../../src/shared/grenade.ts';
import { HOME, MAP_IDS, MAPS, type Spawn, type Vec3 } from '../../src/shared/map.ts';
import { packYaw, percentile } from '../../src/shared/math.ts';
import { navOf } from '../../src/shared/nav.ts';
import { freshPlayer } from '../../src/shared/player.ts';
import type { Command } from '../../src/shared/protocol.ts';
import { meet, play } from '../../tools/arena.ts';

const spot = (s: Spawn): Vec3 => [s.x, s.y, s.z];
const newSim = (seed: number): Simulation => new Simulation({ seed, map: HOME, size: 1 });
const { clearView } = { clearView: (a: Vec3, b: Vec3) => navOf(HOME).clearView(a, b) };

describe.each(MAP_IDS)('finding the way in %s', (id) => {
  const map = MAPS[id];
  const nav = navOf(map);

  it('reaches every place from every start, on foot', () => {
    const places = nav.reachable();
    const starts = map.layouts.flatMap(({ attack, defend }) => [spot(attack[0]!), spot(defend[0]!)]);
    for (let i = 0; i < places.length; i += 23) {
      const to = places[i]!;
      let at = starts[i % starts.length]!;
      const path = nav.findPath(at, to);
      expect(path, `to ${to}`).not.toBeNull();
      for (const p of path!) {
        // Every part is either a straight walk or a drop from a platform.
        expect(nav.walkable(at, p) || at[1] - p[1] > BODY.stepHeight, `${at} to ${p}`).toBe(true);
        at = p;
      }
      expect(Math.hypot(at[0] - to[0], at[2] - to[2])).toBeLessThan(0.8);
    }
  });

  it('bots never get stuck, plant and defuse, and both sides win rounds', () => {
    let longest = 0;
    const t = { plants: 0, defuses: 0, wins: [0, 0] as [number, number], where: new Set<string>() };
    for (const [m, size] of ([2, 5] as const).entries()) {
      const sim = new Simulation({ seed: 900 + m, map, size });
      for (const s of sim.seats) sim.setBot(s, new Bot('medium', s, m * 10 + s));
      const still = new Map(sim.seats.map((s) => [s, { x: 0, z: 0, since: 0 }]));
      for (let rounds = 0; rounds < 10;) {
        sim.step();
        const { bomb } = sim.match;
        if (sim.change === 'roundEnd') {
          rounds++;
          if (bomb.zone) t.where.add(bomb.zone);
          if (bomb.zone) t.plants++;
          if (bomb.state === 'defused') t.defuses++;
          t.wins[sim.match.result!.winner === sim.attackers ? 0 : 1]++;
          expect(bomb.zone === null || bomb.zone !== sim.layout.closed).toBe(true);
        }
        if (sim.change === 'over') break;
        sim.change = null;
        // Bots alone would be sent home after three rounds.
        sim.match.idleRounds = 0;
        for (const s of sim.seats) {
          const p = sim.players[s]!;
          const w = still.get(s)!;
          const b = p.bot as unknown as { plan: { kind: string } | null; path: Vec3[]; foe: number | null };
          const going = sim.match.phase === 'live' && p.state.hp > 0 && b.foe === null && p.state.use === 0 && b.plan?.kind === 'go' && b.path.length > 0;
          if (!going || Math.hypot(p.state.x - w.x, p.state.z - w.z) > 0.4) Object.assign(w, { x: p.state.x, z: p.state.z, since: sim.tick });
          longest = Math.max(longest, sim.tick - w.since);
        }
      }
    }
    console.log(`${id}: longest stop on the way ${(longest / TICK_RATE).toFixed(1)} s, ${t.plants} plants in ${[...t.where].sort().join('')}, ${t.defuses} defuses, attackers ${t.wins[0]} : ${t.wins[1]} defenders`);
    expect(longest / TICK_RATE).toBeLessThan(3);
    expect(t.plants).toBeGreaterThan(3);
    expect(Math.min(...t.wins)).toBeGreaterThan(1);
  });
});

describe('fairness', () => {
  it('does not know where a silent player hides', () => {
    // Two games that differ only in a place the bot cannot see. Its buttons must be the same in both.
    const hidden: Vec3[] = [[16.5, 0, 0], [16.5, 0, 9], [16.5, 0, -9]];
    const games = hidden.map(([x, y, z]) => {
      const sim = newSim(3);
      sim.match.phaseEndTick = 0;
      sim.step();
      Object.assign(sim.players[0]!.state, { x: -16.5, y: 0, z: 0 });
      Object.assign(sim.players[5]!.state, { x, y, z });
      sim.setBot(0, new Bot('expert', 0, 8));
      const pressed: Command[] = [];
      const { queue } = sim.players[0]!;
      const push = queue.push.bind(queue);
      queue.push = (c) => {
        pressed.push(...c);
        push(c);
      };
      return { sim, pressed };
    });
    const visible = (): boolean => games.some(({ sim: { players: { 0: a, 5: b } } }) =>
      a && b && [1.68, 1.33, 0.6].some((h) => clearView([a.state.x, a.state.y + 1.6, a.state.z], [b.state.x, b.state.y + h, b.state.z])));
    let ticks = 0;
    for (; ticks < 1200 && !visible(); ticks++) for (const g of games) g.sim.step();
    expect(ticks).toBeGreaterThan(90);
    for (const g of games) expect(g.pressed.slice(0, ticks)).toEqual(games[0]!.pressed.slice(0, ticks));
  });

  it('never shoots before its reaction time', () => {
    for (const level of BOT_LEVELS) {
      const first = Math.min(...meet(level, 5, false, 60).map((m) => m.firstShot));
      expect(first, level).toBeGreaterThan((BOT[level].reactionMs * 0.6) / 1000);
    }
  });

  it('is not kept in a match by itself', () => {
    const sim = newSim(12);
    sim.setBot(5, new Bot('easy', 5, 5));
    let ended = 0;
    for (let t = 1; !ended && t < 15 * 60 * TICK_RATE; t++) {
      sim.step();
      if (sim.change === 'over') ended = t;
      sim.change = null;
    }
    expect(ended).toBeGreaterThan(0);
    expect(sim.match.score[0]).toBe(0);
  });
});

describe('with an empty magazine', () => {
  const facing = (level: 'easy' | 'hard' | 'expert', mags: [number, number]) => {
    const sim = newSim(4);
    sim.match.phaseEndTick = 0;
    sim.step();
    // A defender: an attacker who knows of somebody at A would take the bomb to B.
    const [me, foe] = [sim.players[5]!, sim.players[0]!];
    Object.assign(me.state, freshPlayer(HOME.spawns[0]), { x: -7.5, y: 0, z: 3.8, mags });
    Object.assign(foe.state, freshPlayer(HOME.spawns[1]), { x: 1, y: 0, z: 4.2 });
    me.yaw = packYaw(-Math.PI / 2);
    sim.setBot(5, new Bot(level, 5, 6));
    const seen = (): boolean => [1.68, 1.33, 0.6].some((h) =>
      clearView([foe.state.x, foe.state.y + 1.6, foe.state.z], [me.state.x, me.state.y + h, me.state.z]));
    return { sim, me, foe, seen };
  };

  it.each(['hard', 'expert'] as const)('%s hides until it has reloaded, then comes back', (level) => {
    const { sim, me, seen } = facing(level, [0, 0]);
    expect(seen()).toBe(true);
    let hidden = 0;
    let loadedInSight = false;
    const loaded = (): number => me.state.mags[me.state.slot as 0 | 1];
    for (let t = 0; t < 6 * TICK_RATE && loaded() === 0; t++) {
      sim.step();
      if (!seen()) hidden++;
      loadedInSight = seen();
    }
    expect(loaded()).toBeGreaterThan(0);
    expect(loadedInSight).toBe(false);
    expect(hidden).toBeGreaterThan(30);
    let back = false;
    for (let t = 0; t < 20 * TICK_RATE && !back; t++) {
      sim.step();
      back = seen();
    }
    expect(back).toBe(true);
  });

  it('good bots take out the pistol, easy ones reload the rifle', () => {
    for (const [level, slot] of [['hard', 1], ['easy', 0]] as const) {
      const { sim, me } = facing(level, [0, 13]);
      for (let t = 0; t < 2 * TICK_RATE; t++) sim.step();
      expect(me.state.slot, level).toBe(slot);
    }
  });
});

describe('levels', () => {
  it('get faster from easy to expert against a moving player', () => {
    const kill = BOT_LEVELS.map((level) => percentile(meet(level, 10, true, 80).map((m) => m.kill), 0.5));
    for (let i = 1; i < kill.length; i++) expect(kill[i]!, `${BOT_LEVELS[i]}: ${kill}`).toBeLessThan(kill[i - 1]! * 0.8);
  });

  it.each([['easy', 'medium'], ['medium', 'hard'], ['hard', 'expert']] as const)('%s loses to %s', (low, high) => {
    // Both levels attack in half of the rounds.
    const t = play(HOME, 1, [low, high], 144, 21);
    expect(t.wins[1] / t.rounds).toBeGreaterThan(0.6);
  });

  it('think quickly enough for the server, ten at a time', () => {
    for (const id of MAP_IDS) {
      const t = play(MAPS[id], 5, ['expert', 'expert'], 4, 2);
      console.log(`${id}: ${(t.ms / t.steps).toFixed(2)} ms for a step with ten bots, at most ${t.worstMs.toFixed(0)} ms`);
      expect(t.ms / t.steps).toBeLessThan(2);
      expect(t.still).toBe(0);
    }
  });
});

describe('grenades', () => {
  /** One bot against somebody who never moves, on Depot. Both have what the test gives them. */
  const alone = (level: BotLevel, seed: number): Simulation => {
    const sim = new Simulation({ seed, map: HOME, size: 1, mode: 'deathmatch' });
    sim.setBot(5, new Bot(level, 5, seed));
    while (sim.match.phase !== 'live') sim.step();
    return sim;
  };
  const place = (sim: Simulation, seat: number, at: Vec3, yaw: number): void => {
    Object.assign(sim.players[seat]!.state, { x: at[0], y: at[1], z: at[2], vx: 0, vz: 0 });
    sim.players[seat]!.yaw = packYaw(yaw);
  };

  it('good bots use what they have bought, and seldom hurt themselves with it', () => {
    let [thrown, bursts, own] = [0, 0, 0];
    for (let seed = 1; seed <= 12; seed++) {
      const sim = new Simulation({ seed, map: HOME, size: 3 });
      for (const s of sim.seats) sim.setBot(s, new Bot('expert', s, seed * 10 + s));
      for (let i = 0; i < 90 * TICK_RATE && sim.match.phase !== 'roundEnd'; i++) {
        // Everybody has everything, so that one round is enough to see it.
        if (sim.tick === 30) for (const s of sim.seats) sim.players[s]!.state.pouch = [1, 2];
        const before = sim.grenades.length;
        const health = sim.seats.map((s) => sim.players[s]!.state.hp);
        const now = sim.grenades.filter((g) => g.left === 1);
        sim.step();
        thrown += Math.max(0, sim.grenades.length - before + now.length);
        bursts += now.length;
        for (const g of now) if (g.slot === GRENADE && sim.players[g.seat]!.state.hp < health[sim.seats.indexOf(g.seat)]!) own++;
      }
    }
    expect(thrown).toBeGreaterThan(12);
    expect(bursts).toBeGreaterThan(8);
    expect(own).toBeLessThan(bursts * 0.15);
  });

  it('a blinded bot does not shoot at what it cannot see', () => {
    let [seeing, blind] = [0, 0];
    for (let seed = 1; seed <= 6; seed++) for (const flash of [false, true]) {
      const sim = alone('expert', seed);
      place(sim, 5, [7.5, 0, 0], -Math.PI / 2);
      place(sim, 0, [12.5, 0, 0], Math.PI / 2);
      sim.players[5]!.state.pouch = [0, 0];
      if (flash) sim.players[5]!.events.push({ t: 'blinded', ms: 3800 });
      const { shotNumber } = sim.players[5]!.state;
      for (let i = 0; i < 1.5 * TICK_RATE; i++) sim.step();
      const shots = sim.players[5]!.state.shotNumber - shotNumber;
      if (flash) blind += shots;
      else seeing += shots;
    }
    expect(seeing).toBeGreaterThan(6);
    expect(blind).toBe(0);
  });

  it('runs away from a grenade', () => {
    let gone = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const sim = alone('hard', seed);
      place(sim, 5, [9, 0, 0], -Math.PI / 2);
      place(sim, 0, [-24, 0, 16], 0);
      sim.step();
      const { x, y, z } = sim.players[5]!.state;
      const f = flightOf(GRENADE, [x + 1, y + 0.1, z], [0, 0, 0], 100);
      sim.grenades.push({ ...f, id: 9, seat: 0, told: new Set() });
      for (let i = 0; i < 99; i++) sim.step();
      const me = sim.players[5]!.state;
      if (Math.hypot(me.x - x, me.z - z) > 4) gone++;
    }
    expect(gone).toBeGreaterThanOrEqual(6);
  });
});
