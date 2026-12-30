# Handover, 31 December 2026

What is still open. The results of the last update are at the end of section 7 in `PLAN.md`.

## Where things stand

- **The live site** https://duel-fps.duel-fps.workers.dev: commit `8a78d54`, with the cheaper sniper and machine gun (pull request 5). Network protocol version 10.
- **Branch `feat/characters-and-bots`:** bots only where the host wants them, each with its own level; hair, face and colours on the character page; the key for the table of players; a countdown, a blinking bomb on the small map, helpers in the kill messages, and ACE. Protocol version 11. It waits for the user to approve the pull request, and then it has to be put online.

## What is left to do

1. **Merge the pull request** after the user has approved it, and put it online after another yes: see "Known traps".
2. **Play it** with a real mouse and a real phone. Prices and the numbers of the sniper and the machine gun are starting values in `src/shared/config.ts`, and so are those of the grenades.
3. **Browser tests with the real picture** on the laptop, plugged in: `npx playwright test --workers=1`. In the cloud they run without drawing the 3D scene (`DUEL_NO_PICTURE=1`).
4. If "shooting with 0 ms added delay" fails again, look at "worst snapshot gap" in its output. The reason of the one failure on the laptop is not known. Do not loosen the limit before it is clear.

## Questions for the user

1. **Female soldier.** "Female" still shows the male soldier, and says so. The model `Military_Female_02` from https://github.com/microsoft/Microsoft-Rocketbox (MIT licence, about 133 MB) has to be downloaded into `assets-src/opponent-female/`. Asked on 31 December, no answer yet. Then: a variant of `tools/bake/build_soldier.py` with the prefix `sf004`, materials called `woman-…`, `tools/bake/build_hair.py` once more with both files in one folder (it makes styles for her head as well), a second body in `src/client/render/renderer.ts`, and the text in `BODY_TEXT` away. The research is in `reports/Female soldier and character options.md`.
2. **Cloudflare plan.** With ten people in a match the free plan may last only minutes to about two hours a day (risk R1 in `PLAN.md`). The paid plan costs at least 5 US dollars a month. Ask before anything that costs money.
3. **Spectators** see live through any player's eyes, so they could help a friend. A delay would prevent that.
4. **Starting places.** On Harbour and Old Town the defenders can work out from their own start where the attackers are. More starts would prevent that.
5. **The ACE shout** is made by the computer (`tools/audio/voice.py`). A real recording of two seconds would sound better. The user has a file to listen to.
6. **Sounds of the two new guns** are the rifle's, played slower, and those of the grenades are the bomb's and the rifle's, played faster. For their own, `tools/audio/pack.py` has to run where `assets-src/audio/guns.7z` is complete (Git LFS).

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
