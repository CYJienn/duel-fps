import { trace, type TraceHit } from './collision.ts';
import { COMBAT, KNIFE, KNIFE_REACH_M } from './config.ts';
import { hitPlayer, type Part, type Pose } from './hitboxes.ts';
import type { Solid, Vec3 } from './map.ts';
import type { Shot } from './weapons.ts';

export interface Strike {
  /** The wall behind, if it is within reach. */
  wall: TraceHit | null;
  /** How far a bullet or a blade gets when nobody is in the way. */
  reach: number;
  hit: { part: Part; dist: number } | null;
}

/** Heights of the middle of the body, standing and crouched, that a slice must have a clear way to. */
const CHEST = 1.2;

/**
 * What a shot or a slice meets first: a wall, or the player standing there. The server decides with this,
 * and the browser uses the same for what it shows at once.
 */
export function strike(solids: readonly Solid[], shot: Pick<Shot, 'slot' | 'origin' | 'dir'>, pose: Pose | null): Strike {
  const { slot, origin, dir } = shot;
  const knife = slot === KNIFE;
  const range = knife ? KNIFE_REACH_M : COMBAT.bulletRangeM;
  const wall = trace(solids, origin, dir, range);
  const reach = wall?.dist ?? range;
  if (!pose) return { wall, reach, hit: null };
  if (!knife) return { wall, reach, hit: hitPlayer(origin, dir, pose, reach) };
  // A hand is wider than a line, but it does not reach round a corner.
  const near = hitPlayer(origin, dir, pose, range, COMBAT.knifeWidthM);
  if (!near) return { wall, reach, hit: null };
  const to: Vec3 = [pose.x - origin[0], pose.y + Math.min(CHEST, origin[1] - pose.y) - origin[1], pose.z - origin[2]];
  const far = Math.hypot(...to);
  const open = far < 0.05 || !trace(solids, origin, [to[0] / far, to[1] / far, to[2] / far], far);
  // Where a blade lands makes no difference, so it always counts as the chest.
  return { wall, reach, hit: open ? { part: 'chest', dist: near.dist } : null };
}

const LEAST = Math.cos((COMBAT.knifeBehind.deg * Math.PI) / 180);
/** Whether this slice comes from behind: whoever holds the knife stands on the side that the victim does not look at. */
export function isBehind(origin: Vec3, pose: Pick<Pose, 'x' | 'z' | 'yaw'>): boolean {
  const [dx, dz] = [pose.x - origin[0], pose.z - origin[2]];
  return -dx * Math.sin(pose.yaw) - dz * Math.cos(pose.yaw) > LEAST * Math.hypot(dx, dz);
}

/** The same for several people: the nearest one who is hit, and which of them it was. */
export function strikeFirst(solids: readonly Solid[], shot: Pick<Shot, 'slot' | 'origin' | 'dir'>, poses: readonly (Pose | null)[]): Strike & { who: number } {
  let best: Strike & { who: number } = { ...strike(solids, shot, null), who: -1 };
  poses.forEach((pose, who) => {
    const s = pose && strike(solids, shot, pose);
    if (s?.hit && s.hit.dist < (best.hit?.dist ?? Infinity)) best = { ...s, who };
  });
  return best;
}
