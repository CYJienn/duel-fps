import { BODY } from './config.ts';
import { clamp } from './math.ts';
import type { Solid } from './map.ts';

/*
 * The player is an upright cylinder with a flat bottom. A rounded base would slide up the edges of
 * boxes and let players onto cover that is meant to be too high.
 */

/** Overlap tests use a slightly smaller radius, so a player pushed flush against a wall is not "in" it. */
const SKIN = 1e-3;
const OVERLAP_R = BODY.radius - SKIN;
/** A moving player may land on a ramp that rose into their feet, even while airborne. */
const AIR_RAMP_LIFT = 0.2;

export interface Body {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
}

/** Height of the solid's top under the player's base, or -Infinity when it is not underneath. */
export function supportHeight(s: Solid, x: number, z: number): number {
  const dx = x - clamp(x, s.min[0], s.max[0]);
  const dz = z - clamp(z, s.min[2], s.max[2]);
  if (dx * dx + dz * dz >= OVERLAP_R * OVERLAP_R) return -Infinity;
  if (!s.ramp) return s.max[1];
  const i = s.ramp.axis === 'x' ? 0 : 2;
  const along = i === 0 ? x : z;
  const across = i === 0 ? dz : dx;
  const reach = Math.sqrt(OVERLAP_R * OVERLAP_R - across * across);
  const lo = s.min[i];
  const hi = s.max[i];
  const highest = clamp(along + reach * s.ramp.dir, lo, hi);
  const t = s.ramp.dir === 1 ? (highest - lo) / (hi - lo) : (hi - highest) / (hi - lo);
  return s.ramp.low + t * (s.max[1] - s.ramp.low);
}

/** True when a player of this height fits with their feet at y. */
export function fits(solids: readonly Solid[], x: number, y: number, z: number, height: number): boolean {
  for (const s of solids) {
    if (s.min[1] >= y + height - SKIN) continue;
    if (supportHeight(s, x, z) > y + SKIN) return false;
  }
  return true;
}

function pushOut(b: Body, s: Solid): void {
  const cx = clamp(b.x, s.min[0], s.max[0]);
  const cz = clamp(b.z, s.min[2], s.max[2]);
  let nx = b.x - cx;
  let nz = b.z - cz;
  const d = Math.hypot(nx, nz);
  if (d > 1e-9) {
    nx /= d;
    nz /= d;
    b.x = cx + nx * BODY.radius;
    b.z = cz + nz * BODY.radius;
  } else {
    const west = b.x - s.min[0];
    const east = s.max[0] - b.x;
    const north = b.z - s.min[2];
    const south = s.max[2] - b.z;
    const least = Math.min(west, east, north, south);
    nx = least === west ? -1 : least === east ? 1 : 0;
    nz = nx !== 0 ? 0 : least === north ? -1 : 1;
    if (nx !== 0) b.x = (nx < 0 ? s.min[0] : s.max[0]) + nx * BODY.radius;
    else b.z = (nz < 0 ? s.min[2] : s.max[2]) + nz * BODY.radius;
  }
  const into = b.vx * nx + b.vz * nz;
  if (into < 0) {
    b.vx -= into * nx;
    b.vz -= into * nz;
  }
}

/** Slide horizontally, climbing steps up to BODY.stepHeight when grounded. */
export function moveHorizontal(solids: readonly Solid[], b: Body, dt: number, height: number, grounded: boolean): void {
  const steps = Math.max(1, Math.ceil((Math.hypot(b.vx, b.vz) * dt) / 0.15));
  for (let n = 0; n < steps; n++) {
    b.x += (b.vx * dt) / steps;
    b.z += (b.vz * dt) / steps;
    for (let pass = 0; pass < 5; pass++) {
      let raise = b.y;
      let pushed = false;
      for (const s of solids) {
        if (s.min[1] >= b.y + height - SKIN) continue;
        const top = supportHeight(s, b.x, b.z);
        if (top <= b.y + SKIN) continue;
        const lift = grounded ? BODY.stepHeight : s.ramp ? AIR_RAMP_LIFT : 0;
        if (top - b.y <= lift && fits(solids, b.x, top, b.z, height)) {
          raise = Math.max(raise, top);
        } else {
          pushOut(b, s);
          pushed = true;
        }
      }
      if (!pushed) {
        b.y = raise;
        break;
      }
    }
  }
}

/** Move vertically. Returns whether the player stands on something afterwards. */
export function moveVertical(solids: readonly Solid[], b: Body, dt: number, height: number, wasGrounded: boolean): boolean {
  let ground = -Infinity;
  for (const s of solids) {
    const top = supportHeight(s, b.x, b.z);
    if (top <= b.y + SKIN && top > ground) ground = top;
  }
  if (wasGrounded) {
    // Stay on the ground when walking down ramps and steps.
    if (b.y - ground <= BODY.stepHeight) {
      b.y = ground;
      b.vy = 0;
      return true;
    }
    return false;
  }
  const next = b.y + b.vy * dt;
  if (b.vy > 0) {
    let ceiling = Infinity;
    for (const s of solids) {
      if (s.min[1] < b.y + height - SKIN || supportHeight(s, b.x, b.z) === -Infinity) continue;
      ceiling = Math.min(ceiling, s.min[1]);
    }
    if (next + height > ceiling) {
      b.y = ceiling - height;
      b.vy = 0;
    } else {
      b.y = next;
    }
    return false;
  }
  if (next <= ground) {
    b.y = ground;
    b.vy = 0;
    return true;
  }
  b.y = next;
  return false;
}

export interface TraceHit {
  dist: number;
  normal: [number, number, number];
  solid: Solid;
}

/** First solid along a ray. dir must have length 1. A ramp is its box cut by its sloped top. */
export function trace(solids: readonly Solid[], from: readonly number[], dir: readonly number[], range = Infinity): TraceHit | null {
  let best: TraceHit | null = null;
  let bestDist = range;
  for (const s of solids) {
    let enter = 0;
    let exit = bestDist;
    let axis = -1;
    for (let i = 0; i < 3 && enter <= exit; i++) {
      const o = from[i]!;
      const d = dir[i]!;
      if (Math.abs(d) < 1e-12) {
        if (o < s.min[i]! || o > s.max[i]!) exit = -1;
        continue;
      }
      const a = (s.min[i]! - o) / d;
      const c = (s.max[i]! - o) / d;
      const near = Math.min(a, c);
      if (near > enter) {
        enter = near;
        axis = i;
      }
      exit = Math.min(exit, Math.max(a, c));
    }
    let slope: [number, number, number] | null = null;
    if (s.ramp && enter <= exit) {
      // Inside means below the slope: n . (p - lowEdge) <= 0.
      const i = s.ramp.axis === 'x' ? 0 : 2;
      const rise = (s.max[1] - s.ramp.low) / (s.max[i]! - s.min[i]!);
      const len = Math.hypot(rise, 1);
      const n: [number, number, number] = [0, 1 / len, 0];
      n[i] = (-s.ramp.dir * rise) / len;
      const edge = s.ramp.dir === 1 ? s.min[i]! : s.max[i]!;
      const above = n[1] * (from[1]! - s.ramp.low) + n[i]! * (from[i]! - edge);
      const toward = n[1] * dir[1]! + n[i]! * dir[i]!;
      if (Math.abs(toward) < 1e-12) {
        if (above > 0) continue;
      } else if (toward < 0) {
        if (-above / toward > enter) {
          enter = -above / toward;
          slope = n;
        }
      } else {
        exit = Math.min(exit, -above / toward);
      }
    }
    if (enter > exit || enter >= bestDist) continue;
    const normal: [number, number, number] = slope ?? [0, 0, 0];
    if (!slope && axis >= 0) normal[axis] = dir[axis]! > 0 ? -1 : 1;
    bestDist = enter;
    best = { dist: enter, normal, solid: s };
  }
  return best;
}

/** Distance along a ray to the first solid, or Infinity. */
export const raycast = (solids: readonly Solid[], from: readonly number[], dir: readonly number[]): number =>
  trace(solids, from, dir)?.dist ?? Infinity;

/** Whether anything solid is between two points. Stops at the first thing it finds, so it is quicker than trace. */
export function blocked(solids: readonly Solid[], a: readonly number[], b: readonly number[]): boolean {
  const [ox, oy, oz] = [a[0]!, a[1]!, a[2]!];
  const [dx, dy, dz] = [b[0]! - ox, b[1]! - oy, b[2]! - oz];
  const [west, east] = [Math.min(ox, b[0]!), Math.max(ox, b[0]!)];
  const [north, south] = [Math.min(oz, b[2]!), Math.max(oz, b[2]!)];
  for (const s of solids) {
    // Most solids are nowhere near. This runs thousands of times a second, so it makes no lists in here.
    if (s.max[0] < west || s.min[0] > east || s.max[2] < north || s.min[2] > south) continue;
    let enter = 0;
    let exit = 1;
    if (Math.abs(dx) >= 1e-9) {
      const m = (s.min[0] - ox) / dx;
      const n = (s.max[0] - ox) / dx;
      enter = Math.max(enter, Math.min(m, n));
      exit = Math.min(exit, Math.max(m, n));
      if (enter > exit) continue;
    }
    if (Math.abs(dz) >= 1e-9) {
      const m = (s.min[2] - oz) / dz;
      const n = (s.max[2] - oz) / dz;
      enter = Math.max(enter, Math.min(m, n));
      exit = Math.min(exit, Math.max(m, n));
      if (enter > exit) continue;
    }
    if (Math.abs(dy) < 1e-9) {
      if (oy < s.min[1] || oy > s.max[1]) continue;
    } else {
      const m = (s.min[1] - oy) / dy;
      const n = (s.max[1] - oy) / dy;
      enter = Math.max(enter, Math.min(m, n));
      exit = Math.min(exit, Math.max(m, n));
      if (enter > exit) continue;
    }
    if (!s.ramp) return true;
    // A ramp is cut by its top: the line meets it when one end of its way through the box is below.
    const under = (t: number): boolean => oy + dy * t <= rampTop(s, s.ramp!.axis === 'x' ? ox + dx * t : oz + dz * t);
    if (under(enter) || under(exit)) return true;
  }
  return false;
}

function rampTop(s: Solid, along: number): number {
  const { axis, dir, low } = s.ramp!;
  const i = axis === 'x' ? 0 : 2;
  const share = (along - s.min[i]) / (s.max[i] - s.min[i]);
  return low + clamp(dir === 1 ? share : 1 - share, 0, 1) * (s.max[1] - low);
}
