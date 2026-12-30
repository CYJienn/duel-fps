# Handover, 30 December 2026

What is still open after the work in the cloud. Read `CLAUDE.md` (project rules) and the last part of section 7 in `PLAN.md` (results) first.

## Where things stand

- **Live site:** https://duel-fps.duel-fps.workers.dev runs commit `0998b1b`, the version before this update.
- **Branch `fix/bodies-helmet-knife-aim`:** the whole team update, all features written. The network protocol is version 8.
- **On the final code:** types clean, 209 unit tests and 40 room tests pass. The browser tests are **not finished**: the cloud computer has no graphics chip and is far too slow for them.

## What is left to do, on the laptop

1. Plug it in, close other programs, and do not play during the tests.
2. `git fetch origin && git checkout fix/bodies-helmet-knife-aim && git pull`, then `npm ci`.
3. `npx playwright test tests/e2e/combat.spec.ts --workers=1 --repeat-each=5`. This is the test that failed once with 7 of 10 hits. A fault that fits is fixed (`src/client/net/clock.ts`), but it is not proven that it was the reason.
4. `npx playwright test --workers=1` (32 tests, about 20 minutes).
5. Write the result into `PLAN.md`, section 7, "The browser tests are not finished on the final code".
6. Putting it online: `npm run deploy`, only when all tests have passed and nobody is playing. Afterwards the live tests in `README.md`.
7. Delete this file.

If the shooting test fails again: a shot fired while the server itself stands still can still be refused. Look at "worst snapshot gap" in its output. Do not loosen the limit before the cause is clear.

## Known traps

- Windows puts programs without a window on four energy-saving cores. `tests/e2e/setup.ts` deals with it. On battery everything is slower, and with the lid closed the laptop sleeps.
- Never run browser tests or deploy while the user is playing. A deployment during a match drops the players.
- Only one chat should work on this branch at a time.
- Blender (for `tools/bake/`) is on the laptop only. The finished maps are in `public/assets/maps/`.

## Questions for the user

1. **Female soldier.** "Female" still shows the male soldier, and says so. The model `Military_Female_02` from https://github.com/microsoft/Microsoft-Rocketbox (MIT licence, about 133 MB) has to be downloaded into `assets-src/opponent-female/`. Ask before the download.
2. **Cloudflare plan.** With ten people in a match the free plan may last only minutes to about two hours a day (risk R1 in `PLAN.md`). The paid plan costs at least 5 US dollars a month. Ask before anything that costs money.
3. **Spectators** see live through any player's eyes, so they could help a friend. A delay would prevent that.
4. **Depot** is left out of "Random" for 4v4 and 5v5, because the hall is too small for ten.

## Not tested by anybody yet

Several real people in one match, a real mouse, a real phone (iPhones not even simulated), this version on the live site, other browsers than Chrome, and the frame rate with ten people on a weak computer.

## How the user likes to work

- Simple English, short answers. Say honestly what was tested and what was not.
- Ask before downloads and before anything that costs money. Never ask for passwords or tokens. Never put the user's email address into the repository; commits use the GitHub no-reply address.
- Finish and test one thing before the next.
- The repository stays private: it holds the original downloads in `assets-src/`.
