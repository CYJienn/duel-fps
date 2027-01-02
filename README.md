# Duel FPS

A tactical shooter that runs in the browser: plant the bomb or stop it, or play Deathmatch with guns only, from one against one up to five against five. Win rounds, earn money and buy better guns. Send a link to your friends, and add bots with four levels wherever you like. Three maps, spectators, your own character, and a practice mode that helps you find your sensitivity. On computers and phones. No account, no install.

**Want to play with your friends? Put your own copy online.** It is free, needs no credit card, and gives you your own link to send: [step by step](#put-your-own-copy-online).

![Harbour, with zone C on the quay](docs/images/harbour.jpg)

| Old Town | A round begins. The attackers start in zone C, so it is closed |
|---|---|
| ![Old Town](docs/images/old-town.jpg) | ![The start of a round](docs/images/team-start.jpg) |
| **The large map** | **Your own character** |
| ![The large map](docs/images/large-map.jpg) | ![The character page](docs/images/character.jpg) |
| **On a phone** | **Depot, the first map** |
| ![Playing on a phone](docs/images/phone.jpg) | ![Firing the rifle](docs/images/rifle-firing.jpg) |
| **Chinese New Year in Old Town** | **A grenade in the loading bay of Depot** |
| ![Old Town with lanterns](docs/images/new-year.jpg) | ![An explosion](docs/images/explosion.jpg) |

CS:GO is only the reference for how movement and shooting *feel*. The maps, spray pattern and rules values are our own. Models, textures and sounds are our own or licensed; see [Credits](#credits).

**Contents:** [How to play](#how-to-play) · [Set it up on your computer](#set-it-up-on-your-computer) · [Put your own copy online](#put-your-own-copy-online) · [Tech stack](#tech-stack) · [How it works](#how-it-works) · [Folders](#folders) · [Tests](#tests) · [Rebuild the art and sounds](#rebuild-the-art-and-sounds) · [Problems and fixes](#problems-and-fixes) · [What is not proven yet](#what-is-not-proven-yet) · [More documents](#more-documents) · [Credits](#credits)

---

## How to play

You need a computer with a keyboard and mouse and a recent version of Chrome, or a phone held sideways. Other browsers are untested.

**New here?** Click **How to play** on the first page: a 31-second demo video, how to win and the keys.

### Online, with friends

1. Open the link of the game, type your name and choose **1v1** to **5v5**.
2. Click **Battle with friends**, then **Copy link**, and send it to your friends. They click **Join battle**.
3. Everybody chooses a place: **Join** a free one, **Take over** a bot, **Ask to swap** with a person, or **Watch** as one of four spectators.
4. **The host chooses, everybody else sees it:** **Classic** (with the bomb) or **Deathmatch** (no bomb), the map, **7 or 14** rounds to win, which team has the bomb first, each of them also **Random**, and whether the maps are decorated for **Chinese New Year**.
5. Empty places stay empty. The host can put a bot on one of them with **Add bot**, or on all with **Fill with bots**. Each bot has its own level, in the list beside its name. **Easy** to **Expert** below **All bots** changes all of them at once.
6. Your friends click **Ready**. Another click takes it back.
7. The host clicks **Start** as soon as both teams have somebody and everybody who plays is ready. Then everybody clicks **Play**. The mouse is captured until you press **Esc**.

The host can also give this role to somebody else (**Make host**) or remove somebody (**Kick**). Both ask once more first. Whoever was removed cannot come back to this battle.

If somebody loses the connection, their place is held for 30 seconds. A duel waits for them; in bigger battles a bot plays on until they are back, or until the match ends. Then the place is empty again. Refreshing the page brings you back to the same place. You can also join a battle that is running: you get an empty place, or that of a bot, and play from the next round on. A room closes after an hour without use.

### Alone, against bots

Choose the size and the mode, click **Play against bots**, choose the map and the level, then **Start** and **Play**.

| Level | What to expect |
|---|---|
| Easy | Slow to react and misses a lot. For learning the maps and the guns |
| Medium | Notices you quickly, but often shoots too early |
| Hard | Stops before it shoots, listens for your steps and hides to reload |
| Expert | Fast, goes for the head and hears every loud step |

**Esc** does not pause the round, so find a quiet moment.

The bots do not cheat. They press the same keys as you, with the same guns, recoil and speed. They do not know where you are until they or their team-mates see or hear you.

### Your character

Click **Your character** on the first page or in the lobby. Turn the soldier with the mouse or a finger. Everybody sees your choices, and they stay in your browser.

| Page | What you can change |
|---|---|
| Body | Gender, ten skin colours |
| Hair | Thirteen styles, twelve colours. Under a helmet only the ends of long hair show |
| Face | Shape of eyes, nose and mouth, and the colour of the eyes |
| Clothes | Colours of shirt, shoes and wristbands |
| Guns | One colour for all your guns |

The man and the woman are equally tall, and looks change nothing about how you are hit. The helmet and the bands round the upper arms always show the team.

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

At the end you see your points, headshots and accuracy. Your best timed score for each kind of bot is kept in your browser. Guns, recoil, damage and speed are the same as in a match, except that you always have another magazine and new grenades, and every gun in the shop (**B**) is free. Sensitivity and keys stay changed for every match.

### On your own computer

First follow [Set it up on your computer](#set-it-up-on-your-computer). Then:

**Alone**

Run `npm run preview`, open http://localhost:4173 and play against bots.

**Two windows on one computer** (to try things out)

1. Run `npm run preview` and open http://localhost:4173.
2. Click **Battle with friends** and copy the link.
3. Open the link in a second window. Put the two windows side by side: a hidden window stops moving.
4. Click **Join battle** there and **Start** in the first window.

**Two computers on the same Wi-Fi**

1. Run `npm run preview -- --host`. It prints a "Network" address such as `http://192.168.1.20:4173`.
2. If Windows Firewall asks, allow Node.js on **private** networks.
3. Open that Network address on your own computer too, not `localhost`. Otherwise the invite link only works for you.
4. Create the battle. **Copy link** cannot copy on a plain `http://` address: it selects the link, so press Ctrl+C.

### Controls

These are the normal keys. You can change those marked with * in **Settings**, in practice and on the **Esc** screen: click an action, then press a key, a mouse button or turn the wheel. If the key was taken, the two actions swap. Ctrl, Alt and the F keys cannot be used, because the browser needs them.

| Key | Action |
|---|---|
| W A S D * or arrow keys | Move |
| Mouse | Look |
| W twice, and hold it | Sprint: 28% faster, but heard from further away. Shooting, aiming and crouching end it |
| Left click * | Fire (hold for the rifle and the machine gun), slice with the knife, or hold and let go to throw a grenade. Its fuse burns while you hold it |
| R * | Reload |
| Right click * | Aim on, and aim off with the next click, for every gun. It does not matter how long you hold it. Another weapon, a sprint or a new round also ends it. With the knife it slices, and with a grenade it throws gently |
| Wheel up / wheel down * | While you look through the scope of the sniper: closer and wider, from 2 to 8 times. **+** and **-** do the same. It stays as you set it |
| 1 / 2 / 3 / 4 / 5 * | Big gun / pistol / knife / grenade / flashbang. In the shop: buy the thing with this number |
| B * | Open and close the shop |
| Shift * | Hold to crouch. If Windows asks about Sticky Keys when you press it often, switch that off in the Windows settings under Accessibility, Keyboard |
| C * | Hold to walk silently: slower than running, a little faster than crouching |
| Space * | Jump |
| E * | Hold to plant or defuse the bomb. Next to a gun on the floor: swap yours for it |
| G * | Drop your gun |
| X * | Drop the bomb for a team-mate |
| M * | Large map, and small again |
| Tab * | Hold for the results: kills, deaths and assists of everybody |
| A and D, or left and right arrow | While you watch: the player before, the next player |
| Space * | As a spectator: look from above, and back to a player. From above **W A S D** move, dragging turns and the wheel goes nearer or further away |
| Esc | Free the mouse, open the settings and change your place |
| F3 | Ping, frame rate, network details and bullet cone |
| F4 | Next graphics level |

**On a phone:** the left thumb moves (push a little to walk silently, **push forward twice to sprint**), the right thumb turns. Fire, aim, jump, crouch and reload are buttons at the right. Hold the bomb button to plant or defuse. The buttons for the shop, for dropping your gun and for swapping guns appear when you can use them. Tap a weapon or a grenade at the bottom to take it, and the small map to make it large. To throw, hold the fire button and let go; the aim button throws gently. While you look through the scope of the sniper, **+** and **−** bring it closer and wider; hold them to go on. The button with a person at the top left opens the results, and the next tap closes them. While you watch, two buttons beside the name change the player. Spectators have one more for the view from above: there the left thumb moves, the right thumb turns, and two fingers or + and - go nearer or further away.

### Rules

**Classic**

- One team attacks. It wins a round by planting the bomb in zone **A, B or C** and letting it go off after 40 seconds.
- **The bomb lies on the floor in front of the attackers.** Whoever walks over it carries it, and the team is told who that is. They can drop it for a team-mate.
- The other team defends. It wins by stopping that until the time is up (75 to 100 seconds), or by defusing the bomb.
- A team also wins when nobody of the other one is left. **A planted bomb keeps the round going:** when all attackers are down, the defenders still have to defuse it before it goes off.
- **Once the bomb is planted, nobody sees how long it still ticks.** A sign takes the place of the clock and blinks with every beep. The faster it beeps and blinks, the less time is left.
- Planting takes 3.2 seconds, and letting go starts it again. Defusing takes 7. **Whoever has done half of it does not lose that:** the next try, also by a team-mate, goes on from there.
- **Nobody reads that the bomb is being defused, but it can be heard:** every time somebody begins or goes on with it, a tool clicks and plays three rising tones. Only who is near the bomb hears that, up to 22 metres away, or about 16 behind a wall.
- When nobody of the attackers is left, they see their planted bomb until the round ends.
- **Where the teams start changes** from round to round. On Harbour and Old Town the attackers start in one of the zones. It is closed for that round. Only the attackers see that; the defenders have to find out.

**Deathmatch**

- No bomb. The last team alive wins the round.
- For the last 25 seconds everybody is shown on the small map. When the time is up, the team with more people left wins, then the healthier one. If they are equal, nobody gets the round.

**Both**

- **The first to win 7 rounds wins, and the sides change after 6. At 6 to 6 it goes on until a team has 8.** In a long match it is 14, 13 and 15.
- **The first round of each half is a pistol round:** everybody starts again with a pistol, a knife and $800.
- Health and ammunition are full again every round. Whoever survived keeps the gun, the armour, the helmet and the grenades. Whoever died starts with a pistol.
- Bullets and grenades do not hurt your own team, but your own grenade hurts you, a flashbang blinds everybody who looks at it, and the bomb hurts everybody.
- After every round the name of the team that has won stands in the middle of the screen, in its colour. **The game goes on for 7 seconds then:** you can still shoot, throw, and swap guns with your team or with what lies on the floor. The score does not change any more, and the bomb does nothing, but **whoever dies in these seconds loses their things**, as in the round itself.
- Bodies disappear after one second. A cross on the small map of both teams shows where somebody fell, until the round ends.
- The knife needs two slices from the front. From behind one is enough.
- When you die, you watch your team until the round ends.

### Money and the shop

The shop is open before the start and for 15 seconds after it, as long as you stay close to where you started. A pause in the middle of a round does not open it again.

| You get | |
|---|---|
| Kill with rifle, pistol or machine gun | $300 |
| Kill with the sniper / the knife | $100 / $1,500 |
| Your team wins the round | $3,250, or $3,500 with the bomb |
| Your team loses the round | $1,900, then $2,400, $2,900 and $3,400 for every further loss in a row |
| You are alive at the end | $300 |
| You plant or defuse | $300. The whole team gets $800 more when the bomb was planted and the round is lost |

| You can buy | |
|---|---|
| 1 Rifle | $2,700 |
| 2 Sniper | $2,500 |
| 3 Machine gun | $3,000 |
| 4 Armour | $650 |
| 5 Armour and helmet | $1,000, or $350 for the helmet alone |
| 6 Grenade | $300 |
| 7 Flashbang | $200 |

**You can carry 4 of these to throw, and 2 of them can be flashbangs.** So 2 grenades and 2 flashbangs, 3 and 1, or 4 grenades.

Nobody can have more than $16,000. At 6 to 6 everybody starts again with $10,000.

**Guns on the floor:** a dropped gun, or that of somebody who fell, can be taken by anybody, also by an enemy. Walk over it if you have no big gun. If you have one, press **E** to swap.

### Weapons

| | Rifle | Sniper | Machine gun | Pistol | Knife |
|---|---|---|---|---|---|
| Fire | Automatic, 620 rounds a minute | One shot, then the bolt: 44 a minute | Automatic, 720 a minute | One shot per click, up to 380 a minute | Two slices a second |
| Magazine / spare | 30 / 90 | 5 / 15 | 100 / 100 | 13 / 39 | |
| Base damage | 35 | 115. One hit kills, except in the legs | 31 | 32 | 55: two slices. From behind one slice kills |
| Reload | 2.5 s | 3.3 s | 5.2 s | 2.1 s | |
| Running speed | 5.46 m/s | 5.0 m/s | 4.6 m/s | 6.1 m/s | 6.35 m/s |
| Aiming (right click) | Red dot sight, 1.7 times closer | Scope, 3.6 times closer | 1.4 times closer | 1.3 times closer, no sight | |
| Reach | | | | | 1.7 m, not through walls |

With every gun, walking silently is about 42% and crouching 34% of the running speed. The sniper hits almost nothing from the hip.

While you aim, the gun climbs less, bullets spread less, also while you move, you move slower, and the mouse slows down by as much as the picture grows.

Damage is multiplied by 4 for the head, 1.25 for the stomach and 0.75 for the legs. It falls with distance, and armour absorbs part of it.

**With armour and a helmet you survive the first shot to the head** from the rifle and the machine gun, at any distance. The second one kills. The sniper still kills with one shot, and the pistol does the least damage.

**Grenade:** the fuse burns for 3.5 seconds **from the moment you hold the button**. A ring around the crosshair fills and shows how many seconds are left. After the throw it goes on beside the crosshair until the bang, also for the flashbang. Hold it longer and it goes off sooner after the throw. **Hold it too long and it goes off in your hand.** It hurts enemies in a small circle around it, and less with every step away: right beside it 98 without armour and 57 with armour, 78 and 45 at 2 m, 40 and 23 at 4 m, almost nothing from 7 m on. So one grenade never kills somebody with full health, but two do. Walls stop it.

**Flashbang:** the same, with a fuse of 2.4 seconds. Whoever looks at it within 12 m sees only white for a moment and needs about 4 seconds to see well again. It still works 46 m away, but weaker. Turning away helps a lot. With **less shake and flash** in the settings the white comes up slowly instead of at once.

### On the screen

- **Top right:** the small map with you, your team, the zones, and enemies that somebody in your team sees. Below it are the name of the place and your ping, then every kill for 5 seconds: whoever killed stands at the left, whoever helped with at least 40 damage right after them with a +, then the weapon and who was killed. **A red bullseye** behind the weapon means a shot to the head, or a stab with the knife from behind. From the second enemy in a round on, a number behind the killer counts them: **(2)**. From the third on the line glows, and with the fourth and the fifth more and more. On a phone these lines are beside the map. Crosses mark who has fallen: team-mates in their colour, enemies in red. An enemy who died of something else than your team, such as their own grenade, is not marked. **Steps, shots, grenades and flashbangs of enemies are never on it: you have to hear them.** These signs can be seen:

  | Sign | Meaning |
  |---|---|
  | A round grenade or a tube, green | A grenade or a flashbang from your own team on its way |
  | A star, green | It has gone off there |
  | A bomb in a red circle | The bomb. Until it is planted only the attackers see it. Once it is planted it blinks for everybody |
- **Top middle:** the score, the time, and who is still alive.
- **Bottom left:** your money, health, armour, and whether you have a helmet.
- **Bottom right:** your weapons with their keys. The one in your hand glows. Your ammunition is below.
- **The results** (hold Tab or the key you chose, before the start or during the round) show everybody's kills, deaths and assists. The gun and the money of a player are shown only to their own team.
- **ACE** in the colour of the team, for one second on every screen: one player has taken down the whole other team in this round. Not in 1v1, where every kill would be one.
- Team-mates have their name above them, also behind walls.

### Tips

- **Stop before you shoot.** Running makes the rifle very inaccurate. Tap the opposite direction key to stop at once.
- **The rifle and the machine gun climb in a fixed pattern.** The crosshair and the red dot climb with them: where they are, the bullets go. Pull the mouse down to keep them on the enemy, or fire short bursts. **While you aim (right click) the gun climbs less than half as much.**
- **Do not shoot while you run.** The crosshair opens as wide as the bullets spread. Aiming and walking slowly with the gun at your eye hits much better than running and firing from the hip.
- **Aim for far shots.** Up close, shooting without aiming is quicker, and you move faster.
- **The knife is the fastest way to run**, but you must get within 1.7 m.
- **Throw a flashbang round a corner before you go in,** and look away until it has gone off.
- Running can be heard up to 24 m away, sprinting up to 32 m. Walking and crouching are silent. Use headphones to hear the direction.

### Settings

Mouse sensitivity, keys, volume, headphones or speakers, graphics (Low, Medium, High), crosshair colour, and less shake and flash. They are on the first page, in practice, in the lobby and on the **Esc** screen, and are kept in your browser.

| Graphics | What you see |
|---|---|
| Low (phones and simple chips start here) | The full maps with their light, stains and rust. Fewer dots, no moving shadows, no reflections in the floor, no sunbeams |
| Medium | All of it: shadows, reflections in floors and puddles, sunbeams with dust, shade in corners |
| High | The same, sharper |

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

The download is about 400 MB, because it includes the original art files. The largest original, a sound archive of 194 MB, is left out. You only need it to rebuild the sounds: see [Rebuild the art and sounds](#rebuild-the-art-and-sounds).

### Commands

| Command | What it does |
|---|---|
| `npm run dev` | Development server on http://localhost:5173. Reloads when you change a file |
| `npm run preview` | Builds the finished game and runs it on http://localhost:4173 |
| `npm run build` | Only builds, into `dist/` |
| `npm run typecheck` | Checks all types |
| `npm test` | Unit and room tests |
| `npm run test:e2e` | Two real browsers play against each other (about 20 minutes with `-- --workers=1`). On a computer without a graphics chip set `DUEL_NO_PICTURE=1`: everything runs, but the 3D scene is not drawn |
| `npm run deploy` | Checks types, builds and puts the game online |

---

## Put your own copy online

You get your own link, such as `https://duel-fps.your-name.workers.dev`. The game runs on your own free Cloudflare account and uses your own free daily limit. It takes about 15 minutes, and there is nothing to program.

### What you need

- A computer with [Node.js](https://nodejs.org) 24 and [Git](https://git-scm.com). Install both with the normal settings.
- An email address for a free Cloudflare account. You do not need a credit card.

### Step by step

The commands are for Windows PowerShell: press the Windows key, type `powershell`, press Enter. On a Mac or on Linux they are the same in the Terminal. Type one line, press Enter, and wait until it has finished.

1. **Make a Cloudflare account** at https://dash.cloudflare.com/sign-up. Choose the free plan if you are asked. Then open the email from Cloudflare and click the link that confirms your address.

2. **Get the game.** This downloads about 400 MB:
   ```powershell
   git clone https://github.com/CYJienn/duel-fps.git
   ```

3. **Go into its folder:**
   ```powershell
   cd duel-fps
   ```

4. **Get the tools it needs.** Yellow warnings are normal here:
   ```powershell
   npm ci
   ```

5. **Try it on your own computer first** (you can skip this):
   ```powershell
   npm run preview
   ```
   Open http://localhost:4173 and play against a bot. Go back to the window and press **Ctrl+C** to stop it.

6. **Log in to Cloudflare:**
   ```powershell
   npx wrangler login
   ```
   Your browser opens. Check that it shows your own account and click **Allow**. The window then says that you are logged in.

7. **Put the game online:**
   ```powershell
   npm run deploy
   ```
   The first time, it may ask for a **workers.dev subdomain**. That is the middle part of your link. Choose any free name, for example your nickname. Everybody who gets the link can read it.

8. **Open your link.** It stands near the end, such as `https://duel-fps.your-name.workers.dev`. If it shows an error the first time, wait a minute and load it again.

9. **Play:** type your name, click **Battle with friends**, then **Copy link**, and send it to your friends. They need no account.

### Later

| You want to | Do this in the folder `duel-fps` |
|---|---|
| Get the newest version | `git pull`, then `npm ci`, then `npm run deploy` |
| Change something, for example a price | Change `src/shared/config.ts`, try it with `npm run preview`, then `npm run deploy` |
| See which account you are logged in to | `npx wrangler whoami` |
| See how much of the free limit is used | https://dash.cloudflare.com, then Workers & Pages, then `duel-fps` |
| Take the game offline for good | `npx wrangler delete` |

### Good to know

- **The free plan has a daily limit.** When it is used up, the game stops until 00:00 UTC. It costs nothing. How long you can play is not certain, see [What is not proven yet](#what-is-not-proven-yet).
- **Do not deploy during a match.** It can disconnect the players.
- **Players far away from Southeast Asia?** Change `LOCATION_HINT` in [wrangler.jsonc](wrangler.jsonc) before step 7, for example to `weur` (Western Europe) or `enam` (Eastern North America), or to `none` to let Cloudflare choose. Otherwise the game reacts slowly for them.
- **Another name in the link:** change `name` in the same file before step 7. Deploying with the same name to the same account replaces the game that is online.
- **Keep the credits.** The [Credits](#credits) in the README and the file `/licences.txt` belong to the game. The authors of the guns and sounds ask for it.
- There are no secrets or API keys in this project, and you never have to type one into a file.

### Shorter: with one button

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/CYJienn/duel-fps)

Cloudflare copies the project into your own GitHub account and puts it online from there. You need a free account at both GitHub and Cloudflare, and nothing on your computer. **Nobody has tried this with this project yet.** It is large, so it can take long or fail. The way step by step above is the tested one.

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
  A["Players<br/>up to 10"] <-->|WebSocket| R
  B["Spectators<br/>up to 4"] <-->|WebSocket| R
  subgraph Cloudflare
    W["Worker<br/>serves the site, creates rooms"] --> R["Durable Object<br/>one per match, decides everything"]
  end
  A -->|site and files| W
  B -->|site and files| W
```

- **The server decides** positions, hits, damage, ammunition and score. A browser only sends which keys are pressed and where the player looks. It never reports "I hit".
- **Your own movement and shots are instant.** The browser runs the same movement code as the server (`src/shared/`) and corrects itself if the server disagrees.
- **Nobody is told what they cannot see.** The server leaves out enemies behind walls, so a changed browser cannot show them.
- **Other players are drawn about 66 to 100 ms in the past**, so the movement is smooth. When you shoot, the server moves them back to where you saw them, up to 400 ms.
- **Timing:** the game runs 60 steps a second. Each browser sends 30 packets a second and gets 30 back.
- **Recoil and inaccuracy are separate.** Recoil is a fixed pattern you can learn. Inaccuracy is a random cone that grows when you move, jump or keep firing.
- **A bot is a player without a browser.** It runs on the server ([src/server/bot/](src/server/bot/)), gets only what a player could see and hear, and its key presses go through the same code as yours. Its four levels differ in reaction time, aim, recoil control and habits.
- **The server sleeps** when a match ends or the room is empty, which keeps it within the free plan.
- **The light is baked** in Blender, so the map looks realistic without heavy work for the graphics chip. Stains, rust, cracks and puddles are laid over it by the place in the world, so no two walls look the same ([src/client/render/surface.ts](src/client/render/surface.ts)), and the floor shows a second picture of the world ([mirror.ts](src/client/render/mirror.ts)).

All values for movement, weapons, rounds, bots, sound and light are in [src/shared/config.ts](src/shared/config.ts).

---

## Folders

```
src/client/       graphics, input, sound and menus
src/server/       Worker, the MatchRoom Durable Object and the bots
src/shared/       movement, collision, weapons, rules and messages, used by both sides
public/assets/    the finished files the game loads. A player downloads 18 MB once, and 15 to 22 MB for each map
assets-src/       original downloads. Their licences allow sharing them, see CREDITS.md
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
| Unit | `npm run test:unit` | Movement, collision, weapons, aiming, knife, damage, rounds and the bomb, money, the shop and guns on the floor, all three maps, who is told what, bots, practice, keys, looks, sounds, file sizes, licences |
| Room | `npm run test:room` | The real server code: places and swapping, spectators, reconnecting, invite links, rounds, the bomb, the shop, who is told about money and starts, bots |
| Browser | `npm run test:e2e` | Shooting, moving, whole matches with a change of sides and a rematch, with 0 and 150 ms of added delay. Planting, defusing and the explosion. Deathmatch with the shop, a gun that changes hands, crosses and the table. The sniper with its scope. Three friends with bots who swap and watch. A phone screen with two thumbs. The character page. Practice, own keys and the guide. Zoom, knife, weapon list and kill messages |

The browser tests use the Chrome on your computer. Close other heavy programs first, plug in the charger, and wait a few minutes after a restart.

To run some of them against a site that is online:

```powershell
$env:DUEL_URL = "https://duel-fps.<your-subdomain>.workers.dev"; npx playwright test combat.spec.ts -g "150 ms" --workers=1; Remove-Item Env:DUEL_URL
```

Useful tools:

| Command | What it does |
|---|---|
| `node tools/bots.ts --url <site> --seconds 40` | Two scripted players measure ping and stability. Add `--size 5 --map harbour --people 10` for a full team match |
| `node tools/arena.ts` | Bots of all levels play each other. Add `range` to measure how fast each level shoots and hits |
| `node tools/look/run.mjs <shots.json> <folder>` | Takes pictures of the graphics without a match |
| The same with `LOOK_MAP=harbour` before it and `--gaps` after it | Finds walls that are drawn but not solid, or solid but not drawn |
| `node tools/look/heads.mjs` | Measures how much of the drawn head counts as a headshot, in 19 poses. `--woman` for her, `--bare` without a helmet |
| `node tools/demo/record.mjs <folder>` | Films the demo video again, for example after a change of the map or the guns. Blender then turns the pictures into `public/assets/demo.mp4`. The commands are at the top of the file |

---

## Rebuild the art and sounds

**You do not need this to play or to change the code.** The finished files are in `public/assets/`.

You need [Blender](https://www.blender.org) 5.2.6 and [KTX-Software](https://github.com/KhronosGroup/KTX-Software/releases) 4.4.2. The scripts look for `Tools/blender-5.2.6-windows-x64` and `Tools/ktx-4.4.2` in your user folder. For another place, set `BLENDER` to the full path of `blender.exe`, and add the KTX `bin` folder to `PATH`.

Run these in Git Bash, from the project folder. `<work>` is the full path of an empty folder outside the project.

| What | Command |
|---|---|
| A new map from its plan | `node tools/maps/plan.ts <harbour or oldtown>`, then `node tools/maps/check.ts <the same>` |
| Map and its light | `sh tools/bake/bake.sh <depot, harbour or oldtown> <work> 64` |
| Stones, slabs and roof tiles of Old Town | `pip install numpy scipy pillow`, then `python tools/bake/patterns.py`, then the map |
| Stains, scuffs and cracks for all surfaces | `python tools/bake/wear.py <work>` |
| Picture behind the menus | `LOOK_MAP=depot node tools/look/run.mjs tools/look/menu.json <work> 1600 900 high`, then save `m2.png` as `public/assets/menu.webp` |
| Guns | `node tools/import-guns.mjs <work>`, then `node tools/optimise-assets.mjs model <work>/rifle.glb rifle` and the same for `pistol` |
| Knife and red dot sight | `blender -b --factory-startup -P tools/bake/build_gear.py -- <work>`, then `node tools/optimise-assets.mjs model <work>/gear.glb gear` |
| Sniper and machine gun | `blender -b --factory-startup -P tools/bake/build_arms.py -- <work>`, then `node tools/optimise-assets.mjs model <work>/arms.glb arms` |
| Soldier, arms and gloves | `pip install numpy scipy pillow scikit-image`, then `blender -b --factory-startup -P tools/bake/build_soldier.py -- <copy of assets-src/opponent> <work>/soldier.glb`, then `node tools/optimise-assets.mjs model <work>/soldier.glb soldier` |
| The woman | `blender -b --factory-startup -P tools/bake/build_woman.py -- <the folder in which the soldier was built, with a copy of assets-src/opponent-female> <work>/woman.glb`, then `node tools/optimise-assets.mjs model <work>/woman.glb woman` |
| Hair | `blender -b --factory-startup -P tools/bake/build_hair.py -- <copy of assets-src/opponent> <assets-src/hair> <work>/hair.glb`, then `node tools/optimise-assets.mjs model <work>/hair.glb hair` |
| Fire and smoke of explosions | `pip install numba numpy pillow`, then `python tools/bake/explosion.py <work> 120` |
| Papers for Chinese New Year | `python tools/bake/festive.py <a font with Chinese characters>` |
| Places of that decoration, after a map has changed | `node tools/look/festive.mjs <depot, harbour or oldtown>` |
| Sounds | `blender -b --factory-startup -P tools/audio/pack.py -- .` |
| Download the free originals again | `node tools/assets/download.mjs` (not the two guns, which need a Sketchfab account) |

`assets-src/audio/guns.7z` is stored with Git LFS, because GitHub refuses files over 100 MiB. A clone leaves it out (`.lfsconfig`), so the file is only about 130 bytes. To get it, run `git lfs pull --include="assets-src/audio/guns.7z" --exclude=""`.

---

## Problems and fixes

| Problem | Fix |
|---|---|
| Slow or jerky on a laptop with two graphics chips | Press **F3**: it shows which chip is used. In Windows, open Settings > System > Display > Graphics, add Chrome and choose **High performance**. Then restart Chrome |
| Still slow | Press **F4** until it says Low |
| "running scripts is disabled on this system" after an `npm` or `npx` command | Use the Command Prompt instead of PowerShell: press the Windows key, type `cmd`, press Enter, and go back into the folder |
| "not recognized" after `git`, `npm` or `npx` | Git or Node.js is not installed yet, or the window was already open before. Close it and open a new one |
| "You are not authenticated" when you put your copy online | Run `npx wrangler login` again |
| "Port 5173 is already in use" | The game is already running in another terminal. Close that one |
| The invite link does not open for your friend | Links with `localhost` only work on your own computer. Use [your copy online](#put-your-own-copy-online) or the Network address |
| "Room full" | All 14 places are taken. Create a new battle |
| "The game was updated" | Reload the page |
| No sound | Click into the game once. Browsers only allow sound after a click |
| The mouse is not captured right after Esc | Wait a second and click **Play** or **Continue** again. Chrome blocks it briefly |
| You no longer know your keys | Open **Settings** and click **Reset keys** |

---

## What is not proven yet

- How it feels with a real mouse, also when aiming and in practice, and how the sounds feel to a person.
- Changed keys on a real keyboard and mouse with side buttons. The tests press them by program.
- The frame rate in a normal game window. Measured without a window on an RTX 4050, a frame took 3 to 8 ms, and on Intel UHD graphics about 13 ms on Low. That was before the real look of 1 January 2027: it has not been measured on a graphics chip since.
- A battle with ten real people, and playing on a real phone. The tests use a phone screen and fingers simulated by the browser.
- How hard the four bot levels feel to a person. They were set by measuring, not by people playing against them.
- Two players on different internet connections.
- Browsers other than Chrome.
- **Cloudflare's free daily limit.** For a duel it is enough for about 9 hours of matches a day, or only about 28 minutes, depending on how Cloudflare counts messages. Their documentation does not say. With ten people it is about 1.9 hours or about 6 minutes. Bots send nothing, so one person with nine bots costs less than a duel. The limit resets at 00:00 UTC.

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

## Credits

These people made parts of the game. Thank you!

- **Rifle:** "[AK-74M Animations (BLENDER)](https://sketchfab.com/3d-models/ak-74m-animations-blender-effd52406532433eaac9454740572c57)" by LokitoBlu, based on "[AK-74M Assault Rifle](https://sketchfab.com/3d-models/ak-74m-assault-rifle-9084c3bae8224d338103997bc3101480)" by FJH. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), changed.
- **Pistol:** "[Pistol Animations (BLENDER)](https://sketchfab.com/3d-models/pistol-animations-blender-93e5143258aa48b4a20c836177969f34)" by LokitoBlu, based on "[9mm Pistol](https://sketchfab.com/3d-models/9mm-pistol-43bc09f5aace4346a8a2b6e1580fc03f)" by TORI106. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), changed.
- **Clicks, shell cases, blade:** "[Real Foley SFX](https://opengameart.org/content/real-foley-sfx-20-recorded-sounds)". Sound effects by DailySounds (dailysounds.org). [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), changed.
- **Footsteps:** "[Footsteps on different surfaces](https://opengameart.org/content/footsteps-on-different-surfaces)" by congusbongus, with sounds by swuing and Eelke. [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), changed.
- **Soldiers:** [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox), Copyright (c) 2020 Microsoft. MIT, changed.
- **Textures, props and the other sounds:** free works (CC0) by many people from Poly Haven and OpenGameArt.

The authors do not endorse this game. All names, changes and libraries are in [CREDITS.md](CREDITS.md).

## Licence

You may read, clone and fork this repository, and put your own copy of the game online to play with your friends, for free and with the credits. No open source licence has been chosen for its own code, maps and artwork, so please ask before you use them for anything else, such as selling the game or using parts of it in another one. The art, sounds and libraries by other people keep their own licences.
