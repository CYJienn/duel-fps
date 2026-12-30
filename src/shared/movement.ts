import { BODY, COMBAT, DT, MOVE } from './config.ts';
import { fits, moveHorizontal, moveVertical, type Body } from './collision.ts';
import type { GameMap, Spawn } from './map.ts';
import { lerp, unpackYaw } from './math.ts';

export const BTN = {
  forward: 1 << 0,
  back: 1 << 1,
  left: 1 << 2,
  right: 1 << 3,
  jump: 1 << 4,
  crouch: 1 << 5,
  walk: 1 << 6,
  fire: 1 << 7,
  reload: 1 << 8,
  slot1: 1 << 9,
  slot2: 1 << 10,
  aim: 1 << 11,
  slot3: 1 << 12,
  /** Plants or defuses the bomb while it is held. */
  use: 1 << 13,
  /** Lets go of the bomb, for a team-mate. */
  drop: 1 << 14,
  /** Drops the gun in the hand. */
  toss: 1 << 15,
  /** The grenade and the flashbangs. */
  slot4: 1 << 16,
  slot5: 1 << 17,
  /** Held together with forward. */
  sprint: 1 << 18,
} as const;
export const ALL_BUTTONS = (1 << 19) - 1;

/** Whether these buttons are a sprint. Anything that needs a steady hand or a soft step ends it. */
const SPRINT = BTN.sprint | BTN.forward;
const NO_SPRINT = BTN.back | BTN.walk | BTN.crouch | BTN.fire | BTN.aim | BTN.use;
export const sprints = (buttons: number): boolean => (buttons & SPRINT) === SPRINT && (buttons & NO_SPRINT) === 0;

export interface MoveState extends Body {
  /** 0 standing to BODY.crouchTicks fully crouched. */
  crouch: number;
  grounded: boolean;
  /** Jump needs a fresh press, so holding the key does not bounce. */
  jumpHeld: boolean;
  /** Speed lost to a recent hit, in thousandths. */
  slow: number;
}

export const spawnState = (s: Spawn): MoveState => ({
  x: s.x, y: s.y, z: s.z, vx: 0, vy: 0, vz: 0, crouch: 0, grounded: true, jumpHeld: false, slow: 0,
});

export const bodyHeight = (crouch: number): number =>
  lerp(BODY.standHeight, BODY.crouchHeight, crouch / BODY.crouchTicks);
export const eyeHeight = (crouch: number): number =>
  lerp(BODY.standEye, BODY.crouchEye, crouch / BODY.crouchTicks);

/** Friction with the floor for one step. */
function brake(s: MoveState): void {
  const speed = Math.hypot(s.vx, s.vz);
  if (speed === 0) return;
  const keep = Math.max(speed - Math.max(speed, MOVE.stopSpeed) * MOVE.friction * DT, 0) / speed;
  s.vx *= keep;
  s.vz *= keep;
}

/** Moves the body by its own speed. Half of gravity before the move and half after gives the intended 1.385 m jump. */
function travel({ solids }: GameMap, s: MoveState, height: number): void {
  if (!s.grounded) s.vy -= (MOVE.gravity * DT) / 2;
  moveHorizontal(solids, s, DT, height, s.grounded);
  s.grounded = moveVertical(solids, s, DT, height, s.grounded);
  if (!s.grounded) s.vy -= (MOVE.gravity * DT) / 2;
}

/** One step of a body nobody controls any more: it falls to the floor and slides to a stop. */
export function stepFallen(map: GameMap, s: MoveState): void {
  if (s.grounded) brake(s);
  travel(map, s, bodyHeight(s.crouch));
}

/** Advance one fixed 1/60 s step. Runs unchanged in the browser and on the server. */
export function stepMovement(
  map: GameMap, s: MoveState, buttons: number, packedYaw: number, runSpeed: number = MOVE.runSpeed,
): void {
  const { solids } = map;
  const pace = (runSpeed / MOVE.runSpeed) * (1 - s.slow / 1000);

  // Crouching lowers the head only: the feet never lift, not even in the air.
  if (buttons & BTN.crouch) {
    s.crouch = Math.min(BODY.crouchTicks, s.crouch + 1);
  } else if (s.crouch > 0 && fits(solids, s.x, s.y, s.z, bodyHeight(s.crouch - 1))) {
    s.crouch -= 1;
  }
  const height = bodyHeight(s.crouch);

  const fwd = (buttons & BTN.forward ? 1 : 0) - (buttons & BTN.back ? 1 : 0);
  const side = (buttons & BTN.right ? 1 : 0) - (buttons & BTN.left ? 1 : 0);
  const yaw = unpackYaw(packedYaw);
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  let wx = -sin * fwd + cos * side;
  let wz = -cos * fwd - sin * side;
  const len = Math.hypot(wx, wz);
  if (len > 0) {
    wx /= len;
    wz /= len;
  }
  const wishSpeed =
    len === 0 ? 0
    : s.crouch * 2 > BODY.crouchTicks ? MOVE.crouchSpeed * pace
    : buttons & BTN.walk ? MOVE.walkSpeed * pace
    : MOVE.runSpeed * pace * (sprints(buttons) ? MOVE.sprint : 1);

  const jump = (buttons & BTN.jump) !== 0;
  if (s.grounded && jump && !s.jumpHeld) {
    s.vy = MOVE.jumpSpeed;
    s.grounded = false;
  }
  s.jumpHeld = jump;

  if (s.grounded) {
    brake(s);
    const limit = MOVE.runSpeed * pace;
    const now = Math.hypot(s.vx, s.vz);
    if (s.slow > 0 && now > limit) {
      s.vx *= limit / now;
      s.vz *= limit / now;
    }
  }
  s.slow = Math.max(0, s.slow - COMBAT.tagRecovery);
  const accel = s.grounded ? MOVE.accel : MOVE.airAccel;
  const cap = s.grounded ? wishSpeed : Math.min(wishSpeed, MOVE.airWishCap);
  const add = cap - (s.vx * wx + s.vz * wz);
  if (len > 0 && add > 0) {
    const gain = Math.min(accel * DT * Math.max(wishSpeed, MOVE.accelFloorSpeed), add);
    s.vx += wx * gain;
    s.vz += wz * gain;
  }

  travel(map, s, height);
}
