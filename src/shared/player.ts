import { COMBAT, WEAPONS } from './config.ts';
import type { GameMap, Spawn } from './map.ts';
import type { Task } from './bomb.ts';
import { BTN, spawnState, stepFallen, stepMovement, type MoveState } from './movement.ts';
import { aimShare, freshWeapons, stepWeapon, type Shot, type WeaponState } from './weapons.ts';
import { lerp } from './math.ts';

/** Everything about a player that both the browser and the server simulate. */
export interface PlayerState extends MoveState, WeaponState {
  hp: number;
  armour: number;
  helmet: boolean;
  /** Goes up with every spawn, so nothing is ever carried over from an earlier round. */
  life: number;
  /** Steps spent planting or defusing without a break. */
  use: number;
}

export const freshPlayer = (spawn: Spawn, pistolOnly = false, life = 0, shotNumber = 0): PlayerState => ({
  ...spawnState(spawn), ...freshWeapons(pistolOnly), shotNumber,
  hp: COMBAT.hp, armour: COMBAT.armour, helmet: !pistolOnly, life: life & 0xff, use: 0,
});

export const clonePlayer = (p: PlayerState): PlayerState => ({ ...p, mags: [...p.mags], spare: [...p.spare] });


/** One command: move, then use the weapon. The dead only fall to the floor. task is what the use key does here. */
export function stepPlayer(
  map: GameMap, p: PlayerState, buttons: number, yaw: number, pitch: number, seed: number, seat: number, task: Task = 'none',
): Shot | null {
  if (p.hp <= 0) {
    p.use = 0;
    stepFallen(map, p);
    return null;
  }
  if (task !== 'none' && buttons & BTN.use) {
    p.use = Math.min(0xffff, p.use + 1);
    // Down on one knee, and both hands are at the bomb.
    buttons = BTN.crouch | BTN.use;
  } else p.use = 0;
  const airborne = !p.grounded;
  const { runSpeed, aim } = WEAPONS[p.slot];
  stepMovement(map, p, buttons, yaw, runSpeed * lerp(1, aim?.speed ?? 1, aimShare(p)));
  return stepWeapon(p, buttons, yaw, pitch, airborne && p.grounded, seed, seat);
}
