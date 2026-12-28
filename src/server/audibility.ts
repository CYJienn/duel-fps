import { SOUND } from '../shared/config.ts';
import type { Solid, Vec3 } from '../shared/map.ts';
import { blockedShare, type Noise } from '../shared/sounds.ts';

/**
 * Whether the other player may be told about a noise. A browser that knows more than its player could
 * hear is a cheat waiting to happen. A gun being handled in plain sight is always reported, because
 * the hands can be seen even where the click is too faint.
 */
export function canHear(solids: readonly Solid[], ear: Vec3, noise: Noise, source: Vec3): boolean {
  const range = SOUND.range[noise];
  const distance = Math.hypot(source[0] - ear[0], source[1] - ear[1], source[2] - ear[2]);
  const blocked = blockedShare(solids, ear, source) === 1;
  if (!blocked && (noise === 'reload' || noise === 'deploy')) return true;
  return distance <= (blocked ? range * SOUND.wallRangeShare : range);
}
