import { describe, expect, it } from 'vitest';
import { Above, besideBomb } from '../../src/client/above.ts';
import { blocked } from '../../src/shared/collision.ts';
import { ABOVE, BODY } from '../../src/shared/config.ts';
import { MAP_IDS, MAPS, middleOfRect } from '../../src/shared/map.ts';
import { BTN } from '../../src/shared/movement.ts';
import { navOf } from '../../src/shared/nav.ts';

const map = MAPS.harbour;

describe('the view from above', () => {
  it('begins high over the players and looks down at them', () => {
    const v = new Above(map, [{ x: -10, z: 4 }, { x: 14, z: 10 }]);
    expect([v.x, v.z]).toEqual([2, 7]);
    const { x, y, z, turned, ground } = v.eye();
    expect(ground).toMatchObject({ x: 2, z: 7 });
    expect(y).toBeGreaterThan(15);
    // Straight ahead of the camera lies the point on the ground.
    const { yaw, pitch } = turned!;
    const far = y / -Math.sin(pitch);
    expect(x - Math.sin(yaw) * Math.cos(pitch) * far).toBeCloseTo(2, 5);
    expect(z - Math.cos(yaw) * Math.cos(pitch) * far).toBeCloseTo(7, 5);
  });

  it('moves with the keys the way it looks, and never leaves the map', () => {
    const v = new Above(map, [{ x: 0, z: 0 }]);
    for (let i = 0; i < 30; i++) v.step(BTN.forward, 1 / 60, map);
    expect(v.z).toBeLessThan(-5);
    expect(v.x).toBeCloseTo(0, 5);
    const { x } = v;
    v.turn(-Math.PI / 2, 0);
    for (let i = 0; i < 60; i++) v.step(BTN.forward, 1 / 60, map);
    expect(v.x).toBeLessThan(x - 5);
    for (let i = 0; i < 1200; i++) v.step(BTN.back | BTN.right, 1 / 60, map);
    const [west, north, east, south] = map.bounds;
    expect(v.x >= west && v.x <= east && v.z >= north && v.z <= south).toBe(true);
  });

  it('comes nearer and goes further away, but stays above the cut', () => {
    const v = new Above(map, []);
    for (const by of [0.01, 100]) {
      v.zoom(by);
      for (const down of [-9, 9]) {
        v.turn(0, down);
        for (let i = 0; i < 120; i++) v.step(0, 1 / 60, map);
        expect(v.far).toBeGreaterThanOrEqual(ABOVE.farM.min - 0.01);
        expect(v.far).toBeLessThanOrEqual(ABOVE.farM.max + 0.01);
        expect(v.eye().y).toBeGreaterThan(ABOVE.cutM + 1);
      }
    }
  });

  it('cuts roofs off above everybody, wherever they stand', () => {
    for (const id of MAP_IDS) expect(Math.max(...navOf(MAPS[id]).reachable().map((p) => p[1])) + BODY.standHeight, id).toBeLessThan(ABOVE.cutM);
  });

  it('sees a planted bomb from the side, in every zone of every map', () => {
    for (const id of MAP_IDS) for (const { name, at } of MAPS[id].zones) {
      const m = MAPS[id];
      const spots = [middleOfRect(at), [at[0] + 0.5, at[1] + 0.5], [at[2] - 0.5, at[3] - 0.5]] as const;
      for (const [x, z] of spots) {
        const near = navOf(m).reachable().reduce((a, b) => (Math.hypot(b[0] - x, b[2] - z) < Math.hypot(a[0] - x, a[2] - z) ? b : a));
        const eye = besideBomb(m, near);
        const what = `${id} ${name}`;
        expect(Math.hypot(eye.x - near[0], eye.z - near[2]), what).toBeGreaterThan(1);
        expect(blocked(m.solids, [eye.x, eye.y, eye.z], [near[0], near[1] + 0.4, near[2]]), what).toBe(false);
        // It looks at the bomb.
        const { yaw, pitch } = eye.turned!;
        const far = Math.hypot(eye.x - near[0], eye.z - near[2]);
        expect(eye.x - Math.sin(yaw) * far, what).toBeCloseTo(near[0], 4);
        expect(eye.y + Math.tan(pitch) * far, what).toBeCloseTo(near[1] + 0.15, 4);
      }
    }
  });
});
