import { describe, expect, it } from 'vitest';
import { Bot } from '../../src/server/bot/bot.ts';
import { clearView, findPath, reachable, walkable } from '../../src/shared/nav.ts';
import { Simulation } from '../../src/server/simulation.ts';
import { BODY, BOT, BOT_LEVELS, TICK_RATE } from '../../src/shared/config.ts';
import { MAP, type Vec3 } from '../../src/shared/map.ts';
import { packYaw, percentile } from '../../src/shared/math.ts';
import { freshPlayer } from '../../src/shared/player.ts';
import type { Command } from '../../src/shared/protocol.ts';
import { duel, meet } from '../../tools/arena.ts';

const spawn = (i: 0 | 1): Vec3 => [MAP.spawns[i].x, MAP.spawns[i].y, MAP.spawns[i].z];

describe('finding the way', () => {
  it('reaches every place from both spawns, on foot', () => {
    const places = reachable();
    expect(places.length).toBeGreaterThan(2000);
    for (let i = 0; i < places.length; i += 9) {
      const to = places[i]!;
      const path = findPath(spawn(i % 2 as 0 | 1), to);
      expect(path, `to ${to}`).not.toBeNull();
      let at = spawn(i % 2 as 0 | 1);
      for (const p of path!) {
        // Every part is either a straight walk or a drop from the platform.
        expect(walkable(at, p) || at[1] - p[1] > BODY.stepHeight, `${at} to ${p}`).toBe(true);
        at = p;
      }
      expect(Math.hypot(at[0] - to[0], at[2] - to[2])).toBeLessThan(0.8);
    }
  });

  it('never gets stuck in 40 rounds', () => {
    let longest = 0;
    for (const [m, level] of BOT_LEVELS.entries()) {
      const sim = new Simulation(900 + m);
      for (const s of [0, 1] as const) sim.players[s].bot = new Bot(level, s, m * 10 + s);
      const still = [0, 1].map(() => ({ x: 0, z: 0, since: 0 }));
      for (let rounds = 0; rounds < 10;) {
        sim.step();
        if (sim.change === 'roundEnd') rounds++;
        if (sim.change === 'over') break;
        sim.change = null;
        for (const [s, p] of sim.players.entries()) {
          const w = still[s]!;
          const b = p.bot as unknown as { plan: { kind: string } | null; path: Vec3[]; aware: boolean };
          const going = sim.match.phase === 'live' && p.state.hp > 0 && !b.aware && b.plan?.kind === 'go' && b.path.length > 0;
          if (!going || Math.hypot(p.state.x - w.x, p.state.z - w.z) > 0.4) Object.assign(w, { x: p.state.x, z: p.state.z, since: sim.tick });
          longest = Math.max(longest, sim.tick - w.since);
        }
      }
    }
    expect(longest / TICK_RATE).toBeLessThan(1.6);
  });
});

describe('fairness', () => {
  it('does not know where a silent player hides', () => {
    // Two games that differ only in a place the bot cannot see. Its buttons must be the same in both.
    const hidden: Vec3[] = [spawn(1), [16.5, 0, 9], [16.5, 0, -9]];
    const games = hidden.map(([x, y, z]) => {
      const sim = new Simulation(3);
      sim.match.phaseEndTick = 0;
      sim.step();
      Object.assign(sim.players[1].state, { x, y, z });
      sim.players[0].bot = new Bot('expert', 0, 8);
      const pressed: Command[] = [];
      const { queue } = sim.players[0];
      const push = queue.push.bind(queue);
      queue.push = (c) => {
        pressed.push(...c);
        push(c);
      };
      return { sim, pressed };
    });
    const visible = (): boolean => games.some(({ sim: { players: [a, b] } }) =>
      [1.68, 1.33, 0.6].some((h) => clearView([a.state.x, a.state.y + 1.6, a.state.z], [b.state.x, b.state.y + h, b.state.z])));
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
    const sim = new Simulation(12);
    sim.players[1].bot = new Bot('easy', 1, 5);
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
    const sim = new Simulation(4);
    sim.match.phaseEndTick = 0;
    sim.step();
    const [me, foe] = sim.players;
    Object.assign(me.state, freshPlayer(MAP.spawns[0]), { x: -7.5, y: 0, z: 3.8, mags });
    Object.assign(foe.state, freshPlayer(MAP.spawns[1]), { x: 1, y: 0, z: 4.2 });
    me.yaw = packYaw(-Math.PI / 2);
    me.bot = new Bot(level, 0, 6);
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
    const { wins } = duel([low, high], 100, 21);
    expect(wins[1] / (wins[0] + wins[1])).toBeGreaterThan(0.66);
  });

  it('think quickly enough for the server', () => {
    const t = duel(['expert', 'expert'], 20, 2);
    // Two bots in a step of 16.7 ms.
    expect(t.ms / t.steps).toBeLessThan(0.5);
  });
});
