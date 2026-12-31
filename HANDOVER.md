# Handover, 31 December 2026

What is still open. The results of the last update are at the end of section 7 in `PLAN.md`.

## Where things stand

- **The live site** https://duel-fps.duel-fps.workers.dev: commit `8a78d54`, with the cheaper sniper and machine gun (pull request 5). Network protocol version 10.
- **`main`** has more than the live site: bots on request, hair, face and colours, countdown, bomb on the small map, helpers in the kill messages, ACE (pull request 6, merged on 31 December, commit `570814b`). Network protocol version 11. **Not online yet.**
- **Branch `feat/female-soldier`:** the woman, and no sound for the ACE any more. It waits for the user to merge the pull request. Then both go online together.

## What is left to do

1. **Put it online** after the user has merged the pull request and said yes: see "Known traps". The laptop has to be on.
2. **Play it** with a real mouse and a real phone. Prices and the numbers of the sniper and the machine gun are starting values in `src/shared/config.ts`, and so are those of the grenades.
3. **Browser tests with the real picture** on the laptop, plugged in: `npx playwright test --workers=1`. In the cloud they run without drawing the 3D scene (`DUEL_NO_PICTURE=1`).
4. If "shooting with 0 ms added delay" fails again, look at "worst snapshot gap" in its output. The reason of the one failure on the laptop is not known. Do not loosen the limit before it is clear.

## Questions for the user

1. **A sound for the ACE.** There is none: the user did not like our own shout, and the one from Valorant that the user wants belongs to Riot Games and must not be used. A shout recorded by the user or a friend would do. The old code is in the history of git (`git show 5d7b754:tools/audio/voice.py`, and `ace()` in `src/client/audio/engine.ts`).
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
