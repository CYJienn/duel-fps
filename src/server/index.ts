import { isBotLevel } from '../shared/config.ts';
import { setupFrom } from '../shared/protocol.ts';
import { isRoomId, randomId } from './ids.ts';
import { DEFAULT_SETUP } from './MatchRoom.ts';
export { MatchRoom } from './MatchRoom.ts';

const json = (body: unknown, status = 200): Response =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get('Origin');
  if (!origin) return false;
  try {
    const { host } = new URL(origin);
    return host === new URL(request.url).host || host === request.headers.get('Host');
  } catch {
    return false;
  }
}

async function createRoom(request: Request, env: Cloudflare.Env): Promise<Response> {
  if (!sameOrigin(request)) return json({ error: 'origin' }, 403);
  // Cloudflare always sets this header. It is missing only in local development.
  const ip = request.headers.get('CF-Connecting-IP');
  if (env.ROOM_CREATE_LIMITER && ip) {
    const { success } = await env.ROOM_CREATE_LIMITER.limit({ key: `create:${ip}` });
    if (!success) return json({ error: 'rate' }, 429);
  }
  // ?hint=none exists so both placements can be measured without a redeploy.
  const query = new URL(request.url).searchParams;
  const number = (v: string | null, usual: unknown): unknown => (v === null ? usual : v === 'random' ? v : Number(v));
  const setup = setupFrom({
    size: number(query.get('size'), DEFAULT_SETUP.size), mode: query.get('mode') ?? DEFAULT_SETUP.mode, map: query.get('map') ?? DEFAULT_SETUP.map,
    length: number(query.get('length'), DEFAULT_SETUP.length), first: number(query.get('first'), DEFAULT_SETUP.first), newYear: query.get('newYear') === 'true',
  });
  // With a level here the room is full of bots from the start.
  const bots = query.get('bots');
  if (!setup || (bots !== null && !isBotLevel(bots))) return json({ error: 'setup' }, 400);
  const hint = query.get('hint') === 'none' ? 'none' : env.LOCATION_HINT;
  const id = randomId();
  // Only the first get() places the object, and it never moves afterwards.
  const stub = env.MATCH.get(
    env.MATCH.idFromName(id),
    hint === 'none' ? undefined : { locationHint: hint as DurableObjectLocationHint },
  );
  await stub.create(setup, bots);
  return json({ id, path: `/r/${id}` }, 201);
}

export default {
  async fetch(request, env): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === '/api/rooms') {
      return request.method === 'POST' ? createRoom(request, env) : json({ error: 'method' }, 405);
    }
    const match = /^\/api\/rooms\/([^/]+)(\/ws|\/where)?$/.exec(pathname);
    if (!match || !isRoomId(match[1]!)) return json({ error: 'not found' }, 404);
    if (request.method !== 'GET') return json({ error: 'method' }, 405);
    const stub = env.MATCH.get(env.MATCH.idFromName(match[1]!));
    if (match[2] === '/ws') {
      return sameOrigin(request) ? stub.fetch(request) : json({ error: 'origin' }, 403);
    }
    if (match[2] === '/where') return json({ colo: await stub.location() });
    return json(await stub.status());
  },
} satisfies ExportedHandler<Cloudflare.Env>;
