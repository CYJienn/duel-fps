import { FESTIVE } from '../../../shared/config.ts';
import type { MapId } from '../../../shared/map.ts';
import depot from './depot.json' with { type: 'json' };
import harbour from './harbour.json' with { type: 'json' };
import oldtown from './oldtown.json' with { type: 'json' };

/**
 * Where the decoration hangs. tools/look/festive.mjs finds these places: it measures the drawn walls, not the ones that stop
 * players. Everything is above the heads or flat on a wall, so it never hides anybody, and nothing here stops a bullet.
 */
export interface FestivePlan {
  /** Ropes with lanterns, from wall to wall: x, y, z of both ends. */
  ropes: number[][];
  /** Two long papers, one across above them, and luck in the middle. x, y, z of the middle, the way out of the wall, and the light there: red, green, blue. */
  doors: number[][];
  /** One paper on its corner. */
  papers: number[][];
  /** The round sign of the year. */
  years: number[][];
}
export const PLANS: Readonly<Record<MapId, FestivePlan>> = { depot, harbour, oldtown };

/** A place on a rope, 0 to 1 from one end to the other. It hangs down in the middle. */
export function onRope([ax, ay, az, bx, by, bz]: readonly number[], t: number): [number, number, number] {
  const long = Math.hypot(bx! - ax!, bz! - az!);
  return [ax! + (bx! - ax!) * t, ay! + (by! - ay!) * t - 4 * t * (1 - t) * long * FESTIVE.sag, az! + (bz! - az!) * t];
}
/** Where the lanterns of a rope hang. */
export function lanternsOf(rope: readonly number[]): [number, number, number][] {
  const n = Math.max(1, Math.round(Math.hypot(rope[3]! - rope[0]!, rope[5]! - rope[2]!) / FESTIVE.everyM) - 1);
  return Array.from({ length: n }, (_, i) => onRope(rope, (i + 1) / (n + 1)));
}
/** From the rope down to the end of the tassel. */
export const LANTERN_DROP = 0.16 + FESTIVE.lanternM * 0.78 + FESTIVE.tasselM;
