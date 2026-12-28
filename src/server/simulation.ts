import { COMBAT, NET, SOUND, TICK_MS, WEAPONS, type Slot } from '../shared/config.ts';
import { trace } from '../shared/collision.ts';
import { damageFor } from '../shared/damage.ts';
import { hitPlayer, type Part } from '../shared/hitboxes.ts';
import { MAP } from '../shared/map.ts';
import {
  buttonsIn, cloneMatch, isPistolRound, newMatch, resumeMatch, spawnIndex, stepMatch, type MatchChange, type MatchState,
} from '../shared/match.ts';
import { clamp, packYaw } from '../shared/math.ts';
import { clonePlayer, freshPlayer, stepPlayer, type PlayerState } from '../shared/player.ts';
import type { Command, GameEvent, Snapshot } from '../shared/protocol.ts';
import { eyeHeight } from '../shared/movement.ts';
import { NoiseMaker } from '../shared/sounds.ts';
import type { Shot } from '../shared/weapons.ts';
import { canHear } from './audibility.ts';
import type { Bot } from './bot/bot.ts';
import { InputQueue } from './inputQueue.ts';
import { History, REWIND_MAX_TICKS } from './lagComp.ts';

type SeatNo = 0 | 1;
const other = (s: SeatNo): SeatNo => (s === 0 ? 1 : 0);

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
  /** Presses the buttons when nobody is connected to this seat. */
  bot: Bot | null;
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
  /** Null when only the start of the round was saved. The round then starts over. */
  players: [SavedPlayer, SavedPlayer] | null;
}

interface Wound {
  victim: SeatNo;
  slot: Slot;
  part: Part;
  distance: number;
}

export class Simulation {
  tick = 0;
  readonly match: MatchState;
  /** The phase that began since the server last looked. It announces the change and clears this. */
  change: MatchChange | null = null;
  /** Whether anybody has pressed a button or moved the mouse since the round went live. */
  private active = false;
  /** Furthest any shot was rewound since this was last read, for the F3 overlay. */
  rewindMs = 0;
  readonly players: [SimPlayer, SimPlayer];
  private wounds: Wound[] = [];
  private readonly seed: number;

  constructor(seed: number, saved?: SavedSim) {
    this.seed = seed;
    this.tick = saved?.tick ?? 0;
    this.match = saved ? cloneMatch(saved.match) : newMatch(this.tick);
    const intact = saved ? resumeMatch(this.match, this.tick, saved.players !== null) : false;
    const make = (seat: SeatNo): SimPlayer => {
      const old = saved?.players?.[seat];
      return {
        ...(old && intact ? { ...old, state: clonePlayer(old.state) } : this.atSpawn(seat, old?.state.shotNumber)),
        queue: new InputQueue(), history: new History(), ping: null, events: [], noises: new NoiseMaker(), bot: null,
      };
    };
    this.players = [make(0), make(1)];
  }

  /** A player as every round starts: full health and ammunition, at this round's side. */
  private atSpawn(seat: SeatNo, shotNumber = 0): SavedPlayer {
    const { round, life } = this.match;
    const spawn = MAP.spawns[spawnIndex(seat, round)];
    return { state: freshPlayer(spawn, isPistolRound(round), life, shotNumber), yaw: packYaw(spawn.yaw), pitch: 0 };
  }

  /** Everything, for a pause. */
  save(): SavedSim {
    const copy = ({ state, yaw, pitch }: SimPlayer): SavedPlayer => ({ state: clonePlayer(state), yaw, pitch });
    return { ...this.checkpoint(), players: [copy(this.players[0]), copy(this.players[1])] };
  }

  /** Score and round only. After a crash the current round starts over from this. */
  checkpoint(): SavedSim {
    return { tick: this.tick, match: cloneMatch(this.match), players: null };
  }

  step(): void {
    for (const p of this.players) p.bot?.act(this);
    this.tick++;
    for (const seat of [0, 1] as const) {
      const p = this.players[seat];
      const commands = p.queue.take();
      for (const c of commands) this.apply(seat, c);
      if (commands.length === 0 && p.queue.starvedTicks > NET.starvedTicksBeforeIdle) {
        stepPlayer(MAP, p.state, 0, p.yaw, p.pitch, this.seed, seat);
        this.listen(seat);
      }
    }
    // Damage waits until both players have acted, so neither seat shoots first in a tied tick.
    const wounds = this.wounds;
    this.wounds = [];
    for (const w of wounds) this.wound(w);
    for (const p of this.players) p.history.push(this.tick, p.state, p.yaw);

    const change = stepMatch(this.match, this.tick, [this.players[0].state.hp, this.players[1].state.hp], this.active);
    if (!change) return;
    this.change = change;
    if (change === 'live') this.active = false;
    if (change === 'freeze') {
      for (const seat of [0, 1] as const) Object.assign(this.players[seat], this.atSpawn(seat, this.players[seat].state.shotNumber));
    }
  }

  private apply(seat: SeatNo, c: Command): void {
    const p = this.players[seat];
    // A bot never counts, or a forgotten tab would keep the match going.
    if (!p.bot && (c.buttons !== 0 || c.yaw !== p.yaw || c.pitch !== p.pitch)) this.active = true;
    p.yaw = c.yaw;
    p.pitch = c.pitch;
    const shot = stepPlayer(MAP, p.state, buttonsIn(this.match.phase, c.buttons), c.yaw, c.pitch, this.seed, seat);
    if (shot) this.resolve(seat, shot, c.viewTime / 256);
    this.listen(seat);
  }

  /** Passes on what this player's last step sounded like, if the other one is close enough. */
  private listen(seat: SeatNo): void {
    const me = this.players[seat];
    const { x, y, z } = me.state;
    for (const noise of me.noises.after(me.state)) {
      const { state: ear } = this.players[other(seat)];
      if (canHear(MAP.solids, [ear.x, ear.y + eyeHeight(ear.crouch), ear.z], noise, [x, y + SOUND.sourceHeight, z])) {
        this.tell([other(seat)], { t: 'noise', noise, x, y, z });
      }
    }
  }

  /** The shooter's position, ammunition, recoil and spread all come from the server's own state. */
  private resolve(seat: SeatNo, shot: Shot, viewTick: number): void {
    const victim = other(seat);
    const target = this.players[victim];
    // The client says only which moment it was showing. Anything outside the last 400 ms is pulled back in.
    const seen = clamp(viewTick, this.tick - REWIND_MAX_TICKS, this.tick);
    this.rewindMs = Math.max(this.rewindMs, (this.tick - seen) * TICK_MS);
    const wall = trace(MAP.solids, shot.origin, shot.dir, COMBAT.bulletRangeM);
    const reach = wall?.dist ?? COMBAT.bulletRangeM;
    // Once the round is decided nobody can be hurt any more.
    const pose = this.match.phase === 'live' && target.state.hp > 0 ? target.history.at(seen, target.state.life) : null;
    const hit = pose && hitPlayer(shot.origin, shot.dir, pose, reach);
    const dist = hit?.dist ?? reach;
    const [x, y, z] = shot.origin.map((o, i) => o + shot.dir[i]! * dist) as [number, number, number];
    this.tell([0, 1], { t: 'shot', seat, slot: shot.slot, number: shot.number, x, y, z, target: hit ? 'player' : wall ? 'world' : 'none' });
    if (hit) this.wounds.push({ victim, slot: shot.slot, part: hit.part, distance: hit.dist });
  }

  private wound({ victim, slot, part, distance }: Wound): void {
    const seat = other(victim);
    const { state } = this.players[victim];
    if (state.hp <= 0) return;
    const d = damageFor(slot, part, distance, state.armour, state.helmet);
    const damage = Math.min(state.hp, d.hp);
    state.hp -= damage;
    state.armour = Math.max(0, state.armour - d.armour);
    state.slow = Math.max(state.slow, Math.round(1000 * (1 - WEAPONS[slot].tagSpeed)));
    const kick = ((d.armoured ? COMBAT.flinch.armoured : COMBAT.flinch.bare) * Math.PI) / 180;
    state.flinchUp = Math.round(kick * 1e5);
    state.flinchRight = Math.round(kick * 1e5 * (this.tick % 2 ? 0.35 : -0.35));
    const kill = state.hp <= 0;
    const me = this.players[seat].state;
    const fromYaw = packYaw(Math.atan2(state.x - me.x, state.z - me.z));
    this.tell([seat], { t: 'hit', part, damage, armoured: d.armoured, kill });
    this.tell([victim], { t: 'damaged', part, damage, fromYaw });
    if (!kill) return;
    state.vx = state.vy = state.vz = 0;
    this.tell([0, 1], { t: 'kill', seat, slot, headshot: part === 'head' });
  }

  private tell(seats: readonly SeatNo[], e: GameEvent): void {
    for (const s of seats) this.players[s].events.push(e);
  }

  /** Hands over this player's waiting events, so call it once per snapshot sent. */
  snapshotFor(seat: SeatNo, now: number): Snapshot {
    const me = this.players[seat];
    const foe = this.players[other(seat)];
    const { x, y, z, vx, vy, vz, crouch, grounded, slot, hp } = foe.state;
    const events = me.events;
    me.events = [];
    return {
      tick: this.tick,
      ackSeq: me.queue.ackSeq,
      queueDepth: me.queue.depth,
      ping: me.ping ? { stamp: me.ping.stamp, heldMs: now - me.ping.at } : null,
      phase: this.match.phase,
      phaseEndTick: this.match.phaseEndTick,
      you: me.state,
      // Health is not sent: only that player should know it.
      opponent: { x, y, z, vx, vy, vz, crouch, grounded, slot, alive: hp > 0, yaw: foe.yaw, pitch: foe.pitch },
      events,
    };
  }
}
