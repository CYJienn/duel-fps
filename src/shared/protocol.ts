import { BOMB_STATES, type Bomb } from './bomb.ts';
import { BODY, COMBAT, GRENADE, isBotLevel, isMode, isPrimary, KNIFE, MATCH, NET, ROOM, SEATS, TEAM, WEAPONS, type BotLevel, type GunSlot, type Length, type Mode, type Slot, type Team, type TeamSize, type ThrownSlot } from './config.ts';
import { PARTS, type Part } from './hitboxes.ts';
import { lookFrom, type Look } from './look.ts';
import { isMapId, ZONES, type MapId, type Vec3 } from './map.ts';
import type { RoundResult, Rules } from './match.ts';
import { ALL_BUTTONS } from './movement.ts';
import type { PlayerState } from './player.ts';
import { isGood, type Good } from './shop.ts';
import { NOISES, type Noise } from './sounds.ts';

/* Lobby messages are JSON text. Game messages are little-endian binary. */

export const MSG_INPUT = 1;
export const MSG_SNAPSHOT = 2;

export const PHASES = ['lobby', 'freeze', 'live', 'roundEnd', 'paused', 'ended'] as const;
export type Phase = (typeof PHASES)[number];

// ---- Lobby: client to server

/** What the owner of the room chooses. */
export interface Setup {
  /** Players in each team. */
  size: TeamSize;
  mode: Mode;
  map: MapId | 'random';
  /** Rounds that win a match. */
  length: Length | 'random';
  /** The team that has the bomb first. */
  first: Team | 'random';
  /** The maps are decorated for Chinese New Year. */
  newYear: boolean;
}

export type ClientMessage =
  /** browser: a random word that this browser has made up for itself, so that somebody who was sent away stays away. */
  | { t: 'join'; protocol: number; mapHash: string; name: string; look: Look; reconnectToken?: string; browser?: string }
  | { t: 'look'; look: Look }
  /** Move to another place. To a place somebody has: asks them, and they say yes by asking for ours. */
  | { t: 'sit'; seat: number }
  /** Only the owner, and only between matches. */
  | { t: 'setup'; setup: Setup }
  /** The owner puts a bot on an empty place, changes how good it is, or takes it away with null. Without a seat: on all empty places, or all bots. */
  | { t: 'bot'; seat: number | null; level: BotLevel | null }
  | { t: 'start' }
  /** Between two matches: we can begin, or not yet. */
  | { t: 'ready'; on: boolean }
  /** Only the owner: sends a person away, or makes them the owner. */
  | { t: 'kick' | 'host'; seat: number }
  /** This browser has the map and could play on it. */
  | { t: 'loaded'; map: MapId }
  /** Whose eyes to look through while dead or watching. */
  | { t: 'watch'; seat: number }
  | { t: 'buy'; good: Good }
  | { t: 'leave' };

const seatFrom = (v: unknown): number | null => (Number.isInteger(v) && (v as number) >= 0 && (v as number) < SEATS ? (v as number) : null);

export function setupFrom(raw: unknown): Setup | null {
  if (typeof raw !== 'object' || raw === null) return null;
  // Browsers keep the last choice. An old one lacks what has been added since.
  const { size, mode = 'classic', map, length = 7, first = 'random', newYear = false } = raw as Record<string, unknown>;
  if (!TEAM.sizes.includes(size as TeamSize) || !isMode(mode) || !(map === 'random' || isMapId(map))) return null;
  if (!(length === 'random' || MATCH.lengths.includes(length as Length)) || !(first === 'random' || first === 0 || first === 1) || typeof newYear !== 'boolean') return null;
  return { size: size as TeamSize, mode, map, length: length as Setup['length'], first, newYear };
}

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
      const out: ClientMessage = { t: 'join', protocol: o.protocol, mapHash: o.mapHash, name: cleanName(o.name), look: lookFrom(o.look) };
      if (typeof o.reconnectToken === 'string') out.reconnectToken = o.reconnectToken;
      if (typeof o.browser === 'string' && /^[\w-]{16,40}$/.test(o.browser)) out.browser = o.browser;
      return out;
    }
    case 'look':
      return { t: 'look', look: lookFrom(o.look) };
    case 'sit':
    case 'kick':
    case 'host':
    case 'watch': {
      const seat = seatFrom(o.seat);
      return seat === null ? null : { t: o.t, seat };
    }
    case 'setup': {
      const setup = setupFrom(o.setup);
      return setup && { t: 'setup', setup };
    }
    case 'bot': {
      const seat = o.seat === null ? null : seatFrom(o.seat);
      if ((seat === null && o.seat !== null) || (o.level !== null && !isBotLevel(o.level))) return null;
      return { t: 'bot', seat, level: o.level };
    }
    case 'start':
      return { t: 'start' };
    case 'ready':
      return typeof o.on === 'boolean' ? { t: 'ready', on: o.on } : null;
    case 'buy':
      return isGood(o.good) ? { t: 'buy', good: o.good } : null;
    case 'loaded':
      return isMapId(o.map) ? { t: 'loaded', map: o.map } : null;
    case 'leave':
      return { t: 'leave' };
    default:
      return null;
  }
}

// ---- Lobby: server to client

export type RefusalCode = 'full' | 'expired' | 'version' | 'map' | 'kicked';
export type EndReason = 'score' | 'forfeit' | 'left' | 'idle';

export interface PlayerInfo {
  name: string;
  look: Look;
  /** Null for a person. */
  bot: BotLevel | null;
  /** A bot that finishes the match for somebody who has left. After the match the place is empty again. */
  gone: boolean;
  connected: boolean;
  /** They have said that the next match can begin. The owner says so with the start. */
  ready: boolean;
  /** Their browser does not have the map yet. */
  loading: boolean;
  /** Milliseconds until a missing person loses the place. */
  holdMs: number | null;
  /** The place this person has asked for. */
  wants: number | null;
  kills: number;
  deaths: number;
  assists: number;
}

export interface RoundInfo extends Rules {
  /** From 1. */
  number: number;
  /** Which of the map's layouts is used. Null for the defenders: it would tell them where the attackers start. */
  layout: number | null;
  /** Play time the round gets when the freeze ends. */
  liveTicks: number;
  /** Set while the result is on screen. */
  result: RoundResult | null;
}

export interface RoomMessage {
  t: 'room';
  phase: Phase;
  setup: Setup;
  /** The map of this match. Between two matches the next one, also when it is drawn, so that everybody can load it. */
  map: MapId;
  /** The seat that may change the setup and start. */
  owner: number | null;
  /** Both teams and the spectators, by seat. */
  seats: (PlayerInfo | null)[];
  /** Rounds won, by team. */
  score: [number, number];
  /** Null outside a match. */
  round: RoundInfo | null;
  /** Goes up with every new match. */
  match: number;
  /** Both sides work out each bullet's random spread from this. */
  seed: number;
  end: { winner: Team | null; reason: EndReason } | null;
}

/** Where a returning player was looking, and in which life. */
export interface SavedView {
  yaw: number;
  pitch: number;
  life: number;
}

/** A gun on the floor. */
export interface Item {
  id: number;
  gun: GunSlot;
  x: number;
  y: number;
  z: number;
}

/** What lies on the floor, for everybody: guns, and where somebody has fallen in this round. Sent when it changes. */
export interface FloorMessage {
  t: 'floor';
  items: Item[];
  /** Our own team, and the enemies whom our team has taken down. Whom their own bomb has killed we are not told. */
  fallen: { seat: number; x: number; z: number }[];
}

/** The table of players, by seat. Sent when it changes. */
export interface TableMessage {
  t: 'table';
  /** Kills, deaths and assists. */
  tally: (readonly [number, number, number] | null)[];
  /** Dollars, only of our own team. */
  money: (number | null)[];
  /** We can buy something now. */
  shop: boolean;
}

export type ServerMessage =
  | FloorMessage
  | TableMessage
  | { t: 'welcome'; seat: number; reconnectToken: string; view: SavedView | null; colo: string }
  /** We have moved to another place. */
  | { t: 'seat'; seat: number }
  | { t: 'refused'; code: RefusalCode }
  | RoomMessage
  /** Server timer gaps, and the furthest any shot was rewound, over the last 5 s. */
  | { t: 'loop'; p50: number; p95: number; max: number; rewindMs: number };

/** WebSocket close codes the client treats as final (no automatic reconnect). */
export const CLOSE = { refused: 4000, replaced: 4001, left: 4002, expired: 4003, kicked: 4004 } as const;

// ---- Input

export interface Command {
  seq: number;
  buttons: number;
  yaw: number;
  pitch: number;
  /** The moment at which the others are shown on screen, in 1/256 tick. The server rewinds them to it. */
  viewTime: number;
}

export interface InputPacket {
  lastTick: number;
  pingStamp: number;
  commands: Command[];
}

const INPUT_HEADER = 12;
const COMMAND_BYTES = 12;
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
    v.setUint32(o, c.buttons, true);
    v.setUint16(o + 4, c.yaw, true);
    v.setInt16(o + 6, c.pitch, true);
    v.setUint32(o + 8, c.viewTime, true);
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
      buttons: v.getUint32(o, true) & ALL_BUTTONS,
      yaw: v.getUint16(o + 4, true),
      pitch: Math.max(-32767, v.getInt16(o + 6, true)),
      viewTime: v.getUint32(o + 8, true),
    });
  }
  return { lastTick: v.getUint32(6, true), pingStamp: v.getUint16(10, true), commands };
}

// ---- Snapshot

/** What is seen of somebody else. */
export interface BodyState {
  seat: number;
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
  helmet: boolean;
  /** Both hands at the bomb. */
  busy: boolean;
  slot: Slot;
  /** Only for team-mates and spectators. 0 means unknown. */
  hp: number;
}

/** An enemy on the small map. */
export interface Mark {
  seat: number;
  /** Somebody in the team sees them now. Otherwise this is where they were last seen. */
  seen: boolean;
  x: number;
  z: number;
  /** Ticks since they were last seen. */
  age: number;
}

/** What killed somebody. */
export type Weapon = Slot | 'bomb';

export type HitTarget = 'none' | 'world' | 'player';
const TARGETS: readonly HitTarget[] = ['none', 'world', 'player'];

/** Things that happened since the previous snapshot. Each one is sent exactly once. */
export type GameEvent =
  /** Everybody. From the shooter to where the server says the bullet stopped. The start is rough when the shooter is hidden. */
  | { t: 'shot'; seat: number; slot: Slot; number: number; from: Vec3; to: Vec3; target: HitTarget }
  /** The shooter and whoever looks through their eyes. */
  | { t: 'hit'; part: Part; damage: number; armoured: boolean; kill: boolean; blast?: boolean }
  /** The victim likewise. The angle points at the attacker, in world yaw. */
  | { t: 'damaged'; part: Part; damage: number; fromYaw: number }
  /** Everybody. The seat is null when the bomb did it. helpers: who else has hurt the victim enough for an assist. headshot: to the head, or with the knife from behind. streak: how many enemies this player has taken down in this round, with this one. 0 when it was no enemy. */
  | { t: 'kill'; seat: number | null; victim: number; weapon: Weapon; headshot: boolean; helpers: readonly number[]; streak: number }
  /** Everybody. This player has taken down the whole other team in this round. */
  | { t: 'ace'; seat: number }
  /** Only those close enough to hear it. */
  | { t: 'noise'; seat: number; noise: Noise; x: number; y: number; z: number }
  /** A grenade flies from here on. Team-mates at once, enemies as soon as they can see or hear it. left: steps until it goes off. */
  | { t: 'thrown'; id: number; seat: number; slot: ThrownSlot; left: number; at: Vec3; vel: Vec3 }
  /** Everybody. It went off here. */
  | { t: 'burst'; id: number; seat: number; slot: ThrownSlot; x: number; y: number; z: number }
  /** Whoever is blinded, and all who look through their eyes. */
  | { t: 'blinded'; ms: number };

export interface Snapshot {
  tick: number;
  ackSeq: number;
  queueDepth: number;
  /** Echo of the client's stamp and how long the server held it, or null before the first input. */
  ping: { stamp: number; heldMs: number } | null;
  phase: Phase;
  phaseEndTick: number;
  /** Null for a spectator. */
  you: PlayerState | null;
  /** Somebody else through whose eyes we look. */
  eyes: { seat: number; state: PlayerState } | null;
  /** Everybody else we may know about. Whoever is missing is hidden. */
  bodies: BodyState[];
  /** Bit by seat. */
  alive: number;
  marks: Mark[];
  /** Null when our team does not know where it is. */
  bomb: Bomb | null;
  events: GameEvent[];
}

const FLAG = { ping: 1, you: 2, eyes: 4, bomb: 8 } as const;
const EVENT_IDS = { shot: 1, hit: 2, damaged: 3, kill: 4, noise: 5, thrown: 6, burst: 7, blinded: 8, ace: 9 } as const;
const MAX_EVENTS = 120;
const NOBODY = 15;
const BOMB_WEAPON = 7;
/** Enough for every body, mark and event of one snapshot. */
const scratch = new DataView(new ArrayBuffer(8192));

/** Positions in 1/512 m, which reaches 64 m from the middle. */
const at = (m: number): number => Math.max(-32767, Math.min(32767, Math.round(m * 512)));
const mm = (m: number): number => Math.max(-32767, Math.min(32767, Math.round(m * 1000)));
const u8 = (n: number): number => Math.max(0, Math.min(255, Math.round(n)));
/** Anything unknown is the knife, which can do the least from afar. */
const thrownSlot = (n: number): ThrownSlot => (n > GRENADE ? 6 : 5);
const slotOf = (n: number): Slot => (n >= 0 && n < WEAPONS.length ? (n as Slot) : KNIFE);
/** The big gun as one number. 0 stands for none. */
const NO_GUN = 0;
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
  c.pu8(p.primary === null ? NO_GUN : p.primary + 1);
  for (const n of [p.crouch, p.hp, p.armour, p.mags[0], p.mags[1], p.spare[0], p.spare[1], p.pouch[0] | (p.pouch[1] << 4), p.action, p.aim]) c.pu8(n);
  c.pu16(p.actionTicks);
  c.pi16(p.cooldown);
  c.pu16(p.recoil);
  c.pu16(p.bloom);
  c.pi16(p.flinchUp);
  c.pi16(p.flinchRight);
  c.pu16(p.slow);
  c.pu16(p.shotNumber);
  c.pu8(p.life);
  c.pu16(p.use);
}

function getYou(c: Cursor): PlayerState {
  const [x, y, z, vx, vy, vz] = [c.f32(), c.f32(), c.f32(), c.f32(), c.f32(), c.f32()];
  const f = c.u8();
  const gun = c.u8() - 1;
  const crouch = Math.min(BODY.crouchTicks, c.u8());
  const [hp, armour] = [c.u8(), c.u8()];
  const mags: [number, number] = [c.u8(), c.u8()];
  const spare: [number, number] = [c.u8(), c.u8()];
  const carried = c.u8();
  const pouch: [number, number] = [carried & 15, carried >> 4];
  const action = c.u8();
  const aim = Math.min(COMBAT.aimTicks, c.u8());
  const actionTicks = c.u16();
  const cooldown = c.i16();
  const [recoil, bloom] = [c.u16(), c.u16()];
  const [flinchUp, flinchRight] = [c.i16(), c.i16()];
  const [slow, shotNumber] = [c.u16(), c.u16()];
  return {
    x, y, z, vx, vy, vz, crouch, slow, hp, armour, primary: isPrimary(gun) ? gun : null, mags, spare, pouch, action, actionTicks, aim, cooldown, recoil, bloom,
    flinchUp, flinchRight, shotNumber, life: c.u8(), use: c.u16(),
    grounded: (f & 1) !== 0, jumpHeld: (f & 2) !== 0, triggerUsed: (f & 4) !== 0, helmet: (f & 8) !== 0, slot: slotOf(f >> 4),
  };
}

const putPlace = (c: Cursor, x: number, y: number, z: number): void => {
  c.pi16(at(x));
  c.pi16(at(y));
  c.pi16(at(z));
};
const getPlace = (c: Cursor): [number, number, number] => [c.i16() / 512, c.i16() / 512, c.i16() / 512];

function putBody(c: Cursor, b: BodyState): void {
  c.pu8(b.seat);
  putPlace(c, b.x, b.y, b.z);
  for (const n of [b.vx, b.vy, b.vz]) c.pi16(mm(n));
  c.pu16(b.yaw);
  c.pi16(b.pitch);
  c.pu8(b.crouch);
  c.pu8(bits(b.grounded, b.alive, b.helmet, b.busy) | (b.slot << 4));
  c.pu8(u8(b.hp));
}

function getBody(c: Cursor): BodyState {
  const seat = c.u8();
  const [x, y, z] = getPlace(c);
  const [vx, vy, vz] = [c.i16() / 1000, c.i16() / 1000, c.i16() / 1000];
  const [yaw, pitch, crouch, f, hp] = [c.u16(), c.i16(), Math.min(BODY.crouchTicks, c.u8()), c.u8(), c.u8()];
  return {
    seat, x, y, z, vx, vy, vz, yaw, pitch, crouch, hp, slot: slotOf(f >> 4),
    grounded: (f & 1) !== 0, alive: (f & 2) !== 0, helmet: (f & 4) !== 0, busy: (f & 8) !== 0,
  };
}

function putBomb(c: Cursor, b: Bomb): void {
  c.pu8(BOMB_STATES.indexOf(b.state) | ((b.zone ? ZONES.indexOf(b.zone) + 1 : 0) << 4) | (b.half ? 128 : 0));
  c.pu8(b.seat ?? NOBODY);
  putPlace(c, b.x, b.y, b.z);
  c.pu32(b.endTick);
}

function getBomb(c: Cursor): Bomb {
  const [f, seat] = [c.u8(), c.u8()];
  const [x, y, z] = getPlace(c);
  return { state: BOMB_STATES[f & 15] ?? 'carried', zone: ZONES[((f >> 4) & 7) - 1] ?? null, half: (f & 128) !== 0, seat: seat === NOBODY ? null : seat, x, y, z, endTick: c.u32() };
}

function putEvent(c: Cursor, e: GameEvent): void {
  c.pu8(EVENT_IDS[e.t]);
  switch (e.t) {
    case 'shot':
      c.pu8(e.seat);
      c.pu8(e.slot | (TARGETS.indexOf(e.target) << 3));
      c.pu16(e.number);
      putPlace(c, ...e.from);
      putPlace(c, ...e.to);
      break;
    case 'hit':
      c.pu8(PARTS.indexOf(e.part));
      c.pu8(u8(e.damage));
      c.pu8(bits(e.armoured, e.kill, e.blast ?? false));
      break;
    case 'damaged':
      c.pu8(PARTS.indexOf(e.part));
      c.pu8(u8(e.damage));
      c.pu16(e.fromYaw);
      break;
    case 'kill':
      c.pu8((e.seat ?? NOBODY) | (e.victim << 4));
      c.pu8((e.weapon === 'bomb' ? BOMB_WEAPON : e.weapon) | (e.headshot ? 8 : 0) | (Math.min(15, e.streak) << 4));
      // One bit for every place in the teams.
      c.pu16(e.helpers.reduce((all, s) => all | (1 << s), 0));
      break;
    case 'ace':
      c.pu8(e.seat);
      break;
    case 'noise':
      c.pu8(e.seat | (NOISES.indexOf(e.noise) << 4));
      putPlace(c, e.x, e.y, e.z);
      break;
    case 'thrown':
      c.pu8(e.id);
      c.pu8(e.seat | (e.slot << 4));
      c.pu8(u8(e.left));
      putPlace(c, ...e.at);
      for (const n of e.vel) c.pi16(mm(n));
      break;
    case 'burst':
      c.pu8(e.id);
      c.pu8(e.seat | (e.slot << 4));
      putPlace(c, e.x, e.y, e.z);
      break;
    case 'blinded':
      c.pu16(e.ms);
  }
}

function getEvent(c: Cursor): GameEvent | null {
  switch (c.u8()) {
    case EVENT_IDS.shot: {
      const [seat, f, number] = [c.u8(), c.u8(), c.u16()];
      return { t: 'shot', seat, slot: slotOf(f & 7), number, from: getPlace(c), to: getPlace(c), target: TARGETS[f >> 3] ?? 'none' };
    }
    case EVENT_IDS.hit: {
      const [part, damage, f] = [PARTS[c.u8()], c.u8(), c.u8()];
      return part ? { t: 'hit', part, damage, armoured: (f & 1) !== 0, kill: (f & 2) !== 0, blast: (f & 4) !== 0 } : null;
    }
    case EVENT_IDS.damaged: {
      const [part, damage, fromYaw] = [PARTS[c.u8()], c.u8(), c.u16()];
      return part ? { t: 'damaged', part, damage, fromYaw } : null;
    }
    case EVENT_IDS.kill: {
      const [who, f, helped] = [c.u8(), c.u8(), c.u16()];
      const seat = who & 15;
      const helpers = Array.from({ length: TEAM.players }, (_, s) => s).filter((s) => helped & (1 << s));
      return { t: 'kill', seat: seat === NOBODY ? null : seat, victim: who >> 4, weapon: (f & 7) === BOMB_WEAPON ? 'bomb' : slotOf(f & 7), headshot: (f & 8) !== 0, helpers, streak: f >> 4 };
    }
    case EVENT_IDS.ace:
      return { t: 'ace', seat: c.u8() };
    case EVENT_IDS.noise: {
      const f = c.u8();
      const noise = NOISES[f >> 4];
      const [x, y, z] = getPlace(c);
      return noise ? { t: 'noise', seat: f & 15, noise, x, y, z } : null;
    }
    case EVENT_IDS.thrown: {
      const [id, f, left] = [c.u8(), c.u8(), c.u8()];
      const at = getPlace(c);
      return { t: 'thrown', id, seat: f & 15, slot: thrownSlot(f >> 4), left, at, vel: [c.i16() / 1000, c.i16() / 1000, c.i16() / 1000] };
    }
    case EVENT_IDS.burst: {
      const [id, f] = [c.u8(), c.u8()];
      const [x, y, z] = getPlace(c);
      return { t: 'burst', id, seat: f & 15, slot: thrownSlot(f >> 4), x, y, z };
    }
    case EVENT_IDS.blinded:
      return { t: 'blinded', ms: c.u16() };
    default:
      return null;
  }
}

export function encodeSnapshot(s: Snapshot): ArrayBuffer {
  const c = new Cursor(scratch);
  c.pu8(MSG_SNAPSHOT);
  c.pu8((s.ping ? FLAG.ping : 0) | (s.you ? FLAG.you : 0) | (s.eyes ? FLAG.eyes : 0) | (s.bomb ? FLAG.bomb : 0));
  c.pu32(s.tick);
  c.pu32(s.ackSeq);
  c.pu8(u8(s.queueDepth));
  c.pu16(s.ping?.stamp ?? 0);
  c.pu8(u8(s.ping?.heldMs ?? 0));
  c.pu8(PHASES.indexOf(s.phase));
  c.pu32(s.phaseEndTick);
  c.pu16(s.alive);
  if (s.you) putYou(c, s.you);
  if (s.eyes) {
    c.pu8(s.eyes.seat);
    putYou(c, s.eyes.state);
  }
  if (s.bomb) putBomb(c, s.bomb);
  c.pu8(s.bodies.length);
  for (const b of s.bodies) putBody(c, b);
  c.pu8(s.marks.length);
  for (const m of s.marks) {
    c.pu8(m.seat | (m.seen ? 128 : 0));
    c.pi16(at(m.x));
    c.pi16(at(m.z));
    c.pu8(u8(m.age));
  }
  const events = s.events.slice(0, MAX_EVENTS);
  c.pu8(events.length);
  for (const e of events) putEvent(c, e);
  return scratch.buffer.slice(0, c.offset);
}

/** Null for anything that does not fit together. */
export function decodeSnapshot(buf: ArrayBuffer): Snapshot | null {
  try {
    const c = new Cursor(new DataView(buf));
    if (c.u8() !== MSG_SNAPSHOT) return null;
    const flags = c.u8();
    const [tick, ackSeq, queueDepth, stamp, heldMs] = [c.u32(), c.u32(), c.u8(), c.u16(), c.u8()];
    const phase = PHASES[c.u8()];
    const [phaseEndTick, alive] = [c.u32(), c.u16()];
    if (!phase) return null;
    const you = flags & FLAG.you ? getYou(c) : null;
    const eyes = flags & FLAG.eyes ? { seat: c.u8(), state: getYou(c) } : null;
    const bomb = flags & FLAG.bomb ? getBomb(c) : null;
    const bodies: BodyState[] = [];
    for (let n = c.u8(); n > 0; n--) bodies.push(getBody(c));
    const marks: Mark[] = [];
    for (let n = c.u8(); n > 0; n--) {
      const f = c.u8();
      marks.push({ seat: f & 127, seen: (f & 128) !== 0, x: c.i16() / 512, z: c.i16() / 512, age: c.u8() });
    }
    const events: GameEvent[] = [];
    for (let n = c.u8(); n > 0; n--) {
      const e = getEvent(c);
      if (!e) return null;
      events.push(e);
    }
    if (c.offset !== buf.byteLength) return null;
    return { tick, ackSeq, queueDepth, ping: flags & FLAG.ping ? { stamp, heldMs } : null, phase, phaseEndTick, you, eyes, bodies, alive, marks, bomb, events };
  } catch {
    return null; // Ran past the end.
  }
}
