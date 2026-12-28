# Cloudflare Workers + Durable Objects hosting for a browser 1v1 FPS (checked 2026-12-28)

Method note: pages were read through a summarising fetch tool, so short quotes are as that tool returned them. "Search summary" marks claims seen only in search output, not on the opened page. Dates are each page's `dateModified`. DO = Durable Object.

## 1. CPU limits on the free plan

### Takeaway
The DO limit is 30 s of CPU per invocation, reset by each incoming HTTP request or WebSocket message. The 10 ms free limit is listed only for Worker HTTP requests and Cron Triggers. A light 60 Hz loop receiving 60 messages/s should be nowhere near it, but no official page says how timer callbacks are accounted.

### Cited Findings
- "Each incoming HTTP request or WebSocket message resets the remaining available CPU time to 30 seconds." The limit is configurable to 5 min via `limits.cpu_ms` — [DO limits, 2026-12-22](https://developers.cloudflare.com/durable-objects/platform/limits/)
- The invocation types listed are "HTTP request, WebSocket message, or Alarm". Timers are not mentioned — [DO limits](https://developers.cloudflare.com/durable-objects/platform/limits/)
- "If you consume more than 30 seconds of compute between incoming network requests, there is a heightened chance that the individual Durable Object is evicted and reset." — [DO limits](https://developers.cloudflare.com/durable-objects/platform/limits/)
- The DO limits page gives no separate, lower CPU figure for Free — [DO limits](https://developers.cloudflare.com/durable-objects/platform/limits/)
- Free 10 ms is listed for "CPU time per HTTP request" and "per Cron Trigger" only; there is no DO row — [Workers limits, 2026-12-22](https://developers.cloudflare.com/workers/platform/limits/)
- First-hand Free-plan probe (2026-11-19): busy loops in a DO completed at about 25 s and were killed at about 35 s. Error: "Durable Object exceeded its CPU time limit and was reset"; sockets close with 1006. CPU was inferred from latency, in a single run — [PR #55](https://github.com/C0ntr0lledCha0s/logseq-cloudflare-selfhost/pull/55)
- Other limits: 1,000 requests/s soft limit per object; 32 MiB received-message limit — [DO limits](https://developers.cloudflare.com/durable-objects/platform/limits/)

### Inferences
- At 1 ms of CPU per step, 60 Hz uses 60 ms/s. While clients send 60 messages/s, the budget is refreshed about every 17 ms. If all messages stopped, it would take about 500 s to use 30 s of CPU. Stopping the loop when the room is empty or paused removes that case.
- The front Worker (room creation, WebSocket upgrade) IS under 10 ms on Free. Keep it to validation and forwarding.

### Gaps
- No source states that CPU used in `setInterval` callbacks is charged to the same budget. Live test: run the loop with no inbound messages, burning a known amount of CPU, and look for a reset.
- Whether Free accounts can raise `limits.cpu_ms` is not stated. The raise-limit text mentions Workers Paid. It is not needed here.

## 2. The 20:1 message ratio, the free cap, and duration

### Takeaway
UNRESOLVED. The official wording ties 20:1 to billing and does not say whether it applies to the free 100,000/day cap. If it does, the cap allows about 9.3 match-hours/day; if not, about 28 minutes. Duration is not the bottleneck.

### Cited Findings
- "For compute requests billing-only, a 20:1 ratio is applied to incoming WebSocket messages"; "100 WebSocket incoming messages would be charged as 5 requests for billing purposes"; "The 20:1 ratio does not affect Durable Object metrics and analytics, which reflect actual usage." — [DO pricing, 2026-12-23](https://developers.cloudflare.com/durable-objects/platform/pricing/index.md)
- Free: 100,000 requests/day and 13,000 GB-s/day, reset 00:00 UTC. "If you exceed any one of the free tier limits, further operations on your Durable Objects may fail with an error." — [DO pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)
- Creating the connection counts as one request. Outgoing messages and incoming protocol pings are free — [DO pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/index.md)
- The Workers Free plan separately has 100,000 Worker requests/day; over that, Error 1027 — [Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
- "Duration is billed in wall-clock time as long as the Object is active and not eligible for hibernation" — [DO pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/index.md)
- Duration is charged on 128 MB regardless of actual use; auto-response messages add no wall-clock time — [DO pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)
- Third-party pages repeat 20:1 next to the free allowance, and one unconfirmed user report says a quota blocked at about 64K requests (search summary; pages not opened, individual source not identified).

### Inferences
- With a timer running the object is not eligible for hibernation, so it is billed for wall-clock time even though sockets use `ctx.acceptWebSocket()`.
- Duration: 0.128 GB x 3600 s = about 461 GB-s per match-hour, so 13,000 GB-s is about 28 match-hours/day.
- Requests: 60 inbound messages/s = 216,000/hour. With 20:1, 10,800/hour = about 9.3 hours/day. Without, about 0.46 hours (28 min)/day.
- The dashboard cannot settle this from the metrics graph, because metrics show raw messages. The old note "check real use in the dashboard" is therefore not enough.

### Gaps
- Live test: on a free account, send more than 100,000 inbound messages in one UTC day (about 28 min of play at 60/s) and see whether operations fail.
- Fallback if the ratio does not apply: the Workers Paid plan (1 million requests/month included, 20:1 for billing), or fewer inbound messages by packing several commands per message.

## 3. Timers and the Hibernation API

### Takeaway
They can be used together. A pending timer only blocks hibernation; clear every timer and the lobby can hibernate with its sockets still open.

### Cited Findings
- All must hold to hibernate: no `setTimeout`/`setInterval` callbacks scheduled; no unfinished I/O or `waitUntil()` promise and no open outbound connection; no standard WebSocket API use; no request/event still being processed — [Lifecycle, 2026-12-22](https://developers.cloudflare.com/durable-objects/concepts/durable-object-lifecycle/)
- Hibernation comes after 10 s idle with those conditions met. An idle object that cannot hibernate is evicted after 70-140 s of inactivity — [Lifecycle](https://developers.cloudflare.com/durable-objects/concepts/durable-object-lifecycle/)
- In-memory state is discarded and the constructor runs again on the next event, including an alarm — [Lifecycle](https://developers.cloudflare.com/durable-objects/concepts/durable-object-lifecycle/)
- "Events such as alarms, incoming requests, and scheduled callbacks prevent hibernation." — [WebSockets, 2026-12-22](https://developers.cloudflare.com/durable-objects/best-practices/websockets/)
- Protocol ping frames get automatic pongs, do not interrupt hibernation and do not call `webSocketMessage`. Socket attachments hold up to 16,384 bytes — [WebSockets](https://developers.cloudflare.com/durable-objects/best-practices/websockets/)
- From compatibility date 2026-10-01, pending timers and other I/O protect an object from eviction for up to 15 min per operation, even without a connected client; duration is billed meanwhile — [DO changelog, Oct 1](https://developers.cloudflare.com/changelog/product/durable-objects/)
- Since Oct 30, deploys are deferred by default: active objects can keep old code up to 300 s while waiting to hibernate. Config: `durable_objects.code_update_strategy` with `mode` and `max_delay` (0-86400 s). Best effort — [DO changelog, Oct 30](https://developers.cloudflare.com/changelog/product/durable-objects/)
- A forced code update disconnects attached WebSockets — [WebSockets](https://developers.cloudflare.com/durable-objects/best-practices/websockets/)

### Inferences
- An alarm set for the future does not appear in the blocking conditions, so the 1-hour room expiry alarm should not stop hibernation; the alarm only wakes the object when it fires.
- With a current compatibility date, a forgotten `setInterval` can bill longer after both players leave. Clearing it matters more than the old notes imply.
- A match is never idle enough to hibernate, so a deploy could still reset it after the delay (300 s default). Raising `max_delay` above match length should reduce that risk.

### Gaps
- How the 15 min protection applies to a repeating `setInterval` is not stated. Inbound messages keep the match active in any case.

## 4. Rate-limiting binding

### Takeaway
The key is `ratelimits`, period 10 or 60. IP keys work technically but Cloudflare advises against them. No official page found confirms free-plan availability.

### Cited Findings
- Top-level `ratelimits` array with `name`, `namespace_id` (string holding a positive integer, unique in the account) and `simple: { limit, period }`. Period "Must be either 10 or 60". Needs Wrangler 4.36.0+ — [Rate limit binding, 2026-11-12](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)
- Usage: `const { success } = await env.MY_RATE_LIMITER.limit({ key })`, return 429 when false — [same page](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)
- Counts are local to each Cloudflare location and approximate; Durable Objects are suggested for one strict global limit — [same page](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)
- "It is not recommended to use IP addresses or locations", because many users can share one — [same page](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)
- Generally available since 2025-09-19 — [Changelog](https://developers.cloudflare.com/changelog/post/2025-09-19-ratelimit-workers-ga/) (search summary)
- A community answer says it works on Free — [community thread](https://community.cloudflare.com/t/are-workers-rate-limiting-api-bindings-free-on-the-workers-free-plan/971323) (search summary; page returned 403, author's standing unknown)

### Inferences
Config and usage for this project (limits are our own choice, adapted from the docs):

```jsonc
"ratelimits": [
  { "name": "ROOM_CREATE_LIMITER", "namespace_id": "1001", "simple": { "limit": 10, "period": 60 } }
]
```

```ts
const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
const { success } = await env.ROOM_CREATE_LIMITER.limit({ key: `create:${ip}` });
if (!success) return new Response("Too many rooms", { status: 429 });
```

- `key` is any string, so an IP is accepted. For anonymous room creation there is no user ID, so an IP key with a loose limit is a reasonable exception to the advice; players on shared mobile networks could share the limit.
- This does not replace the per-socket 40 messages/s limit, which belongs in DO memory.

### Gaps
- Free-plan availability: confirm by deploying the binding on the free account.

## 5. Location

### Takeaway
`apac-se` exists, but Cloudflare recommends plain `apac` for general use, and third-party tracking shows `apac-se` splitting between Singapore and Hong Kong. For objects created from Kuala Lumpur, using no hint lands in Singapore.

### Cited Findings
- Hints include `apac`, `apac-ne` and `apac-se`; footnote: "Prefer `apac` for general Asia-Pacific placement." — [Data location, 2026-06-26](https://developers.cloudflare.com/durable-objects/reference/data-location/)
- Hints are "a best effort and not a guarantee". Default placement is near the first `get()`. Objects do not move afterwards — [Data location](https://developers.cloudflare.com/durable-objects/reference/data-location/)
- Jurisdictions are only `eu`, `us` and `fedramp`; none for Asia — [Data location](https://developers.cloudflare.com/durable-objects/reference/data-location/)
- `apac-se` landing likelihood: Singapore 64.14%, Hong Kong 35.85% (data of 2026-12-28) — [where.durableobjects.live](https://where.durableobjects.live/region/apac-se) (third party)
- From the Kuala Lumpur colo: objects land in Singapore 100%; expected latency 17.7 ms; `apac` 17.08 ms, `apac-se` 17.27 ms, `apac-ne` 81.21 ms. Kuala Lumpur does not host DOs — [KUL page](https://where.durableobjects.live/colo/KUL) (third party)
- From the Singapore colo, about 34 ms to `apac-se` — [SIN page](https://where.durableobjects.live/colo/SIN) (search summary)

### Inferences
- For Malaysia/Singapore players, try creating the object with NO hint first: the tracker shows Singapore 100% from Kuala Lumpur, while the `apac-se` hint can land in Hong Kong. This reverses the existing note's advice.
- The object is placed near whoever triggers the first `get()`, so the room creator's location decides.
- Tracker figures are between Cloudflare locations. They exclude the player's own link, and some providers may enter Cloudflare at a different city.

### Gaps
- No first-hand Southeast Asia gameplay latency found. Live test: create about 20 rooms with and without the hint, log the colo each object runs in, and record round-trip time from each player's home connection.

## 6. Vite plugin, class declaration, compatibility date, local dev, testing

### Takeaway
Three things changed under the existing notes. An unversioned `@cloudflare/vite-plugin` install now gets v2, which does not read `wrangler.jsonc`. `@cloudflare/vitest-pool-workers` was renamed `@cloudflare/vitest-plugin`. `exports` is now the documented way to declare DO classes, though `migrations` still works.

### Cited Findings
**Vite plugin**
- npm tags on 2026-12-28: `latest` = 2.2.3, `latest-1` = 1.72.4 — [npm dist-tags](https://registry.npmjs.org/-/package/@cloudflare/vite-plugin/dist-tags)
- v2.0.0 (release PR merged 2026-12-08) loads `cloudflare.config.ts` and "doesn't support Wrangler configuration files". Cloudflare's automatic setup installs `^1.72.1` for Wrangler projects — [workers-sdk PR #17416](https://github.com/cloudflare/workers-sdk/pull/17416)
- CONFLICT: the docs still describe v2 as beta and v1 as stable — [v2 beta page](https://developers.cloudflare.com/workers/vite-plugin/v2-beta/) (search summary). The get-started page (2026-11-18) still shows an unversioned install with `wrangler.jsonc` — [Get started](https://developers.cloudflare.com/workers/vite-plugin/get-started/)
- v2 needs Vite 7 or 8 — [npm metadata](https://registry.npmjs.org/@cloudflare/vite-plugin/latest)
- v2 projects use the `cf` CLI (`cf dev`, `cf build`, `cf deploy`); Wrangler does not read `cloudflare.config.ts` — [cf migrate, 2026-12-09](https://developers.cloudflare.com/cf/wrangler/migrate/)
- Get-started scripts for the Wrangler route: `vite dev`, `vite build`, `npm run build && vite preview`, `npm run build && wrangler deploy` — [Get started](https://developers.cloudflare.com/workers/vite-plugin/get-started/)
- Latest Wrangler is 4.177.0, Node 22.19+, with workerd 1.20261217.1 — [npm metadata](https://registry.npmjs.org/wrangler/latest)

**Durable Object classes**
- New form: `"exports": { "MatchRoom": { "type": "durable-object", "storage": "sqlite" } }`, plus the usual `durable_objects.bindings` to reach it through `env`. No tags — [DO migrations page, 2026-09-28](https://developers.cloudflare.com/durable-objects/reference/durable-objects-migrations/index.md)
- `exports` and `migrations` cannot be combined for DOs in one Worker. After deploying with `exports` you cannot go back — [same page](https://developers.cloudflare.com/durable-objects/reference/durable-objects-migrations/index.md)
- Existing `migrations` with `new_sqlite_classes` "continue to work unchanged" — [Changelog 2026-06-30](https://developers.cloudflare.com/changelog/post/2026-06-30-declarative-do-class-exports/)
- Free plan: only SQLite-backed DOs — [DO limits](https://developers.cloudflare.com/durable-objects/platform/limits/)

**Compatibility date**
- New projects should use the current date — [Compatibility dates, 2026-04-23](https://developers.cloudflare.com/workers/configuration/compatibility-dates/)
- From 2026-04-07 the runtime auto-replies to WebSocket Close frames — [WebSockets](https://developers.cloudflare.com/durable-objects/best-practices/websockets/)

**Local dev and tests**
- Hibernation works locally in any current Wrangler version, but "the Durable Object is never evicted from memory" — [WebSockets](https://developers.cloudflare.com/durable-objects/best-practices/websockets/)
- Rename to `@cloudflare/vitest-plugin`, config API unchanged — [Changelog 2026-08-19](https://developers.cloudflare.com/changelog/post/2026-08-19-vitest-plugin/) (search summary). Latest is 1.13.2, for Vitest 4.1+ or 5 — [npm metadata](https://registry.npmjs.org/@cloudflare/vitest-plugin/latest)
- Config: `cloudflareTest({ wrangler: { configPath: "./wrangler.jsonc" } })` in `plugins`; import `env` and `exports` from `cloudflare:workers` — [First test, 2026-11-27](https://developers.cloudflare.com/workers/testing/vitest-integration/get-started/write-your-first-test/)
- Helpers from `cloudflare:test`: `runInDurableObject`, `runDurableObjectAlarm`, `evictDurableObject`, `evictAllDurableObjects`, `listDurableObjectIds` — [Testing DOs, 2026-12-22](https://developers.cloudflare.com/durable-objects/examples/testing-with-durable-objects/)
- Storage is isolated per test file, shared within a file. Fake timers do not fire alarms. Dynamic `import()` fails in DO event handlers — [Known issues, 2026-11-30](https://developers.cloudflare.com/workers/testing/vitest-integration/known-issues/)

### Inferences
- Lowest-risk stack: `@cloudflare/vite-plugin@^1.72.1` + `wrangler` 4 + `wrangler.jsonc` + `@cloudflare/vitest-plugin`. It matches the existing notes and lets app and tests share one config. v2 is weeks old and its docs lag.
- Test the simulation as plain functions in ordinary Vitest; use the Workers plugin only for room, seat, reconnect and eviction behaviour. `evictDurableObject` covers the "restart at any time" case local dev never shows.
- Installed workerd is dated 2026-12-17, so a 2026-12-28 compatibility date may be newer than the local runtime supports. 2026-12-17 is a safer start and still includes the 2026-10-01 behaviour.

### Gaps
- Not confirmed: minimum Wrangler version for `exports`, and whether Vite plugin v1 accepts it. Test at scaffold time; if it fails, use `migrations` with `new_sqlite_classes`.
- Vite dev WebSocket behaviour was not separately confirmed.

## 7. Timer accuracy in production

### Takeaway
Average rate holds, spacing is uneven, and rare stalls can be long. First-hand reports exist at 30 Hz and 60 Hz; none is for a 2-player match in Southeast Asia.

### Cited Findings
- Fragbreak (30 Hz, timer checks every 8 ms, 30 bots, 10 min, staging, 27 Nov 2026): 30.00 snapshots/s per client, 0.00% missed, median gap 32.1 ms, 95% under 48.0 ms, worst 2,314 ms, unexplained — [Fragbreak post, 2026-12-09](https://zackproser.com/blog/fragbreak-multiplayer-shooter-cloudflare)
- Fragbreak caps catch-up at 5 ticks, then counts the tick late and resets the due time — [same post](https://zackproser.com/blog/fragbreak-multiplayer-shooter-cloudflare)
- Tikron (deployed staging, 100 simulated players, one run each, client in Korea, July 2026): 33 ms loop gave median 35.4 ms and p95 72.4 ms; 16 ms loop gave median 21.5 ms. Local workerd ran a 50 ms interval at about 62 ms — [Tikron PERF.md](https://raw.githubusercontent.com/ONOFFERDEV/tikron-platform/HEAD/docs/PERF.md)

### Inferences
- These are gaps measured at the client, so they mix timer error with network jitter. They do not isolate the timer.
- A fixed-step accumulator with 30 Hz snapshots fits the evidence. A 66 ms interpolation delay covers the p95 gap of Fragbreak but not Tikron's 72 ms, so adapting to 100 ms is justified.
- The client needs a defined response to a stall of 2 s or more (freeze, then resync).

### Gaps
- No direct production measurement of DO `setInterval` callback spacing found, and no 60 Hz simulation report for two players. Live test: log callback intervals inside the object (p50/p95/p99/worst) alongside client snapshot gaps for a 10 min match.

## 8. Date.now() and performance.now()

### Takeaway
The clock is frozen while code runs and advances after I/O. It is not officially spelled out for timer callbacks, but a production loop that depends on it kept exact average rate.

### Cited Findings
- Both APIs "only advance or increment after I/O occurs"; CPU-only work measures 0 ms. Locally they always advance. Use Profiling to measure deployed DO CPU — [Performance APIs, 2026-10-27](https://developers.cloudflare.com/workers/runtime-apis/performance/)
- `performance.timeOrigin` returns 0 — [Performance APIs](https://developers.cloudflare.com/workers/runtime-apis/performance/)
- "`Date.now()` returns the time of the last I/O." — [Security model, 2026-10-18](https://developers.cloudflare.com/workers/reference/security-model/)
- Fragbreak's loop compares `now()` with a due time on each 8 ms check and measured 30.00 snapshots/s — [Fragbreak post](https://zackproser.com/blog/fragbreak-multiplayer-shooter-cloudflare)

### Inferences
- The clock must advance between timer callbacks in production, or Fragbreak's loop would never owe a tick. Read it once at the start of each callback.
- All steps in one catch-up batch see the same clock value, so derive simulation time from the tick number.

### Gaps
- Clock resolution inside DO timer callbacks is not documented. The live test in section 7 would show it.
