# Handover, 30 December 2026

What is still open. The results of the last update are at the end of section 7 in `PLAN.md`.

## Where things stand

- **`main` and the live site** https://duel-fps.duel-fps.workers.dev: commit `70ed9da`, with Deathmatch, money, the shop, two guns, guns on the floor and a larger Depot. Network protocol version 9. Online since 30 December, 21:17.
- **Checked on the live site:** the files are the new ones, the new Depot loads, and a round of Deathmatch against a bot starts. The frame rate was not measured there.
- **Branch `feat/grenades-and-sprint`:** grenade and flashbang, sprint, signs for steps and shots on the small map, a helmet that stops one headshot, results only on the button. Network protocol version 10. It waits for the user to approve the pull request.

## What is left to do

1. **Merge the pull request** after the user has approved it, and put it online after another yes: see "Known traps".
2. **Play it** with a real mouse and a real phone. Prices and the numbers of the sniper and the machine gun are starting values in `src/shared/config.ts`, and so are those of the grenades.
3. **Browser tests with the real picture** on the laptop, plugged in: `npx playwright test --workers=1`. In the cloud they run without drawing the 3D scene (`DUEL_NO_PICTURE=1`).
4. If "shooting with 0 ms added delay" fails again, look at "worst snapshot gap" in its output. The reason of the one failure on the laptop is not known. Do not loosen the limit before it is clear.

## Questions for the user

1. **Female soldier.** "Female" still shows the male soldier, and says so. The model `Military_Female_02` from https://github.com/microsoft/Microsoft-Rocketbox (MIT licence, about 133 MB) has to be downloaded into `assets-src/opponent-female/`. Ask before the download.
2. **Cloudflare plan.** With ten people in a match the free plan may last only minutes to about two hours a day (risk R1 in `PLAN.md`). The paid plan costs at least 5 US dollars a month. Ask before anything that costs money.
3. **Spectators** see live through any player's eyes, so they could help a friend. A delay would prevent that.
4. **Starting places.** On Harbour and Old Town the defenders can work out from their own start where the attackers are. More starts would prevent that.
5. **Sounds of the two new guns** are the rifle's, played slower, and those of the grenades are the bomb's and the rifle's, played faster. For their own, `tools/audio/pack.py` has to run where `assets-src/audio/guns.7z` is complete (Git LFS).

## Known traps

- **Putting a version online** needs the user's yes and their Cloudflare login, so it runs on the laptop: `git checkout main`, `git pull`, `npm ci`, `npm run deploy`. Or the user double-clicks `Put Duel FPS online.cmd` in the folder, a file that is not in the repository. It uploads only the commit in its line `TESTED`, so change that line first.
- For some seconds after an upload the site can answer with the start page instead of its new code, and the page stays dark. Loading it again helps. The wrong answer is not stored.
- Windows puts programs without a window on four energy-saving cores. `tests/e2e/setup.ts` deals with it. On battery everything is slower, and with the lid closed the laptop sleeps.
- Never run browser tests on the laptop or deploy while the user is playing.
- In the cloud Blender works as the Python module `bpy` 5.3.1, on the processor only. Baking Depot takes about 80 minutes there. Heavy work beside the browser tests makes them fail.
- A test must not keep its own process busy for seconds: the delay proxy lives in it, and the game loses its connection.

## Not tested by anybody yet

Several real people in one match, a real mouse, a real phone (iPhones not even simulated), other browsers than Chrome, and the frame rate with ten people on a weak computer.

## How the user likes to work

- Simple English, short answers. Say honestly what was tested and what was not.
- Ask before downloads and before anything that costs money. Never ask for passwords or tokens. Never put the user's email address into the repository; commits use the GitHub no-reply address.
- Finish and test one thing before the next.
- The repository stays private: it holds the original downloads in `assets-src/`.
