import { NET } from '../../shared/config.ts';
import { taskFor, taskStart, type Stage } from '../../shared/bomb.ts';
import { HOME, type GameMap } from '../../shared/map.ts';
import { buttonsIn } from '../../shared/match.ts';
import { lerp } from '../../shared/math.ts';
import { eyeHeight } from '../../shared/movement.ts';
import { clonePlayer, stepPlayer, type PlayerState } from '../../shared/player.ts';
import type { Shot } from '../../shared/weapons.ts';
import type { Command } from '../../shared/protocol.ts';

/** Ignore ramps; smooth only real steps. */
const STEP_SMOOTH_M = 0.06;

/** Applies our own input at once, then corrects itself against each server snapshot. */
export class Prediction {
  state: PlayerState | null = null;
  private previous: PlayerState | null = null;
  /** Both come from the server and decide each bullet's random spread. */
  seed = 0;
  seat = 0;
  map: GameMap = HOME;
  /** What the use key can do at the moment. Null in practice. */
  stage: Stage | null = null;
  private pending: Command[] = [];
  /** Difference between where we were drawn and where the server put us, eased out over time. */
  private error = { x: 0, y: 0, z: 0 };
  private stepOffset = 0;
  /** Sizes of corrections since the last read, for the debug overlay. */
  corrections: number[] = [];

  reset(): void {
    this.state = null;
    this.previous = null;
    this.pending = [];
    this.error = { x: 0, y: 0, z: 0 };
    this.stepOffset = 0;
  }

  /** Without a server: this state is final, and so is everything that follows from it. */
  place(p: PlayerState): void {
    this.reset();
    this.state = p;
    this.previous = clonePlayer(p);
  }

  /** Nothing will ever confirm or correct the commands so far. */
  settle(): void {
    this.pending = [];
  }

  get pendingCount(): number {
    return this.pending.length;
  }

  /** False when the connection has stalled for so long that guessing further makes no sense. */
  get canPredict(): boolean {
    return this.state !== null && this.pending.length < NET.maxPendingCommands;
  }

  /** Runs one new command. Returns the shot it fired, so its effects start in this very frame. */
  apply(c: Command): Shot | null {
    if (!this.state) return null;
    this.pending.push(c);
    this.previous = clonePlayer(this.state);
    const shot = this.run(this.state, c);
    const rise = this.state.y - this.previous.y;
    if (this.state.grounded && this.previous.grounded && Math.abs(rise) > STEP_SMOOTH_M) this.stepOffset -= rise;
    return shot;
  }

  private run(p: PlayerState, c: Command): Shot | null {
    const task = this.stage ? taskFor(this.stage, p, this.seat) : 'none';
    return stepPlayer(this.map, p, c.buttons, c.yaw, c.pitch, this.seed, this.seat, task, taskStart(task, this.stage?.bomb ?? null));
  }

  onSnapshot(server: PlayerState, ackSeq: number): void {
    this.pending = this.pending.filter((c) => c.seq > ackSeq);
    const before = this.state;
    if (before && before.life !== server.life) {
      // A new round. The server holds players still at its start, so what we pressed on the way is void.
      for (const c of this.pending) c.buttons = buttonsIn('freeze', c.buttons, server.slot);
    }
    const next = clonePlayer(server);
    let previous = clonePlayer(next);
    for (const c of this.pending) {
      previous = clonePlayer(next);
      // Replayed shots were already shown when they were first fired.
      this.run(next, c);
    }
    this.state = next;
    this.previous = previous;
    if (!before) return;
    if (before.life !== next.life) {
      this.error = { x: 0, y: 0, z: 0 };
      this.stepOffset = 0;
      return;
    }
    const dx = before.x - next.x;
    const dy = before.y - next.y;
    const dz = before.z - next.z;
    const size = Math.hypot(dx, dy, dz);
    if (size > NET.correctionCountM) this.corrections.push(size);
    if (size > NET.correctionSnapM) {
      this.error = { x: 0, y: 0, z: 0 };
    } else {
      this.error.x += dx;
      this.error.y += dy;
      this.error.z += dz;
    }
  }

  /** Camera position for this frame. alpha is the progress towards the next 1/60 s step. */
  eye(alpha: number, frameSeconds: number): { x: number; y: number; z: number } | null {
    const a = this.previous;
    const b = this.state;
    if (!a || !b) return null;
    // About 95% gone after correctionEaseMs.
    const keep = Math.exp((-3 * frameSeconds * 1000) / NET.correctionEaseMs);
    this.error.x *= keep;
    this.error.y *= keep;
    this.error.z *= keep;
    this.stepOffset *= Math.exp(-14 * frameSeconds);
    // Fade the step out in line with the interpolated height, or the camera dips for one frame.
    const y = lerp(a.y, b.y, alpha);
    const rise = b.y - a.y;
    const step = a.grounded && b.grounded && Math.abs(rise) > STEP_SMOOTH_M ? rise * (1 - alpha) : 0;
    return {
      x: lerp(a.x, b.x, alpha) + this.error.x,
      y: y + step + this.error.y + this.stepOffset + lerp(eyeHeight(a.crouch), eyeHeight(b.crouch), alpha),
      z: lerp(a.z, b.z, alpha) + this.error.z,
    };
  }
}
