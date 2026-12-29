import { COMBAT, WEAPONS } from './config.ts';
import type { GameMap, Spawn } from './map.ts';
import { spawnState, stepMovement, type MoveState } from './movement.ts';
import { aimShare, freshWeapons, stepWeapon, type Shot, type WeaponState } from './weapons.ts';
import { lerp } from './math.ts';

/** Everything about a player that both the browser and the server simulate. */
export interface PlayerState extends MoveState, WeaponState {
  hp: number;
  armour: number;
  helmet: boolean;
  /** Goes up with every spawn, so nothing is ever carried over from an earlier round. */
  life: number;
}

export const freshPlayer = (spawn: Spawn, pistolOnly = false, life = 0, shotNumber = 0): PlayerState => ({
  ...spawnState(spawn), ...freshWeapons(pistolOnly), shotNumber,
  hp: COMBAT.hp, armour: COMBAT.armour, helmet: !pistolOnly, life: life & 0xff,
});

export const clonePlayer = (p: PlayerState): PlayerState => ({ ...p, mags: [...p.mags], spare: [...p.spare] });

/** One command: move, then use the weapon. Dead players do nothing. */
export function stepPlayer(
  map: GameMap, p: PlayerState, buttons: number, yaw: number, pitch: number, seed: number, seat: number,
): Shot | null {
  if (p.hp <= 0) return null;
  const airborne = !p.grounded;
  const { runSpeed, aim } = WEAPONS[p.slot];
  stepMovement(map, p, buttons, yaw, runSpeed * lerp(1, aim?.speed ?? 1, aimShare(p)));
  return stepWeapon(p, buttons, yaw, pitch, airborne && p.grounded, seed, seat);
}
