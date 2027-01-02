import { taskFor, taskTicks } from '../../shared/bomb.ts';
import {
  BODY, BOT, BOT_BODY, FLASHBANG, GRENADE, HEAVY, isGun, isThrown, PISTOL, pouchOf, SNIPER, TEAM_BOT, teamOf, TICK_RATE, WEAPONS,
  type BotLevel, type BotSpec, type Team, type ThrownSlot,
} from '../../shared/config.ts';
import { flightOf, landing, startOf, stepFlight } from '../../shared/grenade.ts';
import type { GameMap, Rect, Vec3 } from '../../shared/map.ts';
import { clamp, lerp, packPitch, packYaw, unpackYaw } from '../../shared/math.ts';
import { BTN, eyeHeight } from '../../shared/movement.ts';
import { navOf, type Nav } from '../../shared/nav.ts';
import type { PlayerState } from '../../shared/player.ts';
import type { GameEvent } from '../../shared/protocol.ts';
import { shotRandom } from '../../shared/rng.ts';
import { gunOf, thrownOf, wishes } from '../../shared/shop.ts';
import { ACTION, ammoOf, coneOf, fuseTicks, isBurning, recoilOffset, throwFrom } from '../../shared/weapons.ts';
import type { Simulation } from '../simulation.ts';
import { flat } from './sites.ts';
import { squadOf, type Order } from './squad.ts';

const RAD = Math.PI / 180;
const ticks = (ms: number): number => Math.round((ms / 1000) * TICK_RATE);
/** The shortest way round from one angle to another. */
const turnTo = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const yawTo = (from: Vec3, to: Vec3): number => Math.atan2(from[0] - to[0], from[2] - to[2]);

const PARTS = ['head', 'chest', 'legs'] as const;
type Aim = (typeof PARTS)[number];
/** Heights to look for and to aim at: standing, crouched. */
const HEIGHT: Record<Aim, readonly [number, number]> = { head: [1.68, 1.22], chest: [1.33, 0.9], legs: [0.6, 0.42] };
const partOf = (at: Vec3, crouch: number, part: Aim): Vec3 =>
  [at[0], at[1] + lerp(HEIGHT[part][0], HEIGHT[part][1], crouch / BODY.crouchTicks), at[2]];

/** One look at an enemy. */
interface Sight {
  tick: number;
  at: Vec3;
  vx: number;
  vz: number;
  crouch: number;
  parts: readonly Aim[];
}

/** What it has seen of one enemy lately. */
interface Track {
  /** Oldest first. Empty while out of view. */
  sights: Sight[];
  noticedAt: number;
  aware: boolean;
}

type Plan =
  | { kind: 'go'; to: Vec3; quiet: boolean; hunting: boolean }
  /** Stands still and watches a corner. */
  | { kind: 'hold'; until: number; watch: Vec3 }
  | { kind: 'cover'; to: Vec3 };

/** What it is about to throw, and which way. */
interface Toss {
  slot: ThrownSlot;
  yaw: number;
  pitch: number;
  /** It lets go when the fuse has burnt down to this. */
  letGoAt: number;
  /** It gives up after this. */
  until: number;
}
/** How high it tries to throw, in degrees. */
const LOFTS = [-8, 0, 8, 16, 25, 35, 46] as const;

/**
 * Plays one seat by pressing the same buttons as a player, once per step. What it knows about
 * enemies comes only from see() and hear(): walls hide them, it looks one way at a time, and it
 * reacts late. Its squad tells it where to be, and never whom to shoot. The server then treats its
 * commands like anybody else's.
 */
export class Bot {
  readonly spec: BotSpec;
  private readonly seat: number;
  private readonly team: Team;
  private nav!: Nav;
  private bounds!: Rect;
  private readonly random: () => number;
  private seq = 0;
  private tick = 0;
  private life = -1;

  private yaw = 0;
  private pitch = 0;
  private error = { yaw: 0, pitch: 0 };

  private readonly tracks = new Map<number, Track>();
  /** The enemy it is dealing with. */
  private foe: number | null = null;
  /** Where an enemy probably is. */
  private known: { at: Vec3; tick: number } | null = null;
  /** Things that happened but are not noticed yet. */
  private pending: { tick: number; at: Vec3; turn: boolean }[] = [];
  private lookBack: { at: Vec3; until: number } | null = null;
  private lastContact = -10_000;
  private order: Order | null = null;
  /** It thinks before it does what the squad wants. */
  private orderAt = 0;
  private watching = { index: 0, until: 0 };

  private plan: Plan | null = null;
  private path: Vec3[] = [];
  private gaze: Vec3 | null = null;
  /** Rounding left over from walking in only eight directions. */
  private drift: [number, number] = [0, 0];
  private stuck = { x: 0, z: 0, at: 0, wanted: 0 };
  private freeing = 0;
  /** When it goes shopping, and how it feels about expensive guns today. */
  private shopping = { at: 0, luck: 0 };

  private toss: Toss | null = null;
  /** When it thinks about throwing again, and whether it has thrown something ahead of itself in this round. */
  private tossAt = 0;
  private opened = false;
  /** A grenade that will go off close by. */
  private danger: { at: Vec3; from: number; until: number } | null = null;
  private blindUntil = 0;

  private fight = { shots: 0, burst: 0, lastShot: -1, pauseUntil: 0, side: 0, crouch: false, head: false, nextClick: 0 };

  constructor(level: BotLevel, seat: number, seed: number) {
    this.spec = BOT[level];
    this.seat = seat;
    this.team = teamOf(seat)!;
    this.random = shotRandom(seed, 9, seat);
  }

  private between = (a: number, b: number): number => a + (b - a) * this.random();
  private chance = (p: number): boolean => this.random() < p;
  private gauss(): number {
    return Math.sqrt(-2 * Math.log(1 - this.random())) * Math.cos(2 * Math.PI * this.random());
  }

  /** Call once before every step of the simulation. */
  act(sim: Simulation): void {
    const mine = sim.players[this.seat]!;
    const me = mine.state;
    this.tick = sim.tick;
    this.nav = navOf(sim.map);
    this.bounds = sim.map.bounds;
    if (me.life !== this.life) this.reborn(me, unpackYaw(mine.yaw));
    const events = mine.events;
    mine.events = [];
    let buttons = 0;
    const { phase } = sim.match;
    if (phase === 'freeze' || phase === 'live') {
      squadOf(sim, this.team).think(sim);
      this.obey(squadOf(sim, this.team).orderFor(this.seat));
    }
    if (phase === 'freeze' && this.tick >= this.shopping.at) this.shop(sim);
    // Once the round is decided its job is done, and it only looks for a fight.
    if (phase === 'roundEnd') this.order = null;
    if (phase !== 'freeze' && me.hp > 0) {
      const at: Vec3 = [me.x, me.y, me.z];
      const eye: Vec3 = [me.x, me.y + eyeHeight(me.crouch), me.z];
      this.hear(events, eye, me);
      this.beware(events, sim.map, at);
      if (this.tick >= this.blindUntil) this.see(sim, eye);
      this.wander();
      const work = this.atBomb(sim, me, at, eye);
      buttons = work ?? this.flee(me, at) ?? (this.tick < this.blindUntil ? this.dodge(me, at) : this.target ? this.fighting(me, at, eye)
        : this.throwing(me, at, eye, sim) ?? this.searching(me, at, eye, sim));
    }
    mine.queue.push([{ seq: ++this.seq, buttons, yaw: packYaw(this.yaw), pitch: packPitch(this.pitch), viewTime: this.tick * 256 }]);
  }

  private reborn(me: PlayerState, yaw: number): void {
    this.life = me.life;
    this.tracks.clear();
    Object.assign(this, { yaw, pitch: 0, foe: null, known: null, pending: [], lookBack: null, plan: null, path: [], gaze: null, order: null });
    Object.assign(this, { drift: [0, 0], freeing: 0, lastContact: -10_000, toss: null, tossAt: 0, opened: false, danger: null, blindUntil: 0 });
    this.stuck = { x: me.x, z: me.z, at: this.tick, wanted: 0 };
    this.fight = { ...this.fight, shots: 0, pauseUntil: 0, nextClick: 0 };
    this.shopping = { at: this.tick + ticks(this.between(500, 2600)), luck: this.random() };
  }

  /** Buys the first thing on its list that it can pay for, then looks again. */
  private shop(sim: Simulation): void {
    const { money, state } = sim.players[this.seat]!;
    const list = wishes(money, this.shopping.luck).filter((g) => {
      const thrown = thrownOf(g);
      if (thrown === null) return state.primary === null || gunOf(g) === null;
      const has = state.pouch[pouchOf(thrown)];
      return has < BOT_BODY.pouch[pouchOf(thrown)] && (thrown !== GRENADE || has === 0 || money >= BOT_BODY.richAt);
    });
    this.shopping.at = list.some((g) => sim.buy(this.seat, g)) ? this.tick + ticks(400) : Infinity;
  }

  /** Takes on a new order after a moment of thought, and drops what it was doing for the old one. */
  private obey(order: Order | null): void {
    const old = this.order;
    this.order = order;
    if (!order) return;
    const same = old && flat(old.to, order.to) < 0.8 && old.task === order.task;
    if (same) return;
    this.watching = { index: 0, until: 0 };
    this.orderAt = this.tick + ticks(order.urgent ? this.spec.reactionMs : this.between(150, 1100));
    if (this.plan?.kind === 'go' && !this.plan.hunting) this.plan = null;
    if (this.plan?.kind === 'hold') this.plan.until = Math.min(this.plan.until, this.orderAt);
  }

  // ---- The bomb

  /** Plants or defuses when it stands in the right place. Null when there is nothing to do or a fight comes first. */
  private atBomb(sim: Simulation, me: PlayerState, at: Vec3, eye: Vec3): number | null {
    const { order } = this;
    if (!order?.task) return null;
    const task = taskFor(sim.stage(), me, this.seat);
    if (task !== order.task) return null;
    const close = flat(at, order.to) < (task === 'plant' ? 0.7 : 1.1);
    if (!close && !(task === 'plant' && order.urgent)) return null;
    const share = me.use / taskTicks(task);
    // Being shot at: go on only when it is nearly done, or when there is no time for anything else.
    if (this.target && !order.urgent && share < this.spec.commit) return null;
    if (this.known && me.use === 0 && !order.urgent && this.tick - this.known.tick < ticks(1500)) return null;
    const watch = order.watch[0];
    if (watch && this.sightless) this.look(eye, watch);
    this.path = [];
    return BTN.use | BTN.crouch;
  }

  // ---- What it knows

  private get target(): Track | null {
    const t = this.foe === null ? undefined : this.tracks.get(this.foe);
    return t?.aware ? t : null;
  }

  /** Nothing in view that it has not made out yet. */
  private get sightless(): boolean {
    return [...this.tracks.values()].every((t) => t.sights.length === 0);
  }

  private see(sim: Simulation, eye: Vec3): void {
    for (const s of sim.seats) {
      if (teamOf(s) === this.team) continue;
      let t = this.tracks.get(s);
      if (!t) this.tracks.set(s, (t = { sights: [], noticedAt: 0, aware: false }));
      // Whoever it is not looking at yet is checked every second step only.
      if (s === this.foe || t.sights.length > 0 || (this.tick + s + this.seat) % 2 === 0) this.track(t, s, eye, sim.players[s]!.state);
    }
    const now = this.target;
    const others = [...this.tracks].filter(([, t]) => t.aware && t.sights.length > 0);
    if (others.length === 0) {
      if (!now) this.foe = null;
      return;
    }
    // It finishes with one before the next, unless another one is much closer.
    const far = ([, t]: [number, Track]): number => flat(eye, t.sights.at(-1)!.at);
    const best = others.reduce((a, b) => (far(b) < far(a) ? b : a));
    if (!now || (best[0] !== this.foe && far(best) < far([this.foe!, now]) * 0.5)) this.engage(best[0], eye);
    this.lastContact = this.tick;
    this.known = { at: this.target!.sights.at(-1)!.at, tick: this.tick };
  }

  private engage(seat: number, eye: Vec3): void {
    this.foe = seat;
    const { at } = this.tracks.get(seat)!.sights.at(-1)!;
    this.fight = { ...this.fight, shots: 0, pauseUntil: 0, nextClick: this.tick, side: this.chance(0.5) ? 1 : -1 };
    this.newBurst(flat(eye, at));
    const jump = Math.abs(turnTo(this.yaw, yawTo(eye, at))) * this.spec.flickError;
    this.error.yaw += this.gauss() * jump;
    this.error.pitch += this.gauss() * jump * 0.4;
  }

  private track(t: Track, seat: number, eye: Vec3, foe: PlayerState): void {
    const at: Vec3 = [foe.x, foe.y, foe.z];
    const off = Math.abs(turnTo(this.yaw, yawTo(eye, at))) / RAD;
    const inView = foe.hp > 0 && (off < BOT_BODY.viewDeg / 2 || flat(eye, at) < 1);
    const parts = inView ? PARTS.filter((p) => this.nav.clearView(eye, partOf(at, foe.crouch, p))) : [];
    if (parts.length > 0) {
      if (t.sights.length === 0) {
        // Quicker when it expects somebody, slower at the edge of its view.
        const alert = this.tick - this.lastContact < ticks(2500) || this.known !== null;
        const wait = this.spec.reactionMs * this.between(0.8, 1.3) * (alert ? 0.8 : 1.15) * (1 + off / 120);
        t.noticedAt = this.tick + ticks(wait);
      }
      t.sights.push({ tick: this.tick, at, vx: foe.vx, vz: foe.vz, crouch: foe.crouch, parts });
      if (t.sights.length > 30) t.sights.shift();
    }
    const last = t.sights.at(-1);
    if (!last) return;
    if (this.tick - last.tick > ticks(BOT_BODY.loseMs) || foe.hp <= 0) {
      if (foe.hp <= 0) {
        // It sees them fall, so there is nobody left to look for there.
        if (this.known && flat(this.known.at, last.at) < 3) this.known = null;
        this.pending = this.pending.filter((p) => flat(p.at, last.at) > 3);
      } else if (t.aware) this.known = { at: [last.at[0] + last.vx * 0.3, last.at[1], last.at[2] + last.vz * 0.3], tick: this.tick };
      // A glimpse is enough to look again: somebody was there.
      else this.pending.push({ tick: Math.max(this.tick, t.noticedAt), at: last.at, turn: true });
      if (t.aware && seat === this.foe && this.plan?.kind !== 'cover') this.plan = null;
      if (seat === this.foe) this.foe = null;
      t.aware = false;
      t.sights = [];
      return;
    }
    if (!t.aware && this.tick >= t.noticedAt && parts.length > 0) t.aware = true;
  }

  private hear(events: readonly GameEvent[], eye: Vec3, me: PlayerState): void {
    const late = (): number => this.tick + ticks(this.spec.reactionMs * this.between(0.8, 1.4));
    for (const e of events) {
      if (e.t === 'shot' && teamOf(e.seat) !== this.team) {
        // A shot is loud, so its place is easier to tell than that of a step. Far away it is somebody else's fight.
        if (flat(eye, e.from) < BOT_BODY.shotRangeM) this.pending.push({ tick: late(), at: this.guess(eye, e.from, 0.7), turn: false });
      }
      const hands = e.t === 'noise' && (e.noise === 'bomb' || e.noise === 'defuse');
      if (e.t === 'noise' && teamOf(e.seat) !== this.team && this.chance(this.spec.hearing)) this.pending.push({ tick: late(), at: this.guess(eye, [e.x, e.y, e.z], hands ? 0.4 : 1), turn: hands });
      if (e.t === 'damaged') {
        // The red mark on a player's screen shows only the direction. How far away is a guess.
        const yaw = unpackYaw(e.fromYaw) + this.gauss() * 0.12;
        const far = this.between(6, 12);
        this.pending.push({ tick: late(), at: this.inside([me.x - Math.sin(yaw) * far, me.y, me.z - Math.cos(yaw) * far]), turn: true });
      }
    }
    const now = this.pending.filter((p) => p.tick <= this.tick);
    if (now.length > 0) this.pending = this.pending.filter((p) => p.tick > this.tick);
    for (const p of now) {
      if (this.target) continue;
      this.lastContact = this.tick;
      const fresh = !this.known || this.tick - this.known.tick > ticks(1500) || flat(this.known.at, p.at) > 3;
      this.known = { at: p.at, tick: this.tick };
      if (p.turn) this.lookBack = { at: p.at, until: this.tick + ticks(1000) };
      if (fresh && this.plan?.kind !== 'cover') this.plan = null;
    }
  }

  /** What flies through the air, and a flash in its eyes. */
  private beware(events: readonly GameEvent[], map: GameMap, at: Vec3): void {
    for (const e of events) {
      if (e.t === 'blinded') {
        const until = this.tick + ticks(e.ms * BOT_BODY.blindShare);
        if (until <= this.blindUntil) continue;
        this.blindUntil = until;
        // It has lost sight of everybody. Where they were it still knows.
        for (const t of this.tracks.values()) Object.assign(t, { sights: [], aware: false });
        this.foe = null;
        this.toss = null;
      }
      if (e.t !== 'thrown') continue;
      const spot = landing(map, flightOf(e.slot, e.at, e.vel, e.left));
      const own = teamOf(e.seat) === this.team;
      const late = own ? 0 : ticks(this.spec.reactionMs * this.between(0.6, 1));
      if (late >= e.left || (!own && !this.chance(this.spec.hearing))) continue;
      if (e.slot === FLASHBANG) {
        // Turns its back, if it is clever enough to think of that.
        if (this.chance(own ? 0.9 : this.spec.throws)) this.lookBack = { at: [2 * at[0] - spot[0], at[1], 2 * at[2] - spot[2]], until: this.tick + e.left + 4 };
      } else if ((!own || e.seat === this.seat) && flat(at, spot) < BOT_BODY.fleeM) this.danger = { at: spot, from: this.tick + late, until: this.tick + e.left + 6 };
    }
  }

  private guess(ear: Vec3, at: Vec3, share: number): Vec3 {
    const off = flat(ear, at) * this.spec.hearError * share;
    return this.inside([at[0] + this.gauss() * off, at[1], at[2] + this.gauss() * off]);
  }

  private inside([x, y, z]: Vec3): Vec3 {
    const [west, north, east, south] = this.bounds;
    return [clamp(x, west + 1, east - 1), y, clamp(z, north + 1, south - 1)];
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

  /** Where it believes the enemy is now, from a picture that is a little old. */
  private picture({ sights }: Track): Sight {
    const delay = ticks(this.spec.trackMs);
    const s = sights.findLast((v) => v.tick <= this.tick - delay) ?? sights[0]!;
    const ahead = Math.min(this.tick - s.tick, delay * 1.5) / TICK_RATE;
    return { ...s, at: [s.at[0] + s.vx * ahead, s.at[1], s.at[2] + s.vz * ahead] };
  }

  // ---- Fighting

  /** The weapon in its hand, for how it shoots. */
  private gun = 0;

  private newBurst(distance: number): void {
    const { burst, headShare, crouch } = this.spec;
    const { gun } = this;
    // One shot of the sniper is enough, and nobody saves the rounds of a machine gun.
    const n = gun === SNIPER ? 1 : burst[distance < 7 ? 0 : distance < 15 ? 1 : 2] * (gun === HEAVY ? 2.2 : 1);
    this.fight.shots = 0;
    this.fight.burst = Math.max(1, Math.round(n * this.between(0.7, 1.4)));
    this.fight.head = this.chance(headShare);
    this.fight.crouch = distance > 5 && this.chance(crouch);
  }

  private fighting(me: PlayerState, at: Vec3, eye: Vec3): number {
    const { spec, fight } = this;
    this.toss = null;
    // Nobody fights with a grenade in the hand.
    if (isThrown(me.slot)) return isBurning(me) ? this.dodge(me, at) : this.takeGun(me) | this.dodge(me, at);
    this.gun = me.slot;
    const track = this.target!;
    const seen = this.picture(track);
    const distance = Math.max(0.5, flat(eye, seen.at));
    const { parts } = track.sights.at(-1)!;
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
    const reloading = me.action === ACTION.reload || (isGun(me.slot) && ammoOf(me, me.slot).mag === 0);
    if (reloading && spec.clever) {
      if (me.slot === me.primary && me.mags[1] > 0) return BTN.slot2 | this.dodge(me, at);
      if (this.plan?.kind !== 'cover') this.takeCover(at, seen.at);
      if (this.plan?.kind === 'cover') return this.follow(me, at) || this.dodge(me, at);
    }
    if (reloading) return this.dodge(me, at);
    if (this.plan?.kind === 'cover') this.plan = null;

    if (this.tick < fight.pauseUntil) return fight.side === 0 ? this.stop(me) : this.dodge(me, at);
    // Stop first: a running rifle hits nothing.
    buttons |= this.stop(me);
    if (fight.crouch) buttons |= BTN.crouch;
    // Without its scope a sniper hits nobody who is not right in front of it.
    if (WEAPONS[me.slot].scope && distance > 2.5) buttons |= BTN.aim;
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

  // ---- Grenades

  /** Away from a grenade: behind something, or simply far away. Null when there is none, or when an enemy is the greater danger. */
  private flee(me: PlayerState, at: Vec3): number | null {
    const { danger } = this;
    if (!danger || this.tick < danger.from) return null;
    if (this.tick > danger.until) {
      this.danger = null;
      if (this.plan?.kind === 'cover') this.plan = null;
      return null;
    }
    if (this.target && flat(at, danger.at) > 3.5) return null;
    if (this.plan?.kind !== 'cover' && !this.takeCover(at, danger.at, 0.1)) return this.press(at[0] - danger.at[0], at[2] - danger.at[2]);
    const step = this.follow(me, at);
    return step & BTN.forward ? step | BTN.sprint : step;
  }

  /** Has an idea now and then: a grenade for somebody it knows about, or something ahead of it before it goes in. */
  private plot(me: PlayerState, at: Vec3, eye: Vec3, sim: Simulation): void {
    if (this.tick < this.tossAt || me.action !== ACTION.none || this.order?.urgent) return;
    this.tossAt = this.tick + ticks(this.between(...BOT_BODY.throwThinkMs));
    const has = (slot: ThrownSlot): boolean => me.pouch[pouchOf(slot)] > 0;
    if (!has(GRENADE) && !has(FLASHBANG)) return;
    const [near, far] = BOT_BODY.throwM;
    const reach = (p: Vec3): boolean => flat(at, p) > near && flat(at, p) < far;
    const known = this.known && this.tick - this.known.tick < ticks(BOT_BODY.throwMemoryMs) && reach(this.known.at) ? this.known.at : null;
    const { order } = this;
    const entry = !this.opened && order && (!sim.classic || this.team === sim.attackers) && sim.match.bomb.state !== 'planted' && reach(order.to) && flat(at, order.to) < 19 ? order.to : null;
    const to = known ?? entry;
    if (!to) return;
    if (!known) this.opened = true;
    if (!this.chance(this.spec.throws)) {
      this.tossAt += ticks(3000);
      return;
    }
    const slot = has(GRENADE) && (known !== null || !has(FLASHBANG) || this.chance(0.4)) ? GRENADE : has(FLASHBANG) ? FLASHBANG : GRENADE;
    this.toss = this.aimThrow(sim.map, slot, at, eye, to) ?? this.roundCorner(sim.map, slot, at, eye, to);
  }

  /** Whoever stands behind a corner is reached by what lands at the corner. */
  private roundCorner(map: GameMap, slot: ThrownSlot, at: Vec3, eye: Vec3, to: Vec3): Toss | null {
    const corner = this.corner(eye, this.nav.findPath(at, to) ?? []);
    if (!corner || flat(corner, to) > (slot === GRENADE ? 5 : 11) || flat(corner, at) < BOT_BODY.throwM[0]) return null;
    return this.aimThrow(map, slot, at, eye, [corner[0], corner[1] - 1.5, corner[2]]);
  }

  /** Tries some heights and takes the one that ends closest. Null when none of them comes close, or when it would hurt itself. */
  private aimThrow(map: GameMap, slot: ThrownSlot, at: Vec3, eye: Vec3, to: Vec3): Toss | null {
    const yaw = yawTo(eye, to);
    let best: { off: number; pitch: number } | null = null;
    for (const loft of LOFTS) {
      const pitch = loft * RAD;
      const { dir, vel } = throwFrom({ vx: 0, vz: 0 }, yaw, pitch, false);
      const end = landing(map, startOf(map, { slot, origin: eye, dir, vel, left: fuseTicks(slot) }));
      if (flat(end, at) < BOT_BODY.fleeM) continue;
      const off = flat(end, to) + Math.abs(end[1] - to[1]);
      if (!best || off < best.off) best = { off, pitch };
    }
    if (!best || best.off > BOT_BODY.throwOffM[pouchOf(slot)]) return null;
    const wrong = this.spec.throwErrorDeg * RAD;
    // Good players hold it until it goes off soon after it lands.
    const { dir, vel } = throwFrom({ vx: 0, vz: 0 }, yaw, best.pitch, false);
    const f = startOf(map, { slot, origin: eye, dir, vel, left: fuseTicks(slot) });
    while (f.left > 0 && !f.still) stepFlight(map, f);
    const spare = this.spec.clever ? Math.max(0, f.left - ticks(BOT_BODY.throwSpareMs)) : 0;
    return { slot, letGoAt: fuseTicks(slot) - Math.round(spare), yaw: yaw + this.gauss() * wrong, pitch: best.pitch + this.gauss() * wrong * 0.5, until: this.tick + ticks(2600) + spare };
  }

  /** Takes it out, stands still, pulls the pin and lets go. Null when it has nothing to throw. */
  private throwing(me: PlayerState, at: Vec3, eye: Vec3, sim: Simulation): number | null {
    if (!this.toss) this.plot(me, at, eye, sim);
    const { toss } = this;
    if (!toss) return null;
    if (this.tick > toss.until || me.pouch[pouchOf(toss.slot)] === 0) {
      this.toss = null;
      return null;
    }
    const flatly = Math.cos(toss.pitch) * 10;
    const left = this.turn(eye, [eye[0] - Math.sin(toss.yaw) * flatly, eye[1] + Math.sin(toss.pitch) * 10, eye[2] - Math.cos(toss.yaw) * flatly], this.spec.turnGain);
    if (me.slot !== toss.slot) return (toss.slot === GRENADE ? BTN.slot4 : BTN.slot5) | this.stop(me);
    if (isBurning(me) && me.actionTicks <= toss.letGoAt && left < 0.03 && Math.hypot(me.vx, me.vz) < 0.8) {
      this.toss = null;
      // Then it waits: nobody runs into their own grenade.
      const ahead: Vec3 = [eye[0] - Math.sin(toss.yaw) * 6, eye[1], eye[2] - Math.cos(toss.yaw) * 6];
      this.plan = { kind: 'hold', until: this.tick + me.actionTicks + 6, watch: ahead };
      this.path = [];
      return 0;
    }
    return BTN.fire | this.stop(me);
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
    if (!this.nav.walkable(at, [me.x + rx * 0.8, me.y, me.z + rz * 0.8])) {
      fight.side = -side;
      return 0;
    }
    return side > 0 ? BTN.right : BTN.left;
  }

  /** up: how high above the floor the danger is. */
  private takeCover(at: Vec3, foe: Vec3, up: number = BODY.standEye): boolean {
    const to = this.nav.findCover(at, [foe[0], foe[1] + up, foe[2]]);
    if (!to) return false;
    this.plan = { kind: 'cover', to };
    this.path = this.nav.findPath(at, to) ?? [];
    return true;
  }

  // ---- Going where the squad wants it, and looking for enemies

  private go(from: Vec3, to: Vec3, hunting: boolean): void {
    this.path = this.nav.findPath(from, to) ?? [];
    this.plan = { kind: 'go', to, hunting, quiet: hunting && this.chance(this.spec.sneak) };
    this.gaze = null;
  }

  private searching(me: PlayerState, at: Vec3, eye: Vec3, sim: Simulation): number {
    const calm = this.tick - this.lastContact > ticks(BOT_BODY.calmMs);
    const known = this.known && this.tick - this.known.tick < ticks(this.spec.memoryMs) ? this.known : null;
    if (!this.plan && !(me.primary === null && !known && this.fetchGun(sim, at))) this.decide(at, eye, known);
    const { plan } = this;
    let buttons = this.handle(me, calm);
    if (!plan) return buttons;
    if (plan.kind === 'hold') {
      if (this.sightless) this.look(eye, plan.watch);
      if (this.tick >= plan.until) this.plan = null;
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
    // On the way through quiet places it runs as fast as it can, as players do.
    else if (plan.kind === 'go' && !plan.hunting && !known && calm && step & BTN.forward && flat(at, plan.to) > 5) buttons |= BTN.sprint;
    if ((this.tick + this.seat) % 6 === 0 || !this.gaze) this.gaze = this.corner(eye, this.path) ?? this.gaze;
    // Something in view that it has not made out yet keeps its eyes where they are.
    if (this.gaze && this.sightless) this.look(eye, this.gaze);
    return buttons;
  }

  /** Somebody with a pistol takes a gun that lies close by. */
  private fetchGun(sim: Simulation, at: Vec3): boolean {
    if (this.order?.urgent || this.order?.task) return false;
    const spots = sim.items.map((i): Vec3 => [i.x, i.y, i.z]).filter((p) => flat(at, p) < 9 && this.nav.walk(at, p) < 13);
    if (spots.length === 0) return false;
    this.go(at, spots.reduce((a, b) => (flat(at, b) < flat(at, a) ? b : a)), false);
    return true;
  }

  private decide(at: Vec3, eye: Vec3, known: { at: Vec3 } | null): void {
    const { spec, order } = this;
    if (known && !order?.urgent) {
      const watch = this.corner(eye, this.nav.findPath(at, known.at) ?? []) ?? known.at;
      // Waiting is only worth it with something to see.
      const open = flat(eye, watch) > 3 && this.nav.clearView(eye, watch);
      const leash = order?.stay && flat(order.to, known.at) > TEAM_BOT.leashM;
      if (open && (leash || !this.chance(order?.stay ? spec.push * 0.4 : spec.push))) {
        this.plan = { kind: 'hold', until: this.tick + ticks(this.between(...BOT_BODY.holdMs)), watch };
        // Having waited for it once is enough.
        if (leash) this.known = null;
        return;
      }
      if (!leash) return this.go(at, known.at, true);
      this.known = null;
    }
    if (!order || this.tick < this.orderAt) return;
    if (flat(at, order.to) > 0.8) return this.go(at, order.to, false);
    // In place: looks from one way in to the next.
    const { watch } = order;
    if (this.tick >= this.watching.until) this.watching = { index: this.watching.index + (this.chance(0.7) ? 1 : 0), until: this.tick + ticks(this.between(1600, 4200)) };
    const to = watch[this.watching.index % Math.max(1, watch.length)];
    if (to) this.plan = { kind: 'hold', until: Math.min(this.watching.until, this.tick + 45), watch: to };
  }

  /** Reloading and changing guns, when there is time for it. */
  private handle(me: PlayerState, calm: boolean): number {
    if (isThrown(me.slot)) return this.takeGun(me);
    if (!calm || me.action !== ACTION.none) return 0;
    if (me.slot === PISTOL && me.mags[0] + me.spare[0] > 0) return BTN.slot1;
    const { slot } = me;
    if (!isGun(slot)) return BTN.slot2;
    const { mag, spare } = ammoOf(me, slot);
    return spare > 0 && mag < WEAPONS[slot].magazine * BOT_BODY.reloadShare ? BTN.reload : 0;
  }

  private takeGun = (me: PlayerState): number => (me.primary !== null && me.mags[0] + me.spare[0] > 0 ? BTN.slot1 : BTN.slot2);

  /** The furthest point of the way that can be seen: whoever comes will appear there. */
  private corner(eye: Vec3, path: readonly Vec3[]): Vec3 | null {
    let out: Vec3 | null = null;
    for (const [i, p] of path.entries()) {
      const head: Vec3 = [p[0], p[1] + 1.5, p[2]];
      const near = flat(eye, head) < 2.5;
      if (i > 0 && !near && out && !this.nav.clearView(eye, head)) break;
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
    if (this.path[1] && this.tick % 5 === 0 && this.nav.walkable(at, this.path[1])) this.path.shift();
    const next = this.path[0];
    if (!next) return 0;
    const [dx, dz] = [next[0] - at[0], next[2] - at[2]];
    if (this.tick < this.freeing) return this.press(-dz, dx) | (this.tick % 20 === 0 ? BTN.jump : 0);
    if (this.tick - this.stuck.at > 40) {
      if (Math.hypot(me.x - this.stuck.x, me.z - this.stuck.z) < 0.3 && this.stuck.wanted > 30) {
        this.freeing = this.tick + 20;
        this.path = this.nav.findPath(at, this.path.at(-1)!) ?? [];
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
