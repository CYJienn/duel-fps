import { fits, supportHeight, trace } from './collision.ts';
import { BODY } from './config.ts';
import { MAP, type Vec3 } from './map.ts';

/*
 * Where somebody can walk, for the bot and for the targets in practice. The map is read once into a grid
 * of places where a standing player fits.
 * Nothing here is written by hand, so a changed map needs no other change.
 */

const CELL = 0.5;
/** Dropping off the platform is allowed, climbing back is not. */
const MAX_DROP = 1.2;
const DROP_COST = 2;
/** Walking close to a wall is slower and gives a worse view, so it costs a little more. */
const WALL_COST = 0.35;

const { solids } = MAP;
const [west, east] = [Math.min(...solids.map((s) => s.min[0])), Math.max(...solids.map((s) => s.max[0]))];
const [north, south] = [Math.min(...solids.map((s) => s.min[2])), Math.max(...solids.map((s) => s.max[2]))];
const COLS = Math.round((east - west) / CELL);
const ROWS = Math.round((south - north) / CELL);

/** Height of the floor for somebody who stands here, or null when nobody fits. */
export function groundAt(x: number, z: number): number | null {
  let y = -Infinity;
  for (const s of solids) {
    const top = supportHeight(s, x, z);
    // Taller things are walls. Nobody gets on top of them.
    if (top > y && top < BODY.standHeight) y = top;
  }
  return y > -Infinity && fits(solids, x, y, z, BODY.standHeight) ? y : null;
}

interface Grid {
  /** NaN where nobody fits. */
  height: Float32Array;
  cost: Float32Array;
}
let grid: Grid | null = null;

function build(): Grid {
  const height = new Float32Array(COLS * ROWS);
  const cost = new Float32Array(COLS * ROWS);
  for (let i = 0; i < height.length; i++) {
    const [x, z] = centre(i);
    height[i] = groundAt(x, z) ?? NaN;
  }
  for (let i = 0; i < height.length; i++) {
    const [c, r] = [i % COLS, Math.floor(i / COLS)];
    let near = 0;
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const n = index(c + dc, r + dr);
      if (n < 0 || Number.isNaN(height[n]!)) near++;
    }
    cost[i] = 1 + near * WALL_COST;
  }
  return { height, cost };
}

const theGrid = (): Grid => (grid ??= build());
const index = (c: number, r: number): number => (c < 0 || r < 0 || c >= COLS || r >= ROWS ? -1 : r * COLS + c);
const centre = (i: number): [number, number] => [west + ((i % COLS) + 0.5) * CELL, north + (Math.floor(i / COLS) + 0.5) * CELL];

/** The nearest place on the grid with about the same height, or -1. */
function cellNear(x: number, y: number, z: number): number {
  const { height } = theGrid();
  const [c, r] = [Math.floor((x - west) / CELL), Math.floor((z - north) / CELL)];
  let best = -1;
  let least = Infinity;
  for (let ring = 0; ring <= 6 && best < 0; ring++) {
    for (let dr = -ring; dr <= ring; dr++) {
      for (let dc = -ring; dc <= ring; dc++) {
        if (Math.max(Math.abs(dr), Math.abs(dc)) !== ring) continue;
        const i = index(c + dc, r + dr);
        if (i < 0 || Number.isNaN(height[i]!)) continue;
        const [cx, cz] = centre(i);
        const d = Math.hypot(cx - x, cz - z) + Math.abs(height[i]! - y) * 2;
        if (d < least) [least, best] = [d, i];
      }
    }
  }
  return best;
}

const point = (i: number): Vec3 => {
  const [x, z] = centre(i);
  return [x, theGrid().height[i]!, z];
};

const NEIGHBOURS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;

/** Calls back for every place that can be reached from here in one move. */
function around(i: number, visit: (n: number, cost: number) => void): void {
  const { height, cost } = theGrid();
  const [c, r, y] = [i % COLS, Math.floor(i / COLS), height[i]!];
  const level = (n: number): boolean => n >= 0 && Math.abs(height[n]! - y) <= BODY.stepHeight;
  for (const [dc, dr] of NEIGHBOURS) {
    const n = index(c + dc, r + dr);
    if (n < 0 || Number.isNaN(height[n]!)) continue;
    const diagonal = dc !== 0 && dr !== 0;
    if (level(n)) {
      // No cutting across the corner of a wall.
      if (diagonal && !(level(index(c + dc, r)) && level(index(c, r + dr)))) continue;
      visit(n, (diagonal ? Math.SQRT2 : 1) * cost[n]!);
    } else if (!diagonal && height[n]! < y && y - height[n]! <= MAX_DROP) {
      visit(n, cost[n]! + DROP_COST);
    }
  }
}

/** Smallest number first. */
class Heap {
  private items: number[] = [];
  private keys: number[] = [];
  get size(): number {
    return this.items.length;
  }
  push(item: number, key: number): void {
    let i = this.items.length;
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (this.keys[up]! <= key) break;
      this.items[i] = this.items[up]!;
      this.keys[i] = this.keys[up]!;
      i = up;
    }
    this.items[i] = item;
    this.keys[i] = key;
  }
  pop(): number {
    const top = this.items[0]!;
    const item = this.items.pop()!;
    const key = this.keys.pop()!;
    const n = this.items.length;
    if (n === 0) return top;
    let i = 0;
    for (;;) {
      let kid = 2 * i + 1;
      if (kid >= n) break;
      if (kid + 1 < n && this.keys[kid + 1]! < this.keys[kid]!) kid++;
      if (this.keys[kid]! >= key) break;
      this.items[i] = this.items[kid]!;
      this.keys[i] = this.keys[kid]!;
      i = kid;
    }
    this.items[i] = item;
    this.keys[i] = key;
    return top;
  }
}

/** Whether somebody can walk straight from one place to the other. */
export function walkable(a: Vec3, b: Vec3): boolean {
  const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / 0.25));
  let y = a[1];
  for (let i = 1; i <= n; i++) {
    const g = groundAt(a[0] + ((b[0] - a[0]) * i) / n, a[2] + ((b[2] - a[2]) * i) / n);
    if (g === null || Math.abs(g - y) > BODY.stepHeight) return false;
    y = g;
  }
  return true;
}

/** The corners of the shortest way, without the start. Null when there is none. */
export function findPath(from: Vec3, to: Vec3): Vec3[] | null {
  const [start, goal] = [cellNear(...from), cellNear(...to)];
  if (start < 0 || goal < 0) return null;
  const size = COLS * ROWS;
  const best = new Float32Array(size).fill(Infinity);
  const came = new Int32Array(size).fill(-1);
  const heap = new Heap();
  const [gc, gr] = [goal % COLS, Math.floor(goal / COLS)];
  const guess = (i: number): number => {
    const [dc, dr] = [Math.abs((i % COLS) - gc), Math.abs(Math.floor(i / COLS) - gr)];
    return Math.max(dc, dr) + (Math.SQRT2 - 1) * Math.min(dc, dr);
  };
  best[start] = 0;
  heap.push(start, guess(start));
  while (heap.size > 0) {
    const i = heap.pop();
    if (i === goal) break;
    around(i, (n, cost) => {
      const total = best[i]! + cost;
      if (total >= best[n]!) return;
      best[n] = total;
      came[n] = i;
      heap.push(n, total + guess(n));
    });
  }
  if (goal !== start && came[goal]! < 0) return null;
  const cells: Vec3[] = [];
  for (let i = goal; i !== start; i = came[i]!) cells.push(point(i));
  cells.reverse();
  return straighten(from, cells);
}

/** Leaves out every point that can be skipped by walking straight on. */
function straighten(from: Vec3, cells: readonly Vec3[]): Vec3[] {
  const out: Vec3[] = [];
  let at = from;
  for (let i = 0; i < cells.length;) {
    let far = i;
    for (let step = 16; step >= 1; step = step >> 1) {
      while (far + step < cells.length && walkable(at, cells[far + step]!)) far += step;
    }
    at = cells[far]!;
    out.push(at);
    i = far + 1;
  }
  return out;
}

/** Nothing solid between two points. */
export function clearView(from: Vec3, to: Vec3): boolean {
  const d: Vec3 = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const length = Math.hypot(...d);
  return length < 0.01 || !trace(solids, from, [d[0] / length, d[1] / length, d[2] / length], length);
}

/** The closest place, by walking, that cannot be seen from a point. Null when there is none near. */
export function findCover(from: Vec3, danger: Vec3, maxSteps = 14): Vec3 | null {
  const start = cellNear(...from);
  if (start < 0) return null;
  const walked = new Map<number, number>([[start, 0]]);
  const heap = new Heap();
  heap.push(start, 0);
  while (heap.size > 0) {
    const i = heap.pop();
    const p = point(i);
    if (i !== start && !clearView(danger, [p[0], p[1] + BODY.standEye, p[2]]) && !clearView(danger, [p[0], p[1] + 0.9, p[2]])) return p;
    const so = walked.get(i)!;
    around(i, (n, cost) => {
      const total = so + cost;
      if (total > maxSteps || total >= (walked.get(n) ?? Infinity)) return;
      walked.set(n, total);
      heap.push(n, total);
    });
  }
  return null;
}

/** Every place a player can walk to from the first spawn, for choosing where to look and for the tests. */
export function reachable(): Vec3[] {
  const { x, y, z } = MAP.spawns[0];
  const start = cellNear(x, y, z);
  const seen = new Set([start]);
  const todo = [start];
  for (let i = todo.pop(); i !== undefined; i = todo.pop()) {
    around(i, (n) => {
      if (!seen.has(n)) {
        seen.add(n);
        todo.push(n);
      }
    });
  }
  return [...seen].map(point);
}
