// Measures the bots faster than real time. Used to set BOT and TEAM_BOT in src/shared/config.ts.
//   node tools/arena.ts [rounds] [map] [mode]    whole matches between bots, for every team size
//   node tools/arena.ts levels [rounds]          every level against every other, 1v1
//   node tools/arena.ts range [tries]            one bot meets a player who does not shoot back
import { Bot } from '../src/server/bot/bot.ts';
import { Simulation } from '../src/server/simulation.ts';
import { BOT_LEVELS, isMode, TEAM, teamOf, TICK_RATE, type BotLevel, type Mode, type TeamSize } from '../src/shared/config.ts';
import { HOME, isMapId, MAP_IDS, MAPS, type GameMap } from '../src/shared/map.ts';
import { attackersIn } from '../src/shared/match.ts';
import { packYaw, percentile } from '../src/shared/math.ts';
import { BTN } from '../src/shared/movement.ts';
import { navOf } from '../src/shared/nav.ts';
import { freshPlayer, FULL_KIT, NOTHING } from '../src/shared/player.ts';
import { shotRandom } from '../src/shared/rng.ts';

export interface Tally {
  rounds: number;
  /** By team. */
  wins: [number, number];
  draws: number;
  /** Big guns carried into the rounds, by kind. */
  guns: Record<number, number>;
  attackers: number;
  planted: number;
  reasons: Record<string, number>;
  seconds: number;
  shots: [number, number];
  hits: [number, number];
  heads: [number, number];
  /** Bots that never went anywhere in a round. */
  still: number;
  steps: number;
  ms: number;
  worstMs: number;
}

/** Plays until this many rounds are over. */
export function play(map: GameMap, size: TeamSize, levels: readonly [BotLevel, BotLevel], rounds: number, seed: number, mode: Mode = 'classic'): Tally {
  const t: Tally = { rounds: 0, wins: [0, 0], draws: 0, guns: {}, attackers: 0, planted: 0, reasons: {}, seconds: 0, shots: [0, 0], hits: [0, 0], heads: [0, 0], still: 0, steps: 0, ms: 0, worstMs: 0 };
  for (let match = 0; t.rounds < rounds; match++) {
    const sim = new Simulation({ seed: (seed * 7919 + match * 104_729) >>> 0, map, size, mode });
    for (const s of sim.seats) sim.setBot(s, new Bot(levels[teamOf(s)!], s, seed + match * 31 + 5000 * s));
    let live = 0;
    let planted = false;
    const from = new Map<number, [number, number, number]>();
    while (t.rounds < rounds) {
      for (const s of sim.seats) {
        const team = teamOf(s)!;
        if (sim.players[s]!.state.hp > 0) for (const e of sim.players[s]!.events) {
          if (e.t === 'shot' && e.seat === s) t.shots[team]++;
          if (e.t === 'hit') t.hits[team]++;
          if (e.t === 'hit' && e.part === 'head') t.heads[team]++;
        }
        const { x, z } = sim.players[s]!.state;
        const f = from.get(s);
        if (f) f[2] = Math.max(f[2], Math.hypot(x - f[0], z - f[1]));
      }
      const before = performance.now();
      sim.step();
      const took = performance.now() - before;
      t.ms += took;
      if (sim.tick > 60) t.worstMs = Math.max(t.worstMs, took);
      t.steps++;
      planted ||= sim.match.bomb.state === 'planted';
      const { change } = sim;
      sim.change = null;
      if (change === 'live') {
        live = sim.tick;
        planted = false;
        for (const s of sim.seats) {
          const { x, z, primary } = sim.players[s]!.state;
          from.set(s, [x, z, 0]);
          t.guns[primary ?? 1] = (t.guns[primary ?? 1] ?? 0) + 1;
        }
      }
      if (change === 'roundEnd') {
        const r = sim.match.result!;
        // Bots do not count as somebody who plays, and without this every match would end after three rounds.
        sim.match.idleRounds = 0;
        t.rounds++;
        if (r.winner === null) t.draws++;
        else t.wins[r.winner]++;
        const attack = attackersIn(sim.match.round, sim.match);
        if (r.winner === attack) t.attackers++;
        if (planted) t.planted++;
        const how = r.reason === 'kill' ? (r.winner === attack ? 'defenders dead' : 'attackers dead') : r.reason;
        t.reasons[how] = (t.reasons[how] ?? 0) + 1;
        t.seconds += (sim.tick - live) / TICK_RATE;
        if (sim.tick - live > 15 * TICK_RATE) for (const s of sim.seats) if (from.get(s)![2] < 1.5) t.still++;
      }
      if (change === 'over') break;
    }
  }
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
  const nav = navOf(HOME);
  const places = nav.reachable();
  const out: Meeting[] = [];
  while (out.length < tries) {
    const [a, b] = [places[Math.floor(random() * places.length)]!, places[Math.floor(random() * places.length)]!];
    const away = Math.hypot(a[0] - b[0], a[2] - b[2]);
    if (Math.abs(away - distance) > 1.5 || a[1] !== b[1] || !nav.walkable(a, b) || !nav.clearView([a[0], a[1] + 1.6, a[2]], [b[0], b[1] + 1.6, b[2]])) continue;
    const sim = new Simulation({ seed: out.length * 31 + distance, map: HOME, size: 1 });
    sim.match.phaseEndTick = 0;
    sim.step();
    const [me, foe] = [sim.players[0]!, sim.players[TEAM.size]!];
    Object.assign(me.state, freshPlayer(HOME.spawns[0], pistols ? NOTHING : FULL_KIT), { x: a[0], y: a[1], z: a[2] });
    Object.assign(foe.state, freshPlayer(HOME.spawns[1], pistols ? NOTHING : FULL_KIT), { x: b[0], y: b[1], z: b[2] });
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
  const levels = process.argv[2] === 'levels';
  const rounds = Number(process.argv[levels ? 3 : 2] ?? 60);
  const only = process.argv[levels ? 4 : 3];
  const last = process.argv[4];
  const mode = !levels && isMode(last) ? last : 'classic';
  const pct = (n: number, of: number): string => `${Math.round((100 * n) / Math.max(1, of))}%`.padStart(4);
  const show = (map: GameMap, size: TeamSize, a: BotLevel, b: BotLevel): void => {
    const t = play(map, size, [a, b], rounds, 11, mode);
    const armed = Object.values(t.guns).reduce((x, y) => x + y, 0);
    console.log(`${map.id.padEnd(8)} ${size}v${size} ${a.padEnd(6)} - ${b.padEnd(6)} wins ${pct(t.wins[0], t.rounds)}:${pct(t.wins[1], t.rounds)}  attackers ${pct(t.attackers, t.rounds)}  planted ${pct(t.planted, t.rounds)}  draws ${pct(t.draws, t.rounds)}  round ${(t.seconds / t.rounds).toFixed(0)} s  `
      + `${Object.entries(t.reasons).map(([k, n]) => `${k} ${pct(n, t.rounds).trim()}`).join(', ')}  hits ${pct(t.hits[0], t.shots[0])}/${pct(t.hits[1], t.shots[1])}  rifle/sniper/heavy/none ${[0, 3, 4, 1].map((g) => pct(t.guns[g] ?? 0, armed).trim()).join('/')}  still ${t.still}  step ${(t.ms / t.steps).toFixed(3)} ms, worst ${t.worstMs.toFixed(1)}`);
  };
  if (levels) BOT_LEVELS.forEach((a, i) => BOT_LEVELS.slice(i).forEach((b) => show(only && isMapId(only) ? MAPS[only] : HOME, 1, a, b)));
  else for (const id of MAP_IDS) if (!only || only === id) for (const size of TEAM.sizes) show(MAPS[id], size, 'medium', 'medium');
}
