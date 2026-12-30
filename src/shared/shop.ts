import { ARMOUR, COMBAT, HEAVY, MONEY, RIFLE, SNIPER, WEAPONS, type Primary } from './config.ts';
import type { Kit } from './player.ts';

/** What can be bought, in the order of the shop. The numbers are the keys. */
export const GOODS = ['rifle', 'sniper', 'heavy', 'vest', 'full'] as const;
export type Good = (typeof GOODS)[number];
export const isGood = (v: unknown): v is Good => GOODS.includes(v as Good);

const GUNS: Partial<Record<Good, Primary>> = { rifle: RIFLE, sniper: SNIPER, heavy: HEAVY };
/** The gun behind a word of the shop, or null for armour. */
export const gunOf = (good: Good): Primary | null => GUNS[good] ?? null;

/** Dollars for somebody who has these things already. Null when it would change nothing. */
export function priceFor(good: Good, has: Kit): number | null {
  const gun = gunOf(good);
  if (gun !== null) return has.primary === gun ? null : WEAPONS[gun].price;
  const whole = has.armour >= COMBAT.armour;
  if (good === 'vest') return whole ? null : ARMOUR.vest;
  if (has.helmet) return whole ? null : ARMOUR.vest;
  return whole ? ARMOUR.helmet : ARMOUR.full;
}

export const purse = (dollars: number): number => Math.max(0, Math.min(MONEY.most, dollars));

/** For a team that has lost this many rounds in a row, from 1. */
export const lossMoney = (streak: number): number => MONEY.loss[Math.min(MONEY.loss.length, Math.max(1, streak)) - 1]!;

export const rewardFor = (weapon: number | 'bomb'): number => (weapon === 'bomb' ? 0 : (WEAPONS[weapon]?.reward ?? 0));

/** What a bot would like, best first, with the money it needs to start thinking of it. */
export const wishes = (dollars: number, luck: number): Good[] => {
  const guns: Good[] = [];
  if (dollars >= WEAPONS[SNIPER].price + ARMOUR.vest && luck < 0.14) guns.push('sniper');
  else if (dollars >= WEAPONS[HEAVY].price + ARMOUR.vest && luck > 0.88) guns.push('heavy');
  guns.push('rifle');
  return [...guns, 'full', 'vest'];
};
