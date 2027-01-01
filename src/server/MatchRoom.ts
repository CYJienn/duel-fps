import { DurableObject } from 'cloudflare:workers';
import { MATCH, NET, PROTOCOL_VERSION, ROOM, SEATS, TEAM, TEAM_BOT, teamOf, TICK_MS, TICK_RATE, type BotLevel, type Team } from '../shared/config.ts';
import { botLook, type Look } from '../shared/look.ts';
import { MAP_IDS, MAPS, MAPS_HASH, type MapId } from '../shared/map.ts';
import { attackersIn, matchWinner, USUAL_RULES, type Rules } from '../shared/match.ts';
import { percentile } from '../shared/math.ts';
import {
  CLOSE, decodeInput, encodeSnapshot, parseClientMessage,
  type ClientMessage, type EndReason, type FloorMessage, type Phase, type PlayerInfo, type RefusalCode, type RoomMessage, type ServerMessage, type Setup,
} from '../shared/protocol.ts';
import { Bot } from './bot/bot.ts';
import { sitesOf } from './bot/sites.ts';
import { randomId } from './ids.ts';
import { seatsFor, Simulation, type SavedSim, type Tally } from './simulation.ts';
import { TickClock } from './tickLoop.ts';

interface Seat {
  name: string;
  look: Look;
  /** The secret with which a person comes back to this seat. Null for a bot. */
  token: string | null;
  /** The word that their browser has made up for itself. */
  browser: string | null;
  /** They have said that the next match can begin. */
  ready: boolean;
  bot: BotLevel | null;
  /** This bot only finishes the match for somebody who has left. Afterwards the place is empty. */
  gone: boolean;
  /** When a missing person loses this seat. Null while connected. */
  holdUntil: number | null;
  /** The seat this person would like to have. */
  wants: number | null;
  /** Who came first. The room passes to them when its owner leaves. */
  since: number;
  /** The map that their browser has ready. */
  loaded: MapId | null;
  tally: Tally;
}

const noTally = (): Tally => ({ kills: 0, deaths: 0, assists: 0 });
const ALL_SEATS: readonly number[] = Array.from({ length: SEATS }, (_, i) => i);
const PLAYER_SEATS = ALL_SEATS.slice(0, TEAM.players);
const SPECTATOR_SEATS = ALL_SEATS.slice(TEAM.players);
const randomNumber = (): number => crypto.getRandomValues(new Uint32Array(1))[0]!;
/** Every one of these is as likely as the others. */
const drawOne = <T>(list: readonly T[]): T => list[randomNumber() % list.length]!;
/** A drawn map is another one than the last, and large enough for the teams. */
function drawMap({ map, size }: Setup, last: MapId | null): MapId {
  if (map !== 'random') return map;
  return drawOne(MAP_IDS.filter((m) => m !== last && size <= MAPS[m].upTo));
}
/** Drawn anew for every match, whatever came before. */
export const drawRules = ({ length, first }: Setup): Rules => ({ length: length === 'random' ? drawOne(MATCH.lengths) : length, first: first === 'random' ? drawOne([0, 1] as const) : first });
/** How often the table and the floor are looked at for news. */
const NEWS_TICKS = 6;
const emptySeats = (): (Seat | null)[] => ALL_SEATS.map(() => null);
export const DEFAULT_SETUP: Setup = { size: 1, mode: 'classic', map: 'random', length: USUAL_RULES.length, first: 'random', newYear: false };

/** Centimetres are enough for things on the floor. */
const short = (m: number): number => Math.round(m * 100) / 100;

/** Everything here is written to storage when it changes, never per tick. */
interface StoredRoom {
  /** Version of the code that wrote this. A match saved by an older version cannot be continued. */
  protocol: number;
  expiresAt: number;
  /** 'live' stands for every part of a round. */
  phase: Exclude<Phase, 'freeze' | 'roundEnd'>;
  setup: Setup;
  /** The map of the running match, or of the next one. */
  map: MapId;
  /** Token of the person who may change the setup and start. */
  owner: string | null;
  seats: (Seat | null)[];
  /** Browsers of people whom the owner has sent away. */
  kicked: string[];
  /** Final score of the last match. During a match the simulation has it. */
  score: [number, number];
  match: number;
  seed: number;
  /** Decides where everybody starts. The browsers never hear of it. */
  secret: number;
  /** Written at every change of round, and in full at a pause. Null outside a match. */
  saved: SavedSim | null;
  end: { winner: Team | null; reason: EndReason } | null;
}

interface Attachment {
  seat: number | null;
}

export type RoomStatus = 'open' | 'full' | 'expired';

export class MatchRoom extends DurableObject<Cloudflare.Env> {
  private room: StoredRoom | null = null;
  private sockets: (WebSocket | null)[] = ALL_SEATS.map(() => null);
  private buckets = new WeakMap<WebSocket, { tokens: number; at: number }>();
  private sim: Simulation | null = null;
  private clock: TickClock | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastSnapshotTick = 0;
  private lastLoopReportTick = 0;
  private callbackGaps: number[] = [];
  private lastCallback = 0;
  private lastNewsTick = 0;
  /** What every seat was told last about the table and the floor. */
  private told: { table: string; floor: string }[] = [];
  private colo = '';

  constructor(ctx: DurableObjectState, env: Cloudflare.Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.room = (await ctx.storage.get<StoredRoom>('room')) ?? null;
      this.colo = (await ctx.storage.get<string>('colo')) ?? '';
      for (const ws of ctx.getWebSockets()) {
        const seat = (ws.deserializeAttachment() as Attachment | null)?.seat ?? null;
        if (seat !== null && ws.readyState === WebSocket.OPEN) this.sockets[seat] = ws;
      }
      await this.recover();
    });
  }

  // ---- Called by the Worker

  /** bots: how good the bots on all places are. Without it every place is empty. */
  async create(setup: Setup = DEFAULT_SETUP, bots: BotLevel | null = null): Promise<void> {
    if (this.room) return;
    this.room = {
      protocol: PROTOCOL_VERSION, seed: 0, secret: 0, expiresAt: Date.now() + ROOM.expiryMs, phase: 'lobby', setup, map: drawMap(setup, null), owner: null,
      seats: emptySeats(), kicked: [], score: [0, 0], match: 0, saved: null, end: null,
    };
    if (bots) this.fill(bots);
    await this.save();
    this.ctx.waitUntil(this.findColo());
  }

  /** The map is told too, so that an invited friend can load it before joining. */
  status(): { status: RoomStatus; map: MapId | null } {
    if (!this.room) return { status: 'expired', map: null };
    return { status: this.placeForNewcomer() === null ? 'full' : 'open', map: this.room.map };
  }

  /** Where this object really runs. Empty when unknown, as in local development. */
  async location(): Promise<string> {
    if (!this.colo) await this.findColo();
    return this.colo;
  }

  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected a WebSocket', { status: 426 });
    }
    if (!this.room) return new Response('No such room', { status: 404 });
    if (this.ctx.getWebSockets().length >= NET.maxSocketsPerRoom) {
      return new Response('Too many connections', { status: 429 });
    }
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].serializeAttachment({ seat: null } satisfies Attachment);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  // ---- WebSocket events

  override async webSocketMessage(ws: WebSocket, data: ArrayBuffer | string): Promise<void> {
    if (!this.allow(ws)) return;
    const size = typeof data === 'string' ? data.length : data.byteLength;
    if (size > (typeof data === 'string' ? NET.maxTextBytes : NET.maxMessageBytes)) return;
    if (typeof data === 'string') {
      const m = parseClientMessage(data);
      if (m) await this.onLobbyMessage(ws, m);
      return;
    }
    const seat = this.seatOf(ws);
    if (seat === null || !this.sim) return;
    const packet = decodeInput(data);
    if (!packet) return;
    const p = this.sim.players[seat] ?? this.sim.watchers.get(seat);
    if (!p) return;
    p.queue.push(packet.commands);
    p.ping = { stamp: packet.pingStamp, at: Date.now() };
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    await this.onGone(ws);
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.onGone(ws);
  }

  override async alarm(): Promise<void> {
    const room = this.room;
    if (!room) return;
    const now = Date.now();
    const lost = ALL_SEATS.filter((s) => {
      const hold = room.seats[s]?.holdUntil;
      return hold != null && hold <= now;
    });
    if (lost.length > 0) {
      for (const s of lost) this.giveUp(s, 'forfeit');
      await this.save();
      this.broadcastRoom();
      return;
    }
    if (room.expiresAt <= now) {
      if (this.sockets.some((ws) => ws !== null)) {
        room.expiresAt = now + ROOM.expiryMs;
        await this.save();
        return;
      }
      for (const ws of this.ctx.getWebSockets()) ws.close(CLOSE.expired, 'expired');
      this.room = null;
      await this.ctx.storage.deleteAlarm();
      await this.ctx.storage.deleteAll();
      return;
    }
    await this.schedule();
  }

  // ---- Lobby

  private async onLobbyMessage(ws: WebSocket, m: ClientMessage): Promise<void> {
    const seat = this.seatOf(ws);
    if (m.t === 'join') {
      if (seat === null) await this.onJoin(ws, m);
      return;
    }
    const room = this.room;
    const mine = seat === null ? null : room?.seats[seat];
    if (seat === null || !room || !mine) return;
    // Every packet of a match comes through here too, so nothing is stored for this one.
    if (m.t === 'watch') return this.sim?.watch(seat, m.seat);
    if (m.t === 'buy') {
      if (this.sim?.buy(seat, m.good)) this.sendNews();
      return;
    }
    const owner = mine.token === room.owner;
    switch (m.t) {
      case 'look':
        if (this.inMatch()) return;
        mine.look = m.look;
        break;
      case 'sit':
        this.sit(seat, m.seat);
        break;
      case 'setup':
        if (!owner || this.inMatch()) return;
        this.changeSetup(m.setup);
        break;
      case 'bot':
        if (!owner || this.inMatch()) return;
        if (m.seat === null) this.fill(m.level);
        else this.setBot(m.seat, m.level);
        break;
      case 'loaded':
        if (mine.loaded === m.map) return;
        mine.loaded = m.map;
        // The bots' hiding places take a moment to work out. Here nobody is playing yet.
        sitesOf(MAPS[m.map]);
        break;
      case 'start':
        if (!owner || this.inMatch() || !this.canStart()) return;
        this.startMatch();
        break;
      case 'ready':
        if (this.inMatch() || mine.ready === m.on) return;
        mine.ready = m.on;
        break;
      case 'kick':
        if (!owner || m.seat === seat || !this.person(m.seat)) return;
        this.sendAway(m.seat);
        break;
      case 'host':
        if (!owner || m.seat === seat || !this.sockets[m.seat]) return;
        room.owner = room.seats[m.seat]!.token;
        // Until now the start was their way of saying it.
        mine.ready = false;
        break;
      case 'leave':
        // Leaving on purpose gives the seat up at once.
        this.release(ws, CLOSE.left, 'left');
        this.giveUp(seat, 'left');
        break;
    }
    await this.save();
    this.broadcastRoom();
  }

  private async onJoin(ws: WebSocket, m: Extract<ClientMessage, { t: 'join' }>): Promise<void> {
    const room = this.room;
    if (!room) return this.refuse(ws, 'expired');
    if (m.protocol !== PROTOCOL_VERSION) return this.refuse(ws, 'version');
    if (m.mapHash !== MAPS_HASH) return this.refuse(ws, 'map');

    let seat = ALL_SEATS.find((s) => m.reconnectToken !== undefined && room.seats[s]?.token === m.reconnectToken) ?? null;
    if (seat !== null) {
      const old = this.sockets[seat];
      if (old) this.release(old, CLOSE.replaced, 'opened in another tab');
      Object.assign(room.seats[seat]!, { holdUntil: null, loaded: null, ready: false });
    } else {
      if (m.browser && room.kicked.includes(m.browser)) return this.refuse(ws, 'kicked');
      seat = this.placeForNewcomer();
      if (seat === null) return this.refuse(ws, 'full');
      const tally = room.seats[seat]?.tally ?? noTally();
      room.seats[seat] = { name: m.name, look: m.look, token: randomId(), browser: m.browser ?? null, ready: false, bot: null, gone: false, holdUntil: null, wants: null, since: Date.now(), loaded: null, tally };
      // During a match a newcomer watches until the next round and then gets an empty place or a bot's.
      if (this.inMatch() && seat >= TEAM.players) room.seats[seat]!.wants = this.placeInMatch();
    }
    const mine = room.seats[seat]!;
    this.attach(ws, seat);
    room.expiresAt = Date.now() + ROOM.expiryMs;
    this.findOwner();

    const place = room.saved?.seats.indexOf(seat) ?? -1;
    const player = this.sim?.players[seat] ?? room.saved?.players?.[place];
    if (this.sim) {
      if (this.sim.players[seat]) this.sim.setBot(seat, null);
      else if (seat >= TEAM.players) this.sim.addWatcher(seat);
    }
    this.send(ws, {
      t: 'welcome', seat, reconnectToken: mine.token!,
      view: player ? { yaw: player.yaw, pitch: player.pitch, life: player.state.life } : null, colo: this.colo,
    });
    if (room.phase === 'paused' && this.canGoOn()) this.resumeMatch();
    await this.save();
    this.broadcastRoom();
  }

  private refuse(ws: WebSocket, code: RefusalCode): void {
    this.send(ws, { t: 'refused', code });
    ws.close(CLOSE.refused, code);
  }

  private async onGone(ws: WebSocket): Promise<void> {
    const seat = this.seatOf(ws);
    const room = this.room;
    if (seat === null || !room) return;
    this.sockets[seat] = null;
    ws.serializeAttachment({ seat: null } satisfies Attachment);
    const mine = room.seats[seat];
    if (!mine) return;
    mine.holdUntil = Date.now() + ROOM.seatHoldMs;
    mine.wants = null;
    mine.ready = false;
    this.sim?.watchers.delete(seat);
    this.goOnWithout(seat);
    this.findOwner();
    await this.save();
    this.broadcastRoom();
  }

  // ---- Places

  private inMatch(): boolean {
    return this.room?.phase === 'live' || this.room?.phase === 'paused';
  }

  /** Somebody who is not a bot, connected or not. */
  private person(seat: number): Seat | null {
    const s = this.room?.seats[seat];
    return s?.token ? s : null;
  }

  private isHere(seat: number): boolean {
    return this.sockets[seat] !== null || (this.room?.seats[seat]?.token === null);
  }

  /** Nobody has this place, or only a bot that has finished a match for somebody. */
  private isEmpty(seat: number): boolean {
    const s = this.room?.seats[seat];
    return !s || (s.gone && !this.inMatch());
  }

  /** The best of these places for one more person: an empty one before a bot's, and in the team with fewer people. */
  private bestOf(seats: readonly number[]): number | null {
    const people = (team: Team): number => PLAYER_SEATS.filter((s) => teamOf(s) === team && this.person(s)).length;
    const team: Team = people(1) < people(0) ? 1 : 0;
    const worse = (s: number): number => (this.isEmpty(s) ? 0 : 2) + (teamOf(s) === team ? 0 : 1);
    return [...seats].sort((a, b) => worse(a) - worse(b) || a - b)[0] ?? null;
  }

  /** Where somebody new sits: in a team, or among the spectators. Null when there is no place. */
  private placeForNewcomer(): number | null {
    const watching = SPECTATOR_SEATS.find((s) => !this.person(s)) ?? null;
    if (this.inMatch()) return watching ?? this.placeInMatch(true);
    return this.bestOf(seatsFor(this.room!.setup.size).filter((s) => !this.person(s))) ?? watching;
  }

  /** A place for somebody who comes in the middle of a match. In a duel nobody can join: it has two people or a person and a bot. */
  private placeInMatch(now = false): number | null {
    const { seats, setup } = this.room!;
    const taken = new Set(seats.map((s) => s?.wants));
    // An empty place can only be taken at the start of a round.
    return this.bestOf(seatsFor(setup.size).filter((s) => !this.person(s) && !taken.has(s) && !(now && !seats[s])));
  }

  private sit(from: number, to: number): void {
    const room = this.room!;
    const mine = room.seats[from]!;
    const there = this.person(to);
    if (from === to) {
      mine.wants = null;
      return;
    }
    if (this.inMatch()) {
      const watching = from >= TEAM.players;
      // In the middle of a match only a place without a person can be taken, and only at the start of a round.
      if (to < TEAM.players) {
        if (seatsFor(room.setup.size).includes(to) && !there && (watching || room.setup.size > 1)) mine.wants = to;
        if (this.sim?.match.phase === 'freeze') {
          this.grantWishes();
          // After a crash the round starts over from this, and whoever has just come in belongs to it.
          room.saved = this.sim.checkpoint();
        }
      } else if (!watching && !there && room.setup.size > 1) this.move(from, to);
      return;
    }
    if (to < TEAM.players && !seatsFor(room.setup.size).includes(to)) return;
    if (!there) return this.move(from, to);
    // Two people swap when both have asked for it.
    if (there.wants === from) this.swap(from, to);
    else mine.wants = to;
  }

  /** Moves a person to a place that is free or a bot's. In a match a bot goes on where the person was. */
  private move(from: number, to: number): void {
    const room = this.room!;
    const mine = room.seats[from]!;
    const ws = this.sockets[from]!;
    const bot = room.seats[to];
    room.seats[to] = { ...mine, wants: null, tally: bot?.tally ?? noTally() };
    room.seats[from] = null;
    this.sockets[from] = null;
    this.sim?.watchers.delete(from);
    if (this.sim && from < TEAM.players) {
      room.seats[from] = { ...this.botSeat(from, this.usualLevel()), gone: true, tally: mine.tally };
      this.sim.setBot(from, this.newBot(from));
    }
    if (this.sim && to < TEAM.players && !this.sim.players[to]) this.sim.addPlayer(to);
    if (this.sim?.players[to]) this.sim.setBot(to, null);
    else this.sim?.addWatcher(to);
    this.attach(ws, to);
    this.send(ws, { t: 'seat', seat: to });
    for (const s of room.seats) if (s?.wants === from) s.wants = null;
  }

  private swap(a: number, b: number): void {
    const room = this.room!;
    const [sa, sb, wa, wb] = [room.seats[a]!, room.seats[b]!, this.sockets[a], this.sockets[b]];
    room.seats[a] = { ...sb, wants: null };
    room.seats[b] = { ...sa, wants: null };
    this.sockets[a] = this.sockets[b] = null;
    if (wa) {
      this.attach(wa, b);
      this.send(wa, { t: 'seat', seat: b });
    }
    if (wb) {
      this.attach(wb, a);
      this.send(wb, { t: 'seat', seat: a });
    }
  }

  /** At the start of a round whoever asked for an empty place or a bot's gets it. */
  private grantWishes(): void {
    for (const s of ALL_SEATS) {
      const wish = this.room!.seats[s]?.wants;
      if (wish != null && this.sockets[s] && !this.person(wish)) this.move(s, wish);
    }
  }

  /** Somebody has left for good, or has been away for too long. */
  private giveUp(seat: number, reason: 'left' | 'forfeit'): void {
    const room = this.room!;
    const mine = room.seats[seat];
    if (!mine) return;
    this.sim?.watchers.delete(seat);
    const playing = this.inMatch() && seat < TEAM.players;
    if (playing) {
      room.seats[seat] = { ...this.botSeat(seat, this.usualLevel()), gone: true, tally: mine.tally };
      const others = PLAYER_SEATS.some((s) => this.person(s));
      if (room.setup.size === 1) this.endMatch(others ? ((1 - teamOf(seat)!) as Team) : null, reason);
      else if (!others) this.endMatch(null, reason);
    } else {
      room.seats[seat] = null;
      if (this.inMatch() && !ALL_SEATS.some((s) => this.person(s))) this.endMatch(null, reason);
    }
    this.goOnWithout(seat);
    this.findOwner();
  }

  /** The owner does not want this person here. Their browser cannot come back to this room. */
  private sendAway(seat: number): void {
    const { kicked, seats } = this.room!;
    const { browser } = seats[seat]!;
    // The same browser as the owner's: somebody who tries the game out in two tabs.
    const own = seats.some((s, i) => i !== seat && s?.browser === browser);
    if (browser && !own) kicked.push(browser);
    if (kicked.length > ROOM.mostKicked) kicked.shift();
    const ws = this.sockets[seat];
    if (ws) this.release(ws, CLOSE.kicked, 'kicked');
    this.giveUp(seat, 'left');
  }

  /** The owner keeps the room while they are here. Then it goes to whoever has been here longest. */
  private findOwner(): void {
    const room = this.room!;
    const now = room.seats.findIndex((s) => s?.token != null && s.token === room.owner);
    if (now >= 0 && (this.sockets[now] || this.inMatch())) return;
    const here = ALL_SEATS.filter((s) => this.person(s) && this.sockets[s]).sort((a, b) => room.seats[a]!.since - room.seats[b]!.since);
    if (here.length > 0) room.owner = room.seats[here[0]!]!.token;
    else if (now < 0) room.owner = null;
  }

  private changeSetup(setup: Setup): void {
    const room = this.room!;
    if (setup.map !== room.setup.map) room.map = drawMap(setup, null);
    room.setup = setup;
    const used = seatsFor(setup.size);
    // Whoever only finished the last match for somebody was shown with its result. Bots without a place go too.
    for (const s of PLAYER_SEATS) if (room.seats[s]?.token === null && (room.seats[s]!.gone || !used.includes(s))) room.seats[s] = null;
    for (const s of PLAYER_SEATS) {
      const seat = this.person(s);
      if (!seat || used.includes(s)) continue;
      const places = [...used.filter((u) => teamOf(u) === teamOf(s)), ...used, ...SPECTATOR_SEATS];
      // A person comes before a bot.
      const to = places.find((u) => !room.seats[u]) ?? places.find((u) => !this.person(u));
      if (to === undefined) continue;
      if (this.sockets[s]) this.move(s, to);
      else [room.seats[to], room.seats[s]] = [seat, null];
    }
  }

  /** Somebody has to play, both teams need a person or a bot, and everybody who is here to play has to be ready. The owner says so with the start. */
  private canStart(): boolean {
    const { setup, seats, owner } = this.room!;
    const used = seatsFor(setup.size);
    const people = used.filter((s) => this.sockets[s]);
    if (people.some((s) => !seats[s]!.ready && seats[s]!.token !== owner)) return false;
    return people.length > 0 && new Set(used.filter((s) => this.sockets[s] || (!this.isEmpty(s) && !this.person(s))).map(teamOf)).size === 2;
  }

  // ---- Bots, as the owner wants them

  private setBot(seat: number, level: BotLevel | null): void {
    const room = this.room!;
    if (!seatsFor(room.setup.size).includes(seat) || this.person(seat)) return;
    const now = this.isEmpty(seat) ? null : room.seats[seat];
    room.seats[seat] = level && (now ? { ...now, bot: level } : this.botSeat(seat, level));
  }

  /** Bots on every empty place, or with null none at all. */
  private fill(level: BotLevel | null): void {
    for (const s of seatsFor(this.room!.setup.size)) if (level === null || this.isEmpty(s)) this.setBot(s, level);
  }

  /** For somebody who is away or has left: as good as the other bots of this room. */
  private usualLevel(): BotLevel {
    return this.room!.seats.find((s) => s?.bot && !s.gone)?.bot ?? 'medium';
  }

  // ---- Match

  private botSeat(seat: number, level: BotLevel): Seat {
    return { name: TEAM_BOT.names[seat % TEAM_BOT.names.length]!, look: botLook(seat, this.room!.match), token: null, browser: null, ready: false, bot: level, gone: false, holdUntil: null, wants: null, since: 0, loaded: null, tally: noTally() };
  }

  private newBot(seat: number): Bot {
    const room = this.room!;
    return new Bot(room.seats[seat]?.bot ?? this.usualLevel(), seat, room.seed ^ (this.sim?.tick ?? 0));
  }

  /** A bot plays on for somebody who is away. */
  private standIn(seat: number): void {
    this.sim?.setBot(seat, this.newBot(seat));
  }

  /** Somebody is away or has left. A bot takes over, or the match waits when nobody is there for whom it could go on. */
  private goOnWithout(seat: number): void {
    if (this.room!.phase !== 'live') return;
    if (!this.canGoOn()) this.pauseMatch();
    else if (seat < TEAM.players) this.standIn(seat);
  }

  private startMatch(): void {
    const room = this.room!;
    const { setup } = room;
    room.match++;
    [room.seed, room.secret] = [randomNumber(), randomNumber()];
    room.phase = 'live';
    room.end = null;
    for (const s of ALL_SEATS) {
      const seat = room.seats[s];
      if (seat?.gone) room.seats[s] = null;
      else if (seat) Object.assign(seat, { wants: null, tally: noTally() });
    }
    this.sim = new Simulation({ seed: room.seed, secret: room.secret, mode: setup.mode, map: MAPS[room.map], size: setup.size, ...drawRules(setup), seats: seatsFor(setup.size).filter((s) => room.seats[s]) });
    this.fillSim();
    room.saved = this.sim.checkpoint();
    this.startLoop();
  }

  /** Bots for every seat without a connected person, and a place for everybody who watches. */
  private fillSim(): void {
    const sim = this.sim!;
    for (const s of sim.seats) if (!this.sockets[s]) this.standIn(s);
    for (const s of SPECTATOR_SEATS) if (this.sockets[s]) sim.addWatcher(s);
  }

  /** A duel waits for both. In a team a bot can stand in, as long as somebody is there to play. When everybody only watches, the bots play on for them. */
  private canGoOn(): boolean {
    const people = PLAYER_SEATS.filter((s) => this.person(s));
    if (people.length === 0) return SPECTATOR_SEATS.some((s) => this.sockets[s]);
    const here = people.filter((s) => this.sockets[s]);
    return here.length > 0 && (this.room!.setup.size > 1 || here.length === people.length);
  }

  private pauseMatch(): void {
    const room = this.room!;
    // Leaving while the final result is on screen changes nothing.
    if (this.decided() !== null) return this.endMatch(null, 'score');
    this.stopLoop();
    room.phase = 'paused';
    // Written once, because the object can fall asleep during the pause and lose its memory.
    room.saved = this.sim?.save() ?? room.saved;
    this.sim = null;
  }

  private resumeMatch(): void {
    const room = this.room!;
    if (this.decided() !== null) return this.endMatch(null, 'score');
    room.phase = 'live';
    this.sim = new Simulation({ seed: room.seed, secret: room.secret, map: MAPS[room.map], size: room.setup.size }, room.saved ?? undefined);
    this.fillSim();
    room.saved = this.sim.checkpoint();
    this.startLoop();
  }

  /** The team that has already won enough rounds, if any. */
  private decided(): Team | null {
    const match = this.sim?.match ?? this.room?.saved?.match;
    return match ? matchWinner(match) : null;
  }

  private endMatch(winner: Team | null, reason: EndReason): void {
    const room = this.room!;
    const match = this.sim?.match ?? room.saved?.match;
    const won = this.decided();
    if (match) room.score = [...match.score];
    this.keepTallies();
    room.end = won === null ? { winner, reason } : { winner: won, reason: 'score' };
    this.stopLoop();
    this.sim = null;
    room.saved = null;
    room.phase = 'ended';
    room.map = drawMap(room.setup, room.map);
    for (const s of room.seats) if (s) Object.assign(s, { wants: null, ready: false });
  }

  private keepTallies(): void {
    const room = this.room!;
    const { saved } = room;
    if (this.sim) for (const s of this.sim.seats) {
      if (room.seats[s]) room.seats[s]!.tally = { ...this.sim.players[s]!.tally };
    } else saved?.seats.forEach((s, i) => {
      if (room.seats[s]) room.seats[s]!.tally = { ...saved.tallies[i]! };
    });
  }

  private startLoop(): void {
    this.stopLoop();
    const now = Date.now();
    this.clock = new TickClock(now, TICK_MS, NET.maxCatchUpSteps);
    this.lastSnapshotTick = this.lastLoopReportTick = this.sim!.tick;
    this.lastCallback = now;
    this.callbackGaps = [];
    this.told = [];
    this.lastNewsTick = 0;
    this.timer = setInterval(() => this.onTimer(), NET.loopIntervalMs);
  }

  /** A pending timer keeps the object awake and billed, so every way out of a match comes through here. */
  private stopLoop(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    this.clock = null;
  }

  private onTimer(): void {
    const sim = this.sim;
    if (!sim || !this.clock) return this.stopLoop();
    const now = Date.now();
    this.callbackGaps.push(now - this.lastCallback);
    this.lastCallback = now;

    for (let n = this.clock.advance(now); n > 0 && sim.change !== 'over'; n--) sim.step();
    if (sim.change && this.onMatchChange(sim)) return;

    // After a catch-up burst only the newest state is worth sending.
    if (sim.tick - this.lastSnapshotTick >= NET.ticksPerSnapshot) {
      this.lastSnapshotTick = sim.tick;
      // A snapshot takes that player's news with it, and a bot reads its own.
      for (const s of ALL_SEATS) {
        if (this.sockets[s] && (sim.players[s] || sim.watchers.has(s))) this.trySend(this.sockets[s], encodeSnapshot(sim.snapshotFor(s, now)));
      }
    }
    if (sim.tick - this.lastNewsTick >= NEWS_TICKS) this.sendNews();
    if (sim.tick - this.lastLoopReportTick >= TICK_RATE * 5) {
      this.lastLoopReportTick = sim.tick;
      const g = this.callbackGaps;
      this.callbackGaps = [];
      const report: ServerMessage = { t: 'loop', p50: percentile(g, 0.5), p95: percentile(g, 0.95), max: Math.max(...g), rewindMs: Math.round(sim.rewindMs) };
      sim.rewindMs = 0;
      for (const ws of this.sockets) this.send(ws, report);
    }
  }

  /** The table of players and the things on the floor, for everybody for whom something has changed. */
  private sendNews(): void {
    const sim = this.sim!;
    this.lastNewsTick = sim.tick;
    const fallenFor = (team: Team | null): FloorMessage['fallen'] => sim.fallen
      .filter(({ seat, by }) => team === null || teamOf(seat) === team || (by !== null && teamOf(by) === team))
      .map(({ seat, x, z }) => ({ seat, x: short(x), z: short(z) }));
    // Before the start a gun on the floor would tell the other team where somebody waits.
    const floorFor = (team: Team | null): string => JSON.stringify({
      t: 'floor', fallen: fallenFor(team), items: sim.items.filter((i) => team === null || sim.match.phase !== 'freeze' || teamOf(i.by) === team)
        .map(({ id, gun, x, y, z }) => ({ id, gun, x: short(x), y: short(y), z: short(z) })),
    } satisfies ServerMessage);
    const floors = [floorFor(0), floorFor(1), floorFor(null)];
    const tally = PLAYER_SEATS.map((s) => {
      const t = sim.players[s]?.tally;
      return t ? ([t.kills, t.deaths, t.assists] as const) : null;
    });
    for (const s of ALL_SEATS) {
      const ws = this.sockets[s];
      if (!ws) continue;
      const team = teamOf(s);
      const money = PLAYER_SEATS.map((o) => (team !== null && teamOf(o) === team ? (sim.players[o]?.money ?? null) : null));
      const table = JSON.stringify({ t: 'table', tally, money, shop: sim.canShop(s) } satisfies ServerMessage);
      const floor = floors[team ?? 2]!;
      const told = (this.told[s] ??= { table: '', floor: '' });
      if (told.table !== table) this.trySend(ws, (told.table = table));
      if (told.floor !== floor) this.trySend(ws, (told.floor = floor));
    }
  }

  /** A new part of the round has begun. Returns true when the match is over. */
  private onMatchChange(sim: Simulation): boolean {
    const { change } = sim;
    sim.change = null;
    if (change === 'over') this.endMatch(null, 'idle');
    else {
      if (change === 'freeze') this.grantWishes();
      this.keepTallies();
      this.room!.saved = sim.checkpoint();
    }
    // Going live changes nothing worth keeping. Play does not wait for the disk.
    if (change !== 'live') this.ctx.waitUntil(this.save(true));
    this.broadcastRoom();
    // Whether the shop is open must not come later than the round itself.
    if (this.sim) this.sendNews();
    return change === 'over';
  }

  // ---- Restart, storage and alarms

  /** Runs whenever the object starts, including after a crash or a deploy in the middle of a match. */
  private async recover(): Promise<void> {
    const room = this.room;
    if (!room) return;
    let changed = false;
    if (room.protocol !== PROTOCOL_VERSION) {
      // The game was updated while this room was open. Its players must reload, so empty the room.
      Object.assign(room, { protocol: PROTOCOL_VERSION, phase: 'lobby', setup: DEFAULT_SETUP, map: drawMap(DEFAULT_SETUP, null), owner: null, seed: 0, secret: 0, saved: null, end: null, score: [0, 0], seats: emptySeats(), kicked: [] } satisfies Partial<StoredRoom>);
      this.sockets = ALL_SEATS.map(() => null);
      for (const ws of this.ctx.getWebSockets()) this.refuse(ws, 'version');
      changed = true;
    }
    if (room.phase === 'live') {
      room.phase = 'paused';
      changed = true;
      // Browsers must see the break: the clock may jump back to the start of the round.
      this.broadcastRoom();
    }
    for (const s of ALL_SEATS) {
      const seat = room.seats[s];
      if (seat && !this.isHere(s) && seat.holdUntil === null) {
        seat.holdUntil = Date.now() + ROOM.seatHoldMs;
        changed = true;
      }
    }
    if (room.phase === 'paused' && this.canGoOn()) {
      this.resumeMatch();
      changed = true;
    }
    if (changed) {
      await this.save();
      this.broadcastRoom();
    }
  }

  /** quick: messages may go out before the write is confirmed. */
  private async save(quick = false): Promise<void> {
    if (!this.room) return;
    await this.ctx.storage.put('room', this.room, { allowUnconfirmed: quick });
    await this.schedule();
  }

  /** One alarm covers both seat holds and room expiry. */
  private async schedule(): Promise<void> {
    const room = this.room!;
    const times = [room.expiresAt];
    for (const s of room.seats) if (s?.holdUntil != null) times.push(s.holdUntil);
    const next = Math.min(...times);
    if ((await this.ctx.storage.getAlarm()) !== next) await this.ctx.storage.setAlarm(next);
  }

  private async findColo(): Promise<void> {
    try {
      const r = await fetch('https://www.cloudflare.com/cdn-cgi/trace', { signal: AbortSignal.timeout(3000) });
      this.colo = /^colo=(\w+)$/m.exec(await r.text())?.[1] ?? '';
      if (this.colo && this.room) await this.ctx.storage.put('colo', this.colo);
    } catch {
      // Only a diagnostic.
    }
  }

  // ---- Sending

  /** seat: whom it is for. The defenders are not told where the others start. */
  private roomMessage(seat: number): RoomMessage {
    const room = this.room!;
    const now = Date.now();
    const match = this.sim?.match ?? room.saved?.match;
    const owner = room.seats.findIndex((s) => s?.token != null && s.token === room.owner);
    const team = teamOf(seat);
    const mayKnow = match?.mode === 'classic' && (team === null || team === attackersIn(match.round, match));
    const info = (seat: Seat | null, s: number): PlayerInfo | null => seat && {
      name: seat.name, look: seat.look, bot: seat.bot, gone: seat.gone, connected: this.isHere(s), ready: seat.ready, wants: seat.wants,
      loading: seat.token !== null && seat.loaded !== room.map,
      holdMs: seat.holdUntil === null ? null : Math.max(0, seat.holdUntil - now),
      ...(this.sim?.players[s]?.tally ?? seat.tally),
    };
    return {
      t: 'room',
      phase: room.phase === 'live' ? (match?.phase ?? 'live') : room.phase,
      setup: room.setup,
      map: room.map,
      owner: owner < 0 ? null : owner,
      seats: room.seats.map(info),
      score: match?.score ?? room.score,
      round: match ? { number: match.round, layout: mayKnow ? match.layout : null, liveTicks: match.liveTicks, result: match.result, length: match.length, first: match.first } : null,
      match: room.match,
      seed: room.seed,
      end: room.end,
    };
  }

  private broadcastRoom(): void {
    if (!this.room) return;
    this.sockets.forEach((ws, seat) => ws && this.send(ws, this.roomMessage(seat)));
  }

  private send(ws: WebSocket | null, m: ServerMessage): void {
    this.trySend(ws, JSON.stringify(m));
  }

  private trySend(ws: WebSocket | null, data: string | ArrayBuffer): void {
    try {
      ws?.send(data);
    } catch {
      // The close event for this socket follows and does the clean-up.
    }
  }

  private seatOf(ws: WebSocket): number | null {
    const seat = this.sockets.indexOf(ws);
    return seat < 0 ? null : seat;
  }

  private attach(ws: WebSocket, seat: number): void {
    this.sockets[seat] = ws;
    // Somebody new here has not heard anything yet.
    delete this.told[seat];
    ws.serializeAttachment({ seat } satisfies Attachment);
  }

  private release(ws: WebSocket, code: number, reason: string): void {
    const seat = this.seatOf(ws);
    if (seat !== null) this.sockets[seat] = null;
    ws.serializeAttachment({ seat: null } satisfies Attachment);
    ws.close(code, reason);
  }

  /** Token bucket. The excess is dropped, never punished: a network stall delivers everything at once. */
  private allow(ws: WebSocket): boolean {
    const now = Date.now();
    const b = this.buckets.get(ws) ?? { tokens: NET.messageBurst as number, at: now };
    b.tokens = Math.min(NET.messageBurst, b.tokens + ((now - b.at) / 1000) * NET.messagesPerSecond);
    b.at = now;
    this.buckets.set(ws, b);
    if (b.tokens < 1) return false;
    b.tokens -= 1;
    return true;
  }
}
