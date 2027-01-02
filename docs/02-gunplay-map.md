# Gunplay, movement, map and rounds

Labels: **[read]** checked in research, **[seen]** search only, **[start]** project starting value to tune.

CS:GO numbers here are **targets for feel**. Ship original weapon names, spray pattern, map, models and sounds.

## Best sources

- [How CS:GO spray works](https://mr-aleks.github.io/spray.html) [read]: recoil and inaccuracy as two systems
- [CS:GO Mapper's Reference](https://developer.valvesoftware.com/wiki/CS:GO_Mapper%27s_Reference) [read]: player size, jump height, cover sizes
- [Making a gun come to life](https://www.theastronauts.com/2019/03/making-gun-come-to-life/) [read]: gun feel
- [splewis multi-1v1](https://github.com/splewis/csgo-multi-1v1) [read] and [Mapcore: how to make 1v1 maps](https://www.mapcore.org/forums/thread/19395-how-to-make-1v1-maps/) [read]: duel maps
- [Community weapon sheet, 2019](https://docs.google.com/spreadsheets/d/1WiQCyE3wmlMrDZzJoPGcN_0A-2nO5e3JyTG762RCouc/export?format=pdf) [read]: per-weapon data. It does not state its game version and has some internal conflicts
- [AK-47 page](https://counterstrike.fandom.com/wiki/AK-47) [read]: speeds and damage by body part
- [How inaccuracy works in CS:GO](https://cs.money/blog/esports/how-inaccuracy-works-in-csgo) [seen]

## Movement

Scale: 1 Source unit = 0.0254 m, chosen so the player is human-sized.

| Value | Use |
|---|---|
| Run with rifle / pistol | 5.46 / 6.10 m/s |
| Walk / crouch (rifle) | 2.3 / 1.85 m/s. Walking is silent. CS:GO walks at 2.84 m/s; the user asked for a little faster than crouching |
| Collision shape | upright cylinder, radius 0.40 m, height 1.83 m standing, 1.37 m crouched. Flat-bottomed, so a rounded base cannot slide up onto cover |
| Eye height | 1.63 m standing, 1.17 m crouched |
| Step height | 0.46 m, on the ground only. No stepping while airborne |
| Crouching in the air | does not lift the feet, or players could climb head-peek cover |
| Gravity / jump speed | 20.3 m/s² / 7.5 m/s (jump about 1.4 m) |
| Friction / acceleration / stop speed | 5.2 / 5.5 / 2.03 m/s |
| Lowest speed used in the acceleration line | 2.84 m/s. With the crouch speed itself, friction wins and a crouched player only reaches 0.74 m/s |

Gravity is about twice real life on purpose; real gravity feels floaty. Apply half before the move and half after: one full step gives a 1.32 m jump instead of 1.385 m. Sources disagree slightly on acceleration (5 to 5.6) and friction ([5.2](https://developer.valvesoftware.com/wiki/Sv_friction) [read], or 5 in a [2018 settings dump](https://gist.github.com/mumixam/3111f1cfd453b23d519b) [read]).

Ground movement, every fixed step (standard Quake/Source form):

```
speed = |v|                      // skip friction when speed is 0
drop  = max(speed, stopSpeed) * friction * dt
v    *= max(speed - drop, 0) / speed
add   = wishSpeed - dot(v, wishDir)
if add > 0: v += wishDir * min(accel * dt * wishSpeed, add)
```

In the air: no friction, acceleration 12, and wish speed capped at about 0.76 m/s in the `add` line.

**Counter-strafe unit test:** pressing the opposite key takes rifle speed below 34% in **70 to 90 ms**. Only releasing the key takes about 200 ms. This is the most important movement test.

## Shooting

**Recoil** is the same pattern every time and can be learned. **Inaccuracy** is a random cone on top, depending on movement, stance and fire rate. Combine them only when making the bullet direction:

```
aim  = viewAngles + recoilPattern[shotIndex]
cone = base + stance + moving + air + landing + recentShots
dir  = aim direction, offset by r = cone * rand(), angle = 2π * rand()
```

- `moving` is 0 below 34% of max speed, then ramps up.
- Recovery: `inaccuracy * 0.1^(time / recoveryTime)`.
- Next shot: `next = max(next, now - tick) + cycle`. Using `now + cycle` turns 620 RPM into 600 and 380 into 360.
- The shot index decays back to 0 after firing stops; full reset at about 0.4 s for the rifle.
- At the hip the camera shows 45% of the recoil and **the crosshair moves by the rest**, so the crosshair is always where the bullets go. At the eye the camera shows all of it, because the sight is in the middle of the picture. Until 2 January 2027 crosshair and dot stayed in the middle and bullets went up to 60 cm above them at 10 m, which felt like a broken game.
- The crosshair opens with the cone, from 6 to 72 pixels (`FX.crosshairGap`).
- Share of the pattern (`recoil` in `WEAPONS`), at the hip and at the eye: rifle 0.8 and 0.35, machine gun 0.8 and 0.4, pistol 1 and 0.6, sniper 1 and 1 [start].
- While aiming, the extra cone of moving counts only by 0.4 for the rifle and the machine gun, and by 0.7 for the pistol (`aim.moving`) [start].
- Add a debug overlay with view direction, bullet direction and cone.

### Weapons [start]

| | Rifle | Pistol | Sniper | Machine gun |
|---|---|---|---|---|
| Damage / armour multiplier | 35 / 0.75 | 32 / 0.52 | 115 / 0.97 | 31 / 0.72 |
| Damage kept per 12.7 m | 0.98 | 0.90 | 0.99 | 0.97 |
| Fire rate | 620 RPM auto | 380 RPM semi-auto | 44 RPM, bolt | 720 RPM auto |
| Magazine / spare / reload | 30 / 90 / 2.5 s | 13 / 39 / 2.1 s | 5 / 15 / 3.3 s | 100 / 100 / 5.2 s |
| Cone crouch / stand / run / jump (mrad) | 4.5 / 6 / 120 / 140 | 5 / 6.5 / 20 / 100 | 45 / 60 / 400 / 400, x0.045 in the scope | 6 / 10 / 145 / 190 |
| Running speed | 5.46 m/s | 6.1 m/s | 5.0 m/s | 4.6 m/s |
| Price / money for a kill | 2700 / 300 | – / 300 | 2500 / 100 | 3000 / 300 |

The user asked for the last two: a sniper with few rounds and much damage, and a machine gun with many rounds and a slow reload. One hit of the sniper kills through armour, except in the legs. From the hip it hits nobody far away. **Prices are the user's rule since 31 December:** the sniper a little cheaper than the rifle, because it is hard to use, and the machine gun a little dearer. They were 4750 and 4200 before.

**Knife:** a slice from right to left. From the front two slices kill, whatever the armour, and from behind one does (the user's rule since 1 January 2027). "From behind" is up to 60° beside straight behind (`COMBAT.knifeBehind`). 1.7 m, 2 slices a second, 6.35 m/s, no headshots, no reach through walls. The server judges a slice like a shot, with lag compensation.

**Aiming (right click):** rifle 1.7x with a red dot sight, cone x0.6, speed x0.65. Pistol 1.3x without a sight, cone x0.7, speed x0.8. Sniper 3.6x through a scope that fills the picture, and the player can turn it from 2x to 8x (`SCOPE`, the user's wish of 1 January 2027). Machine gun 1.4x over iron sights. It takes 11 ticks. One click switches it on and the next one off, for every gun and however long the button is held (the user's rule since 2 January 2027). Changing the weapon, a sprint, dying and a new round end it. While reloading the gun is down, and then it comes up again. Recoil is less than half. The mouse slows down by the zoom. The zoom is only a matter of our own picture: the server does not know it, and the cone and the speed stay the same. The red dot is drawn in the middle of the picture, because that is the line of the shot.

**Helmet** (the user's rule since the evening of 30 December): with armour and a helmet the first shot to the head from the rifle or the machine gun leaves somebody with full health at least 5 HP at any distance, and the second one kills. The rifle has its own `helmetRatio` of 0.68 for that. A helmet stops its share down to the last bit of armour. The sniper still kills with one shot. The pistol does the least damage of all guns to somebody with armour. The rifle is useless while running, while the pistol is only mildly affected. That contrast is a large part of the CS feel.

### Grenades and sprint [start]

| | Grenade | Flashbang |
|---|---|---|
| Price / carried at most | 300 / 4 | 200 / 2. Both together 4, as in CS:GO |
| Fuse, from the moment the pin is out | 3.5 s | 2.4 s |
| Effect | 98 HP at the grenade itself, 0.585 of it (57) through armour, bell-shaped down to nothing at 9 m. These are the numbers of CS:GO (its 350 units are 8.9 m here), by the user's wish of 2 January 2027. Walls stop it. Enemies and the thrower, not team-mates | White for up to 4.2 s within 12 m, 40% of that at 46 m. 18% for somebody who looks away. Friend and enemy |

- **Throwing:** keys 4 and 5. The button pulls the pin (0.22 s), then the fuse burns in the hand, and letting go throws. A ring round the crosshair fills with it and shows the seconds that are left. After the throw it goes on, smaller, beside the crosshair of whoever threw it, until it goes off. Whoever holds it to the end dies of the grenade, or is blinded. Thrown it flies 15.5 m/s with the fire button, 7 m/s with the aim button, 9° above the crosshair, plus 80% of the own speed. Another weapon only helps until the pin is out. While a connection is broken the fuse waits and nothing is thrown.
- **The flight** (`src/shared/grenade.ts`) is the same code in the browser and on the server, so the server says once where a throw began, and every screen works out the rest. Own team at once; an enemy when they see it or are within 11 m. Everybody hears the bang.
- **Sprint:** the forward key twice within 0.32 s, or the stick of a phone pushed forward twice. 1.28 times the running speed for as long as it stays down. Firing, aiming, crouching, walking, planting and going back end it. Its steps carry 32 m instead of 24.
- **Bots** buy both (a second grenade only with plenty of money), throw them where they know or expect somebody (the good ones hold them until about half a second after the landing is left), wait until they have gone off, run away from a grenade, turn away from a flashbang, and see nothing while they are blinded.

**Original spray pattern:** shots 1 to 8 climb about 6° with under 0.5° sideways; 9 to 16 drift one way about 2.5°; 17 to 24 swing back about 4°; 25 to 30 return slightly. Write it by hand; do not trace a CS pattern.

### Damage

| Head | Chest, arms | Stomach | Legs |
|---|---|---|---|
| x4 | x1 | x1.25 | x0.75, armour ignored |

- Hitboxes: capsules, posed from networked state on the server, not from the rendered animation. The head is fitted to the drawn helmet and face (radius 0.12 m) and follows the view up and down. `node tools/look/heads.mjs` measures how well it agrees with the picture; run it after any change to the soldier.
- **Tagging** [start]: a hit caps the target's speed at 45% (rifle) or 55% (pistol), recovering over 0.5 s. Send it to the victim for prediction, or it looks like lag.

## Gun feel

Everything starts on the same frame as the click. All values are [start].

| Effect | Value |
|---|---|
| Muzzle flash | 30 to 50 ms, 3 to 4 random shapes, plus one pooled light |
| Muzzle smoke | 0.4 to 0.8 s, faint |
| Weapon kick | 2 to 4 cm back, 1.5 to 3° up; peak at 30 ms, settle in 120 to 180 ms |
| Camera shake | 0.2 to 0.4°, gone in 100 ms |
| Recoil return | horizontal about 1.5x faster than vertical |
| Shell casing | thrown right and up, 2 s life, pooled |
| Impact | decal, dust 0.6 to 1.2 s, sparks on metal |
| Hit marker | 100 to 150 ms; different sounds for head, armour and kill |
| Taking damage | direction indicator, 1 to 2° aim punch, less with armour |
| Bob / sway | 0.5 to 1 cm / lags the mouse 1 to 3° |
| Tracer | every 2nd or 3rd rifle shot, visual only |

Add a "reduce shake and flash" setting.

## Maps

Three maps. A plan of characters (one character is 2 x 2 m) and a small list of extra solids make a map: `tools/maps/<id>.txt` and `<id>.ts` become `src/shared/maps/<id>.json` with `node tools/maps/plan.ts <id>`. `node tools/maps/check.ts <id>` prints how long the ways are and what is seen from where. Depot was made by hand and has no plan. Its middle hall is the whole first version; the two side halls and both ends came on 30 December, and the two high loading bays with zones A and B on 1 January, because it was still too small.

| | Depot | Harbour | Old Town |
|---|---|---|---|
| Size | 60 x 55 m, indoors | 72 x 64 m | 72 x 64 m |
| Zones | A, B, C | A, B, C | A, B, C |
| Layouts (where the teams start) | 2 | 3 | 3 |
| Good for | every size | every size | every size |

Rules for a map, partly from [Mapcore](https://www.mapcore.org/forums/thread/19395-how-to-make-1v1-maps/) [read] and the team research in `reports/`:
- The two teams never see each other at the start.
- Defenders reach every open zone before the attackers. On Depot, where nobody starts in a zone, both need about as long: less than a second apart. The unit tests measure it.
- Each zone has at least two ways in. Every position covers more than one angle. No mazes.
- Plain, evenly lit walls behind common head positions, so players are easy to see.
- Lanes 3 to 5 m wide, doorways at least 1.3 m.

| Cover | Height |
|---|---|
| Full | 1.83 m or more |
| Head-peek (only the head shows) | 1.42 to 1.52 m |
| Crouch or vault | up to 1.12 m |

**Automated checks:** no view from one start to the other; every zone can be reached; travel times; players cannot leave the map or stand on roofs, tested by jumping at every edge; bots play ten rounds on each map. `node tools/look/run.mjs <shots.json> <folder> 320 180 low --gaps` compares the drawn walls with the solid ones and finds holes.

## Match [start]

- Two modes. **Classic** has the bomb. **Deathmatch** has no bomb: the last team alive wins the round. When the time is up, more people alive win, then more health, then nobody. For the last 25 s everybody is on the small map. Sides, money and the number of rounds are the same in both.
- Two teams of 1 to 5. The host chooses a match to **7 or 14** rounds and **which team attacks first** (or both at random). **The sides change after 6 rounds, or 13.**
- **The bomb lies on the floor** about 2.5 m in front of the attackers, out of reach of all of them. Whoever walks over it carries it, and the team reads who that is. Bots leave it for 6 s to a person who is close.
- **First to 7 wins. At 6 to 6 it goes on until somebody has 8.** In a long match: 14, 13 to 13, 15. In extra rounds the sides change after every round. This rule is the user's; CS:GO and Valorant play longer.
- Freeze 8 s (10 s before round 1 and after a change of sides), long enough to shop, then 75 to 100 s to plant (more for bigger teams), then a 40 s fuse. Then 7 s with the name of the team that has won, as in CS:GO. Everybody plays on in them: shots, blasts and flashes work, guns change hands, kills count and pay. Only the score stands, the bomb does nothing, and whoever falls then starts the next round like anybody who fell. The table of players comes only with its key or button.
- **Planting** takes 3.2 s with the use key held, standing still on the ground, in a zone. **The zone in which the attackers start is closed for that round** and painted red, but only for the attackers and spectators. The server does not send the defenders where the others start. **What this cannot hide:** on Harbour and Old Town every start of the defenders belongs to one start of the attackers, and Depot has only two sides, so somebody who knows the maps can work it out from their own start. The bots know it in the same way. **Defusing** takes 7 s within 1.5 m. Letting go of planting starts it again. **Defusing keeps its first half** once it is done, for everybody of the team, as in Valorant (`Bomb.half`). When a player's connection stands still for more than 250 ms, the work waits and goes on afterwards.
- The layout is drawn for every round. The second half repeats the first half's list, so both teams attack from the same places.
- The attackers win when the bomb goes off or no defender is left. The defenders win when the bomb is defused, when time runs out, or when no attacker is left and no bomb ticks. With a planted bomb and all attackers down the round goes on until it is defused or goes off. The clock shows everybody how long the bomb still ticks.
- **The time of a planted bomb is never shown as a number**, as in CS:GO, CS2 and Valorant (the user's wish of 2 January 2027). A sign takes the place of the clock and lights up with every beep (`BOMB.beep`, `FX.bombSignMs`), for both teams and for spectators. Sources, [read] in search results only: [CS2](https://cs2run.gg/wiki/glossary/bomb-timer), [CS:GO](https://cyberpost.co/how-long-does-it-take-for-the-bomb-to-explode-in-csgo/), [Valorant](https://mobalytics.gg/blog/valorant/valorant-spike-guide/).
- **Nobody is told that somebody defuses.** They can hear it: every start makes the sound `defuse`, also one that goes on from the half. The server tells only those within `SOUND.range.defuse` (22 m, and three quarters of it behind a wall), and the attackers never learn that half of it is done. Bots follow the same rule.
- **Assist:** at least 40 damage to somebody whom another player then takes down. The kill message names the helpers after the killer. It counts the enemies one player has taken down in this round: a number from the second on, and a glow that grows from the third to the fifth. A bullseye stands for a shot to the head, and for a stab with the knife from behind.
- **ACE:** one player takes down the whole other team in one round, with at least two enemies. Everybody sees it for one second. It has no sound yet.
- The bomb kills within 7 m and hurts up to 19 m; walls stop it. The carrier can drop it, and it falls when they die. Only attackers can pick it up.
- 100 HP every round. **The first round of each half starts with a pistol, a knife and 800 $.** Whoever lives to the end of a round keeps gun, armour, helmet and grenades; magazines are full again. Whoever dies starts with a pistol.
- **Money** (`MONEY` in `config.ts`): win 3250, or 3500 by the bomb; loss 1900, 2400, 2900, 3400 for every further loss in a row; kill 300 (sniper 100, knife 1500); alive at the end 300; plant or defuse 300; 800 for the attackers when it was planted and they lose. At most 16000. At 6 to 6 everybody has 10000 and no gear.
- **Shop:** in the freeze, and for 15 s after it within 9 m of the start. A new gun leaves the old one on the floor.
- **Guns on the floor:** dropped with a key, left behind by the fallen, taken by walking over them without a big gun, or swapped with the use key. Anybody can take them, also an enemy. What is left in the magazine stays in it. At most 16 lie around.
- **Signs on the small map:** only what the own team throws, in green: the shape of it while it flies, and a star where it went off. Steps, shots and grenades of enemies are never shown (the user's rule since 1 January 2027): one has to hear them. Spectators see both teams, so they also see the shots.
- **Who sees what:** kills, deaths, assists and the place of every death for everybody; money only for the own team, not even for spectators.
- No friendly fire. The dead watch their own team. Spectators can watch everybody.
- After 3 rounds in a row in which no person touched anything, the match ends.
- Phases: lobby, freeze, live, round end, ended, paused.

## Done when

- [x] The counter-strafe test passes
- [x] Standing first shots aimed at a head hit about 85% of the time at 25 m; running rifle shots mostly miss
- [x] The same spray on a wall repeats its overall shape every time
- [x] Damage matches the table for every body part, with and without armour
- [x] Map checks pass on all three maps
