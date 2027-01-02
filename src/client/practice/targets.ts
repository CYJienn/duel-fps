import { BODY, GRENADE, PRACTICE, TICK_RATE, WEAPONS } from '../../shared/config.ts';
import { blastFor, damageFor, type Damage } from '../../shared/damage.ts';
import { reached } from '../../shared/grenade.ts';
import type { Part } from '../../shared/hitboxes.ts';
import { HOME, type Vec3 } from '../../shared/map.ts';
import { clamp, lerp, packYaw } from '../../shared/math.ts';
import { bodyHeight, BTN, eyeHeight, stepMovement } from '../../shared/movement.ts';
import { navOf } from '../../shared/nav.ts';
import { freshPlayer, type PlayerState } from '../../shared/player.ts';
import type { Slot } from '../../shared/config.ts';
import type { BodyView } from '../net/interpolation.ts';

export const KINDS = ['still', 'moving', 'both'] as const;
export type Kind = (typeof KINDS)[number];

const ticks = (ms: number): number => Math.round((ms / 1000) * TICK_RATE);
const turn = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const yawTo = (from: Vec3, to: Vec3): number => Math.atan2(from[0] - to[0], from[2] - to[2]);
/** Heights that must be in view: feet, chest and head. */
const SEEN = [0.45, 1.3, 1.68] as const;
const TRIES = 160;

/** The line a moving bot runs along. */
interface Track {
  middle: Vec3;
  yaw: number;
  right: number;
  left: number;
  way: 1 | -1;
  turnIn: number;
}

/** A bot to shoot at. It has the health, armour and speed of a player, and no trigger finger. */
export class Target {
  state: PlayerState = freshPlayer(PRACTICE.start);
  track: Track | null = null;
  /** Ticks until the next one stands up, while this one is down. */
  down = 0;
  /** Ticks for which it has been out of sight. */
  lost = 0;
  private before = { x: 0, y: 0, z: 0 };

  get alive(): boolean {
    return this.state.hp > 0;
  }

  stand(at: Vec3, yaw: number, track: Track | null): void {
    this.state = freshPlayer({ x: at[0], y: at[1], z: at[2], yaw });
    this.before = { x: at[0], y: at[1], z: at[2] };
    this.track = track;
    this.down = this.lost = 0;
  }

  step(random: () => number): void {
    const { state: s, track: t } = this;
    this.before = { x: s.x, y: s.y, z: s.z };
    if (!this.alive) return;
    let buttons = 0;
    if (t) {
      const [rx, rz] = [Math.cos(t.yaw), -Math.sin(t.yaw)];
      const along = (s.x - t.middle[0]) * rx + (s.z - t.middle[2]) * rz;
      const speed = s.vx * rx + s.vz * rz;
      // Turning round takes some way, so it starts before the end of the line.
      const soon = along + speed * 0.15;
      const end = t.way > 0 ? soon >= t.right : soon <= -t.left;
      if (end || --t.turnIn <= 0) {
        t.way = end ? (t.way > 0 ? -1 : 1) : t.way > 0 ? -1 : 1;
        t.turnIn = ticks(lerp(PRACTICE.turnMs.min, PRACTICE.turnMs.max, random()));
      }
      buttons = t.way > 0 ? BTN.right : BTN.left;
    }
    stepMovement(HOME, s, buttons, packYaw(t?.yaw ?? 0), WEAPONS[0].runSpeed);
  }

  /** What one bullet does to it. Nobody gets behind one of them: they always look at us. */
  hit(slot: Slot, part: Part, distance: number): Damage & { kill: boolean } {
    return this.suffer(slot, damageFor(slot, part, distance, this.state.armour, this.state.helmet));
  }

  /** What a grenade does to it that goes off here. Null when it is out of reach. */
  blast(from: Vec3): (Damage & { kill: boolean }) | null {
    const { state: s } = this;
    if (!this.alive) return null;
    const height = bodyHeight(s.crouch);
    const d = blastFor(Math.hypot(s.x - from[0], clamp(from[1], s.y, s.y + height) - from[1], s.z - from[2]), s.armour);
    return d.hp > 0 && reached(HOME.solids, from, [s.x, s.y, s.z], height) ? this.suffer(GRENADE, d) : null;
  }

  private suffer(slot: Slot, d: Damage): Damage & { kill: boolean } {
    const { state: s } = this;
    s.hp = Math.max(0, s.hp - d.hp);
    s.armour = Math.max(0, s.armour - d.armour);
    s.slow = Math.max(s.slow, Math.round(1000 * (1 - WEAPONS[slot].tagSpeed)));
    if (this.alive) return { ...d, kill: false };
    s.vx = s.vy = s.vz = 0;
    this.down = ticks(PRACTICE.againMs);
    return { ...d, kill: true };
  }

  /** Where it is drawn, between two steps. It always faces the player. */
  view(alpha: number, eye: Vec3, seat: number): BodyView {
    const { state: s, before: b } = this;
    const at: Vec3 = [lerp(b.x, s.x, alpha), lerp(b.y, s.y, alpha), lerp(b.z, s.z, alpha)];
    return { seat, busy: false, hp: s.hp, x: at[0], y: at[1], z: at[2], yaw: yawTo(at, eye), pitch: 0, crouch: s.crouch, alive: this.alive, helmet: s.helmet, slot: 0, tick: 0 };
  }
}

/** All bots of a practice round, and the rules for where they stand. */
export class Targets {
  readonly list = Array.from({ length: PRACTICE.targets }, () => new Target());
  private readonly nav = navOf(HOME);
  private readonly places = this.nav.reachable();
  private readonly random: () => number;
  private kind: Kind = 'both';
  private tick = 0;

  constructor(random: () => number = Math.random) {
    this.random = random;
  }

  /** Every bot takes a new place in front of the player. */
  start(kind: Kind, me: PlayerState, yaw: number): void {
    this.kind = kind;
    for (const t of this.list) t.state.hp = 0;
    this.list.forEach((t, i) => this.place(t, i, me, yaw));
  }

  step(me: PlayerState, yaw: number): void {
    this.tick++;
    const eye: Vec3 = [me.x, me.y + eyeHeight(me.crouch), me.z];
    this.list.forEach((t, i) => {
      t.step(this.random);
      if (!t.alive) {
        if (--t.down <= 0) this.place(t, i, me, yaw);
        return;
      }
      // Looking for each one in turn is enough.
      if ((this.tick + i * 3) % 12 !== 0) return;
      const { x, y, z } = t.state;
      t.lost = this.nav.clearView(eye, [x, y + SEEN[1], z]) || this.nav.clearView(eye, [x, y + SEEN[2], z]) ? 0 : t.lost + 12;
      if (t.lost > ticks(PRACTICE.lostMs)) this.place(t, i, me, yaw);
    });
  }

  private place(t: Target, i: number, me: PlayerState, yaw: number): void {
    const moving = this.kind === 'moving' || (this.kind === 'both' && i % 2 === 1);
    const eye: Vec3 = [me.x, me.y + eyeHeight(me.crouch), me.z];
    const others = this.list.filter((o) => o !== t && o.alive).map(({ state: s }): Vec3 => [s.x, s.y, s.z]);
    const wide = (PRACTICE.viewDeg * Math.PI) / 180;
    const apart = (PRACTICE.apartDeg * Math.PI) / 180;
    // Most of the map is too far away, and guesses there would be wasted.
    const places = this.places.filter((p) => Math.hypot(p[0] - eye[0], p[2] - eye[2]) <= PRACTICE.far);
    if (places.length === 0) places.push(...this.places);
    // In a corner or behind a wall there may be no good place in front, so the wishes are dropped one by one.
    for (const [angle, near, gap] of [[wide, PRACTICE.near, apart], [Math.PI, PRACTICE.near, apart], [Math.PI, 2.5, 0]] as const) {
      for (let n = 0; n < TRIES; n++) {
        const at = places[Math.floor(this.random() * places.length)]!;
        const far = Math.hypot(at[0] - eye[0], at[2] - eye[2]);
        const to = yawTo(eye, at);
        if (far < near || far > PRACTICE.far || Math.abs(turn(to - yaw)) > angle) continue;
        if (others.some((o) => Math.hypot(o[0] - at[0], o[2] - at[2]) < PRACTICE.apartM || Math.abs(turn(yawTo(eye, o) - to)) < gap)) continue;
        if (!this.inView(eye, at)) continue;
        const track = moving ? this.trackAt(eye, at) : null;
        if (moving && !track) continue;
        return t.stand(at, yawTo(at, eye), track);
      }
    }
    // Nowhere to stand in sight. Try again a little later.
    t.state.hp = 0;
    t.down = ticks(PRACTICE.againMs);
  }

  private inView(eye: Vec3, at: Vec3): boolean {
    return SEEN.every((up) => this.nav.clearView(eye, [at[0], at[1] + up, at[2]]));
  }

  /** Level floor to both sides, all of it in view. */
  private trackAt(eye: Vec3, middle: Vec3): Track | null {
    const yaw = yawTo(middle, eye);
    const reach = (way: 1 | -1): number => {
      let far = 0;
      for (let d = 0.25; d <= PRACTICE.track.max / 2; d += 0.25) {
        const [x, z] = [middle[0] + Math.cos(yaw) * d * way, middle[2] - Math.sin(yaw) * d * way];
        const y = this.nav.groundAt(x, z);
        if (y === null || Math.abs(y - middle[1]) > 0.05 || !this.inView(eye, [x, y, z])) break;
        far = d;
      }
      return far;
    };
    // The body needs room behind the last place that was checked.
    const [right, left] = [reach(1), reach(-1)].map((d) => Math.max(0, d - BODY.radius / 2)) as [number, number];
    if (right + left < PRACTICE.track.min) return null;
    return { middle, yaw, right, left, way: this.random() < 0.5 ? 1 : -1, turnIn: ticks(PRACTICE.turnMs.max) };
  }
}
