# Build team rounds around your rules

Your rules hold up well against CS2 and VALORANT, and none of them needs to change. The biggest design win is the map: if A, B and C form a triangle, any corner can be the attackers' start, and that zone closes for the round, so one map gives three fair starts that follow your planting rule exactly. The 6-6 rule also works. It behaves like VALORANT's ranked overtime with a limit, and a match can never pass 15 rounds. Realism depends mostly on things players do not see directly: a server that never sends hidden enemies, bots that report places instead of exact positions, and hit shapes that ignore looks. Phones need their own controls and their own graphics level, and two of today's graphics features may fail on iPhones. The largest risk is hosting: with ten people, the free Cloudflare plan allows either about 1.9 match-hours a day or about 6 minutes, and no official text says which. Nothing here was tested on a real phone or in a real 5v5 match.

**How to read this.** A link means the fact was read at the source, unless the text says otherwise. Links to wiki.playvalorant.com lead to a community wiki on Riot's site, not to Riot's own text. Numbers without a link are starting values or calculations for this project, to be tuned by playing. "Working copy" means the project files as read between 23:05 and 23:11 on 29 December 2026, while other work was changing them. "Done" means the code exists there, not that I tested it.

| Your rule | How to build it | Working copy |
|---|---|---|
| 6 rounds, then swap | Team 1 attacks rounds 1 to 6, Team 2 rounds 7 to 12 | Done in `match.ts` |
| First to 7, or 8 after 6-6 | Rounds 13 to 15, sides change every round | Done |
| Plant in A, B or C, not at the attackers' start | Each start layout names one closed zone | Rule done; Depot has only A and B |
| Two more maps, varying starts | Two triangle maps with three layouts each | Not started |
| Owner picks the map, or random | Server draws it; everybody loads before the countdown | Message format done; only Depot to choose |
| Minimap top right, expandable | M key or tap opens the whole map | Server data done; drawing not checked |
| No helmet in pistol rounds | Rounds 1 and 7: hide the model and shrink the head shape | Done |
| Two knife strikes kill | 50 damage, armour ignored | Done |
| Right mouse aims only while held | Send the button state; release when the window loses focus | Done |
| Design your character | Body, face and skin tone, never the hit shape | Data started in `look.ts` |
| Phone friendly | Touch layout, phone graphics level, reconnect | Not started |
| No Credits button | "Licences" link inside Settings | Button still there |

## Six rounds each, then a capped overtime

CS2 and VALORANT share one skeleton. One team plants, the other defuses, and a planted bomb replaces the round clock. After the plant, killing every attacker is not enough: [the defenders must still defuse](https://wiki.playvalorant.com/en-us/Unrated). The games differ mainly in timing, and short modes shorten the round rather than the bomb.

| | CS2 5v5 | VALORANT Unrated | Duel FPS |
|---|---|---|---|
| Wait before the round | [15 s](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/game/csgo/cfg/gamemode_competitive.cfg), 20 s in matchmaking | [30 s, or 45 s at the start of a half](https://wiki.playvalorant.com/en-us/Unrated) | 5 s, or 8 s at a side swap |
| Time to plant | [115 s](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/game/csgo/cfg/gamemode_competitive.cfg) ([90 s in 2v2](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/game/csgo/cfg/gamemode_competitive2v2.cfg)) | [100 s](https://wiki.playvalorant.com/en-us/Unrated) | 75 s (1v1, 2v2), 90 s (3v3), 100 s (4v4, 5v5) |
| Plant | [3.2 s](https://gamertagmythras.com/blog/counter-strike-2/cs2-bomb-timer-defuse-blast-guide) (third-party site) | [4 s](https://wiki.playvalorant.com/en-us/Spike) | 3.2 s |
| Bomb timer | [40 s](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/DumpSource2/convars.txt) | [45 s](https://wiki.playvalorant.com/en-us/Spike) | 40 s |
| Defuse | [10 s, or 5 s with a kit](https://gamertagmythras.com/blog/counter-strike-2/cs2-bomb-timer-defuse-blast-guide) | [7 s, saved at halfway](https://wiki.playvalorant.com/en-us/Spike) | 7 s, nothing saved, no kits |
| Tie | [One overtime](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/game/csgo/cfg/gamemode_competitive_tmm.cfg) of [6 rounds](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/DumpSource2/convars.txt) | [One decider round](https://wiki.playvalorant.com/en-us/Unrated) | Up to 3 extra rounds |

**Your 6-6 rule is a good one.** VALORANT's ranked mode plays pairs of rounds, one on each side, and [a team must win both](https://wiki.playvalorant.com/en-us/Competitive), so it can go on for a long time. With first to 8, winning both extra rounds gives 8-6, and splitting them gives 7-7 and one last round. For two equal teams, about 23% of matches reach 6-6, about 11% reach round 15, and the average is 11.4 rounds. At roughly a minute per round, expect about 12 minutes. The longest possible match is about 31 minutes in 1v1 and 38 minutes in 5v5.

One small unfairness remains: the team that attacks first also attacks in round 15. The working copy already plays rounds 13 and 14 on the same start layout, which is fair. If bot tests show one side winning clearly more than half its rounds, draw the side for round 15 at random and show it.

**Decide each server step in a fixed order.** Apply damage first, then finished plants and defuses, then the explosion, then eliminations, then the clock. A defuser who dies in that step does not finish. A living defuser wins a tie with the explosion. If everybody dies at once without a plant, the attackers win, as in [the rebuilt Counter-Strike 1.6 code](https://github.com/rehlds/ReGameDLL_CS/blob/master/regamedll/dlls/multiplay_gamerules.cpp). No official CS2 or VALORANT text settles that last case. What matters is that only one team can ever win, and the working copy follows this order.

**Planting must feel physical.** The player stands still on solid ground, holds a key and cannot shoot. Letting go loses all progress; taking damage does not. CS2 [lowers the gun during a defuse and delays the first shot by 150 ms](https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1813674388884503), which punishes a late reaction and is worth copying. Enemies hear bomb sounds from 22 m in the working copy, which is a fair start. Let the beeps speed up from one per second to more than six, and change the tone at 7 seconds left, when a full defuse is no longer possible. CS2's newer explosion [weakens around corners and does not pass through walls](https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1836506165581825). Without money, surviving the blast changes nothing in the next round, so keep the explosion simple. One time saver is worth copying from CS2's Retakes mode: [finish the defuse at once](https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1848557880481353) when no attacker is alive and enough time is left.

**Leave money out.** VALORANT's Spike Rush has [no shop and a pistol first round without shields](https://wiki.playvalorant.com/en-us/Spike_Rush), which is close to your plan. Rounds 1 and 7 are pistol and knife without helmets; every other round, overtime included, uses full equipment. Two knife strikes of 50 match [VALORANT's normal slash](https://wiki.playvalorant.com/en-us/Tactical_Knife). Keep at least 0.5 s between strikes, because the 1.7 m reach is already longer than in CS 1.6, and leave out the instant kill from behind that both games have.

## One triangle gives three fair starts

In both games each team keeps one fixed base per half, and the variety is only which nearby point a player gets. Valve [reduced those points in 2024](https://www.ginx.tv/en/cs2-spawn-changes), and removing one of them [made a known rush harder](https://blast.tv/article/cs2-update-29th-feb-2024). So moving the whole base every round is your own idea, not a copy, and each start must be fair by itself.

**Place A, B and C about 60 m of walking apart.** The attackers start at one corner, which is closed. The defenders start halfway between the other two, about 30 m from each. Add a central yard as the third route. The layout then has three lanes, in line with the common advice of [two or three main paths with one chokepoint each](https://www.worldofleveldesign.com/categories/csgo-tutorials/csgo-how-to-design-gameplay-map-layouts.php).

| Walking at knife speed (6.35 m/s) | Target | Why |
|---|---|---|
| Attackers to either open zone | 55 to 65 m, 8.7 to 10.2 s | VALORANT maps measure 7.9 to 21.3 s; ours are smaller |
| Defenders to either open zone | 26 to 34 m, 4.1 to 5.4 s | About half the attackers' time |
| Attackers to a chokepoint | 38 to 45 m, 6.0 to 7.1 s | First contact comes quickly |
| Defenders to the same chokepoint | 1 to 2 s earlier | [Attackers arriving first unbalances a map](https://www.worldofleveldesign.com/categories/csgo-tutorials/csgo-from-top-down-layout-to-bsp-block-in-workflow.php) |
| Between the open zones | 55 to 65 m | At most about 12 s with the rifle |

The VALORANT times were measured for this research from [public map data](https://valorant-api.com/v1/maps), with errors of around 10%.

My geometry check found two traps. First, defenders who must run through a zone to reach its chokepoint need about 48 m, or 7.6 s, and arrive a second **after** the attackers. Each defender start therefore needs its own connector of at most 36 m to each chokepoint. Second, every side of the triangle is attacked from both ends in different rounds, so it needs a chokepoint near both ends.

**The bomb timer fits this size.** In the worst case a defender runs 65 m with the rifle (12 s) and defuses (7 s), which leaves about 21 of the 40 seconds for the fight.

Aim for an outer size of about 72 x 64 m and 2,000 to 2,600 m² of floor. Keep most sightlines under 32 m and none above 35 m, because the rifle kills with one headshot out to 30 m. Main lanes should be 4 to 5 m wide and doors 1.6 to 2 m. Plant zones of 8 to 11 m per side are easy to find and still possible to guard. For 1v1 and 2v2, move both starts forward and close side rooms, but **leave both zones open**. Closing one would be easier for a lone defender, and VALORANT did it in [a 5v5 mode with one open site](https://playvalorant.com/en-us/news/game-updates/valorant-patch-notes-12-00/), but it narrows your rule. Test your version first.

**Depot suits small teams only.** It has 864 m² including walls and boxes, which is about 86 m² per player in 5v5. The six VALORANT maps measured have 540 to 710 m². Its two zones are equally far from both starts, so the defenders get no head start. I suggest that "Random" skips Depot for 4v4 and 5v5, while the owner can still choose it.

**Vary the starts without luck deciding rounds.** Shuffle players over 8 points per area that differ by at most 0.8 s to any chokepoint. Use the same list of layouts in both halves, as the working copy does. Also forbid the same layout three times in a row: with free draws, about one half in three would contain such a run.

**Realism comes from light and surfaces, and readability from restraint.** Riot keeps most detail [below about 0.3 m or above 2.7 m](https://playvalorant.com/en-gb/news/dev/the-birth-of-ascent/), so heads stand out. It also [calculates map light in advance](https://www.riotgames.com/en/news/valorant-shaders-and-gameplay-clarity), which you already do. Add small rounded edges, dirt where walls meet floors, and one clear light direction per area. Give each zone its own landmark. Two original themes that suit box-shaped collision are a river-port brickworks in late sun (kiln hall, loading dock, chimney yard) and a mountain observatory in cool daylight (turbine hall, library, greenhouse). Paint large letters on walls and floors, and show the closed zone with a crossed-out letter. Draw both plans from the numbers above, never from another game's radar picture.

## Bots fill seats, people carry the bomb

CS2 Casual is the right model for a room of friends. It [fills the match to ten with bots](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/game/csgo/cfg/gamemode_casual.cfg), and by default [bots leave to make room for people](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/DumpSource2/convars.txt). A bot never gets the bomb while a person is on its team, but it may still plant and defuse. Competitive forbids bots those tasks, and [players in one Steam thread](https://steamcommunity.com/app/730/discussions/0/648816742952029049) complained about bots that would not defuse. Copy the Casual setting.

**The lobby** needs two columns of five seats plus four spectator places. The room owner sets size, map or random, bots and their level, and what spectators see. If the owner leaves, the role passes to the person who has been there longest. In 1v1, keep the 30-second pause when somebody disconnects. In larger matches do not pause: a bot takes over the same body at once, and the person takes it back on return. Do not let dead players take over bots, because it gives one person two lives; a PC Gamer writer suspected [exactly that abuse](https://pcgamer.com/counter-strike-global-offensive-removes-bots-from-competitive) in CS:GO.

**Give each bot team one planner.** It picks a plan such as a grouped attack, a split, a rush or a slow start, then hands out positions. Killzone 3 shipped with the same idea: [a commander, squads and individuals](http://www.gameaipro.com/GameAIPro/GameAIPro_Chapter29_Hierarchical_AI_for_Multiplayer_Bots_in_Killzone_3.pdf). A CS:GO study found that the built-in bots [abandon good defensive positions](https://arxiv.org/html/2408.13934v1) significantly more often than people do, so make each bot hold its place for at least 12 seconds unless something happens. When a teammate sees an enemy, others should learn the **place name after a delay**, never a coordinate. That one rule separates a believable team from one that seems to read minds. The planner now being written waits the same 0.9 s at every level, so make this delay depend on the level.

**Slow the bots down for team rounds.** Several bots can shoot one player at once, so the duel settings are too hard. CS2's own file gives [0.6 s, 0.4 s and 0.2 s](https://raw.githubusercontent.com/SteamDatabase/GameTracking-CS2/master/game/csgo/pak01_dir/botprofile.db) for normal, hard and expert. People need about [0.38 s when they must first tell friend from enemy](http://www.gameaipro.com/GameAIPro2/GameAIPro2_Chapter05_Agent_Reaction_Time_How_Fast_Should_An_AI_React.pdf). Your expert bot can react in 128 ms when alert. That beats the 190 to 220 ms that people average even for a target they expect.

| Team rounds | Easy | Medium | Hard | Expert |
|---|---|---|---|---|
| Reaction, ms (now) | 750 (620) | 520 (430) | 360 (290) | 250 (200) |
| Fastest possible, ms | 450 | 320 | 230 | 180 |
| Delay of teammate reports, s | 2.0 to 3.0 | 1.2 to 2.0 | 0.8 to 1.3 | 0.5 to 0.9 |
| Bots on target against one person | 1 | 2 | no limit | no limit |

"On target" must stay honest: the server never changes bullets, and the other bots simply aim worse or watch another angle.

**Speed is solvable.** On this laptop, the committed path search took 6 to 8 ms per call on an invented 60 x 50 m map, and 43 to 56 ms in the worst case. Nine bots replanning together would freeze a 16.7 ms step. Stored walking distances to each named place cost about 0.009 ms per decision, and the working copy is already moving to them. Nothing was measured on Cloudflare itself.

**Spectators are a fairness choice.** CS2 lets dead competitive players [watch only their own team](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/game/csgo/cfg/gamemode_competitive.cfg) and delays its broadcast by 105 seconds. VALORANT coaches are [locked to one team](https://playvalorant.com/en-us/news/game-updates/valorant-patch-notes-2-08). The working copy shows spectators both teams live, so a friend on the same voice call could give positions away. I recommend "one team, live" as the default, with "both teams, 30 s late" as an option for the room owner.

## Hide enemies before drawing the minimap

A minimap is only honest if the server is. Riot's rule is that [the server does not tell you where an unseen enemy is](https://www.riotgames.com/en/news/demolishing-wallhacks-valorants-fog-war). The committed version sends the opponent's exact position all the time, so a modified browser could show it through walls. The working copy fixes this with a new `vision.ts`, and it correctly uses **two tests**: a generous one for who is sent at all, and a strict one for who appears on the map.

The generous test looks slightly too tight on paper. It allows about 1.1 m to each side and 0.2 s of movement, or 1.3 m at full speed. My calculation needs 1.6 m at 100 ms ping and up to 2.1 m at 150 ms. Too small a margin makes enemies pop out of nowhere, which hurts honest players most. Before changing the value, run bot matches with 150 ms of added delay and count every visible enemy that is missing from the data. The target is zero.

**Copy how CS2's radar behaves.** By default it [rotates with you and keeps you in the centre](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/DumpSource2/convars.txt), and [shows the full map with the scoreboard](http://dmarket.com/blog/cs2-radar-settings/index.html). For Duel FPS, put a square of about 238 px at 1080p in the top right, covering about 36 m, and move the kill messages below it. M opens the whole map without rotation; offer both hold and toggle. On a phone, use 96 px and a tap. Draw the picture once from the collision boxes, so the map can never disagree with the walls.

| On the map | Look | Rule |
|---|---|---|
| Teammate | Disc with a pointer, own colour | Always |
| Enemy in sight | Filled diamond, orange-red | Only while a living teammate really sees them |
| Enemy last seen | Hollow diamond, fading | Frozen for 3 s, never updated |
| Bomb | Yellow square; ringed when planted | Attackers always; defenders once planted, or while they see it |
| Zones | Letters; the closed one crossed out | Always |

No reliable source gives the real number of seconds for the last-seen mark in either game, so 3 s is our own value. Use shapes as well as colours, as [Xbox's accessibility guide](https://learn.microsoft.com/en-us/gaming/accessibility/xbox-accessibility-guidelines/103) advises. One detail needs a decision: a team is now called "Team Orange", while the enemy marks proposed here are orange-red. Colour markers by friend or enemy, not by team name.

## Looks may change, hit shapes may not

VALORANT gives every agent [the same health and hit area](https://dexerto.com/valorant/valorant-dev-explains-every-agent-same-stats-hitbox-1336740). Your server already uses fixed shapes, so the rule is simple: **fit each body to the shapes, never the shapes to the body.** Scale the female model's vest and shoulders to fill them, or shots beside a thin body will count as hits.

Use the same free library as today. Microsoft Rocketbox contains `Military_Female_02`, which wears nearly the same helmet, vest and uniform as your current `Military_Male_04`, under [the MIT licence](https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/master/LICENSE.md). Two things must be checked after download: the bone names, and whether hair or a finished scalp exists under the helmet. The second matters because your pistol rounds remove the helmet. If the scalp is bare, add a cap that stays inside the smaller head shape and cannot be mistaken for a helmet.

**Choose looks in the lobby** with five simple choices: body (two pictures), face, skin tone (ten buttons), cap or bare head, and outfit pattern. Add a "Random" button and save the choice on the device. For skin, start with one finished head picture per tone. The current picture is 169 KB, so ten tones for two faces take about 3.4 MB on the server, and a browser loads at most ten. Every tone can then be checked by eye in the map's light. Multiplying the texture by a colour does not work: in a small test, the lightest tone came out darker than the original skin.

There is one catch. The working copy uses the ten Monk Skin Tone colours, which are reported to be [under CC BY 4.0](https://en.wikipedia.org/wiki/Monk_Skin_Tone_Scale) and would need another credit. They are also screen swatches rather than realistic surface colours. Choosing your own ten values by testing in the game solves both problems.

**Lock these to the role:** uniform and vest colour show attack or defence, so they change at the side swap. A thin edge light shows friend or enemy. VALORANT uses [red for enemies and blue for allies](https://www.riotgames.com/en/news/valorant-shaders-and-gameplay-clarity), stronger with distance. Offer red, yellow and purple for colour-blind players, and hide the light wherever the body is hidden.

Ten soldiers of about 14,000 triangles each are realistic on laptops. On phones, use a simpler mesh and merge each soldier into two or three materials. No measured phone frame rates were found.

## Phones need their own controls and graphics

Mobile shooters agree on the layout. The left thumb moves a stick, and [dragging on the right side looks around](https://blog.activision.com/call-of-duty/2019-10/Getting-a-Grip-on-the-Call-of-Duty-Mobile-Controls). Apple advises showing the stick [where the thumb lands](https://developer.apple.com/design/human-interface-guidelines/game-controls.md) and moving the camera by direct touch, not with a second stick. Your message format needs no change: the stick becomes eight directions, and a small push means silent walking. Make combat buttons at least 56 px wide, with 72 px for fire, and let a finger that starts on the fire button also turn the view.

**Aiming needs your decision.** Your hold rule stays exactly as it is for the mouse. On a phone, holding "aim" uses the right thumb, which leaves no thumb for the fire button. I suggest a touch-only default: a short tap stays on until the next tap, and a long press aims until release. "Hold only" would remain in the settings.

**iPhones limit the page.** iPhone Safari still has [no fullscreen for games](https://bugs.webkit.org/show_bug.cgi?id=206854) and [no way to lock the screen direction](https://unpkg.com/@mdn/browser-compat-data@8.1.14/data.json). Show "Turn your phone" in portrait, and design for about 350 px of height. Android Chrome allows both after a tap. Phones also freeze pages in the background; Chrome has announced [one minute](https://groups.google.com/a/chromium.org/g/blink-dev/c/NXZ_aTNzR2w). A phone call must therefore lead to a normal reconnect, not a lost seat.

**Fix two graphics problems before the first phone test.** Both come from reading code and bug reports and were not reproduced. The Medium level runs the corner-shading effect at half resolution, and n8ao 2.1.0 in that mode [crashed the graphics on iPads with A13 and A14 chips](https://github.com/N8python/n8ao/issues/59). You use 2.1.2, and an iPhone would start on Medium. In addition, three.js r187 stores bounced light in a format that only [about 58% of iOS and 77% of Android reports](https://web3dsurvey.com/webgl2/extensions/OES_texture_float_linear) can read smoothly, so characters may look too dark. The same light grid is also fixed to Depot's size in `lighting.ts`, so light on characters will be wrong on any larger map.

| | Phone | Tablet |
|---|---|---|
| Pixel ratio | 1.0 on weak phones; 1.25, rising to 1.5 if stable | 1.0 to 1.25 |
| Corner shading and bloom | Off | Off; bloom optional |
| Player shadows | Round blob, or one small shadow light | One shadow light |
| Baked light pictures | 1024 (8.4 MB each) | As on PC (33.6 MB each) |
| Frame rate | 60; accept a stable 30 | 60 |

Load only the chosen map and free the old one first. For fairness, show a phone or mouse icon beside each name. Call of Duty: Mobile [separates players by input](https://blog.activision.com/call-of-duty/2019-11/Announcing-Controller-Support-for-Call-of-Duty-Mobile), which makes no sense in a private room. A mild aim help is enough: looking slows by 40% near a **visible** enemy, for touch only, and the room owner can switch it off. It must never bend a bullet.

## Hosting and licences can still stop you

**The free plan may not carry 5v5.** Cloudflare counts [20 incoming messages as one request](https://developers.cloudflare.com/durable-objects/platform/pricing/index.md) for billing, but does not say whether this applies to the free limit of 100,000 a day. If it does not, a single 5v5 match with ten people would hit the limit.

| People playing | Free, if 20:1 applies | Free, if it does not | Paid plan |
|---|---|---|---|
| 1 with bots | 18.5 h a day | 56 min | 0.7 US cents per hour |
| 2 | 9.3 h | 28 min | 0.7 cents |
| 10 | 1.9 h | 6 min | 1.4 cents |

The paid plan has [a minimum of 5 US dollars a month](https://developers.cloudflare.com/workers/platform/pricing/index.md) and removes the daily limit. Bots add no messages. First let dead players send 2 messages a second instead of 30, which costs nothing and changes nothing in play. Then run the planned test of the free limit at a time you choose, because it can block the site until 08:00 Malaysia time.

**You can remove the Credits button, but not the credits.** The rifle, pistol, footsteps and some other sounds have licences that require naming the author. CC BY 4.0 allows this [through a link to another page](https://creativecommons.org/licenses/by/4.0/legalcode.en), so a "Licences" link inside Settings is a reasonable place. It must also be reachable from the invite page, because your friend never sees your main page. Deleting the credits ends the licence. The footstep pack is the most fragile, because its older version [does not come back automatically](https://creativecommons.org/licenses/by/3.0/legalcode.en), so replace it first with free CC0 recordings. Poly Haven's [Service Pistol](https://polyhaven.com/a/service_pistol) (CC0) could replace the pistol. No equally good CC0 rifle was found. This is general information, not legal advice.

I found no evidence that credits make copying easier; they only name other people's public files. What protects the game is a private repository and rules that run on the server. A `public/_headers` file, which is missing today, would also stop other sites from [showing your game in a frame](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/frame-ancestors).

**Build in this order**, and finish each step before the next.

| Step | Work | Passes when |
|---|---|---|
| 1 | Seats, rounds, bomb and hidden enemies on Depot | No visible enemy is missing at 150 ms added delay |
| 2 | Lobby, spectators, minimap, bot takeover | Somebody leaves and returns without a pause in 2v2 |
| 3 | First triangle map as plain boxes, with team bots | 200 bot rounds per size; attackers win 45 to 55% |
| 4 | Second map, then final light and surfaces for both | Every layout passes its time checks |
| 5 | Characters | Head and body match the hit shapes for every look |
| 6 | Phone controls and graphics | 15 minutes on a real iPhone and a real Android phone |

**Five decisions are yours.**

| Question | My suggestion |
|---|---|
| Aiming on phones | Short tap stays on, long press holds |
| What spectators see | One team, live |
| Depot in "Random" for 4v4 and 5v5 | Leave it out |
| Free or paid hosting | Run the limit test first |
| Labels for the two bodies | Pictures, with "Male" and "Female" if you want words |

## Conclusion

The research changes how to see the work. The bomb rules look like the main feature, but they are nearly finished. The two maps are the real project, because fair starts, bot behaviour and phone speed all depend on them. A plain box version of one triangle map, played by bots for a few hundred rounds, will teach more than any further reading. No source gives win rates for a bomb mode in 1v1, and no established 1v1 version was found.

That is also the weakest point of the plan. A lone defender guarding two open zones may lose too often, even with a start halfway between them. If the test shows that, move the defender's start or shorten the defuse before you touch your own rules.
