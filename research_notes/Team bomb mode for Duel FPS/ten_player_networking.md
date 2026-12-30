# Scaling the server from 2 to 10 players on one Cloudflare Durable Object (checked 2026-12-29)

**How to read this.** DO = Durable Object. Web pages were read through a summarising fetch tool, so wording is paraphrased, with one short exact quote in section 1. Dates are each page's `dateModified`. "Search summary" means the page itself was not opened. "Own code" and "own measurement" refer to this repository. No load test was run and the live site was not contacted, so every capacity figure for 10 players is an estimate unless it says "measured".

**Answers first**
1. **CPU is very unlikely to be the problem.** Estimate: 1 to 4 ms per 16.7 ms step for 10 bodies. The real CPU risk is several bots planning paths in the same step.
2. **Money is not a problem on the Paid plan.** A 5v5 match-hour costs about 1.4 US cents, inside a 5 USD/month minimum.
3. **The Free plan is a serious problem if the 20:1 ratio does not apply to the daily cap.** Ten humans at 30 packets/s would then use up the whole day's allowance in about 6 minutes. If it does apply, they get about 1.9 hours. Still unresolved by any official text.
4. **Bandwidth is small.** About 241 bytes per snapshot, 7 KB/s per player. Delta compression is not needed.
5. **Three limits in the present code will break silently:** positions are capped at ±32.767 m, seat numbers use one bit, and a room accepts at most 8 sockets.

## 1. What are the current Durable Objects limits and prices, Free and Paid?

### Takeaway
Free gives 100,000 requests and 13,000 GB-s a day; Paid costs 5 USD/month and includes 1 million requests and 400,000 GB-s a month. The changelog entries available for 2026 (25 June to 22 December) announce no change to unit prices or CPU limits. Whether 20:1 applies to the Free daily cap is still not stated.

### Cited Findings
**Prices** ([DO pricing, 2026-12-23](https://developers.cloudflare.com/durable-objects/platform/pricing/index.md) unless noted)

| Item | Free | Paid |
|---|---|---|
| Base price | 0 | 5 USD/month minimum per account ([Workers pricing, 2026-12-21](https://developers.cloudflare.com/workers/platform/pricing/index.md)) |
| Requests | 100,000 a day | 1 million a month, then 0.15 USD per million |
| Duration | 13,000 GB-s a day | 400,000 GB-s a month, then 12.50 USD per million GB-s |
| SQLite rows read | 5 million a day | 25 billion a month, then 0.001 USD per million |
| SQLite rows written | 100,000 a day | 50 million a month, then 1.00 USD per million |
| Stored data | 5 GB | 5 GB-month, then 0.20 USD per GB-month |
| Outgoing data | No charge | No charge ([Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/index.md)) |

- The key sentence: "For compute requests billing-only, a 20:1 ratio is applied to incoming WebSocket messages" — [DO pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/index.md)
- The page says 100 incoming messages are charged as 5 requests, and that dashboard metrics keep showing raw messages — [DO pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/index.md)
- Opening a connection counts as one request. Outgoing messages and incoming protocol pings are free — [DO pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/index.md)
- Duration is wall-clock time while the object is active or cannot hibernate, always charged on 128 MB — [DO pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/index.md)
- **When a Free limit is hit:** further operations may fail with an error until 00:00 UTC (08:00 in Malaysia). If the daily rows read or written are used up, no SQLite-backed object in the account can start, even for requests that do not touch storage — [DO pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/index.md)
- The error text seen by a real user on 2026-11-29 was `Exceeded allowed volume of requests in Durable Objects free tier.` That user reported it cleared after about 5 minutes, which does not fit a simple daily reset — [GitHub issue](https://github.com/superdupersimple/simple/issues/20)
- One user reported this block at 64,224.5 requests **after** applying 20:1, with no confirmed explanation — [community thread](https://community.cloudflare.com/t/durable-objects-free-quota-block-below-100k-after-websocket-20-1-adjustment/967650) (search summary; the page refuses automated reading)

**Limits**
- CPU: 30 s by default, configurable to 5 minutes. Each incoming HTTP request or WebSocket message resets the budget to 30 s — [DO limits, 2026-12-22](https://developers.cloudflare.com/durable-objects/platform/limits/index.md)
- Soft limit of 1,000 requests/s per object; received messages up to 32 MiB; key plus value up to 8 MB; 10 GB per object — [DO limits](https://developers.cloudflare.com/durable-objects/platform/limits/index.md)
- Memory: 128 MB per isolate — [DO changelog, Jun 30](https://developers.cloudflare.com/changelog/product/durable-objects/)
- Sockets: no fixed number; the docs speak of thousands per object — [WebSockets, 2026-12-22](https://developers.cloudflare.com/durable-objects/best-practices/websockets/index.md)

**Relevant changes in 2026** ([DO changelog](https://developers.cloudflare.com/changelog/product/durable-objects/))
- Oct 1: pending timers keep an object in memory, billed, for up to 15 minutes per operation.
- Oct 30: deploys wait for active objects, 300 s by default, up to 24 hours (`max_delay`). Best effort.
- Nov 13: spending limits and e-mail alerts for Workers and DOs, with an optional block when the limit is reached. Recorded spend can still pass the limit because reporting is delayed.
- Nov 19: fewer resets when Cloudflare restarts machines. Clients should still reconnect.

### Inferences
- **The community report does not settle the 20:1 question.** The figure mixes ordinary requests and messages divided by 20, and the split is unknown. It could fit either reading.
- **On Paid the doubt disappears,** because the ratio is documented for billing.
- SQLite use is negligible. One or two writes at each round change is tens of rows per match, against 100,000 a day.

### Gaps
- No official statement on the Free cap and 20:1. The project's planned test (just over 100,000 messages in one UTC day) remains the only way to know, and it can block the site until 08:00 Malaysia time ([PLAN.md, risk R1](../../PLAN.md)).
- Not documented: whether a match already running is cut off when the cap is hit, or only new connections fail.
- The changelog page did not show January to May 2026, so earlier changes could not be checked there.

## 2. What does a match cost, and how many match-hours fit?

### Takeaway
With 10 humans at 30 packets/s: 1.9 match-hours a day on Free with 20:1, or 6 minutes without it. On Paid, 1.4 cents per match-hour. Reduce messages from dead players first, then move to 20 packets/s with 3 commands each.

### Cited Findings
- All inputs to the formulas are the prices and allowances in section 1 — [DO pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/index.md)
- Cloudflare's own examples use 0.128 GB x seconds, and round billable usage up to the next million — [DO pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/index.md)
- The input format already accepts 1 to 4 commands per packet (`MAX_COMMANDS = 4`), and the present rate is `commandsPerPacket: 2` — own code: [protocol.ts](../../src/shared/protocol.ts), [config.ts](../../src/shared/config.ts)
- Another browser game on DOs cut its billed messages about 8 times by sending input only when it changed. Its estimate at 100 players fell from about 64 to 13 USD/month — [Stroids, Dec 2026](https://github.com/william-cohen/stroids-io/issues/34)
- A model at December 2026 prices gives 12.50 USD of duration for 10,000 player-hours with 4 players per room — [Edgegap](https://edgegap.com/blog/cloudflare-durable-objects-game-servers) (sells competing hosting)

### Inferences
**Formulas** (H = humans, r = packets/s)
- Raw messages per match-hour = H x r x 3,600
- Billed requests = raw / 20
- Duration = 0.128 x 3,600 = **460.8 GB-s per match-hour**, the same for every match size
- Free hours/day = the smaller of 100,000 / billed and 13,000 / 460.8 = 28.2
- Paid marginal price = billed x 0.15 / 1,000,000 + 460.8 x 12.50 / 1,000,000

**Table** (spectators send nothing; bots cost no messages)

| Humans | Packets/s each | Raw messages/h | Billed requests/h | Free h/day, 20:1 | Free **min**/day, no ratio | Paid, US cents/h |
|---|---|---|---|---|---|---|
| 1 (plus bots) | 30 | 108,000 | 5,400 | 18.5 | 56 | 0.66 |
| 2 | 30 | 216,000 | 10,800 | 9.3 | 28 | 0.74 |
| 4 | 30 | 432,000 | 21,600 | 4.6 | 14 | 0.90 |
| 6 | 30 | 648,000 | 32,400 | 3.1 | 9 | 1.06 |
| 8 | 30 | 864,000 | 43,200 | 2.3 | 7 | 1.22 |
| **10** | **30** | **1,080,000** | **54,000** | **1.9** | **6** | **1.39** |
| 2 | 20 | 144,000 | 7,200 | 13.9 | 42 | 0.68 |
| 4 | 20 | 288,000 | 14,400 | 6.9 | 21 | 0.79 |
| 6 | 20 | 432,000 | 21,600 | 4.6 | 14 | 0.90 |
| 8 | 20 | 576,000 | 28,800 | 3.5 | 10 | 1.01 |
| **10** | **20** | **720,000** | **36,000** | **2.8** | **8** | **1.12** |
| 2 | 15 | 108,000 | 5,400 | 18.5 | 56 | 0.66 |
| 4 | 15 | 216,000 | 10,800 | 9.3 | 28 | 0.74 |
| 6 | 15 | 324,000 | 16,200 | 6.2 | 19 | 0.82 |
| 8 | 15 | 432,000 | 21,600 | 4.6 | 14 | 0.90 |
| 10 | 15 | 540,000 | 27,000 | 3.7 | 11 | 0.98 |

- **Four spectators** sending one message a second each add 14,400 raw or 720 billed per hour: negligible. If they sent 30/s like players, they would add 21,600 billed. They never add duration.
- **Limits are shared by the whole account,** so two rooms at once halve the hours.

**Paid plan, whole month** (rounded up the way Cloudflare's examples do)

| Match-hours a month | 2 humans, 30/s | 10 humans, 30/s | 10 humans, 20/s |
|---|---|---|---|
| 30 | 5.00 USD | 5.15 USD | 5.15 USD |
| 100 | 5.15 USD | 5.75 USD | 5.45 USD |
| 300 | 5.45 USD | 7.40 USD | 6.50 USD |

**Which knob first**
1. **Dead players and round pauses.** Nobody respawns in bomb mode, so a dead player can drop to about 2 packets/s with no effect on play. If players are alive 60% of the time (an assumption), 30/s averages about 19/s.
2. **Spectators send almost nothing:** one small message every 5 to 10 s, for ping.
3. **20 packets/s with 3 commands.** Already allowed by the format. The first command in a packet waits 33 ms instead of 17; the average wait rises by about 8 ms.
4. **Send early when it matters.** When fire, plant or defuse is pressed, send at once with fewer commands. This hides most of the added delay at little cost.
5. **15 packets/s with 4 commands** only if the Free cap forces it. The first command then waits 50 ms, and the server's queue target would probably have to rise too.

One human with 9 bots costs the same as today's solo match, because bots send no network messages.

### Gaps
- The share of time players are alive is assumed. Measure it with bot matches.

## 3. Can one Durable Object simulate 10 players at 60 Hz with bots?

### Takeaway
Yes, very probably, with a large margin. Our own server needs about 0.02 ms per step for two bots, and a similar game ran 30 players at 30 Hz. No published project proves 60 Hz with 10 server-run bots, and long stalls do occur from causes nobody has identified.

### Cited Findings
**Own measurements** ([PLAN.md](../../PLAN.md))
- About **0.02 ms per step** with two bots, on the laptop, of 16.7 ms available. It cannot be read on Cloudflare, because the clock stands still during CPU work.
- The deployed timer reported 8 ms between every callback for 45 s, never later. The file warns that a frozen clock may hide delays.
- Live snapshot gaps: median 33 ms, 95th percentile 42 to 49 ms, worst usually 79 to 109 ms. One room had a single 799 ms gap while another room at the same time had 84 ms.

**Comparable projects**

| Project | Load | Result |
|---|---|---|
| [Fragbreak](https://zackproser.com/blog/fragbreak-multiplayer-shooter-cloudflare) (staging, Nov 2026) | 30 simulated players, 30 Hz, 600 messages/s in, 10 min | 30.00 snapshots/s, no drops, median gap 32.1 ms, 95% under 48 ms, **worst 2,314 ms, unexplained** |
| [Inside Fragbreak](https://zackproser.com/blog/inside-fragbreak) (local) | 30 scripted players | 95% of ticks took 1 ms or less |
| [Tikron](https://raw.githubusercontent.com/ONOFFERDEV/tikron-platform/HEAD/docs/PERF.md) (deployed, Jul 2026) | 100 players, 60 Hz loop | Tick time reads 0 ms (frozen clock), no closes, median frame gap 21.5 ms |
| Tikron (local) | 100 players | Tick 0 ms median, 2 ms max; sending 3 ms median, 11 ms max |
| [Stroids](https://github.com/william-cohen/stroids-io/issues/34) (Dec 2026) | 64 players, 30 Hz | States 91 µs per tick, method not given. Live limit never measured |

- In Fragbreak's tests the players were scripted clients, not AI running inside the server — [Fragbreak](https://zackproser.com/blog/fragbreak-multiplayer-shooter-cloudflare)
- **A known cause of garbage-collection pauses:** each send to an idle socket leaves about 0.56 KB of long-lived garbage. An app with 18 clients and 52 sends per 50 ms saw long pauses about every 10 s, or 16 s after cutting to 20 sends. Pause lengths were not given. Open since 2026-10-14 — [workerd #7745](https://github.com/cloudflare/workerd/issues/7745)
- A community fix exists but was not merged when checked — [workerd PR #7929](https://github.com/cloudflare/workerd/pull/7929)
- Cloudflare warns that many small messages can overwhelm one object and advises batching — [WebSockets](https://developers.cloudflare.com/durable-objects/best-practices/websockets/index.md)
- Riot runs server animation only every fourth tick, saving about 75% of that cost, and none in the buy phase — [Riot, 128-tick servers](https://www.riotgames.com/en/news/valorants-128-tick-servers)

**What our code does per step** (own code)
- Every collision and ray function loops over **all** solids; the map has 43 — [collision.ts](../../src/shared/collision.ts), [map.json](../../src/shared/map.json)
- Each bot casts up to 3 rays at its one opponent, every step — [bot.ts](../../src/server/bot/bot.ts)
- `findPath` allocates two arrays the size of the grid, and `straighten` tests the ground every 0.25 m against all solids, many times per path — [nav.ts](../../src/shared/nav.ts)
- `History` creates one object per player per step and shifts an array — [lagComp.ts](../../src/server/lagComp.ts)

### Inferences
**Estimate for 10 bots on a map with about 110 solids:**
- 0.02 ms x 5 (bodies) x 5 (enemies per bot) x 2.5 (solids) = **1.25 ms per step** on the laptop. This is pessimistic, because only the sight checks grow with the number of enemies.
- If Cloudflare's processors are 2 to 3 times slower (an assumption), that is **about 2.5 to 4 ms of 16.7 ms**.
- Path planning is the exception. By counting operations, one long path could take several milliseconds. If all bots replan in the same step (round start, bomb planted, a loud shot), that could cause a hitch of tens of milliseconds.

**Garbage:** 14 sockets x 30 snapshots/s x 0.56 KB is about 235 KB/s, against 34 KB/s for two players and roughly 580 KB/s in the reported app. Expect occasional pauses, less often than in that report.

**What to do, in order of value**
1. **Limit path planning:** a queue that runs at most one path per step, plus precomputed "can walk straight" data or a small waypoint graph per map. Reuse the arrays.
2. **Let bots think at 10 to 20 Hz, spread over steps:** bot `i` looks for enemies when `(tick + i) % 4 == 0`. Aiming and walking still run every step. Reaction times are far longer than the added 50 ms.
3. **Share sight results.** Bot A sees B largely when B sees A. Cache one result per pair per step and use the visibility table from section 5 to skip impossible pairs.
4. **Add a simple grid for collision:** list the solids touching each 2 m square, and test only those. Rays walk through the squares.
5. **Send one message per client per snapshot,** as the code already does. Do not add separate small messages for kills or bomb events.
6. **Reuse memory:** ring buffers in typed arrays for history.

Items 3, 4 and 6 are not urgent at the estimated load. Items 1 and 2 protect against hitches.

### Gaps
- No production measurement of 60 Hz with 10 server-run bots was found, for any project.
- A small timing test of `step()` and `findPath()` with 10 bots on the new map would replace the estimate. It was not run here, to respect the "no load tests" instruction.
- On Cloudflare, use its CPU profiling, because the code cannot time itself.
- PartyKit, PartyServer and Colyseus: no comparable measured figures found.

## 4. What should the protocol look like for 10 players?

### Takeaway
Extend the present format; do not redesign it. Full quantised snapshots cost about 7 KB/s per player. Fix the position range and seat bits, encode each body once per tick, and give each client only the records it may see.

### Cited Findings
- **Present sizes:** 19-byte header, 50 bytes for your own state, 18 bytes for the opponent, plus events: 88 bytes without events — own code: [protocol.ts](../../src/shared/protocol.ts)
- **Position limit:** coordinates are sent as whole millimetres in 16 bits and clamped at **±32.767 m**. The present map reaches 18.5 m from the centre — own code: [protocol.ts](../../src/shared/protocol.ts), [map.json](../../src/shared/map.json)
- **Seat limit:** `shot` and `kill` events keep only one bit of the seat number — own code: [protocol.ts](../../src/shared/protocol.ts)
- **Room limits:** at most 8 sockets per room and 256 bytes per incoming message, lobby messages included — own code: [config.ts](../../src/shared/config.ts), [MatchRoom.ts](../../src/server/MatchRoom.ts)
- Fragbreak sends full snapshots of 550 bytes for 30 players at 30 Hz, or 16.5 kB/s per browser, with no delta compression described — [Inside Fragbreak](https://zackproser.com/blog/inside-fragbreak), [Fragbreak](https://zackproser.com/blog/fragbreak-multiplayer-shooter-cloudflare)
- Tikron used deltas plus interest management and delivered 12.8 KiB/s per client with 100 shooter players — [Tikron](https://raw.githubusercontent.com/ONOFFERDEV/tikron-platform/HEAD/docs/PERF.md)
- Glenn Fiedler's compression series uses 512 position steps per metre (about 2 mm), and encodes against the last snapshot the receiver confirmed — [Gaffer On Games](https://gafferongames.com/post/snapshot_compression/)
- WebSocket compression is enabled by default in the Workers runtime since compatibility date 2023-08-15 and can be turned off with `no_web_socket_compression` — [Compatibility flags](https://developers.cloudflare.com/workers/configuration/compatibility-flags/index.md)
- **Lost packets:** at 5% simulated loss the longest gap was 401 ms over WebSocket and 152 ms over UDP. On ordinary home Wi-Fi the medians were about equal, 39 to 48 ms — a Cloudflare engineer's test, reported by [Edgegap](https://edgegap.com/blog/cloudflare-durable-objects-game-servers) (original post not found)

### Inferences
**Size with the present fields plus one byte for the seat** (at 30 snapshots/s, before events)

| Other bodies sent | Bytes per snapshot | KB/s per client | With about 70 bytes of network overhead | MB per hour |
|---|---|---|---|---|
| 1 | 89 | 2.7 | 4.8 | 10 |
| 5 | 165 | 5.0 | 7.0 | 18 |
| 9 (all) | 241 | 7.2 | 9.3 | 26 |

Outgoing data is free on Cloudflare, so there is little reason to save bytes.

**Required changes**
1. **Positions:** use steps of 1/512 m (range ±64 m) or 1/256 m (±128 m). Otherwise players beyond 32.767 m are drawn in the wrong place with no error. The browser draws from these values; the server judges hits with its own full-precision history.
2. **Seat:** 4 bits everywhere (0 to 9, plus 15 for "nobody").
3. **Sockets per room:** at least 10 players + 4 spectators + spare places for reconnects, so about 20.
4. **Lobby messages:** 256 bytes may be too small for a character design. Raise the limit for text only, for example to 1 KB, and keep a separate low rate for it.
5. **One clock for all other players.** Every command carries one `viewTime`. That stays correct for all targets as long as the client draws every other player at the same moment in the past. Do not give each player their own delay.

**Encoding**
- Encode each of the 10 bodies once per snapshot, then copy the allowed records into each client's buffer. That is 10 encodings and at most 90 small copies.
- Start each snapshot with a 10-bit mask of the bodies included. A missing bit means "hidden", which is what section 5 needs.
- Send slow facts (names, teams, score, who is alive, money) only when they change.

**Delta compression** is optional. WebSocket is reliable and ordered, so the previous message can be the baseline and no confirmations are needed. The cost is that no message may be skipped and a reconnect needs a full snapshot. Add it only if measurements show a need. Bit packing would save perhaps 20 to 30%, which does not matter here.

**permessage-deflate** will gain little on short binary messages full of changing numbers, and costs CPU and memory. Check whether the live connection negotiated it (`Sec-WebSocket-Extensions` in the browser's network tab). If so, compare with it switched off.

**Lost packets:** one lost packet delays everything behind it for that client only. The present answers remain right: draw 66 to 100 ms in the past, then jump to the newest state after a stall. More players do not make this worse.

### Gaps
- Whether Cloudflare negotiates compression on `ctx.acceptWebSocket()` connections in practice is not documented. Check it in the browser.
- It was not verified whether `send()` copies the buffer immediately. Until it is, do not change a buffer after sending it.

## 5. How can the server stop wallhacks?

### Takeaway
Do not send enemies the player cannot see soon. Use a table computed when the map is built: which floor squares can see which. Allow about **2.5 m** for the viewer's own movement, which covers 150 ms of ping, and keep sending an enemy for half a second after sight is lost.

### Cited Findings
- **Our server sends the opponent's position in every snapshot, behind walls too.** Only noises are filtered, by whether they can be heard — own code: [simulation.ts](../../src/server/simulation.ts), [audibility.ts](../../src/server/audibility.ts)

**Riot's "Fog of War"** ([Riot](https://www.riotgames.com/en/news/demolishing-wallhacks-valorants-fog-war))
- One ray to the body's centre caused large pop-ins. Ten rays (8 box corners, eyes, centre) still missed cases.
- The box was then stretched by velocity x a look-ahead time longer than the expected ping. The article gives no number.
- The final version replaced rays with a **precomputed table** of which map cells can see each other. It answers "visible" if any part of one cell sees any part of the other.
- The first version took about 50% of server time; the final one under 2%.
- An actor that was relevant is assumed to stay so for a short time. A hidden actor is made invisible and untouchable on the client.
- Events missed while hidden left wrong poses afterwards, so state must be complete when the player reappears.
- Riot says it greatly reduces, not removes, the time enemy positions are exposed.

**Counter-Strike**
- A community plugin for CS:GO casts rays against hand-placed boxes with a speed-based look-ahead. It reports 1 to 2% of frame time for 10v10 at 128 ticks on Dust2. Its known problems are invisible players from badly placed boxes — [CornerCulling](https://raw.githubusercontent.com/87andrewh/CornerCullingSourceEngine/master/README.md)

### Inferences
**How large the margin must be.** The browser shows enemies in the past and yourself in the present. When the server decides, it knows your position from this long ago, relative to the frame you will see:

`H = ping + drawing delay + input batching (17 ms) + server queue (33 ms) + one spare snapshot (33 ms)`

| Ping | H with 66 ms drawing delay | Distance at 6.35 m/s | H with 100 ms delay | Distance |
|---|---|---|---|---|
| 30 ms | 179 ms | 1.1 m | 213 ms | 1.4 m |
| 100 ms | 249 ms | 1.6 m | 283 ms | 1.8 m |
| 150 ms | 299 ms | 1.9 m | 333 ms | 2.1 m |

The speed is the fastest in the game, running with the knife. The rifle allows 5.46 m/s ([config.ts](../../src/shared/config.ts)).

- So **2.5 m around the viewer, in every direction,** covers 150 ms with a little to spare. Velocity alone is not enough, because the player can turn.
- The enemy needs less, since the server knows its true position: about 0.5 m plus the body radius, enough for the browser to have two snapshots to draw between.
- With 20 packets/s add 17 ms (0.1 m, still covered). For a player above 150 ms, use a larger table or stop hiding.
- **If too large:** a cheater sees enemies earlier. The margin is about 0.4 s of running, plus the half second after sight is lost. **If too small:** enemies appear from nothing, which hurts every honest player. When in doubt, choose larger.

**Simple version for box maps**
1. **At build time,** take the walkable squares (1 m) of each map. For each pair, cast rays between several points (centre and corners; crouched, standing and jumping height). Any clear ray means "visible".
2. **Widen it:** square A sees B if any square within 2.5 m of **walking** from A sees B or a neighbour of B. Walking distance avoids leaking through thin walls.
3. **Store it as bits.** 1,500 squares need 281 KB, 2,400 need 720 KB. Both are small beside 128 MB.
4. **In the match,** an enemy is sent if the table says so, or was so in the last 0.5 s, or a teammate rule applies. This is a few table lookups per snapshot.
5. **In the air or off the grid:** use the last floor square, and treat unknown as visible.
6. **Hidden means absent.** Send nothing that gives the position away. The scoreboard says who is alive, without positions.
7. **Dead players** receive only what the teammate they are watching receives. Otherwise a dead friend can report enemy positions.
8. **Minimap:** the server decides which enemies are "spotted" and sends only those. Never let the browser work it out from hidden data.
9. **Sounds** already use the server's hearing check. Send a sound's position, not the player's movement.

**Alternative without a table:** 50 viewer-enemy pairs x about 20 rays. That is some 110,000 box tests, estimated at 1 to 2 ms, so spread it over 3 steps. Easier to start with, but it can miss narrow gaps, as Riot found.

**Test for pop-in:** run bot matches through the existing 150 ms delay proxy. On every drawn frame, check that any enemy with a clear line from the player's real eye position was present in the data. The target is zero misses.

### Gaps
- Riot does not publish its look-ahead time, cell size or hold time. The 2.5 m is calculated and the 0.5 s is chosen. Tune both by testing.
- Valve's documentation on what Counter-Strike sends could not be opened (the site refuses automated reading).

## 6. How should lag compensation and fairness work with 10 players?

### Takeaway
The present design scales as it is: looking up an old pose costs almost nothing. Rewind only living enemies who were actually sent to the shooter. Planting and defusing use server time and are never rewound.

### Cited Findings
- **Valve's public code** skips teammates unless friendly fire is on, skips players not sent to that client, and skips distant players outside about 45° of the aim — [player.cpp](https://raw.githubusercontent.com/ValveSoftware/source-sdk-2013/master/src/game/server/player.cpp)
- It keeps at most 1 s of history. If the client's claimed time differs from the server's estimate by more than 0.2 s, the server uses its own — [player_lagcompensation.cpp](https://raw.githubusercontent.com/ValveSoftware/source-sdk-2013/master/src/game/server/player_lagcompensation.cpp)
- **VALORANT** lowered its maximum rewind from 200 to 140 ms, so fewer players are shot after reaching cover — [patch 6.02](https://playvalorant.com/en-us/news/game-updates/valorant-patch-notes-6-02/)
- **Peeker's advantage** at Riot: about 141 ms in the base case with 35 ms ping, about 40 ms less after improving servers and network, and 71 ms with 144 FPS clients. A 10 ms change moved one test match-up from a 90% win rate for the holder to 90% for the peeker — [Riot netcode](https://www.riotgames.com/en/news/peeking-valorants-netcode)
- Riot also uses map layout, inaccuracy while moving and slowing on hit to limit it — [Riot netcode](https://www.riotgames.com/en/news/peeking-valorants-netcode)
- Our server allows 400 ms of rewind and applies damage only after both players have acted — own code: [config.ts](../../src/shared/config.ts), [simulation.ts](../../src/server/simulation.ts)

### Inferences
- **Cost:** 10 players firing at 620 rounds a minute against 5 enemies is about 9 pose lookups per step. No optimisation is needed. Filter for correctness and against cheating, not for speed.
- **Rule for a shot:** candidates are living enemies, sent to the shooter around that time. Test all of them and take the nearest hit before the wall.
- **Friendly fire** needs a decision, because it changes whether a teammate blocks a bullet. Valve's code supports both.
- **Compare times.** Log how far each `viewTime` is from the server's own estimate. Refuse differences above about 200 ms, as Valve does, so nobody can choose an old moment.
- **Rewind limit:** 400 ms protects a friend with a bad connection, but lets a victim be hit up to 2 m behind cover. With 10 players this happens more often. Consider about 250 ms, once logs show how much real players need. The project's own estimate is 270 to 375 ms for 150 ms of added delay, so a lower cap costs those players hits.
- **Our peeker's advantage** is roughly 160 ms at 30 ms ping: 15 + 8 (batching) + 33 (queue) + 8 (snapshot) + 15 + 66 (drawing delay) + 16 (frame). Going to 15 packets/s adds up to about 33 ms, which is why section 2 lists it last.

**Bomb rules on the server**
- The browser sends only "use is held". The server checks zone, floor contact, standing still, alive, carrying the bomb or near it.
- Progress counts in server ticks. Letting go, moving or dying resets it. The browser shows the bar at once and corrects it when the server disagrees.
- **Fix the order inside one step:** movement, damage and deaths, plant and defuse progress, explosion, round result. A defuser killed in the same tick does not finish. Decide in advance who wins when the defuse and the explosion fall on the same tick, and test it.
- Send the tick at which the bomb explodes, not a countdown, so every screen agrees.
- Do not rewind defusing for ping. A slow player must simply start earlier.

### Gaps
- How CS and VALORANT order a defuse and an explosion within one tick was not found.

## 7. What do spectators cost?

### Takeaway
Almost nothing. Encode one shared snapshot and send it to all of them. A 30-second delay needs about 225 KB of memory.

### Cited Findings
- Outgoing messages are free, and duration is charged per object, not per connection — [DO pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/index.md)
- Each extra send does cost CPU and leaves garbage — [WebSockets](https://developers.cloudflare.com/durable-objects/best-practices/websockets/index.md), [workerd #7745](https://github.com/cloudflare/workerd/issues/7745)

### Inferences
- **One shared snapshot:** all 10 bodies plus health, armour and weapon is about 250 bytes, or 7.5 KB/s per spectator.
- **Memory for a delay** at 30 snapshots/s: 10 s is 75 KB, 30 s is 225 KB, 90 s is 675 KB, plus some overhead per stored message.
- Spectators can receive 15 snapshots/s with a longer drawing delay. This halves their sends, and spectators do not aim, so the added delay should not matter to them.
- **Who may see everything?** Full view plus voice chat among friends equals a wallhack for the players. Suggested setting for the room owner: "follow one team only" by default, "see everything" with a 30 s delay.
- If delayed, delay the whole message: positions, sounds, kills and score. Otherwise the scoreboard gives the result away.
- Reject inputs from spectator sockets on the server, and let the spectator list have its own seats (0 to 3), separate from the 10 player seats.

### Gaps
- Default spectator delays in CS or VALORANT were not verified.

## 8. How should the room handle people leaving, restarts and deploys?

### Takeaway
Treat a lost connection as normal. A bot takes over the body at once, the player gets it back on return, and score and round are saved at each round end. There is no "host" to migrate, because the server is not a player's computer; only the room-owner role moves.

### Cited Findings
- **Today one disconnect pauses the whole match** and the seat is held for 30 s — own code: [MatchRoom.ts](../../src/server/MatchRoom.ts), [config.ts](../../src/shared/config.ts)
- **All sockets of one object can drop together.** An open report describes simultaneous closes (code 1006) followed by a restart with zero sockets. Sometimes no close event reaches the server — [workerd #8244](https://github.com/cloudflare/workerd/issues/8244)
- In the same report, one user's three devices each dropped 21 to 24 times a day; about 47% of drops on one object were simultaneous. Another user's clients reconnect in about 0.6 s (median). No Cloudflare reply was visible — [workerd #8244](https://github.com/cloudflare/workerd/issues/8244)
- Sockets accepted with the Hibernation API stay connected when the object takes new code after sleeping. A forced update disconnects them — [WebSockets](https://developers.cloudflare.com/durable-objects/best-practices/websockets/index.md)
- Many connections at once can fail: of 100 opened within 3 s about 20% failed, and none when spread over 10 s — [Tikron](https://raw.githubusercontent.com/ONOFFERDEV/tikron-platform/HEAD/docs/PERF.md)
- The server already saves the score at each round change and restarts the round from it after a crash — own code: [MatchRoom.ts](../../src/server/MatchRoom.ts)

### Inferences
**Leaving and returning**
- Connection lost: the bot controls the same body, health and weapons from the next step. Do not pause for one person out of ten.
- Return with the token: take back control at once if the body is alive, otherwise watch until the next round.
- Pause only if no human is left on either team.
- Detect dead connections by silence: no input for about 3 s means the bot takes over, even without a close event. Dead players and spectators must therefore keep sending a small message.
- Reconnecting browsers should wait a random 0 to 1 s first, then longer each time, so 14 do not arrive at the same moment.
- A 1v1 can keep today's pause.

**Room owner:** if the owner is gone for more than about 10 s, the longest-connected human becomes owner.

**Saving:** store at round ends and when seats change: teams, names, bots, score, round, money, owner, map and settings. This is probably 1 to 3 KB. Never per tick. After a restart, the current round starts again.

**Lobby:** no timers while waiting, so the room can sleep with sockets open, as today. Team swaps are ordinary messages that wake it briefly.

**Deploys:** a longer match (13 rounds of a bomb mode may take 30 minutes or more) no longer fits the default 300 s delay. Set `max_delay` to about 3,600 s, and still avoid deploying during a match.

**Work needed:** the two-seat assumption is written into the types (`SeatNo = 0 | 1`, `other(seat)`, pairs of players) in the room, simulation and bot code. Changing this to a list of seats with a team is the first step, before any new feature.

### Gaps
- How often apac rooms suffer simultaneous drops is unknown. Log every reconnect with its reason and time.

## 9. What are the alternatives if the limits are too tight?

### Takeaway
Workers Paid at 5 USD/month removes the daily cap without any code change. Other hosts cost more or similar and need a rewrite of the room layer. Unreliable transport in a browser is not practical on Cloudflare yet. All of these cost money or work, so the owner decides.

### Cited Findings

| Option | Cost found | What it changes |
|---|---|---|
| Stay on Free | 0 | Daily cap as in section 2. Rooms fail when it is reached |
| Workers Paid | 5 USD/month minimum ([Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/index.md)) | About 868 match-hours of duration and 1 million billed requests a month included. Spend limits available ([changelog, Nov 13](https://developers.cloudflare.com/changelog/product/durable-objects/)) |
| Fly.io, Singapore | 8.50 USD/month for a small shared machine with 1 GB; outgoing data 0.04 USD/GB in Asia Pacific ([Fly.io pricing](https://docs.fly.io/about/pricing)) | Ordinary Node server, always on. We look after rooms, restarts and updates |
| Hetzner, Singapore | 15.99 EUR/month without VAT for the smallest server, 1 processor and 2 GB ([Hetzner](https://www.hetzner.com/cloud-singapore/)) | As above, and we maintain the operating system too |

**UDP, WebRTC and WebTransport**
- Cloudflare opened incoming UDP for Workers as a public beta on 2026-12-16, routed to DOs. It needs a Pro or Business zone and allows one port — [Spectrum changelog](https://developers.cloudflare.com/changelog/product/spectrum/)
- Browsers cannot use raw UDP — [GitHub issue](https://github.com/mizchi/converge_audit/issues/53) (search summary)
- An experiment ran WebTransport, which browsers do support, inside a Worker. The author calls it a trial, not a library, and the public UDP route was not shown working — [webtransport-in-cloudflare-workers](https://github.com/matej21/webtransport-in-cloudflare-workers)
- WebRTC data channels can be unordered and unreliable, which avoids the waiting after a lost packet — [web.dev](https://web.dev/articles/webrtc-datachannels.md) (search summary)

### Inferences
- Fly.io data cost at 10 players and 4 spectators is about 0.5 GB per match-hour, so about 2 US cents.
- On another host there is no message counting, but the machine is paid for even when nobody plays.
- **Suggested order:** (1) reduce messages as in section 2; (2) run the free-cap test at an agreed time; (3) if the cap counts raw messages, 5v5 with humans is not workable on Free, and the owner chooses between Paid and another host; (4) consider WebRTC only if real matches show long stalls.
- Until the test is done, the lobby could show how much of the daily allowance is probably left. The server can count its own messages.

### Gaps
- Which plan the account uses is unknown. The owner can see it in the Cloudflare dashboard.
- Whether Cloudflare's own WebRTC service could carry this traffic was not researched.
- Fly.io prices for other sizes in Singapore did not load.

## 10. What to measure before trusting these numbers

### Takeaway
Six short tests replace most estimates above.

### Cited Findings
- The tools for this partly exist: every 5 s the server reports its timer gaps, and the browsers record snapshot gaps — own code: [MatchRoom.ts](../../src/server/MatchRoom.ts), results in [PLAN.md](../../PLAN.md)

### Inferences

| Test | Where | Passes when |
|---|---|---|
| `step()` with 10 bots on the largest map: median, 95th percentile, worst | Laptop, nothing else running | 95th percentile under 3 ms |
| `findPath()` corner to corner, and 10 in one step | Laptop | Worst step under 8 ms |
| 10 scripted clients + 4 spectators, 10 minutes | Local first; live only with the owner's agreement, since 10 minutes at 30/s is 180,000 raw messages, more than a Free day if 20:1 does not apply | 95th percentile gap under 60 ms, worst recorded |
| Pop-in check at 150 ms added delay | Local, through the delay proxy | No visible enemy missing |
| Player at the map edge | Unit test | Decoded position within 2 mm |
| Free cap: just over 100,000 messages in one UTC day | Live, at a time the owner chooses | Answers the 20:1 question |

### Gaps
- None of these was run for this report.
