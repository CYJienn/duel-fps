# Bomb (plant/defuse) mode rules: CS2, CS:GO and VALORANT

State of knowledge: 29 December 2026. Facts about rules only; no names, sounds, maps or assets are to be copied.

**How to read the labels**

| Label | Meaning |
|---|---|
| [file] | Read directly in Valve's own shipped CS2 config/data, mirrored by SteamDatabase on GitHub. Repo last updated 17 Dec 2026. Strongest evidence |
| [Valve] | Read in an official Steam announcement or release note |
| [Riot] | Read on playvalorant.com or support.riotgames.com |
| [wiki] | Read on wiki.playvalorant.com. It sits on Riot's domain, but its own pages say it is not owned by Riot. Treat as a well-kept community wiki |
| [CS1.6] | Read in ReGameDLL_CS, an open-source rebuild of the Counter-Strike 1.6 game code. Shows the original logic. **Not proof of what CS2 does today** |
| [site] | Read on a third-party site |
| [seen] | Seen only in a search result summary; the page itself refused automated reading. Weakest |
| [start] | A starting value proposed for this project, not a sourced fact |

Unit conversion used: 1 Source unit = 0.0254 m (project rule).

Terms: "attackers" plant, "defenders" defuse. 1 tick = 1/60 s in our server.

---

## 1. Exact timers in both games, including short modes

### Takeaway
CS2: plant 3.2 s, bomb 40 s, defuse 10 s (5 s with kit). VALORANT: plant 4 s, spike 45 s, defuse 7 s with a saved checkpoint at 3.5 s. Short modes cut the round to 75 to 90 s but leave the bomb timer alone.

### Cited Findings

**Master table**

| | CS2 Competitive | CS2 Wingman (2v2) | CS2 Casual | VALORANT Unrated / Competitive | VALORANT Swiftplay | VALORANT Spike Rush |
|---|---|---|---|---|---|---|
| Team size | 5v5 | 2v2 | up to 10 bots/players filled | 5v5 | 5v5 | 5v5 |
| Freeze / buy phase | 15 s; matchmaking override 20 s | 10 s | 5 s | 30 s; 45 s at start of each half and decider | not stated | 20 s |
| Buy window | 20 s | 20 s | 45 s | buy phase only | not stated | no shop |
| Round time before plant | 1.92 min = **115 s** | 1.5 min = **90 s** | 2.25 min = 135 s | **100 s** | not stated | **80 s** |
| Bomb timer | 40 s (default, not overridden) | 40 s | 40 s | **45 s** | not stated | not stated |
| Post-round delay | 7 s (default) | 7 s (default) | 10 s (for replay) | **7 s** | not stated | not stated |
| Max rounds | 24 | 16 | 15 | 24 + overtime | 9 | 7 |
| Rounds to win | 13 | 9 | 8 | 13 | 5 | 4 |
| Sides switch after | 12 | 8 | never (halftime off) | 12 | 4 | 3 |
| Tie | see overtime below | draw at 8-8 | not possible | decider or win-by-2 | sudden death | 7th round |

Sources for the table:
- CS2 Competitive: `mp_freezetime 15`, `mp_buytime 20`, `mp_roundtime_defuse 1.92`, `mp_maxrounds 24`, `mp_halftime 1`, `mp_match_can_clinch 1` — [gamemode_competitive.cfg](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/game/csgo/cfg/gamemode_competitive.cfg) [file]
- Matchmaking override, run after the file above: `mp_freezetime 20`, `mp_overtime_enable 1`, `mp_overtime_limit 1` — [gamemode_competitive_tmm.cfg](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/game/csgo/cfg/gamemode_competitive_tmm.cfg) [file]
- Wingman: `mp_freezetime 10`, `mp_buytime 20`, `mp_roundtime_defuse 1.5`, `mp_maxrounds 16`, `mp_halftime 1` — [gamemode_competitive2v2.cfg](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/game/csgo/cfg/gamemode_competitive2v2.cfg) [file]
- Casual: `mp_freezetime 5`, `mp_roundtime_defuse 2.25`, `mp_maxrounds 15`, `mp_halftime 0`, `mp_round_restart_delay 10`. Valve's comment in the file: typical casual defuse rounds really last 90 to 100 s — [gamemode_casual.cfg](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/game/csgo/cfg/gamemode_casual.cfg) [file]
- Defaults used when a mode does not set them: `mp_c4timer 40` (minimum 10), `mp_round_restart_delay 7`, `mp_halftime_duration 15`, `mp_min_halftime_duration 8.5`, `mp_overtime_enable false`, `mp_overtime_maxrounds 6`, `mp_overtime_startmoney 10000` — [convars.txt](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/DumpSource2/convars.txt) [file]
- VALORANT Unrated: buy 30 s, 45 s for the first of each half and the decider; round 100 s; timer resets to 45 s on plant; post-round 7 s; first to 13; switch after 12 — [Unrated](https://wiki.playvalorant.com/en-us/Unrated) [wiki]
- Swiftplay: first to 5, 4-round halves, sudden-death overtime, about 15 min, one spike carrier — [Patch 5.12](https://playvalorant.com/en-us/news/game-updates/valorant-patch-notes-5-12/) [Riot, Dec 2022]; still first to 5 / best of 9 — [Swiftplay](https://wiki.playvalorant.com/en-us/Swiftplay) [wiki]
- Spike Rush: first to 4 (best of 7), switch after 3, pre-round 20 s, round 80 s, 8 to 12 min — [Spike Rush](https://wiki.playvalorant.com/en-us/Spike_Rush) [wiki]. Riot's own support page says "best of 7" and switching every 3 rounds, but also says 7 round wins, which contradicts itself — [Riot support](https://support.riotgames.com/en-us/valorant/gameplay/valorant-game-mode-spike-rush) [Riot]

**Plant and defuse**

| | CS2 | CS 1.6 (origin) | VALORANT |
|---|---|---|---|
| Plant | 3.2 s | 3.0 s | 4 s |
| Defuse | 10 s | 10 s | 7 s |
| Defuse with kit | 5 s | 5 s | no kits |
| Checkpoint | none, progress is lost | none | 3.5 s is saved |

- CS2 plant 3.2 s, defuse 10 s / 5 s, kit costs $400 — [Mythras bomb guide, 12 Sep 2026](https://gamertagmythras.com/blog/counter-strike-2/cs2-bomb-timer-defuse-blast-guide) [site]. A second site gives 3.2 s in one place and about 3.5 s in another, and measures the defuse as 10 s plus one tick — [GameRiv](https://gameriv.com/how-long-does-it-take-to-plant-and-defuse-c4-in-counter-strike-2/) [site]
- CS 1.6 constants: `C4_ARMING_ON_TIME = 3.0`, defuse 10.0 / 5.0 — [weapons.h](https://github.com/rehlds/ReGameDLL_CS/blob/master/regamedll/dlls/weapons.h), [ggrenade.cpp](https://github.com/rehlds/ReGameDLL_CS/blob/master/regamedll/dlls/ggrenade.cpp) [CS1.6]
- VALORANT: plant 4 s, defuse 7 s, saved at 3.5 s, detonation 45 s — [Spike](https://wiki.playvalorant.com/en-us/Spike) [wiki]; same four numbers — [Mobalytics](https://mobalytics.gg/blog/valorant/valorant-spike-guide/) [seen]. One old article says 7.5 s; it is the outlier — [Dot Esports](https://dotesports.com/valorant/news/the-spike-bomb-in-valorant-takes-45-seconds-to-detonate-and-7-5-seconds-to-defuse) [seen]

**Overtime**
- CS2: 24 rounds in regulation with a 6-round overtime on a tie, for Premier, Competitive and Majors — [Valve, 31 Aug 2023](https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/5141476355659151610) [Valve]. The matchmaking file limits it to one overtime — [tmm cfg](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/game/csgo/cfg/gamemode_competitive_tmm.cfg) [file]
- CS2 Wingman: the file never enables overtime and the default is off, so 8-8 is a draw — [2v2 cfg](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/game/csgo/cfg/gamemode_competitive2v2.cfg), [convars](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/DumpSource2/convars.txt) [file]. One guide claims a 3-round-half overtime instead [seen]; the file contradicts it
- VALORANT Competitive: at 12-12, pairs of rounds (one attack, one defence), win both to win, 5,000 credits each round, draw votes need 6, then 3, then 1 yes votes — [Competitive](https://wiki.playvalorant.com/en-us/Competitive) [wiki]
- VALORANT Unrated: at 12-12, **one** decider round, both teams keep their second-half sides, 5,000 credits each — [Unrated](https://wiki.playvalorant.com/en-us/Unrated) [wiki]

**Older or special short formats**
- CS:GO "Short" competitive (Sep 2021): 16 rounds maximum instead of 30 — [Operation Riptide](https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/3936699406864557938) [Valve]; first to 9, about 25 min [seen, [PC Gamer](https://www.pcgamer.com/big-csgo-update-adds-shorter-matches-riot-shield-and-fixes-dust-2s-biggest-problem/)]. In CS2 the short config file is empty except a comment — [short cfg](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/game/csgo/cfg/gamemode_competitive_short.cfg) [file]
- Demolition (legacy CS:GO small-map bomb mode, config still shipped): freeze 6 s, round 1.25 min = 75 s, 10 rounds max, **no money, no buying**, everybody gets a kit and armour — [gamemode_demolition.cfg](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/game/csgo/cfg/gamemode_demolition.cfg) [file]
- CS2 Retakes (official since 22 Oct 2025): 4v3, the round **starts with the bomb already planted** — [Valve](https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1814309641424631) [Valve]; freeze 5 s, restart delay 3 s — [retake cfg](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/game/csgo/cfg/gamemode_retakecasual.cfg) [file]. The file was last changed on 17 Nov 2026, so these are the values after Valve shortened both on 5 Nov 2026 — [Valve](https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1848557880481353) [Valve]

### Inferences
- Freeze time in the big modes exists for shopping. With no shop, 5 s is enough: Casual uses 5 s, Demolition 6 s, and VALORANT Skirmish 3 s after a 15 s first round.
- Bomb time to defuse time ratio: CS2 without kit 40:10, with kit 40:5, VALORANT 45:7. Keep ours between those.

### Gaps
- CS2's plant time is not in any public config or data file. 3.2 s comes from third-party sites only.
- The mode definitions also call `gamemode_competitive_server.cfg` and `gamemode_competitive2v2_server.cfg`, which are not in the public mirror. Official servers may override a value there.
- No page states a different plant, defuse or spike time for Swiftplay or Spike Rush. No evidence that they differ, no proof that they do not.

---

## 2. Win conditions and edge cases

### Takeaway
Check the bomb result first, then elimination, then the clock. A planted bomb removes the clock and removes the defenders' elimination win. A tie between defuse and explosion goes to the defuser.

### Cited Findings

**Normal conditions (both games agree)**
- Attackers win by eliminating all defenders or by detonation. Defenders win by eliminating all attackers **before** a plant, by the clock running out before a plant, or by defusing. After a plant, killing every attacker is not enough — [Unrated](https://wiki.playvalorant.com/en-us/Unrated) [wiki]; same for CS2 — [GamerTweak](https://gamertweak.com/cs2-bomb-timer-guide-defusing-and-playing-the-clock/) [site]
- CS 1.6 check order: bomb exploded or defused first, elimination second — [multiplay_gamerules.cpp](https://github.com/rehlds/ReGameDLL_CS/blob/master/regamedll/dlls/multiplay_gamerules.cpp) [CS1.6]

**Edge cases**

| Situation | What the games do | Source |
|---|---|---|
| All attackers dead after plant | Round continues; defenders must still defuse | [wiki](https://wiki.playvalorant.com/en-us/Unrated), [CS1.6](https://github.com/rehlds/ReGameDLL_CS/blob/master/regamedll/dlls/multiplay_gamerules.cpp) |
| Last defender dies while bomb ticks | Attackers win at once, no wait for the explosion | [CS1.6](https://github.com/rehlds/ReGameDLL_CS/blob/master/regamedll/dlls/multiplay_gamerules.cpp), [GamerTweak](https://gamertweak.com/cs2-bomb-timer-guide-defusing-and-playing-the-clock/) [site] |
| Clock hits 0, no plant | Defenders win | [wiki](https://wiki.playvalorant.com/en-us/Unrated), [CS1.6](https://github.com/rehlds/ReGameDLL_CS/blob/master/regamedll/dlls/multiplay_gamerules.cpp) |
| Clock hits 0 **while planting** | Defenders win. CS 1.6 only asks "is a bomb planted?". In VALORANT a plant finished in the post-round phase gives credits but does not win the round | [CS1.6](https://github.com/rehlds/ReGameDLL_CS/blob/master/regamedll/dlls/multiplay_gamerules.cpp), [wiki](https://wiki.playvalorant.com/en-us/Unrated) |
| Clock hits 0 after plant | Ignored. The bomb timer replaces the round clock | [wiki](https://wiki.playvalorant.com/en-us/Unrated), [GamerTweak](https://gamertweak.com/cs2-bomb-timer-guide-defusing-and-playing-the-clock/) [site] |
| Defuse and explosion on the same instant | **Counts as defused.** CS:GO rule since 21 May 2018; bomb logic runs every tick near the end | [SteamDB copy of the notes](https://steamdb.info/patchnotes/2793841) [seen], [MSPoweruser](https://mspoweruser.com/latest-csgo-patch-tweaks-hitboxes-and-bombs) [seen], [Mythras: no later reversal](https://gamertagmythras.com/blog/counter-strike-2/cs2-bomb-timer-defuse-blast-guide) [site] |
| Defuser dies on the same instant as the defuse completes | Reported CS2 **bug**: both teams were given the round | [Dot Esports](https://dotesports.com/counter-strike/news/this-bizarre-cs2-bug-forbid-players-from-finishing-the-round) [seen] |
| Everybody dead at the same check, no plant | CS 1.6 code gives it to the attackers: the defender win needs at least one living defender, the attacker win only needs zero living defenders. In practice deaths are processed one at a time, so the first death usually decides | [CS1.6](https://github.com/rehlds/ReGameDLL_CS/blob/master/regamedll/dlls/multiplay_gamerules.cpp) |
| Bomb carrier dies or disconnects | Bomb drops where they were | Death: [player.cpp](https://github.com/rehlds/ReGameDLL_CS/blob/master/regamedll/dlls/player.cpp); disconnect: [multiplay_gamerules.cpp](https://github.com/rehlds/ReGameDLL_CS/blob/master/regamedll/dlls/multiplay_gamerules.cpp) [CS1.6] |
| Bomb still ticking when half or match ends | Must not explode in the break (fixed in CS2 14 Oct 2025) | [Valve](https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1813674388884503) |
| Death by own bomb | CS2 counts it as a death since 1 Oct 2025. VALORANT does not count it | [Valve](https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1811772772457461), [wiki](https://wiki.playvalorant.com/en-us/Spike) |
| Team kill | -$300 in CS2; idle, team-killing and team-damaging players are auto-kicked by default | [cfg](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/game/csgo/cfg/gamemode_competitive.cfg), [convars](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/DumpSource2/convars.txt) [file] |

**Missing players**
- CS2 Competitive and Wingman pay a short-handed bonus of $1,000 (`cash_team_bonus_shorthanded`) — [2v2 cfg](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/game/csgo/cfg/gamemode_competitive2v2.cfg) [file]
- VALORANT gives the short team extra credits (800 after a win, 500 to 700 after a loss, per missing player) and an ultimate orb each buy phase, plus a remake vote in round 2 if somebody never connected — [Unrated](https://wiki.playvalorant.com/en-us/Unrated) [wiki]
- CS2 offline modes fill with bots: 10 for Competitive, 4 for Wingman — [offline cfg](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/game/csgo/cfg/gamemode_competitive2v2_offline.cfg) [file]

**A useful time saver**
- CS2 Retakes (5 Nov 2026): the defuse **finishes instantly** when enough time remains and nothing can stop it — [Valve](https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1848557880481353) [Valve]. Community servers did this earlier with a plugin — [cs2-instadefuse](https://awesome.ecosyste.ms/projects/github.com%2FB3none%2Fcs2-instadefuse) [seen]

### Inferences
Suggested order for one server tick (an implementation of the rules above; the exact order is our choice):

```
1. move players, resolve shots, apply all damage of this tick together
2. finish plant    if planting valid and now >= plantEndsAt and plantEndsAt <= roundEndsAt
3. finish defuse   if defuser was alive at the START of the tick and now >= defuseEndsAt
4. explode         if planted and not defused and now >= explodesAt
5. decide, first match wins, then stop:
     defused                              -> defenders
     exploded                             -> attackers
     no living defender                   -> attackers   (also covers "all dead")
     no living attacker and not planted   -> defenders
     now >= roundEndsAt and not planted   -> defenders
6. once decided, ignore every later event of the round
```

- Step 3 before step 4 gives the defuse the tie. Step 3 uses "alive at the start of the tick", so there is one clear answer and never two winners.
- Compare stored end times (`defuseEndsAt <= explodesAt`), not frame counts, so a late tick cannot change the result.
- "All dead, no plant" matters more for us than for CS, because lag compensation makes true same-tick trades common in 1v1. Two defensible answers: attackers (matches the CS 1.6 code) or defenders ("the plant never happened"). Recommend attackers for the precedent, behind one config constant.
- **Rules of the current duel that must be off in bomb mode** (from `docs/02-gunplay-map.md`): revealing both positions at 45 s, highest health wins at 60 s, replaying a tied round, and swapping spawns every round.
- When a human leaves, let a bot take over the same body with its health, position and bomb. The returning player gets it back next round. This avoids 1v2 rounds, and nobody needs compensation.

### Gaps
- No official statement on "everybody dies at once" for CS2 or VALORANT.
- The 2018 wording was not read on Valve's own blog, only through copies. The CS2 file of localised texts still contains round results for "Bomb defused" and "Round Draw", but does not say when a draw is given.

---

## 3. Carrying, planting and defusing

### Takeaway
One bomb, visible to attackers at all times and to defenders only when they see it. Planting and defusing both need solid ground, a held key and a fixed player. Taking damage never cancels either.

### Cited Findings

**Who gets it**
- CS 1.6: the game walks through the attackers in turn, one per round, and prefers humans over bots when that option is on — [GiveC4 in multiplay_gamerules.cpp](https://github.com/rehlds/ReGameDLL_CS/blob/master/regamedll/dlls/multiplay_gamerules.cpp) [CS1.6]
- CS2 bot settings, competitive and Wingman: `bot_defer_to_human_goals 1` (bots do not do the objective when a human is on the team) and `bot_defer_to_human_items 1` (bots do not get the bomb when a human is on the team). Casual uses 0 and 1 — [cfg](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/game/csgo/cfg/gamemode_competitive.cfg), [convars](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/DumpSource2/convars.txt) [file]
- VALORANT standard: the spike lies on the ground in front of the attackers' spawn; anyone picks it up — [Unrated](https://wiki.playvalorant.com/en-us/Unrated) [wiki]. Some guides say a random attacker receives it [seen]; the wiki wording is more specific
- VALORANT Spike Rush and All Random One Site: every attacker has a spike — [Spike Rush](https://wiki.playvalorant.com/en-us/Spike_Rush), [AROS](https://wiki.playvalorant.com/en-us/All_Random_One_Site) [wiki]

**Dropping and picking up**
- Only attackers can pick it up. CS2 default `mp_anyone_can_pickup_c4 false` — [convars](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/DumpSource2/convars.txt) [file]; VALORANT the same, by running over it or pressing a key — [Spike](https://wiki.playvalorant.com/en-us/Spike) [wiki]
- It drops on death (`mp_death_drop_c4 true`), and an inactive carrier drops it automatically: CS2 has the message "I dropped the bomb." for that case — [convars](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/DumpSource2/convars.txt), [text file](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/game/csgo/pak01_dir/resource/csgo_english.txt) [file]
- The bomb in hand does not slow the carrier: maximum speed 250, the same as the knife — [weapons.vdata](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/game/csgo/pak01_dir/scripts/weapons.vdata) [file]
- Real bugs to expect: bomb stuck on geometry, thrown out of reach, falling through the ground. Valve still fixes these in 2026, and CS2 stores a "last valid position" for the held and for the dropped bomb — [Valve 23 Nov 2026](https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1849827110444052), [CC4.h](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/DumpSource2/schemas/server/CC4.h) [file]

**What each team is told**

| Event | Attackers | Defenders | Source |
|---|---|---|---|
| Dropped (CS) | Name of the dropper and a map marker, living attackers only | nothing | [player.cpp](https://github.com/rehlds/ReGameDLL_CS/blob/master/regamedll/dlls/player.cpp) [CS1.6] |
| Dropped (VALORANT) | Always on their minimap | Marker only while in their sight; but when a **carrier dies**, an announcer tells **both** teams that it dropped and where | [Spike](https://wiki.playvalorant.com/en-us/Spike) [wiki] |
| Picked up (CS) | Name of the new carrier | nothing | [weapons.cpp](https://github.com/rehlds/ReGameDLL_CS/blob/master/regamedll/dlls/weapons.cpp) [CS1.6] |
| Plant started | Sound to nearby players in both games | same sound | [Spike](https://wiki.playvalorant.com/en-us/Spike) [wiki] |
| Planted | Everybody is told and the countdown starts | same | [Spike](https://wiki.playvalorant.com/en-us/Spike) [wiki], [wpn_c4.cpp](https://github.com/rehlds/ReGameDLL_CS/blob/master/regamedll/dlls/wpn_shared/wpn_c4.cpp) [CS1.6] |
| Site letter | known | CS2 has a hint "Find the planted bomb!" for defenders, so the letter is **not** given to them. The plant event itself does carry the site | [text file](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/game/csgo/pak01_dir/resource/csgo_english.txt), [events](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/game/csgo/pak01_dir/resource/mod.gameevents) [file] |

- CS2 gives both the held and the planted bomb a "spotted" state, the same kind of record used for spotted players on the radar — [CPlantedC4.h](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/DumpSource2/schemas/server/CPlantedC4.h) [file]

**Planting**

| Question | CS | VALORANT |
|---|---|---|
| Where | Inside a site only. Messages: "C4 must be planted at a bomb site" | Inside the outlined site only (tightened in v11.10) |
| On the ground | Required: "You must be standing on the ground". Standing on a teammate was a bug, fixed 14 Nov 2025 | not stated |
| Moving | Player is frozen. CS2 also forces a crouch | Rooted, may turn the body to choose the spot |
| Cancel | Release the key, change weapon, leave the zone or leave the ground. After a cancel CS 1.6 waits 1.0 to 1.5 s before a new try | Any time |
| Damage | Does not cancel (no such check in the code) | not mentioned as a cancel reason |
| Shooting | No. The bomb is the active item | No |
| Progress on cancel | Lost | Lost (no plant checkpoint is described) |

Sources: [wpn_c4.cpp](https://github.com/rehlds/ReGameDLL_CS/blob/master/regamedll/dlls/wpn_shared/wpn_c4.cpp) [CS1.6]; [text file](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/game/csgo/pak01_dir/resource/csgo_english.txt) [file]; [Valve 14 Nov 2025](https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1816307528930061); [Mythras, crouch](https://gamertagmythras.com/blog/counter-strike-2/cs2-bomb-timer-defuse-blast-guide) [site]; [Spike](https://wiki.playvalorant.com/en-us/Spike) [wiki]

**Defusing**

| Question | CS | VALORANT |
|---|---|---|
| Who | Defenders only | Defenders only |
| How | Hold the use key while aiming at the bomb, on the ground | Hold; rooted, may turn the body |
| Stops when | Key released, off the ground, or looking too far away. CS2 also stops a "spinning" defuser | Cancelled, or line of sight lost (a defuse that continued out of sight was fixed in v6.10) |
| Progress on stop | **Reset to 0** | Below 3.5 s reset to 0; at 3.5 s or more, resumes at 3.5 s |
| Several defusers | **One at a time.** CS2 message: "The bomb is already being defused". The game stores a single defuser | One spike, one progress value; teammates' work does not add up [no source found, see gaps] |
| Gun during defuse | Lowered, no scope, first shot 150 ms after stopping (since 14 Oct 2025) | not stated |
| Heard by enemies | Yes, a start sound. Fakes are part of the game | Yes. Bomb lights turn red and the casing rises; the sound pitch changes from the checkpoint |

Sources: [ggrenade.cpp](https://github.com/rehlds/ReGameDLL_CS/blob/master/regamedll/dlls/ggrenade.cpp) [CS1.6]; [text file](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/game/csgo/pak01_dir/resource/csgo_english.txt), [CPlantedC4.h](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/DumpSource2/schemas/server/CPlantedC4.h) [file]; [Valve 14 Oct 2025](https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1813674388884503); [Valve 8 Nov 2023, spinning](https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/5302486387996463019); [GamerTweak, reset](https://gamertweak.com/cs2-bomb-timer-guide-defusing-and-playing-the-clock/) [site]; [Spike](https://wiki.playvalorant.com/en-us/Spike) [wiki]

- Client prediction: CS2 has a setting named `cl_predict_bomb_defusal`, so Valve predicts the defuse locally — [convars](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/DumpSource2/convars.txt) [file]
- Kits: `mp_defuser_allocation` 0 none, 1 random, 2 everyone. Casual and Demolition give everyone a kit — [convars](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/DumpSource2/convars.txt), [casual cfg](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/game/csgo/cfg/gamemode_casual.cfg) [file]

**State and events a server needs** (CS2's own list, useful as a checklist; use our own names)
- Events: plant started, plant aborted, planted, defuse started (with kit yes/no), defuse aborted, defused, exploded, dropped, picked up, beep — [mod.gameevents](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/game/csgo/pak01_dir/resource/mod.gameevents) [file]
- Planted bomb: explode time, site, timer length, being defused, defuse length, defuse end time, who defuses, exploded, defused — [CPlantedC4.h](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/DumpSource2/schemas/server/CPlantedC4.h) [file]

### Inferences
- The project rule "the server decides" extends to the bomb. The server must not send the bomb position to defenders unless one of them can see it, or a modified client shows it. The same applies to the enemy dots on the new minimap.
- Recommended for us: give the bomb to a human attacker in turn, never to a bot while a human attacker is alive. Bots should drop it to a human at spawn.
- Recommended pickup radius about 1 m, 0.5 s block for the player who just dropped it [start].
- Tell both teams "planted" plus the site letter. This departs from CS2 but suits casual friends and a small map; the first beeps give it away anyway.
- A defuse range of about 1.5 m with the bomb within about 35 degrees of the view centre is a workable reading of "look at the bomb" [start].

### Gaps
- Exact CS2 defuse distance and view angle: not found.
- Whether another defender can continue a VALORANT half defuse: the wiki implies it ("if someone has already set the defuse progress to halfway") but does not state it.
- CS2's current behaviour for telling defenders about a dropped bomb was not confirmed; the table row is from CS 1.6.

---

## 4. Explosion and beeps

### Takeaway
CS2 replaced its explosion in July 2026: a shockwave now flows around corners and is stopped by walls. In a mode without money the explosion hardly affects play, so a simple version is enough.

### Cited Findings

**CS2 since 8 July 2026**
- Damage reach was redesigned on all official bomb maps — [Valve notes 8 Jul 2026](https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1836506165581827) [Valve]
- A wave flows from the site through the map. Too close is still death; it weakens around corners and does not pass through walls. The health bar flashes a preview of the damage — [Valve post](https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1836506165581825) [Valve]
- 9 July: the map-wide minimum of 1 damage was removed — [Valve](https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1836506165584645) [Valve]. 20 July: the preview appears once the bomb is audible; smoke and fire react to the blast — [Valve](https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1838407329267700) [Valve]
- Values are pre-computed and stored in each map; exact numbers are not published — [Mythras](https://gamertagmythras.com/blog/counter-strike-2/cs2-bomb-timer-defuse-blast-guide) [site]

**CS:GO and CS2 before July 2026 (old model)**
- 500 maximum damage, radius 1750 units (44.5 m), through walls. 400 on Nuke and Vertigo, 620 on Inferno. A full-health player survived beyond 788 units (20.0 m) with armour and 1046 units (26.6 m) without — [Mythras](https://gamertagmythras.com/blog/counter-strike-2/cs2-bomb-timer-defuse-blast-guide) [site]; 500 and 1750 also in [bo3.gg](https://bo3.gg/wiki/c4-explosive-t) [seen]
- The strength was a per-map setting: in January 2014 Valve raised one map "to 500 from 400" — [Valve](https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/920159973035507706) [Valve]

**VALORANT**
- A black sphere expands quickly and instantly kills any player it touches, either team. Maximum radius "about the same as the player's audio range"; no number given — [Spike](https://wiki.playvalorant.com/en-us/Spike) [wiki]

**Beeps**

| | Rhythm | Source |
|---|---|---|
| CS 1.6 | One beep every 1.4 s all the way. Five different sounds, each carrying further than the one before. For a 40 s timer the changes come at 0, 10, 19, 27.1 and 34.4 s | [ggrenade.cpp](https://github.com/rehlds/ReGameDLL_CS/blob/master/regamedll/dlls/ggrenade.cpp) [CS1.6], times calculated |
| CS:GO, CS2 | Beeps get steadily faster [seen]. A separate sound marks the **last 10 seconds**, when a defuse without a kit is no longer possible | [Steam thread](https://steamcommunity.com/app/730/discussions/0/361798516961590168) [seen]; [Valve 17 Oct 2023](https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/5218041989037110376) [Valve] |
| VALORANT | Speeds up in steps: double beeps from 20 s left, triple beeps from 10 s left, and a white sphere closes on the spike from 7 s left (too late for a full defuse) | [Spike](https://wiki.playvalorant.com/en-us/Spike) [wiki]; the same three phases at 0-25, 25-35, 35-45 s in 2020 — [Dignitas](https://dignitas.gg/articles/escape-with-style-valorant-spike-detonation-range) [site] |

### Inferences
- The old CS curve is a bell shape: `damage = 500 * exp(-d² / (2σ²))` with `σ = radius / 3`, halved by armour. I checked it against the published survival distances: it gives 1047 and 790 units against 1046 and 788. Good enough to reuse as a formula.
- Do not reuse the CS distances. On our 36 x 24 m arena, 26.6 m kills nearly everybody.
- Starting point for us [start]: 100% lethal within 8 m, bell curve with `radius = 20 m` beyond, no damage without a clear path (ray from the bomb at 1 m height to the player's chest). The blast wave spreads over about 0.4 s for looks; the round is already decided at `explodesAt`.
- **Without an economy nobody saves a weapon, so surviving the blast has no value next round.** It only affects statistics and looks. Spend little time here. Count bomb deaths separately, not as an enemy kill.
- Beep rhythm for our own sound [start]: `interval = 0.15 + 0.85 * (timeLeft / bombTime)` seconds. This gives about 89 beeps in 40 s, from one per second to more than six per second. Change the tone when `timeLeft < defuseTime`, so the sound carries information, as both games do.
- Clients can schedule every beep from one number (`explodesAt`), so no beep messages are needed.

### Gaps
- New CS2 blast numbers and the wave speed are not public.
- No radius in metres for the VALORANT spike.

---

## 5. Side switching, and what to do at 6-6

### Takeaway
Play one 13th round as a decider, keeping the second-half sides. Spike Rush, Swiftplay and Unrated all use a single decider (Unrated states that the sides stay); long overtime belongs to ranked play.

### Cited Findings

| Format | Switch after | Score at the tie | What happens |
|---|---|---|---|
| VALORANT Spike Rush | 3 | 3-3 | 7th and last round decides (first to 4) |
| VALORANT Swiftplay | 4 | 4-4 | One sudden-death round (first to 5) |
| VALORANT Unrated | 12 | 12-12 | One round. **Sides stay as in the second half**, 5,000 credits each, 45 s buy phase |
| VALORANT Competitive | 12 | 12-12 | Win by two, pairs of rounds, optional draw vote |
| CS2 Premier / Competitive | 12 | 12-12 | 6 more rounds, one overtime only |
| CS2 Wingman | 8 | 8-8 | Draw |
| **Ours** | **6** | **6-6** | see below |

Sources: [Spike Rush](https://wiki.playvalorant.com/en-us/Spike_Rush), [Unrated](https://wiki.playvalorant.com/en-us/Unrated), [Competitive](https://wiki.playvalorant.com/en-us/Competitive) [wiki]; [Patch 5.12](https://playvalorant.com/en-us/news/game-updates/valorant-patch-notes-5-12/) [Riot]; [Valve 31 Aug 2023](https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/5141476355659151610) [Valve]; [2v2 cfg](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/game/csgo/cfg/gamemode_competitive2v2.cfg) [file]

**Reset at half time**
- Money and equipment. Swiftplay starts both halves with 800 credits and drops the loss-streak bonus entirely — [Swiftplay](https://wiki.playvalorant.com/en-us/Swiftplay) [wiki]
- CS2: weapons do not carry over into overtime — [Valve 1 Sep 2023](https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/5141476355663002229) [Valve]
- The break targets 15 s, never less than 8.5 s — [convars](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/DumpSource2/convars.txt) [file]
- "First to N" ends early: `mp_match_can_clinch 1` — [cfg](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/game/csgo/cfg/gamemode_competitive.cfg) [file]

### Inferences
**Recommendation: single decider (round 13).**
1. "First to 7 wins" already implies it. Seven wins with a switch after six is Spike Rush and Swiftplay in a larger size.
2. The longest match stays at 13 rounds, which a free server with one Durable Object per match can plan for.
3. Friends want a result. A draw feels empty; win-by-two has no upper limit.
4. Keep the second-half sides, as VALORANT Unrated does: no extra switch, nothing new to explain.

Weak point: one team attacks 7 times and the other 6. If playtests show one side winning clearly more than half of its rounds, draw the decider's side at random and show it. Offer "win by two" as a room option later, not now.

Reset at the switch: health, armour, weapons, ammunition, positions, bomb, dropped items, round-robin index of the carrier. Keep: score, statistics, names, looks and room seats.

### Gaps
- The Spike Rush page does not say which side each team plays in the 7th round.
- No source gives attack and defence win rates for short formats.

---

## 6. Pistol rounds and economy

### Takeaway
Skip the shop. Riot and Valve both remove or flatten money in short formats. Rounds 1 and 7 pistol-only without helmets, everything else with full equipment, already follows the accepted pattern.

### Cited Findings

| Mode | Economy |
|---|---|
| Swiftplay | Fixed credits per round: 800 / 2,400 / 4,250 / 4,250, decider 5,000. +600 for winning the pistol round. No loss-streak bonus |
| Spike Rush | No shop. Everybody gets the same random weapon. Round 1 sidearm, **no shield**; round 2 mid-price gun, light shield 25; round 3 and decider strong gun, heavy shield 50 |
| All Random One Site (Jan to Mar 2026) | "No economy": choose from an offered loadout; offers get stronger by stage |
| Skirmish (2v2, 2026) | Unlimited credits, heavy armour every round |
| CS2 Wingman | Full economy, but smaller: start $800, cap $8,000 (Competitive $16,000), loss bonus $2,000 + $300 per loss (Competitive $1,400 + $500), win $2,750 to $3,000 |
| Demolition (legacy) | No money at all |

Sources: [Swiftplay](https://wiki.playvalorant.com/en-us/Swiftplay), [Spike Rush](https://wiki.playvalorant.com/en-us/Spike_Rush), [Skirmish](https://wiki.playvalorant.com/en-us/Skirmish) [wiki]; [Patch 12.00](https://playvalorant.com/en-us/news/game-updates/valorant-patch-notes-12-00/) [Riot]; [2v2 cfg](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/game/csgo/cfg/gamemode_competitive2v2.cfg), [competitive cfg](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/game/csgo/cfg/gamemode_competitive.cfg), [demolition cfg](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/game/csgo/cfg/gamemode_demolition.cfg) [file]

- CS2 Competitive and Wingman give no free armour (`mp_free_armor 0`) with $800 to start. Casual gives armour and helmet (`mp_free_armor 2`) — [cfg](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/game/csgo/cfg/gamemode_competitive2v2.cfg), [convars](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/DumpSource2/convars.txt) [file]

### Inferences
- Not worth it. An economy needs several rounds of build-up and recovery. With 6-round halves and one rifle, one pistol and one knife there is nothing to choose, and the first lost round would decide the half.
- Fixed schedule: rounds 1 and 7 (first of each half) pistol + knife, body armour allowed but **no helmet on the model and in the damage rules**; rounds 2 to 6 and 8 to 12 rifle + pistol + knife with helmet; round 13 full equipment, as VALORANT gives everybody a full buy in its decider.
- If the owner later wants variety: a free choice of one of two or three equal kits in the freeze time (rifle, close-range gun, scoped rifle). That gives a decision without money.

### Gaps
- No published reasoning from Valve or Riot on why short modes flatten the economy; the pattern is visible, the motive is inferred.

---

## 7. Knife damage and "two hits kill"

### Takeaway
Two hits to kill means 50 damage per hit, ignoring armour and body part. VALORANT's normal slash is already 50. The working copy already has these values.

### Cited Findings

**CS2 (same as CS:GO)**

| Attack | No armour | Armour | Time between |
|---|---|---|---|
| Left click, first | 40 | 34 | 0.4 s |
| Left click, following | 25 | 21 | 0.4 s |
| Left click, back | 90 | 76 | |
| Right click, front | 65 | 55 | 1.0 s |
| Right click, back | 180 | 153 (kills) | |

- Head, chest, arms, stomach and legs take the same damage. Fastest frontal kill: two light and one heavy hit — [Mythras knife guide](https://gamertagmythras.com/blog/counter-strike-2/cs2-knife-damage-guide) [site]; 40/25, 34/21, 65/55 also on [bo3.gg](https://bo3.gg/wiki/knife-ct) [seen]. Valve's developer wiki lists the back hit as 195 (165) and 180 (153), and counts it within about 61.6 degrees of the back [[seen](https://developer.valvesoftware.com/wiki/Weapon_knife)]
- Armour ratio 1.7, speed 250 units/s = 6.35 m/s — [weapons.vdata](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/game/csgo/pak01_dir/scripts/weapons.vdata) [file]. 1.7 / 2 = 0.85, which matches 40 to 34
- CS2 does not predict knife damage or hit sounds on the client. The first strike after drawing the knife always does full damage — [Valve 2 Nov 2023](https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/5288974951208087929) [Valve]

**CS 1.6 timing and reach** — [wpn_knife.cpp](https://github.com/rehlds/ReGameDLL_CS/blob/master/regamedll/dlls/wpn_shared/wpn_knife.cpp) [CS1.6]
- Slash: 48 units (1.22 m), next after 0.4 s on a hit, 0.35 s on a miss
- Stab: 32 units (0.81 m), next after 1.1 s on a hit, 1.0 s on a miss, x3 from behind

**VALORANT** — [Tactical Knife](https://wiki.playvalorant.com/en-us/Tactical_Knife) [wiki]
- Slash 50 front, 100 back. Heavy 75 front, 150 back. Heavy recovery cut from 1.25 s to 1.0 s in v13.11. Speed 6.75 m/s. Players have 100 health plus up to 50 shield, so two slashes kill only an unshielded player

### Inferences
- Use 50 damage, no armour effect, no head bonus, any body part: exactly two hits, always. A first bullet hit makes the first strike lethal, which players expect.
- The working copy of `src/shared/config.ts` already holds `damage: 50, armourRatio: 1, rpm: 120` with reach 1.7 m, and `docs/02-gunplay-map.md` describes the same rule (both uncommitted on 29 Dec 2026). The research supports these values; no change needed.
- At 0.5 s between strikes, a kill takes 0.5 s from the first hit, against 0.29 s for the rifle (4 chest hits through armour at 620 RPM, from our own table). Reach 1.7 m is longer than CS (1.22 m), so keep 0.5 s or go up to 0.6 s. Do not go below 0.5 s.
- Back stab: both games kill from behind. The owner asked for two strikes, so leave it off by default, as a config constant.
- Do not start the next strike's damage on key press: apply it at a fixed point of the swing (about 0.1 s) [start], so the picture and the damage agree.

### Gaps
- Exact CS2 knife reach and hit/miss timing: not in the public data file. Only one site gives 0.4 s and 1.0 s for CS2; the CS 1.6 code agrees.

---

## 8. Scope: hold or toggle

### Takeaway
The owner's request (hold to aim, release to leave) is a supported option in both games. CS defaults to toggle, so offer both and default to hold.

### Cited Findings
- CS2 setting `cl_debounce_zoom`, default true: "Whether or not to disable holding secondary fire to cycle zoom levels" — [convars](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/DumpSource2/convars.txt) [file]
- By default one press scopes and stays until the next press or a weapon change. With `cl_debounce_zoom false` the key must be held. Applies to all scoped guns, including the two scoped rifles — [Tradeit, May 2026](https://tradeit.gg/blog/how-to-turn-on-hold-to-aim-in-cs2/) [site]
- VALORANT has a Hold or Toggle setting for normal aiming and a separate one for sniper rifles. Hold is the more common choice for normal aiming, the sniper setting is split, and players from Counter-Strike tend to use toggle — [Dot Esports settings](https://dotesports.com/valorant/news/best-valorant-controls-settings), [1v9](https://1v9.gg/blog/valorant-scope-hold-vs-toggle) [seen]
- Scoping interacts with the bomb: CS2 blocks scoping while defusing — [Valve 14 Oct 2025](https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1813674388884503) [Valve]

### Inferences
- The committed version (a press of up to 14 ticks sticks, a longer one ends on release) mixed both behaviours, which is what the owner reported as wrong. The working copy of `docs/02-gunplay-map.md` already changes this to "for as long as the button is held". The research supports that.
- Optional: a setting "Aim: Hold / Toggle", default Hold, because CS players are used to toggle.
- End aiming on reload, weapon change, planting, defusing, death, window losing focus, and losing the mouse lock. Otherwise a missed button-up leaves the player stuck in the scope.
- Send the button **state** in every command, not press and release events, so a lost packet cannot leave the server scoped.

### Gaps
- VALORANT's factory default (hold or toggle) was not confirmed.

---

## 9. Spectating, talking, friendly fire and teammate collision

### Takeaway
Dead players watch only their own team in every serious mode. For friends: friendly fire off, teammates not solid, dead players follow teammates or take over a bot, separate seats for real spectators.

### Cited Findings

| Setting | CS2 Competitive / Wingman | CS2 Casual | VALORANT |
|---|---|---|---|
| Camera when dead | Own team only (`mp_forcecamera 1`) | Free (`0`) | not confirmed |
| Dead talk to living | Yes (`sv_deadtalk 1`) | No (`0`) | not confirmed |
| Dead talk to enemy dead | No | Yes (`sv_talk_enemy_dead 1`) | not confirmed |
| Friendly fire | On; bullets 33%, grenades 85%, other 40% | On in name, all factors 0, so no damage | Guns never hurt teammates; some abilities do [seen] |
| Teammates solid | Yes (`mp_solid_teammates 1`) | Value 2: "can stand on top of heads"; the game text says team collision is off | not found |
| Death camera | 2 s | 3 s | |

Sources: [competitive cfg](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/game/csgo/cfg/gamemode_competitive.cfg), [casual cfg](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/game/csgo/cfg/gamemode_casual.cfg), [convars](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/DumpSource2/convars.txt), [text file](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/game/csgo/pak01_dir/resource/csgo_english.txt) [file]; VALORANT guns — [bo3.gg](https://bo3.gg/valorant/articles/how-friendly-fire-works-in-valorant) [seen]

- Demolition and Retakes, the small-map modes, also use no friendly damage and value 2 for teammates — [demolition cfg](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/game/csgo/cfg/gamemode_demolition.cfg), [retake cfg](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/game/csgo/cfg/gamemode_retakecasual.cfg) [file]
- CS2 tells players that while dead they can take control of any of their team's bots — [text file](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/game/csgo/pak01_dir/resource/csgo_english.txt) [file]
- Spectator seats: CS2 allows 2 by default (`mp_spectators_max 2`) — [convars](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/DumpSource2/convars.txt) [file]. VALORANT custom games have 2 observer seats, 10 in tournament mode, plus a coach seat per team — [Custom Game](https://wiki.playvalorant.com/en-us/Custom_Game) [wiki]
- Broadcasts are delayed against cheating by outside help: 105 s Competitive, 60 s Wingman, 30 s Casual (`tv_delay`) — [cfg files](https://github.com/SteamDatabase/GameTracking-CS2/tree/master/game/csgo/cfg) [file]

### Inferences
- Friendly fire off as the default. In a browser with friends and bots, team damage mainly produces accidents, and bots would need extra code not to shoot through teammates. A room option at 33% can come later.
- Teammates: let them pass through each other with a gentle push apart. Solid teammates block 1.3 m doorways, and bots get stuck. The planter still needs map ground under the feet, not a teammate.
- Dead players: 2 s death view, then follow living teammates in first or third person. If a living **bot** teammate exists, offer "take over". This matters in 1v1 with bots and in 2v2, where waiting is long.
- The server must send a dead player only what the followed teammate's team may know. Hiding enemies only in the picture is not enough.
- Spectator seats see everything. Between friends on a voice call this can leak positions. Simplest fair answer: a room option "delay for spectators: 0 / 15 s", default 0, with a note for the owner.

### Gaps
- No official VALORANT page was found on what dead players may see or say, or on ally collision.

---

## 10. Adapting the mode to 1v1, 2v2 and 3v3

### Takeaway
Small teams get one open site and a shorter round, not a shorter bomb timer. No established 1v1 bomb format was found; the closest models are Wingman (one site, 90 s) and VALORANT's One Site mode (one open site, changing each round).

### Cited Findings
- Wingman 2v2: maps are cut down with blockers to **one bombsite** — [Valve developer wiki](https://developer.valvesoftware.com/wiki/Counter-Strike:_Global_Offensive/Game_Modes/Wingman) [seen]; 90 s rounds, 10 s freeze, first to 9 — [2v2 cfg](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/game/csgo/cfg/gamemode_competitive2v2.cfg) [file]. Valve's text: "compact maps with short round times" — [text file](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/game/csgo/pak01_dir/resource/csgo_english.txt) [file]
- VALORANT All Random One Site (5v5, Jan to Mar 2026): **one site open per round, it changes each round, it is shown in the buy phase, and barriers close the rest** — [Patch 12.00](https://playvalorant.com/en-us/news/game-updates/valorant-patch-notes-12-00/) [Riot]; first to 5, every attacker carries a spike, 10 to 15 min — [AROS](https://wiki.playvalorant.com/en-us/All_Random_One_Site) [wiki]
- VALORANT Skirmish (2v2 queue; up to 5v5 in custom): **no bomb**, elimination only, first to 10, buy 15 s then 3 s, about 5 to 10 min — [Skirmish](https://wiki.playvalorant.com/en-us/Skirmish) [wiki]. Riot chose elimination, not the spike, for its small-team mode
- CS2 Retakes, 4v3: starts after the plant, so the wait before contact disappears — [Valve](https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1814309641424631) [Valve]
- Sites in 5v5 CS2 maps are A and B. The game's code and texts also know a "Bombsite C" and a numbered site field — [text file](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/game/csgo/pak01_dir/resource/csgo_english.txt), [CBombTarget.h](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/DumpSource2/schemas/server/CBombTarget.h) [file]

### Inferences

**Why one site for small teams.** One defender cannot watch two sites. With two open sites in 1v1, half the rounds become a guess followed by a retake. With one open site, both players know where the fight is, and the skill is in timing and angles.

**How this fits the owner's rule** ("plant only in A, B or C, except the zone they spawned in"). Build each map with three zones. Each round pick the attackers' spawn next to one zone and close that zone. Of the two left, open one (1v1, 2v2) or both (3v3 and up). Show the open zones to both teams in the freeze time, on the ground and on the minimap.

**Proposed starting values** — all [start], for `src/shared/config.ts`

| | 1v1 | 2v2 | 3v3 | 4v4 | 5v5 | Based on |
|---|---|---|---|---|---|---|
| Open sites | 1 | 1 | 2 | 2 | 2 | Wingman, One Site |
| Round time before plant | 75 s | 75 s | 90 s | 100 s | 100 s | Demolition 75, Wingman 90, VALORANT 100 |
| Freeze | 5 s | 5 s | 5 s | 6 s | 6 s | Casual 5, Demolition 6 |
| Freeze, rounds 1, 7 and 13 | 8 s | 8 s | 8 s | 8 s | 8 s | VALORANT gives 1.5x at each half |

| Same for every size | Value | Based on |
|---|---|---|
| Plant | 3.2 s | CS2 |
| Bomb timer | 40 s | CS2, also in 2v2 |
| Defuse | 7 s | VALORANT; between CS2's 10 and 5 because there are no kits |
| Defuse checkpoint | off; config constant 3.5 s | Turn on if 1v1 defenders almost never win after a plant |
| Defuse when no attacker lives | finishes at once if `timeLeft >= remaining defuse time` | CS2 Retakes, Nov 2026 |
| Result screen | 4 s | Retakes 3, others 7 |
| Half-time break | 9 s | CS2 minimum 8.5 |
| Rounds to win / switch / decider | 7 / after 6 / round 13 | section 5 |
| Pistol-only, no helmet | rounds 1 and 7 | section 6 |
| Friendly fire / teammates solid | off / no | section 9 |

**Check these with the real maps:**
- A lone attacker should reach an open site in 8 to 15 s, leaving time for at least one retreat and second try.
- A defender starting anywhere on the defending side should reach the bomb within 40 - 7 = 33 s, with at least 10 s to fight.
- Expected length: about 10 to 11 rounds of roughly 65 s including breaks, so 11 to 12 min. The theoretical maximum (13 rounds, every one planted at the last moment and run to the explosion) is about 27 min in 1v1 and 33 min in 5v5. These are calculations, not measurements. For comparison: Spike Rush 8 to 12 min, Swiftplay 10 to 15 min.

**Bots.** Follow CS2: humans get the bomb first. When all humans of a team are dead, bots must plant and defuse by themselves, or rounds stall. Valve fixed attacking bots that ignored defusers as late as [17 Nov 2026](https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1849827110421976), so test this case specially.

### Gaps
- No documented community 1v1 bomb format was found. Known 1v1 servers (see `docs/02-gunplay-map.md`) play elimination. The 1v1 column is therefore design judgement and needs playtests first.
- FACEIT's 2v2 rules could not be read (page refuses automated access).
- No source gives plant rates or win rates for small teams.

---

## 11. Conflicts between sources, in one place

### Takeaway
Six points where sources disagree, with the value used here.

### Cited Findings

| Point | Values | Used |
|---|---|---|
| CS2 freeze time | 15 s in the mode file, 20 s in the matchmaking file | Both listed; not relevant without a shop |
| CS2 plant | 3.2 s (two sites), 3.5 s (one of them, second mention) | 3.2 s |
| CS2 Wingman tie | Draw (file) or short overtime (one guide [seen]) | Draw |
| Spike Rush target | 4 wins (wiki), 7 wins (Riot support page, which also says best of 7) | 4; best of 7 cannot need 7 wins |
| VALORANT defuse | 7 s (all current pages), 7.5 s (one old article [seen]) | 7 s |
| VALORANT spike at round start | On the ground (wiki), random attacker (some guides [seen]) | On the ground |

Sources: as cited in sections 1 to 3.

### Inferences
- Older pages that describe the CS2 explosion (500 damage, 1750 units) are out of date since 8 July 2026. The numbers remain useful as a formula only.

### Gaps
- These sites refused automated reading, so nothing from them is stronger than [seen]: Counter-Strike Fandom, VALORANT Fandom, Liquipedia, Valve developer wiki, bo3.gg, FACEIT support, Dot Esports, Mobalytics.
