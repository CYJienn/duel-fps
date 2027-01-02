import { trace } from './collision.ts';
import { BODY, DT, SOUND, WEAPONS } from './config.ts';
import type { Solid, Vec3 } from './map.ts';
import type { PlayerState } from './player.ts';
import { ACTION } from './weapons.ts';

/** Sounds a player makes by moving and handling a gun. Shots are events of their own. */
export const NOISES = ['step', 'jump', 'land', 'reload', 'deploy', 'bomb', 'sprint', 'defuse'] as const;
export type Noise = (typeof NOISES)[number];

export type Surface = 'stone' | 'metal' | 'wood';
export const surfaceOf = ({ id, mat }: Pick<Solid, 'id' | 'mat'>): Surface =>
  mat === 'stack' || /lane-block|barrels|shelf/.test(id) ? 'metal' : mat === 'cover' || /boxes/.test(id) ? 'wood' : 'stone';

/** What somebody standing here has under their feet. */
export function groundAt(solids: readonly Solid[], x: number, y: number, z: number): Surface {
  const hit = trace(solids, [x, y + 0.1, z], [0, -1, 0], 0.6);
  return hit ? surfaceOf(hit.solid) : 'stone';
}

/**
 * Listens to one player's simulation and says when something can be heard. The browser uses it for
 * its own steps, the server for the opponent's. Call it after every step.
 */
export class NoiseMaker {
  private last: { life: number; grounded: boolean; vy: number; action: number; slot: number; use: number } | null = null;
  private walked = 0;

  /** defends: this team defuses the bomb, the other one plants it. */
  after(p: PlayerState, defends = false): Noise[] {
    const was = this.last;
    this.last = { life: p.life, grounded: p.grounded, vy: p.vy, action: p.action, slot: p.slot, use: p.use };
    if (!was || was.life !== p.life) {
      this.walked = SOUND.strideM / 2;
      return [];
    }
    if (p.hp <= 0) return [];
    const out: Noise[] = [];
    if (p.grounded && !was.grounded && was.vy < -SOUND.landSpeed) out.push('land');
    else if (!p.grounded && was.grounded && p.vy > 0) out.push('jump');
    const speed = Math.hypot(p.vx, p.vz);
    // Only fast steps count. Slow ones do not reset the count, so short bursts cannot be used to run silently.
    if (p.grounded && p.crouch * 2 <= BODY.crouchTicks && speed > WEAPONS[p.slot].runSpeed * SOUND.loudShare) {
      this.walked += speed * DT;
      if (this.walked >= SOUND.strideM) {
        this.walked -= SOUND.strideM;
        out.push(speed > WEAPONS[p.slot].runSpeed * SOUND.sprintShare ? 'sprint' : 'step');
      }
    }
    if (p.action === ACTION.reload && was.action !== ACTION.reload) out.push('reload');
    else if (p.slot !== was.slot) out.push('deploy');
    // Hands at the bomb. Every new try is heard, also one that goes on from the half that was done before.
    // It is the only sign of it: no text tells the other team.
    if (p.use > 0 && was.use === 0) out.push(defends ? 'defuse' : 'bomb');
    return out;
  }
}

/** Share of the straight lines between two points that a wall interrupts: 0, 1/3, 2/3 or 1. */
export function blockedShare(solids: readonly Solid[], ear: Vec3, source: Vec3): number {
  const dx = source[0] - ear[0];
  const dz = source[2] - ear[2];
  const flat = Math.hypot(dx, dz) || 1;
  let blocked = 0;
  for (const side of [-1, 0, 1]) {
    // Beside the source, so that the sound opens up gradually as we come round a corner.
    const to: Vec3 = [source[0] - (dz / flat) * side * SOUND.sourceHalfWidth, source[1], source[2] + (dx / flat) * side * SOUND.sourceHalfWidth];
    const d: Vec3 = [to[0] - ear[0], to[1] - ear[1], to[2] - ear[2]];
    const length = Math.hypot(...d);
    if (length > 0.01 && trace(solids, ear, [d[0] / length, d[1] / length, d[2] / length], length - 0.01)) blocked++;
  }
  return blocked / 3;
}
