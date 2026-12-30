# Minimap, team HUD, spectating and team lobby (CS2 / CS:GO and VALORANT) for Duel FPS

Research date: 29 December 2026.

Labels, as in the project docs:
- **[read]**: the page or file itself was opened during this research (through a page reader that summarises, so wording may be paraphrased).
- **[seen]**: only a search-result summary was seen. Open it before relying on it.
- **[start]**: a starting value or design choice proposed here for this project. Not a sourced fact. Tune by testing.

Best source found: the **CS2 console-variable dump** kept by SteamDatabase, extracted from the game files, with real names, ranges, defaults and Valve's own descriptions. It is called "CS2 convar dump" below. The dump follows the current build and carries no date inside, so treat it as "CS2 as of late 2026". Source units convert at about 1 unit = 0.0254 m.

---

## 1. CS radar: behaviour, settings and defaults

### Takeaway
By default the CS2 radar rotates with you, keeps you in the centre, and shows about 70% zoom. It turns square and shows the whole map while the scoreboard is open. Teammates are always shown. Enemies appear only while someone on your team sees them, then leave a last-known mark. No reliable source gives the number of seconds that mark stays.

### Cited Findings

**Settings (all from the CS2 convar dump unless noted) [read]**

| Setting | Default | Range | Meaning |
|---|---|---|---|
| `cl_radar_rotate` | on | on/off | Map turns with the view |
| `cl_radar_always_centered` | on | on/off | "If set to 0, the radar is maximally used. Otherwise the player is always centered, even at map extents." |
| `cl_radar_scale` | 0.7 | 0.25 to 1.0 | Zoom. Lower shows more of the map |
| `cl_radar_scale_alternate` | 1 | 0.25 to 1.0 | Second zoom level, for a toggle key |
| `cl_radar_scale_dynamic` | off | on/off | Scales by itself to fit everything detected |
| `cl_radar_icon_scale_min` | 0.6 | 0.4 to 1.25 | Smallest icon size |
| `cl_hud_radar_scale` | 1 | 0.8 to 1.3 | Size of the radar on screen |
| `cl_hud_radar_background_alpha` | 0.627 | 0 to 1 | Background opacity |
| `cl_radar_square_always` | off | on/off | Square instead of round |
| `cl_radar_square_with_scoreboard` | on | on/off | Square while the scoreboard is visible |
| `cl_radar_square_when_spectating` | on | on/off | Square for spectators |
| `cl_radar_show_all_players_when_spectating` | on | on/off | "Set all players visible on radar when spectating, regardless of whether they have been spotted." |
| `cl_teammate_colors_show` | 1 | 0, 1, 2 | 1 = teammates in separate colours on radar and scoreboard, 2 = colours **and letters** |

— [CS2 convar dump](https://raw.githubusercontent.com/SteamDatabase/GameTracking-CS2/master/DumpSource2/convars.txt)

- The settings menu names these "Radar Centers The Player", "Radar Is Rotating", "Radar HUD Size", "Radar Map Zoom", "Radar Map Alternate Zoom" and "Toggle Shape With Scoreboard". The alternate-zoom key is unbound by default. The guide confirms the same defaults (centred yes, rotating yes, size 1.0, zoom 0.7). [read] — [DMarket CS2 radar guide](http://dmarket.com/blog/cs2-radar-settings/index.html)
- With the scoreboard open, the radar becomes a rectangle showing the **full map**. [read] — [DMarket](http://dmarket.com/blog/cs2-radar-settings/index.html)
- That guide recommends against centring, because a centred radar wastes space at the map edge, and suggests zoom 0.5 and size 1.2. This is opinion. [read] — [DMarket](http://dmarket.com/blog/cs2-radar-settings/index.html)
- One guide site claims `cl_radar_scale` defaults to 1. The game dump says 0.7, so 0.7 is right. [seen] — contradicting page: [TotalCSGO](https://totalcsgo.com/commands/radar)

**Icons**
- Teammates: coloured dots. Enemies: hidden by default, red dots when a teammate sees them. A question mark appears where visual contact ended. Dead players: an X. [read] — [DMarket](http://dmarket.com/blog/cs2-radar-settings/index.html)
- Height: a dot means the enemy is at your level. A triangle pointing up or down means above or below you. The same page lists the planted bomb as a bomb icon, the carrier as a flashing red dot, and dropped weapons as white dots. [read] — [ludo.guide](https://www.ludo.guide/guide/counter-strike/understanding-hud-ui/understanding-the-radar-minimap)
- **Conflict:** ludo.guide says spotted enemies are *yellow* and teammates *green*; DMarket says enemies *red* and teammates in team or player colours. ludo.guide probably describes an older version. Trust the shape idea (dot, triangle), not its colours.
- The five CS2 teammate colours are stored as RGB (136,206,245), (0,158,128), (241,228,65), (230,128,42), (189,44,150): light blue, green, yellow, orange, magenta. [read] — [CS2 convar dump](https://raw.githubusercontent.com/SteamDatabase/GameTracking-CS2/master/DumpSource2/convars.txt)

**How "spotted" really behaved (CS:GO, 2020)**
- The radar "updates on a set rate", so a spotting could arrive 0 to 500 ms late. The server registers an enemy only when specific body parts are visible at a suitable angle. An enemy shot through a small gap could go unregistered. The radar could also keep an enemy's "shadow" after they were out of sight. [read] — [Leetify](https://leetify.com/blog/enemy-actually-spotted/)

**Several floors**
- The radar data for a two-level map has one picture per height band. For example, one map uses a main picture above altitude -495 units and a "lower" picture below it, plus an upper-left world corner (`pos_x`, `pos_y`), a `scale` in units per pixel (7), and stored positions for spawns and bomb sites. [read] — [CS2 overview file](https://raw.githubusercontent.com/SteamDatabase/GameTracking-CS2/master/game/csgo/pak01_dir/resource/overviews/de_nuke.txt)

### Inferences
- The CS model worth copying as general behaviour: small rotating centred map all the time, whole map at once on demand.
- Letters as well as colours exist in CS2 because colour alone is not enough for everybody. Do the same.

### Gaps
- **Seconds that the last-known "?" stays:** no trustworthy source found after three searches. One guide says only "a brief moment"; a forum thread from about 2014 says the last seen place "fades away". Do not quote a number as a CS fact.
- **Footstep-radius circle on the CS2 radar:** a [Prima Games article](https://primagames.com/tips/what-is-the-circle-around-you-on-the-cs2-map-radar-answered) is about exactly this, but the page refused to load. Its existence is confirmed by the title only; its rules are not.
- Whether spotted enemies in CS2 show a facing direction: not found.
- Valve's own wiki pages on radar and spectator tools refused automated reading (403).

---

## 2. VALORANT minimap: behaviour, settings and defaults

### Takeaway
VALORANT offers rotating or fixed, player-centred or whole map, size, zoom, vision cones and region names. A larger map opens with M (toggle) or Caps Lock (hold). Enemies out of sight leave a "Recently Seen Enemy" icon that must not move. Riot does not publish the default values in anything found.

### Cited Findings
- Minimap position: upper-left. It shows you, your teammates, and enemies and abilities when they appear. [read] — [ONE Esports HUD guide](https://www.oneesports.gg/valorant/valorant-beginners-guide-understanding-the-hud/)
- **Big map keys:** toggle on **M**, hold on **Caps Lock**. [read] — [Shacknews key list](https://shacknews.com/article/117434/valorant-pc-controls-and-keybindings); Riot's own notes also say the larger map "defaulted to Caps Lock and 'M'" [read] — [Riot patch 5.08](https://playvalorant.com/en-gb/news/game-updates/valorant-patch-notes-5-08)
- **Region names:** *Always*, *Only in Buy Phase* or *Never*. They appear on the big map, not on the small one. [read] — [Riot Support UI FAQ](https://support.riotgames.com/en-us/valorant/gameplay/valorant-ui-settings-faq)
- **Settings and meaning** [read] — [setup.gg](https://www.setup.gg/game/valorant/valorant-minimap-settings/):
  - *Rotate*: keeps your facing direction at the top. *Fixed*: north stays up.
  - *Fixed Orientation* only matters with Fixed. *Based on Side* flips the map around the attacking or defending spawn.
  - *Keep Player Centered*: on keeps you in the middle but can crop far areas; off shows more.
  - *Size* (suggested 1.0 to 1.2), *Zoom* (suggested 0.7 to 1.0), *Vision Cones* (on or off).
  - Of only four professional players sampled there: 3 rotate, 3 not centred, all size 1.2, zoom 0.9, cones on. Too few to prove anything.
- **Guides disagree on rotation:** Sportskeeda (2022) and TalkEsport recommend Fixed with Based on Side; setup.gg recommends Rotate. It is a preference, so offer both. [seen]
- **Last-known enemy:** Riot's name is "Recently Seen Enemy" icon. Riot treated it as a **bug** that these icons "could sometimes update their position without the enemy being visible". Ally indicators on the edge of the minimap exist too; one that stayed after the ally came back into view was also fixed. [read] — [Riot patch 5.08](https://playvalorant.com/en-gb/news/game-updates/valorant-patch-notes-5-08)
- **Bomb carrier:** a developer said "You won't see enemies carrying the spike on the minimap. Showing it was a bug." The dropped spike has a deliberately large icon. The player's own icon got its own colour and a thicker border. (Beta, May 2020.) [read] — [Patch 0.50 thread with developer replies](https://devtrackers.gg/valorant/p/cf4e359d-valorant-0-50-patch-notes)
- **Sound ring:** a circle around your own icon shows how far your footsteps carry. It is visible only while you move; people outside it cannot hear you. [read] — [ONE Esports minimap guide](https://www.oneesports.gg/valorant/valorant-minimap-guide-radar/)
- **Height:** patch 10.03 updated the "minimap visual language ... for increased gameplay clarity & fidelity" [read] — [Riot patch 10.03](https://playvalorant.com/en-us/news/game-updates/valorant-patch-notes-10-03). Coverage says it now shades raised areas and marks ziplines [seen] — [esports.gg](https://esports.gg/news/valorant/valorant-patch-10-03-delivers-a-sleek-new-visual-to-your-minimap/)
- **Leak through the minimap:** patch 11.11 fixed enemies being briefly revealed on the minimap while hidden by a smoke-like ability. [seen] — [Riot patch 11.11](https://playvalorant.com/en-us/news/game-updates/valorant-patch-notes-11-11)

### Inferences
- The minimap is a common place for information leaks, even at Riot. Test it separately (smokes, last-known marks, spectators).
- Both games offer toggle **and** hold (or an equivalent) for the big map. We should too.

### Gaps
- Official default values for rotate, centred, size, zoom and cones: not found.
- How long "Recently Seen Enemy" stays: not found.
- What the enemy icon looks like today beyond "red": no official text.

---

## 3. What the server must send, and how it decides "spotted"

### Takeaway
Use **two separate tests**. A generous one decides which enemies' real positions a browser receives at all (so nobody pops in late). A strict one decides what goes on the minimap. Send minimap marks as their own small list. Today's server sends the opponent's exact position in every snapshot, seen or not, which would let a modified browser show everyone.

### Cited Findings
- Riot's principle: "If you couldn't see an enemy, the server wouldn't tell you where they were." The check runs once per server update. [read] — [Riot, Fog of War](https://www.riotgames.com/en/news/demolishing-wallhacks-valorants-fog-war)
- What Riot tried [read, same article]:
  1. One ray from the camera to the enemy's centre: too strict, people popped in at corners.
  2. Ten rays (box corners, camera, centre): still wrong sometimes, about 10 times the cost.
  3. Enlarging the box by velocity x a "look ahead" time longer than the expected ping: information arrives just before the enemy comes round the corner.
  4. Final: the map is split into cells, and which cell can see which is calculated beforehand into a table. If any part of one cell sees any part of the other, the answer is "visible".
- An enemy that was relevant stays relevant for a short time. Attached things (weapons) follow their owner. Cost fell from 50% to under 2% of server frame time. [read, same article]
- Trap: anything announced once, as an event, is lost if the enemy was hidden then. Riot's example: a hidden enemy already defusing appeared in the default pose. State must be repeated or restored when the enemy becomes visible. [read, same article]
- Riot runs automatic tests with bots walking in and out of sight, and records how long enemies were relevant per map. [read, same article]
- CS2's competitive config has the comparable setting commented out (`//sv_occlude_players 1`), so no conclusion about CS2's default can be drawn from it. [read] — [gamemode_competitive.cfg](https://raw.githubusercontent.com/SteamDatabase/GameTracking-CS2/master/game/csgo/cfg/gamemode_competitive.cfg)

**From our own code** (files in `src/`)
- `server/simulation.ts`, `snapshotFor()`: `opponent` is always filled with exact x, y, z, velocity, yaw, pitch, whether visible or not. Only health is withheld.
- `server/audibility.ts` already withholds noises the player could not hear. The same idea is needed for positions.
- `config.ts` has `revealAfterMs: 45_000` (both players shown through walls late in a round). That is a duel rule; it has no place in bomb mode.
- Protocol limits built for two people: the `shot` event stores the seat in 1 bit, `kill` keeps only the lowest bit of the seat, and `kill` has no victim field. All need widening for 10 players.
- Timing measured here with the real `trace()` in Node 24 on this laptop: **about 4.6 microseconds per line on the current 43 solids, about 10.8 on 129 solids** (43 repeated three times). `trace()` looks for the nearest hit; a yes/no version that stops at the first wall would be faster, since 87% of random lines were blocked. Not measured inside Cloudflare.

### Inferences (proposed specification)

**A. Relevant (which enemies are in the snapshot) [start]**
- Every snapshot (30/s), per living viewer and enemy: test from the viewer's eye **and** from the eye moved ahead by velocity x 0.15 s, to about 6 points of the enemy's box enlarged by its velocity x 0.15 s. Any clear line = relevant.
- Ignore the viewer's facing direction (they can turn faster than the ping).
- Stay relevant 0.5 s after the last clear line.
- When not relevant: leave the enemy out entirely. The browser hides the model, stops its sounds and clears its interpolation history, so it does not slide across the map on return.
- Dead viewers get what the teammate they are watching gets, nothing more.
- Repeat state (weapon, planting, defusing, reloading) in the enemy record. Do not rely on one-time events.

**B. Spotted (what goes on the minimap) [start]**
- 10 times per second, spread over ticks so that not every pair is tested at once.
- Enemy E is spotted by living viewer V when all are true: E is inside V's real screen angle (our 73.7 degrees vertical = about 106 degrees horizontal at 16:9; use a fixed 106 for everybody, so an ultrawide screen gains nothing); a clear line from V's real eye to E's head, chest or hips; no smoke in between, if smokes exist; V is not blinded.
- Use real positions only: no look-ahead, no enlarged box.
- Require two hits in a row (0.1 s), so one lucky line through a crack does not mark anyone.
- Shooting does **not** reveal a player on the map unless a teammate sees them. (No source found for either game's exact rule on this.)

**C. Marks: a small state machine on the server, one per enemy per team [start]**

| State | Position sent | Picture | Leaves when |
|---|---|---|---|
| hidden | nothing | nothing | spotted |
| seen | live, 10/s, 0.25 m steps | solid red diamond | not spotted for 0.3 s |
| last known | frozen at the last seen place, never updated | hollow diamond with "?" | after 3 s (fade in the last 1 s), or seen again, or that enemy dies, or the round ends |
| dead | place of death if a teammate saw it | small X | end of round |

**D. Cost, worst case 5v5:** 25 pairs x 2 directions x 3 lines x 10/s = 1,500 lines/s = about 7 to 16 ms of work per second (0.7 to 1.6% of one core). The relevance test, 25 x 2 x 12 lines x 30/s = 18,000 lines/s = 83 to 194 ms per second (8 to 19%), is the expensive one. Reduce it by: stopping at the first wall; testing the centre first and skipping the rest if clear; testing pairs that stayed hidden and far apart only every third snapshot; or Riot's table of cells, calculated when the map is built.

**E. Size:** a mark needs about 6 bytes (enemy and state 1, x and z 4, age 1). Five marks = 30 bytes, and only when something changed. Teammates are in the snapshot already.

**F. Who gets what**

| Information | Own team, alive | Own team, dead | Enemy team | Spectator seat |
|---|---|---|---|---|
| Teammate position, facing, health, weapon | always | always | only as A | all |
| Enemy position (3D) | only as A | only as the watched teammate | - | all |
| Enemy marks on the minimap | only as B, C | same | - | all, live |
| Bomb carrier | attackers: always | attackers: always | never marked | yes |
| Dropped bomb | attackers: always; defenders: only while a teammate sees it, then last known | same | same | yes |
| Planted bomb | attackers: always; defenders: site letter only once found or spotted (see gap) | same | same | yes |
| Enemy health, ammunition | never | never | - | yes |
| How many enemies are alive | yes | yes | yes | yes |

### Gaps
- Exact rules in CS and VALORANT for when defenders see the dropped or planted bomb on the minimap: conflicting guides, no official text. A simple alternative: show the planted bomb's site to everybody, because the plant is announced to all.
- How Cloudflare's CPU compares with this laptop: must be measured with real rooms.

---

## 4. Drawing the minimap in the browser

### Takeaway
Use Canvas 2D. Draw the map picture once from our own boxes into a hidden canvas, then each update copy that picture (turned and cropped) and draw at most about 15 icons over it. Update 30 times per second. Mark roles with **shape and colour**, never colour alone.

### Cited Findings
- Draw static parts once off-screen; "One `drawImage()` call is usually much faster than repeating the drawing operations it replaces." Split into stacked canvases by how often things change. Avoid `shadowBlur`, avoid drawing text, round coordinates, use `requestAnimationFrame`. [read] — [MDN, Optimizing canvas](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API/Tutorial/Optimizing_canvas)
- For sharp results on high-density screens: multiply canvas width and height by `devicePixelRatio`, keep the CSS size, and scale the context. [read] — [MDN](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API/Tutorial/Optimizing_canvas)
- Text on PC should be at least **18 px at 1080p** (36 px at 4K), including text **inside icons**. [read] — [Xbox guideline 101](https://learn.microsoft.com/en-us/gaming/accessibility/xbox-accessibility-guidelines/101)
- Contrast: 4.5:1 for normal text and important HUD elements, 3:1 for large ones. Minimaps are named as an example of what must be visible. Outlining symbols in both black and white keeps them visible on any background. [read] — [Xbox guideline 102](https://learn.microsoft.com/en-us/gaming/accessibility/xbox-accessibility-guidelines/102)
- Information shown by colour "also needs to be expressed by using at least one additional signifier such as shape, pattern, iconography, or text labels." If colour is the main signal, let players change it; a Call of Duty menu with separate minimap colours for self, allies, enemies and party is the example. Red against green is named as a problem pair. [read] — [Xbox guideline 103](https://learn.microsoft.com/en-us/gaming/accessibility/xbox-accessibility-guidelines/103)
- Colour-blind-safe Okabe-Ito colours: orange #E69F00, sky blue #56B4E9, bluish green #009E73, yellow #F0E442, blue #0072B2, vermilion #D55E00, reddish purple #CC79A7. [seen] — [ConceptViz reference](https://conceptviz.app/blog/okabe-ito-palette-hex-codes-complete-reference)

### Inferences (proposed specification)

**Which technique**

| | For | Against | Verdict |
|---|---|---|---|
| Canvas 2D | one element, no layout work, crop and rotate built in, sprites | must handle pixel density | **use** |
| SVG | sharp at any size, easy to style | rebuilding attributes of many nodes 30 times a second | fine only for the still picture |
| CSS transforms on DOM icons | cheap movement, fits our DOM HUD | clipping, upright icons in a turned parent, many elements | second choice |
| Second three.js camera | real geometry | draws the scene twice, ceiling in the way, unreadable | no |

**Making the picture from `MAP.solids` (once per map, about 16 px per metre) [start]**
1. Skip the ceiling and anything whose underside is more than 2.2 m above the floor under it (door lintels are walk-through).
2. Paint the floor dark grey-blue, about 75% opaque.
3. Sort solids by top height and fill as rectangles:
   - top 1.9 m or more above the floor: **wall**, light solid fill (cannot be seen over);
   - 0.4 to 1.9 m: **cover**, medium fill, thin outline;
   - walkable platforms: floor colour, lighter the higher they are;
   - ramps and stairs: shading from low to high with small chevrons pointing up.
4. Add bomb-zone rectangles (soft fill, outline) and spawn areas.
5. Do **not** put the letters A, B, C into the picture: draw them upright afterwards from small prepared images.
6. For a map with walkable floors above one another, make one picture per height band and show the player's band, the other at 35%.
7. Generating from the same data as collision means the minimap can never disagree with the map, and no licence question arises.

**Formulas (our axes: x right, z down on the picture; yaw 0 looks towards -z)**
- Picture pixel: `px = (x - minX) * k`, `py = (z - minZ) * k`.
- Rotating map: move to the widget centre, `ctx.rotate(+yaw)`, scale, move by `(-px, -py)`, `drawImage`. Yaw grows to the left, so a clockwise turn of the map by yaw keeps "forward" up. (Checked by hand: forward is (-sin yaw, -cos yaw).)
- Icons: calculate their screen place with the same turn, then draw without rotation so numbers stay upright.
- Use the **predicted** own position and the current mouse yaw for yourself, and the **interpolated** positions for teammates, exactly as in the 3D view. Otherwise the map visibly lags behind.

**Place and size [start]**
- Top right as the owner asked: 16 px from the edges, square with 6 px rounded corners, `clamp(180px, 22vh, 300px)` (238 px at 1080p). Setting for size 0.8 to 1.3.
- **Kill messages move down**: `#kills` is now at `right: 16px; top: 42px`. Set its top to minimap height + 26 px. The weapon list at the bottom right does not collide.
- Zoom: 36 m across by default (6.6 px per metre), setting from 25 m to "whole map". Our present map is 37 x 25 m, so it fits completely; larger maps need the crop.
- Defaults: rotating, centred. Settings: *Rotate / Fixed*, *Centred / Use all space*, *Zoom*, *Size*, *View cones*. With Fixed, turn the map so that your spawn side is at the bottom.
- Canvas resolution: CSS size x min(devicePixelRatio, 2). Redraw every second frame, at most 30/s; skip it while a menu covers the game.

**Icons at 1080p [start]**

| What | Shape | Size | Colour |
|---|---|---|---|
| You | arrowhead with white outline | 16 px | white |
| Teammate | disc with a short pointer in the viewing direction, plus soft cone 60 degrees, 6 m | 14 px | personal colour 1 to 4 |
| Teammate outside the crop | half disc on the edge | 10 px | same |
| Dead teammate | X | 10 px | same colour, 50% |
| Enemy seen | filled **diamond**, dark outline | 14 px | vermilion #D55E00 |
| Enemy last known | hollow diamond, "?" on the big map | 16 px | same, fading |
| Bomb carried (own team) | small square badge on the carrier | 8 px | yellow |
| Bomb dropped | square bomb symbol, slow pulse | 18 px | yellow |
| Bomb planted | same, with a ring | 18 px | vermilion, blinking |
| Site | letter in a frame | 20 px bold | white on dark |
| Own noise | thin ring, radius = `SOUND.range.step`, only while making noise | - | white 40% |

- Teammate colours: sky blue, bluish green, yellow, reddish purple. Leave out orange (too close to the enemy vermilion) and dark blue (too dark on a dark map).
- Because of the 18 px rule, **no numbers inside the 14 px icons**. Show teammate numbers or names on the big map only.
- Height: when a mark is more than 1.5 m above or below you, add a small triangle above or below the icon. For a map with little height difference this can wait.
- Enemy marks without a facing direction: less information, less data to leak.

**Expanding [start]**
- One action "Map" with default key **M**, and a setting *Hold* or *Toggle* (default toggle). M is not used by any default key now. `keys.ts` reserves Tab, so **Tab = scoreboard (hold)**, and the scoreboard also shows the big map beside it, as in CS2.
- Big map: centred, `min(72vh, 900px)`, whole map, **not rotating** (own spawn side at the bottom), 85% opaque, with region names, teammate names and "?" marks. The mouse stays captured; the player can keep moving and shooting. A second press, or dying, closes it.
- During the freeze time, show it bigger or show region names, since that is when plans are made (VALORANT has "Only in Buy Phase" for the names).

### Gaps
- No measured comparison of canvas, SVG and CSS for exactly this case was found. The table is engineering judgement.
- Sizes and colours were not tested on screen or with colour-blind players.

---

## 5. Recognising teammates in the 3D world

### Takeaway
Both games mark teammates above the head. In CS2 the marks have three levels of detail, show up to a long distance, use the teammate's personal colour and fade near the crosshair. Copy those four behaviours, not the artwork.

### Cited Findings
- `cl_teamid_overhead_mode` default **3**: "Always show team id over teammates. 0 = off, 1 = pips; 2 = +name, 3 = +equipment". The settings menu calls them "Pips", "Pips, Names, and Health" and "Pips, Names, Health, and Equipment". [read] — [CS2 convar dump](https://raw.githubusercontent.com/SteamDatabase/GameTracking-CS2/master/DumpSource2/convars.txt), [CS2 English texts](https://raw.githubusercontent.com/SteamDatabase/GameTracking-CS2/master/game/csgo/pak01_dir/resource/csgo_english.txt)
- They use the teammate's colour (`cl_teamid_overhead_colors_show` on), **fade near the crosshair** (`cl_teamid_overhead_fade_near_crosshair` 0.5) and reach 6000 units (about 152 m). [read] — [CS2 convar dump](https://raw.githubusercontent.com/SteamDatabase/GameTracking-CS2/master/DumpSource2/convars.txt)
- Names under the crosshair: `mp_playerid` 0 = all names, 1 = team only, 2 = none; delay 0.4 s, hold 0.1 s. [read] — [CS2 convar dump](https://raw.githubusercontent.com/SteamDatabase/GameTracking-CS2/master/DumpSource2/convars.txt)
- VALORANT has a setting "Player Loadouts Always Visible": boxes with the loadout above allies' heads. Holding Left Alt shows the team's loadouts. [read] — [Riot Support](https://support.riotgames.com/en-us/valorant/gameplay/valorant-ui-settings-faq), [Shacknews](https://shacknews.com/article/117434/valorant-pc-controls-and-keybindings)
- three.js has `CSS2DRenderer` for HTML labels attached to 3D objects. Limits: only position and 2D rotation, 100% browser zoom only, and only its own label objects are drawn. [read] — [three.js docs](https://threejs.org/docs/pages/CSS2DRenderer.html)

### Inferences [start]
- Each teammate gets a small downward arrow in their colour, 0.35 m above the head, **visible through walls**, plus name and a thin health bar within 25 m or when near the crosshair.
- Fade to 40% within about 4 degrees of the crosshair, so it never hides an enemy behind a friend.
- Beyond the screen edge: nothing. The minimap does that job.
- Draw them with our own DOM elements moved by `transform`, as `Hud.reveal()` already does for the opponent. With at most four teammates, `CSS2DRenderer` is not needed, and its 100%-zoom limit is a risk.
- Give the two teams clearly different clothing brightness or armbands in the 3D models. The arrow must exist **only** for teammates: "no arrow = enemy" is the fastest rule to learn.
- Never put an enemy's name or marker in the world unless the crosshair is on a visible enemy; safest is no enemy names at all, as `mp_playerid 1` does.
- Crosshair on a teammate: draw a small crossed-out circle beside the crosshair, and make sure it only reacts to **teammates**. If it reacted to anyone behind a wall it would be a wallhack.

### Gaps
- `cl_crosshair_friendly_warning` was not found in the part of the CS2 dump that was read, so the friendly-crosshair behaviour in CS2 is unconfirmed. For VALORANT nothing was found either.
- Whether VALORANT draws allies' outlines through walls in normal play: no official text found.

---

## 6. Team HUD and scoreboard

### Takeaway
Both games put the score, the timer and a row of player pictures at the top centre, greying out the dead. The rest (plant bar, banners, columns) is well known from play but thinly documented, so this section is mostly a proposal.

### Cited Findings
- VALORANT: timer, team score and a bar of agents at the top centre; the bar "reflects who is still alive in the round". Health and armour bottom centre. After death a combat report on the right shows who killed you and the damage dealt and taken. Scoreboard columns: name, ultimate, kills/deaths/assists, loadout, credits, ping. [read] — [ONE Esports](https://www.oneesports.gg/valorant/valorant-beginners-guide-understanding-the-hud/). N shows or hides the combat report [read] — [Riot Support](https://support.riotgames.com/en-us/valorant/gameplay/valorant-ui-settings-faq)
- CS2 can show the number of living players instead of pictures (`cl_teamcounter_playercount_instead_of_avatars`, default off). The HUD can be scaled from 0.9 to 1.1. [read] — [CS2 convar dump](https://raw.githubusercontent.com/SteamDatabase/GameTracking-CS2/master/DumpSource2/convars.txt)
- Timing defaults around the round: 7 s between the win and the next round; 40 s bomb timer; 6 s freeze by default, but 15 s in 5v5 competitive and 10 s in 2v2 Wingman; a match may end early once it is decided. [read] — [CS2 convar dump](https://raw.githubusercontent.com/SteamDatabase/GameTracking-CS2/master/DumpSource2/convars.txt), [competitive config](https://raw.githubusercontent.com/SteamDatabase/GameTracking-CS2/master/game/csgo/cfg/gamemode_competitive.cfg), [Wingman config](https://raw.githubusercontent.com/SteamDatabase/GameTracking-CS2/master/game/csgo/cfg/gamemode_competitive2v2.cfg)
- VALORANT's own performance score has replaced the older combat score for deciding places and the best player in its main modes. [seen, third party] — [expcarry](https://expcarry.com/valorant-stats-explained)

### Inferences (proposed specification) [start]
- **Top centre:** `[our five tiles] [our score] [clock] [their score] [their five tiles]`. **Your** team always on the left. A tile is the player's colour, initial and (own team only) a health bar. Dead: grey **and** crossed out. In 1v1 there is one tile each.
- **Under the clock:** your present task in one line: "Plant the bomb", "Defend A and B", "Bomb planted at A".
- **After the plant:** the round clock is replaced by a blinking bomb symbol. The seconds left are not shown as a number; the beeps tell it. (This is the well-known behaviour of both games, but no source was found; check with the bomb-rules notes.)
- **Plant and defuse bar:** centre, a little below the crosshair, label + bar + remaining tenths. Only the person doing it sees it, together with those watching them. The **server** owns the progress; the browser only fills the bar between updates.
- **Round end:** the existing `#banner` and `#detail`: "Round won" / "Bomb exploded", "Bomb defused", "Enemy team eliminated", "Time ran out". Include the new score. 3 s is our present result time; CS uses 7 s by default. For 5v5, 5 s is suggested.
- **Side switch:** after round 6 a full banner for the longer freeze: "Switching sides. You now defend." The own team stays left; only the colour or symbol of the side changes.
- **Last player alive:** note "You are the last one" (own team only).
- **Scoreboard (hold Tab):** two blocks, own team on top. Columns: name (with "bot" or "disconnected"), kills, assists, deaths, damage per round, plants + defuses, best-player stars, ping. Own team additionally: health, weapon. Below: result of each past round as symbols, map name, spectators' names, room link.
- **Best player of the round:** order: bomb exploded = planter; defused = defuser; otherwise most damage in the round. One line in the round banner. Bots may be chosen as well.
- **Hidden from the other team:** health, weapons in the scoreboard, who carries the bomb, spectator notes.
- Keep every line at 18 px or more. The present `#kills` (15 px), `.arm` (14 px) and `#score` (15 px) are below the Xbox recommendation for PC.

### Gaps
- No official text found for plant/defuse bars, round banners, side-switch notice, best-player rule, or CS2's scoreboard columns.
- The game-UI picture databases were not usable (no text to read).

---

## 7. Spectating

### Takeaway
Dead players in CS competitive modes may watch **only their own team**. Dedicated spectators see everything, including outlines through walls. The broadcast is delayed by 60 to 105 seconds to stop help from outside. In VALORANT, coaches are locked to one team. For a room of friends on a voice call, the safe choices are "locked to one team" or "delayed".

### Cited Findings

**Dead players**
- `mp_forcecamera`: 0 = any team, 1 = own team only, 2 = black screen until the next round. [read] — [TotalCSGO](https://totalcsgo.com/command/mpforcecamera). The general default is 0, but **both the 5v5 competitive and the 2v2 config set 1**. [read] — [convar dump](https://raw.githubusercontent.com/SteamDatabase/GameTracking-CS2/master/DumpSource2/convars.txt), [competitive](https://raw.githubusercontent.com/SteamDatabase/GameTracking-CS2/master/game/csgo/cfg/gamemode_competitive.cfg), [2v2](https://raw.githubusercontent.com/SteamDatabase/GameTracking-CS2/master/game/csgo/cfg/gamemode_competitive2v2.cfg)
- After death CS2 watches the falling body for 0.8 s, travels for 0.3 s to a view of the killer, and stays there 3 s (2 s in competitive); the first second cannot be skipped. [read] — [convar dump](https://raw.githubusercontent.com/SteamDatabase/GameTracking-CS2/master/DumpSource2/convars.txt), [competitive config](https://raw.githubusercontent.com/SteamDatabase/GameTracking-CS2/master/game/csgo/cfg/gamemode_competitive.cfg)
- By default the dead cannot speak to the living (`sv_deadtalk` off), but the competitive config turns it on (for one's own team; talking to the enemy stays off). [read] — same two files

**Spectators**
- CS2 allows **2 spectators** per match by default (`mp_spectators_max`). They get outlines through walls (`spec_show_xray` 1), all players on the radar, a square radar, the watched player's crosshair (`cl_show_observer_crosshair` 2 = everybody), number keys to choose a player (`spec_usenumberkeys_nobinds`), an automatic director, a chase camera at 96 units (about 2.4 m), and on-screen key hints. [read] — [convar dump](https://raw.githubusercontent.com/SteamDatabase/GameTracking-CS2/master/DumpSource2/convars.txt)
- VALORANT observers: **V** toggles the free camera, **1 to 9** choose a player. [read] — [Shacknews](https://shacknews.com/article/117434/valorant-pc-controls-and-keybindings). The observed player gets a yellow outline on the minimap, and attackers and defenders get fixed colours (red, teal). [read] — [Riot patch 3.10](https://playvalorant.com/en-us/news/game-updates/valorant-patch-notes-3-10/)
- VALORANT coach seats: may spectate, but are "locked to observing the team chosen in the custom game lobby"; no map pings, team chat or voice in the match; may pause where players may. [read] — [Riot patch 2.08](https://playvalorant.com/en-us/news/game-updates/valorant-patch-notes-2-08)
- A bug once let coaches see enemies on the **minimap**. Riot fixed it. [seen] — [VLR thread](https://www.vlr.gg/111926/spectator-bug-may-jeopardize-competitive-integrity/)
- In VALORANT replays, outlines can be switched off but enemies stay on the minimap and big map; there are 10 first-person views and a free third-person camera. [read] — [Riot, Replays](https://playvalorant.com/en-gb/news/dev/replays-everything-you-need-to-know)

**Delay and ghosting (being told things by someone who sees more)**
- `tv_delay`: 120 s by default, **105 s in competitive, 60 s in Wingman**. [read] — [convar dump](https://raw.githubusercontent.com/SteamDatabase/GameTracking-CS2/master/DumpSource2/convars.txt), [competitive](https://raw.githubusercontent.com/SteamDatabase/GameTracking-CS2/master/game/csgo/cfg/gamemode_competitive.cfg), [2v2](https://raw.githubusercontent.com/SteamDatabase/GameTracking-CS2/master/game/csgo/cfg/gamemode_competitive2v2.cfg)
- The Esports Integrity Commission (2020) recommended at least 3 minutes for broadcasts and treats ghosting as an offence. [seen] — [ESIC statement](https://esic.gg/sanction-outcome/esports-integrity-commission-esic-statement-regarding-stream-sniping-ghosting-in-online-csgo-tournaments/)

### Inferences (proposed specification) [start]

**Dead player**
1. 1.5 s on your own fallen body, camera pulled back about 2 m and stopped by walls, with "Killed by X with Y, Z health left".
2. Then first person of a living teammate. Left click = next, right click = previous, 1 to 5 = directly. No third person and no free camera: both let you look round corners that the teammate cannot see.
3. Your browser receives exactly what the watched teammate receives.
4. No teammate alive but the round goes on (bomb planted): stay with the last teammate's body; attackers may look at the planted bomb from a fixed camera. Never switch to an enemy.
5. HUD: name and colour of the watched player, their health, weapon, ammunition and crosshair, and "Left / right click: other teammate".
6. A bot teammate can be watched too. Taking over a bot is not recommended (see lobby section).

**Spectator seat.** The room owner chooses one of three:

| Choice | What they see | Risk |
|---|---|---|
| One team, live | exactly what that team knows (coach seat) | small |
| Both teams, 30 s late | everything, outlines, free camera | small; but they cheer 30 s late |
| Both teams, live | everything | a friend on the call can give enemy positions away |

- Recommended default: **both teams, live, with a clear notice in the lobby** ("Spectators see both teams"), because this is a room of invited friends and a delay spoils watching on a shared call. A serious match can choose the delay. This is a decision for the project owner; the fair-play default would be the delay.
- Cost of the delay: a ten-player snapshot is about 200 to 250 bytes; at 30/s that is about 7.5 KB/s, so 30 s = about 225 KB in memory, once for all spectators. Send spectators 15 to 30 snapshots per second.
- The delay must cover **everything**: score, kill messages, sounds and the lobby status. Otherwise the score gives the news away. At the end, let the delayed picture run out, with a "Skip to the end" button.
- Controls: 1 to 9 and 0 = players (order of the top bar), clicks = next/previous, Space = first person / chase / free, V = free camera, WASD to fly, X = outlines on or off, M = big map.
- HUD: both teams' health, weapon and bomb carrier beside the screen; everybody on the minimap with the watched player outlined; attackers and defenders in fixed colours instead of "ours/theirs".
- Players see an eye symbol and the number of spectators, so that nobody is watched secretly.
- The server filters per viewer. Never send all and hide it in the browser: the coach bug shows why the minimap needs its own test.

**Match end and rematch**
- Spectators stay in their seats and see the same result page. For the next match they may click an empty player seat. Free places are not filled with spectators automatically.
- Spectators never count towards "everybody is ready" and never keep a finished match running. The tick loop still stops when no **player** is left (project rule 5).

### Gaps
- No official statement was found that dead VALORANT players may only watch their own team, though that is the commonly known behaviour.
- Whether VALORANT custom-game observers have any delay: not found.
- What each game does with spectators after a match: not found.

---

## 8. Team lobby, room owner, bots, joining and leaving

### Takeaway
VALORANT's custom lobby is the better model than CS2's private queue: two team columns, observer seats, free choice of side, and an owner who sets the rules. Because our server runs the match, losing the owner is harmless: pass the role on and continue. Bots should fill empty places and give them up to people at the start of a round.

### Cited Findings
- **VALORANT custom lobby (2020 article):** 12 places: two teams of five and **two observers**. Players choose their own side. A sixth person cannot join a full team; in a full lobby someone must first move to observer. [read] — [Dignitas](https://dignitas.gg/articles/an-overview-of-custom-game-options-in-valorant). Coach seats were added later in tournament mode. [read] — [Riot patch 2.08](https://playvalorant.com/en-us/news/game-updates/valorant-patch-notes-2-08). The lobby's player order is kept in the match for observers (patch 3.04) [seen] — [Riot patch 3.04](https://playvalorant.com/en-us/news/game-updates/valorant-patch-notes-3-04)
- VALORANT custom games had no proper bots to play with. [seen, old guide] — [gamezo.gg](https://gamezo.gg/?p=61360)
- **CS2 private matchmaking** is a queue with a code: the creator shares it and picks the map; for two fixed teams of five, make two parties. [seen] — [tradeit guide 2026](https://tradeit.gg/blog/how-to-make-a-private-match-in-cs2/). It is not a seat-by-seat lobby.
- **CS2 team rules (defaults):** at most 2 players difference between teams; automatic balancing on; 15 s to choose a team before being assigned; joining after round start not allowed (0 s grace); a cooldown on changing team during warm-up (2 s). [read] — [convar dump](https://raw.githubusercontent.com/SteamDatabase/GameTracking-CS2/master/DumpSource2/convars.txt)
- **CS2 bots:** `bot_quota_mode` "normal" = fixed number, **"fill" = bots are added or removed so that the total stays the same**, "match" = a ratio to humans. `bot_auto_vacate` on: bots leave to make room for people. `bot_join_after_player` on: bots wait for the first human. `bot_controllable` on: players may take over bots. Difficulty 0 to 3 = easy, normal, hard, expert. `bot_defer_to_human_items` on: with a human in the team, bots do not get scenario items such as the bomb. [read] — [convar dump](https://raw.githubusercontent.com/SteamDatabase/GameTracking-CS2/master/DumpSource2/convars.txt)
- **Bots replacing leavers:** CS:GO did this, and a dead teammate could take the bot over. Valve removed it from 5v5 and 2v2 in January 2021. PC Gamer's writer suspected that teams kicked weak players to get a bot with "multiple lives" for a stronger one. [read] — [PC Gamer](https://pcgamer.com/counter-strike-global-offensive-removes-bots-from-competitive). On 27 January 2021 Valve added money for the shorter team instead: $1000 per member after a lost round, once they had been fewer for 3 rounds in a row in a half, and not if the player was kicked. [read] — [PC Gamer, February 2021](https://pcgamer.com/counter-strike-global-offensive-and-valorant-move-closer-with-every-patch)
- **Owner leaves:** Microsoft's PlayFab lobby has an "Automatic" policy: the service makes another connected member the owner when the owner leaves **or disconnects**; if nobody is connected, the first to return becomes owner. The owner may also hand the role over on purpose; others may not take it. [read] — [PlayFab ownership](https://learn.microsoft.com/en-us/xbox/playfab/multiplayer/lobby/ownership-changes)
- Steam lobbies always have exactly one owner, and only the owner can change the lobby's settings; members can only set their own data. The lobby disappears when the last person leaves. [read] — [Steamworks matchmaking](https://partner.steamgames.com/doc/features/multiplayer/matchmaking)
- **Invite links:** people who join through a link "expect to enter the same application that their friends are participating in", so the link must lead to exactly that room. Use one id for shared data. [read] — [Discord multiplayer guide](https://docs.discord.com/developers/activities/development-guides/multiplayer-experience.md). Avoid prohibitive gates such as a login wall early on. [seen] — [Discord design patterns](https://docs.discord.com/developers/activities/design-patterns)
- skribbl.io's private rooms: a link, a crown for the owner, owner-only settings, and removal of players by vote. [seen] — [How-to article](https://mytour.vn/en/blog/kinh-nghiem-hay/how-to-create-a-private-room-in-skribblio-mytour.html)
- CS2 offers rematch voting in an extra 15 s after a competitive match. [read] — [convar dump](https://raw.githubusercontent.com/SteamDatabase/GameTracking-CS2/master/DumpSource2/convars.txt)

### Inferences (proposed specification) [start]

**Page**
```
 Room of ALEX                          [ invite link ] [Copy]
 Size: 1v1 2v2 (3v3) 4v4 5v5    Map: Random / 1 / 2 / 3
 Bots: fill empty places [on]   Level: easy medium hard expert

 TEAM ONE (starts attacking)     TEAM TWO (starts defending)
 1 Alex  (crown, you)  ready     1 Bea              loading 60%
 2 Chris               ready     2 + Join
 3 Bot (medium)                  3 Bot (medium)

 Spectators: Dan, + Watch
                                  [Ready]   [Start match]
```

**Seats**
- One message, "move me to team 1, team 2 or spectators". The server checks it and sends the whole room again. Click any empty or bot place to move there; a bot gives way.
- Both teams full: "Ask to swap" on a player; the other person accepts or refuses. The owner can move anyone directly.
- Moving clears your ready mark, not other people's. At most one move per second.
- New visitors: placed in the smaller team, lowest free place; if both teams are full, spectator; if those are full too, "Room full". Do not ask people to choose before they are in.
- Spectator places: **4** suggested (CS2 defaults to 2, VALORANT had 2). They cost little when the picture is shared.
- Choosing a smaller size with too many people: the last to arrive become spectators, after a confirmation by the owner.

**Owner powers:** size, map (or random), bots on/off and their level, spectator rule, move a player, swap the two teams, shuffle, remove a player, hand over the role, start, end the match. All checked on the server.
- *Remove*: that person's token is refused for the rest of the room's life. Without accounts this can be bypassed by a new browser profile; making a new room is the real answer.
- *Random map*: the server draws it at the start, avoids the previous map, and everybody loads it before the countdown. Show the result for some seconds, because the maps must be loaded first.

**Owner leaves:** if they press Leave, pass the role on at once to the person who has been in the room longest (players before spectators, never a bot). If they lose connection: after 10 s in the lobby, and only at the end during a match. On return they do not get it back automatically. Tell everybody: "Bea is now the room owner". No match data moves, unlike games where a player's computer is the host.

**Ready and start**
- Today both must be ready. With ten people that would block constantly. Proposal: Ready is information; the **owner's Start** decides. If somebody is not ready or still loading: "Dan is not ready. Start anyway?". People still loading get up to 20 s, then a bot plays until they are in.
- 5 s countdown that the owner can cancel. After changes to teams or map, ready marks are cleared.
- Start needs at least one person or bot in each team, and at least one human player.

**Uneven teams**
- Bots on: always filled to the chosen size. This is the default.
- Bots off: allowed (for example 2 against 3), with a notice at the start. There is no money system planned, so no compensation. If a whole team is empty, the match cannot start or ends.
- Mixed teams: give humans the bomb before bots, as CS2 does.

**Joining a running match:** same link. The person gets a place held by a bot, watches that team as a dead player would until the round ends, and takes over at the **next round start**. No bot place: spectator.

**Leaving a running match**
- 1v1: keep today's 30 s pause.
- 2v2 and larger: **do not pause**. A bot takes over the body at once (same position, health, weapon), marked "(bot, waiting for Chris)". The seat stays reserved for 30 s, then until the end of the match if no one else wants it. On return the person takes over at the next round start. If the body is still alive and nobody else has it, returning immediately is fine and simpler to accept as fair, because they get their own body back.
- Pressing Leave: same, but without the reservation.
- A team without any human left: continue with bots for this round, then end the match, unless the owner chose to play against bots.
- **Do not let dead players take over bots** in the first version. It gives a person two lives and was the suspected abuse in CS:GO.
- No human in the room: stop the loop (project rule 5).

**After the match:** the same room and link. Result page with "Play again" (same teams) and "Change teams" (back to the lobby). Suggest swapping which team attacks first. Bots stay as set.

**Protocol consequences** (`src\shared\protocol.ts`)
- `players: [PlayerInfo | null, PlayerInfo | null]`, `score`, `holdMs` and the single `opponent` in the snapshot are all built for two. Change to a list of members `{id, name, seat: {team, place} | spectator, ready, loaded, bot, connected, look}` and `teams`, `owner`, `size`, `map`, `bots`, `spectate`.
- New client messages: `seat`, `swapAsk`, `swapAnswer`, `options`, `move`, `kick`, `giveOwner`, `start`, `cancelStart`, `watch`. Each one checked for role and phase.

### Gaps
- No official Riot or Valve page describing lobby seats, owner changes, ready checks or swapping was found. The Riot support pages found do not cover custom games. The VALORANT seat description comes from a 2020 article.
- The current CS2 private-lobby screens could not be verified; most guides are older or refused to load.
- No design guide for browser party games covering owner changes, late joining and spectators was found. Those parts are engineering judgement plus the PlayFab rules.

---

## 9. Aiming: hold or toggle

### Takeaway
The owner's wish (aim only while the right button is held) should be the default. Keep the toggle as a setting, because holding a button is a real barrier for some players.

### Cited Findings
- "Holding requires much greater motor ability than pressing." Scoping is named as an example that could be a toggle. Toggles are slightly slower, so "ideally offer a setting for players to choose". One quoted player: "A game without toggle to aim is impossible for me." [read] — [Game Accessibility Guidelines](http://gameaccessibilityguidelines.com/avoid-provide-alternatives-to-requiring-buttons-to-be-held-down)
- Xbox: avoid requiring keys to be held for long; offer toggles or automatic holds; where a long hold cannot be avoided, provide a less demanding alternative. Call of Duty: Mobile's aiming choices (tap and hold, tap, hybrid, double tap) are shown as an example. [read] — [Xbox guideline 107, current page](https://docs.xbox.com/build/game-principles/accessibility/xag-deep-dives/xag-107-input), [archived version](https://learn.microsoft.com/en-us/gaming/accessibility/xbox-accessibility-guidelines/107)
- VALORANT's PC key list has separate entries for aiming down sights and for sniper aiming, both as "hold". [read] — [Shacknews](https://shacknews.com/article/117434/valorant-pc-controls-and-keybindings)

### Inferences [start]
- Settings: "Aim: **Hold** (default) / Toggle". The same choice for crouch, walk and the big map.
- The browser turns the mode into the existing "aim" button bit; the server needs no change.
- With Hold: also release aiming when the window loses focus, the mouse capture ends, or a menu opens; otherwise a missed mouse-up leaves the player aiming.
- With Toggle: reset on death, weapon change and round start.
- Holding "use" to plant or defuse lasts several seconds. Offer "Plant and defuse: Hold / Press once" too (moving or pressing again cancels). It is the same barrier.

### Gaps
- No source on what share of players use hold or toggle in either game.

---

## Summary for the report writer

1. **Most important technical finding:** the present server sends the opponent's exact position in every snapshot. Before team play, positions must be filtered by sight, and the minimap needs its own stricter test.
2. **Minimap default:** top right, about 238 px at 1080p, rotating and centred, about 36 m across; M opens the whole map; kill messages move below it.
3. **Enemy marks:** live while a teammate sees them, then frozen in the last place, fading. 3 s is **our** starting value; no source gives the real number for CS or VALORANT.
4. **Dead players** watch only living teammates, first person, with the same information.
5. **Spectators:** the owner picks one-team-live, both-teams-delayed or both-teams-live. CS delays 105 s (5v5) and 60 s (2v2).
6. **Lobby:** two columns of seats plus spectators, free movement, bots fill and give way at round start, the owner role passes on automatically.
7. **Aim:** hold by default, toggle as a setting.
