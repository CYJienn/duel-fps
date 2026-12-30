import { PISTOL, type GunSlot } from '../../shared/config.ts';
import { clamp } from '../../shared/math.ts';

/** 0 before a, 1 after b, smooth in between. */
export function between(t: number, a: number, b: number): number {
  const x = clamp((t - a) / (b - a), 0, 1);
  return x * x * (3 - 2 * x);
}

export interface ReloadPose {
  /** How far the gun is tilted to reach the magazine, 0 to 1. */
  tilt: number;
  /** How far the magazine is out, in metres, and whether there is one to see. */
  magDown: number;
  magSeen: boolean;
  /** The left hand: share of the way to the magazine and to the bolt, and how far down it goes with the magazine. */
  toMag: number;
  toBolt: number;
  handDown: number;
  /** The hand pulls the slide or the charging handle back. */
  rack: number;
}

export interface SlicePose {
  /** How far the hand has left its place, 0 to 1. */
  out: number;
  /** From -1, far right, to 1, far left. */
  across: number;
  /** 0 to 1: on its way back the hand passes low, out of the view. */
  low: number;
}

/** A slice with the knife, this long after it began: drawn to the right, across to the left in a moment, back at ease. */
export function slicePose(ms: number): SlicePose {
  const back = between(ms, 220, 470);
  return { out: between(ms, 0, 45) * (1 - back), across: 2 * between(ms, 30, 165) - 1, low: 4 * back * (1 - back) };
}

export interface ThrowPose {
  /** How far the hand has gone back over the shoulder, and then how far forward, 0 to 1. */
  back: number;
  ahead: number;
  /** The other hand pulls the pin: from below to the grenade and away again. */
  pull: number;
}
/** Winding up and throwing. pin: ms since the pin, or a negative number. gone: ms since it left the hand. */
export function throwPose(pin: number, gone: number): ThrowPose {
  if (gone < 1000) return { back: 1 - between(gone, 0, 70), ahead: between(gone, 0, 95), pull: 0 };
  if (pin < 0) return { back: 0, ahead: 0, pull: 0 };
  return { back: between(pin, 90, 240), ahead: 0, pull: between(pin, 0, 80) - between(pin, 110, 230) };
}

/** The right hand works the bolt of the sniper after every shot: how far it is there, and how far the bolt is back. */
export function boltPose(ms: number): { hand: number; rack: number } {
  return { hand: between(ms, 190, 360) - between(ms, 800, 980), rack: between(ms, 390, 540) - between(ms, 580, 740) };
}

/** Hands and magazine at this share of the reload. Our own hands and the opponent's follow the same clock. */
export function reloadPose(slot: GunSlot, r: number): ReloadPose {
  const pose: ReloadPose = { tilt: 0, magDown: 0, magSeen: true, toMag: 0, toBolt: 0, handDown: 0, rack: 0 };
  if (r <= 0) return pose;
  pose.tilt = between(r, 0, 0.12) - between(r, 0.82, 0.98);
  if (slot !== PISTOL) {
    pose.magDown = pose.handDown = 0.34 * (between(r, 0.18, 0.34) - between(r, 0.44, 0.62));
    pose.toMag = between(r, 0.04, 0.17) - between(r, 0.66, 0.75);
    pose.toBolt = between(r, 0.66, 0.74) - between(r, 0.80, 0.95);
    pose.rack = clamp((r - 0.74) / 0.035, 0, 1) * (r < 0.79 ? 1 : 0);
    return pose;
  }
  // The old magazine falls out by itself while the hand fetches a new one.
  const fall = clamp((r - 0.10) / 0.16, 0, 1);
  pose.magDown = r < 0.36 ? 0.5 * fall * fall : 0.30 * (1 - between(r, 0.40, 0.57));
  pose.magSeen = r < 0.26 || r > 0.36;
  pose.handDown = 0.30 * (between(r, 0.08, 0.30) - between(r, 0.40, 0.57));
  pose.toMag = between(r, 0.03, 0.18) - between(r, 0.62, 0.70);
  pose.toBolt = between(r, 0.62, 0.70) - between(r, 0.82, 0.95);
  pose.rack = clamp((r - 0.70) / 0.05, 0, 1) * (r < 0.775 ? 1 : 0);
  return pose;
}
