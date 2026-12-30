import { blocked, fits, supportHeight } from './collision.ts';
import { BODY } from './config.ts';
import type { GameMap, Solid, Vec3 } from './map.ts';

/*
 * Where somebody can walk, for the bots and for the targets in practice. The map is read once into a grid
 * of places where a standing player fits.
 * Nothing here is written by hand, so a changed map needs no other change.
 */

const CELL = 0.5;
/** Dropping off a platform is allowed, climbing back is not. */
const MAX_DROP = 1.5;
const DROP_COST = 2;
/** Walking close to a wall is slower and gives a worse view, so it costs a little more. */
const WALL_COST = 0.35;
/** The solids are sorted into squares of this size, so that a place asks only the few around it. */
const BIN = 2;
/** Ways to this many goals are kept. */
const KEPT = 64;

const NEIGHBOURS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;
/** The way back, as a place in NEIGHBOURS. */
const BACK = [1, 0, 3, 2, 7, 6, 5, 4] as const;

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
  /** The item with the smallest number, and that number in lastKey. */
  lastKey = 0;
  pop(): number {
    const top = this.items[0]!;
    this.lastKey = this.keys[0]!;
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

/** Walking lengths from everywhere to one goal. */
type Field = Float32Array;

export class Nav {
  readonly map: GameMap;
  private readonly west: number;
  private readonly north: number;
  private readonly cols: number;
  private readonly rows: number;
  private readonly binCols: number;
  private readonly bins: Solid[][];
  /** NaN where nobody fits. */
  private readonly height: Float32Array;
  private readonly cost: Float32Array;
  /** What each of the eight moves from a cell costs. Worked out once, because every way needs all of them. */
  private readonly moves: Float32Array;
  private readonly fields = new Map<number, Field>();

  constructor(map: GameMap) {
    this.map = map;
    const [west, north, east, south] = map.bounds;
    [this.west, this.north] = [west, north];
    this.cols = Math.round((east - west) / CELL);
    this.rows = Math.round((south - north) / CELL);
    this.binCols = Math.ceil((east - west) / BIN);
    const binRows = Math.ceil((south - north) / BIN);
    this.bins = Array.from({ length: this.binCols * binRows }, () => []);
    for (const s of map.solids) {
      const at = (v: number, from: number, most: number): number => Math.max(0, Math.min(most - 1, Math.floor((v - from) / BIN)));
      for (let r = at(s.min[2] - BODY.radius, north, binRows); r <= at(s.max[2] + BODY.radius, north, binRows); r++) {
        for (let c = at(s.min[0] - BODY.radius, west, this.binCols); c <= at(s.max[0] + BODY.radius, west, this.binCols); c++) this.bins[r * this.binCols + c]!.push(s);
      }
    }
    this.height = new Float32Array(this.cols * this.rows);
    this.cost = new Float32Array(this.cols * this.rows);
    for (let i = 0; i < this.height.length; i++) this.height[i] = this.groundAt(...this.centre(i)) ?? NaN;
    for (let i = 0; i < this.height.length; i++) {
      const [c, r] = [i % this.cols, Math.floor(i / this.cols)];
      let near = 0;
      for (const [dc, dr] of NEIGHBOURS.slice(0, 4)) {
        const n = this.index(c + dc, r + dr);
        if (n < 0 || Number.isNaN(this.height[n]!)) near++;
      }
      this.cost[i] = 1 + near * WALL_COST;
    }
    this.moves = new Float32Array(this.height.length * 8).fill(Infinity);
    for (let i = 0; i < this.height.length; i++) {
      if (Number.isNaN(this.height[i]!)) continue;
      const [c, r] = [i % this.cols, Math.floor(i / this.cols)];
      NEIGHBOURS.forEach(([dc, dr], k) => {
        const n = this.index(c + dc, r + dr);
        if (n >= 0 && !Number.isNaN(this.height[n]!)) this.moves[i * 8 + k] = this.move(i, dc, dr, n);
      });
    }
  }

  private index(c: number, r: number): number {
    return c < 0 || r < 0 || c >= this.cols || r >= this.rows ? -1 : r * this.cols + c;
  }
  private centre(i: number): [number, number] {
    return [this.west + ((i % this.cols) + 0.5) * CELL, this.north + (Math.floor(i / this.cols) + 0.5) * CELL];
  }
  private point(i: number): Vec3 {
    const [x, z] = this.centre(i);
    return [x, this.height[i]!, z];
  }

  /** Height of the floor for somebody who stands here, or null when nobody fits. */
  groundAt(x: number, z: number): number | null {
    const near = this.bins[Math.floor((z - this.north) / BIN) * this.binCols + Math.floor((x - this.west) / BIN)];
    if (!near || x < this.west || x >= this.west + this.binCols * BIN) return null;
    let y = -Infinity;
    for (const s of near) {
      const top = supportHeight(s, x, z);
      // Taller things are walls. Nobody gets on top of them.
      if (top > y && top < BODY.standHeight) y = top;
    }
    return y > -Infinity && fits(near, x, y, z, BODY.standHeight) ? y : null;
  }

  /** The nearest place on the grid with about the same height, or -1. */
  private cellNear(x: number, y: number, z: number): number {
    const [c, r] = [Math.floor((x - this.west) / CELL), Math.floor((z - this.north) / CELL)];
    let best = -1;
    let least = Infinity;
    // A step further out may still be better: beside a crate the first place is on top of it.
    for (let ring = 0; ring <= 6 && least > (ring - 0.5) * CELL; ring++) {
      for (let dr = -ring; dr <= ring; dr++) {
        for (let dc = -ring; dc <= ring; dc++) {
          if (Math.max(Math.abs(dr), Math.abs(dc)) !== ring) continue;
          const i = this.index(c + dc, r + dr);
          if (i < 0 || Number.isNaN(this.height[i]!)) continue;
          const [cx, cz] = this.centre(i);
          const d = Math.hypot(cx - x, cz - z) + Math.abs(this.height[i]! - y) * 2;
          if (d < least) [least, best] = [d, i];
        }
      }
    }
    return best;
  }

  /** What one move costs, in cells, or Infinity when it is not possible. */
  private move(from: number, dc: number, dr: number, to: number): number {
    const { height, cost, cols } = this;
    const y = height[from]!;
    const drop = y - height[to]!;
    const diagonal = dc !== 0 && dr !== 0;
    if (Math.abs(drop) <= BODY.stepHeight) {
      // No cutting across the corner of a wall.
      if (diagonal && !(Math.abs(height[from + dc]! - y) <= BODY.stepHeight && Math.abs(height[from + dr * cols]! - y) <= BODY.stepHeight)) return Infinity;
      return (diagonal ? Math.SQRT2 : 1) * cost[to]!;
    }
    return !diagonal && drop > 0 && drop <= MAX_DROP ? cost[to]! + DROP_COST : Infinity;
  }

  /** Calls back for every place that can be reached from here in one move. */
  private around(i: number, visit: (n: number, cost: number) => void): void {
    for (let k = 0; k < 8; k++) {
      const cost = this.moves[i * 8 + k]!;
      if (cost < Infinity) visit(i + NEIGHBOURS[k]![0] + NEIGHBOURS[k]![1] * this.cols, cost);
    }
  }

  /** Whether somebody can walk straight from one place to the other. */
  walkable(a: Vec3, b: Vec3): boolean {
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / 0.25));
    let y = a[1];
    for (let i = 1; i <= n; i++) {
      const g = this.groundAt(a[0] + ((b[0] - a[0]) * i) / n, a[2] + ((b[2] - a[2]) * i) / n);
      if (g === null || Math.abs(g - y) > BODY.stepHeight) return false;
      y = g;
    }
    return true;
  }

  /** The way to a goal from everywhere at once. Bots often share a goal, so it is kept for the next one. */
  private field(goal: number): Field {
    const kept = this.fields.get(goal);
    this.fields.delete(goal);
    const f = kept ?? new Float32Array(this.cols * this.rows).fill(Infinity);
    this.fields.set(goal, f);
    if (kept) return f;
    if (this.fields.size > KEPT) this.fields.delete(this.fields.keys().next().value!);
    // No move costs less than 1. So everything between two whole numbers can be done in any order,
    // and a list for each whole number is enough. That is several times faster than keeping them sorted.
    const { moves, cols } = this;
    const lists: number[][] = [[goal]];
    const done = new Uint8Array(f.length);
    f[goal] = 0;
    for (let at = 0; at < lists.length; at++) {
      const list = lists[at];
      if (!list) continue;
      for (const i of list) {
        if (done[i]) continue;
        done[i] = 1;
        const so = f[i]!;
        const c = i % cols;
        for (let k = 0; k < 8; k++) {
          const [dc, dr] = NEIGHBOURS[k]!;
          const n = i + dc + dr * cols;
          if (n < 0 || n >= f.length || c + dc < 0 || c + dc >= cols || done[n]) continue;
          const total = so + moves[n * 8 + BACK[k]!]!;
          if (total >= f[n]! - 1e-4) continue;
          f[n] = total;
          (lists[Math.floor(f[n]!)] ??= []).push(n);
        }
      }
    }
    return f;
  }

  /** How far it is to walk, in metres. Infinity when there is no way. */
  walk(from: Vec3, to: Vec3): number {
    const [start, goal] = [this.cellNear(...from), this.cellNear(...to)];
    return start < 0 || goal < 0 ? Infinity : this.field(goal)[start]! * CELL;
  }

  /** The corners of the shortest way, without the start. Null when there is none. */
  findPath(from: Vec3, to: Vec3): Vec3[] | null {
    const [start, goal] = [this.cellNear(...from), this.cellNear(...to)];
    if (start < 0 || goal < 0) return null;
    const f = this.field(goal);
    if (f[start] === Infinity) return null;
    const cells: Vec3[] = [];
    for (let i = start; i !== goal && cells.length < 2000;) {
      let next = -1;
      let least = Infinity;
      this.around(i, (n, cost) => {
        if (cost + f[n]! < least) [least, next] = [cost + f[n]!, n];
      });
      if (next < 0) return null;
      cells.push(this.point(next));
      i = next;
    }
    return this.straighten(from, cells);
  }

  /** Leaves out every point that can be skipped by walking straight on. */
  private straighten(from: Vec3, cells: readonly Vec3[]): Vec3[] {
    const out: Vec3[] = [];
    let at = from;
    for (let i = 0; i < cells.length;) {
      let far = i;
      for (let step = 16; step >= 1; step = step >> 1) {
        while (far + step < cells.length && this.walkable(at, cells[far + step]!)) far += step;
      }
      at = cells[far]!;
      out.push(at);
      i = far + 1;
    }
    return out;
  }

  /** Nothing solid between two points. */
  clearView(from: Vec3, to: Vec3): boolean {
    return !blocked(this.map.solids, from, to);
  }

  /** The closest place, by walking, that cannot be seen from a point. Null when there is none near. */
  findCover(from: Vec3, danger: Vec3, maxSteps = 14): Vec3 | null {
    const start = this.cellNear(...from);
    if (start < 0) return null;
    const walked = new Map<number, number>([[start, 0]]);
    const heap = new Heap();
    heap.push(start, 0);
    while (heap.size > 0) {
      const i = heap.pop();
      const p = this.point(i);
      if (i !== start && !this.clearView(danger, [p[0], p[1] + BODY.standEye, p[2]]) && !this.clearView(danger, [p[0], p[1] + 0.9, p[2]])) return p;
      const so = walked.get(i)!;
      this.around(i, (n, cost) => {
        const total = so + cost;
        if (total > maxSteps || total >= (walked.get(n) ?? Infinity)) return;
        walked.set(n, total);
        heap.push(n, total);
      });
    }
    return null;
  }

  private places: Vec3[] | null = null;
  /** Every place a player can walk to from the first spawn, for choosing where to look and for the tests. */
  reachable(): Vec3[] {
    if (this.places) return this.places;
    const { x, y, z } = this.map.spawns[0];
    const start = this.cellNear(x, y, z);
    const seen = new Set([start]);
    const todo = [start];
    for (let i = todo.pop(); i !== undefined; i = todo.pop()) {
      this.around(i, (n) => {
        if (!seen.has(n)) {
          seen.add(n);
          todo.push(n);
        }
      });
    }
    return (this.places = [...seen].map((i) => this.point(i)));
  }
}

const made = new WeakMap<GameMap, Nav>();
/** Reading a map takes a moment, so it is done once. */
export function navOf(map: GameMap): Nav {
  let nav = made.get(map);
  if (!nav) made.set(map, (nav = new Nav(map)));
  return nav;
}
