/* Turns the drawn plans in this folder into the map files of the game.
     node tools/maps/plan.ts <id> [output.json]
   A plan is a drawing: one letter for each 2 x 2 metres. # is a building, = a container or a wall of its own kind,
   ^ a roof over a passage. Everything smaller stands in <id>.ts beside it, in metres. */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { Rect, Solid, ZoneName } from '../../src/shared/map.ts';

export interface Plan {
  name: string;
  about: string;
  /** What the letters are. Heights in metres. */
  walls: Record<string, { mat: string; height: number }>;
  /** The drawing shows the east half only, and the west half is its mirror picture. */
  mirrored: boolean;
  wallHeight: number;
  reflections: [number, number, number];
  zones: { name: ZoneName; at: Rect }[];
  places: { name: string; at: Rect }[];
  areas: Record<string, { yawDeg: number; at: number[][] }>;
  layouts: { attack: string; defend: string; closed: ZoneName }[];
  /** Crates, platforms, roofs. In a mirrored plan those with twin get a mirror picture as well. */
  things: (Omit<Solid, 'min' | 'max'> & { min: number[]; max: number[]; twin?: boolean })[];
}
const here = dirname(fileURLToPath(import.meta.url));
const id = process.argv[2]!;
const { plan } = (await import(pathToFileURL(join(here, `${id}.ts`)).href)) as { plan: Plan };
const CELL = 2;
let rows = readFileSync(join(here, `${id}.txt`), 'utf8').trimEnd().split(/\r?\n/);
const wide = Math.max(...rows.map((r) => r.length));
rows.forEach((r, i) => {
  if (r.length !== wide) throw new Error(`Line ${i + 1} has ${r.length} letters instead of ${wide}.`);
});
if (plan.mirrored) rows = rows.map((r) => [...r].reverse().join('') + r);
const [cols, count] = [rows[0]!.length, rows.length];
const [west, north] = [(-cols * CELL) / 2, (-count * CELL) / 2];
const H = plan.wallHeight;

// Letters of one kind that touch become as few boxes as possible: the largest rectangle first.
const solids: Solid[] = [];
const grid = rows.map((r) => [...r]);
const numbers: Record<string, number> = {};
for (;;) {
  let best = { size: 0, r: 0, c: 0, w: 0, h: 0 };
  for (let r = 0; r < count; r++) for (let c = 0; c < cols; c++) {
    const letter = grid[r]![c]!;
    if (!(letter in plan.walls)) continue;
    let most = cols;
    for (let h = 1; r + h <= count; h++) {
      let w = 0;
      while (w < most && c + w < cols && grid[r + h - 1]![c + w] === letter) w++;
      most = Math.min(most, w);
      if (most === 0) break;
      // Long thin walls look better as several houses.
      if (most * h > best.size) best = { size: most * h, r, c, w: most, h };
    }
  }
  if (best.size === 0) break;
  const { r, c, w, h } = best;
  const letter = grid[r]![c]!;
  for (let i = 0; i < h; i++) for (let j = 0; j < w; j++) grid[r + i]![c + j] = '.';
  const { mat, height } = plan.walls[letter]!;
  numbers[mat] = (numbers[mat] ?? 0) + 1;
  solids.push({ id: `${mat}-${numbers[mat]}`, mat, min: [west + c * CELL, 0, north + r * CELL], max: [west + (c + w) * CELL, height, north + (r + h) * CELL] });
}
const [east, south] = [-west, -north];
solids.unshift({ id: 'floor', mat: 'floor', min: [west - 1, -0.5, north - 1], max: [east + 1, 0, south + 1] });
for (const [name, min, max] of [
  ['edge-west', [west - 1, 0, north - 1], [west, H, south + 1]], ['edge-east', [east, 0, north - 1], [east + 1, H, south + 1]],
  ['edge-north', [west, 0, north - 1], [east, H, north]], ['edge-south', [west, 0, south], [east, H, south + 1]],
] as const) solids.push({ id: name, mat: 'edge', min, max });
for (const { twin, ...t } of plan.things) {
  solids.push(t as unknown as Solid);
  if (!twin) continue;
  const ramp = t.ramp && { ...t.ramp, dir: (t.ramp.axis === 'x' ? -t.ramp.dir : t.ramp.dir) as 1 | -1 };
  solids.push({ ...t, id: `${t.id}~`, min: [-t.max[0]!, t.min[1]!, t.min[2]!], max: [-t.min[0]!, t.max[1]!, t.max[2]!], ...(ramp && { ramp }) } as Solid);
}
const { name, about, reflections, zones, places, areas, layouts } = plan;
const list = (items: readonly unknown[]): string => (items.length === 0 ? '[]' : `[\n${items.map((s) => `    ${JSON.stringify(s)}`).join(',\n')}\n  ]`);
const out = process.argv[3] ?? join(here, '..', '..', 'src', 'shared', 'maps', `${id}.json`);
writeFileSync(out, `{
  "name": ${JSON.stringify(name)},
  "about": ${JSON.stringify(about)},
  "comment": "Written by tools/maps/plan.ts from tools/maps/${id}.txt and ${id}.ts. Change those, not this file. Metres.",
  "height": ${H},
  "reflections": ${JSON.stringify(reflections)},
  "whole": ${list(solids)},
  "half": [],
  "zones": ${list(zones)},
  "places": ${list(places)},
  "areas": {\n${Object.entries(areas).map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n')}\n  },
  "layouts": ${list(layouts)}
}
`);
console.log(`${out}: ${solids.length} solids`);
