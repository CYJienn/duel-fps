import { COMBAT, RIFLE, WEAPONS, type Primary } from './config.ts';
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
  /** Steps of planting or defusing that are done. Letting go of the key takes them back to 0. */
  use: number;
}

/** What somebody brings into a round besides the pistol and the knife. */
export interface Kit {
  primary: Primary | null;
  armour: number;
  helmet: boolean;
  /** Grenades and flashbangs. */
  pouch: [number, number];
}
export const NOTHING: Kit = { primary: null, armour: 0, helmet: false, pouch: [0, 0] };
export const FULL_KIT: Kit = { primary: RIFLE, armour: COMBAT.armour, helmet: true, pouch: [0, 0] };
export const kitOf = ({ primary, armour, helmet, pouch }: Kit): Kit => ({ primary, armour, helmet: helmet && armour > 0, pouch: [...pouch] });

/** Without a kit somebody has everything, as in practice. */
export const freshPlayer = (spawn: Spawn, kit: Kit = FULL_KIT, life = 0, shotNumber = 0): PlayerState => ({
  ...spawnState(spawn), ...freshWeapons(kit.primary, kit.pouch), shotNumber,
  hp: COMBAT.hp, armour: kit.armour, helmet: kit.helmet, life: life & 0xff, use: 0,
});

export const clonePlayer = (p: PlayerState): PlayerState => ({ ...p, mags: [...p.mags], spare: [...p.spare], pouch: [...p.pouch] });

/** One command: move, then use the weapon. The dead only fall to the floor. task is what the use key does here, and start how much of it is done already. */
export function stepPlayer(
  map: GameMap, p: PlayerState, buttons: number, yaw: number, pitch: number, seed: number, seat: number, task: Task = 'none', start = 0,
): Shot | null {
  if (p.hp <= 0) {
    p.use = 0;
    stepFallen(map, p);
    return null;
  }
  if (task !== 'none' && buttons & BTN.use) {
    p.use = Math.min(0xffff, Math.max(p.use, start) + 1);
    // Down on one knee, and both hands are at the bomb.
    buttons = BTN.crouch | BTN.use;
  } else p.use = 0;
  const airborne = !p.grounded;
  const { runSpeed, aim } = WEAPONS[p.slot];
  stepMovement(map, p, buttons, yaw, runSpeed * lerp(1, aim?.speed ?? 1, aimShare(p)));
  return stepWeapon(p, buttons, yaw, pitch, airborne && p.grounded, seed, seat);
}
