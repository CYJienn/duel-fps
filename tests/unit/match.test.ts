import { describe, expect, it } from 'vitest';
import { clockText, roundText, type RoundView } from '../../src/client/ui/roundText.ts';
import { Simulation } from '../../src/server/simulation.ts';
import { BOMB, KNIFE, MATCH, PISTOL, RIFLE, SOUND, TICK_RATE, WEAPONS, type Team, type TeamSize } from '../../src/shared/config.ts';
import { DEFUSE_TICKS, FUSE_TICKS, HALF_TICKS, newBomb, PLANT_TICKS } from '../../src/shared/bomb.ts';
import { HOME, MAP_IDS, MAPS, middleOfRect, type GameMap } from '../../src/shared/map.ts';
import {
  attackersIn, cloneMatch, FREEZE_TICKS, isExtraStart, isPistolRound, layoutFor, matchWinner, newMatch, RESULT_TICKS, resumeMatch, roundTicks, sidesChanged,
  stepMatch, SWITCH_TICKS, type MatchChange, type MatchState,
} from '../../src/shared/match.ts';
import { packYaw } from '../../src/shared/math.ts';
import { BTN } from '../../src/shared/movement.ts';

/** Drives the rules through time without a simulation. */
class Referee {
  tick = 0;
  m: MatchState;
  constructor(size: TeamSize = 1) {
    this.m = newMatch(0, size, HOME, 5);
  }
  /** Runs until the next change and returns it with the ticks it took. */
  next(alive: [number, number] = [1, 1], active = true): [MatchChange, number] {
    for (let n = 1; n < 10_000; n++) {
      const change = stepMatch(this.m, ++this.tick, alive, active, HOME, 5);
      if (change) return [change, n];
    }
    throw new Error('nothing happened');
  }
  /** One round from freeze to the end of the result screen. */
  round(winner: Team, active = true): MatchChange {
    expect(this.next()[0]).toBe('live');
    expect(this.next(winner === 0 ? [1, 0] : [0, 1], active)[0]).toBe('roundEnd');
    expect(this.m.result!.winner).toBe(winner);
    return this.next()[0];
  }
}

describe('a round', () => {
  it('has a freeze, time to plant and a result, with more time for larger teams', () => {
    const r = new Referee();
    expect(r.next()).toEqual(['live', SWITCH_TICKS]);
    expect(r.next()).toEqual(['roundEnd', roundTicks(1)]);
    expect(r.next()).toEqual(['freeze', RESULT_TICKS]);
    expect(r.next()).toEqual(['live', FREEZE_TICKS]);
    expect([SWITCH_TICKS, FREEZE_TICKS, RESULT_TICKS]).toEqual([600, 480, 420]);
    expect(([1, 2, 3, 4, 5] as const).map((n) => roundTicks(n) / TICK_RATE)).toEqual([75, 75, 90, 100, 100]);
  });

  // In round 1 team 0 attacks.
  it.each([
    ['the last defender falls', 'carried', [1, 0], 0, 'kill'],
    ['the last attacker falls', 'carried', [0, 1], 1, 'kill'],
    ['everybody falls in one tick', 'carried', [0, 0], 0, 'kill'],
    ['the last defender falls after the plant', 'planted', [1, 0], 0, 'kill'],
    ['the bomb explodes', 'exploded', [0, 2], 0, 'exploded'],
    ['the bomb is defused', 'defused', [2, 1], 1, 'defused'],
    ['the time runs out', 'dropped', [2, 1], 1, 'time'],
  ] as const)('is decided when %s', (_, bomb, alive, winner, reason) => {
    const r = new Referee(2);
    r.next([2, 2]);
    r.m.bomb.state = bomb;
    const [change, took] = r.next([...alive]);
    expect([change, took]).toEqual(['roundEnd', reason === 'time' ? roundTicks(2) : 1]);
    expect(r.m.result).toEqual({ winner, reason });
    expect(r.m.score).toEqual(winner === 0 ? [1, 0] : [0, 1]);
  });

  it('goes on after the plant when all attackers are dead', () => {
    const r = new Referee(2);
    r.next([2, 2]);
    r.m.bomb.state = 'planted';
    for (let i = 0; i < roundTicks(2) + 100; i++) expect(stepMatch(r.m, ++r.tick, [0, 1], true, HOME, 5)).toBeNull();
  });
});

describe('a match', () => {
  it('goes to the first team with 7 rounds, after the last result was shown', () => {
    const r = new Referee();
    for (let i = 0; i < 5; i++) for (const w of [0, 1] as const) expect(r.round(w)).toBe('freeze');
    expect(r.round(0)).toBe('freeze');
    expect([r.m.score, r.m.round, matchWinner(r.m)]).toEqual([[6, 5], 12, null]);
    expect(r.round(0)).toBe('over');
    expect([r.m.score, matchWinner(r.m)]).toEqual([[7, 5], 0]);
  });

  it('is extended to 8 when both teams have won 6', () => {
    for (const [last, score] of [[[1, 1], [6, 8]], [[1, 0, 0], [8, 7]], [[0, 1, 1], [7, 8]]] as const) {
      const r = new Referee();
      for (let i = 0; i < 6; i++) for (const w of [0, 1] as const) expect(r.round(w)).toBe('freeze');
      expect([r.m.score, r.m.round, matchWinner(r.m)]).toEqual([[6, 6], 13, null]);
      last.forEach((w, i) => expect(r.round(w)).toBe(i === last.length - 1 ? 'over' : 'freeze'));
      expect(r.m.score).toEqual(score);
    }
  });

  it('goes to 14 when that was chosen, and to 15 after 13 to 13', () => {
    const r = new Referee();
    Object.assign(r.m, { length: 14, first: 1 });
    for (let i = 0; i < 12; i++) for (const w of [0, 1] as const) expect(r.round(w)).toBe('freeze');
    r.round(0);
    expect([r.m.score, matchWinner(r.m)]).toEqual([[13, 12], null]);
    r.round(1);
    expect([r.m.score, matchWinner(r.m), isExtraStart(r.m.score, r.m)]).toEqual([[13, 13], null, true]);
    expect([r.round(1), r.round(1)]).toEqual(['freeze', 'over']);
    expect([r.m.score, matchWinner(r.m)]).toEqual([[13, 15], 1]);
  });

  it('lets one team attack for 6 rounds, then the other, then both in turn', () => {
    const rounds = (n: number): number[] => Array.from({ length: n }, (_, i) => i + 1);
    const short = { length: 7, first: 0 } as const;
    expect(rounds(15).map((r) => attackersIn(r, short)).join('')).toBe('000000111111010');
    expect(rounds(15).filter((r) => sidesChanged(r, short))).toEqual([7, 13, 14, 15]);
    expect(rounds(15).filter((r) => isPistolRound(r, short))).toEqual([1, 7]);
    // Orange first, and a long match.
    expect(rounds(15).map((r) => attackersIn(r, { length: 7, first: 1 })).join('')).toBe('111111000000101');
    const long = { length: 14, first: 1 } as const;
    expect(rounds(29).map((r) => attackersIn(r, long)).join('')).toBe(`${'1'.repeat(13)}${'0'.repeat(13)}101`);
    expect(rounds(29).filter((r) => isPistolRound(r, long))).toEqual([1, 14]);
  });

  it('draws where the teams start, and gives both teams the same places to attack from', () => {
    for (const id of MAP_IDS) {
      const map = MAPS[id];
      const used = new Set<number>();
      for (let seed = 1; seed < 40; seed++) {
        for (let round = 1; round <= 6; round++) {
          const layout = layoutFor(map, seed, round);
          used.add(layout);
          expect(layoutFor(map, seed, round + 6)).toBe(layout);
        }
        expect(layoutFor(map, seed, 13)).toBe(layoutFor(map, seed, 14));
      }
      expect(used.size, id).toBe(map.layouts.length);
    }
  });

  it('ends after 3 rounds without any input, but never while somebody plays', () => {
    const idle = new Referee();
    expect([1, 0, 1].map((w) => idle.round(w as Team, false))).toEqual(['freeze', 'freeze', 'over']);
    expect(matchWinner(idle.m)).toBeNull();
    const busy = new Referee();
    for (let i = 0; i < 12; i++) expect(busy.round((i % 2) as Team, i % 3 === 2)).toBe('freeze');
    expect(MATCH.idleRounds).toBe(3);
  });

  it('keeps the remaining time through a pause, but starts a new freeze', () => {
    const r = new Referee();
    r.next();
    r.tick += 1000;
    const m = cloneMatch(r.m);
    const left = roundTicks(1) - 1000;
    expect(resumeMatch(m, r.tick, true, HOME, 5)).toBe(true);
    expect(m).toMatchObject({ phase: 'freeze', phaseEndTick: r.tick + SWITCH_TICKS, liveTicks: left, life: 0 });
    // Paused again during that freeze.
    expect(resumeMatch(m, r.tick + 50, true, HOME, 5)).toBe(true);
    expect(m.liveTicks).toBe(left);
    expect(stepMatch(m, m.phaseEndTick, [1, 1], true, HOME, 5)).toBe('live');
    expect(m.phaseEndTick).toBe(r.tick + 50 + SWITCH_TICKS + left);
  });

  it('starts the round over when the positions are lost or the bomb was ticking', () => {
    for (const intact of [false, true]) {
      const r = new Referee();
      r.round(0);
      r.next();
      if (intact) Object.assign(r.m.bomb, { state: 'planted', endTick: r.tick + 100 });
      expect(resumeMatch(r.m, r.tick, intact, HOME, 5)).toBe(false);
      expect(r.m).toMatchObject({ phase: 'freeze', round: 2, score: [1, 0], liveTicks: roundTicks(1), life: 2, bomb: { state: 'carried' } });
    }
  });

  it('goes on to the next round when the pause came during a result', () => {
    const r = new Referee();
    r.next();
    r.next([0, 1]);
    expect(resumeMatch(r.m, r.tick, true, HOME, 5)).toBe(false);
    expect(r.m).toMatchObject({ phase: 'freeze', round: 2, score: [0, 1], result: null });
  });
});

const run = (sim: Simulation, phase: string): void => {
  for (let n = 0; sim.match.phase !== phase; n++) {
    if (n > 8000) throw new Error(`never reached ${phase}`);
    sim.step();
  }
};
const press = (sim: Simulation, seat: number, buttons: number): void => {
  const { queue, yaw } = sim.players[seat]!;
  queue.push([{ seq: queue.ackSeq + 1, buttons, yaw, pitch: 0, viewTime: 0 }]);
};
const newSim = (map: GameMap = HOME, size: TeamSize = 1, seed = 1): Simulation => new Simulation({ seed, map, size });
/** Player 0 and player 5, the two of a duel. */
const pair = (sim: Simulation) => [sim.players[0]!, sim.players[5]!] as const;
const put = (sim: Simulation, seat: number, [x, z]: readonly [number, number]): void => void Object.assign(sim.players[seat]!.state, { x, y: 0, z, vx: 0, vy: 0, vz: 0, grounded: true });

describe('the bomb', () => {
  /** A live round with the bomb in the hands of seat 0, standing in this zone. */
  const planting = (map: GameMap, zone: string, size: TeamSize = 1): Simulation => {
    const sim = newSim(map, size);
    run(sim, 'live');
    Object.assign(sim.match.bomb, newBomb(0));
    put(sim, 0, middleOfRect(map.zones.find((z) => z.name === zone)!.at));
    return sim;
  };
  const hold = (sim: Simulation, seat: number, ticks: number): void => {
    for (let i = 0; i < ticks; i++) {
      press(sim, seat, BTN.use);
      sim.step();
    }
  };

  it('is planted after 3.2 s in a zone, goes off after 40 s and kills whoever is close', () => {
    const sim = planting(HOME, 'A');
    // A break of one tick starts it all again.
    hold(sim, 0, PLANT_TICKS - 2);
    press(sim, 0, 0);
    sim.step();
    hold(sim, 0, PLANT_TICKS - 2);
    expect(sim.match.bomb.state).toBe('carried');
    hold(sim, 0, 6);
    const { x, z } = sim.players[0]!.state;
    expect(sim.match.bomb).toMatchObject({ state: 'planted', zone: 'A', x, z });
    const planted = sim.match.bomb.endTick - FUSE_TICKS;
    expect(sim.match.phaseEndTick).toBe(planted + 40 * TICK_RATE);
    run(sim, 'roundEnd');
    expect(sim.match).toMatchObject({ result: { winner: 0, reason: 'exploded' }, score: [1, 0] });
    expect(sim.tick).toBe(planted + FUSE_TICKS);
    expect(sim.players[0]!.state.hp).toBe(0);
    // The other one is still at their spawn, behind walls.
    expect(sim.players[5]!.state.hp).toBe(100);
    expect(sim.players[5]!.events).toContainEqual({ t: 'kill', seat: null, victim: 0, weapon: 'bomb', headshot: false, helpers: [], streak: 0 });
  });

  it('waits for a player whose connection stands still, and does not start again from the beginning', () => {
    const sim = planting(HOME, 'A');
    hold(sim, 0, 100);
    // Nothing arrives for two seconds. The work neither goes on nor is lost.
    for (let i = 0; i < 2 * TICK_RATE; i++) sim.step();
    expect(sim.players[0]!.state.use).toBe(100);
    expect(sim.match.bomb.state).toBe('carried');
    hold(sim, 0, PLANT_TICKS - 100);
    expect(sim.match.bomb.state).toBe('planted');

    // Who comes back without the key held has let go.
    const other = planting(HOME, 'A');
    hold(other, 0, 100);
    for (let i = 0; i < TICK_RATE; i++) other.step();
    press(other, 0, 0);
    other.step();
    expect(other.players[0]!.state.use).toBe(0);
  });

  it('is defused after 7 s without a break, by a defender who is close enough', () => {
    const sim = planting(HOME, 'B');
    hold(sim, 0, PLANT_TICKS + 4);
    expect(sim.match.bomb.state).toBe('planted');
    const [x, z] = [sim.match.bomb.x, sim.match.bomb.z];
    put(sim, 0, [16.5, 0]);
    put(sim, 5, [x - BOMB.defuseM - 0.1, z]);
    hold(sim, 5, 60);
    expect(sim.players[5]!.state.use).toBe(0);
    put(sim, 5, [x + 0.6, z]);
    hold(sim, 5, DEFUSE_TICKS - 5);
    expect(sim.match.bomb.state).toBe('planted');
    hold(sim, 5, 8);
    expect(sim.match).toMatchObject({ phase: 'roundEnd', result: { winner: 1, reason: 'defused' }, score: [0, 1] });
  });

  it('keeps the first half of the defusing, so that the next try goes on from there', () => {
    const sim = planting(HOME, 'B', 2);
    hold(sim, 0, PLANT_TICKS + 4);
    const { x, z } = sim.match.bomb;
    for (const s of [0, 1]) put(sim, s, [16.5, 0]);
    put(sim, 5, [x + 0.6, z]);
    put(sim, 6, [x - 0.6, z]);
    const letGo = (seat: number): void => {
      press(sim, seat, 0);
      sim.step();
    };
    // Not quite half: all of it is lost.
    hold(sim, 5, HALF_TICKS - 1);
    letGo(5);
    expect(sim.match.bomb.half).toBe(false);
    hold(sim, 5, 1);
    expect(sim.players[5]!.state.use).toBe(1);
    letGo(5);
    // A little more than half: that half is done, for everybody in the team.
    hold(sim, 5, HALF_TICKS + 20);
    letGo(5);
    expect(sim.match.bomb).toMatchObject({ state: 'planted', half: true });
    expect(sim.players[5]!.state.use).toBe(0);
    hold(sim, 6, 1);
    expect(sim.players[6]!.state.use).toBe(HALF_TICKS + 1);
    hold(sim, 6, DEFUSE_TICKS - HALF_TICKS - 3);
    expect(sim.match.bomb.state).toBe('planted');
    hold(sim, 6, 2);
    expect(sim.match).toMatchObject({ phase: 'roundEnd', result: { winner: 1, reason: 'defused' } });
    // The next bomb is a new one.
    run(sim, 'freeze');
    expect(sim.match.bomb.half).toBe(false);
  });

  it('is heard when somebody begins to defuse it, every time, but only close to it, and nothing else tells the attackers', () => {
    const sim = planting(HOME, 'B', 2);
    hold(sim, 0, PLANT_TICKS + 4);
    const { x, z } = sim.match.bomb;
    put(sim, 5, [x + 0.6, z]);
    put(sim, 6, [16.5, 0]);
    // Ann stays beside the bomb, her team-mate is on the other side of the map.
    const far: [number, number] = [-16, 0];
    expect(Math.hypot(far[0] - x, far[1] - z)).toBeGreaterThan(SOUND.range.defuse);
    put(sim, 1, far);
    const heard = (seat: number): string[] => sim.snapshotFor(seat, 0).events.flatMap((e) => (e.t === 'noise' && e.seat === 5 ? [e.noise] : []));
    const others = (seat: number): string[] => sim.snapshotFor(seat, 0).events.map((e) => e.t);
    for (const s of [0, 1, 5, 6]) others(s);
    const begin = (ticks: number): void => {
      hold(sim, 5, ticks);
      press(sim, 5, 0);
      sim.step();
    };
    // Tapped, tapped again, half done, and gone on from there.
    for (const ticks of [3, 1, HALF_TICKS + 10, 5]) {
      begin(ticks);
      expect(heard(0)).toEqual(['defuse']);
      expect(others(1)).toEqual([]);
    }
    expect(sim.match.bomb.half).toBe(true);
    // That half of it is done only the defenders are told.
    expect([0, 1, 5, 6].map((s) => sim.snapshotFor(s, 0).bomb!.half)).toEqual([false, false, true, true]);
    // Nobody of the attackers is left: they are at their bomb, and hear what happens there.
    for (const s of [0, 1]) sim.players[s]!.state.hp = 0;
    sim.step();
    for (const s of [0, 1]) others(s);
    begin(2);
    expect([heard(0), heard(1)]).toEqual([['defuse'], ['defuse']]);
  });

  it('keeps the round going when all attackers are down, until it is defused or goes off', () => {
    for (const defused of [true, false]) {
      const sim = planting(HOME, 'B');
      hold(sim, 0, PLANT_TICKS + 4);
      const { x, z, endTick } = sim.match.bomb;
      put(sim, 5, [x + 0.6, z]);
      sim.players[0]!.state.hp = 0;
      for (let i = 0; i < 5 * TICK_RATE; i++) sim.step();
      expect(sim.match).toMatchObject({ phase: 'live', result: null, phaseEndTick: endTick });
      if (defused) hold(sim, 5, DEFUSE_TICKS + 2);
      else run(sim, 'roundEnd');
      expect(sim.match).toMatchObject({ phase: 'roundEnd', result: defused ? { winner: 1, reason: 'defused' } : { winner: 0, reason: 'exploded' } });
      expect(sim.tick <= endTick).toBe(true);
    }
  });

  it('is still seen by its team when nobody of them is left, with whoever comes to it', () => {
    const sim = planting(HOME, 'B', 2);
    hold(sim, 0, PLANT_TICKS + 4);
    const { x, z } = sim.match.bomb;
    put(sim, 1, [-16, 0]);
    put(sim, 5, [x + 0.6, z]);
    put(sim, 6, [16.5, 0]);
    sim.players[0]!.state.hp = 0;
    for (let i = 0; i < 120; i++) sim.step();
    // Ann's team-mate lives, so she sees with his eyes and hears nothing of the enemy at the bomb.
    expect(sim.snapshotFor(0, 0)).toMatchObject({ eyes: { seat: 1 } });
    expect(sim.snapshotFor(0, 0).bodies.map((b) => b.seat)).toEqual([1]);
    sim.players[1]!.state.hp = 0;
    sim.step();
    const { eyes, bodies, bomb } = sim.snapshotFor(0, 0);
    expect([eyes, bomb?.state]).toEqual([null, 'planted']);
    expect(bodies.filter((b) => b.alive).map((b) => [b.seat, b.hp])).toEqual([[5, 0]]);
  });

  it('cannot be planted outside the zones, nor in the zone where the attackers started', () => {
    const outside = planting(HOME, 'A');
    put(outside, 0, [-16, 0]);
    hold(outside, 0, PLANT_TICKS + 30);
    expect(outside.match.bomb.state).toBe('carried');
    for (const id of MAP_IDS) {
      const map = MAPS[id];
      for (const [i, layout] of map.layouts.entries()) {
        for (const { name } of map.zones) {
          const sim = planting(map, name);
          sim.match.layout = i;
          hold(sim, 0, PLANT_TICKS + 4);
          expect(sim.match.bomb.state, `${id} ${name} with ${layout.closed} closed`).toBe(name === layout.closed ? 'carried' : 'planted');
        }
      }
    }
  });

  it('falls with its carrier and is taken by the next attacker, never by a defender', () => {
    const sim = planting(HOME, 'A', 2);
    sim.players[0]!.state.hp = 0;
    sim.step();
    const { x, z } = sim.match.bomb;
    expect(sim.match.bomb).toMatchObject({ state: 'dropped', seat: null, y: 0 });
    put(sim, 5, [x, z]);
    sim.step();
    expect(sim.match.bomb.state).toBe('dropped');
    put(sim, 5, [16.5, 0]);
    put(sim, 1, [x - 0.5, z]);
    sim.step();
    expect(sim.match.bomb).toMatchObject({ state: 'carried', seat: 1 });
  });

  it('can be handed to a team-mate, but not thrown away by the last attacker', () => {
    const sim = planting(HOME, 'A', 2);
    press(sim, 0, BTN.drop);
    sim.step();
    expect(sim.match.bomb).toMatchObject({ state: 'dropped', seat: null });
    for (let i = 0; i < 30; i++) sim.step();
    expect(sim.match.bomb.state).toBe('dropped');
    for (let i = 0; i < 60; i++) sim.step();
    expect(sim.match.bomb).toMatchObject({ state: 'carried', seat: 0 });
    sim.players[1]!.state.hp = 0;
    press(sim, 0, 0);
    sim.step();
    press(sim, 0, BTN.drop);
    sim.step();
    expect(sim.match.bomb).toMatchObject({ state: 'carried', seat: 0 });
  });

  it('is hidden from the defenders until they see it or it is planted', () => {
    const sim = planting(HOME, 'A');
    expect(sim.snapshotFor(0, 0).bomb).toMatchObject({ state: 'carried', seat: 0 });
    expect(sim.snapshotFor(5, 0).bomb).toBeNull();
    hold(sim, 0, PLANT_TICKS + 4);
    expect(sim.snapshotFor(5, 0).bomb).toMatchObject({ state: 'planted', zone: 'A' });
  });
});

describe('rounds in the simulation', () => {
  it('starts with a pistol and nothing else, and at a place of the own team', () => {
    for (const size of [1, 5] as const) {
      const sim = newSim(HOME, size);
      expect(sim.seats).toHaveLength(2 * size);
      for (const seat of sim.seats) expect(sim.players[seat]!.state).toMatchObject({ slot: 1, mags: [0, 13], spare: [0, 39], helmet: false, armour: 0, primary: null });
      run(sim, 'live');
      press(sim, 0, BTN.slot1);
      sim.step();
      expect(sim.players[0]!.state.slot).toBe(1);

      for (const seat of sim.seats) if (seat >= 5) sim.players[seat]!.state.hp = 0;
      sim.players[0]!.state.hp = 20;
      run(sim, 'roundEnd');
      run(sim, 'freeze');
      expect(sim.match).toMatchObject({ round: 2, score: [1, 0] });
      for (const seat of sim.seats) {
        const p = sim.players[seat]!;
        expect(p.state).toMatchObject({ hp: 100, armour: 0, helmet: false, slot: 1, mags: [0, 13], spare: [0, 39], life: 1 });
        // Everybody stands at a place of their own in the area of their team, and looks into the map.
        const area = seat < 5 ? sim.layout.attack : sim.layout.defend;
        expect(area.filter((a) => a.x === p.state.x && a.z === p.state.z && packYaw(a.yaw) === p.yaw)).toHaveLength(1);
        expect(sim.seats.filter((o) => sim.players[o]!.state.x === p.state.x && sim.players[o]!.state.z === p.state.z)).toEqual([seat]);
      }
    }
  });

  it('holds players still during the freeze, but lets them change weapon', () => {
    const sim = newSim();
    sim.players[0]!.state.hp = 0;
    run(sim, 'live');
    run(sim, 'freeze');
    const { x, z } = sim.players[0]!.state;
    for (let i = 0; i < 60; i++) {
      press(sim, 0, BTN.forward | BTN.jump | BTN.fire | (i === 0 ? BTN.slot3 : 0));
      sim.step();
    }
    expect(sim.players[0]!.state).toMatchObject({ x, y: 0, slot: KNIFE, mags: [0, 13], shotNumber: 0 });
    expect(sim.players[0]!.state.z).toBeCloseTo(z, 9);
  });

  it('a knife kills with two slices from the front and with one from behind, and both players are told with what', () => {
    const sim = newSim();
    sim.players[0]!.state.hp = 0;
    run(sim, 'live');
    run(sim, 'freeze');
    // Nobody slices before the start, not even with the other mouse button.
    press(sim, 0, BTN.slot3);
    for (let i = 0; i < 60; i++) {
      sim.step();
      press(sim, 0, BTN.fire | BTN.aim);
    }
    expect(sim.players[0]!.state).toMatchObject({ slot: KNIFE, shotNumber: 0 });
    run(sim, 'live');
    const slice = (gap: number): void => {
      Object.assign(sim.players[0]!.state, { x: 7.5, z: 0 });
      Object.assign(sim.players[5]!.state, { x: 7.5 + gap, z: 0, vx: 0, vz: 0 });
      for (let i = 0; i < TICK_RATE; i++) sim.step();
      for (const p of pair(sim)) p.events = [];
      const { queue } = sim.players[0]!;
      queue.push([{ seq: queue.ackSeq + 1, buttons: BTN.fire, yaw: packYaw(-Math.PI / 2), pitch: 0, viewTime: sim.tick * 256 }]);
      sim.step();
    };
    slice(2.6);
    expect(sim.players[5]!.state.hp).toBe(100);
    expect(sim.players[5]!.events).toMatchObject([{ t: 'shot', seat: 0, slot: KNIFE, target: 'none' }]);
    expect(sim.match.phase).toBe('live');
    Object.assign(sim.players[5]!.state, { armour: 100, helmet: true });
    // Ann slices towards larger x. Ben looks at her, then to the side, and at last away from her.
    const look = (deg: number): void => void (sim.players[5]!.yaw = packYaw(((deg - 90) * Math.PI) / 180));
    look(180);
    slice(1.3);
    expect(sim.players[5]!.state).toMatchObject({ hp: 45, armour: 100 });
    sim.players[5]!.state.hp = 100;
    look(90);
    slice(1.3);
    expect(sim.players[5]!.state.hp).toBe(45);
    look(180);
    sim.players[5]!.state.hp = 100;
    slice(1.3);
    slice(1.3);
    expect(sim.players[5]!.state.hp).toBe(0);
    const again = newSim();
    run(again, 'live');
    Object.assign(again.players[0]!.state, { slot: KNIFE, action: 0 });
    put(again, 0, [7.5, 0]);
    put(again, 5, [8.8, 0]);
    // Not exactly from behind.
    again.players[5]!.yaw = packYaw(((40 - 90) * Math.PI) / 180);
    for (let i = 0; i < 5; i++) again.step();
    again.players[0]!.queue.push([{ seq: again.players[0]!.queue.ackSeq + 1, buttons: BTN.fire, yaw: packYaw(-Math.PI / 2), pitch: 0, viewTime: again.tick * 256 }]);
    again.step();
    expect(again.players[5]!.state.hp).toBe(0);
    for (const s of [0, 5]) expect(again.players[s]!.events).toContainEqual({ t: 'kill', seat: 0, victim: 5, weapon: KNIFE, headshot: true, helpers: [], streak: 1 });
    // Everybody is told when it was a stab from behind.
    const kill = { t: 'kill', seat: 0, victim: 5, weapon: KNIFE, headshot: false, helpers: [], streak: 1 };
    expect(sim.players[0]!.events).toContainEqual(kill);
    expect(sim.players[5]!.events).toContainEqual(kill);
    expect(sim.match.phase).toBe('roundEnd');
    expect(WEAPONS[KNIFE].magazine).toBe(0);
  });

  it('tells everybody who has helped with a kill, and when one player takes down the whole other team', () => {
    const fight = (size: TeamSize, mode: 'classic' | 'deathmatch' = 'classic') => {
      const sim = new Simulation({ seed: 1, map: HOME, size, mode });
      run(sim, 'live');
      for (const s of sim.seats) sim.players[s]!.events = [];
      // Straight to the damage: who, whom, how much.
      const hit = (by: number, victim: number, hp: number): void =>
        (sim as unknown as { hurt(victim: number, by: number, slot: number, part: string, d: object, from: number[], blast: boolean): void }).hurt(victim, by, 0, 'chest', { hp, armour: 0, armoured: false }, [0, 0, 0], false);
      const heard = (seat: number, t: string) => sim.players[seat]!.events.filter((e) => e.t === t);
      return { sim, hit, heard };
    };
    const { sim, hit, heard } = fight(3);
    // 1 and 2 help with the first one, but 2 only scratches them. A team-mate is never an enemy's helper.
    hit(1, 5, 45);
    hit(2, 5, 39);
    hit(0, 5, 100);
    for (const s of sim.seats) expect(heard(s, 'kill')).toEqual([{ t: 'kill', seat: 0, victim: 5, weapon: 0, headshot: false, helpers: [1], streak: 1 }]);
    expect([0, 1, 2].map((s) => sim.players[s]!.tally)).toEqual([{ kills: 1, deaths: 0, assists: 0 }, { kills: 0, deaths: 0, assists: 1 }, { kills: 0, deaths: 0, assists: 0 }]);
    hit(0, 6, 100);
    expect(heard(6, 'ace')).toEqual([]);
    hit(0, 7, 100);
    // Every message says how many it were in this round.
    for (const s of sim.seats) expect(heard(s, 'kill')).toMatchObject([1, 2, 3].map((streak) => ({ seat: 0, streak })));
    for (const s of sim.seats) expect(heard(s, 'ace')).toEqual([{ t: 'ace', seat: 0 }]);
    // In the next round it starts from nothing.
    run(sim, 'freeze');
    run(sim, 'live');
    for (const s of sim.seats) sim.players[s]!.events = [];
    hit(6, 0, 100);
    hit(6, 1, 100);
    hit(5, 2, 100);
    expect(heard(0, 'ace')).toEqual([]);
    expect(heard(0, 'kill')).toMatchObject([[6, 1], [6, 2], [5, 1]].map(([seat, streak]) => ({ seat, streak })));

    // Also without a bomb. In a duel every kill would be one, so there nobody shouts.
    const team = fight(2, 'deathmatch');
    team.hit(5, 0, 100);
    team.hit(5, 1, 100);
    expect(team.heard(0, 'ace')).toEqual([{ t: 'ace', seat: 5 }]);
    const duel = fight(1);
    duel.hit(0, 5, 100);
    expect(duel.heard(5, 'ace')).toEqual([]);
  });

  it('somebody killed in the air falls to the floor and stays down there', () => {
    const sim = newSim();
    run(sim, 'live');
    const [, b] = pair(sim);
    // At the top of a jump, on the run and half crouched.
    Object.assign(b.state, { hp: 0, y: 1.3, vx: 0, vy: 0.5, vz: 4, crouch: 4, grounded: false });
    const { x, z } = b.state;
    const heights = Array.from({ length: 60 }, () => {
      sim.step();
      return b.state.y;
    });
    expect(Math.max(...heights)).toBeLessThan(1.33);
    // Half a second from that height, as for the living.
    expect(heights[36]).toBe(0);
    expect(b.state).toMatchObject({ y: 0, grounded: true, crouch: 4, hp: 0, vx: 0, vz: 0 });
    expect(b.state.x).toBeCloseTo(x, 9);
    expect(Math.abs(b.state.z - z)).toBeGreaterThan(0.5);
    // Keys move nobody who is dead.
    press(sim, 5, BTN.forward | BTN.jump);
    const at = { ...b.state };
    for (let i = 0; i < 20; i++) sim.step();
    expect([b.state.x, b.state.y, b.state.z]).toEqual([at.x, at.y, at.z]);
    const spectator = sim.snapshotFor(0, 0).bodies.find((o) => o.seat === 5);
    if (spectator) expect(spectator).toMatchObject({ alive: false, y: 0, grounded: true });
    expect(sim.snapshotFor(0, 0).alive).toBe(1);
  });

  it('everybody can still shoot for seven seconds after the round is decided, and the score stays', () => {
    const sim = newSim(HOME, 2);
    run(sim, 'live');
    put(sim, 0, [7.5, 0]);
    put(sim, 1, [7.5, 6]);
    put(sim, 5, [11.7, 0]);
    for (const s of [0, 5]) Object.assign(sim.players[s]!.state, { primary: RIFLE, armour: 50, pouch: [1, 1] });
    sim.players[5]!.state.hp = 20;
    sim.match.phaseEndTick = sim.tick + 1;
    run(sim, 'roundEnd');
    const decided = { phase: 'roundEnd', score: [0, 1], result: { winner: 1, reason: 'time' } };
    expect(sim.match).toMatchObject(decided);
    const end = sim.match.phaseEndTick;
    expect(end - sim.tick).toBe(7 * TICK_RATE);
    const paid = sim.players[0]!.money;
    for (let i = 0; i < 100; i++) {
      const { queue } = sim.players[0]!;
      queue.push([{ seq: queue.ackSeq + 1, buttons: i % 20 === 0 ? BTN.fire : 0, yaw: packYaw(-Math.PI / 2), pitch: 0, viewTime: sim.tick * 256 }]);
      sim.step();
    }
    expect(sim.players[5]!.state.hp).toBe(0);
    expect(sim.players[0]).toMatchObject({ tally: { kills: 1 }, money: paid + WEAPONS[PISTOL].reward });
    // The kill neither changes the result nor the time until the next round.
    expect(sim.match).toMatchObject({ ...decided, phaseEndTick: end });
    run(sim, 'freeze');
    expect(sim.tick).toBe(end);
    // Whoever fell after the end has lost everything, like anybody who falls.
    expect(sim.players[0]!.state).toMatchObject({ hp: 100, primary: RIFLE, armour: 50, pouch: [1, 1] });
    expect(sim.players[5]!.state).toMatchObject({ hp: 100, primary: null, armour: 0, pouch: [0, 0] });
  });

  it('the bomb neither goes off nor can be planted or defused once the round is decided, but it falls with its carrier', () => {
    const sim = newSim(HOME, 2);
    run(sim, 'live');
    sim.match.bomb = newBomb(0);
    sim.match.phaseEndTick = sim.tick + 1;
    run(sim, 'roundEnd');
    sim.players[0]!.state.hp = 0;
    sim.step();
    expect(sim.match.bomb).toMatchObject({ state: 'dropped', seat: null });

    const ticking = newSim(HOME, 2);
    run(ticking, 'live');
    Object.assign(ticking.match.bomb, { state: 'planted', seat: 0, x: 0, y: 0, z: 0, zone: 'A', endTick: ticking.tick + 60 });
    for (const s of [5, 6]) ticking.players[s]!.state.hp = 0;
    run(ticking, 'roundEnd');
    expect(ticking.match.result).toMatchObject({ winner: 0, reason: 'kill' });
    for (let i = 0; i < 120; i++) ticking.step();
    expect(ticking.match.bomb.state).toBe('planted');
    expect([0, 1].map((s) => ticking.players[s]!.state.hp)).toEqual([100, 100]);
  });

  it('spare ammunition runs out', () => {
    const sim = newSim();
    run(sim, 'live');
    const p = sim.players[0]!.state;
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
    phase: 'live', round: { number: 3, layout: 0, liveTicks: roundTicks(1), result, length: 7, first: 0 }, score: [2, 1], team: 0, size: 1, mode: 'classic', names: ['Ann', 'Ben'], ticksLeft: 90,
    bomb: null, zones: ['A', 'B', 'C'], closed: 'C', carrier: false, ...over,
  });
  const round = (number: number, liveTicks = roundTicks(1)): RoundView['round'] => ({ number, layout: 0, liveTicks, result: null, length: 7, first: 0 });

  it('says before the start what each side has to do', () => {
    expect(roundText(view({ phase: 'freeze' }))).toEqual({ title: 'Round 3', detail: 'Pick up the bomb and plant it at A or B. Starting in 2' });
    expect(roundText(view({ phase: 'freeze', carrier: true })).detail).toBe('You carry the bomb. Plant it at A or B. Starting in 2');
    // The defenders are not told where the others start, and so not which zone is closed.
    expect(roundText(view({ phase: 'freeze', team: 1 })).detail).toBe('Defend A, B and C. Starting in 2');
    expect(roundText(view({ phase: 'freeze', team: null, zones: ['A', 'B'], closed: null })).detail).toBe('Team Teal attacks A or B. Starting in 2');
    expect(roundText(view({ phase: 'freeze', round: round(7), team: 1 })).detail).toBe('Sides changed. Pistol round. Pick up the bomb and plant it at A or B. Starting in 2');
    expect(roundText(view({ phase: 'freeze', round: round(13), score: [6, 6] })).detail).toContain('First to 8 wins now. Everybody has the same money again.');
    expect(roundText(view({ phase: 'freeze', mode: 'deathmatch', size: 2 })).detail).toBe('The last team alive wins. Starting in 2');
    expect(roundText(view({ phase: 'freeze', round: round(3, 700) })).title).toBe('Round 3 continues');
    expect(roundText(view({}))).toEqual({ title: '', detail: '' });
  });

  it('gives each side its own words for the result', () => {
    const end = (over: Partial<RoundView>, winner: Team, reason: 'kill' | 'time' | 'exploded' | 'defused') => roundText(view({ phase: 'roundEnd', ...over }, { winner, reason }));
    expect(end({}, 0, 'kill')).toEqual({ title: 'You win the round', detail: 'You killed Ben', winner: 0 });
    expect(end({ team: 1 }, 0, 'kill')).toEqual({ title: 'Ann wins the round', detail: 'Ann killed you', winner: 0 });
    expect(end({ team: null }, 0, 'kill')).toEqual({ title: 'Ann wins the round', detail: 'Ann killed Ben', winner: 0 });
    // With teams the winner is named, for everybody the same, and then what it means for us.
    const names = ['Team Teal', 'Team Orange'] as const;
    expect(end({ size: 3, names }, 0, 'kill')).toEqual({ title: 'Team Teal wins the round', detail: 'Your team wins. Nobody of Team Orange is left', winner: 0 });
    expect(end({ size: 3, names, team: 1 }, 0, 'kill')).toEqual({ title: 'Team Teal wins the round', detail: 'Your team loses. Nobody of Team Orange is left', winner: 0 });
    expect(end({ size: 3, names, team: null }, 1, 'defused')).toEqual({ title: 'Team Orange wins the round', detail: 'The bomb was defused', winner: 1 });
    expect(end({}, 1, 'time').detail).toBe('The bomb was not planted in time');
    expect(end({}, 1, 'defused').detail).toBe('The bomb was defused');
    expect(end({ score: [7, 4] }, 0, 'exploded')).toEqual({ title: 'You win the match', detail: 'The bomb has gone off', winner: 0 });
    expect(end({ score: [7, 6] }, 0, 'kill').title).toBe('You win the round');
    const last = (over: Partial<RoundView>, winner: Team | null, reason: 'kill' | 'time') => roundText(view({ phase: 'roundEnd', mode: 'deathmatch', ...over }, { winner, reason }));
    expect(last({}, null, 'time')).toEqual({ title: 'Nobody wins the round', detail: 'The time is up, and both sides are equal' });
    expect(last({ size: 2 }, 0, 'time').detail).toBe('Your team wins. The time is up. More of them are left');
  });

  it('shows the time as minutes and seconds, and never how long the bomb still ticks', () => {
    expect(clockText(view({ phase: 'freeze' }), 0)).toBe('1:15');
    expect(clockText(view({ ticksLeft: 541 }), 0)).toBe('0:10');
    expect(clockText(view({ phase: 'roundEnd', ticksLeft: 100 }), 1500)).toBe('0:25');
    expect(clockText(view({ ticksLeft: 0 }), 0)).toBe('0:00');
    // A planted bomb: no number for anybody, also not for spectators, and also not after the round.
    for (const team of [0, 1, null] as const) expect(clockText(view({ team, ticksLeft: 1900, bomb: { ...newBomb(0), state: 'planted' } }), 0)).toBe('');
    for (const state of ['planted', 'defused', 'exploded'] as const) {
      expect(clockText(view({ phase: 'roundEnd', ticksLeft: 100, bomb: { ...newBomb(0), state } }), 700), state).toBe('');
    }
    for (const state of ['dropped', 'carried'] as const) expect(clockText(view({ ticksLeft: 1900, bomb: { ...newBomb(0), state } }), 0), state).toBe('0:32');
    // The last tick of play was still on screen when the time ran out.
    expect(clockText(view({ phase: 'roundEnd' }, { winner: 1, reason: 'time' }), 2)).toBe('0:00');
  });
});
