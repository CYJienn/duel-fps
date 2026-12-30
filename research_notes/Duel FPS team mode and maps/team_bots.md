# Team bots for bomb rounds: how other games do it, and a specification for Duel FPS

State of knowledge: 29 December 2026. Ideas and numbers only; no source code from any game was copied and no leaked code was visited.

| Label | Meaning |
|---|---|
| [read] | The page or file was opened and read |
| [seen] | Only seen in a search result summary. The page refused automated reading or was not opened. Weaker |
| [measured] | Timed for these notes on the owner's laptop with a scratch copy of the project's code |
| [code] | Read in this project's own source |
| [start] | A starting value proposed for this project. Not a sourced fact; tune by testing |

1 tick = 1/60 s. Rifle run speed 5.46 m/s, walk 2.3 m/s [code: `src/shared/config.ts`]. Decisions taken over from `research_notes/Team bomb mode for Duel FPS/bomb_mode_rules.md`: bomb 40 s, defuse 7 s without kits, plant 3.2 s, no money, friendly fire off, teammates not solid, one open site for 1v1/2v2 and two for 3v3 and up.

---

## 1. How does the official Counter-Strike bot work, and what does it do with a human on its team?

### Takeaway
The CS bot is a layer of simulated human limits (reaction time, attention, aim that settles) on top of a navigation mesh that carries named places and hiding spots. In CS2 a human always gets the bomb before a bot; whether bots also leave planting and defusing to humans is a separate switch, which Valve sets ON in Competitive and OFF in Casual.

### Cited Findings

**Design idea**
- Michael Booth's GDC 2004 talk says a good bot needs more than AI code: knowledge of the game and awareness of human limits such as reaction time and attention, shaped into an engaging performance. The bot was well received because it is believable both as opponent and as teammate. The talk is members-only — [GDC Vault](https://gdcvault.com/play/1013625/The-Making-of-the-Official) [read, abstract only]
- Booth's later Valve slides confirm that the navigation mesh was **first made for Counter-Strike bot pathfinding**, and is also used to store facts per area: has this area been seen, is it visible from there, how far is it along the route — [AI Systems of Left 4 Dead, 2009](https://cdn.fastly.steamstatic.com/apps/valve/2009/ai_systems_of_l4d_mike_booth.pdf) [read]
- The same slides list what makes a bot teammate acceptable: imperfect knowledge from simulated senses, simulated aiming, reaction times, **reliable and predictable decisions**, humans have priority over bots, and bots cannot hurt teammates — [same slides](https://cdn.fastly.steamstatic.com/apps/valve/2009/ai_systems_of_l4d_mike_booth.pdf) [read]
- Walking: collapsing a path to the fewest corners costs noticeable CPU and looks robotic. Valve instead steers towards a point further along the raw path and avoids obstacles locally, so replanning is cheap — [same slides](https://cdn.fastly.steamstatic.com/apps/valve/2009/ai_systems_of_l4d_mike_booth.pdf) [read]
- Structure: each action can start, update, end, be suspended and resumed; every change carries a written reason, called invaluable for debugging — [same slides](https://cdn.fastly.steamstatic.com/apps/valve/2009/ai_systems_of_l4d_mike_booth.pdf) [read]

**Navigation mesh data**
- The mesh analysis produces hiding spots, sniper spots, encounter spots and approach points — [Valve wiki, nav editing](https://developer.valvesoftware.com/wiki/Nav_Mesh_Editing) [seen]
- Hiding spots are where bots take cover and shoot from — [Valve wiki, NAV format](https://developer.valvesoftware.com/wiki/NAV) [seen]
- Areas get place names, so bots can say where something happens; the names appear in radio messages — [Valve wiki, nav editing](https://developer.valvesoftware.com/wiki/Nav_Mesh_Editing) [seen]
- CS2 can display "when each nav area can first be reached by each team" (`bot_show_occupy_time`) and "areas where rushing players will initially meet" (`bot_show_battlefront`) — [CS2 variable list](https://raw.githubusercontent.com/SteamDatabase/GameTracking-CS2/master/DumpSource2/convars.txt) [read]. So the game knows first-contact places from travel times.

**Scenario behaviour, from Valve's shipped CS2 files**

| Setting | Built-in default | Competitive | Casual | Valve's description (shortened) |
|---|---|---|---|---|
| `bot_defer_to_human_items` | on | **on** | **on** | with a human on the team, bots do not get the bomb |
| `bot_defer_to_human_goals` | off | **on** | **off** | with a human on the team, bots do not do the scenario tasks |
| `bot_defense_rush_chance` | 33 | - | - | whether defending bots will rush |
| `bot_allow_rogues` | on | - | - | some bots ignore radio commands and goals |
| `bot_auto_follow` | off | - | - | bots with high co-operation follow a nearby human |
| `bot_chatter` | normal | normal | normal | off, radio, minimal, normal |
| `bot_eco_limit` | 2000 | - | - | bots do not buy below this amount |

Sources: [variable list](https://raw.githubusercontent.com/SteamDatabase/GameTracking-CS2/master/DumpSource2/convars.txt), [competitive cfg](https://raw.githubusercontent.com/SteamDatabase/GameTracking-CS2/master/game/csgo/cfg/gamemode_competitive.cfg), [casual cfg](https://raw.githubusercontent.com/SteamDatabase/GameTracking-CS2/master/game/csgo/cfg/gamemode_casual.cfg) [all read]
- **Conflict solved:** third-party sites give the default of `bot_defer_to_human_goals` as 1 — [TotalCSGO](https://totalcsgo.com/commands/botdefertohumangoals) [read]. Valve's current file says false, with 1 set only by the competitive config.
- Players describe the effect the same way (CS:GO, 2013 to 2018): with "goals" on, a living human must do the objective; with "items" on, a human has the bomb at every round start — [Steam thread](https://steamcommunity.com/app/730/discussions/0/864972399805520485) [read]
- It annoys people: in a CS:GO thread (2014 to 2020) a player found it wrong that expert bots did not defuse while he was alive; the advice was to switch "goals" off — [Steam thread](https://steamcommunity.com/app/730/discussions/0/648816742952029049) [read]
- Valve still fixed attacking bots that ignored defusers in November 2026, according to the project's earlier notes (`bomb_mode_rules.md`, section 10). The page was tried again for these notes, but its text did not load.

**YaPB, an open bot for CS 1.6** — [settings page](https://yapb.github.io/docs/en/configuring/cvars/) [read]
- Camps 15 to 45 s at a camp point, depending on personality.
- 20% of bots follow a leader (bomb carrier or human). At most **1** bot answers a human's "follow me" by default.
- Uses a precomputed all-pairs path table up to 6 MB; above that it plans at run time. A penalty for sharp turns is on by default.

### Inferences
- Copy the split: **humans always get the bomb first, but bots still plant and defuse by themselves when it makes sense** (Casual setting). A bot that watches the bomb explode is the most-hated behaviour in the sources.
- "Predictable" is a virtue for teammates and a vice for opponents. Let bots announce what they do in one short text line, and vary the plan between rounds, not within one.

### Gaps
- **Booth's 2004 slides were not read.** The original host (files.aigamedev.com) no longer exists. A [Steam post](https://steamcommunity.com/groups/p_nm/discussions/0/522730075468755846) [read] links to a private Dropbox copy; it was not opened, because it is unverified and the talk is sold to members only. So no slide-level facts about states, morale or bomb logic are given here.
- The Valve developer wiki refuses automated reading (HTTP 403), so everything from it is [seen].
- How the CS bot chooses a bombsite, and what it does when a human carries the bomb, is not officially documented.

---

## 2. How do CS and VALORANT treat bots when there are too few people?

### Takeaway
CS2 Casual fills to 10 with bots that leave when humans arrive. Serious modes do not replace people: Valve removed replacement bots in January 2021. VALORANT compensates the short team with money instead. For a room of friends, the Casual model fits.

### Cited Findings
- **CS2 Casual:** `bot_quota 10`, mode `fill`, difficulty 1 (normal) — [casual cfg](https://raw.githubusercontent.com/SteamDatabase/GameTracking-CS2/master/game/csgo/cfg/gamemode_casual.cfg) [read]. In "fill", bots are added until humans plus bots reach the quota, and one leaves when a human joins — [Valve wiki](https://developer.valvesoftware.com/wiki/Bot_quota_mode) [seen]
- **CS2 Competitive:** `bot_quota 1`, mode `competitive`, difficulty 2 (hard) — [competitive cfg](https://raw.githubusercontent.com/SteamDatabase/GameTracking-CS2/master/game/csgo/cfg/gamemode_competitive.cfg) [read]
- `bot_auto_vacate` on (bots make room), `bot_join_after_player` on, `bot_controllable` on (players can take a bot over). Difficulty has four levels: 0 easy, 1 normal, 2 hard, 3 expert — [variable list](https://raw.githubusercontent.com/SteamDatabase/GameTracking-CS2/master/DumpSource2/convars.txt) [read]
- **Automatic difficulty:** both modes let a bot get easier when it scores above the humans' average, and harder when it is 2 or more below it — [casual cfg](https://raw.githubusercontent.com/SteamDatabase/GameTracking-CS2/master/game/csgo/cfg/gamemode_casual.cfg) [read]
- **Replacement removed:** since January 2021 a leaver in Competitive and Wingman is not replaced. If a whole team is gone, a single idle bot appears — [GamesRadar](https://www.gamesradar.com/au/csgo-update-removes-bots-and-players-are-baffled/) and [PC Gamer](https://pcgamer.com/counter-strike-global-offensive-removes-bots-from-competitive) [patch text seen]. PC Gamer's writer suspected teams kicked weak players so that a strong dead player could take the bot over [read]
- **VALORANT:** no replacement bots. The short team gets extra money and an ultimate orb — [Sportskeeda](https://www.sportskeeda.com/valorant/should-valorant-add-bots-replace-leavers) [seen]. A remake vote exists early in the match — [Dot Esports](https://dotesports.com/valorant/news/how-to-remake-valorant) [seen]
- **Rumour only:** a site claimed on 31 August 2026 that Riot works on bots that replace AFK players, citing unnamed insiders — [TalkEsport](https://www.talkesport.com/news/valorant/bots-replacing-afk-players/) [seen]. No Riot confirmation was found.

### Inferences
- Fill empty seats up to the chosen size, let bots give way at round start, one level per room with an optional level per bot.
- The two earlier project notes disagree on taking over bots: `bomb_mode_rules.md` offers it, `minimap_hud_lobby_spectating.md` advises against it in the first version. The CS:GO history supports **leaving it out**, or at most allowing it in rooms where everybody is a friend.
- Automatic difficulty is cheap: after each round compare the bot's kills with the average human. Move the bot's numbers by 10% towards the neighbouring level, never further than one level [start]. Keep it off by default so that "hard" means the same every time.

### Gaps
- Whether VALORANT custom games offer any bots today could not be confirmed on an official page.

---

## 3. What is a simple, believable team plan for bots?

### Takeaway
Use three layers: one **team planner** per side that picks a plan and hands out roles and spots, the **orders** each bot follows with its own delays, and the existing **fight code** unchanged. Published console bots, Paragon's bots and research on professional CS play all support this; the mistakes players notice are leaving a good position without reason, fighting in the open, and all doing the same thing.

### Cited Findings

**Architecture that shipped**
- Killzone 3 (up to 12 per team) used commander, squads and individuals. Orders go down, reports go up. The commander has weighted objectives with a wanted number of bots each; the individual still picks its own target, position and weapon and may ignore orders to survive — [Game AI Pro ch. 29](http://www.gameaipro.com/GameAIPro/GameAIPro_Chapter29_Hierarchical_AI_for_Multiplayer_Bots_in_Killzone_3.pdf) [read]
- Its assignment steps: work out the ideal split, create or remove squads, give each squad its best objective (preferring the one it already has), then send spare bots to the nearest squad that needs them — [same](http://www.gameaipro.com/GameAIPro/GameAIPro_Chapter29_Hierarchical_AI_for_Multiplayer_Bots_in_Killzone_3.pdf) [read]
- **Variety and spreading:** areas already on a friendly squad's path get a penalty, which varies repeated attacks and spreads simultaneous ones. Hand-placed marks for regrouping, sniping and defending were chosen over automatic ones, because they are easy to spot in playtests and hard to compute — [same](http://www.gameaipro.com/GameAIPro/GameAIPro_Chapter29_Hierarchical_AI_for_Multiplayer_Bots_in_Killzone_3.pdf) [read]
- Its authors warn that the squad assignment became harder to get right with more objectives and fewer bots — [same](http://www.gameaipro.com/GameAIPro/GameAIPro_Chapter29_Hierarchical_AI_for_Multiplayer_Bots_in_Killzone_3.pdf) [read]
- Paragon: assignment runs **on events**, not every frame. Loop: take the highest-priority objective, let it pick its minimum of bots (scored by role and travel distance), lower its priority by max priority / team size, repeat. Humans are handled like any other member; if a human does something else, the next round of assignment adapts — [Game AI Pro 3 ch. 24](http://www.gameaipro.com/GameAIPro3/GameAIPro3_Chapter24_Being_Where_It_Counts_Telling_Paragon_Bots_Where_to_Go.pdf) [read]
- Players in mixed teams complained that bots ran off the moment the match began; Paragon added a short scripted start — [Game AI Pro 3 ch. 32](http://www.gameaipro.com/GameAIPro3/GameAIPro3_Chapter32_Paragon_Bots_A_Bag_of_Tricks.pdf) [read]

**What makes bots look wrong** — [Durst et al. 2024, NVIDIA/Stanford, CS:GO Retakes](https://arxiv.org/html/2408.13934v1) [read]
- Two mistakes were counted: **leaving high ground** and **abandoning an established defensive position**. The built-in CS bots and a hand-scripted bot made them significantly more often than people.
- CS's own bots killed all over the bombsite; people kill near cover.
- Error against human play in two-player flanking / three-player spreading: learned model 27% / 13%, hand-scripted bot 55% / 42%, built-in bot 58% / 87%.
- A scripted bot that **always stops when it sees an enemy** looked too predictable. A small set of fixed routes looked rigid. Running at the enemy regardless of the situation shortened lives.
- Even so, 15 evaluators (many at the top ranks) rated the scripted bot more human than the built-in one. Good rules pay off.
- Movement commands were renewed only every **125 ms**, to imitate a human at a keyboard. "Trading" (killing an enemy who is busy with a teammate) was recognised by experts as teamwork.
- Burst length came from a table by distance, shorter when further away.

**Holding fire for fairness**
- When several bots shoot at one player, damage spikes feel unfair. A known fix is a token: everyone may shoot, but only the holder's bullets are allowed to hit; the wait between hits shrinks when the player is close (half at under 5 m) and grows when they are crouched or in cover (double) — [Game AI Pro 3 ch. 33](http://www.gameaipro.com/GameAIPro3/GameAIPro3_Chapter33_Using_Your_Combat_AI_Accuracy_to_Balance_Difficulty.pdf) [read]

### Inferences: behaviour specification (all numbers [start])

#### 3.1 Data to place by hand on each map
| Item | Count | Contents |
|---|---|---|
| Places | 25 to 40 | short name for callouts, centre point, region |
| Site | 1 region per site | the plant zone |
| Plant spots | 3 to 5 per site | point, which entrances it is hidden from |
| Hold spots | 6 to 10 per site | point, 1 or 2 watch points, crouch or not, type: anchor, cross, flank |
| After-plant spots | 5 to 8 per site | point, sees the bomb **or** an entrance; at least 2 further than 10 m from the bomb |
| Entries | 2 or 3 per site | gathering point **out of sight** of the site, door point, 2 to 3 points inside |
| Middle spots | 3 to 5 per map | for the rotating defender and the lone flanker |

A unit test should check for every spot: reachable, watch points visible with `clearView`, spots of one site at least 2.5 m apart, gathering points not visible from any hold spot of that site.

#### 3.2 Team planner (one per side, twice a second and on events)
Events: round start, enemy reported, teammate died, bomb dropped, picked up, planted, defuse heard, human teammate changed region. Collect events for 100 ms, then plan once.

**Defenders at the start**
| Size | Open sites | Setups (chance) |
|---|---|---|
| 1 | 1 | on the site (75%), forward at an entry (25%) |
| 2 | 1 | both on the site, different entries (70%); one forward (30%) |
| 3 | 2 | 1-1 plus one in the middle (60%); 2-1 (40%, stronger side varies) |
| 4 | 2 | 2-2 (45%); 1-2-1 (35%); 3-1 (20%) |
| 5 | 2 | 2-1-2 (60%); 3-2 (25%); 1-2-2 (15%) |

- Middle number = the rotating defender. Aggressive opening (one or two bots push 8 to 12 m forward, then return after 6 to 10 s): easy 10%, medium 20%, hard and expert 33%, which is CS2's own default chance.
- Each bot takes a different hold spot. Do not reuse the exact set of last round.

**Attack plans**
| Plan | Needs | Chance | What happens |
|---|---|---|---|
| Execute | 2+ | 45% | gather at one entry, go in together |
| Split | 3+ | 25% | two groups, two entries of the same site, same go signal |
| Rush | any | 15% | no gathering, whole team at once |
| Slow | 2+ | 15% | spread out, hold for contact until about 45 s left, then attack where fewer defenders were seen |

- Site weight: 1, +0.4 if the last attack there won, -0.4 if 2 or more defenders were seen there in each of the last two rounds, plus random 0 to 0.6. Never the same site more than three times in a row.
- With 4 or 5 attackers, 35% chance that one bot plays alone on the other side and comes in 5 to 10 s after the others.
- Penalise the route used last round (cost x1.3) so that paths vary.

#### 3.3 Attack in time (100 s round)
| Clock | Rule |
|---|---|
| Start | each bot leaves 0 to 1.2 s after the others, rushers 0 to 0.4 s |
| Gathering | wait until 75% of the group is there, at most 8 s, or until fewer than 45 s are left |
| Go | first bot at 0 s, second at 0.5 to 0.8 s, others 0.7 s apart; 2.5 to 4 m between them. Bomb carrier third or last, never first unless alone |
| Contact | the bot behind pushes at once if the one in front is shot (trade within 2 s): easy 30%, medium 60%, hard 85%, expert 95% |
| Broken off | hard and expert: if 2 died before entering, 3+ defenders were seen and more than 40 s are left, switch site |
| 35 s left | commit to the current site whatever happens |
| Carrier's last call | when `timeLeft < travel + 3.2 + 4 s`: run straight to the nearest legal plant spot |

**Planting.** The carrier plants when no enemy is visible to it and either a teammate is inside the site, or it is the last one alive, or fewer than 25 s are left. It takes the plant spot hidden from the last reported enemy. Two teammates face the entrances meanwhile. If an enemy appears: stop and fight when less than half done; keep planting when more than half done or the clock forces it. Easy bots always keep planting.

**Dropped bomb.** Exactly one bot fetches it: the one with the shortest walk. If a living human is within 12 m, give them 4 s first. One other bot covers.

#### 3.4 Defence and rotation
- Hold a spot for at least 12 s before changing without a reason (this prevents the "abandoned position" mistake). After a kill or being shot at, hard and expert move to another spot 3 to 8 m away in 50% of cases.
- Rotate when: the bomb was seen or planted at the other site; or 2 enemies (3 in 5v5) were reported there within 6 s; or a teammate died there. The middle bot goes first. The others follow after their own extra delay of 0.3 to 2.5 s. Until the plant, at least one stays, except on easy (all go or none).
- After the plant everybody goes.
- Never look at the wall: if nothing is known, watch the first contact place for this moment of the round. Compute it once per map from both teams' travel times, as CS2 does.

#### 3.5 After the plant: defenders
`T` = time to the explosion, `D` = 7 s, `t` = walking time, `slack = T - D - t`.

| Slack | Behaviour |
|---|---|
| below 0 | cannot win by defusing. Fight only if it can still kill, otherwise get away. The round is lost anyway |
| 0 to 3 s | go straight and defuse at once, enemies or not |
| 3 to 12 s | check after-plant spots that are on the way, then one defuses and the others cover |
| above 12 s | gather at the retake point until everybody is there or slack falls to 12 s, then enter from two sides if possible |

- **Fight first or defuse?** Defuse at once if no enemy is alive (the rules may even finish it instantly). Otherwise fight first while slack is 3 s or more and an enemy was seen or heard within the last 3 s.
- **Who defuses:** the bot with the shortest walk that sees no enemy; on hard and expert the one with the least health among those within 1 s. Exactly one: reserve the job, and free it after 1.5 s without progress.
- **A human within 4 m of the bomb has first right** for 1.5 s, but only while slack is above 3 s. Then the bot starts.
- **Shot at while defusing:** keep going if the remaining defuse time is below 1.5 s, or slack is below 1 s. Otherwise let go and fight.
- **Pretend defuse** (tap, then aim at the likely entrance for 1.5 to 2.5 s): expert 35%, hard 15%, only with slack above 6 s, at most once per round.
- **Saving a weapon makes no sense here:** there is no money. If a shop is ever added: save when outnumbered by 2 or more and slack is below 3 s.

#### 3.6 After the plant: attackers
- Take different after-plant spots: with 1 bot, one that sees the bomb from 10 m or more; with 2 or more, at least one sees the bomb and at least one an entrance. Leave the plant spot within 1.5 s.
- **React to the defuse sound.** This is the case Valve had to fix. On hearing it, look at the bomb and attack after: easy 1.5 to 2.5 s, medium 1.0 to 1.8 s, hard 0.6 to 1.2 s, expert 0.4 to 0.8 s.
- Outnumbered by 2 or more: play for time, stay in cover, peek only on the defuse sound.
- When `T < 7 s` and nobody is defusing, nobody can win by defusing any more: stop hunting and stay out of the blast.

#### 3.7 Playing with a human
- Round start: the bomb goes to a random living human attacker, otherwise to the bot with the "carrier" role.
- The team follows the human's choice instead of deciding for them: if a human carries the bomb, the site is the one whose entry region they walk towards. Check once a second and change only after 3 s in the new direction. One bot (two in 4v4 and 5v5) stays 4 to 6 m behind.
- Optional later: "Go A / B / C", "Follow me", "Hold here" keys. At most 2 bots answer; hold for 20 s.
- Text lines such as "2 at B", "Bomb down, middle", "Defusing": at most one per 2.5 s and team, the same line not again within 8 s.

#### 3.8 Not standing on the same point, not blocking doors
1. **Reserve** every spot when it is assigned. No two bots get spots closer than 2.5 m.
2. **Spacing:** if a teammate is less than 1.2 m ahead and walks the same way, let go of the keys for 5 to 10 ticks. This also gives the gaps at doors.
3. **Sidestep:** if two bots stand closer than 0.7 m for more than 0.5 s, the one with the higher seat number steps to the free side.
4. **Different speed of thought:** every decision gets the bot's own delay, so ten bots never turn on the same tick.
5. Teammates pass through each other by project decision, so a door cannot really be blocked. Keep the existing "stuck" rescue for corners. If bodies become solid later, add one-at-a-time doors: a bot waits 1.5 m before a door that a teammate is using.
6. In a fight, two bots at the same corner: the front one crouches or steps out, the rear one shifts 1 m sideways.

### Gaps
- No published source gives real percentages for bot setups, attack plans or rotation triggers. The tables above are design judgement built on the cited principles.
- Win rates cannot be predicted. Run 200 bot-against-bot rounds per map and size. Aim: attackers win 45 to 55%, bomb planted in 50 to 70% of rounds, no round ends with a live bot that never moved [start].

---

## 4. Which information may a bot use fairly?

### Takeaway
A bot may use only what a player in the same seat would get: its own view cone with clear lines, its own hearing, what teammates report as a **place** with a delay, and global events. The present code already keeps to this for one enemy; the reports between teammates are new.

### Cited Findings
- Standard order of vision tests, cheapest first: distance, field of view, then ray — [Game AI Pro 2 ch. 4](http://www.gameaipro.com/GameAIPro2/GameAIPro2_Chapter04_Vision_Zones_and_Object_Identification_Certainty.pdf) [seen]
- Killzone 3: sensors for seeing, hearing and touch with view cone and maximum distance; threats go into each bot's own memory, which may be "believably wrong"; bots tell others what they saw by message, and the squad knows only what its members report — [Game AI Pro ch. 29](http://www.gameaipro.com/GameAIPro/GameAIPro_Chapter29_Hierarchical_AI_for_Multiplayer_Bots_in_Killzone_3.pdf) [read]
- Bots there use the same virtual controller as a player, so their abilities cannot exceed a player's — [same](http://www.gameaipro.com/GameAIPro/GameAIPro_Chapter29_Hierarchical_AI_for_Multiplayer_Bots_in_Killzone_3.pdf) [read]
- Paragon's planner knew where all heroes were. Its author calls this not completely fair and describes the clean version: last known position, with probability spreading outwards over time — [Game AI Pro 3 ch. 24](http://www.gameaipro.com/GameAIPro3/GameAIPro3_Chapter24_Being_Where_It_Counts_Telling_Paragon_Bots_Where_to_Go.pdf) [read]
- YaPB makes acting on hidden enemies a matter of skill: chance to attack someone who went behind cover after being seen, or was only heard, 10% (lowest) to 75% (highest) — [difficulty page](https://yapb.github.io/docs/en/configuring/difficulty/) [read]
- CS2 bots see through smoke only up to a set length (`bot_max_visible_smoke_length 200`) — [variable list](https://raw.githubusercontent.com/SteamDatabase/GameTracking-CS2/master/DumpSource2/convars.txt) [read]
- Expert human judges disliked bots that re-check cleared areas — [Durst et al. 2024](https://arxiv.org/html/2408.13934v1) [read]

### Inferences

**What the project does now** [code: `bot.ts`, `config.ts`, `audibility.ts`]: view 104 degrees; three rays (head, chest, legs); a sound or sight takes effect after the reaction time; heard position is wrong by 6 to 35% of the distance; steps reach 24 m, reload 16 m, 75% of that behind a wall; shots are heard everywhere.

**Rules for the team mode** [start]

| Source | What the bot gets | Delay | Precision |
|---|---|---|---|
| Own sight | position, speed | own reaction time | exact |
| Own hearing | position | own reaction time | as today, 6 to 35% of the distance |
| Teammate sees an enemy | **place name and number of enemies** | easy 2.0 to 3.0 s, medium 1.2 to 2.0 s, hard 0.8 to 1.3 s, expert 0.5 to 0.9 s | centre of the place, never a coordinate |
| Teammate dies | place of the death, and of the killer if seen | same as above | place |
| Bomb dropped, planted, defused | exactly what the HUD tells a human in that team | 0.3 to 0.8 s | as the HUD |
| Human teammate's sight | same as a bot's report | 1.0 to 2.0 s | place |

- Chance that a report is made at all: easy 50%, medium 75%, hard 95%, expert 100%.
- A report may change where a bot **goes** and which **corner it watches**. It may not start the "aware" state, move the aim onto a hidden body, or allow firing at a wall.
- A report fades: full weight for 4 s, gone after 12 s.
- Occupancy idea in its simplest form: per place keep `lastSeenEmpty` and `lastReported`. An unseen enemy may be in any place reachable in the time passed. This gives sensible places to check, and skips places a teammate looked at within the last 8 s.
- The planner uses only reports. It must not read enemy positions, not even "to save time".
- Remove or switch off for this mode: the position reveal after 45 s (`revealAfterMs`).
- **Friend or foe:** players see teammates on the minimap, so bots may know teammates' positions exactly and ignore their noises.

### Gaps
- Real hearing distances of CS bots are not documented. The project's own sound ranges are the fair measure, because humans get the same.

---

## 5. Which numbers make easy, normal, hard and expert?

### Takeaway
CS2's current file is public: reaction 0.6 s (easy, normal), 0.4 s (hard), 0.2 s (expert), with starting aim errors of 20, 12, 10 and 2 degrees. The project's four levels react about as fast as CS2's but **aim much better at the low levels**, and its expert can react in 128 ms, which is faster than people. Both matter more with five bots than with one.

### Cited Findings

**CS2's bot profiles today** — [botprofile.db, mirrored from the game files](https://raw.githubusercontent.com/SteamDatabase/GameTracking-CS2/master/game/csgo/pak01_dir/botprofile.db) [read]

| Template | Skill | Aggression | Reaction s | Attack delay s | Aim error at start (degrees) | Share left after 1 s | Tracking error | Aim renewed every s |
|---|---|---|---|---|---|---|---|---|
| Easy | 5 | 10 | 0.60 | 0.70 | 20 | 0.7 | 0.60 | 0.70 |
| Fair | 25 | 15 | 0.60 | 0.90 | 17 | 0.6 | 0.50 | 0.70 |
| Normal | 50 | 30 | 0.60 | 0.80 | 12 | 0.5 | 0.35 | 0.60 |
| Tough | 60 | 45 | 0.50 | 0.70 | 10 | 0.4 | 0.25 | 0.50 |
| Hard | 75 | 60 | 0.40 | 0 | 10 | 0.4 | 0.20 | 0.40 |
| Very hard | 80 | 70 | 0.30 | 0 | 5 | 0.3 | 0.17 | 0.30 |
| Expert | 90 | 80 | 0.20 | 0 | 2 | 0.2 | 0.15 | 0.20 |
| Elite | 100 | 95 | 0.05 | 0 | 0.5 | 0.1 | 0.05 | 0.05 |

- Teamwork is 75 for all. Head turning is a damped spring with the same values for all: normal 100 stiffness / 25 damping / 2000 maximum acceleration, attacking 150 / 30 / 3000 [read, same file].
- Field meaning, from the file's comments: start error is the spread in degrees around the wanted point; "share left" 0.25 means 25% of the size after one second; tracking error 0 is perfect and must stay below 1 [read, same file].
- **Cross-check:** an [independent copy](https://gist.github.com/trueharuu/fe02f66b80181290fcf12cd88a116bdc) [read] has identical values for Easy to Very hard; its author changed Expert and Elite. Other shared files are heavily modified — [example, 2017](https://gist.github.com/Jezternz/5a99a343914fcc3418b5bf5b08e882b8) [read]. Do not take values from forum files.
- "Attack delay" is explained by a player guide as compensation for a bot having no network delay — [Steam post](https://steamcommunity.com/groups/p_nm/discussions/0/522730075468755846) [read]. Values of 0.7 to 0.9 s suggest it is simply a handicap.

**YaPB levels** — [difficulty page](https://yapb.github.io/docs/en/configuring/difficulty/) [read]

| Level | Reaction s | Goes for the head | Attacks a hidden enemy it saw / heard | Aim error x, y, z (game units) |
|---|---|---|---|---|
| Noob | 1.0 to 1.4 | 20% | 10% / 10% | 12, 12, 20 |
| Easy | 0.7 to 1.0 | 35% | 25% / 25% | 8, 8, 14 |
| Normal | 0.5 to 0.7 | 50% | 40% / 40% | 5, 5, 10 |
| Hard | 0.3 to 0.45 | 65% | 60% / 60% | 2, 2, 4 |
| Expert | 0.15 to 0.3 | 80% | 75% / 75% | 0 |

**People**
- Expecting an enemy at a doorway: 0.19 to 0.22 s on average for sight, 0.16 s for sound. **Having to tell friend from enemy first: 0.38 s.** Weak or distant targets, turning and lapses of attention come on top — [Game AI Pro 2 ch. 5](http://www.gameaipro.com/GameAIPro2/GameAIPro2_Chapter05_Agent_Reaction_Time_How_Fast_Should_An_AI_React.pdf) [read]
- DeepMind's capture-the-flag agents needed about 258 ms to tag an enemy that appeared, people 559 ms — [paper](https://arxiv.org/pdf/1807.01281) [seen]
- OpenAI's Dota bots reacted in about 167 to 267 ms — [paper](https://arxiv.org/pdf/1912.06680) [seen]

### Inferences

**Comparison with our levels** [code: `BOT` in `config.ts`]

| | Easy | Medium | Hard | Expert |
|---|---|---|---|---|
| Our reaction, ms | 620 | 430 | 290 | 200 |
| CS2 reaction + attack delay, ms | 1300 | 1400 | 400 | 200 |
| YaPB (easy, normal, hard, expert), ms | 700 to 1000 | 500 to 700 | 300 to 450 | 150 to 300 |
| Our steady aim error, degrees | 2.5 | 1.35 | 0.75 | 0.42 |
| CS2 aim error at the start / after 0.5 s (calculated) | 20 / 16.7 | 12 / 8.5 | 10 / 6.3 | 2 / 0.9 |
| Our time to close 63% of a turn (from `turnGain`, calculated) | 0.20 s | 0.14 s | 0.09 s | 0.06 s |

The CS2 and our error numbers do not measure the same thing (starting spread against constant wander), so compare the order of magnitude only.

- **Problem 1, alert bonus:** `see()` multiplies the reaction by 0.8 when the bot expects somebody and by a random 0.8 to 1.3. Expert can therefore react in 200 x 0.8 x 0.8 = **128 ms**. In team mode reports arrive all the time, so bots would nearly always be "alert". Set a floor of 180 ms and count only own sight or hearing as alert.
- **Problem 2, friend or foe:** in team mode everybody has to recognise the target first. Add time.
- **Problem 3, numbers:** five bots with duel settings shoot one player at once. The damage arrives several times faster than in 1v1.
- The CS2 spring for "attacking", if it is a normal damped spring, closes most of a turn in roughly 0.35 to 0.4 s (calculated from 150 and 30). Our hard and expert turn clearly faster. Watch this in playtests; slower turning is the easiest way to make a bot look human.

**Proposed values for team rounds** [start]. Keep the duel table as it is and add these as overrides.

| | Easy | Medium | Hard | Expert |
|---|---|---|---|---|
| Reaction, ms | 750 | 520 | 360 | 250 |
| Lowest possible reaction, ms | 450 | 320 | 230 | 180 |
| Steady aim error, degrees | 3.5 | 1.8 | 0.95 | 0.5 |
| Miss on a sudden turn (share) | 0.25 | 0.16 | 0.10 | 0.06 |
| Burst up to 7 / 15 m / further | 6 / 4 / 3 | 10 / 5 / 3 | 14 / 6 / 3 | 18 / 7 / 3 (unchanged) |
| Fastest turn, degrees/s | 200 | 300 | 450 | 650 |
| Bots allowed to hit the same human at once | 1 | 2 | no limit | no limit |
| Chance to trade | 30% | 60% | 85% | 95% |
| Report delay, s | 2.0 to 3.0 | 1.2 to 2.0 | 0.8 to 1.3 | 0.5 to 0.9 |
| Delay before obeying a new order, s | 1.0 to 2.5 | 0.6 to 1.5 | 0.3 to 0.9 | 0.2 to 0.6 |
| Longest hold before getting bored, s | 8 to 15 | 12 to 25 | 15 to 40 | 15 to 45 |
| Gathers before attacking | no | sometimes (50%) | yes | yes |
| Pretend defuse | 0 | 0 | 15% | 35% |
| Checks after-plant spots before defusing | no | nearest one | all on the way | all on the way |

- **The hit limit must be honest:** do not change bullets on the server. Bots without the "ticket" aim with double error, or cover another angle. The ticket passes on after 0.4 s or when the holder loses sight. Easy and medium only.
- **Personality:** give each bot in a team slightly different values: +-10% reaction and aim, and an aggression of 0.2 to 0.8 that decides who goes first and who stays back. This breaks the clone look for free.

### Gaps
- Nobody documents what Skill, Aggression and Teamwork do inside the game. Only the names and values are public.
- No measured hit rates per level were found for any CS bot.

---

## 6. What does it cost, and what is realistic in JavaScript for nine bots at 60 Hz?

### Takeaway
Thinking, looking and steering for ten bots costs about 0.2 to 0.6 ms per step on the laptop, so nine bots are realistic. **The present `findPath()` is not:** on a 60 x 50 m map it took 6 to 9 ms in the middle case and up to 97 ms in the worst. Replace it with precomputed distance fields, where planning costs nothing during a round.

### Cited Findings
- **One search can serve everyone** heading to the same goal: store in every cell the distance to the goal, and each unit steps to the neighbour with the smallest number. Units pushed off their way need no new search — [Red Blob Games](https://www.redblobgames.com/pathfinding/tower-defense/) [read]
- Looking up a precomputed path is routinely ten times faster than the best A*. The table grows with the square of the places; splitting a map into zones cuts it about 50 times in the chapter's example — [Game AI Pro ch. 17](http://www.gameaipro.com/GameAIPro/GameAIPro_Chapter17_Pathfinding_Architecture_Optimizations.pdf) [read]
- A* quality matters enormously: on one map student versions took from 0.2 ms to over 20 ms, average 2.5 ms. **Reserving memory during the search alone can make it ten times slower** — [same](http://www.gameaipro.com/GameAIPro/GameAIPro_Chapter17_Pathfinding_Architecture_Optimizations.pdf) [read]
- Do not run many searches in small slices side by side, and do not cache whole paths — [same](http://www.gameaipro.com/GameAIPro/GameAIPro_Chapter17_Pathfinding_Architecture_Optimizations.pdf) [read]
- Choosing positions: throw out candidates with cheap tests, sort by cheap scores, then cast rays from the best downwards until one passes. In many games rays are the largest cost of the whole AI. Limit them per frame — [Game AI Pro ch. 26](http://www.gameaipro.com/GameAIPro/GameAIPro_Chapter26_Tactical_Position_Selection.pdf) [read]
- Paragon: all bots use one behaviour tree with different parameters, a danger map of 5 x 5 m squares, and a ready-made flow field for walking down the lanes instead of path searches — [Game AI Pro 3 ch. 32](http://www.gameaipro.com/GameAIPro3/GameAIPro3_Chapter32_Paragon_Bots_A_Bag_of_Tricks.pdf) [read]
- The learned CS movement model renews movement every 125 ms: about 7 to 8 ms per query for all players on one core, about 0.5 ms per step on average — [Durst et al. 2024](https://arxiv.org/html/2408.13934v1) [read]
- YaPB thinks 40 times a second by default when its limiter is used — [settings page](https://yapb.github.io/docs/en/configuring/cvars/) [read]

**Timings made for these notes** [measured]. Method: unmodified copies of `src/shared/nav.ts` and `collision.ts` in a scratch folder, Node 24.11.1, the owner's Windows laptop, nothing deployed. Two maps: the present one (37 x 25 m, 43 solids, 2,428 walkable cells of 0.5 m) and an **invented 60 x 50 m map with 110 solids** (8,456 cells). The first group was run twice; the runs differed by up to 1.8 times.

| Operation | Present map | 60 x 50 m map |
|---|---|---|
| Build the grid once | 70 to 106 ms | 166 to 174 ms |
| `findPath()`, random pairs, middle | 1.5 to 2.1 ms | **6.4 to 8.0 ms** |
| `findPath()`, 95th percentile | 4.8 to 7.4 ms | **20 to 27 ms** |
| `findPath()`, worst | 11 to 17 ms | **43 to 56 ms** (97 ms in a third test) |
| `clearView()`, one ray | 0.0025 to 0.0046 ms | 0.0065 to 0.0085 ms |
| `walkable()`, random pair | 0.044 to 0.056 ms | 0.124 to 0.127 ms |
| `findCover()`, middle / worst | 0.012 / 1.5 ms | 0.018 / 5.4 ms |
| A* on the same cells, arrays reused, neighbour table | 0.08 ms, 95%: 0.4 to 0.8 | **0.19 to 0.21 ms**, 95%: 0.9 to 1.0 |
| One distance field over the whole map | 0.5 ms | 1.1 to 1.9 ms |

| Only measured on the 60 x 50 m map | Result |
|---|---|
| Share of `findPath()` spent in `straighten()` | about 75% (6.9 of 9.3 ms in the middle case) |
| Straight-line check on the grid instead of on the solids | 0.0016 ms instead of 0.12 ms, same answer in 99.5% of 2,000 pairs |
| 40 distance fields, 16-bit numbers | 74 ms once, 972 KB |
| Following a field with a look-ahead of 12 cells | 0.009 ms per decision, found a step in all 20,000 tests |
| Visibility table, 2,179 squares of 1 m | 580 KB as bits, about **18 s to compute** (extrapolated from a quarter of it) |
| One whole step: 10 bots steer, a quarter of them look at 5 enemies with 3 rays | middle 0.23 ms, 95% 0.61 ms, worst 3.2 ms |

### Inferences

**Why it is urgent.** At round start, at the plant and on a loud shot, all bots replan in the same step. Nine calls of 6 to 8 ms are 54 to 72 ms in the middle case, against 16.7 ms per step: a visible hitch for every player.

**Recommended navigation**
1. **One distance field per named place** (25 to 40, plus plant spots if wanted), built once when the map loads. Walking to a place = follow falling numbers. No search at all during the round.
2. For a goal that is not a place (dropped bomb, last seen position): build **one** field, shared by the team, at most one per step (about 2 ms). Or follow the field of the nearest place and walk the last metres directly.
3. Steer like Valve: look 6 m ahead along the field, aim for the furthest cell with a free straight line **on the grid**. This replaces `straighten()`.
4. Smallest possible first step if the fields come later: use the grid check inside `straighten()`, and reuse the arrays in `findPath()`. By the numbers above this should bring a call from about 8 ms to well under 1 ms.
5. Build the grid and the fields (about 250 ms together on the laptop) in the lobby, one field per step, or bake them into a file with the map. **Bake the visibility table**; 18 s is far too long for the server.
6. For variety, build two versions of the fields for attackers: normal costs, and costs raised by 30% on the main route.

**Ray budget** with 5 against 5 (50 directed pairs, 3 rays each)

| How often | Rays per second | Cost per step (laptop, 0.0065 to 0.0085 ms per ray) |
|---|---|---|
| Everything every step | 9,000 | 1.0 to 1.3 ms |
| 15 times a second, spread | 2,250 | 0.24 to 0.32 ms |
| Same, after distance and view-cone tests (104 of 360 degrees) | about 700 to 1,000 | about 0.1 ms |
| Current target every step, others 15 times a second | plus up to 1,800 | plus 0.2 to 0.25 ms |

Recommendation: the last two rows together. The added wait of at most 67 ms is far below any reaction time; subtract the average of 33 ms from the reaction time to stay exact.

**Schedule** [start]

| Work | How often | When |
|---|---|---|
| Buttons, aim, recoil, hold or release fire | every step | all bots |
| Look for enemies | every 4th step | `(tick + seat) % 4 == 0` |
| Steering decision along the field | every 7th step (about 117 ms, close to the 125 ms used for human-like keys) | staggered by seat |
| Own decision: hold, move, reload, cover | 5 times a second and on own events | staggered |
| Team planner | twice a second and on events, collected for 100 ms | attackers and defenders on different steps |
| `findCover` or a new field | at most **one per step** for the whole room | queue; a waiting bot keeps its old way |

**Expected total for ten bots:** about 0.3 to 0.8 ms per step on the laptop including the planner, without the movement of ten bodies. If Cloudflare's processors are 2 to 3 times slower (an assumption, as in the project's networking notes), 1 to 2.5 ms of 16.7 ms.

**Things in the present code that will break with a larger map or more players** [code, as read on 29 December 2026 at about 22:50; the source was being changed by somebody else at the same time, for example `map.json` moved to `src/shared/maps/depot.json`, so check each point again]
- `hear()` and `guess()` limit positions to +-17 / +-11 m and +-17.5 / +-11.5 m, the size of the present hall. Take the limits from the map.
- `start()` looks for the middle with `|x| < 9`. Replace by the team plan.
- `Bot` knows exactly one enemy (`players[1 - seat]`), one `sights` list and one `known` place. Needs one memory per enemy, and a choice of target: nearest to the crosshair first, then nearest, then the one shooting at it. Keep a target for at least 0.4 s.
- `nav.ts` builds one grid from the global `MAP`. With three maps the grid and the fields must belong to a map object.
- `reachable()` starts at the first spawn. Test that every spawn, site and spot is reachable.
- `allSpots()` picks 20 places automatically; with hand-made places it can go.

**Order of work**
1. Fields and grid check, with a timing test: 9 bots replanning in one step must stay under 4 ms.
2. Several enemies per bot, friend or foe, looks spread over steps.
3. Named places and spots on one map, defenders with holds and rotation.
4. Attack plans, carrying, planting, after-plant spots.
5. Retake and defuse logic, then the human rules.
6. 200 automatic bot rounds per size; check win share, plants, and that no bot stands still for 20 s without holding a spot.

### Gaps
- Nothing was measured on Cloudflare. The clock stands still there during calculation, so use its CPU profiling, as the project's networking notes say.
- The 60 x 50 m map was invented with random walls. Real maps may have longer detours; repeat the test on the final maps.
- The laptop may slow itself down under load, so treat the numbers as rough. The relation between the methods is reliable, the absolute values less so.
- No published CPU budget for the official CS bot was found.
