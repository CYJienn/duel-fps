# Duel FPS

A 1v1 tactical shooter that runs in the browser. Send a link to a friend and duel online, or play alone against a bot with four levels: easy, medium, hard and expert. A practice mode with standing and moving bots helps you find your sensitivity. No account, no install.

**Play it now: https://duel-fps.duel-fps.workers.dev**

![Firing the rifle](docs/images/rifle-firing.jpg)

| The opponent | The pistol |
|---|---|
| ![The opponent](docs/images/opponent.jpg) | ![The pistol](docs/images/pistol.jpg) |
| **Aiming with the rifle** | **The knife** |
| ![Aiming through the red dot sight](docs/images/red-dot.jpg) | ![The knife](docs/images/knife.jpg) |

CS:GO is only the reference for how movement and shooting *feel*. The map, spray pattern and rules values are our own. Models, textures and sounds are our own or licensed; see [CREDITS.md](CREDITS.md).

**Contents:** [How to play](#how-to-play) · [Set it up on your computer](#set-it-up-on-your-computer) · [Put your own copy online](#put-your-own-copy-online) · [Tech stack](#tech-stack) · [How it works](#how-it-works) · [Folders](#folders) · [Tests](#tests) · [Rebuild the art and sounds](#rebuild-the-art-and-sounds) · [Problems and fixes](#problems-and-fixes) · [What is not proven yet](#what-is-not-proven-yet) · [More documents](#more-documents)

---

## How to play

You need a computer with a keyboard and mouse, and a recent version of Chrome. Phones are not supported. Other browsers are untested.

**New here?** Click **How to play** on the first page: a 24-second demo video, how to win and the keys.

### Online, with a friend

1. Open https://duel-fps.duel-fps.workers.dev, type your name and click **Create battle**.
2. Click **Copy link** and send it to one friend.
3. Your friend opens the link and clicks **Join duel**.
4. Both click **Ready**. The first time, each of you sees the demo video and the rules. When it has ended, or you click **Skip** at the bottom right, you are ready.
5. When both are ready, click **Play**. The mouse is captured until you press **Esc**.

If somebody loses the connection, their seat is held for 30 seconds. Refreshing the page brings you back to the same seat. A room closes after an hour without use.

### Alone, against a bot

1. Open the game, type your name and choose a **Bot level**.
2. Click **Play against the bot**, then **Start**, then **Play**.

| Level | What to expect |
|---|---|
| Easy | Slow to react and misses a lot. For learning the map and the guns |
| Medium | Notices you quickly, but often shoots too early |
| Hard | Stops before it shoots, listens for your steps and hides to reload |
| Expert | Fast, goes for the head and hears every loud step |

The rules are the same as against a friend. After a match you can choose another level and click **Play again**. **Esc** does not pause the round, so find a quiet moment.

The bot does not cheat. It presses the same keys as you, with the same guns, recoil and speed. It does not know where you are until it sees or hears you, or until both positions are shown after 45 seconds. Walking silently works against it too.

### Practice

Click **Practice** on the first page. Four bots stand or run in front of you and never shoot. After each kill a new one appears somewhere else.

1. Choose the bots: **Standing**, **Moving** or **Both**.
2. Choose the time: **60 seconds**, starting with your first shot, or **No limit**.
3. Click **Start**. Press **Esc** to stop the clock and change the sensitivity or the keys, then **Continue**.

| | Points |
|---|---|
| Kill | 100 |
| The last bullet hit the head | 50 more |
| The bot was moving | 50 more |

At the end you see your points, headshots and accuracy. Your best timed score for each kind of bot is kept in your browser. Guns, recoil, damage and speed are the same as in a match, except that you always have another magazine. Sensitivity and keys stay changed for every match.

### On your own computer

First follow [Set it up on your computer](#set-it-up-on-your-computer). Then:

**Alone**

Run `npm run preview`, open http://localhost:4173 and play against the bot.

**Two windows on one computer** (to try things out)

1. Run `npm run preview` and open http://localhost:4173.
2. Click **Create battle** and copy the link.
3. Open the link in a second window. Put the two windows side by side: a hidden window stops moving.
4. Click **Ready** in both.

**Two computers on the same Wi-Fi**

1. Run `npm run preview -- --host`. It prints a "Network" address such as `http://192.168.1.20:4173`.
2. If Windows Firewall asks, allow Node.js on **private** networks.
3. Open that Network address on your own computer too, not `localhost`. Otherwise the invite link only works for you.
4. Create the battle. **Copy link** cannot copy on a plain `http://` address: it selects the link, so press Ctrl+C.

### Controls

These are the normal keys. You can change those marked with * in **Settings**, in practice and on the **Esc** screen: click an action, then press a key, a mouse button or turn the wheel. If the key was taken, the two actions swap. Ctrl, Alt, Tab and the F keys cannot be used, because the browser needs them.

| Key | Action |
|---|---|
| W A S D * or arrow keys | Move |
| Mouse | Look |
| Left click * | Fire (hold for the rifle), or slice with the knife |
| R * | Reload |
| Right click * | Aim. A short click keeps the gun at your eye until the next click. Held down, it aims for as long as you hold it. With the knife it slices |
| 1 / 2 / 3 * | Rifle / pistol / knife |
| Shift * | Hold to walk silently: slower than running, a little faster than crouching |
| C * | Crouch |
| Space * | Jump |
| Esc | Free the mouse and open the settings |
| F3 | Ping, frame rate, network details and bullet cone |
| F4 | Next graphics level |

### Rules

- **First to 7 rounds wins.** Each round lasts 60 seconds, after a 3-second countdown.
- The players swap sides every round.
- **Rounds 1 and 7 have only pistol and knife, and no helmets.** All others have every weapon and a helmet. Everyone always has body armour.
- After 45 seconds both players see where the other one is.
- When time runs out, the player with more health wins the round. With equal health, or if both die at the same moment, the round is played again.
- Health, armour and ammunition are full again every round.
- After the match, both can click **Rematch**. Against a bot, click **Play again**.

### Weapons

| | Rifle | Pistol | Knife |
|---|---|---|---|
| Fire | Automatic, 620 rounds a minute | One shot per click, up to 380 a minute | Two slices a second |
| Magazine / spare | 30 / 90 | 13 / 39 | |
| Base damage | 35 | 32 | Every slice that reaches kills |
| Reload | 2.5 s | 2.1 s | |
| Running speed | 5.46 m/s | 6.1 m/s | 6.35 m/s |
| Silent walk (Shift) | 2.3 m/s | 2.57 m/s | 2.67 m/s |
| Crouched | 1.85 m/s | 2.07 m/s | 2.15 m/s |
| Aiming (right click) | Red dot sight, 1.7 times closer | 1.3 times closer, no sight | |
| Reach | | | 1.7 m, not through walls |

While you aim, bullets spread less, you move slower, and the mouse slows down by as much as the picture grows.

Damage is multiplied by 4 for the head, 1.25 for the stomach and 0.75 for the legs. It falls with distance, and armour absorbs part of it.

### On the screen

- **Bottom right:** your three weapons with their keys. The one in your hand glows. A rifle you cannot have in this round is faded. Your ammunition is below.
- **Top right, under the ping:** every kill for 5 seconds, as killer, weapon, victim. A bullseye next to the weapon means a headshot.

### Tips

- **Stop before you shoot.** Running makes the rifle very inaccurate. Tap the opposite direction key to stop at once.
- **The rifle climbs in a fixed pattern.** Pull the mouse down while spraying, or fire short bursts.
- **Aim for far shots.** Up close, shooting without aiming is quicker, and you move faster.
- **The knife is the fastest way to run**, but you must get within 1.7 m.
- A rifle shot to the head kills through a helmet up to about 30 m.
- Running can be heard up to 24 m away. Walking and crouching are silent. Use headphones to hear the direction.

### Settings

Mouse sensitivity, keys, volume, headphones or speakers, graphics (Low, Medium, High), crosshair colour, and less shake and flash. They are on the first page, in practice, in the lobby and on the **Esc** screen, and are kept in your browser.

---

## Set it up on your computer

### You need

| | |
|---|---|
| [Node.js](https://nodejs.org) 24 | Tested with 24.11.1. Wrangler needs at least 22.19 |
| [Git](https://git-scm.com) with Git LFS | Git for Windows normally includes LFS |
| Google Chrome | For playing and for the browser tests |

No Cloudflare account is needed to play locally.

### Steps

```powershell
git clone https://github.com/CYJienn/duel-fps.git
```
```powershell
cd duel-fps
```
```powershell
npm ci
```
```powershell
npm run preview
```

Then open http://localhost:4173.

The download is about 600 MB, because it includes the original art and sound files. To skip the largest one (194 MB, only needed to rebuild the sounds), clone like this instead:

```powershell
$env:GIT_LFS_SKIP_SMUDGE = "1"; git clone https://github.com/CYJienn/duel-fps.git; Remove-Item Env:GIT_LFS_SKIP_SMUDGE
```

### Commands

| Command | What it does |
|---|---|
| `npm run dev` | Development server on http://localhost:5173. Reloads when you change a file |
| `npm run preview` | Builds the finished game and runs it on http://localhost:4173 |
| `npm run build` | Only builds, into `dist/` |
| `npm run typecheck` | Checks all types |
| `npm test` | Unit and room tests |
| `npm run test:e2e` | Two real browsers play against each other (about 6 minutes) |
| `npm run deploy` | Checks types, builds and puts the game online |

---

## Put your own copy online

The game runs on one Cloudflare Worker, and works on the free plan.

1. Create a free account at https://dash.cloudflare.com.
2. Log in from the project folder. A browser page opens where you approve it:
   ```powershell
   npx wrangler login
   ```
3. Put the game online:
   ```powershell
   npm run deploy
   ```

Wrangler prints the address, such as `https://duel-fps.<your-subdomain>.workers.dev`.

- **Do not deploy during a match.** It can disconnect the players.
- `name` in [wrangler.jsonc](wrangler.jsonc) is the name of the Worker. Deploying with the same name to the same account replaces the live game.
- `LOCATION_HINT` in the same file decides where rooms run. `apac-se` is Southeast Asia. Change it if the players are somewhere else, or use `none` to let Cloudflare choose.
- There are no secrets or API keys in this project.

---

## Tech stack

| Part | Used |
|---|---|
| Language | TypeScript 7.1.2 |
| 3D graphics | three.js 0.187.0 (WebGL), postprocessing 6.39.6, n8ao 2.1.2 |
| Sound | Web Audio API, with 3D sound for headphones |
| Interface | Plain HTML and CSS, no framework |
| Build | Vite 8.4.6, `@cloudflare/vite-plugin` 1.72.4 |
| Server | Cloudflare Workers and Durable Objects (SQLite-backed), Wrangler 4.177.0 |
| Network | WebSocket: binary for game data, JSON for the lobby |
| Tests | Vitest 5.1.2, Playwright 1.66.1 |
| Art pipeline | Blender 5.2.6, glTF Transform 4.5.1, KTX-Software 4.4.2 |

All versions are pinned on purpose. In particular, version 2 of `@cloudflare/vite-plugin` does not read `wrangler.jsonc`, and `postprocessing` 6.39.6 does not accept three.js 0.188.

---

## How it works

```mermaid
flowchart LR
  A["Player A<br/>Chrome"] <-->|WebSocket| R
  B["Player B<br/>Chrome"] <-->|WebSocket| R
  subgraph Cloudflare
    W["Worker<br/>serves the site, creates rooms"] --> R["Durable Object<br/>one per match, decides everything"]
  end
  A -->|site and files| W
  B -->|site and files| W
```

- **The server decides** positions, hits, damage, ammunition and score. A browser only sends which keys are pressed and where the player looks. It never reports "I hit".
- **Your own movement and shots are instant.** The browser runs the same movement code as the server (`src/shared/`) and corrects itself if the server disagrees.
- **Your opponent is drawn about 66 to 100 ms in the past**, so the movement is smooth. When you shoot, the server moves the opponent back to where you saw them, up to 400 ms.
- **Timing:** the game runs 60 steps a second. Each browser sends 30 packets a second and gets 30 back.
- **Recoil and inaccuracy are separate.** Recoil is a fixed pattern you can learn. Inaccuracy is a random cone that grows when you move, jump or keep firing.
- **A bot is a player without a browser.** It runs on the server ([src/server/bot/](src/server/bot/)), gets only what a player could see and hear, and its key presses go through the same code as yours. Its four levels differ in reaction time, aim, recoil control and habits.
- **The server sleeps** when a match ends or the room is empty, which keeps it within the free plan.
- **The light is baked** in Blender, so the map looks realistic without heavy work for the graphics chip.

All values for movement, weapons, rounds, bots, sound and light are in [src/shared/config.ts](src/shared/config.ts).

---

## Folders

```
src/client/       graphics, input, sound and menus
src/server/       Worker, the MatchRoom Durable Object and the bot
src/shared/       movement, collision, weapons, rules and messages, used by both sides
public/assets/    the finished files the game loads (25 MB, and 2.9 MB for the demo video)
assets-src/       original downloads. Keep this repo private because of them
tests/            unit, room and two-browser tests
tools/            art and sound pipeline, scripted players, delay simulator, picture tool
docs/             design notes and sources
reports/, research_notes/   research done before building
CLAUDE.md         project rules for Claude Code
PROMPT.md         the original request and phases
PLAN.md           the plan, all decisions, and every test result
CREDITS.md        source, author and licence of every asset
```

---

## Tests

| Kind | Command | What it covers |
|---|---|---|
| Unit | `npm run test:unit` | Movement, collision, weapons, aiming, knife, damage, rules, map, bots, practice, keys, sounds, file sizes, credits |
| Room | `npm run test:room` | The real server code: seats, reconnecting, invite links, rounds, bots |
| Browser | `npm run test:e2e` | Shooting, moving, whole matches and rematch, with 0 and 150 ms of added delay. Playing alone against a bot. Practice, own keys and the guide before a duel. Zoom, knife, weapon list and kill messages |

The browser tests use the Chrome on your computer. Close other heavy programs first.

To run some of them against a site that is online:

```powershell
$env:DUEL_URL = "https://duel-fps.duel-fps.workers.dev"; npx playwright test combat.spec.ts -g "150 ms" --workers=1; Remove-Item Env:DUEL_URL
```

Useful tools:

| Command | What it does |
|---|---|
| `node tools/bots.ts --url <site> --seconds 40` | Two scripted players measure ping and stability |
| `node tools/arena.ts` | Bots of all levels play each other. Add `range` to measure how fast each level shoots and hits |
| `node tools/look/run.mjs <shots.json> <folder>` | Takes pictures of the graphics without a match |
| `node tools/look/heads.mjs` | Measures how much of the drawn head counts as a headshot, in 19 poses |
| `node tools/demo/record.mjs <folder>` | Films the demo video again, for example after a change of the map or the guns. Blender then turns the pictures into `public/assets/demo.mp4`. The commands are at the top of the file |

---

## Rebuild the art and sounds

**You do not need this to play or to change the code.** The finished files are in `public/assets/`.

You need [Blender](https://www.blender.org) 5.2.6 and [KTX-Software](https://github.com/KhronosGroup/KTX-Software/releases) 4.4.2. The scripts look for `Tools/blender-5.2.6-windows-x64` and `Tools/ktx-4.4.2` in your user folder. For another place, set `BLENDER` to the full path of `blender.exe`, and add the KTX `bin` folder to `PATH`.

Run these in Git Bash, from the project folder. `<work>` is the full path of an empty folder outside the project.

| What | Command |
|---|---|
| Map and its light | `sh tools/bake/bake.sh <work>` |
| Guns | `node tools/import-guns.mjs <work>`, then `node tools/optimise-assets.mjs model <work>/rifle.glb rifle` and the same for `pistol` |
| Knife and red dot sight | `blender -b --factory-startup -P tools/bake/build_gear.py -- <work>`, then `node tools/optimise-assets.mjs model <work>/gear.glb gear` |
| Soldier and arms | `blender -b --factory-startup -P tools/bake/build_soldier.py -- <copy of assets-src/opponent> <work>/soldier.glb`, then `node tools/optimise-assets.mjs model <work>/soldier.glb soldier` |
| Sounds | `blender -b --factory-startup -P tools/audio/pack.py -- .` |
| Download the free originals again | `node tools/assets/download.mjs` (not the two guns, which need a Sketchfab account) |

`assets-src/audio/guns.7z` is stored with Git LFS, because GitHub refuses files over 100 MiB. If it is only about 130 bytes, run `git lfs pull`.

---

## Problems and fixes

| Problem | Fix |
|---|---|
| Slow or jerky on a laptop with two graphics chips | Press **F3**: it shows which chip is used. In Windows, open Settings > System > Display > Graphics, add Chrome and choose **High performance**. Then restart Chrome |
| Still slow | Press **F4** until it says Low |
| "Port 5173 is already in use" | The game is already running in another terminal. Close that one |
| The invite link does not open for your friend | Links with `localhost` only work on your own computer. Use the online site or the Network address |
| "Room full" | Two players are already in. Create a new battle |
| "The game was updated" | Reload the page |
| No sound | Click into the game once. Browsers only allow sound after a click |
| The mouse is not captured right after Esc | Wait a second and click **Play** or **Continue** again. Chrome blocks it briefly |
| You no longer know your keys | Open **Settings** and click **Reset keys** |

---

## What is not proven yet

- How it feels with a real mouse, also when aiming and in practice, and how the sounds feel to a person.
- Changed keys on a real keyboard and mouse with side buttons. The tests press them by program.
- The frame rate in a normal game window. Measured without a window on an RTX 4050, a frame takes 3 to 8 ms. On Intel UHD graphics it takes about 13 ms on Low, and too long for 60 FPS on Medium and High.
- How hard the four bot levels feel to a person. They were set by measuring, not by people playing against them.
- Two players on different internet connections.
- Browsers other than Chrome.
- **Cloudflare's free daily limit.** It is enough for about 9 hours of matches a day, or only about 28 minutes, depending on how Cloudflare counts messages. Their documentation does not say. Playing against a bot sends half as many messages, so it lasts about twice as long. The limit resets at 08:00 Malaysia time.

Details and measurements are in [PLAN.md](PLAN.md).

---

## More documents

| Document | About |
|---|---|
| [PLAN.md](PLAN.md) | Decisions, file list, message formats, test results, risks |
| [docs/01-hosting-netcode.md](docs/01-hosting-netcode.md) | Cloudflare, rooms and networking |
| [docs/02-gunplay-map.md](docs/02-gunplay-map.md) | Movement, weapons, damage and the map |
| [docs/03-graphics-audio.md](docs/03-graphics-audio.md) | Rendering, light and sound |
| [docs/04-assets-licences.md](docs/04-assets-licences.md) | Where the art comes from and what its licences allow |
| [CREDITS.md](CREDITS.md) | Everyone whose work is in the game |

## Licence

This is a private project, and no licence has been chosen for its own code. The art, sounds and libraries by other people keep their own licences, listed in [CREDITS.md](CREDITS.md). The two guns and some sounds are CC BY, so their authors must stay credited in the game.
