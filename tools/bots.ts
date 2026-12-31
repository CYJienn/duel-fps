// Scripted players for measuring a real server. Needs Node 24.
//
//   node tools/bots.ts --url https://duel-fps.example.workers.dev --seconds 60
//       Two bots play; prints ping, snapshot gaps, server timer gaps and server location.
//   node tools/bots.ts --url ... --size 5 --map oldtown --people 10
//       A full team match. Places that no scripted player takes are played by the server's own bots.
//   node tools/bots.ts --url ... --rooms 9
//       Creates rooms with and without the location hint and prints where each one landed.
//       The server allows 10 new rooms a minute, so 9 keeps one free.
import { parseArgs } from 'node:util';
import { PROTOCOL_VERSION, TICK_RATE } from '../src/shared/config.ts';
import { MAPS_HASH } from '../src/shared/map.ts';
import { percentile } from '../src/shared/math.ts';
import { BTN } from '../src/shared/movement.ts';
import { decodeSnapshot, encodeInput, type Command, type ServerMessage } from '../src/shared/protocol.ts';

const { values: args } = parseArgs({
  options: {
    url: { type: 'string', default: 'http://localhost:5173' },
    seconds: { type: 'string', default: '30' },
    rooms: { type: 'string' },
    size: { type: 'string', default: '1' },
    map: { type: 'string', default: 'depot' },
    people: { type: 'string', default: '2' },
  },
});
const base = new URL(args.url).origin;
const people = Number(args.people);
const fill = people < Number(args.size) * 2 ? '&bots=medium' : '';
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

async function create(hint?: 'none'): Promise<string> {
  const r = await fetch(`${base}/api/rooms?size=${args.size}&map=${args.map}${fill}${hint ? '&hint=none' : ''}`, { method: 'POST', headers: { Origin: base } });
  if (!r.ok) throw new Error(`Could not create a room: ${r.status}`);
  return ((await r.json()) as { id: string }).id;
}

class Bot {
  readonly gaps: number[] = [];
  readonly pings: number[] = [];
  readonly loops: { p50: number; p95: number; max: number }[] = [];
  colo = '';
  joined = false;
  private seat = -1;
  private ready = false;
  private started = false;
  sent = 0;
  private last = 0;
  private tick = 0;
  private seq = 0;
  private live = false;
  private timer: NodeJS.Timeout | undefined;
  private readonly ws: WebSocket;

  constructor(id: string, name: string) {
    // Node's WebSocket accepts headers. The server refuses connections without a matching Origin.
    const Ctor = WebSocket as unknown as new (url: string, o: { headers: Record<string, string> }) => WebSocket;
    this.ws = new Ctor(`${base.replace('http', 'ws')}/api/rooms/${id}/ws`, { headers: { Origin: base } });
    this.ws.binaryType = 'arraybuffer';
    this.ws.onopen = () => this.ws.send(JSON.stringify({ t: 'join', protocol: PROTOCOL_VERSION, mapHash: MAPS_HASH, name }));
    this.ws.onmessage = (e: MessageEvent) => (typeof e.data === 'string' ? this.text(JSON.parse(e.data)) : this.snapshot(e.data));
    this.ws.onclose = (e: CloseEvent) => {
      clearInterval(this.timer);
      if (e.code !== 1000 && e.code !== 1005) console.log(`${name}: connection closed, code ${e.code} ${e.reason}`);
    };
  }

  private text(m: ServerMessage): void {
    if (m.t === 'welcome') {
      this.joined = true;
      this.colo = m.colo;
      this.seat = m.seat;
    } else if (m.t === 'room') {
      const players = m.seats.filter((p) => p && !p.bot && p.connected).length;
      if (m.phase === 'lobby' && !this.ready) {
        this.ready = true;
        this.ws.send(JSON.stringify({ t: 'loaded', map: m.map }));
      }
      if (m.phase === 'lobby' && m.owner === this.seat && players === people && !this.started) {
        this.started = true;
        this.ws.send(JSON.stringify({ t: 'start' }));
      }
      this.live = m.phase === 'freeze' || m.phase === 'live';
      if (this.live && !this.timer) this.timer = setInterval(() => this.play(), 2000 / TICK_RATE);
    } else if (m.t === 'loop') {
      this.loops.push(m);
    }
  }

  private play(): void {
    if (!this.live) return;
    const t = performance.now();
    const buttons = [BTN.forward, BTN.right, BTN.back, BTN.left][Math.floor(t / 500) % 4]!;
    const trigger = Math.floor(t / 1000) % 3 === 0 ? BTN.fire : 0;
    const command = (): Command => ({ seq: ++this.seq, buttons: buttons | trigger, yaw: Math.floor(t * 20) & 0xffff, pitch: 0, viewTime: 0 });
    this.ws.send(encodeInput({ lastTick: this.tick, pingStamp: Math.round(t) & 0xffff, commands: [command(), command()] }));
    this.sent++;
  }

  private snapshot(data: ArrayBuffer): void {
    const now = performance.now();
    const s = decodeSnapshot(data);
    if (!s) return;
    this.tick = s.tick;
    if (this.last) this.gaps.push(now - this.last);
    this.last = now;
    if (s.ping && s.ping.heldMs < 255) this.pings.push(((Math.round(now) - s.ping.stamp) & 0xffff) - s.ping.heldMs);
  }

  leave(): void {
    clearInterval(this.timer);
    this.ws.send(JSON.stringify({ t: 'leave' }));
  }
}

const row = (v: number[]): string => [0.5, 0.95, 1].map((p) => percentile(v, p).toFixed(1).padStart(7)).join(' ');

if (args.rooms) {
  for (const hint of [undefined, 'none'] as const) {
    const places = await Promise.all(Array.from({ length: Math.ceil(Number(args.rooms) / 2) }, async () => {
      const r = await fetch(`${base}/api/rooms/${await create(hint)}/where`);
      return ((await r.json()) as { colo: string }).colo || 'unknown';
    }));
    console.log(`${hint === 'none' ? 'no hint     ' : 'default hint'} ${places.join(' ')}`);
  }
} else {
  const id = await create();
  const bots: Bot[] = [];
  // One after the other, so that the first one owns the room.
  for (let i = 0; i < people; i++) {
    bots.push(new Bot(id, `Bot ${i + 1}`));
    await sleep(100);
  }
  await sleep(Number(args.seconds) * 1000);
  console.log('                     median     p95   worst');
  for (const [i, b] of bots.slice(0, 2).entries()) {
    console.log(`bot ${i + 1} ping ms       ${row(b.pings)}`);
    console.log(`bot ${i + 1} snapshot gap  ${row(b.gaps)}   (${b.gaps.length} received, ${b.sent} sent)`);
  }
  const loops = bots[0]!.loops;
  if (loops.length > 0) {
    console.log(`server timer ms      ${percentile(loops.map((l) => l.p50), 0.5).toFixed(1).padStart(7)} ${Math.max(...loops.map((l) => l.p95)).toFixed(1).padStart(7)} ${Math.max(...loops.map((l) => l.max)).toFixed(1).padStart(7)}`);
  }
  console.log(`server location      ${bots[0]!.colo || 'local'}`);
  for (const b of bots) b.leave();
  await sleep(300);
}
process.exit(0);
