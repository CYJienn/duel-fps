import { BLAST, COMBAT, GRENADE, WEAPONS, type Slot } from './config.ts';
import type { Part } from './hitboxes.ts';

export interface Damage {
  hp: number;
  armour: number;
  /** Whether armour or the helmet absorbed part of it. */
  armoured: boolean;
}

/** behind: a slice with the knife from behind. */
export function damageFor(slot: Slot, part: Part, distance: number, armour: number, helmet: boolean, behind = false): Damage {
  if (behind) return { hp: COMBAT.knifeBehind.damage, armour: 0, armoured: false };
  const w = WEAPONS[slot];
  const full = w.damage * COMBAT.bodyPart[part] * w.rangeKeep ** (distance / COMBAT.rangeStepM);
  const covered = armour > 0 && part !== 'legs' && (part !== 'head' || helmet);
  if (!covered) return { hp: Math.floor(full), armour: 0, armoured: false };
  if (part === 'head') {
    // A helmet stops its share down to the last bit of armour, so that the first hit is always the same.
    const hp = full * (w.helmetRatio ?? w.armourRatio);
    return { hp: Math.floor(hp), armour: Math.ceil(Math.min(armour, (full - hp) * COMBAT.armourWear)), armoured: true };
  }
  return through(full, w.armourRatio, armour);
}

/** What armour lets through on the body. */
function through(full: number, ratio: number, armour: number): Damage {
  let hp = full * ratio;
  let wear = (full - hp) * COMBAT.armourWear;
  if (wear > armour) {
    // Worn-out armour stops only what it still can.
    wear = armour;
    hp = full - armour / COMBAT.armourWear;
  }
  return { hp: Math.floor(hp), armour: Math.ceil(wear), armoured: wear > 0 };
}

/** The blast of a grenade at this distance from the body. A third of the reach away it is still six tenths as strong. */
export function blastFor(distance: number, armour: number): Damage {
  if (distance >= BLAST.reachM) return { hp: 0, armour: 0, armoured: false };
  const { damage, armourRatio } = WEAPONS[GRENADE];
  const far = Math.max(0, distance - BLAST.fullM);
  const full = damage * Math.exp(-(far * far) / (2 * (BLAST.reachM / 3) ** 2));
  return armour > 0 ? through(full, armourRatio, armour) : { hp: Math.floor(full), armour: 0, armoured: false };
}
