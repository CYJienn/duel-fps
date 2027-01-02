import { COMBAT, DT, FLASHBANG, GRENADE, isGun, isThrown, KNIFE, PISTOL, pocketOf, pouchOf, RIFLE, THROW, TICK_RATE, WEAPONS, type GunSlot, type Primary, type Slot, type ThrownSlot } from './config.ts';
import { clamp, lerp, unpackPitch, unpackYaw } from './math.ts';
import { BTN, eyeHeight, type MoveState } from './movement.ts';
import { BODY } from './config.ts';
import { shotRandom } from './rng.ts';
import { SPRAY } from './sprayPattern.ts';
import type { Vec3 } from './map.ts';

/** pin: the pin comes out, the hand is back and the fuse burns, for as long as the button is held. lob: the same, for a gentle throw. follow: the hand is empty. */
export const ACTION = { none: 0, reload: 1, deploy: 2, pin: 3, lob: 4, follow: 5 } as const;
export const isWoundUp = (p: Pick<WeaponState, 'action'>): boolean => p.action === ACTION.pin || p.action === ACTION.lob;

/*
 * Every timer counts down in the player's own commands, never in clock time, and every field is a
 * whole number. Browser and server therefore reach identical values and agree on every shot.
 */
export interface WeaponState {
  /** The weapon in the hand. */
  slot: Slot;
  /** The big gun, if there is one. */
  primary: Primary | null;
  /** Of the big gun and of the pistol. The knife needs nothing. */
  mags: [number, number];
  spare: [number, number];
  /** Grenades and flashbangs that are left. */
  pouch: [number, number];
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
/** A grenade that leaves the hand. */
export interface Throw extends Shot {
  slot: ThrownSlot;
  /** Metres per second. */
  vel: Vec3;
  /** Steps until it goes off. */
  left: number;
  /** It was held too long and goes off in the hand. */
  burnt: boolean;
}
export const isThrow = (shot: Shot): shot is Throw => isThrown(shot.slot);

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
const PIN_TICKS = Math.round((THROW.pinMs / 1000) * TICK_RATE);
export const fuseTicks = (slot: ThrownSlot): number => Math.round((THROW.fuseMs[pouchOf(slot)] / 1000) * TICK_RATE);
/** Whether the pin is out and the fuse burns. From here on it can only be thrown. actionTicks are the steps that are left. */
export const isBurning = (p: Pick<WeaponState, 'action' | 'actionTicks' | 'slot'>): boolean => isWoundUp(p) && isThrown(p.slot) && p.actionTicks <= fuseTicks(p.slot);
const FOLLOW_TICKS = Math.round((THROW.followMs / 1000) * TICK_RATE);

export const freshWeapons = (primary: Primary | null = RIFLE, pouch: readonly [number, number] = [0, 0]): WeaponState => ({
  slot: primary ?? PISTOL,
  primary,
  mags: [primary === null ? 0 : WEAPONS[primary].magazine, WEAPONS[PISTOL].magazine],
  spare: [primary === null ? 0 : WEAPONS[primary].spare, WEAPONS[PISTOL].spare],
  pouch: [...pouch],
  cooldown: -1000, action: ACTION.none, actionTicks: 0, recoil: 0, bloom: 0,
  triggerUsed: false, shotNumber: 0, aim: 0, flinchUp: 0, flinchRight: 0,
});

/** Where the spray pattern points now, in radians up and right of the view direction. At the eye the gun climbs less. */
export function recoilOffset(w: Pick<WeaponState, 'slot' | 'recoil' | 'aim'>): { up: number; right: number } {
  const pattern = SPRAY[w.slot];
  const k = lerp(...WEAPONS[w.slot].recoil, aimShare(w)) * RAD;
  const at = Math.min(w.recoil / 1000, pattern.length - 1);
  const i = Math.floor(at);
  const a = pattern[i]!;
  const b = pattern[i + 1] ?? a;
  return { up: lerp(a[0], b[0], at - i) * k, right: lerp(a[1], b[1], at - i) * k };
}

/** How far the gun is at the eye, 0 to 1. */
export const aimShare = (p: Pick<WeaponState, 'aim'>): number => p.aim / COMBAT.aimTicks;

/** Radius of the random cone, in radians. */
export function coneOf(p: WeaponState & MoveState): number {
  const { cone, runSpeed, aim } = WEAPONS[p.slot];
  const still = lerp(cone.stand, cone.crouch, p.crouch / BODY.crouchTicks);
  const speed = Math.hypot(p.vx, p.vz) / runSpeed;
  const moving = clamp((speed - COMBAT.accurateSpeed) / (1 - COMBAT.accurateSpeed), 0, 1);
  const share = aimShare(p);
  const base = p.grounded ? lerp(still, cone.run * lerp(1, aim?.moving ?? 1, share), moving) * lerp(1, aim?.cone ?? 1, share) : cone.jump;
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
  if (isGun(p.slot)) p.mags[pocketOf(p.slot)]--;
  // Counting on from the scheduled time, not from now, keeps the true rate of fire.
  p.cooldown += d.cycle;
  p.recoil = Math.min(p.recoil + 1000, (SPRAY[p.slot].length - 1) * 1000);
  p.bloom = Math.min(MAX_U16, p.bloom + WEAPONS[p.slot].conePerShot * 1000);
  p.triggerUsed = true;
  return shot;
}

/** Which way and how fast something flies out of the hand: a little above the crosshair, with some of our own speed. */
export function throwFrom(p: Pick<MoveState, 'vx' | 'vz'>, yaw: number, aimed: number, gently: boolean): { dir: Vec3; vel: Vec3 } {
  const pitch = aimed + THROW.upDeg * RAD * Math.max(0, 1 - Math.abs(aimed) / (Math.PI / 2));
  const speed = gently ? THROW.soft : THROW.speed;
  const dir: Vec3 = [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
  return { dir, vel: [dir[0] * speed + p.vx * THROW.carry, dir[1] * speed, dir[2] * speed + p.vz * THROW.carry] };
}

function letGo(p: WeaponState & MoveState, slot: ThrownSlot, yaw16: number, pitch16: number): Throw {
  const burnt = p.actionTicks <= 0;
  const out: Throw = {
    slot, number: p.shotNumber, origin: [p.x, p.y + eyeHeight(p.crouch), p.z], left: Math.max(1, p.actionTicks), burnt,
    ...throwFrom(p, unpackYaw(yaw16), unpackPitch(pitch16), p.action === ACTION.lob),
  };
  if (burnt) out.vel = [0, 0, 0];
  p.shotNumber = (p.shotNumber + 1) & MAX_U16;
  p.pouch[pouchOf(slot)]--;
  p.action = ACTION.follow;
  p.actionTicks = FOLLOW_TICKS;
  return out;
}

/** What comes into the hand after a throw: the next one of the same kind, or a gun. */
function takeNext(p: WeaponState): void {
  const { slot, primary } = p;
  takeOut(p, canTake(p, slot) ? slot : primary !== null && canTake(p, primary) ? primary : canTake(p, PISTOL) ? PISTOL : KNIFE);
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

  if (p.actionTicks > 0 && --p.actionTicks === 0 && !isWoundUp(p)) {
    if (p.action === ACTION.reload) finishReload(p);
    if (p.action === ACTION.follow) takeNext(p);
    else p.action = ACTION.none;
  }

  const want: Slot = buttons & BTN.slot1 ? (p.primary ?? p.slot) : buttons & BTN.slot2 ? PISTOL : buttons & BTN.slot3 ? KNIFE
    : buttons & BTN.slot4 ? GRENADE : buttons & BTN.slot5 ? FLASHBANG : p.slot;
  if (want !== p.slot && !isBurning(p) && canTake(p, want)) takeOut(p, want);

  const ready = p.action === ACTION.none && p.cooldown <= 0;
  const { slot } = p;
  if (isGun(slot)) {
    const pocket = pocketOf(slot);
    const loaded = p.mags[pocket];
    if (ready && loaded > 0 && buttons & BTN.fire && (WEAPONS[slot].auto || !p.triggerUsed)) {
      stepAim(p, buttons);
      return fire(p, yaw16, pitch16, seed, seat);
    }
    if (ready && p.spare[pocket] > 0 && (loaded === 0 || (buttons & BTN.reload && loaded < WEAPONS[slot].magazine))) {
      p.action = ACTION.reload;
      p.actionTicks = DERIVED[slot]!.reloadTicks;
    }
  } else if (isThrown(slot)) {
    const held = (buttons & (BTN.fire | BTN.aim)) !== 0;
    if (isBurning(p) && (!held || p.actionTicks === 0)) return letGo(p, slot, yaw16, pitch16);
    if (ready && held && p.pouch[pouchOf(slot)] > 0) {
      p.action = buttons & BTN.fire ? ACTION.pin : ACTION.lob;
      p.actionTicks = PIN_TICKS + fuseTicks(slot);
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

/** Rounds in the gun and in the pockets, for a weapon that needs them. */
export const ammoOf = (p: Pick<WeaponState, 'mags' | 'spare'>, slot: GunSlot): { mag: number; spare: number } => ({ mag: p.mags[pocketOf(slot)], spare: p.spare[pocketOf(slot)] });

/** Only what somebody carries can be taken out, and no gun without any ammunition. */
export function canTake(p: Pick<WeaponState, 'primary' | 'mags' | 'spare' | 'pouch'>, slot: Slot): boolean {
  if (isThrown(slot)) return p.pouch[pouchOf(slot)] > 0;
  if (!isGun(slot)) return true;
  if (slot !== PISTOL && slot !== p.primary) return false;
  const { mag, spare } = ammoOf(p, slot);
  return mag + spare > 0;
}

/** Another weapon comes into the hand. It takes a moment before it can be used. */
export function takeOut(p: WeaponState, slot: Slot): void {
  p.slot = slot;
  p.aim = 0;
  p.action = ACTION.deploy;
  p.actionTicks = DERIVED[slot]!.deployTicks;
  p.cooldown = 0;
  p.recoil = 0;
  p.bloom = 0;
}

/** A big gun is given to somebody, with what is left in it. */
export function giveGun(p: WeaponState, gun: Primary, mag = WEAPONS[gun].magazine, spare = WEAPONS[gun].spare): void {
  p.primary = gun;
  [p.mags[0], p.spare[0]] = [mag, spare];
  takeOut(p, gun);
}

/** The big gun leaves the hands. The next best thing is taken out. */
export function loseGun(p: WeaponState): void {
  const inHand = p.slot === p.primary;
  p.primary = null;
  p.mags[0] = p.spare[0] = 0;
  if (inHand) takeOut(p, canTake(p, PISTOL) ? PISTOL : KNIFE);
}

/** The gun comes up to the eye, and down again to reload or when the button is let go. */
function stepAim(p: WeaponState, buttons: number): void {
  const up = buttons & BTN.aim && WEAPONS[p.slot].aim && p.action === ACTION.none;
  p.aim = up ? Math.min(COMBAT.aimTicks, p.aim + 1) : Math.max(0, p.aim - 1);
}

function finishReload(p: WeaponState): void {
  if (!isGun(p.slot)) return;
  const pocket = pocketOf(p.slot);
  const need = Math.min(WEAPONS[p.slot].magazine - p.mags[pocket], p.spare[pocket]);
  p.mags[pocket] += need;
  p.spare[pocket] -= need;
}

export const reloadTicks = (slot: GunSlot): number => DERIVED[slot]!.reloadTicks;
export const deployTicks = (slot: Slot): number => DERIVED[slot]!.deployTicks;
