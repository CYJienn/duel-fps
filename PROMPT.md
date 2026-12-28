# Prompt to paste

Put `CLAUDE.md` and the `docs` folder in the root of an empty private repo, open it in Claude Code with Opus 5.6, then paste everything in the box.

```
Build the online 1v1 FPS described in CLAUDE.md. Read CLAUDE.md and all four
files in docs/ before doing anything else.

GOAL
I open the site, press "Create battle", and send the link to my friend. We both
press Ready and play a realistic 1v1 duel with CS:GO-style gunplay, hosted on
Cloudflare.

MUST HAVE
- Invite link, 2 players maximum, "room full" screen, 30-second reconnect, rematch
- Server-authoritative netcode: client-side prediction, server reconciliation,
  entity interpolation, lag compensation, ping display
- One rifle and one pistol, hip-fired hitscan: fixed learnable spray pattern,
  separate random inaccuracy, first-shot accuracy, movement inaccuracy,
  counter-strafing, recoil reset, hitbox damage, slowdown when hit
- One small symmetrical indoor map; first to 7 rounds; spawns swap every round
- Realistic look: baked lightmaps, PBR materials, indoor HDRI, ambient
  occlusion, AgX tone mapping, SMAA, detailed first-person arms and weapon
- Layered gunshots, HRTF footsteps and enemy shots, room reverb, wall occlusion
- Raw mouse input, sensitivity setting, low/medium/high graphics presets
- Target 60 FPS on a mid-range laptop

NOT IN THIS VERSION
Accounts, matchmaking, more maps, weapon shop, grenades, bots, mobile controls,
bodycam effects, bullet drop.

PHASES: stop after each one, show me how to test it, and wait for my OK
0. Write PLAN.md: file list, message formats, risks, and the asset files I must
   download myself. No game code yet.
1. Online greybox: invite link, two players moving smoothly, reconnect, deployed.
2. Gunplay: both weapons, damage, hit feedback, lag compensation.
3. Match: rounds, spawns, timer, score, rematch.
4. Visuals: final map, lighting, arms, weapons, opponent character, effects.
5. Sound, settings, performance, final polish.

TEST IN EVERY PHASE
- Two browser clients in the same room, with 0 ms and 150 ms added round-trip delay
- Automated tests for the shared movement and weapon code
- A list of what you tested, what failed, and what you could not test

Start with phase 0.
```

## Your part

1. Make a free Cloudflare account, and log in when Claude asks you to run `npx wrangler login`.
2. Before phase 4, download the files listed in `docs/04-assets-licences.md`. Sketchfab and Mixamo need your own login.
3. After phase 1, play with your friend on the real link. Real distance shows problems that local tests miss.
4. If your friend is not in Southeast Asia, tell Claude in phase 0 so it can choose a different server location hint.

## Useful follow-up prompts

- **Shooting feels wrong:** "Compare our movement and weapons with docs/02-gunplay-map.md. Show me a table of target vs measured values, then fix the biggest gap first."
- **Looks fake:** "Take screenshots from 4 spots on the map. List the 5 biggest reasons each looks unrealistic, then fix them in order of impact. Do not add more post effects."
- **Laggy:** "Show ping, snapshot gap (median, 95th percentile, worst) and corrections per second on screen. Tell me what the numbers say before changing code."
- **Low FPS:** "Show draw calls, triangles and GPU time per pass. Fix the most expensive item first."
