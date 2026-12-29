import { COMBAT, WEAPONS, type Slot } from './config.ts';
import type { Part } from './hitboxes.ts';

export interface Damage {
  hp: number;
  armour: number;
  /** Whether armour or the helmet absorbed part of it. */
  armoured: boolean;
}

export function damageFor(slot: Slot, part: Part, distance: number, armour: number, helmet: boolean): Damage {
  const w = WEAPONS[slot];
  const full = w.damage * COMBAT.bodyPart[part] * w.rangeKeep ** (distance / COMBAT.rangeStepM);
  const covered = armour > 0 && part !== 'legs' && (part !== 'head' || helmet);
  if (!covered) return { hp: Math.floor(full), armour: 0, armoured: false };
  let hp = full * w.armourRatio;
  let wear = (full - hp) * COMBAT.armourWear;
  if (wear > armour) {
    // Worn-out armour stops only what it still can.
    wear = armour;
    hp = full - armour / COMBAT.armourWear;
  }
  return { hp: Math.floor(hp), armour: Math.ceil(wear), armoured: wear > 0 };
}
