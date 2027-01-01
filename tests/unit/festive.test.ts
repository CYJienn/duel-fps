import { describe, expect, it } from 'vitest';
import { LANTERN_DROP, lanternsOf, PLANS } from '../../src/client/render/festive/places.ts';
import { trace } from '../../src/shared/collision.ts';
import { BODY, FESTIVE } from '../../src/shared/config.ts';
import { MAP_IDS, MAPS, type Vec3 } from '../../src/shared/map.ts';
import { navOf } from '../../src/shared/nav.ts';

describe.each(MAP_IDS)('the decoration for Chinese New Year on %s', (id) => {
  const map = MAPS[id];
  const plan = PLANS[id];
  const nav = navOf(map);
  const lanterns = plan.ropes.flatMap(lanternsOf);
  const [west, north, east, south] = map.bounds;

  it('has something of everything, inside the map', () => {
    expect(plan.ropes.length).toBeGreaterThanOrEqual(8);
    expect(lanterns.length).toBeGreaterThan(40);
    expect(plan.doors.length).toBeGreaterThanOrEqual(3);
    expect(plan.papers.length).toBeGreaterThanOrEqual(10);
    expect(plan.years.length).toBeGreaterThanOrEqual(3);
    for (const [x, , z] of [...lanterns, ...plan.doors, ...plan.papers, ...plan.years]) expect(x! > west && x! < east && z! > north && z! < south).toBe(true);
  });

  it('hangs too high for anybody to touch', () => {
    for (const [x, y, z] of lanterns) {
      const floor = trace(map.solids, [x, y, z], [0, -1, 0]);
      expect(floor!.dist - LANTERN_DROP, `${x.toFixed(1)}, ${z.toFixed(1)}`).toBeGreaterThan(BODY.standHeight + 0.6);
    }
  });

  it('never hides a player from another one', () => {
    const all = nav.reachable();
    // On the floor nobody can look through something that hangs this high. Somebody on a platform or a crate could.
    const high = all.filter((p) => p[1] > 0.3);
    const others = all.filter((_, i) => i % 4 === 0);
    const bad: string[] = [];
    for (const l of lanterns) {
      const middle: Vec3 = [l[0], l[1] - LANTERN_DROP * 0.6, l[2]];
      for (const a of high) for (const b of others) {
        const [from, to] = [[a[0], a[1] + BODY.standEye, a[2]], [b[0], b[1] + BODY.standHeight - 0.1, b[2]]] as const;
        const way = [to[0]! - from[0]!, to[1]! - from[1]!, to[2]! - from[2]!] as const;
        const long = Math.hypot(...way);
        if (long < 0.5) continue;
        const t = Math.max(0, Math.min(1, ((middle[0] - from[0]!) * way[0] + (middle[1] - from[1]!) * way[1] + (middle[2] - from[2]!) * way[2]) / long ** 2));
        const off = Math.hypot(from[0]! + way[0] * t - middle[0], from[1]! + way[1] * t - middle[1], from[2]! + way[2] * t - middle[2]);
        if (off < FESTIVE.lanternM * 0.6) bad.push(`lantern at ${l.map((n) => n.toFixed(1)).join(', ')} between ${a.join(', ')} and ${b.join(', ')}`);
      }
    }
    expect(bad.slice(0, 3)).toEqual([]);
  });

  it('has every paper flat on a wall', () => {
    for (const [x, y, z, yaw] of [...plan.doors, ...plan.papers, ...plan.years] as [number, number, number, number][]) {
      const out: Vec3 = [Math.sin(yaw), 0, Math.cos(yaw)];
      const wall = trace(map.solids, [x + out[0], y, z + out[2]], [-out[0], 0, -out[2]], 2);
      // Doors lie up to 17 centimetres deep in the wall that stops the players.
      expect(wall!.dist, `${x}, ${z}`).toBeGreaterThan(0.81);
      expect(wall!.dist, `${x}, ${z}`).toBeLessThan(1.15);
    }
  });
});
