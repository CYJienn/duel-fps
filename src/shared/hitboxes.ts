import { BODY } from './config.ts';
import { lerp } from './math.ts';
import type { Vec3 } from './map.ts';

export const PARTS = ['head', 'chest', 'stomach', 'legs'] as const;
export type Part = (typeof PARTS)[number];

/** What the server needs to know to place a player's hitboxes. */
export interface Pose {
  x: number;
  y: number;
  z: number;
  /** Radians. */
  yaw: number;
  /** Radians, up is positive. Moves the head only. */
  pitch: number;
  /** Ticks into the crouch, fractions allowed. */
  crouch: number;
  helmet: boolean;
}

/** A line with a radius. */
export interface Capsule {
  part: Part;
  a: Vec3;
  b: Vec3;
  r: number;
}

/** [part, radius, standing a, standing b, crouched a, crouched b]. Points are right, up, forward in metres. */
type Bone = readonly [Part, number, Vec3, Vec3, Vec3, Vec3];
const mirrored = (b: Bone): Bone[] => {
  const flip = (v: Vec3): Vec3 => [-v[0], v[1], v[2]];
  return [b, [b[0], b[1], flip(b[2]), flip(b[3]), flip(b[4]), flip(b[5])]];
};

/** Fitted to what is drawn. tools/look/heads.mjs measures how well they agree. */
const HEAD: Bone = ['head', 0.12, [0.02, 1.675, 0.075], [0.02, 1.706, 0.067], [0.042, 1.185, 0.149], [0.042, 1.234, 0.138]];
const BARE_HEAD: Bone = ['head', 0.094, [0.02, 1.625, 0.085], [0.02, 1.697, 0.065], [0.042, 1.14, 0.143], [0.042, 1.215, 0.133]];
const BONES: readonly Bone[] = [
  ['chest', 0.06, [0, 1.48, 0], [0, 1.56, 0.02], [0, 1.03, 0.05], [0, 1.1, 0.08]],
  ['chest', 0.16, [-0.09, 1.35, 0], [0.09, 1.35, 0], [-0.09, 0.91, 0.02], [0.09, 0.91, 0.02]],
  ['stomach', 0.15, [-0.06, 1.08, 0], [0.06, 1.08, 0], [-0.06, 0.65, -0.06], [0.06, 0.65, -0.06]],
  // Arms count as chest. They hold a weapon in front of the body.
  ['chest', 0.055, [0.24, 1.42, 0], [0.28, 1.17, 0.1], [0.24, 0.98, 0.02], [0.28, 0.75, 0.14]],
  ['chest', 0.045, [0.28, 1.17, 0.1], [0.08, 1.28, 0.3], [0.28, 0.75, 0.14], [0.08, 0.86, 0.32]],
  ['chest', 0.055, [-0.24, 1.42, 0], [-0.22, 1.18, 0.18], [-0.24, 0.98, 0.02], [-0.22, 0.76, 0.2]],
  ['chest', 0.045, [-0.22, 1.18, 0.18], [0, 1.31, 0.42], [-0.22, 0.76, 0.2], [0, 0.89, 0.42]],
  ...mirrored(['legs', 0.085, [0.1, 0.92, 0], [0.12, 0.5, 0.03], [0.1, 0.52, -0.06], [0.16, 0.42, 0.3]]),
  ...mirrored(['legs', 0.06, [0.12, 0.5, 0.03], [0.13, 0.07, -0.02], [0.16, 0.42, 0.3], [0.15, 0.07, 0.04]]),
];

/** Capsules in local space (right, up, forward) for one stance and view. */
export function localHitboxes(crouch: number, pitch = 0, helmet = true): Capsule[] {
  const t = crouch / BODY.crouchTicks;
  const mix = (s: Vec3, c: Vec3): Vec3 => [lerp(s[0], c[0], t), lerp(s[1], c[1], t), lerp(s[2], c[2], t)];
  const { up, down, pivot } = BODY.headTilt;
  const tilt = pitch * (pitch > 0 ? up : down);
  const [sin, cos, neck] = [Math.sin(tilt), Math.cos(tilt), lerp(pivot[0], pivot[1], t)];
  // Looking down brings the head forward, looking up takes it back.
  const nod = ([x, y, z]: Vec3): Vec3 => [x, neck + (y - neck) * cos + z * sin, z * cos - (y - neck) * sin];
  return [helmet ? HEAD : BARE_HEAD, ...BONES].map(([part, r, sa, sb, ca, cb]) => {
    const [a, b] = [mix(sa, ca), mix(sb, cb)];
    return part === 'head' ? { part, r, a: nod(a), b: nod(b) } : { part, r, a, b };
  });
}

export function hitboxes(p: Pose): Capsule[] {
  const sin = Math.sin(p.yaw);
  const cos = Math.cos(p.yaw);
  const place = ([right, up, fwd]: Vec3): Vec3 => [p.x + cos * right - sin * fwd, p.y + up, p.z - sin * right - cos * fwd];
  return localHitboxes(p.crouch, p.pitch, p.helmet).map((c) => ({ ...c, a: place(c.a), b: place(c.b) }));
}

/** The middle of a body part, for what is shown where somebody was hit. */
export function middleOf(part: Part, pose: Pose): Vec3 {
  const { a, b } = hitboxes(pose).filter((c) => c.part === part).reduce((most, c) => (c.r > most.r ? c : most));
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
}

/** Distance along a unit ray to a sphere, or Infinity. A ray that starts inside hits at once: players can overlap. */
function raySphere(o: Vec3, d: Vec3, c: Vec3, r: number): number {
  const [x, y, z] = [o[0] - c[0], o[1] - c[1], o[2] - c[2]];
  const outside = x * x + y * y + z * z - r * r;
  if (outside <= 0) return 0;
  const b = x * d[0] + y * d[1] + z * d[2];
  const h = b * b - outside;
  if (h < 0) return Infinity;
  const t = -b - Math.sqrt(h);
  return t >= 0 ? t : Infinity;
}

/** Distance along a unit ray to a capsule, or Infinity. 0 when it starts inside. */
export function rayCapsule(o: Vec3, d: Vec3, c: Capsule): number {
  const { a, b, r } = c;
  const [bx, by, bz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const bb = bx * bx + by * by + bz * bz;
  if (bb < 1e-12) return raySphere(o, d, a, r);
  const [ox, oy, oz] = [o[0] - a[0], o[1] - a[1], o[2] - a[2]];
  const bd = bx * d[0] + by * d[1] + bz * d[2];
  const bo = bx * ox + by * oy + bz * oz;
  const od = ox * d[0] + oy * d[1] + oz * d[2];
  const oo = ox * ox + oy * oy + oz * oz;
  if (bo > 0 && bo < bb && oo - (bo * bo) / bb <= r * r) return 0;
  const qa = bb - bd * bd;
  const qb = bb * od - bo * bd;
  const qc = bb * oo - bo * bo - r * r * bb;
  const h = qb * qb - qa * qc;
  if (qa > 1e-9 && h >= 0) {
    const t = (-qb - Math.sqrt(h)) / qa;
    const along = bo + t * bd;
    if (t >= 0 && along > 0 && along < bb) return t;
  }
  return Math.min(raySphere(o, d, a, r), raySphere(o, d, b, r));
}

/** The first body part a unit ray meets within range. wider makes every part thicker by that much. */
export function hitPlayer(o: Vec3, d: Vec3, pose: Pose, range: number, wider = 0): { part: Part; dist: number } | null {
  // Quick reject: nothing sticks out further than 0.6 m sideways from the player's axis.
  const [dx, dz] = [pose.x - o[0], pose.z - o[2]];
  const flat = Math.hypot(d[0], d[2]);
  if (flat > 1e-6 && Math.abs(dx * d[2] - dz * d[0]) / flat > 0.6 + wider) return null;
  let best: { part: Part; dist: number } | null = null;
  for (const c of hitboxes(pose)) {
    const dist = rayCapsule(o, d, wider ? { ...c, r: c.r + wider } : c);
    if (dist < (best?.dist ?? range)) best = { part: c.part, dist };
  }
  return best;
}
