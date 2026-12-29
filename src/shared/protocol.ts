import { BODY, COMBAT, isBotLevel, KNIFE, NET, ROOM, type BotLevel, type Slot } from './config.ts';
import { PARTS, type Part } from './hitboxes.ts';
import type { RoundResult } from './match.ts';
import { ALL_BUTTONS } from './movement.ts';
import type { PlayerState } from './player.ts';
import { NOISES, type Noise } from './sounds.ts';

/* Lobby messages are JSON text. Game messages are little-endian binary. */

export const MSG_INPUT = 1;
export const MSG_SNAPSHOT = 2;

export const PHASES = ['lobby', 'freeze', 'live', 'roundEnd', 'paused', 'ended'] as const;
export type Phase = (typeof PHASES)[number];

// ---- Lobby: client to server

export type ClientMessage =
  | { t: 'join'; protocol: number; mapHash: string; name: string; reconnectToken?: string }
  | { t: 'ready'; value: boolean }
  /** Changes how well the bot plays. Only between matches. */
  | { t: 'level'; level: BotLevel }
  | { t: 'leave' };

/** Drops control and direction-override characters. The page still escapes names when showing them. */
export const cleanName = (raw: string): string =>
  raw.replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim().slice(0, ROOM.maxNameLength) || 'Player';

export function parseClientMessage(text: string): ClientMessage | null {
  let m: unknown;
  try {
    m = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof m !== 'object' || m === null) return null;
  const o = m as Record<string, unknown>;
  switch (o.t) {
    case 'join': {
      if (typeof o.protocol !== 'number' || typeof o.mapHash !== 'string' || typeof o.name !== 'string') return null;
      const out: ClientMessage = { t: 'join', protocol: o.protocol, mapHash: o.mapHash, name: cleanName(o.name) };
      if (typeof o.reconnectToken === 'string') out.reconnectToken = o.reconnectToken;
      return out;
    }
    case 'ready':
      return typeof o.value === 'boolean' ? { t: 'ready', value: o.value } : null;
    case 'level':
      return isBotLevel(o.level) ? { t: 'level', level: o.level } : null;
    case 'leave':
      return { t: 'leave' };
    default:
      return null;
  }
}

// ---- Lobby: server to client

export type RefusalCode = 'full' | 'expired' | 'version' | 'map';
export type EndReason = 'score' | 'forfeit' | 'left' | 'idle';

export interface PlayerInfo {
  name: string;
  connected: boolean;
  ready: boolean;
  /** Null for a person. */
  bot: BotLevel | null;
}

export interface RoundInfo {
  /** From 1. A replayed round keeps its number. */
  number: number;
  /** Play time the round gets when the freeze ends. */
  liveTicks: number;
  /** Set while the result is on screen. */
  result: RoundResult | null;
}

export interface RoomMessage {
  t: 'room';
  phase: Phase;
  players: [PlayerInfo | null, PlayerInfo | null];
  score: [number, number];
  /** Null outside a match. */
  round: RoundInfo | null;
  /** Goes up with every new match. */
  match: number;
  /** Both sides work out each bullet's random spread from this. */
  seed: number;
  /** Milliseconds until each missing player loses their seat. */
  holdMs: [number | null, number | null];
  end: { winner: number | null; reason: EndReason } | null;
}

/** Where a returning player was looking, and in which life. */
export interface SavedView {
  yaw: number;
  pitch: number;
  life: number;
}

export type ServerMessage =
  | { t: 'welcome'; seat: number; reconnectToken: string; view: SavedView | null; colo: string }
  | { t: 'refused'; code: RefusalCode }
  | RoomMessage
  /** Server timer gaps, and the furthest any shot was rewound, over the last 5 s. */
  | { t: 'loop'; p50: number; p95: number; max: number; rewindMs: number };

/** WebSocket close codes the client treats as final (no automatic reconnect). */
export const CLOSE = { refused: 4000, replaced: 4001, left: 4002, expired: 4003 } as const;

// ---- Input

export interface Command {
  seq: number;
  buttons: number;
  yaw: number;
  pitch: number;
  /** Opponent time shown on screen, in 1/256 tick. The server rewinds the target to it. */
  viewTime: number;
}

export interface InputPacket {
  lastTick: number;
  pingStamp: number;
  commands: Command[];
}

const INPUT_HEADER = 12;
const COMMAND_BYTES = 10;
const MAX_COMMANDS = 4;

export function encodeInput(p: InputPacket): ArrayBuffer {
  const buf = new ArrayBuffer(INPUT_HEADER + p.commands.length * COMMAND_BYTES);
  const v = new DataView(buf);
  v.setUint8(0, MSG_INPUT);
  v.setUint8(1, p.commands.length);
  v.setUint32(2, p.commands[0]?.seq ?? 0, true);
  v.setUint32(6, p.lastTick, true);
  v.setUint16(10, p.pingStamp & 0xffff, true);
  let o = INPUT_HEADER;
  for (const c of p.commands) {
    v.setUint16(o, c.buttons, true);
    v.setUint16(o + 2, c.yaw, true);
    v.setInt16(o + 4, c.pitch, true);
    v.setUint32(o + 6, c.viewTime, true);
    o += COMMAND_BYTES;
  }
  return buf;
}

/** Returns null for anything malformed. All fields are integers, so NaN and Infinity cannot occur. */
export function decodeInput(buf: ArrayBuffer): InputPacket | null {
  if (buf.byteLength < INPUT_HEADER || buf.byteLength > NET.maxMessageBytes) return null;
  const v = new DataView(buf);
  const count = v.getUint8(1);
  if (v.getUint8(0) !== MSG_INPUT || count < 1 || count > MAX_COMMANDS) return null;
  if (buf.byteLength !== INPUT_HEADER + count * COMMAND_BYTES) return null;
  const firstSeq = v.getUint32(2, true);
  if (firstSeq < 1 || firstSeq > 0xffffff00) return null;
  const commands: Command[] = [];
  for (let i = 0; i < count; i++) {
    const o = INPUT_HEADER + i * COMMAND_BYTES;
    commands.push({
      seq: firstSeq + i,
      buttons: v.getUint16(o, true) & ALL_BUTTONS,
      yaw: v.getUint16(o + 2, true),
      pitch: Math.max(-32767, v.getInt16(o + 4, true)),
      viewTime: v.getUint32(o + 6, true),
    });
  }
  return { lastTick: v.getUint32(6, true), pingStamp: v.getUint16(10, true), commands };
}

// ---- Snapshot

export interface OpponentState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  crouch: number;
  grounded: boolean;
  alive: boolean;
  slot: Slot;
}

export type HitTarget = 'none' | 'world' | 'player';
const TARGETS: readonly HitTarget[] = ['none', 'world', 'player'];

/** Things that happened since the previous snapshot. Each one is sent exactly once. */
export type GameEvent =
  /** Both players. The end point is where the server says the bullet stopped. */
  | { t: 'shot'; seat: number; slot: Slot; number: number; x: number; y: number; z: number; target: HitTarget }
  /** Only the shooter. */
  | { t: 'hit'; part: Part; damage: number; armoured: boolean; kill: boolean }
  /** Only the victim. The angle points at the attacker, in world yaw. */
  | { t: 'damaged'; part: Part; damage: number; fromYaw: number }
  /** Both players. */
  | { t: 'kill'; seat: number; slot: Slot; headshot: boolean }
  /** Only the other player, and only when close enough to be heard. */
  | { t: 'noise'; noise: Noise; x: number; y: number; z: number };

export interface Snapshot {
  tick: number;
  ackSeq: number;
  queueDepth: number;
  /** Echo of the client's stamp and how long the server held it, or null before the first input. */
  ping: { stamp: number; heldMs: number } | null;
  phase: Phase;
  phaseEndTick: number;
  you: PlayerState;
  opponent: OpponentState | null;
  events: GameEvent[];
}

const SNAP_HEADER = 19;
const YOU_BYTES = 50;
const OPP_BYTES = 18;
const FLAG_OPPONENT = 1;
const FLAG_PING = 2;
const EVENT_IDS = { shot: 1, hit: 2, damaged: 3, kill: 4, noise: 5 } as const;
const EVENT_BYTES = { shot: 10, hit: 4, damaged: 5, kill: 4, noise: 8 } as const;
const MAX_EVENTS = 60;

const mm = (m: number): number => Math.max(-32767, Math.min(32767, Math.round(m * 1000)));
const u8 = (n: number): number => Math.max(0, Math.min(255, Math.round(n)));
/** Anything unknown is the knife, which can do the least from afar. */
const slotOf = (n: number): Slot => (n === 0 || n === 1 ? n : KNIFE);
const bits = (...flags: boolean[]): number => flags.reduce((n, f, i) => n | (f ? 1 << i : 0), 0);

/** Walks through a buffer, so the field order is written down once for each direction. */
class Cursor {
  private o = 0;
  private readonly v: DataView;
  constructor(v: DataView) {
    this.v = v;
  }
  get offset(): number {
    return this.o;
  }
  private next(n: number): number {
    this.o += n;
    return this.o - n;
  }
  pu8 = (n: number): void => this.v.setUint8(this.next(1), n);
  pu16 = (n: number): void => this.v.setUint16(this.next(2), n, true);
  pi16 = (n: number): void => this.v.setInt16(this.next(2), n, true);
  pu32 = (n: number): void => this.v.setUint32(this.next(4), n, true);
  pf32 = (n: number): void => this.v.setFloat32(this.next(4), n, true);
  u8 = (): number => this.v.getUint8(this.next(1));
  u16 = (): number => this.v.getUint16(this.next(2), true);
  i16 = (): number => this.v.getInt16(this.next(2), true);
  u32 = (): number => this.v.getUint32(this.next(4), true);
  f32 = (): number => this.v.getFloat32(this.next(4), true);
}

function putYou(c: Cursor, p: PlayerState): void {
  for (const n of [p.x, p.y, p.z, p.vx, p.vy, p.vz]) c.pf32(n);
  c.pu8(bits(p.grounded, p.jumpHeld, p.triggerUsed, p.helmet) | (p.slot << 4));
  for (const n of [p.crouch, p.hp, p.armour, p.mags[0], p.mags[1], p.spare[0], p.spare[1], p.action, p.actionTicks, p.aim]) c.pu8(n);
  c.pi16(p.cooldown);
  c.pu16(p.recoil);
  c.pu16(p.bloom);
  c.pi16(p.flinchUp);
  c.pi16(p.flinchRight);
  c.pu16(p.slow);
  c.pu16(p.shotNumber);
  c.pu8(p.life);
}

function getYou(c: Cursor): PlayerState {
  const [x, y, z, vx, vy, vz] = [c.f32(), c.f32(), c.f32(), c.f32(), c.f32(), c.f32()];
  const f = c.u8();
  const crouch = Math.min(BODY.crouchTicks, c.u8());
  const [hp, armour] = [c.u8(), c.u8()];
  const mags: [number, number] = [c.u8(), c.u8()];
  const spare: [number, number] = [c.u8(), c.u8()];
  const [action, actionTicks] = [c.u8(), c.u8()];
  const aim = Math.min(COMBAT.aimTicks, c.u8());
  const cooldown = c.i16();
  const [recoil, bloom] = [c.u16(), c.u16()];
  const [flinchUp, flinchRight] = [c.i16(), c.i16()];
  const [slow, shotNumber] = [c.u16(), c.u16()];
  return {
    x, y, z, vx, vy, vz, crouch, slow, hp, armour, mags, spare, action, actionTicks, aim, cooldown, recoil, bloom,
    flinchUp, flinchRight, shotNumber, life: c.u8(),
    grounded: (f & 1) !== 0, jumpHeld: (f & 2) !== 0, triggerUsed: (f & 4) !== 0, helmet: (f & 8) !== 0, slot: slotOf(f >> 4),
  };
}

function putEvent(c: Cursor, e: GameEvent): void {
  c.pu8(EVENT_IDS[e.t]);
  switch (e.t) {
    case 'shot':
      c.pu8(e.seat | (e.slot << 1) | (TARGETS.indexOf(e.target) << 3));
      c.pu16(e.number);
      for (const n of [e.x, e.y, e.z]) c.pi16(mm(n));
      break;
    case 'hit':
      c.pu8(PARTS.indexOf(e.part));
      c.pu8(u8(e.damage));
      c.pu8(bits(e.armoured, e.kill));
      break;
    case 'damaged':
      c.pu8(PARTS.indexOf(e.part));
      c.pu8(u8(e.damage));
      c.pu16(e.fromYaw);
      break;
    case 'kill':
      c.pu8(e.seat);
      c.pu8(e.slot);
      c.pu8(bits(e.headshot));
      break;
    case 'noise':
      c.pu8(NOISES.indexOf(e.noise));
      for (const n of [e.x, e.y, e.z]) c.pi16(mm(n));
  }
}

function getEvent(c: Cursor): GameEvent | null {
  const id = c.u8();
  if (id === EVENT_IDS.shot) {
    const f = c.u8();
    const number = c.u16();
    const [x, y, z] = [c.i16() / 1000, c.i16() / 1000, c.i16() / 1000];
    return { t: 'shot', seat: f & 1, slot: slotOf((f >> 1) & 3), number, x, y, z, target: TARGETS[f >> 3] ?? 'none' };
  }
  if (id === EVENT_IDS.kill) return { t: 'kill', seat: c.u8() & 1, slot: slotOf(c.u8()), headshot: c.u8() !== 0 };
  if (id === EVENT_IDS.noise) {
    const noise = NOISES[c.u8()];
    const [x, y, z] = [c.i16() / 1000, c.i16() / 1000, c.i16() / 1000];
    return noise ? { t: 'noise', noise, x, y, z } : null;
  }
  if (id !== EVENT_IDS.hit && id !== EVENT_IDS.damaged) return null;
  const part = PARTS[c.u8()];
  const damage = c.u8();
  if (!part) return null;
  if (id === EVENT_IDS.damaged) return { t: 'damaged', part, damage, fromYaw: c.u16() };
  const f = c.u8();
  return { t: 'hit', part, damage, armoured: (f & 1) !== 0, kill: (f & 2) !== 0 };
}

export function encodeSnapshot(s: Snapshot): ArrayBuffer {
  const events = s.events.slice(0, MAX_EVENTS);
  const size = events.reduce((n, e) => n + EVENT_BYTES[e.t], 1);
  const buf = new ArrayBuffer(SNAP_HEADER + YOU_BYTES + (s.opponent ? OPP_BYTES : 0) + size);
  const c = new Cursor(new DataView(buf));
  c.pu8(MSG_SNAPSHOT);
  c.pu8(bits(s.opponent !== null, s.ping !== null));
  c.pu32(s.tick);
  c.pu32(s.ackSeq);
  c.pu8(u8(s.queueDepth));
  c.pu16(s.ping?.stamp ?? 0);
  c.pu8(u8(s.ping?.heldMs ?? 0));
  c.pu8(PHASES.indexOf(s.phase));
  c.pu32(s.phaseEndTick);
  putYou(c, s.you);
  const e = s.opponent;
  if (e) {
    for (const n of [e.x, e.y, e.z, e.vx, e.vy, e.vz]) c.pi16(mm(n));
    c.pu16(e.yaw);
    c.pi16(e.pitch);
    c.pu8(e.crouch);
    c.pu8(bits(e.grounded, e.alive) | (e.slot << 2));
  }
  c.pu8(events.length);
  for (const ev of events) putEvent(c, ev);
  return buf;
}

export function decodeSnapshot(buf: ArrayBuffer): Snapshot | null {
  if (buf.byteLength < SNAP_HEADER + YOU_BYTES + 1) return null;
  const c = new Cursor(new DataView(buf));
  if (c.u8() !== MSG_SNAPSHOT) return null;
  const flags = c.u8();
  const hasOpponent = (flags & FLAG_OPPONENT) !== 0;
  if (buf.byteLength < SNAP_HEADER + YOU_BYTES + (hasOpponent ? OPP_BYTES : 0) + 1) return null;
  const [tick, ackSeq, queueDepth, stamp, heldMs] = [c.u32(), c.u32(), c.u8(), c.u16(), c.u8()];
  const phase = PHASES[c.u8()];
  const phaseEndTick = c.u32();
  if (!phase) return null;
  const you = getYou(c);
  let opponent: OpponentState | null = null;
  if (hasOpponent) {
    const [x, y, z, vx, vy, vz] = [c.i16(), c.i16(), c.i16(), c.i16(), c.i16(), c.i16()].map((n) => n / 1000) as [number, number, number, number, number, number];
    const [yaw, pitch, crouch, f] = [c.u16(), c.i16(), Math.min(BODY.crouchTicks, c.u8()), c.u8()];
    opponent = { x, y, z, vx, vy, vz, yaw, pitch, crouch, grounded: (f & 1) !== 0, alive: (f & 2) !== 0, slot: slotOf(f >> 2) };
  }
  const events: GameEvent[] = [];
  try {
    for (let n = c.u8(); n > 0; n--) {
      const e = getEvent(c);
      if (!e) return null;
      events.push(e);
    }
  } catch {
    return null; // Ran past the end.
  }
  if (c.offset !== buf.byteLength) return null;
  return {
    tick, ackSeq, queueDepth, ping: flags & FLAG_PING ? { stamp, heldMs } : null, phase, phaseEndTick, you, opponent, events,
  };
}
