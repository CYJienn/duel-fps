// Measures the four bot levels, faster than real time. Used to set BOT in src/shared/config.ts.
//   node tools/arena.ts [rounds for each pair]   bots play whole matches against each other
//   node tools/arena.ts range [tries]            one bot meets a player who does not shoot back
import { Bot } from '../src/server/bot/bot.ts';
import { clearView, reachable, walkable } from '../src/server/bot/nav.ts';
import { Simulation } from '../src/server/simulation.ts';
import { BOT_LEVELS, TICK_RATE, type BotLevel } from '../src/shared/config.ts';
import { MAP } from '../src/shared/map.ts';
import { packYaw, percentile } from '../src/shared/math.ts';
import { BTN } from '../src/shared/movement.ts';
import { freshPlayer } from '../src/shared/player.ts';
import type { GameEvent } from '../src/shared/protocol.ts';
import { shotRandom } from '../src/shared/rng.ts';

export interface Tally {
  wins: [number, number];
  draws: number;
  kills: number;
  seconds: number;
  shots: [number, number];
  hits: [number, number];
  heads: [number, number];
  steps: number;
  ms: number;
}

/** Plays until this many rounds are over. */
export function duel(levels: readonly [BotLevel, BotLevel], rounds: number, seed: number): Tally {
  const t: Tally = { wins: [0, 0], draws: 0, kills: 0, seconds: 0, shots: [0, 0], hits: [0, 0], heads: [0, 0], steps: 0, ms: 0 };
  const start = performance.now();
  for (let match = 0, done = 0; done < rounds; match++) {
    const sim = new Simulation((seed * 7919 + match * 104_729) >>> 0);
    for (const seat of [0, 1] as const) sim.players[seat].bot = new Bot(levels[seat], seat, seed + match + 5000 * seat);
    let live = 0;
    while (done < rounds) {
      for (const [seat, player] of sim.players.entries()) {
        for (const e of player.events as GameEvent[]) {
          if (e.t === 'shot' && e.seat === seat) t.shots[seat as 0 | 1]++;
          if (e.t === 'hit') t.hits[seat as 0 | 1]++;
          if (e.t === 'hit' && e.part === 'head') t.heads[seat as 0 | 1]++;
        }
      }
      sim.step();
      t.steps++;
      const { change } = sim;
      sim.change = null;
      if (change === 'live') live = sim.tick;
      if (change === 'roundEnd') {
        done++;
        const r = sim.match.result!;
        if (r.winner === null) t.draws++;
        else t.wins[r.winner]++;
        if (r.reason === 'kill') t.kills++;
        t.seconds += (sim.tick - live) / TICK_RATE;
      }
      if (change === 'over') break;
    }
  }
  t.ms = performance.now() - start;
  return t;
}

export interface Meeting {
  /** Seconds from coming into view. Infinity when it did not happen within 10 s. */
  firstShot: number;
  kill: number;
}

/** The player comes into view at about this distance and either stands still or keeps stepping left and right. */
export function meet(level: BotLevel, distance: number, moving: boolean, tries: number, pistols = false): Meeting[] {
  const random = shotRandom(distance, moving ? 1 : 0, 3);
  const places = reachable();
  const out: Meeting[] = [];
  while (out.length < tries) {
    const [a, b] = [places[Math.floor(random() * places.length)]!, places[Math.floor(random() * places.length)]!];
    const away = Math.hypot(a[0] - b[0], a[2] - b[2]);
    if (Math.abs(away - distance) > 1.5 || a[1] !== b[1] || !walkable(a, b) || !clearView([a[0], a[1] + 1.6, a[2]], [b[0], b[1] + 1.6, b[2]])) continue;
    const sim = new Simulation(out.length * 31 + distance);
    sim.match.phaseEndTick = 0;
    sim.step();
    const [me, foe] = sim.players;
    Object.assign(me.state, freshPlayer(MAP.spawns[0], pistols), { x: a[0], y: a[1], z: a[2] });
    Object.assign(foe.state, freshPlayer(MAP.spawns[1], pistols), { x: b[0], y: b[1], z: b[2] });
    // It looks roughly the right way.
    me.yaw = packYaw(Math.atan2(a[0] - b[0], a[2] - b[2]) + (random() - 0.5) * 1.2);
    const facing = packYaw(Math.atan2(b[0] - a[0], b[2] - a[2]));
    me.bot = new Bot(level, 0, out.length + 77);
    const m: Meeting = { firstShot: Infinity, kill: Infinity };
    let side: number = BTN.left;
    for (let t = 1; t <= 10 * TICK_RATE && m.kill === Infinity; t++) {
      if (random() < 1 / 28) side = side === BTN.left ? BTN.right : BTN.left;
      foe.queue.push([{ seq: t, buttons: moving ? side : 0, yaw: facing, pitch: 0, viewTime: 0 }]);
      foe.events = [];
      sim.step();
      if (me.state.shotNumber > 0) m.firstShot = Math.min(m.firstShot, t / TICK_RATE);
      if (foe.state.hp <= 0) m.kill = t / TICK_RATE;
    }
    out.push(m);
  }
  return out;
}

if (import.meta.main && process.argv[2] === 'range') {
  const tries = Number(process.argv[3] ?? 150);
  const s = (values: number[], p: number): string => percentile(values, p).toFixed(2).padStart(5);
  for (const [moving, pistols] of [[false, false], [true, false], [true, true]] as const) {
    for (const level of BOT_LEVELS) {
      const cells = [5, 10, 18].map((d) => {
        const all = meet(level, d, moving, tries, pistols);
        const [shot, kill] = [all.map((m) => m.firstShot), all.map((m) => m.kill)];
        return `${d} m: shot ${s(shot, 0.5)}, kill ${s(kill, 0.25)} ${s(kill, 0.5)} ${s(kill, 0.75)}`;
      });
      console.log(`${pistols ? 'pistol' : 'rifle '} ${moving ? 'stepping' : 'standing'}  ${level.padEnd(6)}  ${cells.join('  |  ')}`);
    }
  }
} else if (import.meta.main) {
  const rounds = Number(process.argv[2] ?? 60);
  const show = (a: BotLevel, b: BotLevel): void => {
    const t = duel([a, b], rounds, 11);
    const pct = (n: number, of: number): string => `${Math.round((100 * n) / Math.max(1, of))}%`;
    console.log(`${a.padEnd(6)} vs ${b.padEnd(6)}  wins ${pct(t.wins[0], rounds).padStart(4)} : ${pct(t.wins[1], rounds).padEnd(4)} draws ${t.draws}  by kill ${pct(t.kills, rounds)}  `
      + `round ${(t.seconds / rounds).toFixed(1)} s  shots that hit ${pct(t.hits[0], t.shots[0])} / ${pct(t.hits[1], t.shots[1])}  heads ${pct(t.heads[0], t.hits[0])} / ${pct(t.heads[1], t.hits[1])}  ${((1000 * t.ms) / t.steps).toFixed(0)} µs a step`);
  };
  BOT_LEVELS.forEach((a, i) => BOT_LEVELS.slice(i).forEach((b) => show(a, b)));
}
