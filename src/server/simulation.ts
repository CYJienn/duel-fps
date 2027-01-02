import { blastAt, newBomb, onFloor, taskFor, taskStart, taskTicks, FUSE_TICKS, HALF_TICKS, type Bomb, type Stage, type Task } from '../shared/bomb.ts';
import { blocked, trace } from '../shared/collision.ts';
import {
  ABOVE, BOMB, COMBAT, FLASHBANG, FLOOR, FX, GRENADE, KNIFE, MATCH, MONEY, NET, pouchOf, SEATS, SHOP, SIGHT, SOUND, TEAM, teamOf, THROW, TICK_MS, TICK_RATE, WEAPONS,
  type Mode, type Primary, type Slot, type Team, type TeamSize,
} from '../shared/config.ts';
import { blastFor, damageFor, type Damage } from '../shared/damage.ts';
import { blindMs, reached, startOf, stepFlight, type Flight } from '../shared/grenade.ts';
import type { Part } from '../shared/hitboxes.ts';
import { zoneAt, type GameMap, type Layout, type Spawn, type Vec3 } from '../shared/map.ts';
import {
  attackersIn, buttonsIn, cloneMatch, isExtraStart, isPistolRound, newMatch, resumeMatch, roundTicks, stepMatch, USUAL_RULES, type MatchChange, type MatchState, type Rules,
} from '../shared/match.ts';
import { clamp, packYaw, unpackPitch, unpackYaw } from '../shared/math.ts';
import { bodyHeight, BTN, eyeHeight } from '../shared/movement.ts';
import { navOf } from '../shared/nav.ts';
import { clonePlayer, freshPlayer, kitOf, NOTHING, stepPlayer, type Kit, type PlayerState } from '../shared/player.ts';
import type { BodyState, Command, GameEvent, Item, Mark, Snapshot } from '../shared/protocol.ts';
import { shotRandom } from '../shared/rng.ts';
import { gunOf, lossMoney, priceFor, purse, rewardFor, thrownOf, type Good } from '../shared/shop.ts';
import { NoiseMaker } from '../shared/sounds.ts';
import { isBehind, strikeFirst } from '../shared/strike.ts';
import { giveGun, isThrow, isWoundUp, loseGun, type Shot, type Throw } from '../shared/weapons.ts';
import { canHear } from './audibility.ts';
import type { Bot } from './bot/bot.ts';
import { InputQueue } from './inputQueue.ts';
import { History, REWIND_MAX_TICKS } from './lagComp.ts';
import { Vision } from './vision.ts';

/** For the table of players. */
export interface Tally {
  kills: number;
  deaths: number;
  assists: number;
}

export interface SimPlayer {
  state: PlayerState;
  yaw: number;
  pitch: number;
  queue: InputQueue;
  history: History;
  ping: { stamp: number; at: number } | null;
  /** Waiting for the next snapshot. */
  events: GameEvent[];
  noises: NoiseMaker;
  /** Presses the buttons when no person has this seat. */
  bot: Bot | null;
  tally: Tally;
  /** Damage taken in this life, by the seat that did it. */
  hurtBy: number[];
  /** Enemies taken down in this round. */
  downed: Set<number>;
  /** Until when the bomb cannot be picked up, after dropping it. */
  noBombUntil: number;
  /** The same for the gun they dropped last. */
  noGunUntil: number;
  diedAt: number;
  money: number;
  /** Buttons of the last command, to notice a new press. */
  buttons: number;
  /** Where they started this round. The shop is there. */
  home: { x: number; z: number };
}

/** A gun on the floor, with what is left in it. */
export interface FloorGun extends Item {
  gun: Primary;
  mag: number;
  spare: number;
  /** Who dropped it. */
  by: number;
}

/** A grenade in the air or on the floor, until it goes off. */
export interface Grenade extends Flight {
  id: number;
  /** Who threw it. */
  seat: number;
  /** Who has been told about it. */
  told: Set<number>;
  /** It was held too long. */
  burnt?: boolean;
}

/** Somebody in a seat for spectators. */
interface Watcher {
  events: GameEvent[];
  queue: InputQueue;
  ping: { stamp: number; at: number } | null;
}

export interface SavedPlayer {
  state: PlayerState;
  yaw: number;
  pitch: number;
}

/** What somebody owns, whatever happens to the round. */
export interface Estate {
  money: number;
  kit: Kit;
  /** Lived at that moment. Only the living keep their things for the next round. */
  alive: boolean;
}

/** What survives a pause or a server restart. */
export interface SavedSim {
  tick: number;
  match: MatchState;
  seats: number[];
  tallies: Tally[];
  estates: Estate[];
  /** Rounds lost in a row, by team. */
  streaks: [number, number];
  /** Only for a pause. */
  items: FloorGun[];
  /** In the order of seats. Null when only the start of the round was saved. The round then starts over. */
  players: SavedPlayer[] | null;
}

export interface SimSetup extends Partial<Rules> {
  /** Decides the spread of every bullet. The browsers know it. */
  seed: number;
  /** Decides where everybody starts. It never leaves the server. */
  secret?: number;
  mode?: Mode;
  map: GameMap;
  size: TeamSize;
  /** The places in the teams that are used. All of them unless somebody plays with fewer. */
  seats?: readonly number[];
}

interface Wound {
  /** Null for the bomb. */
  by: number | null;
  victim: number;
  slot: Slot;
  part: Part;
  distance: number;
  behind: boolean;
}

/** How long somebody looks at their own fallen body before following a team-mate. */
const AFTERLIFE_TICKS = Math.round((FX.ownFallMs / 1000) * TICK_RATE);
const DROP_BLOCK_TICKS = Math.round((BOMB.dropBlockMs / 1000) * TICK_RATE);
const GUN_BLOCK_TICKS = Math.round((FLOOR.blockMs / 1000) * TICK_RATE);
const SHOP_TICKS = Math.round((SHOP.liveMs / 1000) * TICK_RATE);
const REVEAL_TICKS = Math.round((MATCH.revealMs / 1000) * TICK_RATE);
const ASSIST_DAMAGE = 40;
const FRESH_ESTATE: Estate = { money: MONEY.start, kit: NOTHING, alive: false };

export const seatsFor = (size: TeamSize): number[] => {
  const places = Array.from({ length: size }, (_, i) => i);
  return [...places, ...places.map((p) => p + TEAM.size)];
};

export class Simulation {
  tick = 0;
  readonly map: GameMap;
  readonly match: MatchState;
  /** The phase that began since the server last looked. It announces the change and clears this. */
  change: MatchChange | null = null;
  /** Whether anybody has pressed a button or moved the mouse since the round went live. */
  private active = false;
  /** Furthest any shot was rewound since this was last read, for the F3 overlay. */
  rewindMs = 0;
  /** The seats that play, in order. */
  seats: readonly number[];
  /** By seat, with holes. */
  readonly players: SimPlayer[] = [];
  readonly watchers = new Map<number, Watcher>();
  readonly vision: Vision;
  /** Whose eyes each seat looks through. */
  private readonly eyes: number[] = Array.from({ length: SEATS }, (_, i) => i);
  private readonly wish: (number | null)[] = Array.from({ length: SEATS }, () => null);
  private wounds: Wound[] = [];
  private finished: { seat: number; task: Task }[] = [];
  /** Whether the defenders see the dropped bomb now. */
  private bombInView = false;
  readonly seed: number;
  private readonly secret: number;
  /** Guns on the floor. */
  items: FloorGun[] = [];
  private nextItem = 1;
  grenades: Grenade[] = [];
  private nextGrenade = 0;
  /** Where somebody has fallen in this round, and who did it. Null for the bomb and for their own grenade. */
  fallen: { seat: number; by: number | null; x: number; z: number }[] = [];
  private streaks: [number, number];
  /** The bomb has been planted in this round. */
  private planted = false;
  /** When the shop closes for this round. */
  private shopUntil = 0;

  constructor({ seed, secret = seed, map, size, seats, mode = 'classic', length = USUAL_RULES.length, first = USUAL_RULES.first }: SimSetup, saved?: SavedSim) {
    this.seed = seed;
    this.secret = secret;
    this.map = map;
    this.streaks = saved ? [...saved.streaks] : [0, 0];
    this.items = saved?.items.map((i) => ({ ...i })) ?? [];
    this.nextItem = 1 + Math.max(0, ...this.items.map((i) => i.id));
    this.tick = saved?.tick ?? 0;
    this.match = saved ? cloneMatch(saved.match) : newMatch(this.tick, size, map, secret, mode, { length, first });
    this.seats = saved?.seats ?? seats ?? seatsFor(size);
    const wasOver = saved?.match.phase === 'roundEnd';
    const intact = saved ? resumeMatch(this.match, this.tick, saved.players !== null, map, secret) : false;
    if (!intact) this.items = [];
    this.seats.forEach((seat, i) => {
      const old = saved?.players?.[i];
      const estate = saved?.estates[i] ?? FRESH_ESTATE;
      // After a finished round only the living keep their things. A round that starts over gives them to everybody.
      const next = wasOver ? this.newStart(estate) : estate;
      const spawn = this.spawnOf(seat);
      this.players[seat] = {
        ...(old && intact ? { ...old, state: clonePlayer(old.state) } : this.atSpawn(seat, next.kit, old?.state.shotNumber)),
        queue: new InputQueue(), history: new History(), ping: null, events: [], noises: new NoiseMaker(), bot: null,
        tally: { ...(saved?.tallies[i] ?? { kills: 0, deaths: 0, assists: 0 }) }, hurtBy: [], downed: new Set(), noBombUntil: 0, noGunUntil: 0, diedAt: -AFTERLIFE_TICKS,
        money: next.money, buttons: 0, home: { x: spawn.x, z: spawn.z },
      };
    });
    this.vision = new Vision(map, this.players);
    this.shopUntil = this.shopEnd();
    if (!intact) this.layBomb();
  }

  get classic(): boolean {
    return this.match.mode === 'classic';
  }

  get layout(): Layout {
    return this.map.layouts[this.match.layout]!;
  }

  get attackers(): Team {
    return attackersIn(this.match.round, this.match);
  }

  /** Living players, by team. */
  alive(team: Team): number[] {
    return this.seats.filter((s) => teamOf(s) === team && this.players[s]!.state.hp > 0);
  }

  spawnOf(seat: number): Spawn {
    const { round } = this.match;
    const team = teamOf(seat)!;
    const places = team === this.attackers ? this.layout.attack : this.layout.defend;
    // Everybody starts at another point of the area every round.
    const turn = Math.floor(shotRandom(this.secret, 47 + team, round)() * places.length);
    return places[((seat % TEAM.size) + turn) % places.length]!;
  }

  /** A player as every round starts: full health and ammunition, on this round's side. */
  private atSpawn(seat: number, kit: Kit, shotNumber = 0): SavedPlayer {
    const spawn = this.spawnOf(seat);
    return { state: freshPlayer(spawn, kit, this.match.life, shotNumber), yaw: packYaw(spawn.yaw), pitch: 0 };
  }

  /** What somebody has when the round that has just been drawn begins. */
  private newStart({ money, kit, alive }: Estate): Estate {
    const { round } = this.match;
    if (isPistolRound(round, this.match)) return FRESH_ESTATE;
    if (isExtraStart(this.match.score, this.match)) return { money: MONEY.extra, kit: NOTHING, alive: true };
    return { money, kit: alive ? kit : NOTHING, alive: true };
  }

  private estateOf(seat: number): Estate {
    const { state, money } = this.players[seat]!;
    return { money, kit: kitOf(state), alive: state.hp > 0 };
  }

  /** The bomb waits on the floor in front of the attackers. Whoever walks over it has it. */
  private layBomb(): void {
    this.match.bomb = newBomb();
    if (!this.classic) return;
    const [x, y, z] = this.bombSpot();
    Object.assign(this.match.bomb, { state: 'dropped', x, y, z } satisfies Partial<Bomb>);
  }

  /** Some steps ahead of the middle of the starting places, and out of reach of all of them. */
  private bombSpot(): Vec3 {
    const { attack } = this.layout;
    const mean = (pick: (s: Spawn) => number): number => attack.reduce((sum, s) => sum + pick(s), 0) / attack.length;
    const { yaw } = attack[0]!;
    const want: [number, number] = [mean((s) => s.x) - Math.sin(yaw) * 2.5, mean((s) => s.z) - Math.cos(yaw) * 2.5];
    const far = (p: Vec3): number => Math.hypot(p[0] - want[0], p[2] - want[1]);
    const free = navOf(this.map).reachable().filter((p) => far(p) < 8 && attack.every((s) => Math.hypot(s.x - p[0], s.z - p[2]) > BOMB.pickupM + 0.6));
    const first = attack[0]!;
    return free.reduce((best, p) => (far(p) < far(best) ? p : best), free[0] ?? [first.x, first.y, first.z]);
  }

  /** Somebody takes an empty place at the start of a round, with about as much money as the rest of the team. */
  addPlayer(seat: number): void {
    if (this.players[seat]) return;
    const mates = this.seats.filter((s) => teamOf(s) === teamOf(seat)).map((s) => this.players[s]!.money);
    const { x, z } = this.spawnOf(seat);
    this.players[seat] = {
      ...this.atSpawn(seat, NOTHING), queue: new InputQueue(), history: new History(), ping: null, events: [], noises: new NoiseMaker(), bot: null,
      tally: { kills: 0, deaths: 0, assists: 0 }, hurtBy: [], downed: new Set(), noBombUntil: 0, noGunUntil: 0, diedAt: -AFTERLIFE_TICKS,
      money: Math.max(MONEY.start, Math.floor(mates.reduce((a, b) => a + b, 0) / Math.max(1, mates.length) / 50) * 50), buttons: 0, home: { x, z },
    };
    this.seats = [...this.seats, seat].sort((a, b) => a - b);
    this.eyes[seat] = seat;
    this.wish[seat] = null;
  }

  setBot(seat: number, bot: Bot | null): void {
    const p = this.players[seat]!;
    p.bot = bot;
    p.queue.reset();
    p.ping = null;
  }

  /** Everything, for a pause. */
  save(): SavedSim {
    return { ...this.checkpoint(), players: this.seats.map((s) => {
      const { state, yaw, pitch } = this.players[s]!;
      return { state: clonePlayer(state), yaw, pitch };
    }), items: this.items.map((i) => ({ ...i })) };
  }

  /** Score and round only. After a crash the current round starts over from this. */
  checkpoint(): SavedSim {
    return { tick: this.tick, match: cloneMatch(this.match), seats: [...this.seats], tallies: this.seats.map((s) => ({ ...this.players[s]!.tally })),
      estates: this.seats.map((s) => this.estateOf(s)), streaks: [...this.streaks], items: [], players: null };
  }

  /** What the use key does for this seat at the moment. */
  stage(bomb: Bomb | null = this.match.bomb): Stage {
    return { map: this.map, closed: this.layout.closed, attackers: this.attackers, bomb: this.classic ? bomb : null, live: this.match.phase === 'live' };
  }

  step(): void {
    for (const s of this.seats) this.players[s]!.bot?.act(this);
    this.tick++;
    for (const seat of this.seats) {
      const p = this.players[seat]!;
      const commands = p.queue.take();
      for (const c of commands) this.apply(seat, c);
      if (commands.length === 0 && p.queue.starvedTicks > NET.starvedTicksBeforeIdle) {
        // A short break in the connection must not cost seven seconds of defusing: the work waits.
        // Neither may it throw a grenade whose pin is out.
        // Neither may it burn away in the hand meanwhile.
        const { use, actionTicks } = p.state;
        stepPlayer(this.map, p.state, use > 0 ? BTN.crouch : isWoundUp(p.state) ? BTN.fire : 0, p.yaw, p.pitch, this.seed, seat);
        if (p.state.hp > 0) p.state.use = use;
        if (isWoundUp(p.state)) p.state.actionTicks = actionTicks;
        this.listen(seat);
      }
    }
    // Damage waits until everybody has acted, so no seat shoots first in a tied tick.
    const wounds = this.wounds;
    this.wounds = [];
    for (const w of wounds) this.wound(w);
    for (const s of this.seats) {
      const p = this.players[s]!;
      p.history.push(this.tick, p.state, p.yaw, p.pitch);
    }
    this.stepGrenades();
    if (this.match.phase === 'live' && this.classic) this.stepBomb();
    this.finished = [];
    this.pickUpGuns();
    if (this.tick % SIGHT.spotEveryTicks === 0) {
      this.vision.spot(this.tick);
      const { bomb } = this.match;
      this.bombInView = bomb.state === 'dropped' && this.vision.teamLooksAt((1 - this.attackers) as Team, [bomb.x, bomb.y + 0.2, bomb.z]);
    }

    const health = (team: Team): number => this.alive(team).reduce((sum, s) => sum + this.players[s]!.state.hp, 0);
    const change = stepMatch(this.match, this.tick, [this.alive(0).length, this.alive(1).length], this.active, this.map, this.secret, [health(0), health(1)]);
    if (change) {
      this.change = change;
      if (change === 'live') this.active = false;
      if (change === 'freeze') this.startRound();
      if (change === 'roundEnd') this.payRound();
    }
    for (let s = 0; s < SEATS; s++) this.eyes[s] = this.eyesFor(s);
  }

  private startRound(): void {
    if (isPistolRound(this.match.round, this.match) || isExtraStart(this.match.score, this.match)) this.streaks = [0, 0];
    for (const seat of this.seats) {
      const p = this.players[seat]!;
      const { money, kit } = this.newStart(this.estateOf(seat));
      const { x, z } = this.spawnOf(seat);
      Object.assign(p, this.atSpawn(seat, kit, p.state.shotNumber), { hurtBy: [], downed: new Set(), noBombUntil: 0, noGunUntil: 0, money, home: { x, z } });
    }
    this.items = [];
    this.grenades = [];
    this.fallen = [];
    this.planted = false;
    this.shopUntil = this.shopEnd();
    this.vision.reset();
    this.layBomb();
  }

  // ---- Money and the shop

  private pay(seat: number, dollars: number): void {
    const p = this.players[seat]!;
    p.money = purse(p.money + dollars);
  }

  /** Everybody is paid for the round, and the living a little more. */
  private payRound(): void {
    const { winner, reason } = this.match.result!;
    for (const team of [0, 1] as const) {
      const won = team === winner;
      this.streaks[team] = won ? 0 : this.streaks[team] + 1;
      const bonus = this.planted && team === this.attackers ? MONEY.planted : 0;
      const dollars = won ? (reason === 'exploded' || reason === 'defused' ? MONEY.winBomb : MONEY.win) : lossMoney(this.streaks[team]) + bonus;
      for (const s of this.seats) if (teamOf(s) === team) this.pay(s, dollars + (this.players[s]!.state.hp > 0 ? MONEY.survive : 0));
    }
  }

  /** Play time of this round from before a pause. A round that goes on after one begins with another freeze. */
  private get played(): number {
    return roundTicks(this.match.size) - this.match.liveTicks;
  }

  /** When the shop closes, as seen from a freeze. A pause neither opens it again nor takes away what was left of its time. */
  private shopEnd(): number {
    return this.played < SHOP_TICKS ? this.match.phaseEndTick + SHOP_TICKS - this.played : this.tick;
  }

  /** Before the start, and for a while after it close to the starting place. */
  canShop(seat: number): boolean {
    const p = this.players[seat];
    if (!p || p.state.hp <= 0 || p.state.use > 0) return false;
    const { phase } = this.match;
    if (phase === 'freeze' && this.played === 0) return true;
    return (phase === 'freeze' || phase === 'live') && this.tick < this.shopUntil && Math.hypot(p.state.x - p.home.x, p.state.z - p.home.z) < SHOP.reachM;
  }

  /** Returns whether anything was bought. */
  buy(seat: number, good: Good): boolean {
    const p = this.players[seat];
    if (!p || !this.canShop(seat)) return false;
    const { state } = p;
    const price = priceFor(good, state);
    if (price === null || price > p.money) return false;
    p.money -= price;
    const gun = gunOf(good);
    const thrown = thrownOf(good);
    if (thrown !== null) state.pouch[pouchOf(thrown)]++;
    else if (gun !== null) {
      // The old one stays here, for a team-mate.
      this.layGun(seat, 0);
      giveGun(state, gun);
    } else {
      state.armour = COMBAT.armour;
      if (good === 'full') state.helmet = true;
    }
    return true;
  }

  // ---- Guns on the floor

  /** Puts the big gun of this player on the floor, some steps ahead. */
  private layGun(seat: number, ahead: number): void {
    const p = this.players[seat]!;
    const { state } = p;
    const gun = state.primary;
    if (gun === null) return;
    const { solids } = this.map;
    const yaw = unpackYaw(p.yaw);
    const dir: Vec3 = [-Math.sin(yaw), 0, -Math.cos(yaw)];
    const chest: Vec3 = [state.x, state.y + 0.9, state.z];
    // Not into a wall.
    const reach = ahead > 0 ? Math.max(0, Math.min(ahead, (trace(solids, chest, dir, ahead + 0.4)?.dist ?? Infinity) - 0.35)) : 0;
    const [x, z] = [state.x + dir[0] * reach, state.z + dir[2] * reach];
    const floor = trace(solids, [x, chest[1], z], [0, -1, 0], 20);
    this.items.push({ id: this.nextItem++, gun, x, y: chest[1] - (floor?.dist ?? 0.9), z, mag: state.mags[0], spare: state.spare[0], by: seat });
    if (this.items.length > FLOOR.most) this.items.shift();
    loseGun(state);
    p.noGunUntil = this.tick + GUN_BLOCK_TICKS;
  }

  private near(seat: number): FloorGun | null {
    const p = this.players[seat]!;
    const { x, y, z } = p.state;
    let best: FloorGun | null = null;
    let least: number = FLOOR.pickupM;
    for (const i of this.items) {
      const far = Math.hypot(i.x - x, i.z - z);
      if (far < least && Math.abs(i.y - y) < 1.2 && (i.by !== seat || this.tick >= p.noGunUntil)) [best, least] = [i, far];
    }
    return best;
  }

  private take(seat: number, item: FloorGun): void {
    this.items = this.items.filter((i) => i !== item);
    giveGun(this.players[seat]!.state, item.gun, item.mag, item.spare);
  }

  /** Whoever has no big gun takes one by walking over it. */
  private pickUpGuns(): void {
    if (this.items.length === 0 || (this.match.phase !== 'live' && this.match.phase !== 'freeze')) return;
    for (const seat of this.seats) {
      const { state } = this.players[seat]!;
      if (state.hp <= 0 || state.primary !== null || state.use > 0) continue;
      const item = this.near(seat);
      if (item) this.take(seat, item);
    }
  }

  /** The use key changes the big gun for the one on the floor. */
  private swapGun(seat: number): void {
    const item = this.near(seat);
    if (!item) return;
    this.layGun(seat, 0);
    this.take(seat, item);
  }

  private apply(seat: number, c: Command): void {
    const p = this.players[seat]!;
    // A bot never counts, or a forgotten tab would keep the match going.
    if (!p.bot && (c.buttons !== 0 || c.yaw !== p.yaw || c.pitch !== p.pitch)) this.active = true;
    p.yaw = c.yaw;
    p.pitch = c.pitch;
    const buttons = buttonsIn(this.match.phase, c.buttons, p.state.slot);
    const task = taskFor(this.stage(), p.state, seat);
    const { bomb } = this.match;
    const shot = stepPlayer(this.map, p.state, buttons, c.yaw, c.pitch, this.seed, seat, task, taskStart(task, bomb));
    if (shot && isThrow(shot)) this.launch(seat, shot);
    else if (shot) this.resolve(seat, shot, c.viewTime / 256);
    if (task !== 'none' && p.state.use >= taskTicks(task)) this.finished.push({ seat, task });
    if (task === 'defuse' && p.state.use >= HALF_TICKS) bomb.half = true;
    const pressed = buttons & ~p.buttons;
    p.buttons = buttons;
    if (p.state.hp > 0 && this.match.phase !== 'roundEnd') {
      if (pressed & BTN.toss) this.layGun(seat, FLOOR.throwM);
      if (pressed & BTN.use && task === 'none' && p.state.primary !== null) this.swapGun(seat);
    }
    if (buttons & BTN.drop && bomb.state === 'carried' && bomb.seat === seat && this.alive(this.attackers).length > 1) this.dropBomb(seat);
    this.listen(seat);
  }

  // ---- The bomb

  private dropBomb(seat: number): void {
    const p = this.players[seat]!;
    const { x, y, z } = p.state;
    const floor = trace(this.map.solids, [x, y + 0.3, z], [0, -1, 0], 20);
    p.noBombUntil = this.tick + DROP_BLOCK_TICKS;
    Object.assign(this.match.bomb, { state: 'dropped', seat: null, x, y: y + 0.3 - (floor?.dist ?? 0.3), z } satisfies Partial<Bomb>);
  }

  private stepBomb(): void {
    const { match } = this;
    const { bomb } = match;
    if (bomb.state === 'carried' && bomb.seat !== null && this.players[bomb.seat]!.state.hp <= 0) this.dropBomb(bomb.seat);
    if (bomb.state === 'dropped') {
      let best: number = BOMB.pickupM;
      let taker: number | null = null;
      for (const s of this.alive(this.attackers)) {
        const p = this.players[s]!;
        const far = Math.hypot(p.state.x - bomb.x, p.state.z - bomb.z);
        if (far < best && Math.abs(p.state.y - bomb.y) < 1.2 && this.tick >= p.noBombUntil) [best, taker] = [far, s];
      }
      if (taker !== null) Object.assign(bomb, { state: 'carried', seat: taker } satisfies Partial<Bomb>);
    }
    // Only somebody who is still alive after this step's damage finishes.
    for (const { seat, task } of this.finished) {
      const { x, y, z, hp } = this.players[seat]!.state;
      if (hp <= 0) continue;
      if (task === 'plant' && bomb.state === 'carried') {
        Object.assign(bomb, { state: 'planted', seat, x, y, z, zone: zoneAt(this.map, x, z), endTick: this.tick + FUSE_TICKS, half: false } satisfies Partial<Bomb>);
        match.phaseEndTick = bomb.endTick;
        this.planted = true;
        this.pay(seat, MONEY.work);
      } else if (task === 'defuse' && bomb.state === 'planted') {
        Object.assign(bomb, { state: 'defused', seat } satisfies Partial<Bomb>);
        this.pay(seat, MONEY.work);
      }
    }
    if (bomb.state === 'planted' && this.tick >= bomb.endTick) this.explode(bomb);
  }

  private explode(bomb: Bomb): void {
    bomb.state = 'exploded';
    const from: Vec3 = [bomb.x, bomb.y + 0.6, bomb.z];
    for (const s of this.seats) {
      const { state } = this.players[s]!;
      if (state.hp <= 0) continue;
      const chest: Vec3 = [state.x, state.y + 1, state.z];
      const far = Math.hypot(chest[0] - from[0], chest[1] - from[1], chest[2] - from[2]);
      if (far > BOMB.lethalM && blocked(this.map.solids, from, chest)) continue;
      const damage = Math.min(state.hp, Math.round(blastAt(far)));
      if (damage <= 0) continue;
      state.hp -= damage;
      this.through(s, { t: 'damaged', part: 'chest', damage, fromYaw: packYaw(Math.atan2(state.x - from[0], state.z - from[2])) });
      if (state.hp <= 0) this.fell(s, null, 'bomb', false);
    }
  }

  // ---- Grenades

  private launch(seat: number, thrown: Throw): void {
    const g: Grenade = { ...startOf(this.map, thrown), burnt: thrown.burnt, id: this.nextGrenade, seat, told: new Set() };
    this.nextGrenade = (this.nextGrenade + 1) & 0xff;
    this.grenades.push(g);
    this.tellOf(g);
  }

  /** Whoever may know about a grenade is told where it is and how it flies. The rest they work out themselves. */
  private tellOf(g: Grenade): void {
    const at: Vec3 = [g.x, g.y, g.z];
    for (const to of this.listeners()) {
      if (g.told.has(to)) continue;
      const eyes = this.players[this.eyes[to]!]?.state;
      const mate = to >= TEAM.players || teamOf(to) === teamOf(g.seat) || !eyes;
      if (!mate) {
        const eye: Vec3 = [eyes.x, eyes.y + eyeHeight(eyes.crouch), eyes.z];
        if (Math.hypot(eye[0] - at[0], eye[1] - at[1], eye[2] - at[2]) > THROW.hearM && blocked(this.map.solids, eye, at)) continue;
      }
      g.told.add(to);
      this.eventsOf(to)!.push({ t: 'thrown', id: g.id, seat: g.seat, slot: g.slot, left: g.left, at, vel: [g.vx, g.vy, g.vz] });
    }
  }

  private stepGrenades(): void {
    if (this.grenades.length === 0) return;
    for (const g of this.grenades) {
      stepFlight(this.map, g);
      if (g.left > 0 && (this.tick + g.id) % 2 === 0) this.tellOf(g);
    }
    const now = this.grenades.filter((g) => g.left <= 0);
    if (now.length === 0) return;
    this.grenades = this.grenades.filter((g) => g.left > 0);
    for (const g of now) {
      for (const to of this.listeners()) this.eventsOf(to)!.push({ t: 'burst', id: g.id, seat: g.seat, slot: g.slot, x: g.x, y: g.y, z: g.z });
      // Once the round is decided nobody can be hurt any more.
      if (this.match.phase !== 'live') continue;
      if (g.slot === FLASHBANG) this.dazzle(g);
      else this.blast(g);
    }
  }

  /** Blinds everybody who has it in view, friend or enemy. */
  private dazzle(g: Grenade): void {
    for (const s of this.seats) {
      const { state, yaw, pitch } = this.players[s]!;
      if (state.hp <= 0) continue;
      const ms = blindMs(this.map.solids, [state.x, state.y + eyeHeight(state.crouch), state.z], unpackYaw(yaw), unpackPitch(pitch), [g.x, g.y, g.z]);
      if (ms > 150) this.through(s, { t: 'blinded', ms });
    }
  }

  /** Hurts enemies, and whoever threw it. Team-mates are safe, as with bullets. */
  private blast(g: Grenade): void {
    const from: Vec3 = [g.x, g.y + 0.05, g.z];
    for (const s of this.seats) {
      const { state } = this.players[s]!;
      if (state.hp <= 0 || (s !== g.seat && teamOf(s) === teamOf(g.seat))) continue;
      const height = bodyHeight(state.crouch);
      const nearest = clamp(from[1], state.y, state.y + height);
      const far = Math.hypot(state.x - from[0], nearest - from[1], state.z - from[2]);
      // Whoever still holds it has no chance.
      const d = g.burnt && s === g.seat ? { hp: 999, armour: 0, armoured: false } : blastFor(far, state.armour);
      if (d.hp <= 0 || !reached(this.map.solids, from, [state.x, state.y, state.z], height)) continue;
      this.hurt(s, g.seat, GRENADE, 'chest', d, from, true);
    }
  }

  // ---- Sounds, shots and damage

  /** Passes on what this player's last step sounded like, to everybody who is close enough. */
  private listen(seat: number): void {
    const { state, noises } = this.players[seat]!;
    const { x, y, z } = state;
    const made = noises.after(state, teamOf(seat) !== this.attackers);
    if (made.length === 0) return;
    for (const to of this.listeners()) {
      const ear = this.players[this.eyes[to]!];
      if (to === seat || !ear) continue;
      const { bomb } = this.match;
      const at: Vec3 = this.atBomb(to) ? [bomb.x, bomb.y + ABOVE.earM, bomb.z] : [ear.state.x, ear.state.y + eyeHeight(ear.state.crouch), ear.state.z];
      for (const noise of made) {
        if (canHear(this.map.solids, at, noise, [x, y + SOUND.sourceHeight, z])) this.eventsOf(to)!.push({ t: 'noise', seat, noise, x, y, z });
      }
    }
  }

  /** The shooter's position, ammunition, recoil and spread all come from the server's own state. */
  private resolve(seat: number, shot: Shot, viewTick: number): void {
    // The client says only which moment it was showing. Anything outside the last 400 ms is pulled back in.
    const seen = clamp(viewTick, this.tick - REWIND_MAX_TICKS, this.tick);
    this.rewindMs = Math.max(this.rewindMs, (this.tick - seen) * TICK_MS);
    // Team-mates do not stop bullets. Once the round is decided nobody can be hurt any more.
    const foes = this.match.phase === 'live' ? this.alive((1 - teamOf(seat)!) as Team) : [];
    const poses = foes.map((s) => this.players[s]!.history.at(seen, this.players[s]!.state.life));
    const { wall, reach, hit, who } = strikeFirst(this.map.solids, shot, poses);
    const dist = hit?.dist ?? reach;
    const to = shot.origin.map((o, i) => o + shot.dir[i]! * dist) as [number, number, number];
    const exact = { t: 'shot', seat, slot: shot.slot, number: shot.number, from: shot.origin, to, target: hit ? 'player' : wall ? 'world' : 'none' } as const;
    // Everybody hears it, but only those who see the shooter learn exactly where they stand.
    const rough = { ...exact, from: shot.origin.map((n) => Math.round(n)) as unknown as Vec3 };
    for (const to of this.listeners()) {
      const eyes = this.eyes[to]!;
      const knows = to >= TEAM.players || teamOf(to) === teamOf(seat) || !this.players[eyes] || this.vision.inSight(eyes, seat, this.tick);
      this.eventsOf(to)!.push(knows ? exact : rough);
    }
    if (hit) this.wounds.push({ by: seat, victim: foes[who]!, slot: shot.slot, part: hit.part, distance: hit.dist, behind: shot.slot === KNIFE && isBehind(shot.origin, poses[who]!) });
  }

  private wound({ by, victim, slot, part, distance, behind }: Wound): void {
    const target = this.players[victim]!;
    const { state } = target;
    if (state.hp <= 0 || by === null) return;
    const me = this.players[by]!.state;
    this.hurt(victim, by, slot, part, damageFor(slot, part, distance, state.armour, state.helmet, behind), [me.x, me.y, me.z], false, behind);
  }

  /** from: where it came from. blast: a grenade, not a bullet. behind: with the knife, from behind. */
  private hurt(victim: number, by: number, slot: Slot, part: Part, d: Damage, from: Vec3, blast: boolean, behind = false): void {
    const target = this.players[victim]!;
    const { state } = target;
    const own = victim === by;
    const damage = Math.min(state.hp, d.hp);
    state.hp -= damage;
    state.armour = Math.max(0, state.armour - d.armour);
    // Without armour a helmet stops nothing. It is gone, so that everybody sees it.
    if (state.armour === 0) state.helmet = false;
    state.slow = Math.max(state.slow, Math.round(1000 * (1 - WEAPONS[slot].tagSpeed)));
    const kick = ((d.armoured ? COMBAT.flinch.armoured : COMBAT.flinch.bare) * Math.PI) / 180;
    state.flinchUp = Math.round(kick * 1e5);
    state.flinchRight = Math.round(kick * 1e5 * (this.tick % 2 ? 0.35 : -0.35));
    const kill = state.hp <= 0;
    if (!own) {
      target.hurtBy[by] = (target.hurtBy[by] ?? 0) + damage;
      this.through(by, { t: 'hit', part, damage, armoured: d.armoured, kill, blast });
    }
    this.through(victim, { t: 'damaged', part, damage, fromYaw: packYaw(Math.atan2(state.x - from[0], state.z - from[2])) });
    if (kill) this.fell(victim, own ? null : by, slot, part === 'head' || behind);
  }

  private fell(victim: number, by: number | null, weapon: Slot | 'bomb', headshot: boolean): void {
    const target = this.players[victim]!;
    target.diedAt = this.tick;
    target.tally.deaths++;
    this.wish[victim] = null;
    this.fallen.push({ seat: victim, by, x: target.state.x, z: target.state.z });
    this.layGun(victim, 0);
    if (by !== null) {
      this.players[by]!.tally.kills++;
      this.pay(by, rewardFor(weapon));
    }
    const helpers = this.seats.filter((s) => s !== by && teamOf(s) !== teamOf(victim) && (target.hurtBy[s] ?? 0) >= ASSIST_DAMAGE);
    for (const s of helpers) this.players[s]!.tally.assists++;
    const enemy = by !== null && teamOf(by) !== teamOf(victim);
    const downed = enemy ? this.players[by]!.downed : null;
    const before = downed?.size ?? 0;
    downed?.add(victim);
    const news: GameEvent[] = [{ t: 'kill', seat: by, victim, weapon, headshot, helpers, streak: downed?.size ?? 0 }];
    if (enemy && downed) {
      // The whole other team by one player. In a duel that is every kill, so there it says nothing.
      const others = this.seats.filter((s) => teamOf(s) !== teamOf(by)).length;
      if (downed.size > before && others > 1 && downed.size === others) news.push({ t: 'ace', seat: by });
    }
    for (const s of this.listeners()) this.eventsOf(s)!.push(...news);
  }

  /** Everybody who gets news. */
  private listeners(): number[] {
    return [...this.seats, ...this.watchers.keys()];
  }

  private eventsOf(seat: number): GameEvent[] | undefined {
    return (this.players[seat] ?? this.watchers.get(seat))?.events;
  }

  /** To this player and to all who look through their eyes. */
  private through(seat: number, e: GameEvent): void {
    for (const s of this.listeners()) if (s === seat || this.eyes[s] === seat) this.eventsOf(s)!.push(e);
  }

  // ---- Watching

  addWatcher(seat: number): void {
    if (!this.watchers.has(seat)) this.watchers.set(seat, { events: [], queue: new InputQueue(), ping: null });
    this.eyes[seat] = this.eyesFor(seat);
  }

  watch(seat: number, target: number): void {
    this.wish[seat] = target;
  }

  /** The living look through their own eyes, the dead through a team-mate's, and spectators through anybody's. */
  private eyesFor(seat: number): number {
    const me = this.players[seat];
    if (me && (me.state.hp > 0 || this.tick - me.diedAt < AFTERLIFE_TICKS)) return seat;
    const team = teamOf(seat);
    const living = this.seats.filter((s) => this.players[s]!.state.hp > 0 && (team === null || teamOf(s) === team));
    const wish = this.wish[seat];
    if (wish != null && living.includes(wish)) return wish;
    // Stays with the same one as long as that is possible.
    const now = this.eyes[seat]!;
    if (now !== seat && living.includes(now)) return now;
    return living[0] ?? (me ? seat : now < TEAM.players ? now : (this.seats[0] ?? seat));
  }

  private bodyOf(seat: number, showHealth: boolean): BodyState {
    const { state, yaw, pitch } = this.players[seat]!;
    const { x, y, z, vx, vy, vz, crouch, grounded, slot, hp, helmet, use } = state;
    return { seat, x, y, z, vx, vy, vz, crouch, grounded, slot, helmet, alive: hp > 0, busy: use > 0, yaw, pitch, hp: showHealth ? hp : 0 };
  }

  /** Nobody of the attackers is left. They see and hear their planted bomb, and whoever comes to it: there is nobody any more whom they could tell. */
  private atBomb(seat: number): boolean {
    const team = teamOf(seat);
    return team !== null && team === this.attackers && this.classic && !['carried', 'dropped'].includes(this.match.bomb.state) && this.alive(team).length === 0;
  }

  /** The attackers always know. The defenders know once it is planted, or while they see it on the floor. */
  private bombFor(team: Team | null): Bomb | null {
    const { bomb } = this.match;
    if (!this.classic) return null;
    // That half of the defusing is done is a secret of the defenders.
    if (team === null || team === this.attackers) return { ...bomb, half: false };
    if (bomb.state !== 'carried' && bomb.state !== 'dropped') return bomb;
    return onFloor(bomb) && this.bombInView ? bomb : null;
  }

  /** Near the end of a deathmatch everybody is shown, so that nobody can wait in a corner. */
  marksFor(team: Team): Mark[] {
    const { mode, phase, phaseEndTick } = this.match;
    if (mode !== 'deathmatch' || phase !== 'live' || phaseEndTick - this.tick > REVEAL_TICKS) return this.vision.marksFor(team, this.tick);
    return this.alive((1 - team) as Team).map((seat) => ({ seat, seen: true, x: this.players[seat]!.state.x, z: this.players[seat]!.state.z, age: 0 }));
  }

  /** Hands over this seat's waiting events, so call it once per snapshot sent. */
  snapshotFor(seat: number, now: number): Snapshot {
    const me = this.players[seat];
    const line = me ?? this.watchers.get(seat)!;
    const team = teamOf(seat);
    const eyes = this.eyes[seat]!;
    const bodies: BodyState[] = [];
    const { bomb } = this.match;
    const atBomb = this.atBomb(seat);
    let alive = 0;
    for (const s of this.seats) {
      const p = this.players[s]!;
      if (p.state.hp > 0) alive |= 1 << s;
      if (s === seat) continue;
      const mate = team === null || teamOf(s) === team;
      // Whoever is missing here cannot be seen by any trick in the browser.
      const near = atBomb && Math.hypot(p.state.x - bomb.x, p.state.z - bomb.z) < ABOVE.bombSeenM;
      if (mate || near || this.vision.inSight(eyes, s, this.tick)) bodies.push(this.bodyOf(s, mate));
    }
    const events = line.events;
    line.events = [];
    return {
      tick: this.tick,
      ackSeq: line.queue.ackSeq,
      queueDepth: line.queue.depth,
      ping: line.ping ? { stamp: line.ping.stamp, heldMs: now - line.ping.at } : null,
      phase: this.match.phase,
      phaseEndTick: this.match.phaseEndTick,
      you: me?.state ?? null,
      eyes: eyes === seat || !this.players[eyes] ? null : { seat: eyes, state: this.players[eyes]!.state },
      bodies, alive,
      marks: team === null ? [] : this.marksFor(team),
      bomb: this.bombFor(team),
      events,
    };
  }
}
