import { describe, expect, it } from 'vitest';
import { BodyBuffer } from '../../src/client/net/interpolation.ts';
import { Prediction } from '../../src/client/net/prediction.ts';
import { ServerClock } from '../../src/client/net/clock.ts';
import { REWIND_MAX_TICKS } from '../../src/server/lagComp.ts';
import { Simulation } from '../../src/server/simulation.ts';
import { TickClock } from '../../src/server/tickLoop.ts';
import { NET, TICK_MS, type Slot } from '../../src/shared/config.ts';
import { HOME } from '../../src/shared/map.ts';
import { RESULT_TICKS } from '../../src/shared/match.ts';
import { packPitch, packYaw } from '../../src/shared/math.ts';
import { BTN, eyeHeight } from '../../src/shared/movement.ts';
import { freshPlayer } from '../../src/shared/player.ts';
import {
  decodeInput, decodeSnapshot, encodeInput, encodeSnapshot, type Command,
} from '../../src/shared/protocol.ts';
import { strikeFirst } from '../../src/shared/strike.ts';
import type { Shot } from '../../src/shared/weapons.ts';

/** Both players in the open space at the east end, facing each other 4.2 m apart. */
function place(sim: Simulation): void {
  sim.match.phase = 'live';
  sim.match.phaseEndTick = 1e9;
  sim.players[0]!.state = { ...freshPlayer(HOME.spawns[0]), x: 7.5, z: 0 };
  sim.players[5]!.state = { ...freshPlayer(HOME.spawns[1]), x: 11.7, z: 0 };
}

/**
 * A full match in virtual time: the real server simulation, the real message formats and the real
 * client smoothing and prediction, with delay in between. The shooter aims at what its own screen
 * shows, plus "lead" metres sideways.
 */
type Hitch = { where: 'browser' | 'network' | 'server'; ms: number };

function shootAtStrafer(rtt: number, lead: number, seconds = 60, jitter = 4, slot: Slot = 0, hitch?: Hitch) {
  // Every 1.7 s something pauses, at a different moment of the firing rhythm each time.
  const paused = (where: Hitch['where'], now: number): boolean => hitch?.where === where && now > 2000 && now % 1700 < hitch.ms;
  const serverClock = new TickClock(0, TICK_MS, NET.maxCatchUpSteps);
  let lastFrameAt = 0;
  const sim = new Simulation({ seed: 1234, map: HOME, size: 1 });
  place(sim);
  sim.players[0]!.state.slot = slot;
  const clock = new ServerClock();
  const buffer = new BodyBuffer();
  const prediction = new Prediction();
  prediction.seed = 1234;
  const up: { at: number; data: ArrayBuffer }[] = [];
  const down: { at: number; data: ArrayBuffer }[] = [];
  const later = (q: { at: number }[], now: number): number =>
    Math.max(q.at(-1)?.at ?? 0, now + rtt / 2 + Math.random() * jitter);
  const mine = new Map<number, Shot>();
  /** Shots that hit on the shooter's screen, fired when nothing was paused and the news of the last pause had arrived. */
  const calm = new Set<number>();
  let pausedAt = -Infinity;
  const result = { fired: 0, confirmed: 0, hits: 0, disagree: 0, calm: 0, refused: 0, corrections: prediction.corrections, rewind: 0 };
  let outbox: Command[] = [];
  let [seq, accumulator, sinceShot, targetSeq, nextFrame, sent] = [0, 0, 0, 0, 0, 0];
  const FRAME = 1000 / 144;

  for (let now = 0; now < seconds * 1000; now++) {
    if (hitch && paused(hitch.where, now)) pausedAt = now;
    // Server
    if (!paused('server', now) && !paused('network', now)) while (up[0] && up[0].at <= now) sim.players[0]!.queue.push(decodeInput(up.shift()!.data)!.commands);
    for (let n = paused('server', now) ? 0 : serverClock.advance(now); n > 0; n--) {
      const t = sim.tick;
      // The target strafes left and right on the server without any delay, and never dies.
      const buttons = Math.floor(t / 42) % 2 ? BTN.left : BTN.right;
      sim.players[5]!.queue.push([{ seq: ++targetSeq, buttons, yaw: packYaw(Math.PI / 2), pitch: 0, viewTime: 0 }]);
      Object.assign(sim.players[5]!.state, { hp: 100, armour: 100, slow: 0 });
      sim.step();
    }
    // After a catch-up burst only the newest state is sent, as in MatchRoom.
    if (sim.tick - sent >= NET.ticksPerSnapshot) {
      sent = sim.tick;
      down.push({ at: later(down, now), data: encodeSnapshot(sim.snapshotFor(0, now)) });
    }
    // Browser
    while (down[0] && down[0].at <= now && !paused('browser', now) && !paused('network', now)) {
      const s = decodeSnapshot(down.shift()!.data)!;
      clock.onSnapshot(s.tick, now);
      prediction.onSnapshot(s.you!, s.ackSeq);
      buffer.push(s.tick, s.bodies[0] ?? null);
      for (const e of s.events) {
        if (e.t === 'hit') result.hits++;
        const shot = e.t === 'shot' && mine.get(e.number);
        if (shot) result.confirmed++;
        if (!shot || e.t !== 'shot') continue;
        if (calm.has(e.number) && e.target !== 'player') result.refused++;
        const along = (e.to[0] - shot.origin[0]) * shot.dir[0] + (e.to[1] - shot.origin[1]) * shot.dir[1] + (e.to[2] - shot.origin[2]) * shot.dir[2];
        const off = Math.hypot(e.to[0] - shot.origin[0] - shot.dir[0] * along, e.to[1] - shot.origin[1] - shot.dir[1] * along, e.to[2] - shot.origin[2] - shot.dir[2] * along);
        if (off > 0.01) result.disagree++;
      }
    }
    if (now < nextFrame || paused('browser', now)) continue;
    nextFrame = Math.max(nextFrame + FRAME, now);
    const frameMs = now - lastFrameAt;
    lastFrameAt = now;
    const view = buffer.at(clock.viewTick(now));
    accumulator = Math.min(accumulator + frameMs, 250);
    while (accumulator >= TICK_MS) {
      accumulator -= TICK_MS;
      const me = prediction.state;
      if (!me || !view) continue;
      const [dx, dy, dz] = [view.x - me.x, view.y + 1.3 - me.y - eyeHeight(me.crouch), view.z + lead - me.z];
      const fire = ++sinceShot >= 40 && now > 2000;
      if (fire) sinceShot = 0;
      const command: Command = {
        seq: ++seq, buttons: fire ? BTN.fire : 0,
        yaw: packYaw(Math.atan2(-dx, -dz)), pitch: packPitch(Math.atan2(dy, Math.hypot(dx, dz))),
        viewTime: Math.round(view.tick * 256),
      };
      const shot = prediction.apply(command);
      if (shot) {
        mine.set(shot.number, shot);
        result.fired++;
        if (now - pausedAt > rtt + 50 && strikeFirst(HOME.solids, shot, [view]).hit) {
          calm.add(shot.number);
          result.calm++;
        }
      }
      outbox.push(command);
      if (outbox.length === 2) {
        up.push({ at: later(up, now), data: encodeInput({ lastTick: 0, pingStamp: 0, commands: outbox }) });
        outbox = [];
      }
    }
  }
  return { ...result, rewind: sim.rewindMs };
}

describe('lag compensation', () => {
  it.each([0, 30, 150])('with %i ms delay, shots aimed at a strafing target hit', (rtt) => {
    const r = shootAtStrafer(rtt, 0);
    console.log(`[${rtt} ms] ${r.hits} of ${r.fired} aimed shots hit; furthest rewind ${r.rewind.toFixed(0)} ms; ${r.disagree} shots drawn differently`);
    expect(r.fired).toBeGreaterThan(75);
    // The last shots may still be on their way when the clock stops.
    expect(r.hits).toBeGreaterThanOrEqual(r.fired - 3);
    expect(r.disagree).toBe(0);
    expect(r.rewind).toBeLessThan(400);
  });

  it.each([0, 150])('with %i ms delay, shots aimed 2 m ahead all miss', (rtt) => {
    for (const lead of [2, -2]) {
      const r = shootAtStrafer(rtt, lead, 40);
      expect(r.fired).toBeGreaterThan(50);
      expect(r.hits).toBe(0);
    }
  });

  it.each([
    { where: 'browser', ms: 200 }, { where: 'network', ms: 200 }, { where: 'server', ms: 160 },
  ] as const)('a pause of $ms ms in the $where loses no shots', (hitch) => {
    for (const rtt of [30, 150]) {
      const r = shootAtStrafer(rtt, 0, 60, 4, 0, hitch);
      console.log(`[${rtt} ms, ${hitch.where} pauses ${hitch.ms} ms] fired ${r.fired}, reached the server ${r.confirmed}, hit ${r.hits}; furthest rewind ${r.rewind.toFixed(0)} ms`);
      // The last shot may still be on its way when the clock stops.
      expect(r.confirmed).toBeGreaterThanOrEqual(r.fired - 1);
    }
  });

  it.each([0, 30, 150])('with %i ms delay, a server that stood still judges the next shots by the picture again', (rtt) => {
    // Longer than it can catch up, so it throws time away and its clock falls behind.
    const r = shootAtStrafer(rtt, 0, 60, 4, 1, { where: 'server', ms: 450 });
    console.log(`[${rtt} ms, server stands still 450 ms] ${r.refused} of ${r.calm} shots refused that hit on the screen`);
    expect(r.calm).toBeGreaterThan(30);
    expect(r.refused).toBe(0);
  });

  it('never rewinds past the cap, even for a dishonest browser', () => {
    expect(REWIND_MAX_TICKS).toBe(24);
    /** The target steps out of the line of fire at tick 40. Fire at tick 41 + wait, claiming to see viewTick. */
    const hitsWhen = (wait: number, viewTick: number): number => {
      const sim = new Simulation({ seed: 1, map: HOME, size: 1 });
      place(sim);
      while (sim.tick < 40 + wait) {
        if (sim.tick === 39) sim.players[5]!.state.z = 3.5;
        sim.step();
      }
      const p = sim.players[0]!;
      p.queue.push([{ seq: 1, buttons: BTN.fire, yaw: packYaw(-Math.PI / 2), pitch: packPitch(-0.08), viewTime: viewTick * 256 }]);
      sim.step();
      return p.events.filter((e) => e.t === 'hit').length;
    };
    expect(hitsWhen(10, 35)).toBe(1);
    expect(hitsWhen(10, 45)).toBe(0);
    expect(hitsWhen(30, 35)).toBe(0);
    expect(hitsWhen(30, 0)).toBe(0);
    expect(hitsWhen(10, 0xffffff)).toBe(0);
  });
});

describe('server combat rules', () => {
  const west = packYaw(Math.PI / 2);
  const east = packYaw(-Math.PI / 2);
  const setup = (): Simulation => {
    const sim = new Simulation({ seed: 5, map: HOME, size: 1 });
    place(sim);
    for (let i = 0; i < 30; i++) sim.step();
    return sim;
  };
  const push = (sim: Simulation, seat: 0 | 5, buttons: number, pitch = -0.08): void => {
    const { queue } = sim.players[seat]!;
    queue.push([{ seq: queue.ackSeq + 1, buttons, yaw: seat === 0 ? east : west, pitch: packPitch(pitch), viewTime: sim.tick * 256 }]);
  };

  it('two players who kill each other in the same tick both die, and the round goes to the attacker', () => {
    const sim = setup();
    for (const p of [sim.players[0]!, sim.players[5]!]) p.state.hp = 10;
    push(sim, 0, BTN.fire);
    push(sim, 5, BTN.fire);
    sim.step();
    expect(sim.seats.map((s) => sim.players[s]!.state.hp)).toEqual([0, 0]);
    expect(sim.match).toMatchObject({ phase: 'roundEnd', score: [1, 0], result: { winner: 0, reason: 'kill' } });
  });

  it('a dead player cannot shoot or move, and is out of reach in the next round', () => {
    const sim = setup();
    const victim = sim.players[5]!;
    victim.state.hp = 10;
    push(sim, 0, BTN.fire);
    sim.step();
    expect(victim.state.hp).toBe(0);
    const { x } = victim.state;
    const shots = victim.state.shotNumber;
    for (let i = 0; i < 20; i++) {
      push(sim, 5, BTN.fire | BTN.forward);
      push(sim, 0, i % 12 === 0 ? BTN.fire : 0);
      sim.step();
    }
    expect([victim.state.x, victim.state.shotNumber, victim.state.hp]).toEqual([x, shots, 0]);
    expect(sim.match.score).toEqual([1, 0]);
    for (let i = 0; i < RESULT_TICKS; i++) sim.step();
    expect(victim.state).toMatchObject({ hp: 100, armour: 0, primary: null, life: 1, mags: [0, 13] });
    expect(sim.layout.defend.some((d) => d.x === victim.state.x && d.z === victim.state.z)).toBe(true);
    // Shooting where the body was a moment ago does nothing.
    sim.match.phase = 'live';
    sim.match.phaseEndTick = 1e9;
    Object.assign(sim.players[0]!.state, { x: 7.5, z: 0 });
    push(sim, 0, BTN.fire);
    sim.step();
    expect(victim.state.hp).toBe(100);
  });

  it('walls stop bullets', () => {
    const sim = setup();
    Object.assign(sim.players[5]!.state, { x: 16.5, z: 0 });
    for (let i = 0; i < 70; i++) sim.step();
    push(sim, 0, BTN.fire);
    sim.step();
    const shot = sim.players[0]!.events.find((e) => e.t === 'shot');
    expect(shot).toMatchObject({ target: 'world' });
    expect(sim.players[5]!.state.hp).toBe(100);
  });

  it('tells each player only what that player should know', () => {
    const sim = setup();
    for (const p of [sim.players[0]!, sim.players[5]!]) p.events = [];
    push(sim, 0, BTN.fire);
    sim.step();
    expect(sim.players[0]!.events.map((e) => e.t)).toEqual(['shot', 'hit']);
    expect(sim.players[5]!.events.map((e) => e.t)).toEqual(['shot', 'damaged']);
    const damaged = sim.players[5]!.events[1];
    expect(damaged?.t === 'damaged' && damaged.fromYaw).toBe(west);
    expect(sim.snapshotFor(0, 0).bodies).toMatchObject([{ seat: 5, hp: 0, alive: true }]);
    expect(sim.players[5]!.state.slow).toBeGreaterThan(0);
  });

  it('carries on exactly after a save', () => {
    const sim = setup();
    push(sim, 0, BTN.fire);
    sim.step();
    const back = new Simulation({ seed: 5, map: HOME, size: 1 }, structuredClone(sim.save()));
    expect(back.match).toMatchObject({ phase: 'freeze', round: 1, score: [0, 0] });
    expect(back.players[0]!.state).toEqual(sim.players[0]!.state);
    expect(back.players[5]!.state).toEqual(sim.players[5]!.state);
  });
});
