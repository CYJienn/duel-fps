/* Measures a map plan before it is built in 3D: ways, times, sight lines and starting places.
     node tools/maps/check.ts <id>            a map of the game
     node tools/maps/check.ts <file.json>     one that is not in the game yet */
import { readFileSync } from 'node:fs';
import { BODY, WEAPONS } from '../../src/shared/config.ts';
import { fits } from '../../src/shared/collision.ts';
import { buildMap, inside, MAPS, middleOfRect, type GameMap, type Vec3 } from '../../src/shared/map.ts';
import { navOf } from '../../src/shared/nav.ts';

const name = process.argv[2]!;
const map: GameMap = name.endsWith('.json') ? buildMap('depot', JSON.parse(readFileSync(name, 'utf8'))) : MAPS[name as 'depot'];
const nav = navOf(map);
const [west, north, east, south] = map.bounds;
const run = WEAPONS[0].runSpeed;
const secs = (m: number): string => (m / run).toFixed(1).padStart(5);

const places = nav.reachable();
const zones = map.zones.map((z) => ({ name: z.name, at: z.at, mid: [middleOfRect(z.at)[0], 0, middleOfRect(z.at)[1]] as Vec3 }));
console.log(`${map.name}: ${(east - west).toFixed(0)} x ${(south - north).toFixed(0)} m, ${(places.length / 4).toFixed(0)} m2 to walk on, ${map.solids.length} solids`);
/** The way to the edge of a zone: the shortest to any of its places. */
const toZone = (from: Vec3, z: (typeof zones)[number]): number => Math.min(...places.filter((p) => inside(z.at, p[0], p[2])).filter((_, i) => i % 9 === 0).map((p) => nav.walk(p, from)));
map.layouts.forEach((l, i) => {
  const [a, d] = [l.attack[0]!, l.defend[0]!].map((s): Vec3 => [s.x, s.y, s.z]) as [Vec3, Vec3];
  const cells = zones.filter((z) => z.name !== l.closed).map((z) => `${z.name}: attack ${secs(toZone(a, z))} s, defend ${secs(toZone(d, z))} s`);
  console.log(`layout ${i}, closed ${l.closed ?? '-'}: ${cells.join('   ')}   teams ${nav.walk(a, d).toFixed(0)} m apart`);
  for (const s of [...l.attack, ...l.defend]) if (!fits(map.solids, s.x, s.y, s.z, BODY.standHeight)) console.log(`  NO ROOM at ${s.x}, ${s.z}`);
  for (const p of l.attack) for (const q of l.defend) if (nav.clearView([p.x, 1.6, p.z], [q.x, 1.6, q.z])) console.log(`  SEEN from the start: ${p.x}, ${p.z} and ${q.x}, ${q.z}`);
});

// Sight lines, on a coarse grid of eyes. Only walls count that are higher than an eye.
const CELL = 0.5;
const [w, h] = [Math.round((east - west) / CELL), Math.round((south - north) / CELL)];
const solid = new Uint8Array(w * h);
for (const s of map.solids) {
  if (s.min[1] > 1.6 || s.max[1] < 1.6) continue;
  for (let r = Math.max(0, Math.floor((s.min[2] - north) / CELL + 0.01)); r < Math.min(h, (s.max[2] - north) / CELL - 0.01); r++)
    for (let c = Math.max(0, Math.floor((s.min[0] - west) / CELL + 0.01)); c < Math.min(w, (s.max[0] - west) / CELL - 0.01); c++) solid[r * w + c] = 1;
}
const eyes = places.filter((_, i) => i % 5 === 0);
const long: [number, Vec3, Vec3][] = [];
for (let i = 0; i < eyes.length; i++) for (let j = i + 1; j < eyes.length; j++) {
  const [p, q] = [eyes[i]!, eyes[j]!];
  const d = Math.hypot(p[0] - q[0], p[2] - q[2]);
  if (d < 30) continue;
  const n = Math.ceil(d / 0.4);
  let free = true;
  for (let k = 1; k < n && free; k++) {
    const [x, z] = [p[0] + ((q[0] - p[0]) * k) / n, p[2] + ((q[2] - p[2]) * k) / n];
    free = solid[Math.floor((z - north) / CELL) * w + Math.floor((x - west) / CELL)] === 0;
  }
  if (free) long.push([d, p, q]);
}
long.sort((a, b) => b[0] - a[0]);
console.log(`${long.length} sight lines over 30 m, ${long.filter((l) => l[0] > 35).length} over 35 m`);
const shown: Vec3[] = [];
for (const [d, p, q] of long) {
  if (shown.length >= 8) break;
  if (shown.some((s) => Math.hypot(s[0] - p[0], s[2] - p[2]) < 6)) continue;
  shown.push(p);
  console.log(`  ${d.toFixed(0)} m from ${p[0]}, ${p[2]} to ${q[0]}, ${q[2]}`);
}
if (process.argv.includes('--draw')) {
  const seen = new Set(places.map((p) => `${Math.floor((p[0] - west) / 2)},${Math.floor((p[2] - north) / 2)}`));
  for (let r = 0; r < Math.ceil((south - north) / 2); r++) {
    let line = `${String(Math.round(north + r * 2)).padStart(4)} `;
    for (let c = 0; c < Math.ceil((east - west) / 2); c++) {
      const [x, z] = [west + c * 2 + 1, north + r * 2 + 1];
      line += map.zones.find((n) => inside(n.at, x, z))?.name ?? (seen.has(`${c},${r}`) ? '.' : '#');
    }
    console.log(line);
  }
}
