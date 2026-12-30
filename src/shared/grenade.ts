import { blocked, trace } from './collision.ts';
import { BLIND, DT, THROW, TICK_RATE, pouchOf, type ThrownSlot } from './config.ts';
import type { GameMap, Solid, Vec3 } from './map.ts';
import { clamp, lerp } from './math.ts';

/*
 * A grenade in the air. The browser and the server take the same steps from the same rounded start, so the
 * server says once where it was thrown, and everybody sees it fly the same way without another word.
 */

export interface Flight {
  slot: ThrownSlot;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Steps until it goes off. */
  left: number;
  still: boolean;
}

/** How far in front of the eye it leaves the hand. */
const AHEAD_M = 0.25;
/** Falls onto a surface slower than this make no sound. */
const QUIET = 1.2;
/** The same rounding as in the messages. */
const place = (m: number): number => Math.round(m * 512) / 512;
const speed = (v: number): number => Math.round(v * 1000) / 1000;
export const fuseTicks = (slot: ThrownSlot): number => Math.round((THROW.fuseMs[pouchOf(slot)] / 1000) * TICK_RATE);

export const flightOf = (slot: ThrownSlot, at: Vec3, vel: Vec3, left: number, still = false): Flight =>
  ({ slot, x: place(at[0]), y: place(at[1]), z: place(at[2]), vx: speed(vel[0]), vy: speed(vel[1]), vz: speed(vel[2]), left, still });

const grown = new WeakMap<GameMap, Solid[]>();
/** The map as a ball feels it: every wall is thicker by its radius. Outdoors nothing flies out over the edge. */
function wallsOf(map: GameMap): Solid[] {
  let all = grown.get(map);
  if (!all) {
    const r = THROW.radiusM;
    const [west, north, east, south] = map.bounds;
    const edge = (id: string, min: Vec3, max: Vec3): Solid => ({ id, mat: 'edge', min, max });
    all = map.solids.map((s) => ({
      ...s, min: [s.min[0] - r, s.min[1] - r, s.min[2] - r], max: [s.max[0] + r, s.max[1] + r, s.max[2] + r], ...(s.ramp && { ramp: { ...s.ramp, low: s.ramp.low + r } }),
    }));
    all.push(edge('edge-w', [west - 9, -9, north - 9], [west + r, 99, south + 9]), edge('edge-e', [east - r, -9, north - 9], [east + 9, 99, south + 9]),
      edge('edge-n', [west - 9, -9, north - 9], [east + 9, 99, north + r]), edge('edge-s', [west - 9, -9, south - r], [east + 9, 99, south + 9]));
    grown.set(map, all);
  }
  return all;
}

/** Where a throw begins: a little ahead of the eye, but never behind a wall. */
export function startOf(map: GameMap, slot: ThrownSlot, eye: Vec3, dir: Vec3, vel: Vec3): Flight {
  const free = trace(wallsOf(map), eye, dir, AHEAD_M)?.dist ?? AHEAD_M;
  const ahead = Math.max(0, free - 0.01);
  return flightOf(slot, [eye[0] + dir[0] * ahead, eye[1] + dir[1] * ahead, eye[2] + dir[2] * ahead], vel, fuseTicks(slot));
}

/** One 1/60 s step. Returns how fast it met a wall or the floor, or 0. */
export function stepFlight(map: GameMap, f: Flight): number {
  f.left--;
  if (f.still) return 0;
  const walls = wallsOf(map);
  let loud = 0;
  f.vy -= THROW.gravity * DT;
  let time = DT;
  for (let n = 0; n < 4 && time > 1e-6; n++) {
    const fast = Math.hypot(f.vx, f.vy, f.vz);
    if (fast < 1e-6) break;
    const dir: Vec3 = [f.vx / fast, f.vy / fast, f.vz / fast];
    const hit = trace(walls, [f.x, f.y, f.z], dir, fast * time);
    const go = hit ? Math.max(0, hit.dist - 1e-3) : fast * time;
    f.x += dir[0] * go;
    f.y += dir[1] * go;
    f.z += dir[2] * go;
    if (!hit) break;
    time -= hit.dist / fast;
    // Inside something after all: upwards is the way out.
    const [nx, ny, nz] = hit.normal.some((v) => v !== 0) ? hit.normal : [0, 1, 0];
    const into = f.vx * nx + f.vy * ny + f.vz * nz;
    if (into >= 0) break;
    loud = Math.max(loud, -into);
    f.vx = (f.vx - into * nx) * THROW.slide - into * THROW.bounce * nx;
    f.vy = (f.vy - into * ny) * THROW.slide - into * THROW.bounce * ny;
    f.vz = (f.vz - into * nz) * THROW.slide - into * THROW.bounce * nz;
    if (ny > 0.7 && Math.hypot(f.vx, f.vy, f.vz) < THROW.restSpeed) {
      f.vx = f.vy = f.vz = 0;
      f.still = true;
      break;
    }
  }
  return loud > QUIET ? loud : 0;
}

/** Where a throw would go off. */
export function landing(map: GameMap, start: Flight): Vec3 {
  const f = { ...start };
  while (f.left > 0 && !f.still) stepFlight(map, f);
  return [f.x, f.y, f.z];
}

/** Whether the blast at this place reaches a body: its feet, its middle or its head. */
export const reached = (solids: readonly Solid[], from: Vec3, feet: Vec3, height: number): boolean =>
  [0.25, height * 0.55, height - 0.12].some((up) => !blocked(solids, from, [feet[0], feet[1] + up, feet[2]]));

/** How long a flashbang blinds an eye that looks this way, in milliseconds. */
export function blindMs(solids: readonly Solid[], eye: Vec3, yaw: number, pitch: number, at: Vec3): number {
  const [dx, dy, dz] = [at[0] - eye[0], at[1] + 0.05 - eye[1], at[2] - eye[2]];
  const far = Math.hypot(dx, dy, dz);
  if (far >= BLIND.farM || blocked(solids, eye, [at[0], at[1] + 0.05, at[2]])) return 0;
  const facing = far < 0.05 ? 1 : (-Math.sin(yaw) * Math.cos(pitch) * dx + Math.sin(pitch) * dy - Math.cos(yaw) * Math.cos(pitch) * dz) / far;
  const off = (Math.acos(clamp(facing, -1, 1)) * 180) / Math.PI;
  const turned = lerp(1, BLIND.awayShare, clamp((off - BLIND.seenDeg) / (BLIND.awayDeg - BLIND.seenDeg), 0, 1));
  const weaker = lerp(1, BLIND.farShare, clamp((far - BLIND.nearM) / (BLIND.farM - BLIND.nearM), 0, 1));
  return Math.round(BLIND.mostMs * turned * weaker);
}

/** How white the picture is, 0 to 1, this long before the eyes are well again. */
export const whiteness = (leftMs: number, wholeMs: number): number =>
  wholeMs <= 0 ? 0 : clamp(leftMs / (wholeMs * (1 - BLIND.whole)), 0, 1) ** 1.5;
