import { NET } from '../shared/config.ts';
import type { Pose } from '../shared/hitboxes.ts';
import { clamp, lerp, lerpAngle, unpackPitch, unpackYaw } from '../shared/math.ts';
import type { PlayerState } from '../shared/player.ts';

interface Record extends Pose {
  tick: number;
  alive: boolean;
  life: number;
}

export const REWIND_MAX_TICKS = Math.floor((NET.rewindMaxMs * 60) / 1000);

/** One second of where a player was, so a shot can be judged by what the shooter saw. */
export class History {
  private readonly ring: Record[] = [];

  push(tick: number, p: PlayerState, yaw16: number, pitch16: number): void {
    this.ring.push({ tick, x: p.x, y: p.y, z: p.z, yaw: unpackYaw(yaw16), pitch: unpackPitch(pitch16), crouch: p.crouch, helmet: p.helmet, alive: p.hp > 0, life: p.life });
    if (this.ring.length > NET.historyTicks) this.ring.shift();
  }

  /** Null when the player was dead then, or has died or started a new round since. */
  at(tick: number, life: number): Pose | null {
    const h = this.ring;
    const newest = h.at(-1);
    if (!newest) return null;
    const t = clamp(tick, h[0]!.tick, newest.tick);
    let i = h.length - 1;
    while (i > 0 && h[i - 1]!.tick >= t) i--;
    const b = h[i]!;
    const a = h[i - 1] ?? b;
    if (!a.alive || !b.alive || a.life !== life || b.life !== life) return null;
    const f = b.tick === a.tick ? 1 : clamp((t - a.tick) / (b.tick - a.tick), 0, 1);
    return {
      x: lerp(a.x, b.x, f), y: lerp(a.y, b.y, f), z: lerp(a.z, b.z, f),
      yaw: lerpAngle(a.yaw, b.yaw, f), pitch: lerp(a.pitch, b.pitch, f), crouch: lerp(a.crouch, b.crouch, f), helmet: b.helmet,
    };
  }
}
