import { describe, expect, it } from 'vitest';
import { BODY, DT, MOVE } from '../../src/shared/config.ts';
import { fits } from '../../src/shared/collision.ts';
import { HOME, type GameMap, type Solid } from '../../src/shared/map.ts';
import { packYaw } from '../../src/shared/math.ts';
import { BTN, bodyHeight, spawnState, stepMovement, type MoveState } from '../../src/shared/movement.ts';

const FLOOR: Solid = { id: 'floor', mat: 'floor', min: [-200, -1, -200], max: [200, 0, 200] };
const world = (...solids: Solid[]): GameMap => ({ ...HOME, solids: [FLOOR, ...solids] });
const at = (x: number, z: number): MoveState => spawnState({ x, y: 0, z, yaw: 0 });
const EAST = packYaw(-Math.PI / 2);
const run = (map: GameMap, s: MoveState, buttons: number, ticks: number, yaw = EAST): void => {
  for (let i = 0; i < ticks; i++) stepMovement(map, s, buttons, yaw);
};
const speed = (s: MoveState): number => Math.hypot(s.vx, s.vz);
const box = (min: Solid['min'], max: Solid['max']): Solid => ({ id: 'box', mat: 'cover', min, max });

describe('ground movement', () => {
  it('reaches the configured speeds and moves the way the player faces', () => {
    for (const [buttons, want] of [
      [BTN.forward, MOVE.runSpeed],
      [BTN.forward | BTN.walk, MOVE.walkSpeed],
      [BTN.forward | BTN.crouch, MOVE.crouchSpeed],
      [BTN.forward | BTN.right, MOVE.runSpeed],
    ] as const) {
      const s = at(0, 0);
      run(world(), s, buttons, 120);
      expect(speed(s)).toBeCloseTo(want, 2);
      expect(s.x).toBeGreaterThan(0.5);
    }
  });

  it('walking silently is slower than running and a little faster than crouching', () => {
    expect(MOVE.walkSpeed).toBeLessThan(MOVE.runSpeed / 2);
    expect(MOVE.walkSpeed / MOVE.crouchSpeed).toBeGreaterThan(1.15);
    expect(MOVE.walkSpeed / MOVE.crouchSpeed).toBeLessThan(1.35);
  });

  it('sprints only forward, and never while something needs a steady hand or a soft step', () => {
    const fast = (buttons: number): number => {
      const s = at(0, 0);
      for (let i = 0; i < 150; i++) stepMovement(world(), s, buttons, EAST);
      return speed(s);
    };
    const go = BTN.sprint | BTN.forward;
    expect(fast(go)).toBeCloseTo(MOVE.runSpeed * MOVE.sprint, 1);
    expect(fast(go | BTN.right)).toBeCloseTo(MOVE.runSpeed * MOVE.sprint, 1);
    // Without the forward key it is an ordinary run, whatever a browser sends.
    for (const way of [BTN.back, BTN.left, BTN.right]) expect(fast(BTN.sprint | way)).toBeCloseTo(MOVE.runSpeed, 1);
    for (const other of [BTN.fire, BTN.aim, BTN.use]) expect(fast(go | other)).toBeCloseTo(MOVE.runSpeed, 1);
    expect(fast(go | BTN.walk)).toBeCloseTo(MOVE.walkSpeed, 1);
    expect(fast(go | BTN.crouch)).toBeCloseTo(MOVE.crouchSpeed, 1);
  });

  it('counter-strafing drops below 34% speed in 70 to 90 ms; releasing takes about 200 ms', () => {
    const timeToSlow = (buttons: number): number => {
      const s = at(0, 0);
      run(world(), s, BTN.right, 120);
      let ticks = 0;
      while (speed(s) >= 0.34 * MOVE.runSpeed) {
        run(world(), s, buttons, 1);
        ticks++;
      }
      return ticks * DT * 1000;
    };
    const counter = timeToSlow(BTN.left);
    expect(counter).toBeGreaterThanOrEqual(70);
    expect(counter).toBeLessThanOrEqual(90);
    expect(timeToSlow(0)).toBeGreaterThan(180);
    expect(timeToSlow(0)).toBeLessThan(220);
  });

  it('stops completely after releasing the keys', () => {
    const s = at(0, 0);
    run(world(), s, BTN.forward, 60);
    run(world(), s, 0, 60);
    expect(speed(s)).toBe(0);
  });
});

describe('jumping and crouching', () => {
  const apex = (buttons: number): number => {
    const s = at(0, 0);
    let top = 0;
    for (let i = 0; i < 60; i++) {
      run(world(), s, buttons, 1);
      top = Math.max(top, s.y);
    }
    return top;
  };

  it('jumps 1.385 m, and crouching in the air adds nothing', () => {
    expect(apex(BTN.jump)).toBeCloseTo(1.385, 2);
    expect(apex(BTN.jump | BTN.crouch)).toBeCloseTo(1.385, 2);
  });

  it('does not bounce while jump is held', () => {
    const s = at(0, 0);
    run(world(), s, BTN.jump, 60);
    expect(s.grounded).toBe(true);
    run(world(), s, BTN.jump, 5);
    expect(s.y).toBe(0);
  });

  it('cannot stand up under a low ceiling', () => {
    const low = world(box([-1, 1.5, -1], [1, 3, 1]));
    const s = at(0, 0);
    s.crouch = BODY.crouchTicks;
    run(low, s, 0, 30);
    expect(bodyHeight(s.crouch)).toBeLessThanOrEqual(1.5);
  });

  it('hits its head on a ceiling instead of passing through', () => {
    const s = at(0, 0);
    let top = 0;
    for (let i = 0; i < 40; i++) {
      run(world(box([-3, 2.2, -3], [3, 3, 3])), s, BTN.jump, 1);
      top = Math.max(top, s.y);
    }
    expect(top).toBeCloseTo(2.2 - BODY.standHeight, 5);
    expect(s.grounded).toBe(true);
  });
});

describe('collision', () => {
  const tryClimb = (height: number, buttons: number): number => {
    const s = at(0, 0);
    const map = world(box([2, 0, -3], [40, height, 3]));
    let best = 0;
    // Jump at every possible moment of the approach.
    for (let delay = 0; delay < 40; delay++) {
      Object.assign(s, at(0, 0));
      run(map, s, BTN.forward, delay);
      run(map, s, BTN.forward | buttons, 90);
      best = Math.max(best, s.grounded ? s.y : 0);
    }
    return best;
  };

  it('walks up a 0.46 m step but not a 0.5 m one', () => {
    expect(tryClimb(0.46, 0)).toBeCloseTo(0.46, 5);
    expect(tryClimb(0.5, 0)).toBe(0);
  });

  it('can jump onto vault cover but never onto head-peek or full cover, even crouched', () => {
    expect(tryClimb(1.12, BTN.jump)).toBeCloseTo(1.12, 5);
    for (const buttons of [BTN.jump, BTN.jump | BTN.crouch]) {
      expect(tryClimb(1.42, buttons)).toBe(0);
      expect(tryClimb(1.83, buttons)).toBe(0);
    }
  });

  it('slides along walls without losing sideways speed', () => {
    const s = at(0, 0);
    run(world(box([2, 0, -50], [3, 3, 50])), s, BTN.forward, 240, packYaw(-Math.PI / 4));
    expect(s.x).toBeCloseTo(2 - BODY.radius, 3);
    expect(Math.abs(s.vz)).toBeGreaterThan(3);
  });

  it('walks up and down a ramp while staying on the ground', () => {
    const ramp: Solid = { ...box([2, 0, -2], [5, 1.05, 2]), ramp: { axis: 'x', dir: 1, low: 0 } };
    const map = world(ramp, box([5, 0, -2], [9, 1.05, 2]));
    const s = at(0, 0);
    let airborne = 0;
    const walk = (buttons: number, ticks: number): void => {
      for (let i = 0; i < ticks; i++) {
        run(map, s, buttons, 1);
        if (!s.grounded) airborne++;
      }
    };
    walk(BTN.forward, 80);
    expect(s.y).toBeCloseTo(1.05, 5);
    walk(BTN.back, 110);
    expect(s.y).toBe(0);
    expect(airborne).toBe(0);
  });

  it('never gets stuck in or escapes the real map: 40 players, 60 s of random input', () => {
    let seed = 12345;
    const rand = (): number => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
    const [west, north, east, south] = HOME.bounds;
    for (let p = 0; p < 40; p++) {
      const s = spawnState(HOME.spawns[p % 2 as 0 | 1]);
      let buttons = 0;
      let yaw = 0;
      for (let i = 0; i < 3600; i++) {
        if (i % 20 === 0) {
          buttons = Math.floor(rand() * 128) | (rand() < 0.7 ? BTN.forward : 0);
          yaw = Math.floor(rand() * 65536);
        }
        stepMovement(HOME, s, buttons, yaw);
        if (!fits(HOME.solids, s.x, s.y, s.z, bodyHeight(s.crouch)) || s.x < west || s.x > east || s.z < north || s.z > south || s.y < 0) {
          throw new Error(`player ${p} tick ${i} in a bad place: ${JSON.stringify(s)}`);
        }
      }
    }
  });
});
