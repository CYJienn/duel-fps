import { env, evictDurableObject, runInDurableObject, SELF } from 'cloudflare:test';
import { afterEach, expect } from 'vitest';
import type { Simulation } from '../../src/server/simulation.ts';
import { PROTOCOL_VERSION } from '../../src/shared/config.ts';
import { MAPS_HASH } from '../../src/shared/map.ts';
import { decodeSnapshot, encodeInput, type BodyState, type RoomMessage, type SavedView, type ServerMessage, type Snapshot } from '../../src/shared/protocol.ts';

export const ORIGIN = 'https://duel.test';
const open: Client[] = [];

export class Client {
  readonly messages: ServerMessage[] = [];
  snapshots: Snapshot[] = [];
  closeCode: number | null = null;
  token = '';
  seat = -1;
  view: SavedView | null = null;
  private seq = 1;
  readonly ws: WebSocket;

  private constructor(ws: WebSocket) {
    this.ws = ws;
    ws.binaryType = 'arraybuffer';
    ws.accept();
    ws.addEventListener('message', (e) => {
      if (typeof e.data === 'string') {
        const m = JSON.parse(e.data) as ServerMessage;
        this.messages.push(m);
        if (m.t === 'welcome') [this.token, this.seat, this.view] = [m.reconnectToken, m.seat, m.view];
        if (m.t === 'seat') this.seat = m.seat;
      } else {
        const s = decodeSnapshot(e.data as ArrayBuffer);
        if (s) this.snapshots.push(s);
      }
    });
    ws.addEventListener('close', (e) => {
      this.closeCode = e.code;
    });
    open.push(this);
  }

  static async connect(id: string): Promise<Client> {
    const r = await SELF.fetch(`${ORIGIN}/api/rooms/${id}/ws`, { headers: { Upgrade: 'websocket', Origin: ORIGIN } });
    expect(r.status).toBe(101);
    return new Client(r.webSocket!);
  }

  static async join(id: string, name: string, reconnectToken?: string, over: object = {}): Promise<Client> {
    const c = await Client.connect(id);
    c.send({ t: 'join', protocol: PROTOCOL_VERSION, mapHash: MAPS_HASH, name, reconnectToken, ...over });
    await until(() => c.messages.length > 0);
    return c;
  }

  send(m: object): void {
    this.ws.send(JSON.stringify(m));
  }

  input(buttons: number, yaw = 0, pitch = 0, viewTime = 0): void {
    const command = { buttons, yaw, pitch, viewTime };
    this.ws.send(encodeInput({
      lastTick: 0, pingStamp: 7,
      commands: [{ seq: this.seq++, ...command }, { seq: this.seq++, ...command }],
    }));
  }

  /** What the newest snapshot says about somebody else. */
  body(seat: number): BodyState | undefined {
    return this.snapshots.at(-1)?.bodies.find((b) => b.seat === seat);
  }

  room(): RoomMessage | undefined {
    return this.messages.filter((m) => m.t === 'room').at(-1) as RoomMessage | undefined;
  }
}

export async function until(cond: () => boolean, ms = 6000): Promise<void> {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error(`timed out waiting for ${cond}`);
    await scheduler.wait(10);
  }
}

/** Without anything else it is a duel between two people on the first map, and Teal has the bomb first. */
export async function createRoom(query = 'size=1'): Promise<string> {
  const r = await SELF.fetch(`${ORIGIN}/api/rooms?map=depot${query.includes('first=') ? '' : '&first=0'}&${query}`, { method: 'POST', headers: { Origin: ORIGIN, 'CF-Connecting-IP': crypto.randomUUID() } });
  expect(r.status).toBe(201);
  return ((await r.json()) as { id: string }).id;
}

export const stubOf = (id: string) => env.MATCH.get(env.MATCH.idFromName(id));
export const status = async (id: string): Promise<string> =>
  ((await (await SELF.fetch(`${ORIGIN}/api/rooms/${id}`)).json()) as { status: string }).status;
export const looping = (id: string): Promise<boolean> =>
  runInDurableObject(stubOf(id), (o) => (o as unknown as { timer: unknown }).timer !== null);
/** The server dies in the middle of a match: the loop just ends, and nobody is told. An object with a running loop cannot be evicted. */
export async function crash(id: string): Promise<void> {
  await runInDurableObject(stubOf(id), (o) => clearInterval((o as unknown as { timer: ReturnType<typeof setInterval> }).timer));
  await evictDurableObject(stubOf(id), { webSockets: 'close' });
}
/** Pretend the 30 s hold (or the hour) has passed. */
export const expire = (id: string, what: 'hold' | 'room'): Promise<void> =>
  runInDurableObject(stubOf(id), (o) => {
    const { room } = o as unknown as { room: { expiresAt: number; seats: ({ holdUntil: number | null } | null)[] } };
    if (what === 'room') room.expiresAt = Date.now() - 1;
    else for (const s of room.seats) if (s?.holdUntil) s.holdUntil = Date.now() - 1;
  });

export const inSim = <T>(id: string, f: (sim: Simulation) => T): Promise<T> =>
  runInDurableObject(stubOf(id), (o) => f((o as unknown as { sim: Simulation }).sim));
/** Lets the current part of the round end now. */
export const skip = (id: string): Promise<void> => inSim(id, (sim) => void (sim.match.phaseEndTick = 0));
/** Everybody in the other team falls, starting from the freeze. */
export async function winRound(id: string, c: Client, team: 0 | 1): Promise<void> {
  await until(() => c.room()?.phase === 'freeze');
  await skip(id);
  await until(() => c.room()?.phase === 'live');
  // Without anybody looking round, the match would end after three rounds.
  await inSim(id, (sim) => void (sim.match.idleRounds = 0));
  await inSim(id, (sim) => sim.alive((1 - team) as 0 | 1).forEach((s) => void (sim.players[s]!.state.hp = 0)));
  await until(() => c.room()?.phase === 'roundEnd');
}

/** Everybody else says that they are ready, and the owner starts. Spectators are not asked. */
export async function begin(owner: Client, ...others: Client[]): Promise<void> {
  const play = others.filter((c) => c.seat < 10);
  for (const c of play) c.send({ t: 'ready', on: true });
  await until(() => play.every((c) => owner.room()?.seats[c.seat]?.ready));
  owner.send({ t: 'start' });
}

/** Two people against each other, in seats 0 and 5. */
export async function startMatch(id: string): Promise<[Client, Client]> {
  const a = await Client.join(id, 'Ann');
  const b = await Client.join(id, 'Ben');
  await begin(a, b);
  await until(() => a.snapshots.length > 0 && b.snapshots.length > 0);
  return [a, b];
}

afterEach(() => {
  for (const c of open.splice(0)) {
    try {
      c.send({ t: 'leave' });
      c.ws.close();
    } catch {
      // Already closed.
    }
  }
});
