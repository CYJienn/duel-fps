import { describe, expect, it } from 'vitest';
import { clockText, roundText, type RoundView } from '../../src/client/ui/roundText.ts';
import { Simulation } from '../../src/server/simulation.ts';
import { KNIFE, MATCH, TICK_RATE, WEAPONS } from '../../src/shared/config.ts';
import { MAP } from '../../src/shared/map.ts';
import {
  cloneMatch, FREEZE_TICKS, isPistolRound, isRevealed, matchWinner, newMatch, RESULT_TICKS, resumeMatch, REVEAL_TICKS, ROUND_TICKS,
  spawnIndex, stepMatch, type MatchChange, type MatchState,
} from '../../src/shared/match.ts';
import { packYaw } from '../../src/shared/math.ts';
import { BTN } from '../../src/shared/movement.ts';

/** Drives the rules through time without a simulation. */
class Referee {
  tick = 0;
  m: MatchState = newMatch(0);
  /** Runs until the next change and returns it with the ticks it took. */
  next(hp: [number, number] = [100, 100], active = true): [MatchChange, number] {
    for (let n = 1; n < 10_000; n++) {
      const change = stepMatch(this.m, ++this.tick, hp, active);
      if (change) return [change, n];
    }
    throw new Error('nothing happened');
  }
  /** One round from freeze to the end of the result screen. */
  round(hp: [number, number], active = true): MatchChange {
    expect(this.next()[0]).toBe('live');
    expect(this.next(hp, active)[0]).toBe('roundEnd');
    return this.next()[0];
  }
}

describe('a round', () => {
  it('has a 3 s freeze, 60 s of play and a 3 s result', () => {
    const r = new Referee();
    expect(r.next()).toEqual(['live', 180]);
    expect(r.next()).toEqual(['roundEnd', 3600]);
    expect(r.next()).toEqual(['freeze', 180]);
    expect([FREEZE_TICKS, ROUND_TICKS, RESULT_TICKS]).toEqual([180, 3600, 180]);
  });

  it('shows both positions from 45 s on, and only during play', () => {
    expect(REVEAL_TICKS).toBe(15 * 60);
    expect(isRevealed('live', 901)).toBe(false);
    expect(isRevealed('live', 900)).toBe(true);
    expect(isRevealed('roundEnd', 0)).toBe(false);
    expect(isRevealed('freeze', 0)).toBe(false);
  });

  it.each([
    ['a kill by seat 0', [40, 0], 0, 'kill', [1, 0]],
    ['a kill by seat 1', [0, 1], 1, 'kill', [0, 1]],
    ['more health at the end', [63, 40], 0, 'time', [1, 0]],
    ['less health at the end', [1, 100], 1, 'time', [0, 1]],
    ['equal health at the end', [55, 55], null, 'equal', [0, 0]],
    ['both dying in one tick', [0, 0], null, 'trade', [0, 0]],
  ] as const)('is decided by %s', (_, hp, winner, reason, score) => {
    const r = new Referee();
    r.next();
    const [change, took] = r.next([...hp]);
    expect(change).toBe('roundEnd');
    expect(took).toBe(reason === 'kill' || reason === 'trade' ? 1 : ROUND_TICKS);
    expect(r.m.result).toEqual({ winner, reason, hp: [...hp] });
    expect(r.m.score).toEqual(score);
    r.next();
    // A draw is played again as the same round, so with the same sides and weapons.
    expect(r.m.round).toBe(winner === null ? 1 : 2);
    expect(r.m.life).toBe(1);
  });
});

describe('a match', () => {
  it('goes to the first player with 7 rounds, after the last result was shown', () => {
    const r = new Referee();
    for (let i = 0; i < 6; i++) {
      expect(r.round([100, 0])).toBe('freeze');
      expect(r.round([0, 100])).toBe('freeze');
    }
    expect([r.m.score, r.m.round, matchWinner(r.m)]).toEqual([[6, 6], 13, null]);
    expect(r.round([0, 9])).toBe('over');
    expect([r.m.score, matchWinner(r.m)]).toEqual([[6, 7], 1]);
  });

  it('swaps the spawns every round and plays rounds 1 and 7 with pistols', () => {
    for (let round = 1; round <= 13; round++) {
      expect(spawnIndex(0, round)).not.toBe(spawnIndex(1, round));
      expect(spawnIndex(0, round)).not.toBe(spawnIndex(0, round + 1));
      expect(isPistolRound(round)).toBe(round === 1 || round === 7);
    }
  });

  it('ends after 3 replays without any input, but never while somebody plays', () => {
    const idle = new Referee();
    const changes = [1, 2, 3, 4].map(() => idle.round([100, 100], false));
    expect(changes).toEqual(['freeze', 'freeze', 'freeze', 'over']);
    expect(matchWinner(idle.m)).toBeNull();

    const busy = new Referee();
    for (let i = 0; i < 20; i++) expect(busy.round([100, 100], i % 4 === 3)).toBe('freeze');
    expect(MATCH.idleReplays).toBe(3);
  });

  it('keeps the remaining time through a pause, but starts a new freeze', () => {
    const r = new Referee();
    r.next();
    r.tick += 1000;
    const m = cloneMatch(r.m);
    expect(resumeMatch(m, r.tick, true)).toBe(true);
    expect(m).toMatchObject({ phase: 'freeze', phaseEndTick: r.tick + FREEZE_TICKS, liveTicks: 2600, life: 0 });
    // Paused again during that freeze.
    expect(resumeMatch(m, r.tick + 50, true)).toBe(true);
    expect(m.liveTicks).toBe(2600);
    expect(stepMatch(m, m.phaseEndTick, [1, 1], true)).toBe('live');
    expect(m.phaseEndTick).toBe(r.tick + 50 + FREEZE_TICKS + 2600);
  });

  it('starts the round over when the server lost the positions', () => {
    const r = new Referee();
    r.round([100, 0]);
    r.next();
    const m = cloneMatch(r.m);
    expect(resumeMatch(m, r.tick, false)).toBe(false);
    expect(m).toMatchObject({ phase: 'freeze', round: 2, score: [1, 0], liveTicks: ROUND_TICKS, life: 2 });
  });

  it('goes on to the next round when the pause came during a result', () => {
    const r = new Referee();
    r.next();
    r.next([0, 50]);
    expect(resumeMatch(r.m, r.tick, true)).toBe(false);
    expect(r.m).toMatchObject({ phase: 'freeze', round: 2, score: [0, 1], result: null });
  });
});

describe('rounds in the simulation', () => {
  const run = (sim: Simulation, phase: string): void => {
    for (let n = 0; sim.match.phase !== phase; n++) {
      if (n > 5000) throw new Error(`never reached ${phase}`);
      sim.step();
    }
  };
  const press = (sim: Simulation, seat: 0 | 1, buttons: number): void => {
    const { queue } = sim.players[seat];
    queue.push([{ seq: queue.ackSeq + 1, buttons, yaw: 0, pitch: 0, viewTime: 0 }]);
  };

  it('starts with pistols and no helmets, then rifles and helmets on the other side', () => {
    const sim = new Simulation(1);
    expect(sim.players.map((p) => p.state.x)).toEqual([MAP.spawns[0].x, MAP.spawns[1].x]);
    for (const p of sim.players) expect(p.state).toMatchObject({ slot: 1, mags: [0, 13], spare: [0, 39], helmet: false, armour: 100 });
    run(sim, 'live');
    press(sim, 0, BTN.slot1);
    sim.step();
    expect(sim.players[0].state.slot).toBe(1);

    Object.assign(sim.players[1].state, { hp: 0 });
    sim.players[0].state.hp = 20;
    run(sim, 'roundEnd');
    run(sim, 'freeze');
    expect(sim.match).toMatchObject({ round: 2, score: [1, 0] });
    expect(sim.players.map((p) => p.state.x)).toEqual([MAP.spawns[1].x, MAP.spawns[0].x]);
    expect(sim.players.map((p) => p.yaw)).toEqual([packYaw(MAP.spawns[1].yaw), packYaw(MAP.spawns[0].yaw)]);
    for (const p of sim.players) {
      expect(p.state).toMatchObject({ hp: 100, armour: 100, helmet: true, slot: 0, mags: [30, 13], spare: [90, 39], life: 1 });
    }
  });

  it('holds players still during the freeze, but lets them change weapon', () => {
    const sim = new Simulation(1);
    sim.players[0].state.hp = 0;
    run(sim, 'live');
    run(sim, 'freeze');
    const { x, z } = sim.players[0].state;
    for (let i = 0; i < 60; i++) {
      press(sim, 0, BTN.forward | BTN.jump | BTN.fire | (i === 0 ? BTN.slot2 : 0));
      sim.step();
    }
    expect(sim.players[0].state).toMatchObject({ x, y: 0, slot: 1, mags: [30, 13] });
    expect(sim.players[0].state.z).toBeCloseTo(z, 9);
  });

  it('a knife kills with one slice, and both players are told with what', () => {
    const sim = new Simulation(1);
    sim.players[0].state.hp = 0;
    run(sim, 'live');
    run(sim, 'freeze');
    // Nobody slices before the start, not even with the other mouse button.
    press(sim, 0, BTN.slot3);
    for (let i = 0; i < 60; i++) {
      sim.step();
      press(sim, 0, BTN.fire | BTN.aim);
    }
    expect(sim.players[0].state).toMatchObject({ slot: KNIFE, shotNumber: 0 });
    run(sim, 'live');
    const slice = (gap: number): void => {
      Object.assign(sim.players[0].state, { x: 7.5, z: 0 });
      Object.assign(sim.players[1].state, { x: 7.5 + gap, z: 0, vx: 0, vz: 0 });
      for (let i = 0; i < TICK_RATE; i++) sim.step();
      for (const p of sim.players) p.events = [];
      const { queue } = sim.players[0];
      queue.push([{ seq: queue.ackSeq + 1, buttons: BTN.fire, yaw: packYaw(-Math.PI / 2), pitch: 0, viewTime: sim.tick * 256 }]);
      sim.step();
    };
    slice(2.6);
    expect(sim.players[1].state.hp).toBe(100);
    expect(sim.players[1].events).toMatchObject([{ t: 'shot', seat: 0, slot: KNIFE, target: 'none' }]);
    slice(1.3);
    expect(sim.players[1].state).toMatchObject({ hp: 0 });
    const kill = { t: 'kill', seat: 0, slot: KNIFE, headshot: false };
    expect(sim.players[0].events).toContainEqual(kill);
    expect(sim.players[1].events).toContainEqual(kill);
    expect(sim.match.phase).toBe('roundEnd');
    expect(WEAPONS[KNIFE].magazine).toBe(0);
  });

  it('nobody can be hurt once the round is decided', () => {
    const sim = new Simulation(1);
    run(sim, 'live');
    Object.assign(sim.players[0].state, { x: 7.5, z: 0, hp: 50 });
    Object.assign(sim.players[1].state, { x: 11.7, z: 0 });
    sim.match.phaseEndTick = sim.tick + 1;
    run(sim, 'roundEnd');
    expect(sim.match.result).toMatchObject({ winner: 1, reason: 'time', hp: [50, 100] });
    for (let i = 0; i < 100; i++) {
      const { queue } = sim.players[0];
      queue.push([{ seq: queue.ackSeq + 1, buttons: i % 20 === 0 ? BTN.fire : 0, yaw: packYaw(-Math.PI / 2), pitch: 0, viewTime: sim.tick * 256 }]);
      sim.step();
    }
    expect(sim.players[0].state.mags[1]).toBeLessThan(13);
    expect(sim.players[1].state.hp).toBe(100);
  });

  it('spare ammunition runs out', () => {
    const sim = new Simulation(1);
    run(sim, 'live');
    const p = sim.players[0].state;
    let shots = 0;
    for (let i = 0; i < 3400; i++) {
      const before = p.shotNumber;
      press(sim, 0, i % 12 === 0 ? BTN.fire : 0);
      sim.step();
      if (p.shotNumber !== before) shots++;
    }
    expect(shots).toBe(13 + 39);
    expect([p.mags[1], p.spare[1]]).toEqual([0, 0]);
  });
});

describe('what the screen says', () => {
  const view = (over: Partial<RoundView>, result: RoundView['round']['result'] = null): RoundView => ({
    phase: 'live', round: { number: 3, liveTicks: ROUND_TICKS, result }, score: [2, 1], seat: 0, opponent: 'Ben', ticksLeft: 90, ...over,
  });

  it('announces the round', () => {
    expect(roundText(view({ phase: 'freeze' }))).toEqual({ title: 'Round 3', detail: 'Starting in 2' });
    const pistol = view({ phase: 'freeze', round: { number: 7, liveTicks: ROUND_TICKS, result: null } });
    expect(roundText(pistol).detail).toBe('Pistols only, no helmets. Starting in 2');
    const later = view({ phase: 'freeze', round: { number: 3, liveTicks: 700, result: null } });
    expect(roundText(later).title).toBe('Round 3 continues');
    expect(roundText(view({}))).toEqual({ title: '', detail: '' });
  });

  it('gives each player their own side of the result', () => {
    const killed = { winner: 0, reason: 'kill', hp: [30, 0] } as const;
    const time = { winner: 1, reason: 'time', hp: [30, 77] } as const;
    const end = (seat: number, r: typeof killed | typeof time, score: [number, number] = [2, 1]) =>
      roundText(view({ phase: 'roundEnd', seat, score }, { ...r, hp: [...r.hp] }));
    expect(end(0, killed)).toEqual({ title: 'You win the round', detail: 'You killed Ben' });
    expect(end(1, killed)).toEqual({ title: 'You lose the round', detail: 'Ben killed you' });
    expect(end(0, time).detail).toBe('Time is up. Health 30 against 77');
    expect(end(1, time).detail).toBe('Time is up. Health 77 against 30');
    expect(end(0, killed, [7, 4]).title).toBe('You win the match');
    expect(roundText(view({ phase: 'roundEnd' }, { winner: null, reason: 'trade', hp: [0, 0] })).title).toBe('Draw');
  });

  it('shows the time as minutes and seconds', () => {
    expect(clockText(view({ phase: 'freeze' }), 0)).toBe('1:00');
    expect(clockText(view({ ticksLeft: 541 }), 0)).toBe('0:10');
    expect(clockText(view({ phase: 'roundEnd', ticksLeft: 100 }), 1500)).toBe('0:25');
    expect(clockText(view({ ticksLeft: 0 }), 0)).toBe('0:00');
    // The last tick of play was still on screen when the time ran out.
    expect(clockText(view({ phase: 'roundEnd' }, { winner: 0, reason: 'time', hp: [9, 5] }), 2)).toBe('0:00');
  });
});
