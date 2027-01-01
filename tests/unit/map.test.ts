import { describe, expect, it } from 'vitest';
import { BODY, MOVE } from '../../src/shared/config.ts';
import { fits, raycast } from '../../src/shared/collision.ts';
import { HOME, inside, MAP_IDS, MAPS, placeAt, zoneAt, type GameMap } from '../../src/shared/map.ts';
import { navOf } from '../../src/shared/nav.ts';
import { packYaw } from '../../src/shared/math.ts';
import { BTN, spawnState, stepMovement } from '../../src/shared/movement.ts';

const EYE = BODY.standEye;
const clear = (a: readonly number[], b: readonly number[]): boolean => {
  const d = [b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!];
  return raycast(HOME.solids, a, d) >= 1;
};

describe('Depot', () => {
  it('is identical after a half turn', () => {
    const key = (min: readonly number[], max: readonly number[]): string =>
      [...min, ...max].map((n) => (n === 0 ? 0 : n).toFixed(4)).join();
    const here = HOME.solids.map((s) => key(s.min, s.max)).sort();
    const turned = HOME.solids
      .map((s) => key([-s.max[0], s.min[1], -s.max[2]], [-s.min[0], s.max[1], -s.min[2]]))
      .sort();
    expect(turned).toEqual(here);
  });

  it('has clear spawns that cannot see each other from anywhere nearby', () => {
    const [a, b] = HOME.spawns;
    for (const s of [a, b]) expect(fits(HOME.solids, s.x, s.y, s.z, BODY.standHeight)).toBe(true);
    for (let da = -3; da <= 3; da++) {
      for (let db = -3; db <= 3; db++) {
        expect(clear([a.x, EYE, a.z + da], [b.x, EYE, b.z + db])).toBe(false);
      }
    }
  });

  it('has a middle sightline of 25 to 28 m and nothing over 30 m', () => {
    const points: number[][] = [];
    for (let x = -17.5; x <= 17.5; x += 0.5) {
      for (let z = -11.5; z <= 11.5; z += 0.5) {
        if (fits(HOME.solids, x, 0, z, BODY.standHeight)) points.push([x, EYE, z]);
      }
    }
    let longest = 0;
    let middle = 0;
    let worst: number[][] = [];
    for (const p of points) {
      for (const q of points) {
        const d = Math.hypot(p[0]! - q[0]!, p[2]! - q[2]!);
        if (q[0]! <= p[0]! || d <= Math.min(longest, 24)) continue;
        if (!clear(p, q)) continue;
        if (d > longest) [longest, worst] = [d, [p, q]];
        if (Math.abs(p[2]!) < 2.5 && Math.abs(q[2]!) < 2.5) middle = Math.max(middle, d);
      }
    }
    expect(middle).toBeGreaterThan(24);
    expect(middle).toBeLessThanOrEqual(28);
    expect(longest, JSON.stringify(worst)).toBeLessThanOrEqual(30);
  });
});

describe('fairness and reach', () => {
  const STEP = 0.25;
  const free = (x: number, z: number): boolean => fits(HOME.solids, x, 0, z, BODY.standHeight);

  /** Seconds to run from a spawn to every free floor position, by the shortest way around walls. */
  function times(from: { x: number; z: number }): Map<string, { x: number; z: number; t: number }> {
    const key = (i: number, j: number): string => `${i},${j}`;
    const done = new Map<string, { x: number; z: number; t: number }>();
    const buckets: [number, number][][] = [[[Math.round(from.x / STEP), Math.round(from.z / STEP)]]];
    const moves: [number, number][] = [];
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) if (Math.abs(i) + Math.abs(j) > 0) moves.push([i, j]);
    const cost = new Map<string, number>([[key(...buckets[0]![0]!), 0]]);
    for (let b = 0; b < buckets.length; b++) {
      for (const [i, j] of buckets[b] ?? []) {
        const k = key(i, j);
        const t = cost.get(k)!;
        if (done.has(k)) continue;
        done.set(k, { x: i * STEP, z: j * STEP, t });
        for (const [di, dj] of moves) {
          const [ni, nj] = [i + di, j + dj];
          const next = key(ni, nj);
          const nt = t + (Math.hypot(di, dj) * STEP) / MOVE.runSpeed;
          if (done.has(next) || nt >= (cost.get(next) ?? Infinity)) continue;
          if (!free(ni * STEP, nj * STEP) || !free((i + di / 2) * STEP, (j + dj / 2) * STEP)) continue;
          cost.set(next, nt);
          (buckets[Math.floor(nt * 100)] ??= []).push([ni, nj]);
        }
      }
    }
    return done;
  }

  it('gives both players the same way to every crossing, and first sight after 3 to 5 s', () => {
    const [a, b] = HOME.spawns.map(times) as [ReturnType<typeof times>, ReturnType<typeof times>];
    const at = (m: typeof a, x: number, z: number): number => m.get(`${x / STEP},${z / STEP}`)!.t;
    for (const [x, z] of [[-5.75, 3], [5.75, 3], [-5.75, -3], [5.75, -3], [0, 1.75], [0, -1.75], [-8.75, 9], [8.75, -9]] as const) {
      expect(Math.abs(at(a, x, z) - at(b, -x, -z)), `${x}, ${z}`).toBeLessThan(0.1);
    }

    // The earliest moment at which two players running flat out can see each other.
    const all = [...[...a.values()].map((p) => ({ ...p, side: 0 })), ...[...b.values()].map((p) => ({ ...p, side: 1 }))].sort((p, q) => p.t - q.t);
    const seen: (typeof all)[] = [[], []];
    const walls = HOME.solids.filter((s) => s.min[1] < EYE && s.max[1] > EYE);
    // Neighbouring lines are mostly blocked by the same wall, so that one is tried first.
    let last = walls[0]!;
    type Spot = { x: number; z: number };
    const blocks = (w: typeof last, p: Spot, q: Spot): boolean => raycast([w], [p.x, EYE, p.z], [q.x - p.x, 0, q.z - p.z]) < 1;
    const sees = (p: Spot, q: Spot): boolean => {
      if (blocks(last, p, q)) return false;
      const wall = walls.find((w) => blocks(w, p, q));
      if (wall) last = wall;
      return !wall;
    };
    const first = all.find((p) => {
      seen[p.side]!.push(p);
      return seen[1 - p.side]!.some((q) => sees(p, q));
    })!;
    console.log(`first sight after ${first.t.toFixed(2)} s; spawn to the middle ${at(a, 0, 1.75).toFixed(1)} s`);
    expect(first.t).toBeGreaterThanOrEqual(3);
    expect(first.t).toBeLessThan(5);
  }, 120_000);
});

describe.each(MAP_IDS)('%s', (id) => {
  const map: GameMap = MAPS[id];
  const nav = navOf(map);

  it('has room for five players at every start, out of sight of the other team', () => {
    expect(map.layouts.length).toBeGreaterThanOrEqual(2);
    for (const { attack, defend, closed } of map.layouts) {
      for (const team of [attack, defend]) {
        expect(team).toHaveLength(5);
        for (const s of team) {
          expect(fits(map.solids, s.x, s.y, s.z, BODY.standHeight), `${s.x}, ${s.z}`).toBe(true);
          for (const o of team) if (o !== s) expect(Math.hypot(s.x - o.x, s.z - o.z)).toBeGreaterThan(1.4);
        }
      }
      for (const a of attack) for (const d of defend) expect(nav.clearView([a.x, EYE, a.z], [d.x, EYE, d.z])).toBe(false);
      // The attackers start in the closed zone, if there is one, and never in or near an open one.
      if (closed) expect(attack.filter((s) => inside(map.zones.find((z) => z.name === closed)!.at, s.x, s.z)).length).toBeGreaterThan(2);
      for (const s of [...attack, ...defend]) expect([null, closed]).toContain(zoneAt(map, s.x, s.z));
    }
  });

  it('lets defenders reach every open zone well before the attackers', () => {
    for (const { attack, defend, closed } of map.layouts) {
      for (const zone of map.zones) {
        if (zone.name === closed) continue;
        const [w, n, e, s] = zone.at;
        const spots = nav.reachable().filter(([x, y, z]) => y === 0 && x > w && x < e && z > n && z < s);
        expect(spots.length).toBeGreaterThan(20);
        const time = (team: typeof attack): number => Math.min(...spots.filter((_, i) => i % 7 === 0).map((p) => nav.walk([team[0]!.x, 0, team[0]!.z], p))) / 5.46;
        const [there, here] = [time(attack), time(defend)];
        expect(here, `${zone.name}, defenders`).toBeLessThan(there + (id === 'depot' ? 1 : -1.5));
        expect(there, `${zone.name}, attackers`).toBeLessThan(15);
      }
    }
  });

  it('knows a way from wherever somebody can stand, also beside and on top of crates', () => {
    const [west, north] = map.bounds;
    const goal = nav.reachable()[0]!;
    const lost: string[] = [];
    const ask = (x: number, y: number, z: number): void => {
      if (!nav.findPath([x, y, z], goal)) lost.push(`${x.toFixed(1)}, ${y}, ${z.toFixed(1)}`);
    };
    // On the floor: everywhere that can be walked to in small steps. Closed gaps between containers do not count.
    const STEP = 0.23;
    const at = (i: number, j: number): [number, number] => [west + i * STEP, north + j * STEP];
    const seen = new Set<string>();
    const todo: [number, number][] = [[Math.round((goal[0] - west) / STEP), Math.round((goal[2] - north) / STEP)]];
    for (let p = todo.pop(); p; p = todo.pop()) {
      const [x, z] = at(...p);
      if (seen.has(p.join()) || !fits(map.solids, x, 0.001, z, BODY.standHeight)) continue;
      seen.add(p.join());
      ask(x, 0, z);
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) todo.push([p[0] + di, p[1] + dj]);
    }
    expect(seen.size).toBeGreaterThan(5000);
    for (const { min, max, mat } of map.solids) {
      if (mat !== 'cover' || min[1] !== 0 || max[1] > 1.5) continue;
      for (const [x, z] of [[min[0], min[2]], [max[0], max[2]], [(min[0] + max[0]) / 2, (min[2] + max[2]) / 2]] as const) if (fits(map.solids, x, max[1] + 0.001, z, BODY.standHeight)) ask(x, max[1], z);
    }
    expect(lost).toEqual([]);
  });

  it('has a name for every place, and nothing beyond the reach of the messages', () => {
    const places = nav.reachable();
    expect(places.length).toBeGreaterThan(1500);
    expect(places.filter(([x, , z]) => placeAt(map, x, z) === '')).toEqual([]);
    for (const n of map.bounds) expect(Math.abs(n)).toBeLessThanOrEqual(64);
  });

  it('no chain of jumps leads onto a wall or out of the map', () => {
    // From every place a player can stand, run and jump in 8 directions at full speed, using the real movement code.
    const CELL = 0.5;
    const seen = new Map<string, { x: number; y: number; z: number }>();
    const queue: { x: number; y: number; z: number }[] = [];
    const visit = (p: { x: number; y: number; z: number }): void => {
      const key = [Math.round(p.x / CELL), Math.round(p.y * 20), Math.round(p.z / CELL)].join();
      if (seen.has(key)) return;
      const place = { x: p.x, y: p.y, z: p.z };
      seen.set(key, place);
      queue.push(place);
    };
    for (const { attack, defend } of map.layouts) for (const s of [attack[0]!, defend[0]!]) visit(s);
    for (let from = queue.pop(); from; from = queue.pop()) {
      // A jump goes less than 7 m far, so only what is near is tried.
      const { x, z } = from;
      const near = { ...map, solids: map.solids.filter((s) => s.min[0] < x + 8 && s.max[0] > x - 8 && s.min[2] < z + 8 && s.max[2] > z - 8) };
      for (let d = 0; d < 8; d++) {
        const yaw = packYaw((d * Math.PI) / 4);
        const [vx, vz] = [-Math.sin((d * Math.PI) / 4) * 6.1, -Math.cos((d * Math.PI) / 4) * 6.1];
        for (const jump of [0, BTN.jump]) {
          const s = { ...spawnState({ ...from, yaw: 0 }), ...from, vx, vz };
          for (let i = 0; i < (jump ? 60 : 6); i++) {
            stepMovement(near, s, BTN.forward | (i === 0 ? jump : 0), yaw, 6.1);
            if (s.grounded && i > 0) break;
          }
          if (s.grounded) visit(s);
        }
      }
    }
    const places = [...seen.values()];
    const heights = [...new Set(places.map((p) => p.y.toFixed(2)))].map(Number).sort((p, q) => p - q);
    console.log(`${places.length} reachable places; highest ${heights.at(-1)} m`);
    expect(places.length).toBeGreaterThan(1500);
    for (const p of places) {
      expect(inside(map.bounds, p.x, p.z)).toBe(true);
      expect(fits(map.solids, p.x, p.y, p.z, BODY.standHeight)).toBe(true);
    }
    // Crates may be climbed, and from the highest one a jump leads onto nothing else.
    expect(heights.at(-1)!).toBeLessThanOrEqual(1.86);
  }, 30_000);
});
