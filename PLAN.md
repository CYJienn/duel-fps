# PLAN: online tactical FPS, 1v1 to 5v5

Written 28 December 2026. **All five phases are online and tested there.** Since 29 December the two licensed guns replace our stand-ins. What nobody has tested yet is listed at the end of the phase 5 results. A single-player mode against a bot was added on 29 December, see [Single player](#single-player-against-a-bot-29-december-2026). Practice, own keys and a guide with a demo video followed on the same day, see [Practice](#practice-own-keys-and-the-guide-29-december-2026). Teams, the bomb, two more maps and phones were built on 30 December. It is online since 30 December, 14:29, see [Teams](#teams-the-bomb-two-new-maps-phones-30-december-2026). Money, the shop, Deathmatch, two more guns and a larger Depot came on the evening of the same day. It is online since 30 December, 21:17, see [Money](#money-the-shop-deathmatch-and-a-larger-depot-30-december-2026). Grenades, a flashbang, sprint, signs on the small map and stronger helmets came later the same evening and are online since 31 December, 01:10, see [Grenades](#grenades-sprint-signs-on-the-small-map-stronger-helmets-30-december-2026-evening).

This is an original game. CS:GO is only the reference for how movement and shooting feel. The name, map, weapon names, spray pattern, models and sounds are our own or properly licensed.

Contents: [1. Decisions I need from you](#1-decisions-i-need-from-you) · [2. Changes to your docs](#2-changes-to-your-docs) · [3. Versions and tools](#3-versions-and-tools) · [4. File list](#4-file-list) · [5. Message formats](#5-message-formats) · [6. How the netcode works](#6-how-the-netcode-works) · [7. Phases and tests](#7-phases-and-tests) · [8. Risks](#8-risks) · [9. Files to download](#9-files-to-download)

---

## 1. Decisions I need from you

Decided on 28 December 2026: the box guns, stand-in player and grey map stay through phase 3. All real visuals come in phase 4. For phase 4 you approved downloading the free files in section 9 and the graphics tools.

| # | Question | My recommendation |
|---|---|---|
| 1 | Which country does your friend play from? | Only matters if it is outside Southeast Asia. The location hint can be changed later, and new rooms then use it |
| 2 | Which opponent character? | Microsoft Rocketbox soldier. Its MIT licence is clear. Adobe's Mixamo pages do not mention browser games. **Used in phase 4** |

---

## 2. Changes to your docs

Accepted on 28 December 2026 and applied to the docs.

### A. Hosting

| # | Doc says | Change to | Why |
|---|---|---|---|
| A1 | Install `@cloudflare/vite-plugin` | Pin `1.72.4` | A plain install now gets version 2, which does not read `wrangler.jsonc` |
| A2 | Location hint `apac-se`, fixed | Keep `apac-se`, but make it one config value and compare it with no hint in phase 1 | A third-party tracker shows `apac-se` landing 64% in Singapore and 36% in Hong Kong, and no hint landing in Singapore from Kuala Lumpur. Its delay figures are nearly the same (17 to 18 ms), so we should measure before changing it |
| A3 | 40 messages/s, burst 20 | Burst 90. Drop the excess, never disconnect | After a 1 s network stall, about 30 messages arrive at once. A separate command budget stops speed hacks |
| A4 | Check free-plan use in the dashboard | Run a real test | The dashboard shows raw message counts, so it cannot answer the question (risk R1) |
| A5 | Compatibility date `2026-12-28` | `2026-12-17` | That is the date of the runtime inside the current Wrangler |

### B. Netcode and gunplay

| # | Doc says | Change to | Why |
|---|---|---|---|
| B1 | Rewind cap 250 ms | **400 ms** | With 150 ms added delay, the rewind needed is about 270 to 375 ms. At 250 ms your own hit test would sometimes fail. The cost: a player on a slow connection can hit you up to 0.4 s after you reach cover |
| B2 | Fire rates 620 and 380 RPM | Carry the leftover time to the next shot | 60 steps per second does not divide evenly. The simple method gives 600 and 360 RPM |
| B3 | Crouch height, no rule for the air | Crouching in the air does not lift the feet, and there is no step-up while airborne | Otherwise players can climb the head-peek cover, and possibly the 1.83 m full cover |
| B4 | Jump about 1.4 m | Apply gravity in two half steps | One full step per tick gives only 1.32 m. Two half steps give the intended 1.385 m, just under the 1.42 m cover |
| B5 | "Cannot stand on roofs" check | Test every surface reachable by chained jumps | From a 1.1 m box, a jump reaches about 2.5 m, which is above "full" cover |
| B6 | Equal HP replays the round | Also replay if both die on the same tick. End the match after 3 replays in a row with no input | Otherwise two idle players keep the server running for ever |
| B7 | No spare ammunition stated | Rifle 90, pistol 39, refilled every round [start] | The docs do not give a value |

### C. Graphics

| # | Doc says | Change to | Why |
|---|---|---|---|
| C1 | Bloom, tone mapping and SMAA in one `EffectPass` | Bloom and tone mapping, then SMAA in its own pass | The library reorders effects inside one pass, so SMAA would run first |
| C2 | `renderer.compileAsync()` before the round | Set `composer.inputBuffer` as the render target first, and also draw 2 or 3 hidden frames | Otherwise it prepares the wrong shaders and the first shot can still stutter |
| C3 | Bake Diffuse, "then denoise" | Denoise as a separate step and save the EXR from Python | Blender silently skips denoising for Diffuse bakes |
| C4 | One `gltf-transform optimize` command for the map | `optimize --compress false --instance false`, then `meshopt --quantize-texcoord 16`. Merge meshes by material in Blender | The default rounds lightmap positions to half a texel, and `--join-named false` stops meshes merging |
| C5 | `powerPreference: 'high-performance'` | Keep it, but show the GPU name in the game | Chrome on Windows may still use the slower Intel GPU (risk R4) |

### D. Assets

| # | Doc says | Correction |
|---|---|---|
| D1 | `reinforced_concrete_02` is a wall texture | It is an HDRI. Use `concrete_wall_008` |
| D2 | `industrial_pipe_and_valve_01` is a prop | It is an HDRI. Use `modular_industrial_pipes_01` |
| D3 | Sound library tags mention only pump and bolt action | Its tags also include automatic rifle and pistol. The files still need a listen |
| D4 | Keep originals in `assets-src/` in the repo | Store the 194 MB sound archive with Git LFS. GitHub refuses files over 100 MiB. (First left out. Added on 29 December, when you asked for everything to be in the repo) |

### Your numbers that hold up

Calculated at 60 steps per second from the values in `02-gunplay-map.md`.

| Check | Result |
|---|---|
| Counter-strafe to below 34% speed | 83 ms (target 70 to 90). Releasing the key only: 200 ms |
| Standing rifle, first shot aimed at the exact head centre, 25 m | 80% hit. Running: 3% |
| Rifle headshot through a helmet at 30 m | 100.1 damage: kills. At 31 m: 99.9, does not |
| Rifle chest shots to kill, with armour | 4 |
| Longest match, 13 rounds | About 14 minutes, plus any replayed rounds |

---

## 3. Versions and tools

Pinned exactly, checked on npm on 28 December 2026.

| Package | Version | Note |
|---|---|---|
| `three` / `postprocessing` / `n8ao` | 0.187.0 / 6.39.6 / 2.1.2 | Your pins. `postprocessing` does not accept three 0.188 |
| `vite` / `typescript` | 8.4.6 / 7.1.2 | |
| `wrangler` | 4.177.0 | Needs Node 22.19 or newer. This laptop has 24.11.1 |
| `@cloudflare/vite-plugin` | 1.72.4 | See A1 |
| `vitest` / `@cloudflare/vitest-plugin` | 5.1.2 / 1.13.2 | The second was called `vitest-pool-workers` |
| `@playwright/test` | 1.66.1 | Two-browser tests |
| `@gltf-transform/cli` | 4.5.1 | Phase 4 |

**Test laptop:** Core i7-13620H, Intel UHD Graphics and RTX 4050 Laptop GPU, Windows 11.

**Graphics tools, in the `Tools` folder of your user folder:** Blender 5.2.6 LTS (portable, used without a window) and KTX-Software 4.4.2. The KTX installer was not run, because its Windows approval prompt was cancelled. I unpacked the same checked file instead, so nothing was installed in Windows.

**ffmpeg was not needed.** Blender also reads and writes sound files, so it cuts and packs the recordings.

---

## 4. File list

The number is the phase in which the file first appears.

```
CLAUDE.md  PROMPT.md  PLAN.md  docs/        your documents
README.md  .gitattributes              5    setup, how to play, tech stack. Pictures in docs/images/
CREDITS.md                             1    source, author, licence of every asset
package.json  tsconfig.json            1
vite.config.ts  vitest.config.ts       1
playwright.config.ts                   1
wrangler.jsonc                         1    Worker, Durable Object, rate limit, assets
index.html                             1

src/shared/          no DOM and no three.js in here
  config.ts          1    every tuning value
  math.ts            1    vectors, angle rounding
  protocol.ts        1    message types, encode, decode, validation
  movement.ts        1    one 1/60 s movement step
  collision.ts       1    upright cylinder against boxes and ramps
  maps/*.json        1    one file for each map: collision shapes, zones, places, layouts. The visual map is built from it
  map.ts             1    loads the maps and hashes them (both sides must match)
  bomb.ts            9    who may plant or defuse where, times, the blast, the beeping
  look.ts            9    everything a player can choose about the look: lists and checks
  rng.ts             2    seeded random numbers for spread
  weapons.ts         2    fire timing, recoil, inaccuracy, reload, aiming
  strike.ts          8    what one shot or slice meets: a wall or a body
  sprayPattern.ts    2    our own hand-written pattern
  hitboxes.ts        2    head sphere and capsules, posed from network state
  damage.ts          2    body parts, armour, distance
  sounds.ts          5    when a step, jump or landing makes a noise, and what walls block
  grenade.ts        11    how a grenade flies, whom the blast reaches, how long a flash blinds
  player.ts          2    everything about one player, and one 1/60 s step of it
  shop.ts           10    prices, what somebody can buy, money for a round, the wishes of bots
  match.ts           3    rules of a round and a match: phases, score, sides, layouts, pauses
  nav.ts             6    where a player can walk on this map, shortest ways, cover

src/server/
  index.ts           1    routes, Origin check, room-creation limit
  MatchRoom.ts       1    Durable Object: seats, sockets, storage, alarm
  ids.ts             1    random room IDs and reconnect tokens
  tickLoop.ts        1    fixed-step loop with capped catch-up
  inputQueue.ts      1    command queue and speed-hack budget
  simulation.ts      1    server world: players, weapons, rounds
  lagComp.ts         2    1 s history and rewind
  audibility.ts      5    which sounds each player may hear
  vision.ts          9    which enemies each player may know about
  bot/bot.ts         6    one bot: sees, hears, aims, decides, and presses buttons
  bot/squad.ts       9    the plan of a team of bots: where to attack, who defends what, who carries the bomb
  bot/sites.ts       9    good places to stand at each zone

src/client/
  main.ts            1    start-up and screen flow
  game.ts            1    one player's connection, prediction and frame update
  net/transport.ts   1    Transport interface, WebSocket version
  net/clock.ts       1    server time estimate, ping
  net/flights.ts    11    grenades in the air on this screen
  net/prediction.ts  1    local prediction and replay
  net/interpolation.ts  1 opponent smoothing
  net/download.ts    5    the big files, two at a time, behind everything urgent
  combat.ts          2    turns shots and hits into flashes, sounds and camera movement
  input/mouse.ts     1    pointer lock, raw input, spike filter
  input/keyboard.ts  1    keys, mouse buttons and wheel, only while the mouse is captured
  input/touch.ts     9    two thumbs instead of mouse and keyboard
  fitting.ts         9    the character page: the soldier in the light of the map
  input/keys.ts      7    which key does what, their names, and keeping them
  practice/practice.ts  7 a practice round in this browser: clock, points, hits
  practice/targets.ts   7 the bots of practice: where they stand and how they run
  render/renderer.ts 1    renderer and frame loop
  render/world.ts    1    the finished map with its baked light
  render/opponent.ts 1    animated soldier: legs from clips, arms on the gun, falling
  render/viewmodel.ts  2  own arms and gun, reload movement
  render/gun.ts      4    one weapon: muzzle, grips, bolt, magazine, the sight on the rifle
  render/sight.ts    8    the glass of the sight and its red dot
  render/ik.ts       4    makes an arm or leg reach a point, bends fingers
  render/effects.ts  2    tracers, flash, bullet marks, shells, sparks, smoke (pooled)
  render/post.ts     2    N8AO, bloom, AgX, SMAA
  render/lighting.ts 4    probe grid, shadow light, shader patch
  render/lamps/      4    where the lamps and the sun are, one file for each map, written by the map build
  render/wardrobe.ts 9    colours of teams, skin, clothes, guns and hair
  render/tailor.ts   10   finds shirt, shoes and wrists on a body, and shapes eyes, nose and mouth
  render/marking.ts  9    the painted zones
  render/bomb.ts     9    the bomb, its lamp and the explosion
  render/items.ts   10    the guns on the floor
  render/nade.ts    11    the shapes of the grenade and the flashbang
  render/warmup.ts   4    hidden frames before the round
  render/assets.ts   4    GLB, KTX2 and EXR loading
  render/exrWorker.ts  5  unpacks the baked light away from the page
  render/reload.ts   5    hand and gun movement of a reload, for both players
  audio/engine.ts    5    layers, HRTF, reverb, wall muffling
  audio/mix.ts       5    the sums behind it: loudness, distance, muffling
  audio/clips.json   5    where each clip is in sounds.flac, written by tools/audio/pack.py
  ui/screens.ts      1    home, invite, lobby with both teams, room full, reconnect, result, table of players
  ui/radar.ts        9    the small map and the large one
  ui/shop.ts        10    the shop
  ui/hud.ts          2    health, ammo, crosshair, hit marker, score, clock, reveal marker, weapon list, kill messages
  ui/icons.ts        8    our own drawings of the weapons and the headshot sign
  ui/roundText.ts    3    clock and messages of a round
  ui/settings.ts     1    sensitivity, volume, headphones or speakers, graphics, crosshair colour, calm mode
  ui/debug.ts        1    ping, snapshot gaps, corrections, draw calls, aim overlay
  ui/keysControl.ts  7    changing the keys
  ui/guide.ts        7    how to win and how to play, on the first page and before a duel
  ui/demo.ts         7    the scenes of the demo video and their text

tests/unit/          1+   movement, collision, protocol, weapons, damage, match, map
tests/room/          1+   seats, reconnect, expiry, restart (Cloudflare test plugin)
tests/e2e/           1+   two real browsers in one room
tools/delay-proxy.mjs     1  adds delay, jitter, stalls and a slow line between client and server
tools/bots.ts             1  scripted clients for netcode and quota tests
tools/arena.ts            6  bots play each other faster than real time, to set their levels and to compare the sides
tools/maps/               9  plans of the maps, and what turns them into src/shared/maps
tools/licences.mjs        9  writes public/licences.txt from CREDITS.md
tools/demo/               7  plays a scripted match and films it for the demo video
tools/assets/download.mjs 4  downloads the free files again and checks them
tools/bake/build_map.py   4  builds the look of Depot and bakes its light
tools/bake/outdoor.py     9  the same for Harbour and Old Town, with sun and sky. kit.py and patterns.py belong to it
tools/bake/wear.py       13  stains, scuffs and cracks for every surface
tools/bake/glove.py      13  the gloves, shaped round the finger bones. build_soldier.py starts it
tools/bake/build_soldier.py  4  soldier, animation clips, first-person arms and gloves
tools/bake/build_woman.py 12  the woman, on the skeleton of the soldier. soldiers.py belongs to it
tools/bake/build_gear.py  8  the knife and the red dot sight
tools/bake/build_arms.py  10  the sniper and the machine gun. shapes.py belongs to both
tools/import-guns.mjs     5  turns the two downloaded guns into the game's own parts and points
tools/bake/bake.sh        4  runs the builds. lib.py, room.py, preview.sh and check/ belong to it
tools/look/               4  takes pictures, measures brightness and speed without a match
tools/optimise-assets.mjs 4  compresses models and textures
tools/audio/pack.py       5  cuts, layers and packs the sounds (runs in Blender)
public/              only optimised assets
assets-src/          original downloads, never published
```

---

## 5. Message formats

### HTTP

| Request | Result |
|---|---|
| `POST /api/rooms` | `201 { id, path: "/r/<id>" }`. `429` if too many rooms are created. The ID is 128 random bits. `size` 1 to 5, `map` (`depot`, `harbour`, `oldtown`, `random`), `mode` (`classic`, `deathmatch`) set up the room. `bots` (`easy` to `expert`) fills it with bots of this level. `400` for anything else |
| `GET /api/rooms/:id` | `{ status: "open" \| "full" \| "expired", map }`. Never takes a seat, so chat link previews are safe |
| `GET /api/rooms/:id/ws` | WebSocket upgrade. `403` for a wrong `Origin`, `404` for a room that was never created |

### Lobby and match messages: JSON text

| From client | Fields |
|---|---|
| `join` | `protocol, name (max 16), mapHash, look, reconnectToken?` |
| `look` | `look: { body, skin, hair, hairColour, eyes, eyeColour, nose, mouth, shirt, shoes, gun, bands }`: the character. Numbers are places in the lists of `src/shared/look.ts`. Anything that is not in a list becomes the normal one |
| `sit` | `seat`: 0 to 4 and 5 to 9 are the teams, 10 to 13 watch. For a place somebody has, it asks them. They agree by asking for ours |
| `setup` | `setup: { size, mode, map }`. Only the owner, only between matches |
| `bot` | `seat`, `level`: a bot of this level on this place, or another level for the one that is there. `level: null` takes it away. `seat: null` means all empty places, or all bots. Only the owner, only between matches |
| `buy` | `good`: `rifle`, `sniper`, `heavy`, `vest`, `full`, `grenade` or `flash`. The server checks the money, the time and the place |
| `start` | none. Only the owner |
| `loaded` | `map`: this browser could play on it |
| `watch` | `seat`: whose eyes to look through while dead or watching |
| `leave` | none |

| From server | Fields |
|---|---|
| `welcome` | `seat, reconnectToken, view: { yaw, pitch, life }, colo` |
| `refused` | `code`: `full`, `expired`, `version`, `map` |
| `seat` | `seat`: we have moved |
| `room` | `phase, setup, map, owner, seats: [{ name, look, bot, gone, connected, loading, holdMs, wants, kills, deaths, assists }], score, round: { number, layout, liveTicks, result: { winner, reason } }, match, seed, end`. `phase` is `lobby`, `freeze`, `live`, `roundEnd`, `paused` or `ended`. `seed` changes every match and decides the random spread. `layout` is null for the defenders, and for everybody in a deathmatch. It is drawn from a second number that never leaves the server. Sides and pistol rounds follow from the round number. Sent whenever anything in the room changes |
| `table` | `tally`: kills, deaths and assists by seat. `money`: only of the own team. `shop`: we can buy now. Sent when it changes, up to 10 times a second |
| `floor` | `items: [{ id, gun, x, y, z }]`, `fallen: [{ seat, x, z }]`. Before the start only the guns of the own team |
| `loop` | `p50, p95, max`: server timer gaps in ms, and `rewindMs`: the furthest rewind, every 5 s |

### Game messages: binary, little-endian

**INPUT, client to server, 30 per second, 36 bytes with 2 commands**

| Field | Type | Meaning |
|---|---|---|
| type, count | u8, u8 | Message type, number of commands |
| firstSeq | u32 | Number of the first command. Must increase |
| lastTick | u32 | Newest snapshot received |
| pingStamp | u16 | Client clock in ms, echoed back for the ping display |
| *per command:* buttons | u32 | W A S D, jump, crouch, walk, fire, reload, slot 1, slot 2, aim, slot 3, use, drop the bomb, drop the gun, slot 4, slot 5, sprint |
| yaw, pitch | u16, i16 | Rounded angles. The client predicts with the same rounded values |
| viewTime | u32 | The moment at which the others are shown, in 1/256 tick |

The client never sends a position, a hit or damage.

**SNAPSHOT, server to client, 30 per second** (protocol version 11, since bots are added one by one). Everybody gets their own, with only what they may know.

| Block | Fields |
|---|---|
| Header | type, flags, tick, ackSeq, queueDepth, pingEcho, pingHold, phase, phaseEndTick, one bit for each living player |
| You | position, velocity, stance, health, armour, helmet, weapon in hand, big gun, magazines, grenades, timers, aim, recoil, bloom, flinch, slowdown, planting or defusing, shot number, life number. Missing for spectators |
| Eyes | the same of the player we watch |
| Bodies | for each player we may see: seat, position, velocity, yaw, pitch, stance, flags (on the ground, alive, helmet, busy with the bomb, weapon), health of team-mates |
| Marks | enemies for the small map: seat, place, seen now or how long ago |
| Bomb | state, carrier, place, zone, time. Missing when our team does not know where it is |
| Events | the list below |

| Event | Sent to | Fields |
|---|---|---|
| shot | everybody | shooter, weapon, shot number, start, end, what it met. The start is rough when the shooter is hidden |
| hit | the shooter and who watches them | body part, damage, armour, kill and blast flags |
| damaged | the victim and who watches them | damage, direction, body part |
| kill | everybody | killer or bomb, victim, weapon, headshot, one bit for each helper |
| ace | everybody | who has taken down the whole other team in this round |
| noise | those who can hear it | step, step of a sprint, jump, landing, reload, gun change or bomb, and the position |
| thrown | the own team at once, enemies when they see it or are close | number, thrower, kind, time left, place and speed. The browser works out the flight |
| burst | everybody | number, thrower, kind, place |
| blinded | whoever is blinded and who watches them | milliseconds |

After a stall, the client uses only the newest snapshot for positions, but it still reads the events in every snapshot.

**Validation:** reject messages over 256 bytes, wrong lengths, unknown types and NaN or Infinity. Clamp pitch. Escape names when showing them. Any change to these formats raises the protocol version.

---

## 6. How the netcode works

- **Server loop:** wakes about every 8 ms, runs the 1/60 s steps that are owed, and drops anything beyond 10. It starts at countdown and stops when a match ends, pauses or empties.
- **Your movement:** applied at once on your screen. When a snapshot arrives, unconfirmed commands are replayed on top of it. Errors over 2 cm are eased out over 100 ms, and errors over 1 m snap.
- **Commands on the server:** one per tick from a queue of about 2. Catching up costs budget: 1 per tick, at most 16 saved, so a pause of up to 267 ms loses no shots. Older commands are dropped. If the queue is empty, the player waits, which rebuilds the queue without causing a correction. After 250 ms with no commands the server lets them fall and stop. A shot is never repeated.
- **Other players:** drawn 66 to 100 ms in the past, depending on measured jitter. When the server has thrown time away, the browser starts to measure its clock again at once.
- **Shots:** the client sends the time at which it was showing the others. The server rejects impossible times, rewinds the hitboxes by up to 400 ms, checks walls, and uses its own record of your position, ammunition, recoil and spread.
- **Three separate states:** recoil and flinch move bullets, camera shake moves only the picture, and inaccuracy is the random cone. The camera shows 45% of the recoil, so later bullets land above the crosshair.
- **Weapon timers** count down in the player's own commands, not in server time, so both sides fire on exactly the same command.
- **Reconnect:** the seat is held for 30 s. A duel pauses and resumes after a countdown with the time that was left in the round. In a team a bot plays on until the person is back. If the server object restarts, seats and score are restored and the current round restarts.
- **Rounds:** the server saves score and round at every change of round, never per tick. Each round counts as a new life, so no shot, rewind or replay reaches across rounds.

---

## 7. Phases and tests

I stop after each phase and wait for your OK. Every phase runs the unit tests and a two-browser test at 0 ms and 150 ms added delay, and ends with a list of what was tested, what failed and what I could not test.

Chrome's built-in network delay does **not** slow WebSocket messages (measured here: 0.3 ms instead of 150). Tests use our own small delay proxy instead, which measured 164 ms for a nominal 150.

| Phase | You get | You test | Main automated checks |
|---|---|---|---|
| 1. Online greybox | Invite link, lobby, two capsules moving in a grey map, reconnect, live site | Open the link with your friend. Refresh in the middle. Try a third browser | Counter-strafe 70 to 90 ms. Third client refused. Same seat after refresh. Loop stops when both leave |
| 2. Gunplay | Both weapons, damage, hit markers, stand-in gun. Also an early FPS test of the graphics effects on the grey map | Spray at a wall. Counter-strafe and shoot. Tell me what feels wrong | Shots at a strafing target hit, shots 2 m ahead miss. 620 and 380 RPM exact. Damage table for every body part |
| 3. Match | Rounds, timer, spawn swap, score, rematch | Play a full match to 7 | Every state change, draw, forfeit, server restart. Map reach, sightline and travel-time checks |
| 4. Visuals | First one small room baked in Blender as a test. Then the final map, baked light, arms, guns, character, effects | Compare the look and check that FPS stays at 60 | Lightmap brightness against a white plane. Draw calls, triangles and memory against the limits |
| 5. Sound and polish | Layered shots, footsteps, settings, presets | Headphones on, eyes closed: where is the enemy? | Only audible sounds are sent. First-shot stutter. FPS on both GPUs in this laptop |

**Before phase 1 is deployed** you create a free Cloudflare account and run `npx wrangler login` yourself. I never need your password.

---

### Phase 1 results on this laptop (two runs)

| Check | 0 ms added | 150 ms added |
|---|---|---|
| Key press to own movement | 7 and 5 ms | 6 and 2 ms |
| Ping shown in the game | 5 to 9 ms | 168 to 172 ms |
| Position corrections over 2 cm, both players, 12 scripted moves | 0 and 0 | 0 and 0 |
| Largest jump seen in the opponent | 1.7 and 0.5 cm | 3.3 and **17.9 cm** |
| Snapshot gap: median / 95th percentile / worst, run 1 | 33 / 50 / 468 ms | 34 / 54 / 90 ms |
| Snapshot gap, run 2 | 34 / 50 / 141 ms | 34 / 63 / 139 ms |

The 17.9 cm jump probably came from the 139 ms gap in that run, which is longer than the smoothing covers. If live matches show such gaps, the opponent needs easing after a stall.

### Phase 1 results on the live site

Both browsers ran on this laptop, so both players shared one internet connection.

| Check | 0 ms added | 150 ms added |
|---|---|---|
| Key press to own movement | 7 ms | 3 ms |
| Ping shown in the game | 27 to 29 ms | 183 to 190 ms |
| Position corrections over 2 cm, both players, 12 scripted moves | 0 | 0 |
| Largest jump seen in the opponent | 0.0 cm | 2.1 cm |
| Snapshot gap: median / 95th percentile / worst | 33 / 49 / 98 ms | 33 / 49 / 79 ms |

- One minute of scripted play without browsers: ping median 25 to 28 ms, worst 102 ms; snapshot gap median 33 ms, 95th percentile 42 ms, worst 109 ms.
- The server reports 8 ms between every timer call. Cloudflare may hold its clock still while code runs, so trust the snapshot gaps measured by the players instead.
- The first live run, with 4 tests at once, failed or timed out because the laptop was overloaded. Run one or two at a time, all 8 pass.
- Server location: all 12 rooms created with the `apac-se` hint and all 12 without it landed in Singapore. The hint makes no difference from here, so it stays.
- Not tested: two players on different internet connections, and the free daily message limit (R1).

### Phase 2 results

Both browsers ran on this laptop. "Live" is the public site.

| Check | Local, 0 ms | Local, +150 ms | Live, 0 ms | Live, +150 ms |
|---|---|---|---|---|
| Pistol shots aimed at a strafing player | 7 of 7 hit | 7 of 7 | 7 of 7 | 7 of 7 |
| Pistol shots aimed 2 m ahead of that player | 0 of 8 hit | 0 of 8 | 0 of 8 | 0 of 8 |
| Largest distance between a bullet drawn by the browser and the server's, 45 bullets | 0.1 cm | 0.1 cm | 0.1 cm | 0.1 cm |
| Ping shown in the game | 6 ms | 161 ms | 28 ms | 186 ms |
| Largest jump seen in the opponent | 2.4 cm | 0.9 cm | 0.6 cm | 2.8 cm |
| Snapshot gap during play: 95th percentile / worst | 47 / 55 ms | 47 / 61 ms | 43 / 94 ms | 49 / 91 ms |

- **Automated tests:** 79 unit tests and 17 room tests pass. They cover 620 and 380 RPM, the damage table for every body part, first shots (77 to 83% head hits at 25 m), running inaccuracy, recoil reset, reloading and the 400 ms rewind limit.
- **Virtual match, 81 rifle shots per run:** all hit at 0, 30 and 150 ms delay.
- **Live for one minute with two scripted players:** ping median 19 ms, worst 60 ms. Snapshot gap worst 74 ms.

Faults found and fixed:

- A pause of 150 to 200 ms made the server throw away 3 or 4 of about 80 shots that the shooter had already seen. All of them now count.
- A shot fired from inside the other player's body could miss. Players can walk through each other.
- The local test server recorded a trace of every message and slowed down to seconds of delay. Tracing is now off. The live site never had this.

Still open:

- One local run showed the opponent jumping 28 cm. I did not find the cause. Phase 3 has a likely one, see its results.
- The page pauses for 0.3 to 0.45 s once or twice while a match loads, before play starts.

**Graphics effects at 1920×1080 on the grey map, RTX 4050, milliseconds per frame.** 60 FPS allows 16.7.

| Effects | Time |
|---|---|
| Off | 5.4 to 7.3 |
| Medium | 10.2 to 14.9 |
| High | 12.7 to 15.9 |

This was a headless browser on a busy laptop, so treat it as a rough guide. The grey map is much simpler than the final one, so High has little room to spare. The Intel GPU was not measured: Chrome kept using the RTX 4050.

### Phase 3 results

Both browsers ran on this laptop. "Live" is the public site.

| Check | Local, 0 ms | Local, +150 ms | Live, 0 ms | Live, +150 ms |
|---|---|---|---|---|
| Full match, 7 : 2 in 9 rounds, then a rematch from 0 : 0 | passed | passed | passed | passed on the second try |
| Refresh in the middle: same seat, view and position | passed | passed | passed on the second try | passed on the second try |
| Dropped connection comes back by itself | passed | passed | passed | passed |
| Pistol shots aimed at a strafing player | 7 of 7 hit | 7 of 7 | 7 of 7 | 7 of 7 |
| Largest jump seen in the opponent | 0.8 cm | 1.6 cm | 3.3 cm | 2.0 cm |

- **A round that runs out of time** (local and live): no marker before 45 s, markers on both screens from 45 s, and the player with more health wins at 60 s.
- **Automated tests:** 102 unit tests and 23 room tests pass. They cover every way a round can end, the spawn swap, pistol rounds 1 and 7, draws, four idle rounds, pausing, leaving, a server crash in the middle of a round, and the rematch.
- **Map:** both players need the same time to every crossing. No chain of jumps leads out of the map or higher than a crate, checked from 3,321 places.
- **Live for one minute with two scripted players:** ping median 20 to 25 ms, worst 85 ms. Snapshot gap worst 93 ms.

Faults found and fixed:

- **The map let players see each other after 2.2 s** through both crossings, and your rule is 3 to 5 s. I added a pillar in the centre, moved the two low crates outward and made the spawn walls 0.7 m longer at each end. First sight is now 3.0 s at rifle speed, and about 2.7 s in the two pistol rounds, because players run faster with the pistol.
- The clock stopped at 0:01 instead of 0:00 when time ran out.
- The first full live run had 3 failures out of 13. The test setup left the browsers of finished tests open until the laptop was overloaded. They are now closed after every test. The three failed tests were run again on the live site.

Still open:

- One local run showed the opponent jumping 23.6 cm, in a run with a 201 ms gap between snapshots. The larger jumps in phases 1 and 2 may have the same cause. All of them came from runs on a busy laptop. If you see it in a real match, the opponent needs easing after a stall.
- Not tested: a real mouse and hand, two separate internet connections, browsers other than Chrome, the free daily limit (R1), and the Intel GPU.

### Phase 4 results

Speed and pictures were measured on this laptop in Chrome without a window, on the RTX 4050 at 1920×1080, with the opponent close and the muzzle flash on.

| Graphics level (F4) | Time per frame | Draw calls | Triangles |
|---|---|---|---|
| Low | 4.2 to 4.8 ms | 74 | 139,000 |
| Medium | 9.5 to 10.1 ms | 96 | 167,000 |
| High | 12.8 to 13.2 ms | 95 | 167,000 |
| Limit | 16.7 ms for 60 FPS | 300 | 700,000 |

- **Memory and download:** pictures use 162 MB on the graphics chip (target 200). The files are 38 MB (target 25, limit 50).
- **Brightness against Blender:** in the test room the middle value is 1.00 times Blender's picture. In the final map, with dirt and corner darkening left out because Blender's picture has neither, it is 0.99 in the middle route and 0.90 in the side lane. As played it is 0.83 and 0.77, because the dirt and dark corners are added on purpose.
- **Gun:** it is drawn after the room, so it stays whole with your face against a wall. In a dark corner the rifle has 47% and the hands 41% of their brightness under the skylight.
- **Opponent:** 16 poses were laid over the hitboxes. Standing, crouching and walking line up. Feet stay within 2 mm of the floor.
- **Automated tests:** 130 unit and room tests pass.
- **Two-browser tests on this laptop:** all 15 pass, including full matches to 7 with a rematch at 0 and 150 ms added delay.
- **First shot:** no material is prepared late. The longest frame with the first shots was 17 to 50 ms, against 17 to 34 ms standing still, with four game windows running on this laptop at once.
- **Live site:** pistol shots at a strafing player hit 7 of 7 at 0 and 150 ms added delay, the graphics test passes, and movement at 150 ms passes. Full matches were not repeated live. Ping for two scripted players: median 18 and 25 ms, worst 57 ms.

| Opponent movement with the new graphics | Local, 0 ms | Local, +150 ms | Live, +150 ms |
|---|---|---|---|
| Snapshot gap: 95th percentile / worst | 57 / 84 ms | 49 / 149 ms | 48 / 133 ms |
| Largest jump seen in the opponent | 5.1 cm | 6.3 cm | 2.7 cm |

Faults found and fixed:

- **Guns, hands and opponent were too bright**, because bounced light was counted twice. The shader now counts it once.
- **Bare metal was too dark**, for example the ceiling and the shutter doors. Reflections were scaled by one fixed number for the whole map. They now follow the light that reaches each surface.
- **The "map could not be loaded" message did not appear** when one file failed while others were still loading.
- A fallen opponent lay up to 10 cm inside the floor.
- White wall letters could not be seen on pale walls, and one door photograph had a cartoon figure on it. I changed the letters to dark ink and use only clean doors.

Still open:

- Both guns are stand-ins of our own design, until the two Sketchfab files are here (section 9). *Done on 29 December, see "The two guns".*
- The shutter doors are darker than in Blender when you stand right next to them, at about 40% in the worst places. The game has one captured reflection for the whole map, and Blender calculates it for every point.
- The opponent's reload is not shown, because the server does not send it.
- **One local test run was paused in the middle of the round** and continued by itself about a second later ("Round 1 continues"). I did not find the cause. It did not come back in 16 more runs. The tests now report every closed connection, so a next time will show whether the connection or the server stopped.
- For a few seconds after a deploy, the old version can still answer and refuse players. Loading the page again solves it.
- On a slow connection the lobby opens later, because the graphics download uses the same connection. With 150 ms added delay it once took more than 5 seconds.
- Not tested: the Intel GPU (Chrome kept using the RTX 4050), FPS in a normal window, a real mouse and hand, two separate connections, and other browsers.

### Phase 5 results

**Sound.** All sounds are now real recordings (121 clips in one file of 1.3 MB), except four signal tones, the deep thump in shots and the echo of the hall, which our own code makes. I cannot hear. The sounds were chosen and checked by their shape, their frequencies and their loudness at each ear, so how good they sound is yours to judge.

| What reaches the ears, from the game's own sound engine | Measured |
|---|---|
| Opponent on the right or left, 2.4 m away: nearer ear louder by | about 4 dB for steps and shots |
| Loudness lost between 2 and 20 m | shots 5 dB, steps 13 dB |
| Behind a wall instead of in the open | steps 6 to 7 dB quieter, shots about 6 dB, and duller |
| Running opponent, 13 m away | 5 steps heard, at most 18 cm from where the opponent is drawn |
| Walking opponent, or running 33 m away behind walls | nothing is sent |

- **The server sends a step, jump, landing, reload or gun change only to the player who could hear it.** A changed client therefore cannot listen through the whole map.
- **The opponent's reload is now visible**, because the server sends its sound.
- **Settings**, on the first page, in the lobby and on the pause screen: sensitivity as a slider or an exact number, volume, headphones or speakers, graphics level, crosshair colour, less shake and flash. They are kept in the browser.

**Speed** at 1920×1080 in Chrome without a window, milliseconds per frame. 60 FPS allows 16.7.

| Graphics level | RTX 4050 | Intel UHD |
|---|---|---|
| Low | 4.3 to 6.0 | 12.4 to 15.6 |
| Medium | 9.7 to 10.1 | 32 to 35 |
| High | 13.0 to 13.6 | 38 to 41 |

The game starts on Low when it finds an Intel chip, and on Medium otherwise.

**Loading.** The files are 24.7 MB instead of 38 (target 25). In the same five views the pictures differ by less than 1 step out of 255 on average. The page no longer freezes for 0.6 to 0.8 s while it loads: the longest pause is about 0.15 s, and up to 0.8 s when a browser opens the game for the first time.

| Test | Result |
|---|---|
| Unit and room tests | 127 and 23 pass |
| Two-browser tests on this laptop, 0 and 150 ms added delay | all 20 pass, including full matches to 7 with a rematch |
| Live site, 150 ms added delay | shooting (7 of 7 hits), footsteps, settings and the graphics test pass. Full matches were not repeated live |
| Longest frame with the first shots | 33 and 34 ms on this laptop, 17 ms in the live test |

| Opponent movement in the last run | Local, 0 ms | Local, +150 ms |
|---|---|---|
| Snapshot gap: median / 95th percentile / worst | 32 / 46 / 77 ms | 33 / 53 / 60 ms |
| Largest jump seen in the opponent | 3.6 cm | 2.2 cm |

Faults found and fixed:

- **"Create battle" could wait behind the graphics download.** On a slow line it took more than 5 s with nothing on screen. The big files now load two at a time with low priority, and are tried again if one fails. At 6 Mbit/s a battle now opens in about 1.5 s. A new test covers this.
- **The Play button was below the edge of a small window** while the countdown was already running. It is now at the top.
- The speed test for the Intel chip had silently used the RTX 4050 in every earlier phase.
- One full match failed in a test because the test looked in the few milliseconds before the round title disappears. The game was right, and the test now waits for the title.

Decided not to do:

- **Easing the opponent after a network stall.** Shots are judged by the position on your screen. Easing would draw the opponent where they are not.

Still open:

- **Ping on the live site was uneven this evening.** In the quiet runs the median was 19 to 21 ms. In three other runs of 30 to 60 s, one or both scripted players had a median of 229 to 573 ms, with peaks up to 2.1 s. When I measured it side by side, unrelated websites and the Wi-Fi router were slow at the same moments, so I suspect the connection of this laptop (Wi-Fi signal 55%). After a forced stall of 1.2 s the game is back to normal within a second.
- In an earlier run in this phase the opponent once jumped 17.6 cm, after a gap of 165 ms between snapshots. The laptop's lid was closed and it went to sleep during that run, so I do not count it.
- Not tested: how the sounds feel to a person, FPS in a normal window (F3), a real mouse and hand, two separate connections, other browsers, and the free daily limit (R1).

### The two guns (29 December 2026)

The rifle and pistol from Sketchfab replace our stand-ins. Both download pages and both original mesh pages say CC BY 4.0. The authors (FJH, TORI106 and LokitoBlu) are named in the game's credits.

- **What we use:** only the guns. Their arms have no named author, so our hands are still those of the Rocketbox soldier. The animations are not used either: our reload follows the server's clock.
- **What was changed:** the pistol was tilted by 6.7 degrees in its file and is now straight. Its invented model names are painted out. The rifle has no maker's mark, only a serial number, the letters of the selector and the distances of the sight.
- **Reload:** the rifle's magazine now rocks forward out of the gun, and the left hand comes over the top to pull the charging handle on the right. The pistol's magazine follows the slope of its grip. The opponent does the same. An empty rifle closes, an empty pistol stays open.
- **Damage, recoil, spread and timing did not change.** The guns only look different.

| | Stand-ins | Now | Limit |
|---|---|---|---|
| Files of both guns | 6.2 MB | 5.3 MB | |
| All files together | 24.7 MB | 23.8 MB | 25 MB |
| Triangles, Medium | 139k to 167k | 183k | 300k |
| Draw calls, Medium | 74 to 97 | 94 | 150 |
| Pictures on the graphics chip | 162 MB | 156 MB | 200 MB |
| RTX 4050, Low / Medium / High | see phase 5 | 3.4 to 6.0 / 5.2 to 6.1 / 6.6 to 7.7 ms | 16.7 ms |
| Intel UHD, Low / Medium / High | see phase 5 | 12.7 to 13.6 / 39 to 46 / 42 to 48 ms | 16.7 ms |

The RTX 4050 was faster than in phase 5 with more triangles, so the laptop itself was in a faster state. Do not read that as a gain from the guns.

**Tests:** types, 128 unit tests, 23 room tests and all 20 two-browser tests passed before deploying, including full matches at +0 and +150 ms. On the live site (version `56e0d801`), all 13 files were the same as here and 4 of 4 browser tests passed: at +150 ms, 7 of 7 shots on target hit and 0 of 8 shots aimed 2 m ahead did.

**Seen on the live site:** one gap of 794 ms between snapshots during the shooting test, and one scripted player with an uneven ping (median 34 ms, 95% under 223 ms) while the other had 19 ms. The same unevenness was there in phase 5, before the guns. The longest frame was 28 ms, against 7 ms in the local test.

**Looked at in pictures only, not in play by a person:** both reloads, the empty pistol, the moving parts and flash while firing, and the opponent with both guns. While the rifle's handle is pulled, the left arm covers part of the middle of the screen for about half a second.

### Single player against a bot (29 December 2026)

`PROMPT.md` left bots out of the first version. You asked for one afterwards, with four levels.

**How it works.** The bot runs in the match's Durable Object. Before every 1/60 s step it presses buttons and turns its view, and the server treats that like the input of any player. So damage, recoil, spread, ammunition, speed and lag rules are the same, and rule 1 of the project (the server decides) is unchanged. A room with a bot needs one browser.

**What it knows.** Only what it sees in a 104° view with nothing in between, sounds that a player at its place would hear, the direction of a hit, and both positions after 45 s. In a test, two games differ only in where a silent player hides: the bot presses exactly the same buttons in both, until one of them comes into view.

**What the levels change:** reaction time, how far the aim wanders, how well it follows a moving player and pulls down the recoil, how often it goes for the head, how early it fires, how it stops, hears and waits. All values are in `BOT` in `src/shared/config.ts`. Health, damage and speed never change.

Measured with `node tools/arena.ts range 150`. A player comes into view at 10 m and steps left and right without shooting back. Median of 150 tries with the rifle:

| Level | First shot after | Kill after | Wins against the level below (300 rounds) |
|---|---|---|---|
| Easy | 1.8 s | 5.2 s | |
| Medium | 1.0 s | 2.8 s | 87% |
| Hard | 0.7 s | 1.2 s | 86% |
| Expert | 0.45 s | 0.7 s | 78% |

With the pistol, the easy bot usually needs more than 10 s to kill a player who keeps moving.

**Server time:** about 0.02 ms per step on this laptop with two bots, of the 16.7 ms available. On Cloudflare, the server's timer came every 8 ms as planned, never later, over 45 s in a room with an expert bot and one with an easy bot. The time per step cannot be read there.

**Found and fixed while testing:** a bot that saw somebody and then turned a corner forgot them before it had reacted. Bots waited while facing a wall. A bot that reached cover with an empty magazine left it at once.

**Tests:** types, 141 unit tests (13 new), 31 room tests (8 new) and all 22 browser tests (2 new) pass on this laptop. In Chrome, a player alone chose a level, was found and killed by the expert bot, refreshed the page and went on with the same score. A scripted player with perfect aim won 3 : 0 against the easy bot at +60 ms.

**On the live site** (version `ff0bae15`): all 13 files are the same as here, and 6 of 6 browser tests passed. Both bot tests gave the same results as on this laptop. Between two players at +150 ms, 7 of 7 shots on target hit and 0 of 8 shots aimed 2 m ahead did. In one of the two bot rooms there was one gap of 799 ms between snapshots and an uneven ping (median 27 ms, 95% under 221 ms). The other room, at the same time, had a worst gap of 84 ms and a ping of 17 ms. The same unevenness was there before the bots.

**Not tested:** how hard each level feels to a person. If one is too easy or too hard, tell me which, and whether it reacts too fast, aims too well or finds you too quickly.

### Practice, own keys and the guide (29 December 2026)

You asked for a practice mode with points against standing and moving bots, for changing the sensitivity and the keys there, and for instructions with a demo video, which also appear after the first Ready of a 1v1.

**Practice runs in the browser only.** There is no opponent and nothing to win, so there is nobody to protect from cheating. Rule 1 (the server decides) still holds for every match, against a friend and against the bot. Practice uses the same code for movement, recoil, spread and damage, and it sends nothing to the server, so it does not use the free daily limit.

- Four bots at a time, 5 to 21 m away, in full view, in front of the player and apart from each other. Moving bots run left and right on 3 to 7 m of level floor, turn round after a random time, and are as fast as a player with a rifle.
- A shot is judged by the picture the player saw, like in a match.
- All values are in `PRACTICE` in `src/shared/config.ts`: points, time, number of bots, distances.
- For the four soldiers one shadow picture covers the whole hall. In a match it follows the opponent and is sharper.

**Keys.** Every action has one key. A key that is already taken swaps with the old one, so no action can lose its key. Ctrl, Alt, Tab and the F keys are refused: Ctrl+W, for example, closes the browser tab.

**The guide** has the demo video, how to win and the current keys. In a 1v1 it comes after the first Ready of every invite link. At its end, or with Skip at the bottom right, the player is ready. A rematch, and a match against the bot, start without it. If the video does not arrive, the text stays and the guide ends by itself after 28 seconds.

**The video** is filmed from the game: the real rules and graphics, with a script pressing the keys of both players (`tools/demo/play.ts`). 22.5 s (24 s and 2.9 MB since the knife was added), 1280 x 720, 2.6 MB, no sound. It loads only for the guide, after the map. Its text is not in the picture, because it names the keys the player has chosen. A unit test plays the same script and fails when a change of the rules makes the video wrong.

**Found and fixed while testing:** Cloudflare's file server does not send parts of a file, so the video stopped after one or two repeats. It is now loaded completely before it plays. Before this change, a connection that broke while somebody had the settings open in the lobby would have left them on the "Reconnecting" page. Now they come back to the lobby.

**Tests on this laptop:** types, 159 unit tests (18 new), 31 room tests and all 26 browser tests (4 new) pass. In the full browser run 25 of 26 passed. The last one looked for a "Back" button and also found the new "Move back" key, so the test was corrected and passed when run again. An earlier run with two tests at once was stopped: only 0.7 GB of memory was free, and loading the map took longer than the 30 seconds a test waits.

The new browser tests cover: a practice round with points and without any message to the server; changed keys and sensitivity that still work in a match after a new visit; the best score; a match straight after practice, with one opponent and the normal shadow; the guide on the first page; a duel in which one player skips the guide and the other watches to the end; and a lost connection while somebody reads.

**Speed:** with four bots on the RTX 4050 at 1280 x 720 on Medium, a frame takes about 8 ms, measured without a window. Practice on Intel UHD graphics was not measured.

**On the live site** (version `67773343`): all 14 files are the same as here, and 8 of 8 browser tests passed: practice with own keys, a timed round with its best score, the guide before a duel with Skip and with the whole video, a lost connection while reading, the kept settings, and both bot tests. Between two players at +150 ms, 7 of 7 shots on target hit and 0 of 8 shots aimed 2 m ahead did, as before.

**Not tested:** how practice feels with a real mouse, and side buttons of a real mouse.

---

### Knife, aiming, weapon list and kill messages (29 December 2026)

You asked for four things: the three weapons above the ammunition with the one in use glowing, aiming with the right mouse button as in PUBG on a computer, a knife on key 3 that kills with one stab, and a message at the top right for every kill.

**Aiming.** The server knows about it, because it changes the spread and the speed. All it sees is a pressed button. What a short click and a long press mean is decided in the browser (`src/client/input/aimKey.ts`). The mouse slows down by exactly the zoom, so the picture moves at the same pace under the crosshair. Recoil is the same as without aiming.

- **Rifle:** 1.7 times closer, through a red dot sight. The dot takes the place of the crosshair and shows where the next bullet goes before spread and recoil, like the crosshair does. The sight sits on the rifle all the time, also on the opponent's.
- **Pistol:** 1.3 times closer, without a sight. The crosshair stays.

**Knife.** Both mouse buttons stab. The server decides, with the same rewind as for shots. One function (`src/shared/strike.ts`) says what a shot or a stab meets, for the server, for practice and for what the browser shows at once. A stab is 20 cm wide and reaches 1.7 m, not through walls and not round corners. It works in pistol rounds, and not before the start of a round.

**Kill messages** are made in the browser from the KILL message the server already sent. They stay for 5 seconds, five at most. Your own name is shown as "You", like in the score.

**The bot** does not aim with the right button and does not use the knife. Its four levels were measured without them, so they are as strong as before. A player who aims is a little more precise than before.

**Models and sounds.** The knife and the sight are our own work, made by `tools/bake/build_gear.py`: 1.0 MB together. The gloves lost their shine, because woven cloth has none, and folds that turned away from the eye lit up. Three knife sounds come from recordings that were already in the project.

**Keys.** Players who already changed their keys keep them. Aim and knife are added on right click and 3, or on a free key if those are taken.

The messages between browser and server changed (protocol version 6). A page that is still open from before is told to reload.

**Tests:** types, 174 unit tests, 31 room tests and all 28 browser tests (2 new) pass on this laptop, but the browser tests did not all pass in one run. The laptop was short of memory (0.7 to 2.5 GB free) and slowed down by its heat and power limits. In that state some tests failed with a ping of 4 to 8 s on a local connection, or because the map took more than 5 s to prepare. Each of them passed when it was repeated, with no change to the game. One failure was real: a test still expected the old length of the demo video, which is now 24 s.

**Compared with the version before, on the same laptop:**

| | Before | Now |
|---|---|---|
| Map ready after a refresh, laptop at normal speed | 2.4 s | 2.4 to 2.5 s |
| The same, laptop slowed down | 6.1 s | 5.6 to 6.0 s |
| Middle frame time, two players in one browser | 10.4 and 11.2 ms | 10.2 and 11.1 ms |

**On the live site** (version `f794e8fb`): all 15 files are the same as here, and all 9 browser tests chosen for it passed: knife, zoom and kill messages between two players, the red dot sight and a headshot in practice, shooting (7 of 7 shots on target hit, 0 of 8 aimed 2 m ahead), a refresh at +0 and +150 ms, the full room, the bot, own keys, and the guide. Only 5 of the 9 passed the first time. The others passed when repeated, two of them on the third try. In the bad runs the ping went up to 8.5 s and one connection was cut, while the server recorded no errors in the second run (191 entries, at most 18 ms of processor time each). After a refresh at +150 ms the map is ready in 5.5 to 6.0 s.

One test was fragile and is fixed: it took a picture while holding the trigger, so on a slow computer the rifle reloaded and went on firing.

**Not tested:** aiming and the knife with a real mouse and a real opponent, other browsers.

---

### Slicing knife, headshots and silent walking (29 December 2026)

You asked for three things: a knife that slices from right to left as in Valorant instead of stabbing, a check whether headshots are correct, and a silent walk that is slower than running and a little faster than crouching.

**Knife.** The hand goes out to the right, and the blade crosses the middle of the screen a tenth of a second after the click, with its edge ahead. The opponent's arm and body make the same movement. Only the movement changed: one slice still kills, up to 1.7 m, twice a second.

**Headshots were not good enough, so they were changed.** `tools/look/heads.mjs` looks along lines 1 cm apart at the drawn soldier, in 19 poses and from six sides, and compares what each line meets in the picture with what the game says.

| All poses together | Before | Now |
|---|---|---|
| Drawn head that counts as a headshot | 68% | 89% |
| Drawn head where the shot went through without any hit | 30% | 10% |
| Headshots that were beside the head, in the air | 16% | 8% |
| The same while the soldier looks 35 degrees down | 60% | 12% |

There were two reasons. The head was a ball of 24 cm, but helmet and face are 31 cm high. And the drawn head goes forward when the soldier looks down and back when they look up, while the ball stayed where it was. Now the shape is as high as the head and follows the view. The server remembers the view of the last second for this, as it does for the position. What is left is about 1 cm at the edge, less than a pixel at 12 m on a 1080p screen.

A third thing looked wrong: the red puff of a hit was always shown at standing height, so on a crouched opponent it appeared above the head. It is now at the part that was hit.

The larger head is a little easier to hit: 85% of careful first shots at 25 m instead of 80%. The rest is the spread of the bullets, which is meant to be there. While the rifle is sprayed, bullets also land above the crosshair, as in CS:GO, so shots at the chest can hit the head.

**Silent walk** (hold Shift): 2.3 m/s with the rifle. It was 2.84 m/s. Running is 5.46 and crouching 1.85.

The movement changed, so the protocol version is now 7. A page that is still open from before is told to reload. The demo video was filmed again with the new slice.

**The bots** are as strong as before: the times they need for a kill were measured again (`node tools/arena.ts range 150`) and differ only by chance.

**Tests:** types, 178 unit tests (4 new) and 31 room tests pass. Of the 28 browser tests, 26 passed in one run and the other two when they were repeated, with no change to the game. The laptop went to sleep during one of the two. The other, a full match at +150 ms, lost its connection after less than a minute and the reason was not found. The same match then passed three times in a row.

**Not tested:** how the slice, the new head and the silent walk feel with a real mouse and a real opponent, other browsers.

**On the live site (29 December, version `0998b1b`):** the tests there were stopped half way, because a real match was being played. Three passed: a match against the bot, "Room full", and refreshing at 0 ms. One failed: "shooting with 0 ms added delay" ran out of time after the page said "Connection lost", and the reason was not found. Six were not run.

### Teams, the bomb, two new maps, phones (30 December 2026)

**Online since 30 December 2026, 14:29** (commit `4077d65`). A battle against a bot was started on the live site afterwards: 22 ms ping, 59 frames a second on Intel UHD graphics at Low, no errors.

You asked for twelve things. The research before it is in [reports/](reports/), "Duel FPS team mode and maps".

| You asked for | What it is now |
|---|---|
| Small map at the top right, also large | Shows you, your team in five colours, the zones, the bomb when your team knows where it is, and enemies that somebody in the team sees. **M** makes it large |
| Bodies fly after a death | Fixed. The dead no longer keep their speed, and the body falls to the ground where they died |
| 1v1 to 5v5, spectators, bots, changing teams | 14 places: two teams of up to five, and four who watch. Everybody can take a free place, take over a bot or ask for a swap |
| At least two more maps with zones A, B, C | Harbour and Old Town, with three zones each. Depot got A and B. Each map has two or three layouts, drawn for every round. The host chooses the map or Random |
| Bomb rules, sides after 6 rounds, first to 7, or 8 after 6 to 6 | As you wrote it. Section "Match" in [docs/02](docs/02-gunplay-map.md) has every number |
| Plant only in A, B or C, not where the attackers start | The zone they start in is closed for that round, painted red, and crossed out on the small map |
| Helmets in pistol rounds | Nobody wears or shows one in rounds 1 and 7 |
| Knife: two strikes | Every slice takes half of the health |
| Own character | Gender and ten skin colours, on a page with the soldier in the light of the map. **"Female" still shows the male soldier**: the model has to be downloaded first |
| Scope only while the right button is held | Yes, for all guns |
| Phones | Two thumbs, buttons, a smaller picture for small screens |
| No credits on the main page | Gone. The licences of the guns, sounds and libraries demand a place, so there was one small link "Licences" in the settings, until the repository became public |

**Two things that nobody asked for but that follow from it:**
- The server no longer tells a browser where hidden enemies are. With teams and spectators this matters more than in a duel.
- The credits list is no longer in the page's code. It is a separate text file, written from `CREDITS.md`.

**How the two maps were made.** A text plan with one character for each 2 x 2 m gives walls, zones and starts. A script checks the ways and views, and bots played 24 rounds at every size. Then Blender builds the houses, containers and the ship, and bakes sun, sky and shade. Both use only surfaces that were already here, and our own pictures of paving, tiles and sky. No new downloads.

| Attackers win, medium bots on both sides | 1v1 | 2v2 | 3v3 | 4v4 | 5v5 |
|---|---|---|---|---|---|
| Depot | 38% | 54% | 33% | 54% | 46% |
| Harbour | 63% | 54% | 50% | 50% | 33% |
| Old Town | 58% | 63% | 54% | 50% | 67% |

These are 24 rounds each, so 10 to 20 points up or down are chance. Both teams attack for six rounds, so an uneven map is still fair.

**Tests in the cloud, on the final code (30 December):** types are clean, 209 unit tests (3 new) and 40 room tests pass, three times in a row. Scripted players also played on the built server for 40 s each, in a 1v1 on Depot, a 5v5 with ten people on Harbour and a 5v5 with four people on Old Town: the server's timer came at the latest after 16 ms, and the worst gap between snapshots was 63 ms.

**All 32 browser tests pass on the final code,** in one run of 21 minutes, with no limit changed. The cloud computer has no graphics chip and would draw less than one picture per second. So these tests ran with `DUEL_NO_PICTURE=1`: the 3D scene is prepared but not drawn. Rules, input, network, sound and menus are the real ones, at 60 steps per second. Such a run says nothing about how the game looks or how fast it draws. One picture of a duel on each map was drawn in full and looked right: walls, sky, soldier, hands, small map.

**Shooting with 0 ms added delay** failed once on the laptop, with 7 of 10 shots. In the cloud it passed 6 times out of 6, with 7 of 7 hits each time, and the 150 ms version too. **The reason in that one run is still not known,** because nothing was logged then.

**A real fault was found while looking for it, and fixed.** A server that stands still catches up 10 steps at most and throws the rest of the time away. The browser noticed only about 3 seconds later, and until then it drew the opponent 0.1 s ahead of the last news. In real Chrome, with the server stopped for half a second on purpose, that cost only 1 of 40 shots, so it does not explain 3 of 10 by itself. In virtual time, on a server that stands still for 300 ms again and again, 91 of 191 shots that hit on the screen were refused, and 25 of 210 after the fix. Now the browser notices with the first snapshot after the pause (`src/client/net/clock.ts`). A shot fired while the server itself stands still can still be refused.

**One unit test failed by chance,** about once in 500 runs: it fired 700 random shots and wanted more than 100 hits. It now fires until it has enough. In 280,000 random shots no real hit was hidden.

**What the tests measured:**

| | 0 ms added | 150 ms added |
|---|---|---|
| Key press to movement on the own screen | 4 ms | 13 ms |
| Corrections of the own position over 2 cm | 0 | 0 |
| Shots on a running opponent that hit | 7 of 7 | 7 of 7 |
| Shots aimed 2 m ahead that hit | 0 of 8 | 0 of 8 |
| Furthest a drawn bullet hole was from the server's | 0.1 cm | 0.6 cm |

A server step with ten bots takes 0.2 to 0.8 ms on this laptop, depending on the map and on how busy the laptop is.

**Why the browser tests failed so often before:** Windows puts programs without a window on the four energy-saving cores of this laptop. After a restart, the virus scan and other jobs filled those, and the local test server fell **24 seconds** behind while the other cores were half idle. With normal speed for the test server, the same duel on the same busy laptop had a delay of 9 ms. `tests/e2e/setup.ts` now asks for that in every run. It is no fault of the game, and the real server runs at Cloudflare. The lost connections noted for `0998b1b` may have the same cause, but that was not checked.

**Mistakes that these tests found, all corrected:** whoever joined or refreshed in the middle of a round saw the closed zone painted as open, the pause button did nothing on a phone, the icons of the phone buttons were too large, the small map stayed empty in practice, and a connection that stood still for more than a quarter of a second threw planting or defusing back to zero (now it only waits). A browser that hung for more than five seconds blamed the server and ended the connection, which paused the match and started the round again (now only time in which the page runs counts).

**Not tested:**
- A battle with several real people, and the feel with a real mouse.
- A real phone or tablet. The tests use a phone screen and two fingers simulated by Chrome. The browsers on iPhones are built differently and were not tested at all.
- The frame rate with ten people on a weak computer.

**For you to decide:**
- The female soldier: section 9, "Still open".
- The Cloudflare plan for matches with ten people: risk R1.
- Whether spectators may watch live. They look through the eyes of one player and can change to anybody, so they could tell a friend where the others are. A delay of some seconds would prevent that.

### Money, the shop, Deathmatch and a larger Depot (30 December 2026)

**Online since 30 December 2026, 21:17,** commit `70ed9da`, merged with pull request 1.

You asked for eleven things and answered four questions: Deathmatch has rounds without a bomb and without coming back to life, its guns are bought with money, I build the models of the new guns, and Depot gets about twice the floor.

| You asked for | What it is now |
|---|---|
| Classic or Deathmatch when a room is created | A choice on the first page and in the lobby. In a Deathmatch the last team alive wins the round. For the last 25 s everybody is on the small map, so nobody can hide until the end |
| Dead bodies only for 1 second, but crosses on the map | The body goes one second after the death. The place gets a cross on the small map of both teams, in the player's colour or red for enemies, until the round ends |
| Buttons for spectators instead of clicks | Two buttons beside the name, on the screen. The left and right keys (A and D, or the arrows) do the same. A spectator's mouse is not captured, so the buttons can be clicked. Whoever is dead keeps the mouse captured for the next round and uses the keys |
| Opponents must not see where the attackers start | The cross and the red paint on the closed zone are only for the attackers and for spectators. The server does not send the defenders where the others start. The public number for the spread of bullets used to give it away to a changed browser; now a second, secret number decides it |
| One stab | One slice kills, with or without armour |
| Larger first map | Depot is 52 x 36 m inside instead of 36 x 24 m: 1,250 m² to walk on. The old hall is the middle. Two side halls with zones A and B, a zone C in the middle, and a room and two corners at each end are new |
| Everybody's kills, deaths and assists | A live table with Tab, on phones with the button at the top left, and by itself after every round. The gun in hand and the money are shown only for the own team |
| Anybody can take the bomb | It lies in front of the attackers. Whoever walks over it has it, and the team reads who that is. It can be dropped for somebody else |
| Drop and take guns, also from enemies | G drops the gun, the fallen leave theirs, walking over one takes it, and E swaps. Ammunition stays in the gun |
| Shop, money, pistol rounds | Rounds 1 and 7 start with 800 $ and a pistol. Kills, wins, losses, the bomb and staying alive pay. The numbers are in [docs/02](docs/02-gunplay-map.md), section "Match" |
| Armour, sniper, machine gun | Sniper: 5 rounds, one hit kills except in the legs, scope. Machine gun: 100 rounds, 5.2 s to reload, slow to run with. Armour with or without a helmet |
| Phones too | Buttons for the shop, dropping and swapping guns. The shop, the table and the first page fit a phone held sideways |

**The two guns are our own work** (`tools/bake/build_arms.py`): shapes, scratches and wear come from a script, designed after no real gun. Their sounds are the recordings of the rifle, played slower, because the original recordings are not in this copy of the repository (Git LFS). Recordings of their own would sound better.

**Balance of the larger Depot,** medium bots on both sides, 156 rounds for each number, so about 8 points up or down are chance:

| The attackers win | 1v1 | 2v2 | 3v3 | 4v4 | 5v5 |
|---|---|---|---|---|---|
| Classic | 58% | 51% | 55% | 58% | 48% |
| Deathmatch | 55% | 46% | 56% | 52% | 55% |

Bots have a rifle in about two thirds of the rounds, a pistol in 30%, and a sniper or machine gun in 5%. The four levels still rank as before.

**Tests in the cloud, on the final code:** types are clean, 233 unit tests (24 new) and 46 server tests (6 new) pass, three times in a row. **All 34 browser tests (2 new) pass in one run of 26 minutes,** with no limit of the shooting or movement tests changed. As before they ran with `DUEL_NO_PICTURE=1`: the 3D scene is prepared but not drawn.

| | 0 ms added | 150 ms added |
|---|---|---|
| Key press to movement on the own screen | 13 ms | 9 ms |
| Corrections of the own position over 2 cm | 0 | 0 |
| Shots on a running opponent that hit | 4 of 4 | 4 of 4 |
| Shots aimed 2 m ahead that hit | 0 of 8 | 0 of 8 |
| Furthest a drawn bullet hole was from the server's | 0.1 cm | 0.1 cm |

Real pictures of the guns, the new Depot, the shop, the table and the phone buttons were looked at one by one. **The demo video was filmed again** on the new Depot with the new rules: 29 s, 20 pictures per second, 1280 x 720, 3.3 MB.

**Mistakes that the tests found, all corrected:**
- After buying with a number key the shop could open again by itself.
- B did nothing in the first tenth of a second of a round.
- When the shop was still open at the end of the buying time, the page "Click to play" came up in the middle of the round. A browser gives the mouse back only after a key or a click. Now the match goes on, "Click to aim" stands under the crosshair, and the next key or click takes the mouse.
- On a phone the scope covered the buttons, and the bar with the name covered the weapons.
- Older than this update: somebody on the floor close to a tall crate was taken to be on top of it, and bots found no way from there. On Depot this was 2 of 100 places.
- A test that took 16 seconds to calculate a way blocked its own network and looked like a broken connection. That was the test, not the game.
- The tool that lets bots play stopped every match after three rounds, so rounds with much money had never been measured.

**Not tested:**
- The feel with a real mouse and on a real phone, and what the prices do when people play. All prices and the numbers of the new guns are starting values.
- The frame rate on a real graphics chip. The larger Depot has more surfaces than before.
- Several real people in one match.

**For you to know:** on Harbour and Old Town every start of the defenders belongs to one start of the attackers. Somebody who knows the maps can therefore still work out where the attackers are. More starting places would change that.

### Grenades, sprint, signs on the small map, stronger helmets (30 December 2026, evening)

**Online since 31 December 2026, 01:10,** commit `584aba6`, merged with pull request 4. Pull request 3 came with it: a pause in the middle of a round no longer opens the shop again.

| You asked for | What it is now |
|---|---|
| The results only with the button, before and during a round. After a round the winner | Tab on a keyboard, for as long as it is held. On a phone a tap on the button at the top left opens them and the next tap closes them, so that both thumbs stay free. After a round only the words come: with teams "Team Teal wins the round" in the team's colour and below it whether that is ours, in a duel "You win the round" or the name of the other one |
| Signs for steps and shots instead of a red mark | Two feet and a gun, in red, where the noise came from. They fade within two seconds. The red mark stays for an enemy whom somebody really sees, and the signs stand above it |
| Grenade and flashbang with 4 and 5, from the shop | $300 and $200, one and two at most. Holding the button and letting go throws, the aim button throws gently. A sign shows them on the small map while they fly, and a star where they went off |
| Sprint | W twice and hold, or the stick of a phone pushed forward twice. A phone has a stick and no forward button. 28% faster, heard from 32 m instead of 24 |
| With armour and a helmet two shots to the head from rifle and machine gun, one from the sniper | So it is, at every distance. Before, the rifle killed with one up to 30 m |
| All of it on a phone | Weapons and grenades are up to five buttons between the thumbs. The shop has two columns there, because seven things below each other did not fit |

**Decided for you:** your own grenade hurts you but not your team, as with bullets. A flashbang blinds everybody who looks at it, also friends. Enemies hear about a grenade only when they see it or when it is within 11 m. Somebody who chose less shake and flash gets a dark picture instead of a white one. Practice has endless grenades, and its bots wear helmets, so a kill by headshot takes two there as well.

**Bots** buy grenades with what is left after guns and armour, and throw them about twice in a round of six when all of them have some. They wait for the bang, run away from grenades, turn away from flashbangs, and do not shoot while they are blinded. On quiet ways they sprint.

**Balance on Depot,** medium bots on both sides. Classic with 240 rounds for each number (6 points up or down are chance), Deathmatch with 120 (9 points):

| The attackers win | 1v1 | 2v2 | 3v3 | 4v4 | 5v5 |
|---|---|---|---|---|---|
| Classic | 54% | 64% | 54% | 50% | 50% |
| Deathmatch | 47% | 55% | 52% | 52% | 45% |

In 2v2 the attackers win more often than before (51%). With 80 rounds each, the attackers win 43 to 64% on Harbour and 39 to 65% on Old Town. Whether people see the same is open.

**Tests in the cloud, on the final code:** types are clean, 261 unit tests (28 new) and 46 server tests pass, three times in a row. **All 37 browser tests (3 new) pass in one run of 27 minutes.** They ran with `DUEL_NO_PICTURE=1`: the 3D scene is prepared but not drawn. No limit of the shooting or movement tests was changed: 4 of 4 shots on a running opponent hit at 0 and at 150 ms, and no correction of the own position was over 2 cm.

Real pictures of both grenades in the hand, the throw, the explosions, the opponent who throws, the lowered guns of a sprint, the signs on the small map, the shop and the phone screens were looked at one by one.

**Mistakes that the tests and pictures found, all corrected:**
- On a phone the shop was higher than the screen and the last row was cut off. The old test looked before the shop was there and saw nothing wrong.
- Bots ran into their own grenades.
- Grenades on the floor were too small and dark to notice. In the world they are now 1.6 times as large as in the hand.

**Tests whose expectation changed, because you changed the rule:** the damage of a rifle shot to a helmet, headshots in practice, the words after a round, and the table that no longer comes by itself.

**Not tested:**
- The feel with a real mouse and on a real phone, above all pushing the stick twice, and throwing.
- The frame rate on a real graphics chip with several explosions at once.
- Several real people in one match. The damage, prices and times of the grenades are starting values.

**The demo video is still the one from before.** Nothing in it is wrong, but it shows no grenades and no sprint. The guide explains both in words.

**Prices, 31 December:** you found the sniper too expensive for a gun that is hard to use. It now costs 2,500 $ (before 4,750), a little less than the rifle with 2,700, and the machine gun 3,000 $ (before 4,200). A kill with the sniper still pays only 100 $ instead of 300. In 100 rounds for each team size and mode, medium bots now carry a sniper or a machine gun in 12 to 16% of the cases (before about 5%), and the attackers win 45 to 64%, as before. **What to watch:** one hit above the legs kills, also through armour. If people who aim well buy nothing else, the price or the reward has to change.

The test with friends and bots failed once meanwhile. It counted every body on the map, also that of a bot that had fallen less than a second before. It now looks at the right one, and passed five times in a row.

### Bots on request, your own character, countdown, assists, ACE (31 December 2026)

| You asked for | What it is now |
|---|---|
| No bots on empty places by themselves. "Add bots" or "fill with bots", with a level for each | **Add bot** on every empty place, **Fill with bots**, **Remove all bots**, and a list with the four levels beside every bot. The buttons Easy to Expert set all bots at once. Only the host can do it |
| Hair, eyes, nose and mouth | Eleven hair styles, twelve hair colours, five shapes each for eyes, nose and mouth, eight eye colours |
| Colours of shirt, shoes, guns, wristbands | Ten for each. The wristbands and the gun are also in your own hands |
| The woman | Came the same day, see the next heading |
| Another key for the table of players | It is in the list of keys, normally Tab |
| A planted bomb keeps the round going, with a countdown | The rule was already so on the server; a test now holds it. New: the clock counts the 40 seconds down for everybody, and the defenders read "Nobody guards the bomb any more" |
| A bomb symbol on the small map, blinking once planted | A white bomb in a red circle. Before the plant only the attackers get it from the server. Afterwards it blinks for everybody, about twice a second, with a ring that runs outwards |
| Kill messages like in Valorant | The killer at the left, then the helpers with a +, the weapon and the victim. A helper has done at least 40 damage, the same rule as for the assists in the table |
| ACE | One second on every screen, in the colour of the team. From 2v2 on |

**How it is made.**
- **Hair** grows in Blender from the shape of the head (`tools/bake/build_hair.py`): flat strips with painted strands. 0.7 MB for all styles, 2,300 to 4,400 triangles each. Under a helmet other, much smaller pieces are used.
- **Faces:** the corners around eyes, nose and mouth move by up to a centimetre when somebody is dressed. The code finds them by the bones of the face, so it will work for another head too. Nothing is worked out while playing.
- **Colours** are numbers in the shader, no new pictures. Turquoise and orange are not offered for shirts, and nothing nearly black or white. A test checks that.

**Decided for you:** when somebody leaves in the middle of a match, a bot still finishes it for them, and then the place is empty. Somebody who comes late gets an empty place at the start of the next round, with the average money of the team. There is no ACE in 1v1, because every round would have one.

**Tests in the cloud:** 269 unit tests and 49 server tests pass. **All 38 browser tests passed in one run of 26.5 minutes.** After small changes to ACE and the kill lines on phones, the 13 tests for lobby, phone, character page, rounds, bomb, practice and the new messages (2 of them new) passed again. They ran with `DUEL_NO_PICTURE=1`: the 3D scene is prepared but not drawn. Real pictures of every hair style, every face shape, every colour, the character page and the messages, on laptop and phone, were looked at one by one.

**Not tested:** the frame rate on a real graphics chip with ten different people, a real phone, several real people in one match.

**Found while testing:** with the table on another key, Tab made the browser jump to its next button and freed the mouse in the middle of a fight. Tab now stays in the game also when it does nothing.

### The female soldier (31 December 2026)

**The woman** is `Military_Female_02` from Microsoft Rocketbox (MIT). `tools/bake/build_woman.py` prepares her:

- She stands on the skeleton of the man, so his movements, guns and hands fit her, and she is as tall as he is. Her shoulders are 2 cm narrower on each side.
- Her own hair in the model was a fixed bun. It is gone, so all eleven styles and twelve colours work for her too. If you choose "Female" and have not chosen any hair, she gets a ponytail.
- All faces, skins, shirts, shoes, wristbands and guns work for her. The flags, the name tag and the hair clip in the model were removed.
- She has 12,900 triangles, the man 24,600 with the arms of the player. Her file is 1.9 MB. **Everybody now downloads 1.9 MB more at the first visit** (Depot: 30 MB with everything).
- Half of the bots are women.

**Is it fair?** The server uses the same shapes for both. How well they fit the picture was measured in 19 poses with `tools/look/heads.mjs`:

| | Shots at the drawn head that count as a headshot | Shots in the head shape that pass beside the drawn person |
|---|---|---|
| Man, helmet | 89% | 8% |
| Woman, helmet | 92% | 11% |
| Man, no helmet | 91% | 9% |
| Woman, no helmet | 96% | 20% |

Her head is a little smaller, so a shot that passes 1 to 2 cm beside it more often still counts. The chance to hit her head shape is the same as his.

**The ACE has no sound for now.** You did not like our own shout, so it was removed completely. The one you sent is the recording from Valorant. It belongs to Riot Games, so it cannot be in a game that is online for everybody. What works: a shout recorded by you or a friend (two seconds on a phone are enough), or any sound whose page allows it.

**Tests in the cloud:** 270 unit tests and 49 server tests pass (one new test compares every joint of the two skeletons). All 40 browser tests passed in one run of 26.6 minutes, with `DUEL_NO_PICTURE=1`. After the ACE sound was removed, all unit and server tests and the 12 browser tests for sound, teams, ACE and loading passed again. Real pictures of her with every hair style and every gun, standing, crouching, running and reloading, and of the character page on laptop and phone, were looked at one by one.

**Not tested:** the frame rate on a real graphics chip, a real phone, several real people in one match.

**Online since 31 December 2026, 17:46** (commit `13f097e`).

### The repository becomes public (31 December 2026)

- All 35 commits, every version of every file, the pull requests and the data inside pictures, models and sounds were searched for passwords, keys, addresses, phone numbers and user names. Nothing was found, apart from the owner's name and email address in the commits, which may stay.
- The link "Licences" left the settings. Four things in the game are CC BY and need a credit where people can find it, so the README has a section "Credits" now, and `/licences.txt` stays beside the game.
- A clone leaves out the sound archive of 194 MB (`.lfsconfig`). GitHub counts such downloads for the owner of the repository.
- The sound test "each ear gets the right sound" failed by chance: it compared a loud step far away with a quiet one nearby, because the game picks its recordings by chance. Now it compares the same ones, and passed 20 times out of 20. Before, 2 of 12 runs also stood still until the time limit. The reason is not known, and it did not happen again.
- The README explains step by step how somebody puts an own copy online. The steps were followed on a fresh public copy up to just before the real upload (`wrangler deploy --dry-run`). The account, the login and the upload itself need a person, and the button "Deploy to Cloudflare" has not been tried.
- The address of the live game is no longer in the repository. Everybody who plays there uses the owner's free daily limit, so the game moves to a new address that nobody can guess. A unit test looks for such addresses in all texts.

### The room, watching, explosions, a larger Depot and Chinese New Year (1 January 2027)

You sent two lists. What was done:

| Wish | How it works now |
|---|---|
| Ready button | Whoever joins is not ready. A click on **Ready** changes that, another click takes it back. The host starts when everybody who plays is ready |
| Guests see the buttons | The same controls as the host, but they cannot be pressed |
| Spectators in a row, bots in a bright colour | Four places in one row. Bots have a violet column that says BOT |
| 7 or 14 rounds, which team has the bomb first | Both can also be random. The server draws with real random numbers when the match starts |
| Remove somebody, give away the host | Two buttons beside every person. Both ask once more. Whoever was removed cannot come back |
| View from above for spectators | **Space** or a button. W A S D or the left thumb moves, mouse or right thumb turns. Roofs are cut off so that everybody can be seen |
| Knife | Two slices from the front, one from behind |
| Your bomb when your team is down | The dead attackers see their planted bomb. The server tells them only what is close to it |
| Defusing goes on from half | As in Valorant: once half is done, the next try starts there |
| Nothing of enemies on the small map | No steps, no shots, no grenades. What the own team throws is green |
| Dead enemies on the small map | Only when somebody of the own team did it |
| Helmet | Shown beside the armour. The figure already had no helmet without one; now it also loses it when the armour is used up |
| Licences | The game shows none. The list is in the README and in `/licences.txt`, because the licences of the guns, the soldiers and some sounds ask for it |
| Hair | Cut out of ten people of the same collection as our soldiers (Microsoft Rocketbox, MIT). Two new styles |
| Created by | On the main page |
| Grenade with a countdown | The fuse burns in the hand: 3.5 s, flashbang 2.4 s. A ring fills round the crosshair and shows the seconds. Held too long, it goes off in the hand |
| Larger explosions and flashes | 12 m instead of 8.5 m. A flash blinds fully up to 12 m instead of 7 m |
| Realistic explosion | A simulation of burning gas, filmed into one picture |
| White flash | It was dark grey for everybody with **less shake and flash**, which Windows can switch on by itself. Now it is always white |
| Larger Depot | 60 x 55 m instead of 52 x 36 m, 2,166 m² to walk on instead of 1,242 m². Two high loading bays with zones A and B are new |
| Chinese New Year | Lanterns, papers and fireworks on every map, chosen by the host |

**Start places:** not changed. In 400 simulated halves on each map a team started from the same place as in the round before in 6 to 9% of the rounds. CS:GO and Valorant keep one side for a whole half, so ours are less repetitive than theirs.

**Balance of the larger Depot,** medium bots on both sides, 60 rounds for each size, so about 13 points up or down are chance: the attackers won 65% (1v1), 60% (2v2), 58% (3v3), 60% (4v4) and 47% (5v5). Before it was 38 to 54%.

**Found on the way and repaired:** two quick clicks of the host took each other back on a slow connection. The stickers on the electrical cabinets flickered black. In a narrow window the bar of the watched player lay on their health.

**Tests in the cloud, on the final code:** 294 unit tests, 58 server tests, and all 43 browser tests in one run (`DUEL_NO_PICTURE=1`). New are tests for the room (ready, guests, new host, removing somebody), the view from above, armour without a helmet, the bomb of a team that is down, the fuse in the hand, and that no lantern hangs between two players. Real pictures of all three maps, the decoration, the explosions, the flash and the view from above, on laptop and phone, were looked at one by one. The demo video was filmed again: 31 s, 3.8 MB.

**Not tested:** the frame rate on a real graphics chip, a real phone, several real people in one match. **Limits:** whoever was removed from a room can come back with another browser. A first start on Depot downloads 37 MB, 4 MB more than before.

### Hyper-realistic look (1 January 2027, afternoon)

You asked for every detail of the design to look real, made with Blender and at no cost. Everything new is our own work; nothing was downloaded.

| Part | Before | Now |
|---|---|---|
| Surfaces | Clean, the same everywhere | Stains, dust, cracks, water marks, rust from chips, paint that is walked off. Every wall and every container has its own |
| Floor | Dull | It reflects the world. Puddles and damp ground outdoors, polished concrete in Depot |
| Old Town | Flat walls with painted-on windows, drawn stones | Window openings with glass, frames and curtains, slatted shutters, sills, flower boxes, iron railings, boarded doors, corner stones, render that fell off and shows bricks, single roof tiles, gutters, chimneys, aerials, ivy, cables, a church clock, iron covers in the street. Stones with broken edges and moss |
| Harbour | Plain boxes | Recessed gates with guide rails and lamps, doors with a window, old panes (some broken), coolers, grilles, ladders, cable tubes. Containers with cast corners, numbers, weight, and the names of lines that do not exist. Portholes and depth marks on the ship, crane rails and drains in the ground |
| Depot | Evenly bright | Sun falls through four roof windows and their twins, with the shadows of the bars on the floor and dust in the air. Air ducts, roof girders, sprinkler pipes, a crane with its hook, numbered gates with signal lamps, green exit signs, fire extinguishers, joints between the concrete plates, stencils and nails on the crates |
| Hands | Knitted mittens | Tactical gloves: seams, rubber on the knuckles, leather palm, strap. Soldiers wear them too |
| Soldiers | Evenly lit | Shade between pouches, under straps and in folds, woven cloth up close |
| Picture | A little misty | Graded like a photograph, with fine grain |

**Fair play.** Nothing of this stops a bullet or a step: the solid map is the same file as before. New parts are thinner than the space a player leaves to a wall, or hang above every head. Detailed walls hide a grey uniform better, so every player gets a faint edge of light, the same on every quality. The dust in the sunbeams is too thin to hide in. In Depot both teams have the same sunbeams.

**On a phone and on Low:** the new maps, gloves and traces of use are there, without reflections in the floor and sunbeams.

**Size.** A first start on Depot downloads 39 MB instead of 37 MB, on Old Town 37 MB, on Harbour 33 MB. On Medium a picture has up to 740,000 triangles on Depot, which is a little over the target of 700,000; the reflection is about 250,000 of them.

**Found on the way and repaired:** the mirror saw only the underside of the floor, because it is drawn from both sides. A plane under the ground turned all metal black, because it was in the picture of the reflections. In one place a paper for the New Year would have hung behind a container.

**Tests in the cloud:** 295 unit tests, 58 server tests and 43 browser tests. In the full run one browser test failed: a bot had shot the whole team, so the dead player had no friend's eyes to look through, which the test did not expect. It was the test, not the game; corrected, it passed three times. Pictures of all three maps on High, Medium and Low, of both soldiers, all guns and the New Year decoration were looked at one by one. `--gaps` found no holes: what differs is doors that lie up to 17 cm deep in a wall, and things on the walls.

**Not tested:** the frame rate. There is no graphics chip in the cloud, and the reflection is a second, smaller picture of the world in every frame. If it is too slow: **F4** or the settings, Low. **Limits:** a bullet mark on a deep door lies where the wall would be, up to 17 cm in front of it. The guns themselves are the same models as before.

### The scope can be turned (1 January 2027, evening)

You asked that players can zoom in and out with the scope of the sniper.

- **Computer:** the mouse wheel, up for closer and down for wider, or + and -. Both are in the settings with the other keys. Somebody who already uses the wheel for something else keeps that, and gets two free keys for the scope.
- **Phone:** two buttons, + and −, that are there only in the scope. Holding one goes on. The buttons for the shop and for dropping the gun are away for that time.
- From 2 to 8 times, in steps of a quarter. 3.6 times is the start, as before. The scope shows the number, and the browser keeps it for the next time. Until somebody has turned it once, a line in the scope says how.
- The mouse slows down with the zoom, so that aiming feels the same.
- **Only our own picture changes.** Damage, accuracy and speed are the same at every zoom, and the server never hears of it. Whoever watches somebody else sees the usual 3.6 times without a number.

**Tests in the cloud:** 296 unit tests, 58 server tests and all 44 browser tests in one run. New are one for the scope on a phone, and the wheel, both ends and + and - in the test of the sniper. Looked at in real pictures at 2, 3.6 and 8 times on a computer screen. **Not tested:** a real mouse wheel, a real touchpad and a real phone.

### No clock for the bomb, and defusing is only heard (2 January 2027)

You asked to hide how long a planted bomb still ticks, as in CS:GO and Valorant, and for a sound when somebody begins to defuse, which only those near the bomb hear.

- **You were right, in both games.** CS:GO and CS2 show the players no number: they count the beeps. Valorant puts a red sign in the place of the clock, and it blinks with the beeps. We do it like that now, for both teams and for spectators. At the end of the round no number comes back either.
- **No text ever told the other team about defusing,** and none does now. Until now the sound of it was the same as the one of planting. Now it has its own: two clicks and three rising tones.
- **It comes with every try:** after letting go, and also when somebody goes on from the half that is done.
- **It is heard up to 22 metres away**, or about 16 behind a wall. The server does not even tell the others. Attackers who are all down, and so look at their bomb, hear it too.
- Two things were known that nobody should know. The browsers of the attackers were told that half of the defusing is done (it was not shown). And bots that guard the bomb knew of somebody at it on the whole map. Now they have to be near enough to hear it.
- The demo video shows the sign instead of the clock.
- **Also repaired:** the number while loading could jump back, for example from 88% to 59%.

The messages changed, so the protocol version is now 13. A page that is still open from before is told to reload.

**Tests in the cloud:** 297 unit tests, 58 server tests and all 45 browser tests. New: who hears each try to defuse and who does not, that nothing on the screen of the attackers changes, the sign instead of the clock, and the loading number. **Not tested:** how the new sound is liked. It was measured, but nobody has listened to it in a match yet.

### Bullets go where the sight is, and five wishes (2 January 2027, evening)

**The mistake.** You aimed at an enemy with the rifle and the machine gun, kept shooting, and the game said you missed. You were right. While a gun fires it climbs, and the camera showed less than half of that. The crosshair and the red dot stayed in the middle of the picture, and the bullets went above them: at 15 metres bullet 4 of the rifle 33 cm above the dot, bullet 6 62 cm, bullet 8 86 cm. Aiming with the right button did not make the gun climb less either, and walking with the gun at the eye spread the bullets almost as much as running.

- **The dot and the crosshair now show where the bullets go.** A browser test fires long bursts and compares every bullet with what is on the screen.
- **While you aim the gun climbs less than half as much**, and walking with it costs much less accuracy. From the hip it climbs a fifth less, and running costs a little less.
- **The crosshair opens** as wide as the bullets spread, so everybody sees why running and shooting misses.

| Hits on somebody who stands there, mouse held still | Before | Now |
|---|---|---|
| Rifle, aiming, 15 m, first 5 bullets | 59% | 92% |
| Rifle, aiming, 15 m, first 10 bullets | 30% | 64% |
| Rifle, aiming while walking, 15 m, first 5 | 28% | 81% |
| Machine gun, aiming, 15 m, first 10 | 33% | 78% |
| Machine gun, aiming while walking, 15 m, first 5 | 29% | 77% |

Checked and left as they were: the boxes that bullets hit agree with the drawn body (head, chest, arms), and the bots do not kill faster than before. One shot to the head with the rifle still kills somebody without a helmet, like in CS:GO.

**The wishes:**

- **Countdown of a flashbang** (and of a grenade): the ring in the hand was there before. Now it goes on beside the crosshair after the throw until the bang, and warns "Look away!".
- **Kill messages count:** from the second enemy in a round on (2), and the line glows from the third, more with the fourth, and in gold with the fifth. It counts from nothing in every round, as in Valorant, because a round has five enemies at most. In a duel it is therefore never seen.
- **A bullseye for a stab from behind.** In practice nobody ever sees it: the bots there always turn to you.
- **Crouching is on Shift, walking silently on C.** Whoever never changed these two keys gets that by itself. Own choices stay.
- **Right click switches aiming on, and the next one off**, for every gun and however long it is held. The same on a phone. With a grenade and the knife the button works as before.

The messages changed, so the protocol version is now 14.

**Not changed:** the demo video is from before. What it shows is still right, but its crosshair does not climb yet.

**Tests in the cloud:** 299 unit tests, 58 server tests and all 46 browser tests. In the long run one of them failed: it stabbed a practice bot from behind, which cannot happen, because they always turn to you. That part was taken out, and the tests around it were run twice more. **Not tested:** how the guns feel with a real mouse, and a real phone.

### Grenades as in CS:GO, and seven more seconds after a round (2 January 2027, night)

**The grenade hurts in a small circle.** You chose "exactly like CS:GO": one grenade never kills somebody with full health, two do.

| Distance from the grenade | 0 m | 1 m | 2 m | 3 m | 4 m | 5 m | 7 m | 9 m |
|---|---|---|---|---|---|---|---|---|
| Before, without armour | 98 | 98 | 98 | 94 | 86 | 73 | 44 | 21 |
| Now, without armour | 98 | 92 | 78 | 59 | 40 | 24 | 6 | 0 |
| Now, with armour | 57 | 54 | 45 | 34 | 23 | 14 | 3 | 0 |

The circle of CS:GO is 350 of its units wide, which are 8.9 m in the scale of this game. After 7 m almost nothing is left.

**Four things to throw**, and two of them can be flashbangs, as in CS:GO (there only one may be a grenade; you wanted more). The shop shows how many still fit ("1 of 3"). Bots buy a second grenade only when they have plenty of money.

**After a round the game goes on for 7 seconds** (before: 5, and nobody could be hurt). Shots, grenades and flashbangs work, guns can be thrown to others, taken from the floor and swapped. Kills count and pay, but the score stands. Whoever dies then loses their things for the next round. The bomb can no longer be planted or defused, and it does not go off any more.

**Found on the way:** whoever had a big gun saw two gun pictures in the first line of the weapon list. Now there is one.

The protocol version is now 15, so that an open page with the old shop loads itself again.

**Tests in the cloud:** 302 unit tests, 58 server tests and all 47 browser tests. In the long run two shooting tests failed: they waited only 5 seconds for the next round, which now begins after 7. Their waiting time was corrected, and both passed when run again. Later the grenade test failed once in 32 runs: where the two players meet is drawn by chance, and in 1 of 26 rounds its step to the side ended in a wall. That was shown in the browser, and now it takes a side that is free. A new browser test plays the time after a round: a grenade is thrown, the gun of the fallen is taken and kept. **Not tested:** how it feels with real people, and a real phone.

---

## 8. Risks

| # | Risk | Effect | What I will do |
|---|---|---|---|
| R1 | **Free daily limit is unclear.** Cloudflare counts 20 messages as 1 for billing, but does not say this applies to the free 100,000 a day | About 9 match-hours a day if it does, about **28 minutes** if it does not. Against a bot about twice that. **With ten people in a room it is about 1.9 match-hours or about 6 minutes a day** | Phase 1: send just over 100,000 messages in one day. This can block the site until 08:00 Malaysia time, so I will ask first. If it fails: send fewer, larger packets (more delay), or you decide on the paid plan |
| R2 | Server stalls. Another project on this setup saw one 2.3 s gap in 10 minutes | A visible freeze | Hold briefly, then jump to the newest state. Record median, 95th percentile and worst gap |
| R3 | WebSocket delays everything after a lost packet | Stutter on poor Wi-Fi | Adaptive smoothing. Consider WebRTC only if real matches show it is needed |
| R4 | Chrome uses the Intel GPU instead of the RTX 4050 | Low FPS that looks like a game fault | The game then starts on Low, which takes 12 to 16 ms per frame there (phase 5). It also shows the GPU name and the Windows setting: Display > Graphics > browser > High performance |
| R5 | 60 FPS is unproven in a normal game window | Target missed | Measured without a window: Medium about 10 ms on the RTX 4050, Low 12 to 16 ms on the Intel GPU. If play is slower than 50 FPS, the pause screen suggests a lower level |
| R6 | The map looks like plain boxes | Not realistic | Closed in phase 4: bevels, trims, props, dirt and baked light. You decide if it is good enough |
| R7 | The author of the arms in the two gun files is not named | A licence question on a public site | Closed in phase 4: the arms come from the Rocketbox soldier (MIT). Only the gun meshes of those files are used |
| R8 | Free animation pack may lack rifle, crouch or death clips | Opponent looks wrong | Closed in phase 4: Rocketbox has its own idle, walk, run and crouch clips. Aiming and falling are made by our code |
| R9 | Deploying during a match can drop players | Lost match | Do not deploy while playing |
| R10 | A modified client could predict spread or aim by itself | Cheating is possible | Accepted for a game between friends. The server still decides every hit. Since 30 December it no longer tells a browser where hidden enemies are |
| R11 | Many people in one browser match on slow computers | The first seconds stutter | Seen with three windows on one laptop whose processor ran at a third of its speed. The server now does half the work for each step, and prepares the bots' places before the start. One window alone ran at 140 frames a second |

---

## 9. Files to download

**Files 1 and 2 are here since 28 December 2026** and are in the game. You signed in to Sketchfab and saved them. Files 3 and 4 are no longer needed: the free packs below had good enough recordings.

I read each licence on its page or through the site's public data. This is not legal advice.

### You download these (login needed)

| # | File | Licence | Folder |
|---|---|---|---|
| 1 | [AK-74M Animations](https://sketchfab.com/3d-models/ak-74m-animations-blender-effd52406532433eaac9454740572c57): GLB (55.7 MB) and the original .blend (54.9 MB) | CC BY 4.0. Credit LokitoBlu and FJH. [FJH's original](https://sketchfab.com/3d-models/ak-74m-assault-rifle-9084c3bae8224d338103997bc3101480) is also CC BY | `assets-src/rifle/` |
| 2 | [Pistol Animations](https://sketchfab.com/3d-models/pistol-animations-blender-93e5143258aa48b4a20c836177969f34): GLB (34 MB) and the original (61.3 MB) | CC BY 4.0. Credit LokitoBlu and TORI106. The [original](https://sketchfab.com/3d-models/9mm-pistol-43bc09f5aace4346a8a2b6e1580fc03f) is also CC BY (checked 29 December: it has the same lettering) | `assets-src/pistol/` |
| 3 | Concrete footsteps: [six steps](https://freesound.org/people/SiriusS19YT/sounds/868548/), [slab](https://freesound.org/people/SecureSubset/sounds/813622/) | CC0 | `assets-src/audio/` |
| 4 | [Shell casings](https://freesound.org/people/GrayJoy/sounds/210102/), [bullet on metal](https://freesound.org/people/martian/sounds/182240/), [ricochets](https://freesound.org/people/aust_paul/sounds/30932/), [headshot](https://freesound.org/people/MadPanCake/sounds/660769/) | CC0 | `assets-src/audio/` |

You no longer need to ask the uploader about the arms in those files. We use the arms of the Rocketbox soldier.

The weapons get invented names in the game, and any maker logos are removed.

### No login

Downloaded with your OK in phase 4: 5, 7, 8 and 9, and also [corrugated_iron](https://polyhaven.com/a/corrugated_iron) and [wood_planks](https://polyhaven.com/a/wood_planks) (both CC0). 6 was not needed.

Downloaded with your OK on 31 December, 133 MB from [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox/tree/master/Assets/Avatars/Professions/Military_Female_02) (MIT): the female soldier.

Downloaded with your OK in phase 5, 201 MB from opengameart.org: 10, 11 without the Kenney pack, and also [footsteps on different surfaces](https://opengameart.org/content/footsteps-on-different-surfaces) (CC BY 3.0) and [20 recorded sounds by DailySounds](https://opengameart.org/content/real-foley-sfx-20-recorded-sounds) (CC BY 4.0). `CREDITS.md` names every author.

| # | File | Licence | Folder |
|---|---|---|---|
| 5 | [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox): one `Military_Male` avatar only, not the whole repository | MIT, keep the notice | `assets-src/opponent/` |
| 6 | [Universal Animation Library](https://opengameart.org/content/universal-animation-library), free version, 14.5 MB | CC0 | `assets-src/opponent/` |
| 7 | [Empty Warehouse 01](https://polyhaven.com/a/empty_warehouse_01) HDRI, 1K | CC0 | `assets-src/hdri/` |
| 8 | Surfaces, 2K: [concrete_floor_03](https://polyhaven.com/a/concrete_floor_03), [concrete_wall_008](https://polyhaven.com/a/concrete_wall_008), [painted_concrete_02](https://polyhaven.com/a/painted_concrete_02), [painted_plaster_wall](https://polyhaven.com/a/painted_plaster_wall), [rusty_painted_metal](https://polyhaven.com/a/rusty_painted_metal), [metal_plate](https://polyhaven.com/a/metal_plate) | CC0 | `assets-src/textures/` |
| 9 | Props, 2K glTF: [wooden_crate_02](https://polyhaven.com/a/wooden_crate_02), [wooden_military_crate](https://polyhaven.com/a/wooden_military_crate), [Barrel_02](https://polyhaven.com/a/Barrel_02), [barrel_03](https://polyhaven.com/a/barrel_03), [steel_frame_shelves_01](https://polyhaven.com/a/steel_frame_shelves_01), [concrete_road_barrier_02](https://polyhaven.com/a/concrete_road_barrier_02), [rollershutter_door](https://polyhaven.com/a/rollershutter_door), [modular_industrial_pipes_01](https://polyhaven.com/a/modular_industrial_pipes_01) | CC0 | `assets-src/props/` |
| 10 | [Free Firearm Sound Library](https://opengameart.org/content/the-free-firearm-sound-library), 194 MB | CC0 | `assets-src/audio/` |
| 11 | [Gun reload sounds](https://opengameart.org/content/gun-reload-sounds), [handgun reload](https://opengameart.org/content/handgun-reload-sound-effect), [click](https://opengameart.org/content/gun-reload-lock-or-click-sound), [metal impacts](https://opengameart.org/content/metal-impact-sounds), [body hits](https://opengameart.org/content/thwack-sounds), [general impacts](https://kenney.nl/assets/impact-sounds) | CC0 | `assets-src/audio/` |

**Still open:** I found no dedicated recording of a bullet hitting concrete, so that sound is layered from a hard knock, dust and falling gravel. Neither CC0 site has a pallet, so I would build one from boxes. The road barrier is too detailed (42,578 polygons) and will be simplified.
