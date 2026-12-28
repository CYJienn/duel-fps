import { NET, TICK_MS } from '../../shared/config.ts';
import { clamp, lerp, lerpAngle, unpackPitch, unpackYaw } from '../../shared/math.ts';
import type { Slot } from '../../shared/config.ts';
import type { OpponentState } from '../../shared/protocol.ts';

export interface OpponentView {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  crouch: number;
  alive: boolean;
  slot: Slot;
  /** The moment really on screen, which stops moving when nothing new arrives. Shots are judged by it. */
  tick: number;
}

const MAX_KEPT = 40;

/** Draws the opponent slightly in the past, between two known positions. */
export class OpponentBuffer {
  private history: { tick: number; s: OpponentState }[] = [];

  reset(): void {
    this.history = [];
  }

  push(tick: number, s: OpponentState): void {
    const last = this.history.at(-1);
    if (last && tick <= last.tick) return;
    // A jump this large is a new round, not a movement.
    if (last && ((s.alive && !last.s.alive) || Math.hypot(s.x - last.s.x, s.z - last.s.z) > 3)) this.history = [];
    this.history.push({ tick, s });
    if (this.history.length > MAX_KEPT) this.history.shift();
  }

  at(tick: number): OpponentView | null {
    const h = this.history;
    const newest = h.at(-1);
    if (!newest) return null;
    if (tick >= newest.tick) {
      // Nothing newer has arrived: carry on briefly, then hold still.
      const dt = Math.min((tick - newest.tick) * TICK_MS, NET.extrapolateMs) / 1000;
      const { s } = newest;
      return {
        x: s.x + s.vx * dt, y: s.grounded ? s.y : Math.max(0, s.y + s.vy * dt), z: s.z + s.vz * dt,
        yaw: unpackYaw(s.yaw), pitch: unpackPitch(s.pitch), crouch: s.crouch,
        alive: s.alive, slot: s.slot, tick: newest.tick + (dt * 1000) / TICK_MS,
      };
    }
    let i = h.length - 1;
    while (i > 0 && h[i - 1]!.tick > tick) i--;
    const b = h[i]!;
    const a = h[i - 1] ?? b;
    const t = b.tick === a.tick ? 1 : clamp((tick - a.tick) / (b.tick - a.tick), 0, 1);
    return {
      x: lerp(a.s.x, b.s.x, t), y: lerp(a.s.y, b.s.y, t), z: lerp(a.s.z, b.s.z, t),
      yaw: lerpAngle(unpackYaw(a.s.yaw), unpackYaw(b.s.yaw), t),
      pitch: lerp(unpackPitch(a.s.pitch), unpackPitch(b.s.pitch), t),
      crouch: lerp(a.s.crouch, b.s.crouch, t),
      alive: b.s.alive, slot: b.s.slot, tick: Math.max(tick, a.tick),
    };
  }
}
