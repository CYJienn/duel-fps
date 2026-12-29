import { COMBAT, DT, isGun, KNIFE, TICK_RATE, WEAPONS, type GunSlot, type Slot } from './config.ts';
import { clamp, lerp, unpackPitch, unpackYaw } from './math.ts';
import { BTN, eyeHeight, type MoveState } from './movement.ts';
import { BODY } from './config.ts';
import { shotRandom } from './rng.ts';
import { SPRAY } from './sprayPattern.ts';
import type { Vec3 } from './map.ts';

export const ACTION = { none: 0, reload: 1, deploy: 2 } as const;

/*
 * Every timer counts down in the player's own commands, never in clock time, and every field is a
 * whole number. Browser and server therefore reach identical values and agree on every shot.
 */
export interface WeaponState {
  slot: Slot;
  /** Rifle and pistol. The knife needs nothing. */
  mags: [number, number];
  spare: [number, number];
  /** Thousandths of a tick until the next shot. Goes down to -1000, which carries the remainder over. */
  cooldown: number;
  action: number;
  actionTicks: number;
  /** Position in the spray pattern, in thousandths of a shot. */
  recoil: number;
  /** Extra cone from recent shots and landing, in microradians. */
  bloom: number;
  /** A semi-automatic weapon needs the trigger released between shots. */
  triggerUsed: boolean;
  shotNumber: number;
  /** Steps into aiming with the right mouse button: 0 at the hip, COMBAT.aimTicks at the eye. */
  aim: number;
  /** Aim kick from being hit, in units of 10 microradians: up, right. */
  flinchUp: number;
  flinchRight: number;
}

export interface Shot {
  slot: Slot;
  number: number;
  origin: Vec3;
  dir: Vec3;
}

interface Derived {
  cycle: number;
  bloomKeep: number;
  reloadTicks: number;
  deployTicks: number;
}
const DERIVED: readonly Derived[] = WEAPONS.map((w) => ({
  cycle: Math.round((60_000 * TICK_RATE) / w.rpm),
  bloomKeep: 0.1 ** (DT / w.coneRecovery),
  reloadTicks: Math.round(w.reloadSeconds * TICK_RATE),
  deployTicks: Math.round(w.deploySeconds * TICK_RATE),
}));

const RAD = Math.PI / 180;
const MAX_U16 = 0xffff;

export const freshWeapons = (pistolOnly = false): WeaponState => ({
  slot: pistolOnly ? 1 : 0,
  mags: [pistolOnly ? 0 : WEAPONS[0].magazine, WEAPONS[1].magazine],
  spare: [pistolOnly ? 0 : WEAPONS[0].spare, WEAPONS[1].spare],
  cooldown: -1000, action: ACTION.none, actionTicks: 0, recoil: 0, bloom: 0,
  triggerUsed: false, shotNumber: 0, aim: 0, flinchUp: 0, flinchRight: 0,
});

/** Where the spray pattern points now, in radians up and right of the view direction. */
export function recoilOffset(w: Pick<WeaponState, 'slot' | 'recoil'>): { up: number; right: number } {
  const pattern = SPRAY[w.slot];
  const at = Math.min(w.recoil / 1000, pattern.length - 1);
  const i = Math.floor(at);
  const a = pattern[i]!;
  const b = pattern[i + 1] ?? a;
  return { up: lerp(a[0], b[0], at - i) * RAD, right: lerp(a[1], b[1], at - i) * RAD };
}

/** How far the gun is at the eye, 0 to 1. */
export const aimShare = (p: Pick<WeaponState, 'aim'>): number => p.aim / COMBAT.aimTicks;

/** Radius of the random cone, in radians. */
export function coneOf(p: WeaponState & MoveState): number {
  const { cone, runSpeed, aim } = WEAPONS[p.slot];
  const still = lerp(cone.stand, cone.crouch, p.crouch / BODY.crouchTicks);
  const speed = Math.hypot(p.vx, p.vz) / runSpeed;
  const moving = clamp((speed - COMBAT.accurateSpeed) / (1 - COMBAT.accurateSpeed), 0, 1);
  const base = p.grounded ? lerp(still, cone.run, moving) * lerp(1, aim?.cone ?? 1, aimShare(p)) : cone.jump;
  return base / 1000 + p.bloom / 1e6;
}

/** View angles plus recoil and flinch: the centre of the cone. */
export function aimAngles(p: WeaponState, packedYaw: number, packedPitch: number): { yaw: number; pitch: number } {
  const kick = recoilOffset(p);
  return {
    yaw: unpackYaw(packedYaw) - kick.right - p.flinchRight / 1e5,
    pitch: unpackPitch(packedPitch) + kick.up + p.flinchUp / 1e5,
  };
}

function fire(p: WeaponState & MoveState, yaw16: number, pitch16: number, seed: number, seat: number): Shot {
  const { yaw, pitch } = aimAngles(p, yaw16, pitch16);
  const random = shotRandom(seed, seat, p.shotNumber);
  const r = coneOf(p) * random();
  const turn = 2 * Math.PI * random();
  const [sy, cy, sp, cp] = [Math.sin(yaw), Math.cos(yaw), Math.sin(pitch), Math.cos(pitch)];
  const side = r * Math.cos(turn);
  const lift = r * Math.sin(turn);
  // forward + right * side + up * lift, at length 1
  const x = -sy * cp + cy * side + sy * sp * lift;
  const y = sp + cp * lift;
  const z = -cy * cp - sy * side + cy * sp * lift;
  const len = Math.hypot(x, y, z);
  const shot: Shot = {
    slot: p.slot, number: p.shotNumber,
    origin: [p.x, p.y + eyeHeight(p.crouch), p.z],
    dir: [x / len, y / len, z / len],
  };
  const d = DERIVED[p.slot]!;
  p.shotNumber = (p.shotNumber + 1) & MAX_U16;
  if (isGun(p.slot)) p.mags[p.slot]--;
  // Counting on from the scheduled time, not from now, keeps the true rate of fire.
  p.cooldown += d.cycle;
  p.recoil = Math.min(p.recoil + 1000, (SPRAY[p.slot].length - 1) * 1000);
  p.bloom = Math.min(MAX_U16, p.bloom + WEAPONS[p.slot].conePerShot * 1000);
  p.triggerUsed = true;
  return shot;
}

/** One 1/60 s step of the weapon in hand. Call after moving. Returns the shot fired, if any. */
export function stepWeapon(
  p: WeaponState & MoveState, buttons: number, yaw16: number, pitch16: number, landed: boolean, seed: number, seat: number,
): Shot | null {
  p.cooldown = Math.max(-1000, p.cooldown - 1000);
  p.bloom = Math.floor(p.bloom * DERIVED[p.slot]!.bloomKeep);
  p.flinchUp = Math.trunc(p.flinchUp * COMBAT.flinchKeep);
  p.flinchRight = Math.trunc(p.flinchRight * COMBAT.flinchKeep);
  if (landed) p.bloom = Math.min(MAX_U16, p.bloom + WEAPONS[p.slot].coneLanding * 1000);
  if (!(buttons & BTN.fire)) p.triggerUsed = false;

  if (p.actionTicks > 0 && --p.actionTicks === 0) {
    if (p.action === ACTION.reload) finishReload(p);
    p.action = ACTION.none;
  }

  const want: Slot = buttons & BTN.slot1 ? 0 : buttons & BTN.slot2 ? 1 : buttons & BTN.slot3 ? KNIFE : p.slot;
  if (want !== p.slot && canTake(p, want)) {
    p.slot = want;
    p.aim = 0;
    p.action = ACTION.deploy;
    p.actionTicks = DERIVED[want]!.deployTicks;
    p.cooldown = 0;
    p.recoil = 0;
    p.bloom = 0;
  }

  const ready = p.action === ACTION.none && p.cooldown <= 0;
  const { slot } = p;
  if (isGun(slot)) {
    const loaded = p.mags[slot];
    if (ready && loaded > 0 && buttons & BTN.fire && (WEAPONS[slot].auto || !p.triggerUsed)) {
      stepAim(p, buttons);
      return fire(p, yaw16, pitch16, seed, seat);
    }
    if (ready && p.spare[slot] > 0 && (loaded === 0 || (buttons & BTN.reload && loaded < WEAPONS[slot].magazine))) {
      p.action = ACTION.reload;
      p.actionTicks = DERIVED[slot]!.reloadTicks;
    }
  } else if (ready && buttons & (BTN.fire | BTN.aim)) {
    // Nothing to aim with, so both mouse buttons slice.
    return fire(p, yaw16, pitch16, seed, seat);
  }
  stepAim(p, buttons);
  if (p.cooldown <= 0 && p.recoil > 0) {
    p.recoil = Math.max(0, p.recoil - Math.max(Math.round(p.recoil * COMBAT.recoilDecay), COMBAT.recoilMinStep * 1000));
  }
  return null;
}

/** A gun without any ammunition cannot be taken out. In pistol rounds that is the rifle. */
export const canTake = (p: Pick<WeaponState, 'mags' | 'spare'>, slot: Slot): boolean => !isGun(slot) || p.mags[slot] + p.spare[slot] > 0;

/** The gun comes up to the eye, and down again to reload or when the button is let go. */
function stepAim(p: WeaponState, buttons: number): void {
  const up = buttons & BTN.aim && WEAPONS[p.slot].aim && p.action === ACTION.none;
  p.aim = up ? Math.min(COMBAT.aimTicks, p.aim + 1) : Math.max(0, p.aim - 1);
}

function finishReload(p: WeaponState): void {
  if (!isGun(p.slot)) return;
  const need = Math.min(WEAPONS[p.slot].magazine - p.mags[p.slot], p.spare[p.slot]);
  p.mags[p.slot] += need;
  p.spare[p.slot] -= need;
}

export const reloadTicks = (slot: GunSlot): number => DERIVED[slot]!.reloadTicks;
export const deployTicks = (slot: Slot): number => DERIVED[slot]!.deployTicks;
