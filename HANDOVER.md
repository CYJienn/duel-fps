# Handover, 30 December 2026

What is still open. The results of the last update are at the end of section 7 in `PLAN.md`.

## Where things stand

- **`main`:** the whole team update (teams, bomb, Harbour and Old Town, phones). The network protocol is version 8. All tests pass: 209 unit, 40 room and 32 browser tests.
- **Live site:** https://duel-fps.duel-fps.workers.dev still runs commit `0998b1b`, the version before this update.

## What is left to do

1. **Put it online,** when nobody is playing, because a deployment drops the players. The user has said yes to this once all tests pass. It needs the user's Cloudflare login, so from the laptop: `git checkout main`, `git pull`, `npm ci`, `npm run deploy`. Afterwards the live tests in `README.md`.
2. **Browser tests with the real picture** on the laptop, plugged in: `npx playwright test --workers=1`. In the cloud they ran without drawing the 3D scene (`DUEL_NO_PICTURE=1`).
3. If "shooting with 0 ms added delay" fails again, look at "worst snapshot gap" in its output. The reason of the one failure is not known. Do not loosen the limit before it is clear.
4. Delete this file when nothing in it is open any more.

## Questions for the user

1. **Female soldier.** "Female" still shows the male soldier, and says so. The model `Military_Female_02` from https://github.com/microsoft/Microsoft-Rocketbox (MIT licence, about 133 MB) has to be downloaded into `assets-src/opponent-female/`. Ask before the download.
2. **Cloudflare plan.** With ten people in a match the free plan may last only minutes to about two hours a day (risk R1 in `PLAN.md`). The paid plan costs at least 5 US dollars a month. Ask before anything that costs money.
3. **Spectators** see live through any player's eyes, so they could help a friend. A delay would prevent that.
4. **Depot** is left out of "Random" for 4v4 and 5v5, because the hall is too small for ten.

## Known traps

- Windows puts programs without a window on four energy-saving cores. `tests/e2e/setup.ts` deals with it. On battery everything is slower, and with the lid closed the laptop sleeps.
- Never run browser tests on the laptop or deploy while the user is playing.
- Blender (for `tools/bake/`) is on the laptop only. The finished maps are in `public/assets/maps/`.

## Not tested by anybody yet

Several real people in one match, a real mouse, a real phone (iPhones not even simulated), this version on the live site, other browsers than Chrome, and the frame rate with ten people on a weak computer.

## How the user likes to work

- Simple English, short answers. Say honestly what was tested and what was not.
- Ask before downloads and before anything that costs money. Never ask for passwords or tokens. Never put the user's email address into the repository; commits use the GitHub no-reply address.
- Finish and test one thing before the next.
- The repository stays private: it holds the original downloads in `assets-src/`.
