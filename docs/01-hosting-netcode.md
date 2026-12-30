# Hosting and netcode

Labels: **[read]** checked in research, **[seen]** search only, **[start]** project starting value to tune.

## Reference build

**Fragbreak** is a browser FPS on almost this exact setup (one Worker, one Durable Object per match, 30 Hz). Read it first.
- [Building the multiplayer shooter on Cloudflare](https://zackproser.com/blog/fragbreak-multiplayer-shooter-cloudflare) [read]
- [Inside Fragbreak](https://zackproser.com/blog/inside-fragbreak) [read]

What it does: timer checks every 8 ms, catch-up capped at 5 ticks, binary snapshots, the same movement function on both sides, 64 stored inputs, correction above 2 cm eased over 100 ms, 1 s of position history, 600 ms rewind cap. The posts do not link to source code.

## Cloudflare setup

Untested starting config, assembled from the docs:

```jsonc
// wrangler.jsonc
{
  "$schema": "./node_modules/wrangler/config-schema.json",
  "name": "duel-fps",
  "main": "./src/server/index.ts",
  "compatibility_date": "2026-12-17", // the runtime date inside Wrangler 4.177.0
  "assets": {
    "not_found_handling": "single-page-application",
    "run_worker_first": ["/api/*"]
  },
  "durable_objects": { "bindings": [{ "name": "MATCH", "class_name": "MatchRoom" }] },
  "migrations": [{ "tag": "v1", "new_sqlite_classes": ["MatchRoom"] }]
}
```

- **Pin `@cloudflare/vite-plugin@1.72.4`.** Version 2 does not read `wrangler.jsonc`.
- Vite plugin setup and deploy scripts: [Get started](https://developers.cloudflare.com/workers/vite-plugin/get-started/) [read]
- Routing and single-page fallback: [Static assets](https://developers.cloudflare.com/workers/static-assets/) [read]
- Each asset file must be under 25 MiB: [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) [read]

### Facts that cause bugs

| Fact | What to do | Source |
|---|---|---|
| Timers keep a Durable Object awake and billed | Start the loop at countdown; clear it at match end or when the room is empty | [WebSockets](https://developers.cloudflare.com/durable-objects/best-practices/websockets/) [read] |
| The Hibernation API lets a waiting lobby sleep with sockets open | Use `ctx.acceptWebSocket()`; restore state from SQLite and socket attachments in the constructor | same page |
| Objects can restart at any time, with no shutdown hook | Save seats and score when they change; clients must reconnect | [Lifecycle](https://developers.cloudflare.com/durable-objects/concepts/durable-object-lifecycle/) [read] |
| In production the clock does not advance during CPU work | Do not time a tick from inside itself; use Cloudflare's profiling | [Performance APIs](https://developers.cloudflare.com/workers/runtime-apis/performance/) [read] |
| Only the first `get()` uses the location hint, and the object never moves | Pass `{ locationHint: "apac-se" }` when creating the room. It is best effort: a tracker shows 64% Singapore, 36% Hong Kong. Keep it a config value and compare it with no hint | [Data location](https://developers.cloudflare.com/durable-objects/reference/data-location/) [read] |
| Deploying can drop live connections | Do not deploy during a match | [WebSockets](https://developers.cloudflare.com/durable-objects/best-practices/websockets/) [read] |

### Free plan

[Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) [read]: 100,000 requests/day and 13,000 GB-s/day. Incoming WebSocket messages count 20 to 1; outgoing messages are free. Limits reset at 08:00 Malaysia time.

Estimate for a duel: 30 messages/s per player gives about **9 match-hours a day**. This assumes the 20:1 ratio also applies to the free daily cap, which Cloudflare does not say. Without it, the cap is about 28 minutes a day.

**With ten people it is about 1.9 match-hours a day, or about 6 minutes.** Bots send nothing, so one person with nine bots costs less than a duel. The dashboard shows raw messages, so only a test above 100,000 messages in one UTC day can settle which number is right. The paid plan costs at least 5 US dollars a month: ask the user first.

Do not write to SQLite every tick.

## Tick loop

- Simulate at a fixed 1/60 s. Broadcast a snapshot every second step.
- With ten bots on the largest map a step takes at most 11 ms on the laptop. Bots take turns with looking for ways and with looking around, so that no single step does everything.
- Use an accumulator: wake about every 8 ms, run the steps that are owed, cap catch-up at 10 steps, drop the rest. **Never treat one timer callback as one tick**; intervals are uneven, especially in local development.
- Why not broadcast at 60 Hz: one project's 16 ms loop delivered a median gap of 21.5 ms ([Tikron measurements](https://raw.githubusercontent.com/ONOFFERDEV/tikron-platform/HEAD/docs/PERF.md) [read]).

## Netcode

Learn from:
- Gabriel Gambetta: [prediction and reconciliation](https://www.gabrielgambetta.com/client-side-prediction-server-reconciliation.html) [read], [lag compensation](https://www.gabrielgambetta.com/lag-compensation.html) [read], [entity interpolation](https://www.gabrielgambetta.com/entity-interpolation.html) [seen], [live demo](https://www.gabrielgambetta.com/client-side-prediction-live-demo.html) [seen]
- Riot: [VALORANT's netcode and peeker's advantage](https://www.riotgames.com/en/news/peeking-valorants-netcode) [read in part]
- Valve: [latency compensating methods](https://developer.valvesoftware.com/wiki/Latency_Compensating_Methods_in_Client/Server_In-game_Protocol_Design_and_Optimization) [seen]
- Colyseus: [netcode guide](https://docs.colyseus.io/netcode) [read] and its [playable labs](https://prediction-colyseus.vercel.app/) [seen]. Learning material only; do not add Colyseus.

### Starting values [start]

| Setting | Value |
|---|---|
| Interpolation delay | 66 ms, adapting up to 100 ms |
| Position history on server | 1 s |
| Lag compensation rewind cap | 400 ms (150 ms added delay needs about 270 to 375 ms) |
| Correction | replay if error exceeds 2 cm, ease over 100 ms, snap above 1 m |
| Input queue on server | about 8 commands per player |

### Flow

1. **Input:** number each command, apply it locally at once, store it, send it.
2. **Snapshot:** server sends state plus the last processed command number. The client drops acknowledged commands and replays the rest.
3. **Opponent:** drawn slightly in the past, between two snapshots.
4. **Shot:** client sends command number, yaw, pitch, and the server time it was showing for the opponent. The server clamps that time to the rewind cap, moves the opponent's hitboxes back, checks walls, and resolves the hit using **its own** record of the shooter's position, ammo, fire rate, recoil and spread.
5. **Spread:** generate it from match seed + shot number, so the client's tracer matches the server. A modified client could predict it, which is acceptable for a game between friends.
6. **After a stall:** use only the newest snapshot. Never process a large input backlog at once, or lag becomes a speed hack.

Tagging and movement inaccuracy also reduce peeker's advantage, so they matter for fairness as well as feel.

### Who is told what

The server leaves out everything that a player cannot see (`src/server/vision.ts`), so a changed browser cannot look through walls.
- Enemies are sent only while there is a free line to some part of their body, also from where both will be 0.2 s later. After that they stay in for 0.5 s.
- Team-mates and what they see are sent as marks for the small map.
- The dead get what their team sees. Spectators see everybody.
- Defenders learn where the bomb lies only when it is planted, or when one of them sees it.

### Transport

Start with WebSocket behind a small `Transport` interface. Its weakness is that a lost packet delays everything after it: [UDP vs TCP](https://gafferongames.com/post/udp_vs_tcp/) [read]. Consider WebRTC only if measured stalls spoil real matches.

## Rooms [start]

1. `POST /api/rooms?size=1..5&map=depot|harbour|oldtown|random&bots=0|1&level=…`: create a 128-bit random ID (`crypto.getRandomValues`, base64url), create the object with the location hint, return `/r/<id>`.
2. `/r/<id>` shows a **Join battle** button. Loading the page must not take a seat, because chat apps open links to make previews. The click also unlocks audio and mouse capture.
3. `GET /api/rooms/:id/ws` upgrades. The first message is `join`. Refuse rooms that were never created.
4. The server assigns a seat and returns a random reconnect token. Keep it in `sessionStorage`, never in the URL.
5. **14 seats:** 0 to 4 are one team, 5 to 9 the other, 10 to 13 watch. Everybody can take a free seat, take over a bot, or ask somebody to swap. During a match a change waits for the next round.
6. The owner chooses size, map, bots and level, and starts when both sides have somebody. When the owner leaves, the next person becomes the owner.
7. On disconnect the seat is held for 30 s. A duel pauses. In a bigger match a bot takes over until the person is back.
8. Unused rooms expire after 1 hour through an alarm.

**Validate every message:** `Origin` on upgrade, size (max 256 bytes), type and length; reject NaN and Infinity; clamp pitch and move axes; require increasing command numbers; limit to about 40 messages/s with a burst of 90, dropping the excess and never disconnecting (a 1 s stall releases about 30 messages at once). Escape player names when displaying them. Rate-limit room creation with the top-level `ratelimits` array in `wrangler.jsonc` (period 10 or 60).

## Done when

- [x] The 15th person sees "room full"
- [x] Refreshing mid-match returns the same seat and score
- [x] Closing both tabs stops the loop
- [x] With 150 ms added round-trip delay, aimed shots at a strafing target hit, and shots aimed 2 m ahead miss
- [x] Snapshot gap median, 95th percentile **and worst** are recorded
- [ ] Two people on different networks have played the deployed build
