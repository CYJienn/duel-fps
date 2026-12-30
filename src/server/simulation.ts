import { blastAt, newBomb, onFloor, taskFor, taskTicks, FUSE_TICKS, type Bomb, type Stage, type Task } from '../shared/bomb.ts';
import { blocked, trace } from '../shared/collision.ts';
import { BOMB, COMBAT, NET, SEATS, SIGHT, SOUND, TEAM, teamOf, TICK_MS, TICK_RATE, WEAPONS, type Slot, type Team, type TeamSize } from '../shared/config.ts';
import { damageFor } from '../shared/damage.ts';
import type { Part } from '../shared/hitboxes.ts';
import { zoneAt, type GameMap, type Layout, type Spawn, type Vec3 } from '../shared/map.ts';
import {
  attackersIn, buttonsIn, cloneMatch, isPistolRound, newMatch, resumeMatch, stepMatch, type MatchChange, type MatchState,
} from '../shared/match.ts';
import { clamp, packYaw } from '../shared/math.ts';
import { BTN, eyeHeight } from '../shared/movement.ts';
import { clonePlayer, freshPlayer, stepPlayer, type PlayerState } from '../shared/player.ts';
import type { BodyState, Command, GameEvent, Snapshot } from '../shared/protocol.ts';
import { shotRandom } from '../shared/rng.ts';
import { NoiseMaker } from '../shared/sounds.ts';
import { strikeFirst } from '../shared/strike.ts';
import type { Shot } from '../shared/weapons.ts';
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
  /** Until when the bomb cannot be picked up, after dropping it. */
  noBombUntil: number;
  diedAt: number;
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

/** What survives a pause or a server restart. */
export interface SavedSim {
  tick: number;
  match: MatchState;
  seats: number[];
  tallies: Tally[];
  /** In the order of seats. Null when only the start of the round was saved. The round then starts over. */
  players: SavedPlayer[] | null;
}

export interface SimSetup {
  seed: number;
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
}

/** How long somebody looks at their own fallen body before following a team-mate. */
const AFTERLIFE_TICKS = Math.round(1.6 * TICK_RATE);
const DROP_BLOCK_TICKS = Math.round((BOMB.dropBlockMs / 1000) * TICK_RATE);
const ASSIST_DAMAGE = 40;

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
  readonly seats: readonly number[];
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

  constructor({ seed, map, size, seats }: SimSetup, saved?: SavedSim) {
    this.seed = seed;
    this.map = map;
    this.tick = saved?.tick ?? 0;
    this.match = saved ? cloneMatch(saved.match) : newMatch(this.tick, size, map, seed);
    this.seats = saved?.seats ?? seats ?? seatsFor(size);
    const intact = saved ? resumeMatch(this.match, this.tick, saved.players !== null, map, seed) : false;
    this.seats.forEach((seat, i) => {
      const old = saved?.players?.[i];
      this.players[seat] = {
        ...(old && intact ? { ...old, state: clonePlayer(old.state) } : this.atSpawn(seat, old?.state.shotNumber)),
        queue: new InputQueue(), history: new History(), ping: null, events: [], noises: new NoiseMaker(), bot: null,
        tally: { ...(saved?.tallies[i] ?? { kills: 0, deaths: 0, assists: 0 }) }, hurtBy: [], noBombUntil: 0, diedAt: -AFTERLIFE_TICKS,
      };
    });
    this.vision = new Vision(map, this.players);
    if (!intact) this.giveBomb();
  }

  get layout(): Layout {
    return this.map.layouts[this.match.layout]!;
  }

  get attackers(): Team {
    return attackersIn(this.match.round);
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
    const turn = Math.floor(shotRandom(this.seed, 47 + team, round)() * places.length);
    return places[((seat % TEAM.size) + turn) % places.length]!;
  }

  /** A player as every round starts: full health and ammunition, on this round's side. */
  private atSpawn(seat: number, shotNumber = 0): SavedPlayer {
    const { round, life } = this.match;
    const spawn = this.spawnOf(seat);
    return { state: freshPlayer(spawn, isPistolRound(round), life, shotNumber), yaw: packYaw(spawn.yaw), pitch: 0 };
  }

  /** One of the attackers carries it. A person comes first. */
  private giveBomb(): void {
    const all = this.seats.filter((s) => teamOf(s) === this.attackers);
    const people = all.filter((s) => !this.players[s]!.bot);
    const from = people.length > 0 ? people : all;
    this.match.bomb = newBomb(from[Math.floor(shotRandom(this.seed, 53, this.match.life)() * from.length)] ?? null);
  }

  /** Bots are added after the start, and then a person should have the bomb. */
  setBot(seat: number, bot: Bot | null): void {
    const p = this.players[seat]!;
    p.bot = bot;
    p.queue.reset();
    p.ping = null;
    if (this.match.phase === 'freeze' && this.match.bomb.state === 'carried') this.giveBomb();
  }

  /** Everything, for a pause. */
  save(): SavedSim {
    return { ...this.checkpoint(), players: this.seats.map((s) => {
      const { state, yaw, pitch } = this.players[s]!;
      return { state: clonePlayer(state), yaw, pitch };
    }) };
  }

  /** Score and round only. After a crash the current round starts over from this. */
  checkpoint(): SavedSim {
    return { tick: this.tick, match: cloneMatch(this.match), seats: [...this.seats], tallies: this.seats.map((s) => ({ ...this.players[s]!.tally })), players: null };
  }

  /** What the use key does for this seat at the moment. */
  stage(bomb: Bomb | null = this.match.bomb): Stage {
    return { map: this.map, closed: this.layout.closed, attackers: this.attackers, bomb, live: this.match.phase === 'live' };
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
        const { use } = p.state;
        stepPlayer(this.map, p.state, use > 0 ? BTN.crouch : 0, p.yaw, p.pitch, this.seed, seat);
        if (p.state.hp > 0) p.state.use = use;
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
    if (this.match.phase === 'live') this.stepBomb();
    this.finished = [];
    if (this.tick % SIGHT.spotEveryTicks === 0) {
      this.vision.spot(this.tick);
      const { bomb } = this.match;
      this.bombInView = bomb.state === 'dropped' && this.vision.teamLooksAt((1 - this.attackers) as Team, [bomb.x, bomb.y + 0.2, bomb.z]);
    }

    const change = stepMatch(this.match, this.tick, [this.alive(0).length, this.alive(1).length], this.active, this.map, this.seed);
    if (change) {
      this.change = change;
      if (change === 'live') this.active = false;
      if (change === 'freeze') this.startRound();
    }
    for (let s = 0; s < SEATS; s++) this.eyes[s] = this.eyesFor(s);
  }

  private startRound(): void {
    for (const seat of this.seats) {
      const p = this.players[seat]!;
      Object.assign(p, this.atSpawn(seat, p.state.shotNumber), { hurtBy: [], noBombUntil: 0 });
    }
    this.vision.reset();
    this.giveBomb();
  }

  private apply(seat: number, c: Command): void {
    const p = this.players[seat]!;
    // A bot never counts, or a forgotten tab would keep the match going.
    if (!p.bot && (c.buttons !== 0 || c.yaw !== p.yaw || c.pitch !== p.pitch)) this.active = true;
    p.yaw = c.yaw;
    p.pitch = c.pitch;
    const buttons = buttonsIn(this.match.phase, c.buttons, p.state.slot);
    const task = taskFor(this.stage(), p.state, seat);
    const shot = stepPlayer(this.map, p.state, buttons, c.yaw, c.pitch, this.seed, seat, task);
    if (shot) this.resolve(seat, shot, c.viewTime / 256);
    if (task !== 'none' && p.state.use >= taskTicks(task)) this.finished.push({ seat, task });
    if (buttons & BTN.drop && this.match.bomb.state === 'carried' && this.match.bomb.seat === seat && this.alive(this.attackers).length > 1) this.dropBomb(seat);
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
        Object.assign(bomb, { state: 'planted', seat, x, y, z, zone: zoneAt(this.map, x, z), endTick: this.tick + FUSE_TICKS } satisfies Partial<Bomb>);
        match.phaseEndTick = bomb.endTick;
      } else if (task === 'defuse' && bomb.state === 'planted') {
        Object.assign(bomb, { state: 'defused', seat } satisfies Partial<Bomb>);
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

  // ---- Sounds, shots and damage

  /** Passes on what this player's last step sounded like, to everybody who is close enough. */
  private listen(seat: number): void {
    const { state, noises } = this.players[seat]!;
    const { x, y, z } = state;
    const made = noises.after(state);
    if (made.length === 0) return;
    for (const to of this.listeners()) {
      const ear = this.players[this.eyes[to]!];
      if (to === seat || !ear) continue;
      for (const noise of made) {
        const at: Vec3 = [ear.state.x, ear.state.y + eyeHeight(ear.state.crouch), ear.state.z];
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
    if (hit) this.wounds.push({ by: seat, victim: foes[who]!, slot: shot.slot, part: hit.part, distance: hit.dist });
  }

  private wound({ by, victim, slot, part, distance }: Wound): void {
    const target = this.players[victim]!;
    const { state } = target;
    if (state.hp <= 0 || by === null) return;
    const d = damageFor(slot, part, distance, state.armour, state.helmet);
    const damage = Math.min(state.hp, d.hp);
    state.hp -= damage;
    state.armour = Math.max(0, state.armour - d.armour);
    state.slow = Math.max(state.slow, Math.round(1000 * (1 - WEAPONS[slot].tagSpeed)));
    const kick = ((d.armoured ? COMBAT.flinch.armoured : COMBAT.flinch.bare) * Math.PI) / 180;
    state.flinchUp = Math.round(kick * 1e5);
    state.flinchRight = Math.round(kick * 1e5 * (this.tick % 2 ? 0.35 : -0.35));
    target.hurtBy[by] = (target.hurtBy[by] ?? 0) + damage;
    const kill = state.hp <= 0;
    const me = this.players[by]!.state;
    this.through(by, { t: 'hit', part, damage, armoured: d.armoured, kill });
    this.through(victim, { t: 'damaged', part, damage, fromYaw: packYaw(Math.atan2(state.x - me.x, state.z - me.z)) });
    if (kill) this.fell(victim, by, slot, part === 'head');
  }

  private fell(victim: number, by: number | null, weapon: Slot | 'bomb', headshot: boolean): void {
    const target = this.players[victim]!;
    target.diedAt = this.tick;
    target.tally.deaths++;
    this.wish[victim] = null;
    if (by !== null) this.players[by]!.tally.kills++;
    target.hurtBy.forEach((damage, s) => {
      if (s !== by && damage >= ASSIST_DAMAGE) this.players[s]!.tally.assists++;
    });
    for (const s of this.listeners()) this.eventsOf(s)!.push({ t: 'kill', seat: by, victim, weapon, headshot });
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

  /** The attackers always know. The defenders know once it is planted, or while they see it on the floor. */
  private bombFor(team: Team | null): Bomb | null {
    const { bomb } = this.match;
    if (team === null || team === this.attackers || (bomb.state !== 'carried' && bomb.state !== 'dropped')) return bomb;
    return onFloor(bomb) && this.bombInView ? bomb : null;
  }

  /** Hands over this seat's waiting events, so call it once per snapshot sent. */
  snapshotFor(seat: number, now: number): Snapshot {
    const me = this.players[seat];
    const line = me ?? this.watchers.get(seat)!;
    const team = teamOf(seat);
    const eyes = this.eyes[seat]!;
    const bodies: BodyState[] = [];
    let alive = 0;
    for (const s of this.seats) {
      const p = this.players[s]!;
      if (p.state.hp > 0) alive |= 1 << s;
      if (s === seat) continue;
      const mate = team === null || teamOf(s) === team;
      // Whoever is missing here cannot be seen by any trick in the browser.
      if (mate || this.vision.inSight(eyes, s, this.tick)) bodies.push(this.bodyOf(s, mate));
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
      marks: team === null ? [] : this.vision.marksFor(team, this.tick),
      bomb: this.bombFor(team),
      events,
    };
  }
}
