import { BODY, BOT, BOT_BODY, isGun, TICK_RATE, WEAPONS, type BotLevel, type BotSpec } from '../../shared/config.ts';
import { MAP, type Vec3 } from '../../shared/map.ts';
import { clamp, lerp, packPitch, packYaw, unpackYaw } from '../../shared/math.ts';
import { isRevealed, spawnIndex } from '../../shared/match.ts';
import { BTN, eyeHeight } from '../../shared/movement.ts';
import type { PlayerState } from '../../shared/player.ts';
import type { GameEvent } from '../../shared/protocol.ts';
import { shotRandom } from '../../shared/rng.ts';
import { ACTION, coneOf, recoilOffset } from '../../shared/weapons.ts';
import type { Simulation } from '../simulation.ts';
import { clearView, findCover, findPath, reachable, walkable } from '../../shared/nav.ts';

type SeatNo = 0 | 1;
const RAD = Math.PI / 180;
const ticks = (ms: number): number => Math.round((ms / 1000) * TICK_RATE);
/** The shortest way round from one angle to another. */
const turnTo = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const flat = (a: Vec3, b: Vec3): number => Math.hypot(b[0] - a[0], b[2] - a[2]);
const yawTo = (from: Vec3, to: Vec3): number => Math.atan2(from[0] - to[0], from[2] - to[2]);

const PARTS = ['head', 'chest', 'legs'] as const;
type Aim = (typeof PARTS)[number];
/** Heights to look for and to aim at: standing, crouched. */
const HEIGHT: Record<Aim, readonly [number, number]> = { head: [1.68, 1.22], chest: [1.33, 0.9], legs: [0.6, 0.42] };
const partOf = (at: Vec3, crouch: number, part: Aim): Vec3 =>
  [at[0], at[1] + lerp(HEIGHT[part][0], HEIGHT[part][1], crouch / BODY.crouchTicks), at[2]];

/** One look at the player. */
interface Sight {
  tick: number;
  at: Vec3;
  vx: number;
  vz: number;
  crouch: number;
  parts: readonly Aim[];
}

type Plan =
  | { kind: 'go'; to: Vec3; quiet: boolean; hunting: boolean }
  /** Stands still and watches a corner. */
  | { kind: 'hold'; until: number; watch: Vec3 }
  | { kind: 'cover'; to: Vec3 };

/** Places all over the map, so that it does not look for the player in the same spot every time. */
let spots: Vec3[] | null = null;
function allSpots(): Vec3[] {
  if (spots) return spots;
  const all = reachable();
  const { x, y, z } = MAP.spawns[0];
  spots = [[x, y, z]];
  const away = all.map((p) => flat(p, spots![0]!));
  while (spots.length < 20) {
    const next = all[away.indexOf(Math.max(...away))]!;
    spots.push(next);
    all.forEach((p, i) => (away[i] = Math.min(away[i]!, flat(p, next))));
  }
  return spots;
}

/**
 * Plays one seat by pressing the same buttons as a player, once per step. What it knows about the
 * player comes only from see() and hear(): walls hide them, it looks one way at a time, and it
 * reacts late. The server then treats its commands like anybody else's.
 */
export class Bot {
  readonly spec: BotSpec;
  private readonly seat: SeatNo;
  private readonly random: () => number;
  private seq = 0;
  private tick = 0;
  private life = -1;

  private yaw = 0;
  private pitch = 0;
  private error = { yaw: 0, pitch: 0 };

  /** The player as seen lately, oldest first. Empty while out of view. */
  private sights: Sight[] = [];
  private noticedAt = 0;
  private aware = false;
  /** Where the player probably is. */
  private known: { at: Vec3; tick: number } | null = null;
  /** Things that happened but are not noticed yet. */
  private pending: { tick: number; at: Vec3; turn: boolean }[] = [];
  private lookBack: { at: Vec3; until: number } | null = null;
  private lastContact = -10_000;
  private dealt = 0;

  private plan: Plan | null = null;
  private path: Vec3[] = [];
  private gaze: Vec3 | null = null;
  private visited: number[] = [];
  /** Rounding left over from walking in only eight directions. */
  private drift: [number, number] = [0, 0];
  private stuck = { x: 0, z: 0, at: 0, wanted: 0 };
  private freeing = 0;

  private fight = { shots: 0, burst: 0, lastShot: -1, pauseUntil: 0, side: 0, crouch: false, head: false, nextClick: 0 };

  constructor(level: BotLevel, seat: SeatNo, seed: number) {
    this.spec = BOT[level];
    this.seat = seat;
    this.random = shotRandom(seed, 9, seat);
  }

  private between = (a: number, b: number): number => a + (b - a) * this.random();
  private chance = (p: number): boolean => this.random() < p;
  private gauss(): number {
    return Math.sqrt(-2 * Math.log(1 - this.random())) * Math.cos(2 * Math.PI * this.random());
  }

  /** Call once before every step of the simulation. */
  act(sim: Simulation): void {
    const mine = sim.players[this.seat];
    const foe = sim.players[1 - this.seat]!;
    const me = mine.state;
    this.tick = sim.tick;
    if (me.life !== this.life) this.reborn(me, unpackYaw(mine.yaw));
    const events = mine.events;
    mine.events = [];
    let buttons = 0;
    if (sim.match.phase === 'freeze') this.start(sim);
    if (sim.match.phase === 'live' && me.hp > 0) {
      const at: Vec3 = [me.x, me.y, me.z];
      const eye: Vec3 = [me.x, me.y + eyeHeight(me.crouch), me.z];
      this.hear(events, eye, me, [foe.state.x, foe.state.y, foe.state.z]);
      this.see(eye, foe.state);
      const left = sim.match.phaseEndTick - this.tick;
      if (isRevealed(sim.match.phase, left) && !this.aware && (!this.known || this.tick - this.known.tick > ticks(BOT_BODY.revealMs))) {
        this.known = { at: [foe.state.x, foe.state.y, foe.state.z], tick: this.tick };
      }
      this.wander();
      buttons = this.aware ? this.fighting(me, at, eye) : this.searching(me, at, eye, left);
    }
    mine.queue.push([{ seq: ++this.seq, buttons, yaw: packYaw(this.yaw), pitch: packPitch(this.pitch), viewTime: this.tick * 256 }]);
  }

  private reborn(me: PlayerState, yaw: number): void {
    this.life = me.life;
    Object.assign(this, { yaw, pitch: 0, sights: [], aware: false, known: null, pending: [], lookBack: null, plan: null, path: [], gaze: null });
    Object.assign(this, { drift: [0, 0], freeing: 0, lastContact: -10_000, dealt: 0 });
    this.stuck = { x: me.x, z: me.z, at: this.tick, wanted: 0 };
    this.fight = { ...this.fight, shots: 0, pauseUntil: 0, nextClick: 0 };
    this.visited = allSpots().map((p) => (flat(p, [me.x, me.y, me.z]) < 7 ? this.tick : this.tick - ticks(40_000)));
  }

  /** During the countdown it already knows its first way, like anybody who has played the map. */
  private start(sim: Simulation): void {
    if (this.plan) return;
    const me = sim.players[this.seat].state;
    const home = MAP.spawns[spawnIndex(this.seat === 0 ? 1 : 0, sim.match.round)];
    // First towards the middle, by any of the ways there.
    const middle = allSpots().filter((p) => Math.abs(p[0]) < 9 && flat(p, [home.x, 0, home.z]) > 9);
    this.go([me.x, me.y, me.z], middle[Math.floor(this.random() * middle.length)] ?? [0, 0, 4], false);
  }

  // ---- What it knows

  private see(eye: Vec3, foe: PlayerState): void {
    const at: Vec3 = [foe.x, foe.y, foe.z];
    const off = Math.abs(turnTo(this.yaw, yawTo(eye, at))) / RAD;
    const inView = foe.hp > 0 && (off < BOT_BODY.viewDeg / 2 || flat(eye, at) < 1);
    const parts = inView ? PARTS.filter((p) => clearView(eye, partOf(at, foe.crouch, p))) : [];
    if (parts.length > 0) {
      if (this.sights.length === 0) {
        // Quicker when it expects somebody, slower at the edge of its view.
        const alert = this.tick - this.lastContact < ticks(2500) || this.known !== null;
        const wait = this.spec.reactionMs * this.between(0.8, 1.3) * (alert ? 0.8 : 1.15) * (1 + off / 120);
        this.noticedAt = this.tick + ticks(wait);
      }
      this.sights.push({ tick: this.tick, at, vx: foe.vx, vz: foe.vz, crouch: foe.crouch, parts });
      if (this.sights.length > 30) this.sights.shift();
    }
    const last = this.sights.at(-1);
    if (!last) return;
    if (this.tick - last.tick > ticks(BOT_BODY.loseMs)) {
      if (this.aware) this.known = { at: [last.at[0] + last.vx * 0.3, last.at[1], last.at[2] + last.vz * 0.3], tick: this.tick };
      // A glimpse is enough to look again: somebody was there.
      else this.pending.push({ tick: Math.max(this.tick, this.noticedAt), at: last.at, turn: true });
      if (this.aware && this.plan?.kind !== 'cover') this.plan = null;
      this.aware = false;
      this.sights = [];
      return;
    }
    if (!this.aware && this.tick >= this.noticedAt && parts.length > 0) {
      this.aware = true;
      this.fight = { ...this.fight, shots: 0, pauseUntil: 0, nextClick: this.tick, side: this.chance(0.5) ? 1 : -1 };
      this.newBurst(flat(eye, at));
      const jump = off * this.spec.flickError * RAD;
      this.error.yaw += this.gauss() * jump;
      this.error.pitch += this.gauss() * jump * 0.4;
    }
    if (this.aware) {
      this.lastContact = this.tick;
      this.known = { at: last.at, tick: this.tick };
    }
  }

  private hear(events: readonly GameEvent[], eye: Vec3, me: PlayerState, foe: Vec3): void {
    const late = (): number => this.tick + ticks(this.spec.reactionMs * this.between(0.8, 1.4));
    for (const e of events) {
      // A shot is loud, so its place is easier to tell than that of a step.
      if (e.t === 'shot' && e.seat !== this.seat) this.pending.push({ tick: late(), at: this.guess(eye, foe, 0.7), turn: false });
      if (e.t === 'hit') this.dealt += e.damage;
      if (e.t === 'noise' && this.chance(this.spec.hearing)) this.pending.push({ tick: late(), at: this.guess(eye, [e.x, e.y, e.z], 1), turn: false });
      if (e.t === 'damaged') {
        // The red mark on a player's screen shows only the direction. How far away is a guess.
        const yaw = unpackYaw(e.fromYaw) + this.gauss() * 0.12;
        const far = this.between(6, 12);
        this.pending.push({ tick: late(), at: [clamp(me.x - Math.sin(yaw) * far, -17, 17), me.y, clamp(me.z - Math.cos(yaw) * far, -11, 11)], turn: true });
      }
    }
    const now = this.pending.filter((p) => p.tick <= this.tick);
    if (now.length > 0) this.pending = this.pending.filter((p) => p.tick > this.tick);
    for (const p of now) {
      if (this.aware) continue;
      this.lastContact = this.tick;
      const fresh = !this.known || this.tick - this.known.tick > ticks(1500) || flat(this.known.at, p.at) > 3;
      this.known = { at: p.at, tick: this.tick };
      if (p.turn) this.lookBack = { at: p.at, until: this.tick + ticks(1000) };
      if (fresh && this.plan?.kind !== 'cover') this.plan = null;
    }
  }

  private guess(ear: Vec3, at: Vec3, share: number): Vec3 {
    const off = flat(ear, at) * this.spec.hearError * share;
    return [clamp(at[0] + this.gauss() * off, -17.5, 17.5), at[1], clamp(at[2] + this.gauss() * off, -11.5, 11.5)];
  }

  // ---- Aiming

  /** The hand is never quite still. */
  private wander(): void {
    const k = 1 - Math.exp(-1 / ticks(this.spec.settleMs));
    const push = this.spec.aimErrorDeg * RAD * Math.sqrt(2 * k);
    this.error.yaw += -this.error.yaw * k + this.gauss() * push;
    this.error.pitch += -this.error.pitch * k + this.gauss() * push * 0.6;
  }

  /** Turns towards a point and returns the angle that is left. */
  private turn(eye: Vec3, to: Vec3, gain: number, extra = { yaw: 0, pitch: 0 }): number {
    const wantPitch = Math.atan2(to[1] - eye[1], Math.max(0.2, flat(eye, to))) + extra.pitch;
    const [dy, dp] = [turnTo(this.yaw, yawTo(eye, to) + extra.yaw), wantPitch - this.pitch];
    const most = (this.spec.turnDegPerS * RAD) / TICK_RATE;
    const size = Math.hypot(dy, dp);
    const share = size > 0 ? Math.min(gain, most / size) : 0;
    this.yaw += dy * share;
    this.pitch = clamp(this.pitch + dp * share, -1.4, 1.4);
    return size * (1 - share);
  }

  /** Where it believes the player is now, from a picture that is a little old. */
  private target(): Sight {
    const delay = ticks(this.spec.trackMs);
    const s = this.sights.findLast((v) => v.tick <= this.tick - delay) ?? this.sights[0]!;
    const ahead = Math.min(this.tick - s.tick, delay * 1.5) / TICK_RATE;
    return { ...s, at: [s.at[0] + s.vx * ahead, s.at[1], s.at[2] + s.vz * ahead] };
  }

  // ---- Fighting

  private newBurst(distance: number): void {
    const { burst, headShare, crouch } = this.spec;
    const n = burst[distance < 7 ? 0 : distance < 15 ? 1 : 2];
    this.fight.shots = 0;
    this.fight.burst = Math.max(1, Math.round(n * this.between(0.7, 1.4)));
    this.fight.head = this.chance(headShare);
    this.fight.crouch = distance > 5 && this.chance(crouch);
  }

  private fighting(me: PlayerState, at: Vec3, eye: Vec3): number {
    const { spec, fight } = this;
    const seen = this.target();
    const distance = Math.max(0.5, flat(eye, seen.at));
    const parts = this.sights.at(-1)!.parts;
    const want: Aim = fight.head && parts.includes('head') ? 'head' : parts.includes('chest') ? 'chest' : (parts[0] ?? 'chest');
    const kick = recoilOffset(me);
    const left = this.turn(eye, partOf(seen.at, seen.crouch, want), spec.turnGain, {
      yaw: this.error.yaw + kick.right * spec.recoilControl, pitch: this.error.pitch - kick.up * spec.recoilControl,
    });

    if (me.shotNumber !== fight.lastShot) {
      if (fight.lastShot >= 0) fight.shots++;
      fight.lastShot = me.shotNumber;
    }
    let buttons = 0;
    const reloading = me.action === ACTION.reload || (isGun(me.slot) && me.mags[me.slot] === 0);
    if (reloading && spec.clever) {
      if (me.slot === 0 && me.mags[1] > 0) return BTN.slot2 | this.dodge(me, at);
      if (this.plan?.kind !== 'cover') this.takeCover(at, seen.at);
      if (this.plan?.kind === 'cover') return this.follow(me, at) || this.dodge(me, at);
    }
    if (reloading) return this.dodge(me, at);
    if (this.plan?.kind === 'cover') this.plan = null;

    if (this.tick < fight.pauseUntil) return fight.side === 0 ? this.stop(me) : this.dodge(me, at);
    // Stop first: a running rifle hits nothing.
    buttons |= this.stop(me);
    if (fight.crouch) buttons |= BTN.crouch;
    const cone = coneOf(me) * distance;
    const onTarget = left < Math.atan(spec.triggerM / distance) + 0.004;
    const { auto } = WEAPONS[me.slot];
    const steady = distance < 3 || cone < spec.patienceM * (auto && fight.shots > 0 ? 2.5 : 1);
    if (me.action === ACTION.none && onTarget && steady && (auto || this.tick >= fight.nextClick)) {
      buttons |= BTN.fire;
      if (!auto) fight.nextClick = this.tick + ticks(spec.clickMs * this.between(0.8, 1.3));
    }
    if (fight.shots >= fight.burst) {
      fight.pauseUntil = this.tick + ticks(this.between(...spec.pauseMs));
      fight.side = this.chance(spec.strafe) ? (this.chance(0.65) ? -Math.sign(fight.side || 1) : Math.sign(fight.side || 1)) : 0;
      this.newBurst(distance);
    }
    return buttons;
  }

  /** Comes to a halt. Good players tap the opposite key, others just let go. */
  private stop(me: PlayerState): number {
    if (!this.spec.counterStrafe || Math.hypot(me.vx, me.vz) < 1.2) return 0;
    this.drift = [0, 0];
    return this.press(-me.vx, -me.vz);
  }

  private dodge(me: PlayerState, at: Vec3): number {
    const { fight } = this;
    const side = fight.side || (fight.side = this.chance(0.5) ? 1 : -1);
    const [rx, rz] = [Math.cos(this.yaw) * side, -Math.sin(this.yaw) * side];
    // Nothing is gained by running into a wall or falling off the platform.
    if (!walkable(at, [me.x + rx * 0.8, me.y, me.z + rz * 0.8])) {
      fight.side = -side;
      return 0;
    }
    return side > 0 ? BTN.right : BTN.left;
  }

  private takeCover(at: Vec3, foe: Vec3): void {
    const to = findCover(at, [foe[0], foe[1] + BODY.standEye, foe[2]]);
    if (!to) return;
    this.plan = { kind: 'cover', to };
    this.path = findPath(at, to) ?? [];
  }

  // ---- Looking for the player

  private go(from: Vec3, to: Vec3, hunting: boolean): void {
    this.path = findPath(from, to) ?? [];
    this.plan = { kind: 'go', to, hunting, quiet: hunting && this.chance(this.spec.sneak) };
    this.gaze = null;
  }

  private searching(me: PlayerState, at: Vec3, eye: Vec3, ticksLeft: number): number {
    const calm = this.tick - this.lastContact > ticks(BOT_BODY.calmMs);
    const known = this.known && this.tick - this.known.tick < ticks(this.spec.memoryMs) ? this.known : null;
    allSpots().forEach((p, i) => {
      if ((this.tick + i) % 20 === 0 && flat(at, p) < 9 && clearView(eye, [p[0], p[1] + 1, p[2]])) this.visited[i] = this.tick;
    });

    if (!this.plan) this.decide(me, at, eye, known, ticksLeft);
    const plan = this.plan!;
    let buttons = this.handle(me, calm);
    if (plan.kind === 'hold') {
      if (this.sights.length === 0) this.look(eye, plan.watch);
      if (this.tick >= plan.until) {
        this.plan = null;
        if (known) this.go(at, known.at, true);
      }
      return buttons;
    }
    // A moving player leaves the place where they were heard.
    if (plan.kind === 'go' && plan.hunting && known && flat(plan.to, known.at) > 2.5) this.go(at, known.at, true);
    const step = this.follow(me, at);
    if (step === 0 && this.path.length === 0) {
      if (plan.kind === 'go' && plan.hunting) this.known = null;
      if (plan.kind !== 'cover' || me.action !== ACTION.reload) this.plan = null;
    }
    buttons |= step;
    if (plan.kind === 'go' && plan.quiet && known && flat(at, known.at) < 9) buttons |= BTN.walk;
    if ((this.tick + this.seat) % 6 === 0 || !this.gaze) this.gaze = this.corner(eye, this.path) ?? this.gaze;
    // Something in view that it has not made out yet keeps its eyes where they are.
    if (this.gaze && this.sights.length === 0) this.look(eye, this.gaze);
    return buttons;
  }

  private decide(me: PlayerState, at: Vec3, eye: Vec3, known: { at: Vec3 } | null, ticksLeft: number): void {
    const { spec } = this;
    // Ahead on damage and little time left: the other one has to come.
    const ahead = spec.clever && ticksLeft < ticks(14_000) && this.dealt > 100 - me.hp;
    if (known) {
      const watch = this.corner(eye, findPath(at, known.at) ?? []) ?? known.at;
      // Waiting is only worth it with something to see.
      const open = flat(eye, watch) > 3 && clearView(eye, [watch[0], watch[1], watch[2]]);
      if (open && (ahead || !this.chance(spec.push))) {
        this.plan = { kind: 'hold', until: this.tick + ticks(ahead ? 14_000 : this.between(...BOT_BODY.holdMs)), watch };
        return;
      }
      this.go(at, known.at, true);
      return;
    }
    // The place it has not looked at for the longest time, but not one at the other end of the map.
    let best = 0;
    let most = -Infinity;
    allSpots().forEach((p, i) => {
      const score = Math.min(40, (this.tick - this.visited[i]!) / TICK_RATE) * 0.3 - flat(at, p) * 0.25 + this.between(0, 4);
      if (flat(at, p) > 2 && score > most) [most, best] = [score, i];
    });
    this.visited[best] = this.tick;
    this.go(at, allSpots()[best]!, false);
  }

  /** Reloading and changing guns, when there is time for it. */
  private handle(me: PlayerState, calm: boolean): number {
    if (!calm || me.action !== ACTION.none) return 0;
    if (me.slot === 1 && me.mags[0] + me.spare[0] > 0) return BTN.slot1;
    const { slot } = me;
    if (!isGun(slot)) return BTN.slot1 | BTN.slot2;
    return me.spare[slot] > 0 && me.mags[slot] < WEAPONS[slot].magazine * BOT_BODY.reloadShare ? BTN.reload : 0;
  }

  /** The furthest point of the way that can be seen: whoever comes will appear there. */
  private corner(eye: Vec3, path: readonly Vec3[]): Vec3 | null {
    let out: Vec3 | null = null;
    for (const [i, p] of path.entries()) {
      const head: Vec3 = [p[0], p[1] + 1.5, p[2]];
      const near = flat(eye, head) < 2.5;
      if (i > 0 && !near && out && !clearView(eye, head)) break;
      if (!near || i === path.length - 1) out = head;
    }
    return out;
  }

  private look(eye: Vec3, to: Vec3): void {
    const back = this.lookBack && this.tick < this.lookBack.until ? this.lookBack.at : null;
    const target: Vec3 = back ? [back[0], back[1] + 1.4, back[2]] : to;
    if (flat(eye, target) > 0.6) this.turn(eye, target, back ? this.spec.turnGain : Math.min(0.13, this.spec.turnGain));
  }

  // ---- Walking

  /** Buttons for the next step along the path. 0 on arrival. */
  private follow(me: PlayerState, at: Vec3): number {
    while (this.path[0] && flat(at, this.path[0]) < 0.35) this.path.shift();
    if (this.path[1] && this.tick % 5 === 0 && walkable(at, this.path[1])) this.path.shift();
    const next = this.path[0];
    if (!next) return 0;
    const [dx, dz] = [next[0] - at[0], next[2] - at[2]];
    if (this.tick < this.freeing) return this.press(-dz, dx) | (this.tick % 20 === 0 ? BTN.jump : 0);
    if (this.tick - this.stuck.at > 40) {
      if (Math.hypot(me.x - this.stuck.x, me.z - this.stuck.z) < 0.3 && this.stuck.wanted > 30) {
        this.freeing = this.tick + 20;
        this.path = findPath(at, this.path.at(-1)!) ?? [];
      }
      this.stuck = { x: me.x, z: me.z, at: this.tick, wanted: 0 };
    }
    this.stuck.wanted++;
    return this.press(dx, dz);
  }

  /** The keys that move in a direction. What eight directions cannot express is made up for in the next step. */
  private press(dx: number, dz: number): number {
    const size = Math.hypot(dx, dz);
    if (size < 1e-6) return 0;
    const x = dx / size + this.drift[0];
    const z = dz / size + this.drift[1];
    const [sin, cos] = [Math.sin(this.yaw), Math.cos(this.yaw)];
    const eighth = Math.round(Math.atan2(cos * x - sin * z, -sin * x - cos * z) / (Math.PI / 4));
    const turn = (eighth * Math.PI) / 4;
    const [f, r] = [Math.cos(turn), Math.sin(turn)];
    const [gx, gz] = [-sin * f + cos * r, -cos * f - sin * r];
    this.drift = [clamp(x - gx, -0.7, 0.7), clamp(z - gz, -0.7, 0.7)];
    return (f > 0.3 ? BTN.forward : f < -0.3 ? BTN.back : 0) | (r > 0.3 ? BTN.right : r < -0.3 ? BTN.left : 0);
  }
}
