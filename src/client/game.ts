import { DEFAULT_LOOK, type Look } from '../shared/look.ts';
import { FLOOR, FX, NET, PROTOCOL_VERSION, ROOM, SEATS, TEAM, teamOf, TICK_MS, type BotLevel, type Team } from '../shared/config.ts';
import { taskFor, type Bomb, type Stage, type Task } from '../shared/bomb.ts';
import { HOME, MAPS, MAPS_HASH, type GameMap, type Layout, type MapId, type Vec3 } from '../shared/map.ts';
import { attackersIn, buttonsIn } from '../shared/match.ts';
import { packPitch, packYaw, percentile, unpackPitch, unpackYaw } from '../shared/math.ts';
import { BTN, eyeHeight } from '../shared/movement.ts';
import {
  CLOSE, decodeSnapshot, encodeInput,
  type Command, type FloorMessage, type GameEvent, type Item, type Mark, type Phase, type PlayerInfo, type RefusalCode, type RoomMessage, type ServerMessage, type Setup, type TableMessage,
} from '../shared/protocol.ts';
import type { PlayerState } from '../shared/player.ts';
import type { Good } from '../shared/shop.ts';
import { startOf } from '../shared/grenade.ts';
import { isThrow, type Shot } from '../shared/weapons.ts';
import { Above, besideBomb } from './above.ts';
import type { Keyboard } from './input/keyboard.ts';
import type { Mouse } from './input/mouse.ts';
import { ServerClock } from './net/clock.ts';
import { Flights } from './net/flights.ts';
import { Bodies, type BodyView } from './net/interpolation.ts';
import { Prediction } from './net/prediction.ts';
import { openWebSocket, type Transport } from './net/transport.ts';
import { browserWord } from './ui/settings.ts';

export type Link = 'connecting' | 'joined' | 'reconnecting' | RefusalCode | 'replaced' | 'left' | 'lost';

/** Where the camera is, and which way it looks when that is not our own mouse. */
export interface Eye {
  x: number;
  y: number;
  z: number;
  turned: { yaw: number; pitch: number } | null;
  /** From above: the point on the ground in the middle of the picture. Sounds are heard from there. */
  ground?: { x: number; y: number; z: number };
}

/** Everything that should be seen or heard. Called at the moment it should appear. */
export interface GameFeedback {
  /** Our own shot, shown at once without waiting for the server. */
  fired(shot: Shot): void;
  /** Our own body after each new 1/60 s step, never for steps that are only replayed. */
  stepped(me: PlayerState): void;
  /** hit is the body that a hit belongs to, when it is known. */
  event(e: GameEvent, hit?: BodyView): void;
  /** Something that was thrown has met a wall or the floor. */
  bounced(at: Vec3, fast: number): void;
  /** We are back at a spawn, at the start of a round. */
  spawned(): void;
}

const inMatch = (p: Phase | undefined): boolean => p === 'freeze' || p === 'live' || p === 'roundEnd';
/** While watching, the keys that move to the side change the player: the next one, and the one before. */
const NEXT = BTN.right;
const BEFORE = BTN.left;
const tokenKey = (id: string): string => `duel:token:${id}`;
export const hasSeat = (id: string): boolean => sessionStorage.getItem(tokenKey(id)) !== null;

/** One player's connection to one room, plus the prediction and smoothing that hide its delay. */
export class Game {
  link: Link = 'connecting';
  private wish: { setup: Setup; until: number } | null = null;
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
  readonly bodies = new Bodies();
  /** Everybody we may see at this moment, by seat. Our own body is not in here. */
  views: ReadonlyMap<number, BodyView> = new Map();
  /** Whom the server lets us watch, while dead or as a spectator. */
  private watched: { seat: number; state: PlayerState } | null = null;
  /** A spectator looks from above instead of through somebody's eyes. */
  above: Above | null = null;
  /** The view of the planted bomb for a team that is down. */
  private besideBomb: { key: string; eye: Eye } | null = null;
  /** When we have fallen, in performance.now(). */
  private downAt = Infinity;
  /** Null when our team does not know where the bomb is. */
  bomb: Bomb | null = null;
  marks: Mark[] = [];
  /** Who is alive, one bit for each seat. */
  aliveBits = 0;
  viewTick = 0;
  readonly flights = new Flights();
  /** Progress towards the next step, 0 to 1. */
  alpha = 0;
  /** Guns on the floor, and where somebody has fallen in this round. */
  floor: Pick<FloorMessage, 'items' | 'fallen'> = { items: [], fallen: [] };
  /** Kills, deaths and assists of everybody, the money of our own team, and whether the shop is open for us. */
  table: Omit<TableMessage, 't'> = { tally: [], money: [], shop: false };

  readonly stats = {
    pings: [] as number[], gaps: [] as number[], queueDepth: 0, stalledTicks: 0,
    loop: null as { p50: number; p95: number; max: number; rewindMs: number } | null,
    /** Distance between where we drew each of our bullets and where the server put it. */
    shotErrors: [] as number[],
  };

  /** Shots and noises of others wait until the picture of them reaches the moment they were made. */
  private delayed: { tick: number; e: GameEvent }[] = [];
  private ownShots = new Map<number, Shot>();

  private transport: Transport | null = null;
  private seq = 0;
  private outbox: Command[] = [];
  private accumulator = 0;
  private lastSnapshotAt = 0;
  /** Time without a snapshot in which this page itself was running. */
  private quietMs = 0;
  /** The life for which the view was last turned to face out of the spawn. */
  private facedLife: number | null = null;
  /** Buttons of the last step, to notice a click while watching. */
  private lastButtons = 0;
  private loadedMap: MapId | null = null;
  private retryUntil = 0;
  private retryDelay = 250;
  private retryTimer = 0;
  private readonly id: string;
  private readonly name: string;
  private readonly look: () => Look;
  private readonly mouse: Mouse;
  private readonly keyboard: Keyboard;
  private readonly onChange: () => void;
  private readonly feedback: GameFeedback;
  /** Called when the table has changed. */
  onTable: () => void = () => undefined;

  constructor(id: string, name: string, look: (() => Look) | null, mouse: Mouse, keyboard: Keyboard, feedback: GameFeedback, onChange: () => void) {
    this.id = id;
    this.name = name;
    this.look = look ?? (() => DEFAULT_LOOK);
    this.mouse = mouse;
    this.keyboard = keyboard;
    this.feedback = feedback;
    this.onChange = onChange;
    this.connect();
  }

  // ---- What is going on

  get playing(): boolean {
    return this.link === 'joined' && inMatch(this.phase) && inMatch(this.room?.phase);
  }

  /** Ticks until the current part of the round ends. */
  get ticksLeft(): number {
    return Math.max(0, this.phaseEndTick - this.tick);
  }

  get map(): GameMap {
    return this.room ? MAPS[this.room.map] : HOME;
  }

  /** Null for somebody who only watches. */
  get team(): Team | null {
    return teamOf(this.seat);
  }

  get me(): PlayerInfo | null {
    return this.room?.seats[this.seat] ?? null;
  }

  get isOwner(): boolean {
    return this.room?.owner === this.seat;
  }

  /** Somebody else through whose eyes we look. */
  get eyes(): { seat: number; state: PlayerState } | null {
    return this.above ? null : this.watched;
  }

  /** The bomb is planted and nobody of the team that did it is left to watch: then they see the bomb. */
  get atBomb(): boolean {
    const { team, bomb } = this;
    if (team === null || this.watched || team !== this.attackers || !bomb || !['planted', 'defused', 'exploded'].includes(bomb.state)) return false;
    const me = this.prediction.state;
    return me !== null && me.hp <= 0 && performance.now() - this.downAt > FX.ownFallMs && !this.room!.seats.some((_, s) => teamOf(s) === team && this.isAlive(s));
  }

  /** The seat whose eyes the camera uses. */
  get camera(): number {
    return this.eyes?.seat ?? this.seat;
  }

  /** The body and the gun at the camera: our own, or of the player we watch. */
  get body(): PlayerState | null {
    return this.eyes?.state ?? (this.atBomb ? null : this.prediction.state);
  }

  /** Played with the bomb. */
  get classic(): boolean {
    return this.room?.setup.mode !== 'deathmatch';
  }

  /** Null as long as we may not know where the attackers have started. */
  get layout(): Layout | null {
    const layout = this.room?.round?.layout;
    return layout == null ? null : (this.map.layouts[layout] ?? null);
  }

  get money(): number | null {
    return this.table.money[this.seat] ?? null;
  }

  /** The gun on the floor that the use key would give us in exchange for our own. */
  get swap(): Item | null {
    const me = this.prediction.state;
    if (!me || me.hp <= 0 || me.primary === null || this.eyes || this.phase === 'roundEnd' || this.task !== 'none') return null;
    const far = (i: Item): number => Math.hypot(i.x - me.x, i.z - me.z);
    const near = this.floor.items.filter((i) => far(i) < FLOOR.pickupM && Math.abs(i.y - me.y) < 1.2);
    return near.length === 0 ? null : near.reduce((a, b) => (far(b) < far(a) ? b : a));
  }

  get attackers(): Team | null {
    const round = this.room?.round;
    return round ? attackersIn(round.number, round) : null;
  }

  isAlive(seat: number): boolean {
    return (this.aliveBits & (1 << seat)) !== 0;
  }

  nameOf(seat: number): string {
    return this.room?.seats[seat]?.name ?? 'Player';
  }

  /** Whether somebody plays against the player at the camera. For a spectator nobody does. */
  isFoe(seat: number): boolean {
    const mine = teamOf(this.camera);
    return mine !== null && teamOf(seat) !== mine;
  }

  /** Living enemies on our screen: the only people our bullets can meet. */
  foes(): BodyView[] {
    return [...this.views.values()].filter((v) => v.alive && this.isFoe(v.seat));
  }

  /** For tests and for a duel: the other player as drawn now. */
  get opponentView(): BodyView | null {
    for (const v of this.views.values()) if (teamOf(v.seat) !== teamOf(this.seat)) return v;
    return null;
  }

  private get stage(): Stage | null {
    const { layout, attackers } = this;
    return attackers !== null ? { map: this.map, closed: layout?.closed ?? null, attackers, bomb: this.classic ? this.bomb : null, live: this.phase === 'live' } : null;
  }

  /** What the use key would do for the player at the camera. */
  get task(): Task {
    const { stage, body } = this;
    return stage && body ? taskFor(stage, body, this.camera) : 'none';
  }

  // ---- What we ask for

  private say(m: object): void {
    this.transport?.send(JSON.stringify(m));
  }

  start(): void {
    this.say({ t: 'start' });
  }

  /** What the owner has just chosen is shown at once. Without this a second quick click would take the first one back, because the answer to that one is still on its way. */
  setup(setup: Setup): void {
    this.wish = { setup, until: performance.now() + 3000 };
    this.say({ t: 'setup', setup });
    this.onChange();
  }

  /** The choices for the next match: ours as long as the server has not answered. */
  get choice(): Setup {
    return this.isOwner && this.wish && performance.now() < this.wish.until ? this.wish.setup : this.room!.setup;
  }

  sit(seat: number): void {
    this.say({ t: 'sit', seat });
  }

  /** Only for the owner of the room. seat null: every empty place. level null: takes bots away. */
  bot(seat: number | null, level: BotLevel | null): void {
    this.say({ t: 'bot', seat, level });
  }

  /** Between two matches. */
  ready(on: boolean): void {
    this.say({ t: 'ready', on });
  }

  /** Only for the owner: sends somebody away, or makes them the owner. */
  kick(seat: number): void {
    this.say({ t: 'kick', seat });
  }

  giveHost(seat: number): void {
    this.say({ t: 'host', seat });
  }

  buy(good: Good): void {
    this.say({ t: 'buy', good });
  }

  /** Our look has changed in the lobby. */
  dress(): void {
    this.say({ t: 'look', look: this.look() });
  }

  /** The map is on this computer now. */
  loaded(map: MapId): void {
    if (this.loadedMap === map || this.link !== 'joined') return;
    this.loadedMap = map;
    this.say({ t: 'loaded', map });
  }

  /** While dead or watching: on to the next or the last living player we may follow. */
  watchNext(step: 1 | -1): void {
    const now = this.eyes?.seat ?? this.seat;
    const { team } = this;
    for (let i = 1; i <= SEATS; i++) {
      const s = (((now + i * step) % SEATS) + SEATS) % SEATS;
      if (s >= TEAM.players || s === this.seat || !this.isAlive(s) || (team !== null && teamOf(s) !== team)) continue;
      return this.say({ t: 'watch', seat: s });
    }
  }

  /** Only for spectators: from above, or through somebody's eyes again. */
  toggleAbove(): void {
    if (this.team !== null) return;
    this.above = this.above ? null : new Above(this.map, [...this.views.values()].filter((v) => v.alive));
    this.onChange();
  }

  /** To the next or the last player, also from the view from above. */
  follow(step: 1 | -1): void {
    if (this.above) this.toggleAbove();
    else this.watchNext(step);
  }

  leave(): void {
    this.say({ t: 'leave' });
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
        this.say({ t: 'join', protocol: PROTOCOL_VERSION, mapHash: MAPS_HASH, name: this.name, look: this.look(), reconnectToken, browser: browserWord() });
      },
      onMessage: (data) => (typeof data === 'string' ? this.onText(JSON.parse(data) as ServerMessage) : this.onSnapshot(data)),
      onClose: (code) => this.onClose(code),
    });
  }

  private onClose(code: number): void {
    this.transport = null;
    this.resetMotion();
    if (code === CLOSE.refused) return;
    const final: Partial<Record<number, Link>> = { [CLOSE.replaced]: 'replaced', [CLOSE.left]: 'left', [CLOSE.expired]: 'expired', [CLOSE.kicked]: 'kicked' };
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

  private takeSeat(seat: number): void {
    this.seat = this.prediction.seat = seat;
    this.resetMotion();
    this.seq = 0;
    this.watched = this.above = null;
    this.table = { ...this.table, money: [], shop: false };
  }

  private onText(m: ServerMessage): void {
    switch (m.t) {
      case 'welcome':
        this.takeSeat(m.seat);
        this.colo = m.colo || this.colo;
        this.loadedMap = null;
        sessionStorage.setItem(tokenKey(this.id), m.reconnectToken);
        // After a refresh, look where we were looking before.
        if (m.view && this.facedLife === null) {
          this.mouse.yaw = unpackYaw(m.view.yaw);
          this.mouse.pitch = unpackPitch(m.view.pitch);
          this.facedLife = m.view.life;
        }
        this.setLink('joined');
        break;
      case 'seat':
        this.takeSeat(m.seat);
        this.facedLife = null;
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
        if (JSON.stringify(m.setup) === JSON.stringify(this.wish?.setup)) this.wish = null;
        this.prediction.map = this.map;
        this.prediction.stage = this.stage;
        this.roomAt = performance.now();
        // Within a match the snapshots lead, because they also carry the time this phase ends.
        if (!inMatch(m.phase) || !inMatch(this.phase)) this.phase = m.phase;
        this.onChange();
        break;
      case 'loop':
        this.stats.loop = m;
        break;
      case 'floor':
        this.floor = m;
        break;
      case 'table':
        this.table = m;
        this.onTable();
        break;
    }
  }

  private resetMotion(): void {
    this.prediction.reset();
    this.clock.reset();
    this.bodies.reset();
    this.views = new Map();
    this.outbox = [];
    this.delayed = [];
    this.flights.clear();
    this.ownShots.clear();
    this.accumulator = 0;
    this.lastSnapshotAt = 0;
    this.quietMs = 0;
  }

  private onSnapshot(data: ArrayBuffer): void {
    const s = decodeSnapshot(data);
    if (!s) return;
    const now = performance.now();
    if (this.lastSnapshotAt > 0 && this.stats.gaps.length < 50_000) this.stats.gaps.push(now - this.lastSnapshotAt);
    this.lastSnapshotAt = now;
    this.quietMs = 0;
    this.tick = s.tick;
    this.phaseEndTick = s.phaseEndTick;
    this.stats.queueDepth = s.queueDepth;
    if (s.ping && s.ping.heldMs < 255) {
      const rtt = ((Math.round(now) - s.ping.stamp) & 0xffff) - s.ping.heldMs;
      if (rtt >= 0 && rtt < 10_000) this.stats.pings.push(rtt);
      if (this.stats.pings.length > 45) this.stats.pings.shift();
    }
    this.clock.onSnapshot(s.tick, now);
    const changed = s.phase !== this.phase;
    this.phase = s.phase;
    this.bomb = s.bomb;
    this.marks = s.marks;
    this.aliveBits = s.alive;
    // Before our own steps are played again, because the bomb decides what the use key does.
    this.prediction.stage = this.stage;
    if (s.you) {
      this.prediction.onSnapshot(s.you, s.ackSeq);
      if (this.facedLife !== s.you.life) this.onSpawn(s.you.life);
    }
    this.watched = s.eyes;
    if (!s.you || s.you.hp > 0) this.downAt = Infinity;
    else if (this.downAt === Infinity) this.downAt = now;
    for (const e of s.events) this.onEvent(e, s.tick);
    this.bodies.push(s.tick, s.bodies);
    if (changed) this.onChange();
  }

  private onSpawn(life: number): void {
    this.facedLife = life;
    // Shots and noises from the last round that were not shown yet.
    this.delayed = [];
    this.flights.clear();
    this.mouse.yaw = this.spawnYaw();
    this.mouse.pitch = 0;
    this.feedback.spawned();
  }

  /** The server has turned us out of the spawn already. The nearest starting place says which way that is. */
  private spawnYaw(): number {
    const p = this.prediction.state!;
    const all = this.map.layouts.flatMap((l) => [...l.attack, ...l.defend]);
    return all.reduce((a, b) => (Math.hypot(b.x - p.x, b.z - p.z) < Math.hypot(a.x - p.x, a.z - p.z) ? b : a)).yaw;
  }

  private onEvent(e: GameEvent, tick: number): void {
    if (e.t === 'thrown' && e.seat === this.seat) return this.flights.add(this.map, e, true);
    if (e.t === 'burst') {
      this.flights.burst(e.id, e.seat, e.slot);
      this.delayed = this.delayed.filter((d) => d.e.t !== 'thrown' || d.e.id !== e.id);
    }
    if (e.t !== 'shot' && e.t !== 'noise' && e.t !== 'thrown') return this.feedback.event(e);
    if (e.t !== 'shot' || e.seat !== this.seat) {
      this.delayed.push({ tick, e });
      return;
    }
    // Our own shot is already on screen. Only check that both sides agree on it.
    const mine = this.ownShots.get(e.number);
    this.ownShots.delete(e.number);
    if (!mine) return;
    const [ox, oy, oz] = mine.origin;
    const [dx, dy, dz] = mine.dir;
    const [x, y, z] = e.to;
    const along = (x - ox) * dx + (y - oy) * dy + (z - oz) * dz;
    this.stats.shotErrors.push(Math.hypot(x - ox - dx * along, y - oy - dy * along, z - oz - dz * along));
  }

  get ping(): number {
    return percentile(this.stats.pings, 0.5);
  }

  // ---- Every frame

  /** Returns the camera, or null when there is nothing to show yet. */
  frame(now: number, frameMs: number): Eye | null {
    if (!this.playing) return null;
    // A connection can die without closing. During play the server is never silent this long. A page that hung
    // itself has the messages of that time still waiting, so a long frame counts for little.
    this.quietMs += Math.min(frameMs, 250);
    if (this.lastSnapshotAt > 0 && this.quietMs > NET.deadAfterMs) {
      this.transport?.close();
      this.onClose(1006);
      return null;
    }
    this.viewTick = this.clock.viewTick(now);
    const views = this.bodies.at(this.viewTick);
    this.views = views;
    this.accumulator = Math.min(this.accumulator + frameMs, 250);
    while (this.accumulator >= TICK_MS) {
      this.accumulator -= TICK_MS;
      this.step();
    }
    this.alpha = this.accumulator / TICK_MS;
    while (this.delayed[0] && this.delayed[0].tick <= this.viewTick) {
      const { e } = this.delayed.shift()!;
      if (e.t === 'thrown') this.flights.add(this.map, e, false);
      this.feedback.event(e);
    }
    if (this.above) {
      this.above.step(this.lastButtons, Math.min(frameMs, 100) / 1000, this.map);
      return this.above.eye();
    }
    if (this.atBomb) {
      const { x, y, z } = this.bomb!;
      const key = `${x} ${y} ${z}`;
      if (this.besideBomb?.key !== key) this.besideBomb = { key, eye: besideBomb(this.map, [x, y, z]) };
      return this.besideBomb.eye;
    }
    const watched = this.eyes && views.get(this.eyes.seat);
    if (watched) {
      const { x, y, z, crouch, yaw, pitch } = watched;
      return { x, y: y + eyeHeight(crouch), z, turned: { yaw, pitch } };
    }
    const eye = this.prediction.eye(this.alpha, frameMs / 1000);
    return eye && { ...eye, turned: null };
  }

  private step(): void {
    this.flights.step(this.map, (at, fast) => this.feedback.bounced(at, fast));
    // Read even when it is not used, or a click during the countdown would fire at the start.
    const buttons = this.keyboard.take();
    const pressed = buttons & ~this.lastButtons;
    this.lastButtons = buttons;
    if (this.team === null && pressed & BTN.jump) this.toggleAbove();
    if (!this.above && (this.eyes || this.team === null)) {
      if (pressed & NEXT) this.watchNext(1);
      else if (pressed & BEFORE) this.watchNext(-1);
    }
    if (this.team === null) return this.send({ seq: ++this.seq, buttons: 0, yaw: 0, pitch: 0, viewTime: 0 });
    if (!this.prediction.canPredict) {
      if (this.prediction.state) this.stats.stalledTicks++;
      return;
    }
    // Shots are judged by the enemies on our screen. They all show the same moment, unless news is missing.
    const foes = this.foes();
    const shown = foes.length > 0 ? Math.max(...foes.map((f) => f.tick)) : this.viewTick;
    const command: Command = {
      seq: ++this.seq,
      buttons: buttonsIn(this.phase, buttons, this.prediction.state!.slot),
      yaw: packYaw(this.mouse.yaw),
      pitch: packPitch(this.mouse.pitch),
      viewTime: Math.round(shown * 256),
    };
    const shot = this.prediction.apply(command);
    if (shot) {
      if (isThrow(shot)) this.flights.own(this.seat, startOf(this.map, shot));
      else this.ownShots.set(shot.number, shot);
      this.feedback.fired(shot);
    }
    if (this.prediction.state) this.feedback.stepped(this.prediction.state);
    this.send(command);
  }

  private send(command: Command): void {
    this.outbox.push(command);
    if (this.outbox.length < NET.commandsPerPacket) return;
    this.transport?.send(encodeInput({
      lastTick: this.tick, pingStamp: Math.round(performance.now()) & 0xffff, commands: this.outbox,
    }));
    this.outbox = [];
  }
}
