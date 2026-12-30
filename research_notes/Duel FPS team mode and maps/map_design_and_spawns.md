# Bomb-defusal map design and spawns: facts and numbers for two original maps

Research date: 29 December 2026.

**Labels**
- **[read]**: the page or data file was opened. Web pages were read through a summarising tool, so wording may be condensed.
- **[seen]**: only in search results. Open it before relying on it.
- **[measured]**: calculated for these notes from a public data file or minimap picture. No publisher states these numbers. See "Method".
- Everything under "Inferences" is a suggestion for this project, not a sourced fact.

**Scale used.** All CS distances here use 1 unit = 0.0254 m. Reason: 250 units/s x 0.0254 = 6.35 m/s, which is this game's knife speed. With 0.01905 m the same 250 units/s would be 4.76 m/s, so distances would no longer match our speeds. **Safest rule: copy seconds, not metres.** `metres here = seconds x 6.35` (knife) or `x 5.46` (rifle).

**Method for [measured] values**
- CS2: spawn and bomb icon positions in the radar files x 1024 pixels x units per pixel. These icons are for the loading screen, so they are approximate, and distances are **straight lines**. Real walking paths are longer.
- VALORANT: positions from the public map data (assumes 1 game unit = 1 cm, the Unreal default) and the minimap picture at its published scale. Walking distance = shortest path on the picture, keeping 0.35 m from walls. The picture shows no doors, drops or overlapping floors, so expect errors of around 10%.
- Used only to learn sizes and times. No outline was kept, and none should be traced.

## 1. What are typical layouts, and what do three-site maps do differently?

### Takeaway
Two or three main lanes, one chokepoint per lane placed before the site, one or two connectors, and one or two ways in per lane. Three-site maps are not larger: they put a third site in the middle, close to the defenders, and link neighbouring sites by paths about half as long as the A to B rotation on a two-site map.

### Cited Findings

**Lanes and chokepoints**
- Use 2 or 3 main paths, never more than 3, designed from the attackers' side. One chokepoint per path. — [World of Level Design, layouts](https://www.worldofleveldesign.com/categories/csgo-tutorials/csgo-how-to-design-gameplay-map-layouts.php) [read]. The same page counts 4 paths on Dust 2, against its own rule.
- Start with one connector between two main paths. Not every path needs one. Never run a connector through a chokepoint. — same page [read]
- For multiplayer maps: 3 to 4 chokepoints, one per lane, and no single spot may cover all of them. — [The Level Design Book, balance](https://book.leveldesignbook.com/process/combat/balance) [read]
- A chokepoint sits **before** the site. Allow one or two entrances per chokepoint; if two, a defender must see both from one position. Avoid more than two entrances that cannot be seen together. — [World of Level Design, chokepoints](https://www.worldofleveldesign.com/categories/csgo-tutorials/csgo-principles-choke-point-level-design.php) [read]
- Mix distances: long, short, wide, narrow and vertical, so snipers, close fighters and quiet players all have a place. — same page [read]

**Entrances per site**
- Dust II: three pathways in total, each site reachable in two ways from either side, and every entry is a chokepoint. One extra chokepoint on a site would overwhelm five defenders. — [Game Developer](https://gamedeveloper.com/design/analyzing-level-layouts-to-improve-level-design-in-competitive-fps) [read]
- Dust II B has 1 entry when attackers lack mid and 3 when they hold it. Cobblestone has 2 to 3 entries. Inferno B makes an attacker check about 7 common angles. — [Dignitas, 2016](https://dignitas.gg/articles/what-makes-a-map-ct-sided-the-factors-that-define-map-design) [read]
- The 2v2 map Shortdust has one site with four entrances, two for each side. — win.gg guide, now removed [seen]

**The middle**
- VALORANT's Ascent was built as a "traditional three-lane" map and baseline for later maps. — [Riot, Ascent](https://playvalorant.com/en-gb/news/dev/the-birth-of-ascent/) [read]
- Split's first version had one large central tower. It was too strong and pulled fights away from the sites. Riot split it in two, one per site, then cut mid into two halves joined by hallways. — [Riot, Split](https://playvalorant.com/en-us/news/dev/the-creation-of-split) [read]
- A 2026 master's thesis (20 testers) found the team with more kills in mid won most rounds. It names entrance count, sightline readability and the shape of strong positions as the main problem areas. The page gives no numbers. — [SMU Guildhall](https://scholar.smu.edu/guildhall_leveldesign_etds/41) [read, summary only]
- Riot gives each map one clear goal instead of trying to suit every fight. — [Riot, Split](https://playvalorant.com/en-us/news/dev/the-creation-of-split) [read]

**Three-site maps**
- Lotus was designed so teams can change plan mid-round more easily. Three sites are linked by corridors that make rotation quick. Two stone doors near A and C turn 180 degrees in 8 s; a breakable door links A and B. — [Riot, Lotus](https://playvalorant.com/en-us/news/dev/lotus-unearthing-valorant-s-lost-city/) [read]
- Haven has two orbs only, at A Long and C Long. — [VALORANT wiki](https://wiki.playvalorant.com/en-us/Haven) [read]
- Three sites stretch defenders, but connected sites let them rotate faster. Haven is described as favouring attackers. — community guides and [Sportskeeda](https://www.sportskeeda.com/valorant/we-aimed-make-map-high-flexibility-movement-teams-valorant-dev-reveals-goal-behind-creating-new-three-site-map-lotus) [seen]

**Two sites against three sites** [measured] from [map data](https://valorant-api.com/v1/maps) and its minimap pictures

| Walking distance | Two sites (Ascent, Split, Bind, Sunset) | Three sites (Haven, Lotus) |
|---|---|---|
| Extent (long x short side) | 118 to 159 x 111 to 152 m | 121 to 124 x 107 to 111 m |
| Floor area, cover included | 5,400 to 7,100 m² | 5,900 to 6,200 m² |
| Attackers to outer sites | 90 to 143 m | 82 to 85 m |
| Attackers to middle site | none | 53 to 70 m |
| Defenders to outer sites | 43 to 78 m | 40 to 74 m |
| Defenders to middle site | none | 35 to 50 m |
| Between neighbouring sites | 82 to 115 m | 39 to 60 m |
| Between A and C | none | 94 to 128 m |

**Sightlines and widths** [measured], all six maps above, plan view, ignoring cover height
- Longest straight line through a random floor point: median 35 to 42 m, 90th percentile 46 to 56 m, longest on the map 53 to 78 m.
- Lane widths: usually 4 to 5.5 m (median, five maps), wide areas 7 to 9 m, doors and gaps about 2 m.
- Riot later reworked Breeze to "reduce angle complexity, tighten open spaces, and improve rotation times for defenders". — [Patch 12.00](https://playvalorant.com/en-us/news/game-updates/valorant-patch-notes-12-00/) [read]

**Cover**
- High cover: 1.75 m or more. Low cover: 1.0 to 1.25 m. Up to 0.5 m does not count as cover. Less cover is usually better; many tall, wide pieces turn a space into a maze. — [The Level Design Book, cover](https://book.leveldesignbook.com/process/combat/cover) [read]. Those heights come from a third-person game. The project's own table (1.83 / 1.42 to 1.52 / 1.12 m, `docs/02-gunplay-map.md`) fits this game better.
- Source engine minimums: hallway 64 in (1.63 m), door 56 x 112 in (1.42 x 2.84 m), wall height 128 in (3.25 m). — [The Level Design Book, metrics](https://book.leveldesignbook.com/process/blockout/metrics) [read]
- A spot that two or three players cannot cover is frustrating. Keep layouts simple, with few alternative paths to a site and without endless corners to check. — [Dignitas, map tips](https://dignitas.gg/articles/blogs/CSGO/12191/tips-for-designing-and-creating-competitive-maps) [read]
- Riot made one stack of crates on Haven C bulletproof to give attackers a safer plant. — [VALORANT wiki](https://wiki.playvalorant.com/en-us/Haven) [read]. On Split B it swapped a crate for a metal one for the same reason. — [Patch 0.50](https://playvalorant.com/en-us/news/game-updates/valorant-patch-notes-0-50) [read]

### Inferences
- **Per site:** 2 attacker entrances (3 at most, the third through mid) and 1 to 2 defender entrances. One defender must be able to watch 2 entrances from at least one spot, and never all of them.
- **Cover inside a site:** 4 to 6 pieces. One tall solid piece that allows a protected plant, 2 to 3 head-peek pieces, 1 to 2 crouch pieces. Leave at least 1.3 m between pieces. Every hiding spot should be visible from at least two entrances.
- **Our sightlines:** aim for a median of 20 to 25 m, 90% under 32 m and none above 35 m. Our rifle kills with one headshot out to 30 m, and enemies look small on a phone.
- **Lane widths:** 4 to 5 m for main lanes, 2.5 to 3 m for connectors, 1.6 to 2 m for doors on the main route. Five teammates must pass each other, and touch players need more room than mouse players.
- **Mid** should shorten the way to a site, not decide the round alone. Block straight views from mid into both sites at once.

### Gaps
- No source gives exact cover counts or a standard sightline length. The numbers above are measurements and project suggestions.
- Sunset's attacker route could not be measured, so its attacker values are missing from the table.

## 2. What timings do designers aim for?

### Takeaway
On full-size maps, both sides meet 10 to 18 seconds after the start, with defenders 1 to 2 seconds earlier, and running from one site to the other takes 12 to 18 seconds. A small browser map should keep the **order and ratios** and use about 60 to 70% of the time.

### Cited Findings

**Stated by designers**
- Spawn to chokepoint: 10 to 18 s on most official CS:GO maps, timed with the knife out. — [World of Level Design, block-in](https://www.worldofleveldesign.com/categories/csgo-tutorials/csgo-from-top-down-layout-to-bsp-block-in-workflow.php) [read]
- Site to site: 12 to 18 s (one author's own target). — same page [read]
- Defenders should reach the chokepoint slightly first. If **attackers** arrive 1 to 2 s earlier, the map is unbalanced. — same page [read]
- Both teams should arrive at about the same time, with defenders perhaps a few seconds earlier to set up. — [World of Level Design, chokepoints](https://www.worldofleveldesign.com/categories/csgo-tutorials/csgo-principles-choke-point-level-design.php) [read]
- Older forum estimates: defenders reach a site in about 10 s, attackers in about 20 s. — [Mapcore, 2014](https://www.mapcore.org/forums/thread/17880-de-summer-wip/) [seen; the site refused automated reading]
- On Train, a defender reaches one contested angle just over 5 s before the attacker. The author calls Train famous for favouring defenders because of its very short rotations. — [Dignitas, 2016](https://dignitas.gg/articles/what-makes-a-map-ct-sided-the-factors-that-define-map-design) [read]
- Sites far apart make rotations longer and defence harder. — [Dignitas, map tips](https://dignitas.gg/articles/blogs/CSGO/12191/tips-for-designing-and-creating-competitive-maps) [read]
- Acceptable balance: existing maps give each side 45 to 55% of rounds. — same page [read]. Aim for near 50%, and switch sides to soften what remains. — [The Level Design Book, balance](https://book.leveldesignbook.com/process/combat/balance) [read]
- When tuning, first double or halve a value; small changes cannot be felt. — same page [read]
- Build the plain layout first, time the run for both teams, move spawns or chokepoints, and only then add walls and detail. — [World of Level Design, block-in](https://www.worldofleveldesign.com/categories/csgo-tutorials/csgo-from-top-down-layout-to-bsp-block-in-workflow.php) [read]

**VALORANT walking times** [measured] at 6.75 m/s, knife out, to the nearest edge of the plant zone. For rifle speed (5.4 m/s) multiply by 1.25.

| Map | Attackers to site | Defenders to site | Site to site | Both sides can meet after |
|---|---|---|---|---|
| Ascent | A 15.2 s, B 15.3 s | A 8.2, B 6.8 | 16.1 | 8.6 to 11.3 s |
| Split | A 14.7, B 13.3 | A 8.9, B 7.7 | 16.7 | 10.1 to 11.3 |
| Bind | A 16.4, B 21.3 | A 6.5, B 6.3 | 12.1 (no teleporters) | 12.8 to 15.0 |
| Sunset | not measurable | A 11.5, B 6.6 | 17.1 | not measurable |
| Haven | A 12.6, B 10.4, C 12.2 | A 6.0, B 7.4, C 7.8 | A-B 7.2, B-C 5.7, A-C 14.0 | 9.4 to 11.2 |
| Lotus | A 12.4, B 7.9, C 12.6 | A 7.6, B 5.1, C 11.0 | A-B 8.9, B-C 7.9, A-C 18.9 | 8.1 to 12.7 |

In real rounds defenders do not need this time, because the buy phase lets them set up further forward (section 4).

**CS2 straight-line distances** [measured] from the [radar files](https://github.com/SteamDatabase/GameTracking-CS2/tree/master/game/csgo/pak01_dir/resource/overviews) [read]. Seconds at 250 units/s. Real paths are longer.

| Map | Attackers to A / B | Defenders to A / B | A to B |
|---|---|---|---|
| Dust II | 98 m, 15.4 s / 93 m, 14.6 s | 21 m, 3.4 s / 48 m, 7.6 s | 68 m, 10.7 s |
| Mirage | 67 m, 10.6 s / 84 m, 13.2 s | 35 m, 5.5 s / 55 m, 8.7 s | 74 m, 11.7 s |
| Inferno | 91 m, 14.3 s / 76 m, 12.0 s | 45 m, 7.1 s / 55 m, 8.6 s | 72 m, 11.4 s |
| Ancient | 84 m, 13.2 s / 74 m, 11.6 s | 28 m, 4.4 s / 48 m, 7.6 s | 67 m, 10.5 s |
| Cache | 93 m, 14.6 s / 83 m, 13.1 s | 45 m, 7.0 s / 58 m, 9.1 s | 76 m, 11.9 s |
| Vertigo | 55 m, 8.7 s / 55 m, 8.6 s | 39 m, 6.1 s / 33 m, 5.2 s | 63 m, 9.9 s |
| Train | 60 m, 9.4 s / 69 m, 10.8 s | 38 m, 6.1 s / 36 m, 5.7 s | 31 m, 4.9 s |

### Inferences

**Ratios that hold on the measured maps**
- Attackers need about 1.4 to 2.5 times as long as defenders to reach the same site (extremes: 1.15 on Lotus C, 3.4 on Bind B).
- A two-site rotation takes about as long as the attackers' whole run (Ascent, Split). On Bind it is shorter, 0.6 to 0.7 of it.
- With three sites, a move to the neighbouring site takes about half as long as from A to C.

**Proposed targets for our maps** (path length at knife speed 6.35 m/s)

| | Two-site map | Three-site map |
|---|---|---|
| Attackers to chokepoint | 38 to 45 m, 6.0 to 7.1 s | 38 to 45 m, 6.0 to 7.1 s |
| Defenders to the same chokepoint | 1 to 2 s earlier (6 to 13 m shorter) | same |
| Attackers to an outer site | 55 to 65 m, 8.7 to 10.2 s | 60 to 72 m, 9.4 to 11.3 s |
| Attackers to a middle site | none | 45 to 55 m, 7.1 to 8.7 s |
| Defenders to an outer site | 26 to 34 m, 4.1 to 5.4 s | 30 to 42 m, 4.7 to 6.6 s |
| Defenders to a middle site | none | 20 to 28 m, 3.1 to 4.4 s |
| Rotation between neighbours | 45 to 60 m, 7.1 to 9.4 s | 28 to 42 m, 4.4 to 6.6 s |
| Rotation from A to C | none | 65 to 85 m, 10.2 to 13.4 s |

- These fit the 8 to 15 s attack run proposed for this project in `research_notes/Team bomb mode for Duel FPS/bomb_mode_rules.md`. With a 40 s bomb and 7 s defuse, even the longest rotation leaves about 20 s to retake.
- Silent walking (2.3 m/s) is 2.8 times slower than running with the knife. A quiet approach from the chokepoint to the site (15 to 20 m) takes 7 to 9 s, which is affordable.

### Gaps
- Neither Valve nor Riot publishes target times. The designer numbers come from one tutorial author; the rest is measured here.
- PC Gamer's three "Building Crown" articles and its Dust II interview probably hold more detail, but only their introductions could be read.

## 3. How large are the maps, and how do small modes shrink them?

### Takeaway
Full 5v5 maps are about 105 to 160 m across with 5,400 to 7,100 m² of floor. Small modes cut a big map down to one site with blockers, or use a separate map of about 40 to 70 m. For 1v1 to 5v5 on phones, aim for about 60 to 70% of full size and close parts for small teams.

### Cited Findings

**Full maps**
- Playable extent [measured]: Haven 124 x 111 m, Lotus 121 x 107, Split 118 x 111, Sunset 125 x 118, Ascent 132 x 123, Bind 159 x 152. — [map data](https://valorant-api.com/v1/maps)
- Floor area, cover included [measured]: Split 5,390 m², Haven 5,870, Sunset 6,080, Ascent 6,100, Lotus 6,200, Bind 7,110. That is 540 to 710 m² per player in 5v5.
- CS2 radar pictures cover 104 m (Vertigo) to 143 m (Cache) per side, and 182 m for Nuke; most are 114 to 136 m. The playable part is smaller than the picture. — [radar files](https://github.com/SteamDatabase/GameTracking-CS2/tree/master/game/csgo/pak01_dir/resource/overviews) [read, converted]

**Small modes**
- Wingman (2v2): one site, 1:30 rounds, 10 s freeze. Full maps are too large for it, so spawns and buy zones move and blockers limit play to one site. — [Valve wiki, Wingman](https://developer.valvesoftware.com/wiki/Wingman) [seen; the wiki refuses automated reading]
- Shortnuke is about half of Nuke, with only the inside of B. — Valve wiki [seen]
- VALORANT All Random One Site (5v5): one site is active per round, it changes every round, it is shown in the buy phase, and barriers block the unused areas. — [Patch 12.00](https://playvalorant.com/en-us/news/game-updates/valorant-patch-notes-12-00/) [read]
- VALORANT Team Deathmatch uses five small maps of its own. Skirmish uses one map with five different arrangements of obstacles. — [VALORANT wiki, Maps](https://wiki.playvalorant.com/en-us/Maps) [read]
- Size of two of those 5v5 deathmatch maps, between named places only [measured]: District 60 x 39 m with 60 m between spawns; Drift 68 x 64 m with 50 m between spawns. — [map data](https://valorant-api.com/v1/maps)
- Swiftplay is a shortened Unrated, and Spike Rush gives every attacker a spike. — Riot support pages [seen]
- CS2's small Arms Race map Shoots: spawn icons 31 m apart, picture 70 m wide [measured]. — [radar file](https://raw.githubusercontent.com/SteamDatabase/GameTracking-CS2/master/game/csgo/pak01_dir/resource/overviews/ar_shoots.txt) [read]
- 1v1 arenas (multi-1v1 plugin): players must not see each other at spawn, no easy hiding spots, and each position should cover several angles. — [splewis/csgo-multi-1v1](https://raw.githubusercontent.com/splewis/csgo-multi-1v1/master/README.md) [read]

### Inferences

| | Two-site map | Three-site map | Present duel map |
|---|---|---|---|
| Outer size | about 72 x 64 m | about 84 x 74 m | 36 x 24 m |
| Walkable floor | 2,000 to 2,600 m² | 2,700 to 3,500 m² | under 864 m² |
| Floor per player in 5v5 | 200 to 260 m² | 270 to 350 m² | none |

- **1v1 and 2v2:** open one site and close the rest with barriers, leaving about half the floor (1,000 to 1,500 m²). Move both spawns forward so first contact comes after 5 to 6 s. Two people on the full map would spend most of the round searching.
- **3v3:** the full two-site map, or two of the three sites. **4v4 and 5v5:** everything open.
- Build barriers as ordinary solids with a mode flag (for example `openFor: ["1v1","2v2"]`). Collision, bot navigation and the minimap then use the same list, and the map needs only one light bake, as long as barriers are thin and unlit.
- **Light-map budget:** two 2048² pictures at 20 texels per metre cover about 21,000 m² if packed perfectly, and roughly 13,000 m² at 60 to 65%. A 3,000 m² floor plus walls should fit at the low end of the 20 to 40 range in `docs/03-graphics-audio.md`, not at the high end.

### Gaps
- No page states the size of Wingman maps or the time to first contact in 1v1 or 2v2.
- Skirmish map sizes are not in the public data.

## 4. How do spawns work, and how are they kept fair and varied?

### Takeaway
Both games keep each team in one fixed area for the whole half. The variation is **which of about five nearby points** you get. Valve reduced those points in 2024 because lucky spawns changed round timing. Moving the whole starting area between rounds is not standard, so our maps need a design that is fair for every start.

### Cited Findings

**CS**
- Official maps group each team's spawns close together, usually on opposite sides of the map. The number of points limits the team size. Points have a priority; lower numbers are used first. — [Valve wiki, spawn point](https://developer.valvesoftware.com/wiki/Info_player_terrorist) and [CS2 map guide](https://developer.valvesoftware.com/wiki/Creating_a_Classic_Counter-Strike_Map_(CS2)) [seen]
- CS2's spawn object has a priority, an on/off switch and a type. — [SpawnPoint.h](https://raw.githubusercontent.com/SteamDatabase/GameTracking-CS2/master/DumpSource2/schemas/server/SpawnPoint.h) [read]
- 28 February 2024: Valve changed spawn priorities on Anubis, Inferno, Mirage, Nuke, Overpass and Vertigo. Mirage lost at least seven attacker spawns; most competitive maps now have five per team. Players who reconnect get back the point assigned to them that round. The spawn sequence is set when the map begins and saved in round backups. — [Ginx](https://www.ginx.tv/en/cs2-spawn-changes) [read]
- Effect: removing the best Mirage spawn made a rush to A harder; more central defender spawns on Overpass changed both sites' first duels; removing the far-back spawns on Inferno let all attackers start near the exit. — [BLAST](https://blast.tv/article/cs2-update-29th-feb-2024) [read]
- CS2 has separate settings for random spawns: for both teams or one, with an optional distance test, a line-of-sight test (on by default), and a way to limit them to one bomb site. — [CS2 settings dump](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/DumpSource2/convars.txt) [read]
- Retakes starts players within about 256 units (6.5 m) of the site centre. — [Valve wiki, Retakes](https://developer.valvesoftware.com/wiki/CS:GO_Game_Modes/Retakes) [seen]
- Place 12 to 16 spawns per team in a finished community map, 16 units above the floor. — [World of Level Design, block-in](https://www.worldofleveldesign.com/categories/csgo-tutorials/csgo-from-top-down-layout-to-bsp-block-in-workflow.php) [read]. That is for public servers; Valve uses five per team in competitive.

**VALORANT**
- Each team has a spawn area, and barriers limit where it can go during the buy phase. — [VALORANT wiki, Maps](https://wiki.playvalorant.com/en-us/Maps) [read]
- Barriers stand near the chokepoints, not at the spawn. Riot tunes balance by moving them: on Split it moved defender barriers back at B Mid and A Ramps and attacker barriers forward at A Main and B Main, because attackers could not get a foothold. — [Patch 0.50](https://playvalorant.com/en-us/news/game-updates/valorant-patch-notes-0-50) [read]
- Spawn barriers became opaque from the back to prevent abuse. — same notes [read]
- Fracture breaks the usual pattern. Riot asked what happens if attackers can squeeze defenders from both sides, and later added a safer defender rotation. — [Riot, Fracture](https://playvalorant.com/en-us/news/dev/controlled-ruptures-making-valorant-s-fracture/) [read]. Its two attacker areas lie 40 m and 48 m from the defender spawn, on opposite sides, and 57 to 72 m from the sites [measured, straight line]. — [map data](https://valorant-api.com/v1/maps)

### Inferences

**Rules for varied but fair starts**
1. **Within an area:** 8 points per area, at least 1.5 m apart, all under cover. Shuffle them with the round's random number, on the server. The best and worst point must differ by at most 0.8 s (5 m) to any chokepoint. For five players on fixed points, a shuffle is enough.
2. **Between areas:** give each map 2 or 3 start layouts. A layout names the attacker area, defender area, open sites and barriers. Each one must pass all time checks by itself.
3. **Same chances for both teams:** draw the layouts for rounds 1 to 6 at random, then use the same list in the same order for rounds 7 to 12. Both teams then attack from the same places. Announce the layout during the freeze time.
4. **Tie-break:** for round 13 pick a layout with the most even win record, not a random one.
5. **Never repeat** a layout more than twice in a row.

**Three-site map: triangle idea (original).** Place A, B and C so the walking distance between each pair is about equal (55 to 65 m). Any corner can be the attackers' base for a round, and that zone is closed. This is exactly the owner's rule: plant anywhere except the zone they spawned in. Defenders start halfway between the other two zones, about 28 to 32 m from each. This gives three fair start layouts from one map.
- It conflicts with the classic form, where B lies in the middle and is nearest to everyone. Pick one: the triangle gives varied spawns and two open sites per round; the classic form gives three open sites and fixed spawn sides. **The triangle fits the owner's request better.** The target table in section 2 for a "three-site map" describes the classic form; for the triangle use the two-site column.

**Two-site map.** Attackers and defenders keep opposite sides. Give each side 2 or 3 start pockets (left, centre, right). Pair them so the time difference at every chokepoint stays between 0 and 2 s in the defenders' favour.

**Freeze time or barriers.** We have a short freeze and no long buy phase. Either let defenders run (they need the 1 to 2 s head start) or place both teams further forward behind barriers. The second option saves 3 to 4 s of empty running per round and suits 1v1.

**Automatic checks for every layout**
- No spawn point sees an enemy spawn point, or any place an enemy can reach in the first 3 s.
- Path times from each spawn to each chokepoint and site lie inside the target table.
- Every open site has at least 2 separate attacker routes.
- Bots can reach every open site; nobody can leave through a barrier or over it (jump 1.385 m).

### Gaps
- No page says plainly how CS2 picks a player's point each round. Sources describe assigned points and a stored sequence, so "random" is likely but not confirmed.
- VALORANT's number of spawn points per team was not found.

## 5. How are sites and place names marked, and how large is a plant zone?

### Takeaway
Use the letter everywhere: large on walls, on the floor outline, on the minimap and in text. VALORANT plant zones measure about 10 to 23 m per side, with 110 to 290 m² of plantable floor. Ours should be about 8 to 11 m per side.

### Cited Findings

**Size of the plant zone** [measured] from [map data](https://valorant-api.com/v1/maps) minimap pictures

| Map | A | B | C |
|---|---|---|---|
| Haven | 13 x 15 m, 174 m² | 13 x 14 m, 115 m² | 14 x 20 m, 213 m² |
| Lotus | 13 x 16 m, 165 m² | 18 x 11 m, 108 m² | 15 x 13 m, 130 m² |
| Ascent | 12 x 20 m, 208 m² | 18 x 17 m, 290 m² | |
| Split | 23 x 14 m, 234 m² | 10 x 17 m, 137 m² | |
| Bind | 16 x 16 m, 227 m² | 15 x 11 m, 111 m² | |
| Sunset | 14 x 16 m, 207 m² | 20 x 14 m, 161 m² | |

The m² value leaves out cover inside the zone. On the three-site maps the middle site is the smallest.
- In CS the zone has no standard size: the mapper draws a block, and that block is the plantable area. Bots use separate data for plant spots, not the block. — [Valve wiki, bomb target](https://developer.valvesoftware.com/wiki/Func_bomb_target) [seen]

**Marking**
- CS mappers put a large letter graphic on nearby surfaces, because otherwise players only have the A and B on the radar. — [World of Level Design, bomb sites](https://www.worldofleveldesign.com/categories/csgo-tutorials/csgo-sdk-creating-standard-bomb-site-zone.php) [read]
- VALORANT's minimap picture shows the plant zones as yellowish areas on grey floor, with thin white outlines around walls and cover. Spawns have no colour of their own. — [Haven minimap](https://media.valorant-api.com/maps/2bee0dc9-4ffe-519b-1cbd-7fbe763a6047/displayicon.png) [read, viewed]
- Riot names every area with a two-part name: region (A, B, C, Mid, Attacker Side, Defender Side) plus a place, such as Lobby, Main, Link, Tower or Site. Full maps have 17 to 28 names; the small deathmatch maps District and Drift have 13 and 11. — [map data](https://valorant-api.com/v1/maps) [read]
- CS2 has a fixed list of place names shown to players, such as "Bombsite A", "Bombsite B", "Bombsite C", "CT Start", "T Start", "Middle", "Top of Mid", "Connector", "Catwalk", "Side Entrance" and "Back of A". — [CS2 text file](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/game/csgo/pak01_dir/resource/csgo_english.txt) [read]. They come from the navigation data, appear on the radar and are used in radio messages. — [Valve wiki, place names](https://developer.valvesoftware.com/wiki/Place_names) [seen]
- Choose simple names that are easy to say, and use colour to separate areas. — [Riot, map environments](https://playvalorant.com/en-us/news/dev/the-art-of-valorant-map-environments) [read]. Plan names while still drawing the layout. — [The Level Design Book, layout](https://book.leveldesignbook.com/process/layout) [read]
- Each site has its own landmark: Ascent A is the high point with a domed church, B the low point with a drained canal. — [Riot, Ascent](https://playvalorant.com/en-gb/news/dev/the-birth-of-ascent/) [read]. Both Split sites hold a generator that identifies them, one in an old district and one on a new tech campus. — [Riot, Split](https://playvalorant.com/en-us/news/dev/the-creation-of-split) [read]

### Inferences
- **Our plant zone:** 8 to 11 m per side, 60 to 100 m² free. A small zone makes the bomb easy to guard; a large one makes it hard to find and defuse. In 1v1 use the lower end. Store it as one or two flat boxes, like other map data.
- **On the floor:** a painted outline 0.15 m wide plus a letter 2 to 3 m high.
- **On walls:** a letter 1.5 to 2 m high above head height, readable from every entrance, and small arrows ("A <", "B >") at each fork.
- **Closed zone:** grey outline and a crossed letter in the world and on the minimap.
- **Place names:** 14 to 20 for the two-site map and 18 to 24 for the three-site map, each a box with a name. Show the name under the minimap, in the teammate list and in bot messages. Invent our own words ("Kiln", "Loading Bay") beyond the common terms such as A Main and Mid.

### Gaps
- No source gives CS plant zone sizes in units.

## 6. Which themes and readability rules are recommended, and what looks realistic in WebGL?

### Takeaway
Keep the space between ankle and just above head height plain, evenly lit and different in brightness from the players; put detail above and below it. Realism comes mostly from baked light and material variation, which costs a phone very little.

### Cited Findings

**Readability**
- "Clean Zone": most detail stays below about 1 foot (0.3 m) or above 9 feet (2.7 m), so heads stand out. — [Riot, Ascent](https://playvalorant.com/en-gb/news/dev/the-birth-of-ascent/) [read]
- Clarity beats beauty. Avoid very dark colours, above all indoors. Keep materials close in brightness. Light dark corners. Put extra light on plant sites and often-used corners. Keep story detail outside the playable space. — [Riot, map environments](https://playvalorant.com/en-us/news/dev/the-art-of-valorant-map-environments) [read]
- Shapes at corners must be simple, so players know where to aim. The final art must match the test layout exactly. — same page [read]
- Use one theme and colours that contrast strongly with the players. Avoid fog and similar effects: they hide players and cost speed. — [Dignitas, map tips](https://dignitas.gg/articles/blogs/CSGO/12191/tips-for-designing-and-creating-competitive-maps) [read]
- Valve cut back plants on Overpass and Inferno, shrank the windows at Dust II's A site, lit Mirage's market more evenly and added a contrast option that helps most at long range. — [PC Gamer](https://www.pcgamer.com/valve-has-finally-addressed-player-visibility-in-csgo-but-its-not-perfect-yet) [read]
- VALORANT adds a red edge light to enemies and a bluish one to allies, stronger on the upper body and at distance, and brightens far characters. — [Riot, shaders](https://www.riotgames.com/en/news/valorant-shaders-and-gameplay-clarity) [read]

**Light and speed**
- VALORANT's map light is calculated in advance and stored in textures. That allows many lamps and true shadows at low cost. — same page [read]
- It has no moving shadows from players in the playable space, because players on low settings would not see them and lose information. — same page [read]
- Map materials are simplified most, because they fill most of the screen. Target: 6.9 ms per frame, with an integrated graphics chip from 2012 as the minimum. — same page [read]
- Repeated objects are drawn as copies of one mesh to save draw calls. — [Riot, map environments](https://playvalorant.com/en-us/news/dev/the-art-of-valorant-map-environments) [read]
- three.js supports stored light directly through `lightMap`; it uses the first texture layout unless `Texture.channel` is changed. An environment map is recommended for this material type. — [three.js docs](https://threejs.org/docs/pages/MeshStandardMaterial.html) [read]

### Inferences
- **Keep the existing method** (`docs/03-graphics-audio.md`): Blender light bake, probes for characters, at most 150 draw calls. Merge the static map by material. Allow about 6 to 8 materials per map.
- **What makes box shapes look real:** 2 to 4 cm rounded edges on visible corners, dirt and wear where wall meets floor, variation in roughness, pipes, lamps and cables above 2.7 m, skirting and drains below 0.3 m, and one strong light direction per area with coloured bounce light.
- **Collision has only straight boxes and ramps.** Choose themes that are naturally box-shaped. Decorate with slanted or round models above reach, without collision.
- **Two themes that differ from the present warehouse** (suggestions):
  - Two sites: a river-port brickworks in late sun. A = kiln hall (warm brick, orange), B = loading dock (blue-grey concrete, blue).
  - Three sites: a mountain observatory and power station in cool daylight. A = turbine hall (yellow), B = library (green tiles), C = greenhouse (white and teal).
- Do not use red for a site colour if red marks enemies. Never rely on colour alone; always show the letter as well.
- Test: place both character colours in front of every wall at 10, 20 and 30 m, take a picture at phone size, and check that head and wall clearly differ in brightness.

### Gaps
- No source gives a required contrast value between player and background.
- Phone frame rate depends on real devices and was not tested here. See `mobile_touch_and_performance.md`.

## 7. What rules apply to copying map layouts?

### Takeaway
General ideas (lanes, sites A and B, mid, chokepoints) are free to use. A specific arrangement and look may be protected, and no ruling on a copied shooter map was found. Draw both layouts from the numbers above and never from a radar picture. This is general information, not legal advice.

### Cited Findings
- *Tetris v. Xio* (US, 2012): rules and function are free, but the look of a game can be protected. The court rejected the claim that copying the visuals was unavoidable. — [Loeb](https://www.loeb.com/articles-ipentertainmentcaselawupdates-20120606-tetrisholdingllcvxiointeractiveinc), [case text](https://docs.justia.com/cases/federal/district-courts/new-jersey/njdce/3:2009cv06115/235418/61) [seen]
- *Spry Fox v. Lolapps* (US, 2012): genre conventions and a purely functional grid were not protected, but a similar order of objects combined with a similar setting could be. The court looked at what is similar, not at what differs; a new visual style did not end the claim. The case was settled. — [Wikipedia](https://en.wikipedia.org/wiki/Spry_Fox,_LLC_v._Lolapps,_Inc.) [read]
- A dispute between two Fortnite map makers over layout, item placement and timing was at an early stage without a ruling when the article was written. Even a weak claim can cost hundreds of thousands of dollars to defend. — [Legal 500](https://www.legal500.com/intelligence/united-states/intellectual-property/can-someone-really-copyright-a-red-vs-blue-map-in-fortnite) [read]
- A legal guide lists map design among the elements that can be protected as expression. — [Clifford Chance](https://www.cliffordchance.com/content/dam/cliffordchance/briefings/2021/10/level-up-a-legal-guide-to-the-video-gaming-industry-chapter-1.pdf) [seen]

### Inferences
- **Free to use:** two or three lanes, letters A, B and C, mid, connectors, timings, sizes, common words such as Main, Mid, Site and Link.
- **Avoid:** tracing or rebuilding an existing map, recognisable landmarks or combinations of them, map names, textures, models, sounds, radar pictures, and place names tied to one map.
- **Practical steps:** start from the target table and an empty grid; keep dated sketches; have someone who knows both games look at the plan and ask "which map is this?"; if there is a quick answer, change the arrangement and not just the look.
- Renaming, mirroring or restyling a copied layout does not make it original. *Spry Fox* points that way.

### Gaps
- No court decision about a copied shooter map layout was found, and Malaysian law was not researched.

