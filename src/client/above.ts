import { ABOVE } from '../shared/config.ts';
import { trace } from '../shared/collision.ts';
import type { GameMap, Vec3 } from '../shared/map.ts';
import { clamp } from '../shared/math.ts';
import { BTN } from '../shared/movement.ts';
import type { Eye } from './game.ts';

const RAD = Math.PI / 180;

/** A spectator's view from above. The camera hangs on a stick over a point on the ground, and that point is moved. */
export class Above {
  x = 0;
  z = 0;
  yaw = 0;
  pitch: number = ABOVE.pitchDeg * RAD;
  /** Metres from the ground to the camera, along the view. */
  far: number = ABOVE.farM.max;
  /** Where the stick should end. The camera glides there. */
  private wish: number = ABOVE.farM.max;
  private vx = 0;
  private vz = 0;

  /** Begins over the middle of these people, high enough for all of them. */
  constructor(map: GameMap, people: readonly { x: number; z: number }[]) {
    const [west, north, east, south] = map.bounds;
    const xs = people.map((p) => p.x);
    const zs = people.map((p) => p.z);
    const [a, b, c, d] = people.length > 0 ? [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)] : [west, east, north, south];
    this.x = (a + b) / 2;
    this.z = (c + d) / 2;
    this.wish = this.far = clamp(Math.max((b - a) * 0.75, (d - c) * 1.15) + 12, 32, ABOVE.farM.max);
  }

  /** The mouse or a finger, to the right and down, in radians. */
  turn(right: number, down: number): void {
    this.yaw -= right;
    this.pitch = clamp(this.pitch - down, ABOVE.steepDeg * RAD, ABOVE.flatDeg * RAD);
  }

  /** Nearer below 1, further away above it. */
  zoom(by: number): void {
    this.wish = clamp(this.wish * by, ABOVE.farM.min, ABOVE.farM.max);
  }

  /** The keys or the stick move over the map, faster from high up. */
  step(buttons: number, seconds: number, map: GameMap): void {
    const on = (b: number): number => (buttons & b ? 1 : 0);
    const [ahead, right] = [on(BTN.forward) - on(BTN.back), on(BTN.right) - on(BTN.left)];
    const speed = (this.far * ABOVE.speed) / Math.max(1, Math.hypot(ahead, right));
    const [sin, cos] = [Math.sin(this.yaw), Math.cos(this.yaw)];
    const ease = 1 - Math.exp(-seconds / 0.09);
    this.vx += ((-sin * ahead + cos * right) * speed - this.vx) * ease;
    this.vz += ((-cos * ahead - sin * right) * speed - this.vz) * ease;
    const [west, north, east, south] = map.bounds;
    this.x = clamp(this.x + this.vx * seconds, west, east);
    this.z = clamp(this.z + this.vz * seconds, north, south);
    this.far += (this.wish - this.far) * (1 - Math.exp(-seconds / 0.12));
  }

  eye(): Eye {
    const { yaw, pitch, far, x, z } = this;
    const flat = Math.cos(pitch) * far;
    return { x: x + Math.sin(yaw) * flat, y: -Math.sin(pitch) * far, z: z + Math.cos(yaw) * flat, turned: { yaw, pitch }, ground: { x, y: ABOVE.earM, z } };
  }
}

/** A place beside the planted bomb from which it can be seen well: some steps back, where there is the most room. */
export function besideBomb(map: GameMap, [x, y, z]: Vec3): Eye {
  const from: Vec3 = [x, y + 0.5, z];
  let best = { room: -1, dir: [0, 0, 1] as Vec3 };
  const rise = 0.42;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * 2 * Math.PI;
    const n = Math.hypot(1, rise);
    const dir: Vec3 = [Math.sin(a) / n, rise / n, Math.cos(a) / n];
    const room = Math.min(ABOVE.bombM + 0.5, trace(map.solids, from, dir, ABOVE.bombM + 0.5)?.dist ?? Infinity);
    if (room > best.room + 0.05) best = { room, dir };
  }
  const { room, dir } = best;
  const far = Math.max(0.6, room - 0.5);
  const at: Vec3 = [from[0] + dir[0] * far, from[1] + dir[1] * far, from[2] + dir[2] * far];
  const down = Math.atan2(at[1] - (y + 0.15), Math.hypot(at[0] - x, at[2] - z));
  return { x: at[0], y: at[1], z: at[2], turned: { yaw: Math.atan2(at[0] - x, at[2] - z), pitch: -down } };
}
