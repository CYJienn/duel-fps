# Netcode, CS:GO gunplay behaviour and automated testing (December 2026)

Evidence labels used below:
- **[source]** read directly (code, docs, or page via a fetch tool that summarises).
- **[snippet]** seen only in search results; page not opened.
- **[measured]** local experiment run 2026-12-28 on Windows 11, Chrome 159.0.8154.113, `--headless=new`, raw CDP, Node 24 echo server. Not run through Playwright itself. No URL exists; treat as first-party data.
- Everything under "Inferences" is reasoning, not sourced fact.

"SDK 2013" means Valve's public Source SDK. It is NOT CS:GO's own code; CS:GO is a later branch and may differ.

## 1. Lag compensation rewind cap: is 250 ms enough?

### Takeaway
No. 150 ms added round trip + 66 to 100 ms interpolation already uses 216 to 250 ms before real base latency, input batching, tick alignment and server buffering. A realistic total is about 270 to 375 ms. Suggested starting cap: 400 ms.

### Cited Findings
- Source's composition: `correct` = network latency + the client's interpolation time, clamped to `[0, sv_maxunlag]`. Target tick = command tick minus interpolation ticks. If the client's claimed tick differs from the server's own latency-based estimate by more than 0.2 s, the server ignores the claim and uses its estimate — [source] [SDK 2013 player_lagcompensation.cpp](https://github.com/ValveSoftware/source-sdk-2013/blob/master/src/game/server/player_lagcompensation.cpp)
- SDK 2013 `sv_maxunlag` default is 1.0 s, maximum 1.0 s — [source] same file
- Source will not rewind through a teleport: history is abandoned if a target moved over 64 units between records, or was not alive — [source] same file
- CS:GO `sv_maxunlag` default 0.2 s, range 0 to 1 — [snippet] [TotalCSGO](https://totalcsgo.com/commands/svmaxunlag). Third-party command list; Valve's wiki describes 1 s for the engine generally ([snippet] [Valve wiki](https://developer.valvesoftware.com/wiki/Lag_Compensation)).
- VALORANT launched with a 200 ms maximum rewind and cut it to 140 ms in patch 6.02, because 200 was too high for most players' conditions — [source] [Patch notes 6.02](https://playvalorant.com/en-us/news/game-updates/valorant-patch-notes-6-02/). The notes do not say whether interpolation counts inside that number.
- VALORANT clients send the simulation time they were looking at; rewind is capped and tuned per region — [source] [Riot](https://www.riotgames.com/en/news/peeking-valorants-netcode)
- Overwatch: hit prediction is disabled above about 220 ms round trip, switching to extrapolation; roughly the last half second of movement is checked — [source, secondary summary of the GDC 2017 talk] [Edgegap](https://edgegap.com/blog/game-backend-deep-dive-overwatch-2016-netcode-architecture-rollback). A 250 ms figure appears only in a forum post recalling a 2016 video — [snippet] [EA forums](https://forums.ea.com/discussions/apex-legends-feedback-en/stop-rewarding-laggers-limit-client-side-hit-registration-to-200ms-in-the-past/8435746/replies/8435749)
- Fragbreak: 1 s history, 600 ms cap, shots carry `viewTick` + `viewFrac`. With 150 ms added delay, 100 of 100 aimed shots hit and 0 of 101 shots aimed 2 m ahead hit (bots on staging). The post gives no reason for 600 — [source] [Fragbreak walkthrough](https://zackproser.com/blog/fragbreak-multiplayer-shooter-cloudflare)

### Inferences
- Total rewind = round trip + interpolation delay + client batching + server input-buffer wait + tick alignment.
- Batching at 30 packets/s with 2 commands: the first command waits one tick (about 17 ms), the second waits 0.

| Added RTT | Real base RTT | Interp | Batching + buffer + alignment | Total |
|---|---|---|---|---|
| 150 | 0 | 66 | 0 (impossible best case) | 216 |
| 150 | 20 | 66 | 33 typical | 269 |
| 150 | 20 | 100 | 33 typical | 303 |
| 150 | 40 | 100 | 83 worst | 373 |

- Cost of too small a cap: at 5.46 m/s, a 50 ms shortfall puts the target 0.27 m off, over twice the 0.12 m head radius. The notes' own "150 ms" acceptance test would fail intermittently at 250 ms.
- Commercial caps (140 to 200 ms) suit games with nearby servers and lower interpolation; they are not evidence that 250 is enough here.
- Recommended: cap 400 ms, 1 s history, and send view tick + fraction rather than a wall-clock time. Also reject view times in the future, going backwards, or far (about 200 ms, copying Source's tolerance) from the server's own estimate. Log how often the cap is hit.
- Trade-off: a higher cap means more "shot behind cover". At 400 ms a victim can have moved about 2 m. Only high-latency matches reach it.

### Gaps
- Valve's wiki returned 403, so its lag compensation text was not read. CS:GO's 0.2 s has no primary source here.
- The Overwatch talk itself was not read or watched.

## 2. Server input buffering, speed hacks and bursts

### Takeaway
Two proven models: Source runs commands as they arrive, limited by a per-player tick budget; VALORANT and Overwatch keep a very short queue consumed on the server's timeline and repeat the last input when starved. For this project: one command per tick from a small queue, plus a Source-style budget for bounded catch-up.

### Cited Findings
- Source budget: each server tick adds 1 to a player's allowance; commands spend it; the allowance is capped at `sv_maxusrcmdprocessticks` (24 in SDK 2013). If the allowance overflows because the client sent nothing, the server runs a copy of the last command. The code comment labels the cap as avoiding "speedhax" — [source] [SDK 2013 player.cpp](https://github.com/ValveSoftware/source-sdk-2013/blob/master/src/game/server/player.cpp)
- Valve's comment there says this still allows about 0.25 s of time manipulation, and that stricter limits caused unacceptable hitching for legitimate users — [source] same file
- When several commands are waiting and the server runs multiple ticks in a frame, Source spreads them across ticks — [source] same file
- A CS:GO-era settings dump shows `sv_maxusrcmdprocessticks` 16 — [source] [gist](https://gist.github.com/mumixam/3111f1cfd453b23d519b)
- VALORANT: moves go into a per-client queue on the server's timeline; the server adjusts the mapping to keep the queue as short as possible, targeting about half a frame. A missing move is predicted as "same inputs as last", then the client is corrected — [source] [Riot](https://www.riotgames.com/en/news/peeking-valorants-netcode)
- Overwatch: client runs ahead by half the round trip plus one buffered command frame. On starvation the server repeats the last input and tells the client to speed up (16 ms steps treated as about 15.2 ms), then slow down once healthy — [source, secondary] [Edgegap](https://edgegap.com/blog/game-backend-deep-dive-overwatch-2016-netcode-architecture-rollback)
- Fragbreak's staging run had a worst snapshot gap of 2,314 ms, so multi-second stalls are plausible on this hosting — [source] [Fragbreak](https://zackproser.com/blog/fragbreak-multiplayer-shooter-cloudflare)

### Inferences (recommended design)
- Target 2 queued commands (one packet); allow 3 to 4 under jitter. Because packets carry 2 commands, a target of 1 will starve every other tick under any jitter.
- Normal: consume exactly 1 per tick. Queue above target + 2: consume 2 per tick, only while budget remains. Budget: +1 per tick, capped at about 16 (267 ms).
- Starved: repeat the last movement input for a few ticks, never repeat a fire press, then stop input. When late commands arrive for ticks already filled this way, acknowledge and discard them; the client's normal replay corrects it. Preserve reload and weapon-switch presses from discarded commands; drop stale shots.
- Queue overflow: keep the newest commands and acknowledge past the dropped ones. The notes' "about 8" is reasonable as a hard limit.
- **Conflict in the notes:** limiting to 40 messages/s with a burst of 20 conflicts with TCP stalls. At 30 packets/s, a 1 s stall delivers about 30 messages at once and a 2.3 s stall about 70. Exceeding the message limit must drop or defer, not disconnect; or raise the burst to about 90 and let the command budget prevent cheating.
- Client clock control (small speed-up or slow-down) is optional for a first version. Have the server report queue depth in each snapshot so it can be added later.

### Gaps
- No source describes this policy specifically over TCP; the discard rule is an inference.

## 3. Clock sync and adaptive interpolation over WebSocket

### Takeaway
Use server tick numbers as the clock. Estimate offset from the lowest-delay samples, steer slowly, and set interpolation delay from measured arrival jitter. Hit registration should not depend on clock sync at all if shots carry the rendered snapshot tick.

### Cited Findings
- Among several ping exchanges, the shortest round trip gives the most reliable offset estimate; repeat and filter over time — [snippet] [US patent 8533355](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/8533355)
- Half the round trip is only approximate because the two directions can differ — [snippet] [gamedev.net](https://gamedev.net/forums/topic/609269-synchronizing-server-and-client-time/4853708/)
- Mirror (open source netcode) sets buffer time from the standard deviation of snapshot arrival intervals: multiplier = (send interval + jitter deviation) / send interval + tolerance. It plays slightly faster or slower when drift passes a threshold, and clamps the timeline to within one buffer length of the target after long stalls — [source] [SnapshotInterpolation.cs](https://github.com/vis2k/Mirror/blob/master/Assets/Mirror/Core/SnapshotInterpolation/SnapshotInterpolation.cs)
- Gaffer On Games suggests about 3x the send interval, giving 150 ms at 30 packets/s, sized to survive two consecutive lost packets on UDP — [source] [Snapshot Interpolation](https://gafferongames.com/post/snapshot_interpolation/)
- Cloudflare's clock does not advance during CPU work — already [read] in the project notes.

### Inferences
- Stamp snapshots with the tick number, not a Worker wall-clock time.
- Offset: `arrivalTime - tick * 16.667 ms` per snapshot; take the minimum over about 2 to 5 s. TCP stalls only add delay, so the minimum rejects them. Ping/pong is then needed only for display and for estimating input lead.
- Interpolation: 66 ms is exactly 2 snapshot intervals. Start there, target `33 ms + high-percentile arrival lateness`, clamp to 66 to 100 ms, rise quickly, fall slowly, and change playback rate by a few percent rather than jumping. Gaffer's 150 ms does not carry over directly, because TCP delays packets rather than losing them.
- After a stall longer than the buffer: hold or extrapolate briefly (about 50 to 100 ms), then snap to the newest snapshot.

### Gaps
- No measured jitter from this project's hosting; 66 to 100 ms remains a guess until tested.

## 4. Fire rate when shots do not align with ticks

### Takeaway
Advance the next-shot time by adding the cycle to the previous scheduled time, not to "now". Otherwise 620 RPM silently becomes 600 and 380 becomes 360.

### Cited Findings
- Source's shared weapon code loops `while (nextPrimaryAttack <= curtime)` and sets `next = next + fireRate`, so the remainder carries over; it can fire more than one bullet in a tick — [source] [basecombatweapon_shared.cpp](https://github.com/ValveSoftware/source-sdk-2013/blob/master/src/game/shared/basecombatweapon_shared.cpp), [HL2MP machine gun](https://github.com/ValveSoftware/source-sdk-2013/blob/master/src/game/shared/hl2mp/weapon_hl2mpbase_machinegun.cpp)
- On a fresh trigger press Source first resets `next` to the current time, so idle time does not bank extra shots — [source] same shared file. A comment there admits a leading-edge trigger bug.

Simulated over 10 minutes at 60 Hz [measured, own calculation]:

| Weapon | Cycle | `next = now + cycle` | `next += cycle` | Gaps |
|---|---|---|---|---|
| Rifle 620 RPM | 5.806 ticks | 600.0 RPM | 620.0 RPM | 5 or 6 ticks |
| Pistol 380 RPM | 9.474 ticks | 360.0 RPM | 380.0 RPM | 9 or 10 ticks |

### Inferences
- Rule: if `now >= next`, fire, then `next = max(next, now - tick) + cycle`. This carries less than one tick of remainder and prevents banked shots.
- Do not copy Source's "reset next to now on press" without checking `now >= next` first, or fast clicking could beat the pistol's limit.
- Use the player's command tick as "now", not server arrival time, so both sides agree. Store times as integers (for example microseconds) or fixed ticks to avoid float drift.
- One shot per tick is enough: both cycles exceed a tick.
- The 5/6 tick alternation is a 17 ms wobble in shot spacing. Play sound and effects at the scheduled time if it is noticeable.

### Gaps
- No source found for CS:GO's exact handling or measured RPM at 64 versus 128 tick.

## 5. CS:GO behaviour: recoil, inaccuracy, tagging, crouch and jump

### Takeaway
Recoil (fixed) and inaccuracy (random, exponential recovery) are separate. The camera shows only part of the aim offset. In-air movement does not step, and crouching in the air adds only about 9 units (0.23 m). Get that last value right: it decides which cover can be climbed.

### Cited Findings
**Recoil and punch**
- Recoil magnitude and direction are fixed in CS:GO and do not change with stance — [source, community post "from memory"] [forum repost](https://war-lords.net/forum/printthread.php?tid=14525)
- Two separate punches exist. `view_recoil_tracking`: how closely the view tracks the aim punch from recoil. `weapon_recoil_view_punch_extra`: additional non-aim punch added to the view. View punch has its own decay (`view_punch_decay` 18) — [source] [settings dump](https://gist.github.com/mumixam/3111f1cfd453b23d519b)
- Defaults: tracking 0.45 — [snippet] [Reddit mirror](https://redlib.ssps.io/2jaoe9); recoil scale 2 — [snippet] [csdb](https://csdb.gg/commands/weapon_recoil_scale); extra view punch 0.055 — [snippet] [TotalCSGO](https://totalcsgo.com/commands/weaponrecoilviewpunchextra)
- Aim punch decay has an exponential and a linear term (`decay2_exp` 8, `decay2_lin` 18), plus a decaying recoil velocity (`vel_decay` 4) — [source] same dump
- SDK 2013 instead uses one punch angle, added to view angles and decayed as a damped spring (damping 9, spring 65) — [source] [gamemovement.cpp](https://github.com/ValveSoftware/source-sdk-2013/blob/master/src/game/shared/gamemovement.cpp)

**Inaccuracy**
- Each shot adds a fixed penalty. Recovery is exponential, falling to 10% after one RecoveryTime, with separate standing and crouching times — [source, community post] [forum repost](https://war-lords.net/forum/printthread.php?tid=14525). This matches the notes' `0.1^(time / recoveryTime)`.

**Tagging**
- A hit cuts speed and caps speed and acceleration. Stronger weapons and rapid hits slow more; the victim's held weapon changes it. An AK hit leaves an M4 holder at about 32%, a Glock hit about 41% — [source, 2015 blog] [CSGO Plus](https://csgoplus.blogspot.com/2015/04/what-is-tagging-and-how-does-it-work.html)
- Recovery happens only on the ground and while not being hit: about 2 s from 20%, about 1.5 s from 40% — [source] same page
- Flinch (aim punch from damage) is separate, scales with damage and is much smaller with armour — [snippet] [Reddit mirror](https://reddit.birdcat.cafe/r/GlobalOffensive/comments/2hrlri/aim_punch_does_occur_with_kevlar_and_is_5_of)

**Crouch and jump**
- Highest ledge at 64 tick (128 tick): standing jump 54 (55) units; jump then crouch 63 (64); crouch then jump 65 (66) — [snippet] [CS:GO Mapper's Reference](https://developer.valvesoftware.com/wiki/CS:GO_Mapper%27s_Reference)
- Air movement does not step: `AirMove` only slides, while `WalkMove` uses `StepMove` and then `StayOnGround`. Ground needs a normal z of at least 0.7 — [source] [gamemovement.cpp](https://github.com/ValveSoftware/source-sdk-2013/blob/master/src/game/shared/gamemovement.cpp)
- On the ground, crouching lowers the top of the hull. In the air the SDK pulls the feet up by the full height difference, and uncrouching in the air pushes them back down, only if there is room — [source] same file

### Inferences
- In metres: standing jump 1.37 to 1.40; crouch-jump 1.60 to 1.68. The notes' 7.5 m/s and 20.3 m/s² give 1.385 m, which agrees.
- **Map risk:** the notes' capsules differ by 0.46 m. Lifting the feet by all of it gives a 1.85 m reach, enough to stand on 1.83 m "full" cover. CS:GO's figures imply about half (0.23 m). Use 0.23 m, giving about 1.61 m.
- Even so, 1.42 to 1.52 m head-peek cover is climbable with a crouch-jump. Decide whether that is wanted and add it to the map tests. Allowing a 0.46 m step in the air would break all these heights.
- **The settings dump appears to truncate decimals:** every value checked is a whole number, and it prints 0 where other sources give 0.45 and 0.055. Its friction 5 and acceleration 5 are therefore probably 5.2 and 5.5, which would explain the disagreement recorded in the notes. Do not use it for non-integer values.
- The notes' tagging (45% rifle, 55% pistol, 0.5 s) is milder and much shorter than the 2015 CS:GO figures. That is a valid choice, but it is not CS-like; about 35% / 45% with 1 s recovery would be closer.
- For implementation, keep three separate states: aim punch (moves bullets), view punch (camera only), inaccuracy (cone). Only the first and third need server authority.

### Gaps
- **Recoil index decay is unconfirmed.** No reliable source found for how the shot index falls after firing stops. The notes' "full reset at about 0.4 s" was not verified. The cited spray page, as fetched, gives no reset time or formula.
- Valve's wiki and cs.money returned 403, so the crouch-jump numbers are from a search result. The project notes mark the Mapper's Reference as already read.
- Tagging was changed by later patches; the 2015 numbers may not match final CS:GO.
- CS:GO's leaked source was deliberately not used.

## 6. Automated two-client testing and adding 150 ms delay

### Takeaway
Pointer lock and mouse deltas work in new headless Chrome with two isolated clients at once. CDP latency emulation does **not** delay WebSocket messages, only connection opening. Use a small local TCP delay proxy.

### Cited Findings
**CDP throttling**
- Chrome's docs say DevTools throttles WebSocket connections since version 99; the documented check uses a very slow bandwidth profile (10 kbit/s) — [source] [Chrome DevTools](https://developer.chrome.com/docs/devtools/network/reference)
- `Network.emulateNetworkConditions` is deprecated in favour of `emulateNetworkConditionsByRule` and `overrideNetworkState`. Latency is defined as minimum time from request sent to response headers received. Packet loss, queue length and reordering are WebRTC only — [source] [CDP Network definition](https://github.com/ChromeDevTools/devtools-protocol/blob/master/pdl/domains/Network.pdl)

WebSocket echo round trips [measured], milliseconds:

| Condition | Min | Median | Max |
|---|---|---|---|
| No emulation | 0.1 | 0.4 | 2.5 |
| Latency 150, old command, existing socket | 0.1 | 0.2 | 1.4 |
| Latency 150, old command, new socket (opening took 164) | 0.2 | 0.3 | 0.6 |
| Latency 150, by-rule command, new socket | 0.1 | 0.3 | 0.6 |
| Latency 150 + 1 MB/s limit, old command, new socket | 2.5 | 13.3 | 30.6 |
| Latency 150 + 1 MB/s limit, by-rule command, new socket | 10 | 18.4 | 30.8 |
| **TCP proxy, 75 ms each way** | 151.7 | 164.4 | 191.3 |
| TCP proxy, 30 messages/s stream | 153 | 162.6 | 171.9 |

An HTTP fetch under latency 150 took 159 ms, so the emulation was active.

**Pointer lock and mouse in headless** [measured]
- Two pages in separate browser contexts held pointer lock at the same time. Both reported focused, visible and about 147 animation frames/s.
- `requestPointerLock()` without a click failed with `NotAllowedError`; after a CDP click it succeeded, with and without `unadjustedMovement: true`.
- `movementX/Y` equalled the difference between successive synthetic positions (10, 15, 4575, -8010). Coordinates outside the viewport worked, so aim is not limited by window size.

**Playwright**
- Playwright runs headless tests in a separate "headless shell" by default; `channel: 'chromium'` selects new headless, the real browser — [source] [Playwright browsers](https://playwright.dev/docs/browsers)
- `routeWebSocket` can connect to the real server and intercept messages both ways — [source] [WebSocketRoute](https://playwright.dev/docs/api/class-websocketroute)
- Pointer lock requires a recent user gesture — [source] [MDN](https://developer.mozilla.org/en-US/docs/Web/API/Element/requestPointerLock)

### Inferences
- Setup: one browser, two contexts, `channel: 'chromium'` (or `'chrome'`), click the canvas, then `mouse.move` with absolute positions. Each move's delta is the change from the last position, so track it and expect the first move after locking to be relative to the click point.
- Assert on game state through a test-only hook, not pixels. Keep most netcode tests browser-free (simulated clients against the room in Node) and use a few two-browser tests for wiring.
- Proxy: about 30 lines of Node `net`. Queue each chunk with a release time, keep order, delay both directions, disable Nagle. Add random jitter and "freeze for N ms, then release all" to test stalls. Point only the test client at it.
- Windows timers make the proxy about 2 to 40 ms slower than nominal. Assert against the round trip the game measures, not exactly 150.
- `routeWebSocket` with timers could also add delay, but it replaces the page's socket with a mock layer, so it is less realistic than a proxy.
- The proxy delays bytes, not packets; it does not simulate loss. For real loss use an OS tool or two networks.

### Gaps
- Not tested: Playwright itself, its default headless shell, Linux CI, WebGL performance in headless.
- Whether CDP bandwidth limits ever apply WebSocket latency in other Chrome versions was not checked; only 159 was measured.

## 7. `requestPointerLock({ unadjustedMovement: true })`

### Takeaway
Supported in current Chrome, Edge, Firefox (152+) and Safari (18.4+) on Windows and macOS. Always fall back to a plain request, and filter implausible single-event jumps.

### Cited Findings
- `unadjustedMovement`: Chrome 88 (macOS 10.15.1+, Windows, ChromeOS; "not yet supported on Linux"), Edge mirrors Chrome, Firefox 152, Safari 18.4 — [source] [MDN compatibility data](https://github.com/mdn/browser-compat-data/blob/main/api/Element.json)
- Promise return: Chrome and Edge 92, Safari 18.4; not listed for Firefox — [source] same data
- Re-locking right after the user pressed Escape fails, even with a fresh gesture — [source] [MDN](https://developer.mozilla.org/en-US/docs/Web/API/Element/requestPointerLock)
- Firefox on Windows: `pointerrawupdate` over-counts movement under pointer lock, worse at 1000 Hz. Reported in 152.0.5, marked fixed in 154; ordinary `pointermove` totals were correct — [source] [Mozilla bug 2055058](https://bugzilla.mozilla.org/show_bug.cgi?id=2055058)
- WebView2 on Windows: sudden large `movementX/Y` during slow movement on some machines; still open; the reporter did not see it in Edge itself — [source] [WebView2 issue 4084](https://github.com/MicrosoftEdge/WebView2Feedback/issues/4084)
- Several browser games report lone jumps of hundreds of pixels in Chromium on Windows and add filters — [snippet] [ONOSENDAI PR 1122](https://github.com/arkin0x/ONOSENDAI/pull/1122). Another project suspects the same but could not reproduce it in Chrome 159 with synthetic input — [source] [cod2-unbound 890](https://github.com/cod2unbound/cod2-unbound/issues/890)
- One write-up saw the jumps almost only in the first 100 ms after locking and discarded events above 300 px — [snippet] [webtech](https://webtech1223411.site/pointer-lock-api-mouse-aim-in-browser-games). Unknown author; weak source.

### Inferences
- Request with the option; on rejection retry without it, and show which mode is active. Listen for `pointerlockchange` and `pointerlockerror` as well, since Firefox may not return a promise.
- Use `mousemove` or `pointermove`, not `pointerrawupdate`.
- Filter: ignore the first event after locking, and drop a lone event that is both very large (start around 300 to 500 px) and many times bigger than its neighbours. Do not use a plain cap: a fast flick on a high-DPI mouse can be large. Log drops so real flicks are not lost.
- Show a "click to resume" overlay after Escape rather than re-locking automatically.
- Disable the filter in automated tests, or use small moves, because synthetic moves can be large.

### Gaps
- No Chromium tracker entry confirming the Windows spikes was found, so cause and fix status are unknown.
- Physical mouse behaviour was not tested; Safari and Firefox were not run.
