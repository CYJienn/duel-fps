import { NET, TICK_MS, type Slot } from '../../shared/config.ts';
import { clamp, lerp, lerpAngle, unpackPitch, unpackYaw } from '../../shared/math.ts';
import type { BodyState } from '../../shared/protocol.ts';

/** Somebody else as drawn at one moment. */
export interface BodyView {
  seat: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  crouch: number;
  alive: boolean;
  helmet: boolean;
  /** Both hands at the bomb. */
  busy: boolean;
  slot: Slot;
  /** 0 when unknown. */
  hp: number;
  /** The moment really on screen, which stops moving when nothing new arrives. Shots are judged by it. */
  tick: number;
}

const MAX_KEPT = 40;

/** Draws one person slightly in the past, between two known positions. */
export class BodyBuffer {
  /** Null marks the moment from which the server no longer said where they are. */
  private history: { tick: number; s: BodyState | null }[] = [];

  push(tick: number, s: BodyState | null): void {
    const last = this.history.at(-1);
    if (last ? tick <= last.tick || (!s && !last.s) : !s) return;
    // A jump this large is a new round, not a movement.
    if (s && last?.s && ((s.alive && !last.s.alive) || Math.hypot(s.x - last.s.x, s.z - last.s.z) > 3)) this.history = [];
    this.history.push({ tick, s });
    if (this.history.length > MAX_KEPT) this.history.shift();
  }

  at(tick: number): BodyView | null {
    const h = this.history;
    const newest = h.at(-1);
    if (!newest) return null;
    if (tick >= newest.tick) {
      const { s } = newest;
      if (!s) return null;
      // Nothing newer has arrived: carry on briefly, then hold still.
      const dt = Math.min((tick - newest.tick) * TICK_MS, NET.extrapolateMs) / 1000;
      return {
        ...plain(s), x: s.x + s.vx * dt, y: s.grounded ? s.y : Math.max(0, s.y + s.vy * dt), z: s.z + s.vz * dt,
        yaw: unpackYaw(s.yaw), pitch: unpackPitch(s.pitch), crouch: s.crouch, tick: newest.tick + (dt * 1000) / TICK_MS,
      };
    }
    let i = h.length - 1;
    while (i > 0 && h[i - 1]!.tick > tick) i--;
    const b = h[i]!;
    const a = h[i - 1] ?? b;
    // Out of sight on one side of this moment: shown exactly as long as the server knew about them.
    if (!a.s) return null;
    if (!b.s) return { ...plain(a.s), x: a.s.x, y: a.s.y, z: a.s.z, yaw: unpackYaw(a.s.yaw), pitch: unpackPitch(a.s.pitch), crouch: a.s.crouch, tick: a.tick };
    const t = b.tick === a.tick ? 1 : clamp((tick - a.tick) / (b.tick - a.tick), 0, 1);
    return {
      ...plain(b.s), x: lerp(a.s.x, b.s.x, t), y: lerp(a.s.y, b.s.y, t), z: lerp(a.s.z, b.s.z, t),
      yaw: lerpAngle(unpackYaw(a.s.yaw), unpackYaw(b.s.yaw), t), pitch: lerp(unpackPitch(a.s.pitch), unpackPitch(b.s.pitch), t),
      crouch: lerp(a.s.crouch, b.s.crouch, t), tick: Math.max(tick, a.tick),
    };
  }
}

const plain = ({ seat, alive, helmet, busy, slot, hp }: BodyState): Pick<BodyView, 'seat' | 'alive' | 'helmet' | 'busy' | 'slot' | 'hp'> =>
  ({ seat, alive, helmet, busy, slot, hp });

/** Everybody the server tells us about. */
export class Bodies {
  private readonly buffers = new Map<number, BodyBuffer>();

  reset(): void {
    this.buffers.clear();
  }

  push(tick: number, bodies: readonly BodyState[]): void {
    for (const b of bodies) {
      let buffer = this.buffers.get(b.seat);
      if (!buffer) this.buffers.set(b.seat, (buffer = new BodyBuffer()));
      buffer.push(tick, b);
    }
    // Whoever is missing has gone out of sight.
    if (bodies.length < this.buffers.size) {
      const here = new Set(bodies.map((b) => b.seat));
      for (const [seat, buffer] of this.buffers) if (!here.has(seat)) buffer.push(tick, null);
    }
  }

  at(tick: number): Map<number, BodyView> {
    const out = new Map<number, BodyView>();
    for (const [seat, buffer] of this.buffers) {
      const v = buffer.at(tick);
      if (v) out.set(seat, v);
    }
    return out;
  }
}
