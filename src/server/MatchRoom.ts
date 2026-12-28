import { DurableObject } from 'cloudflare:workers';
import { BOT, NET, PROTOCOL_VERSION, ROOM, TICK_MS, TICK_RATE, type BotLevel } from '../shared/config.ts';
import { MAP_HASH } from '../shared/map.ts';
import { matchWinner } from '../shared/match.ts';
import { percentile } from '../shared/math.ts';
import {
  CLOSE, decodeInput, encodeSnapshot, parseClientMessage,
  type ClientMessage, type EndReason, type Phase, type RefusalCode, type RoomMessage, type ServerMessage,
} from '../shared/protocol.ts';
import { Bot } from './bot/bot.ts';
import { randomId } from './ids.ts';
import { Simulation, type SavedSim } from './simulation.ts';
import { TickClock } from './tickLoop.ts';

type SeatNo = 0 | 1;
const SEATS: readonly SeatNo[] = [0, 1];
const other = (s: SeatNo): SeatNo => (s === 0 ? 1 : 0);

interface Seat {
  name: string;
  token: string;
  ready: boolean;
  /** When a missing player loses this seat. Null while connected. */
  holdUntil: number | null;
  /** Set when the server plays this seat itself. A bot is always here and always ready. */
  bot: BotLevel | null;
}

const botSeat = (level: BotLevel): Seat => ({ name: BOT[level].name, token: randomId(), ready: true, holdUntil: null, bot: level });

/** Everything here is written to storage when it changes, never per tick. */
interface StoredRoom {
  /** Version of the code that wrote this. A match saved by an older version cannot be continued. */
  protocol: number;
  expiresAt: number;
  /** 'live' stands for every part of a round. */
  phase: Exclude<Phase, 'freeze' | 'roundEnd'>;
  seats: [Seat | null, Seat | null];
  /** Final score of the last match. During a match the simulation has it. */
  score: [number, number];
  match: number;
  seed: number;
  /** Written at every change of round, and in full at a pause. Null outside a match. */
  saved: SavedSim | null;
  end: { winner: number | null; reason: EndReason } | null;
}

interface Attachment {
  seat: SeatNo | null;
}

export type RoomStatus = 'open' | 'full' | 'expired';

export class MatchRoom extends DurableObject<Cloudflare.Env> {
  private room: StoredRoom | null = null;
  private sockets: [WebSocket | null, WebSocket | null] = [null, null];
  private buckets = new WeakMap<WebSocket, { tokens: number; at: number }>();
  private sim: Simulation | null = null;
  private clock: TickClock | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastSnapshotTick = 0;
  private lastLoopReportTick = 0;
  private callbackGaps: number[] = [];
  private lastCallback = 0;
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

  /** With a level, the server takes the second seat and nobody has to be invited. */
  async create(bot: BotLevel | null = null): Promise<void> {
    if (this.room) return;
    this.room = {
      protocol: PROTOCOL_VERSION, seed: 0,
      expiresAt: Date.now() + ROOM.expiryMs,
      phase: 'lobby', seats: [null, bot && botSeat(bot)], score: [0, 0], match: 0, saved: null, end: null,
    };
    await this.save();
    this.ctx.waitUntil(this.findColo());
  }

  status(): RoomStatus {
    if (!this.room) return 'expired';
    return this.room.seats.every((s) => s !== null) ? 'full' : 'open';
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
    if (size > NET.maxMessageBytes) return;
    if (typeof data === 'string') {
      const m = parseClientMessage(data);
      if (m) await this.onLobbyMessage(ws, m);
      return;
    }
    const seat = this.seatOf(ws);
    if (seat === null || !this.sim) return;
    const packet = decodeInput(data);
    if (!packet) return;
    const p = this.sim.players[seat];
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
    const lost = SEATS.filter((s) => {
      const hold = room.seats[s]?.holdUntil;
      return hold != null && hold <= now;
    });
    if (lost.length > 0) {
      const inMatch = room.phase === 'paused';
      for (const s of lost) room.seats[s] = null;
      if (inMatch) this.endMatch(lost.length === 1 ? other(lost[0]!) : null, 'forfeit');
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
    if (seat === null || !room) return;
    const mine = room.seats[seat];
    if (!mine) return;
    if (m.t === 'ready') {
      if (room.phase !== 'lobby' && room.phase !== 'ended') return;
      mine.ready = m.value;
      if (this.allHere() && room.seats.every((s) => s?.ready)) this.startMatch();
      await this.save();
      this.broadcastRoom();
      return;
    }
    if (m.t === 'level') {
      if ((room.phase !== 'lobby' && room.phase !== 'ended') || !room.seats[other(seat)]?.bot) return;
      room.seats[other(seat)] = botSeat(m.level);
      await this.save();
      this.broadcastRoom();
      return;
    }
    // Leaving on purpose gives the seat up at once.
    const inMatch = room.phase === 'live' || room.phase === 'paused';
    room.seats[seat] = null;
    this.release(ws, CLOSE.left, 'left');
    if (inMatch) this.endMatch(other(seat), 'left');
    await this.save();
    this.broadcastRoom();
  }

  private async onJoin(ws: WebSocket, m: Extract<ClientMessage, { t: 'join' }>): Promise<void> {
    const room = this.room;
    if (!room) return this.refuse(ws, 'expired');
    if (m.protocol !== PROTOCOL_VERSION) return this.refuse(ws, 'version');
    if (m.mapHash !== MAP_HASH) return this.refuse(ws, 'map');

    let seat = SEATS.find((s) => m.reconnectToken !== undefined && room.seats[s]?.token === m.reconnectToken);
    if (seat !== undefined) {
      const old = this.sockets[seat];
      if (old) this.release(old, CLOSE.replaced, 'opened in another tab');
      room.seats[seat]!.holdUntil = null;
    } else {
      seat = SEATS.find((s) => room.seats[s] === null);
      if (seat === undefined) return this.refuse(ws, 'full');
      room.seats[seat] = { name: m.name, token: randomId(), ready: false, holdUntil: null, bot: null };
      if (room.phase === 'ended') {
        room.phase = 'lobby';
        room.score = [0, 0];
        room.end = null;
      }
    }
    this.sockets[seat] = ws;
    ws.serializeAttachment({ seat } satisfies Attachment);
    room.expiresAt = Date.now() + ROOM.expiryMs;

    const player = this.sim?.players[seat] ?? room.saved?.players?.[seat];
    this.sim?.players[seat].queue.reset();
    this.send(ws, {
      t: 'welcome', seat, reconnectToken: room.seats[seat]!.token,
      view: player ? { yaw: player.yaw, pitch: player.pitch, life: player.state.life } : null, colo: this.colo,
    });
    if (room.phase === 'paused' && this.allHere()) this.resumeMatch();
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
    mine.ready = false;
    if (room.phase === 'live') this.pauseMatch();
    await this.save();
    this.broadcastRoom();
  }

  // ---- Match

  private startMatch(): void {
    const room = this.room!;
    room.phase = 'live';
    room.match++;
    room.seed = crypto.getRandomValues(new Uint32Array(1))[0]!;
    room.end = null;
    this.sim = new Simulation(room.seed);
    this.addBots();
    room.saved = this.sim.checkpoint();
    this.startLoop();
  }

  private addBots(): void {
    const sim = this.sim!;
    for (const s of SEATS) {
      const level = this.room!.seats[s]?.bot;
      if (level) sim.players[s].bot = new Bot(level, s, this.room!.seed ^ sim.tick);
    }
  }

  private isHere(s: SeatNo): boolean {
    return this.sockets[s] !== null || Boolean(this.room?.seats[s]?.bot);
  }

  private allHere(): boolean {
    return SEATS.every((s) => this.isHere(s));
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
    this.sim = new Simulation(room.seed, room.saved ?? undefined);
    this.addBots();
    room.saved = this.sim.checkpoint();
    this.startLoop();
  }

  /** The seat that has already won enough rounds, if any. */
  private decided(): SeatNo | null {
    const match = this.sim?.match ?? this.room?.saved?.match;
    return match ? matchWinner(match) : null;
  }

  private endMatch(winner: SeatNo | null, reason: EndReason): void {
    const room = this.room!;
    const match = this.sim?.match ?? room.saved?.match;
    const won = this.decided();
    if (match) room.score = [...match.score];
    room.end = won === null ? { winner, reason } : { winner: won, reason: 'score' };
    this.stopLoop();
    this.sim = null;
    room.saved = null;
    room.phase = 'ended';
    for (const s of room.seats) if (s) s.ready = s.bot !== null;
  }

  private startLoop(): void {
    this.stopLoop();
    const now = Date.now();
    this.clock = new TickClock(now, TICK_MS, NET.maxCatchUpSteps);
    this.lastSnapshotTick = this.lastLoopReportTick = this.sim!.tick;
    this.lastCallback = now;
    this.callbackGaps = [];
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
      for (const s of SEATS) if (this.sockets[s]) this.trySend(this.sockets[s], encodeSnapshot(sim.snapshotFor(s, now)));
    }
    if (sim.tick - this.lastLoopReportTick >= TICK_RATE * 5) {
      this.lastLoopReportTick = sim.tick;
      const g = this.callbackGaps;
      this.callbackGaps = [];
      const report: ServerMessage = { t: 'loop', p50: percentile(g, 0.5), p95: percentile(g, 0.95), max: Math.max(...g), rewindMs: Math.round(sim.rewindMs) };
      sim.rewindMs = 0;
      for (const s of SEATS) this.send(this.sockets[s], report);
    }
  }

  /** A new part of the round has begun. Returns true when the match is over. */
  private onMatchChange(sim: Simulation): boolean {
    const { change } = sim;
    sim.change = null;
    if (change === 'over') this.endMatch(null, 'idle');
    else this.room!.saved = sim.checkpoint();
    // Going live changes nothing worth keeping. Play does not wait for the disk.
    if (change !== 'live') this.ctx.waitUntil(this.save(true));
    this.broadcastRoom();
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
      Object.assign(room, { protocol: PROTOCOL_VERSION, phase: 'lobby', seed: 0, saved: null, end: null, score: [0, 0], seats: [null, null] });
      this.sockets = [null, null];
      for (const ws of this.ctx.getWebSockets()) this.refuse(ws, 'version');
      changed = true;
    }
    if (room.phase === 'live') {
      room.phase = 'paused';
      changed = true;
      // Browsers must see the break: the clock may jump back to the start of the round.
      this.broadcastRoom();
    }
    for (const s of SEATS) {
      const seat = room.seats[s];
      if (seat && !this.isHere(s) && seat.holdUntil === null) {
        seat.holdUntil = Date.now() + ROOM.seatHoldMs;
        changed = true;
      }
    }
    if (room.phase === 'paused' && this.allHere()) {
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

  private roomMessage(): RoomMessage {
    const room = this.room!;
    const now = Date.now();
    const info = (s: SeatNo): RoomMessage['players'][0] => {
      const seat = room.seats[s];
      return seat && { name: seat.name, connected: this.isHere(s), ready: seat.ready, bot: seat.bot };
    };
    const match = this.sim?.match ?? room.saved?.match;
    const hold = (s: SeatNo): number | null => {
      const at = room.seats[s]?.holdUntil;
      return at == null ? null : Math.max(0, at - now);
    };
    return {
      t: 'room',
      phase: room.phase === 'live' ? (match?.phase ?? 'live') : room.phase,
      players: [info(0), info(1)],
      score: match?.score ?? room.score,
      round: match ? { number: match.round, liveTicks: match.liveTicks, result: match.result } : null,
      match: room.match,
      seed: room.seed,
      holdMs: [hold(0), hold(1)],
      end: room.end,
    };
  }

  private broadcastRoom(): void {
    if (!this.room) return;
    const m = this.roomMessage();
    for (const s of SEATS) this.send(this.sockets[s], m);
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

  private seatOf(ws: WebSocket): SeatNo | null {
    return SEATS.find((s) => this.sockets[s] === ws) ?? null;
  }

  private release(ws: WebSocket, code: number, reason: string): void {
    for (const s of SEATS) if (this.sockets[s] === ws) this.sockets[s] = null;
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
