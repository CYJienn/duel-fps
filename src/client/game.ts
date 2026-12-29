import { NET, PROTOCOL_VERSION, ROOM, TICK_MS, type BotLevel } from '../shared/config.ts';
import { MAP, MAP_HASH } from '../shared/map.ts';
import { buttonsIn } from '../shared/match.ts';
import { packPitch, packYaw, percentile, unpackPitch, unpackYaw } from '../shared/math.ts';
import {
  CLOSE, decodeSnapshot, encodeInput,
  type Command, type GameEvent, type Phase, type RefusalCode, type RoomMessage, type ServerMessage,
} from '../shared/protocol.ts';
import type { PlayerState } from '../shared/player.ts';
import type { Shot } from '../shared/weapons.ts';
import { AimKey } from './input/aimKey.ts';
import type { Keyboard } from './input/keyboard.ts';
import type { Mouse } from './input/mouse.ts';
import { ServerClock } from './net/clock.ts';
import { OpponentBuffer, type OpponentView } from './net/interpolation.ts';
import { Prediction } from './net/prediction.ts';
import { openWebSocket, type Transport } from './net/transport.ts';

export type Link = 'connecting' | 'joined' | 'reconnecting' | RefusalCode | 'replaced' | 'left' | 'lost';

/** Everything that should be seen or heard. Called at the moment it should appear. */
export interface GameFeedback {
  /** Our own shot, shown at once without waiting for the server. */
  fired(shot: Shot): void;
  /** Our own body after each new 1/60 s step, never for steps that are only replayed. */
  stepped(me: PlayerState): void;
  /** hit is the body that a hit belongs to, when it is not simply the opponent's. */
  event(e: GameEvent, hit?: OpponentView): void;
  /** We are back at a spawn, at the start of a round. */
  spawned(): void;
}

const inMatch = (p: Phase | undefined): boolean => p === 'freeze' || p === 'live' || p === 'roundEnd';
const tokenKey = (id: string): string => `duel:token:${id}`;
export const hasSeat = (id: string): boolean => sessionStorage.getItem(tokenKey(id)) !== null;

/** One player's connection to one room, plus the prediction and smoothing that hide its delay. */
export class Game {
  link: Link = 'connecting';
  room: RoomMessage | null = null;
  seat = 0;
  colo = '';
  phase: Phase = 'lobby';
  phaseEndTick = 0;
  tick = 0;
  /** performance.now() when the last room message arrived, for counting down seat holds. */
  roomAt = 0;
  readonly prediction = new Prediction();
  readonly clock = new ServerClock();
  readonly opponent = new OpponentBuffer();
  opponentView: OpponentView | null = null;
  viewTick = 0;

  readonly stats = {
    pings: [] as number[], gaps: [] as number[], queueDepth: 0, stalledTicks: 0,
    loop: null as { p50: number; p95: number; max: number; rewindMs: number } | null,
    /** Distance between where we drew each of our bullets and where the server put it. */
    shotErrors: [] as number[],
  };

  /** Opponent shots and noises wait until the picture of the opponent reaches the moment they were made. */
  private delayed: { tick: number; e: GameEvent }[] = [];
  private ownShots = new Map<number, Shot>();

  private transport: Transport | null = null;
  private seq = 0;
  private outbox: Command[] = [];
  private accumulator = 0;
  private readonly aimKey = new AimKey();
  private lastSnapshotAt = 0;
  /** The life for which the view was last turned to face out of the spawn. */
  private facedLife: number | null = null;
  private retryUntil = 0;
  private retryDelay = 250;
  private retryTimer = 0;
  private readonly id: string;
  private readonly name: string;
  private readonly mouse: Mouse;
  private readonly keyboard: Keyboard;
  private readonly onChange: () => void;
  private readonly feedback: GameFeedback;

  constructor(id: string, name: string, mouse: Mouse, keyboard: Keyboard, feedback: GameFeedback, onChange: () => void) {
    this.id = id;
    this.name = name;
    this.mouse = mouse;
    this.keyboard = keyboard;
    this.feedback = feedback;
    this.onChange = onChange;
    this.connect();
  }

  get playing(): boolean {
    return this.link === 'joined' && inMatch(this.phase) && inMatch(this.room?.phase);
  }

  /** Ticks until the current part of the round ends. */
  get ticksLeft(): number {
    return Math.max(0, this.phaseEndTick - this.tick);
  }

  /** Also asks for a rematch, once a match has ended. */
  ready(value: boolean): void {
    this.transport?.send(JSON.stringify({ t: 'ready', value }));
  }

  /** The level of the bot we play against, or null against a person. */
  get bot(): BotLevel | null {
    return this.room?.players[1 - this.seat]?.bot ?? null;
  }

  setBot(level: BotLevel): void {
    this.transport?.send(JSON.stringify({ t: 'level', level }));
  }

  leave(): void {
    this.transport?.send(JSON.stringify({ t: 'leave' }));
    sessionStorage.removeItem(tokenKey(this.id));
  }

  dispose(): void {
    clearTimeout(this.retryTimer);
    this.transport?.close();
    this.transport = null;
  }

  // ---- Connection

  private connect(): void {
    const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
    this.transport = openWebSocket(`${scheme}://${location.host}/api/rooms/${this.id}/ws`, {
      onOpen: () => {
        const reconnectToken = sessionStorage.getItem(tokenKey(this.id)) ?? undefined;
        this.transport?.send(JSON.stringify({
          t: 'join', protocol: PROTOCOL_VERSION, mapHash: MAP_HASH, name: this.name, reconnectToken,
        }));
      },
      onMessage: (data) => (typeof data === 'string' ? this.onText(JSON.parse(data) as ServerMessage) : this.onSnapshot(data)),
      onClose: (code) => this.onClose(code),
    });
  }

  private onClose(code: number): void {
    this.transport = null;
    this.resetMotion();
    if (code === CLOSE.refused) return;
    const final: Partial<Record<number, Link>> = { [CLOSE.replaced]: 'replaced', [CLOSE.left]: 'left', [CLOSE.expired]: 'expired' };
    const now = performance.now();
    if (final[code]) {
      this.setLink(final[code]);
      return;
    }
    if (this.link !== 'reconnecting') {
      this.retryUntil = now + ROOM.seatHoldMs + 5000;
      this.retryDelay = 250;
      this.setLink('reconnecting');
    } else if (now > this.retryUntil) {
      this.setLink('lost');
      return;
    }
    this.retryTimer = window.setTimeout(() => this.connect(), this.retryDelay);
    this.retryDelay = Math.min(2000, this.retryDelay * 1.6);
  }

  private setLink(link: Link): void {
    this.link = link;
    this.onChange();
  }

  private onText(m: ServerMessage): void {
    switch (m.t) {
      case 'welcome':
        this.seat = m.seat;
        this.colo = m.colo || this.colo;
        sessionStorage.setItem(tokenKey(this.id), m.reconnectToken);
        this.resetMotion();
        this.seq = 0;
        // After a refresh, look where we were looking before.
        if (m.view && this.facedLife === null) {
          this.mouse.yaw = unpackYaw(m.view.yaw);
          this.mouse.pitch = unpackPitch(m.view.pitch);
          this.facedLife = m.view.life;
        }
        this.setLink('joined');
        break;
      case 'refused':
        sessionStorage.removeItem(tokenKey(this.id));
        this.setLink(m.code);
        break;
      case 'room':
        if (inMatch(m.phase) && !inMatch(this.room?.phase)) this.resetMotion();
        // Lives are counted from 0 again in a new match.
        if (this.room && this.room.match !== m.match) this.facedLife = null;
        this.prediction.seed = m.seed;
        this.prediction.seat = this.seat;
        this.room = m;
        this.roomAt = performance.now();
        // Within a match the snapshots lead, because they also carry the time this phase ends.
        if (!inMatch(m.phase) || !inMatch(this.phase)) this.phase = m.phase;
        this.onChange();
        break;
      case 'loop':
        this.stats.loop = m;
        break;
    }
  }

  private resetMotion(): void {
    this.prediction.reset();
    this.clock.reset();
    this.opponent.reset();
    this.opponentView = null;
    this.outbox = [];
    this.delayed = [];
    this.ownShots.clear();
    this.accumulator = 0;
    this.aimKey.reset();
    this.lastSnapshotAt = 0;
  }

  private onSnapshot(data: ArrayBuffer): void {
    const s = decodeSnapshot(data);
    if (!s) return;
    const now = performance.now();
    if (this.lastSnapshotAt > 0 && this.stats.gaps.length < 50_000) this.stats.gaps.push(now - this.lastSnapshotAt);
    this.lastSnapshotAt = now;
    this.tick = s.tick;
    this.phaseEndTick = s.phaseEndTick;
    this.stats.queueDepth = s.queueDepth;
    if (s.ping && s.ping.heldMs < 255) {
      const rtt = ((Math.round(now) - s.ping.stamp) & 0xffff) - s.ping.heldMs;
      if (rtt >= 0 && rtt < 10_000) this.stats.pings.push(rtt);
      if (this.stats.pings.length > 45) this.stats.pings.shift();
    }
    this.clock.onSnapshot(s.tick, now);
    this.prediction.onSnapshot(s.you, s.ackSeq);
    if (this.facedLife !== s.you.life) this.onSpawn(s.you.x, s.you.life);
    for (const e of s.events) this.onEvent(e, s.tick);
    if (s.opponent) this.opponent.push(s.tick, s.opponent);
    if (s.phase !== this.phase) {
      this.phase = s.phase;
      this.onChange();
    }
  }

  private onSpawn(x: number, life: number): void {
    const [a, b] = MAP.spawns;
    this.facedLife = life;
    // Shots and noises from the last round that were not shown yet.
    this.delayed = [];
    this.aimKey.reset();
    this.mouse.yaw = (Math.abs(a.x - x) < Math.abs(b.x - x) ? a : b).yaw;
    this.mouse.pitch = 0;
    this.feedback.spawned();
  }

  private onEvent(e: GameEvent, tick: number): void {
    if (e.t !== 'shot' && e.t !== 'noise') return this.feedback.event(e);
    if (e.t === 'noise' || e.seat !== this.seat) {
      this.delayed.push({ tick, e });
      return;
    }
    // Our own shot is already on screen. Only check that both sides agree on it.
    const mine = this.ownShots.get(e.number);
    this.ownShots.delete(e.number);
    if (!mine) return;
    const [ox, oy, oz] = mine.origin;
    const [dx, dy, dz] = mine.dir;
    const along = (e.x - ox) * dx + (e.y - oy) * dy + (e.z - oz) * dz;
    this.stats.shotErrors.push(Math.hypot(e.x - ox - dx * along, e.y - oy - dy * along, e.z - oz - dz * along));
  }

  get ping(): number {
    return percentile(this.stats.pings, 0.5);
  }

  // ---- Every frame

  /** Returns the camera position, or null when there is nothing to show yet. */
  frame(now: number, frameMs: number): { x: number; y: number; z: number } | null {
    if (!this.playing) return null;
    // A connection can die without closing. During play the server is never silent this long.
    if (this.lastSnapshotAt > 0 && now - this.lastSnapshotAt > 5000) {
      this.transport?.close();
      this.onClose(1006);
      return null;
    }
    this.viewTick = this.clock.viewTick(now);
    this.opponentView = this.opponent.at(this.viewTick);
    this.accumulator = Math.min(this.accumulator + frameMs, 250);
    while (this.accumulator >= TICK_MS) {
      this.accumulator -= TICK_MS;
      this.step();
    }
    while (this.delayed[0] && this.delayed[0].tick <= this.viewTick) this.feedback.event(this.delayed.shift()!.e);
    return this.prediction.eye(this.accumulator / TICK_MS, frameMs / 1000);
  }

  private step(): void {
    if (!this.prediction.canPredict) {
      if (this.prediction.state) this.stats.stalledTicks++;
      return;
    }
    // Read even when it is not used, or a click during the countdown would fire at the start.
    const buttons = this.aimKey.read(this.keyboard.take(), this.prediction.state);
    const command: Command = {
      seq: ++this.seq,
      buttons: buttonsIn(this.phase, buttons, this.prediction.state!.slot),
      yaw: packYaw(this.mouse.yaw),
      pitch: packPitch(this.mouse.pitch),
      viewTime: Math.round((this.opponentView?.tick ?? this.viewTick) * 256),
    };
    const shot = this.prediction.apply(command);
    if (shot) {
      this.ownShots.set(shot.number, shot);
      this.feedback.fired(shot);
    }
    if (this.prediction.state) this.feedback.stepped(this.prediction.state);
    this.outbox.push(command);
    if (this.outbox.length >= NET.commandsPerPacket) {
      this.transport?.send(encodeInput({
        lastTick: this.tick, pingStamp: Math.round(performance.now()) & 0xffff, commands: this.outbox,
      }));
      this.outbox = [];
    }
  }
}
