# Handover, 30 December 2026

For the next chat. Read this file, then `CLAUDE.md` (project rules), then section 7 of `PLAN.md` (results of this update). The other documents only when you work on their subject.

## Start here

The work is **not on `main`**. A new cloud chat opens on `main`, so first get the branch. The repository is `CYJienn/duel-fps` (private).

```
git fetch origin fix/bodies-helmet-knife-aim
git checkout fix/bodies-helmet-knife-aim
```

If `src/shared/maps/harbour.json` exists, you are in the right place. Then do "What is left to do" below, in that order.

Limits: do not deploy, do not download the soldier model without the user's yes, nothing that costs money without asking. Only one chat should work on this branch at a time.

## Where things stand

- **Live site:** https://duel-fps.duel-fps.workers.dev runs commit `0998b1b`, the version before this update. Leave it as it is until the user says to put the new version online.
- **`main`:** also `0998b1b`.
- **This branch, `fix/bodies-helmet-knife-aim`:** the whole team update. All features are written. The last tests are not finished, so it is **not merged yet**.
- The network protocol went from version 7 to 8.

## What the user asked for last

1. "once you finished everything, merge everything into main."
2. To continue in the cloud, because running it locally took too long and the laptop should be free to close.

The feature list of this update and what became of each point is the table in section 7 of `PLAN.md`.

## What is left to do

1. **Tests on the final code.** The last two fixes (below) came after the last complete run. Run:
   - `npm ci`
   - `npm run typecheck`
   - `npm run test:unit` (206 tests, about 2 minutes on the laptop)
   - `npm run test:room` (40 tests, about half a minute)
2. **Browser tests** (`npx playwright test --workers=1`, 32 tests, about 20 minutes on the laptop). See "Browser tests in the cloud".
3. **One open failure:** `tests/e2e/combat.spec.ts`, "shooting with 0 ms added delay". See below.
4. **Write the result into `PLAN.md`,** section 7, the last paragraph called "Tests on this laptop". Say what ran where, and what did not run.
5. **Merge into `main`.** `main` has nothing that this branch lacks, so a fast-forward works. If the cloud may not push to `main`, open a pull request and give the user the link. If something fails and you cannot explain it, tell the user before merging.
6. **Do not deploy.** The cloud has no Cloudflare login, and the user has not asked for it.
7. Delete this file in the last commit before the merge, or shorten it to what is still open.

## State of the tests

| Check | Result | On the final code? |
|---|---|---|
| Types, browser and server | clean | yes |
| Unit tests | 206 of 206 | no: before the browser fix in `src/client/game.ts` and the new value in `src/shared/config.ts` |
| Server tests (room) | 40 of 40 | no: same |
| Bomb: plant, defuse, explode, run out of time | 3 of 3 | yes |
| A browser that hangs for 6 s stays connected | 1 of 1, failed before the fix | yes |
| A 1.5 s break in the connection | 2 of 2 | yes |
| All other browser tests | stopped by the user after 8 of 30: 7 passed, 1 failed | yes |
| The same tests one build earlier | 28 of 31, the three failures are explained below | no |

### The three failures of the earlier complete run

- **Bomb not planted in 5 s.** Real fault, fixed. When a player's input stopped for more than 250 ms, the server threw planting and defusing back to zero. Now the work waits (`step()` in `src/server/simulation.ts`, test in `tests/unit/match.test.ts`).
- **Nobody died in 150 s** (friends test). The test only walked towards the enemy and hoped. Now it also shoots. Passed 2 of 2 since.
- **One of 45 bullets drawn 33.9 cm from the server's place** (150 ms). Has not come back in 3 runs, all within 0.1 cm. In a small model of browser and server the same thing appears only when the browser stands still for 300 ms or more in the middle of a spray. That fits, but it is not proven for that run. The test now prints the longest frame.

### Found while repeating the bomb test

- **A browser that hung for more than 5 s ended its own connection,** although the server had kept sending. The match paused and the round started again. Real fault, reproduced on purpose, fixed in `frame()` in `src/client/game.ts` (`quietMs`, `NET.deadAfterMs`), test in `tests/e2e/duel.spec.ts`. One bomb test lost both connections at the same moment. This fault may have been the reason, but nothing was logged then. The tests now print who ended a connection and why.

### Still open: shooting with 0 ms added delay

Failed once in the last run: 10 shots at the target, 7 hits, at least 9 expected. It passed in the complete run before. The cause is **not known**. What is known:
- The laptop was on battery and slow. This test also takes two pictures in the middle of the shooting, which the 150 ms version does not, and that one passed in the same run with 7 of 7.
- Check first whether it fails again (`--repeat-each=5`). Then look at the 3 misses: did the target change direction during a picture, or did the page stand still?
- Do not loosen the limit before the cause is clear. Rule 1 in `CLAUDE.md`: the server decides hits, so a miss that the player saw as a hit would be a real fault.

## Browser tests in the cloud

- They use installed Chrome (`channel: 'chrome'` in `playwright.config.ts`) and two or three 3D pages at once. A cloud machine has no graphics card, so expect them to be very slow there, and failures by timeout that say nothing about the game.
- Try one short test first: `npx playwright test tests/e2e/teams.spec.ts -g "character page" --workers=1`. If Chrome is missing and cannot be installed, or the test is far too slow, stop there and report it. Do not spend hours on it, and do not raise limits just to get a pass.
- Rules, bots, delays and lag can be tested without a browser: `tests/unit/`, `tests/room/`, and `tools/bots.ts` (scripted players against `npx vite preview`).
- `tests/e2e/setup.ts` only does something on Windows.
- What the cloud cannot check stays open for the laptop. Write it down as not tested.

## Known traps

- **On the laptop:** Windows puts programs without a window on four energy-saving cores. When these are full, the local server falls seconds behind and tests fail for no fault of the game. `tests/e2e/setup.ts` deals with it. On battery everything is slower, and with the lid closed the laptop sleeps.
- Never run browser tests or deploy while the user is playing. A deployment during a match drops the players.
- Blender (for `tools/bake/`) is on the laptop only. The finished maps are in `public/assets/maps/`, so nothing has to be baked again.
- `public/licences.txt` is written from `CREDITS.md` by `tools/licences.mjs`.

## Questions for the user

1. **Female soldier.** "Female" still shows the male soldier, and says so. The model `Military_Female_02` from https://github.com/microsoft/Microsoft-Rocketbox (MIT licence, about 133 MB: one `.fbx` and twelve `sf004_*.tga`) has to be downloaded into `assets-src/opponent-female/`. **The user has not said yes to the download.** Ask first.
2. **Putting it online.** Only when the user says so, and from the laptop. Afterwards the live tests in `README.md`.
3. **Cloudflare plan.** With ten people in a match the free plan may last only minutes to about two hours a day (risk R1 in `PLAN.md`). The paid plan costs at least 5 US dollars a month. Ask before anything that costs money.
4. **Spectators** see live through any player's eyes, so they could help a friend. A delay would prevent that.
5. **Depot** is left out of "Random" for 4v4 and 5v5, because the hall is too small for ten.

## Not tested by anybody yet

Several real people in one match, a real mouse, a real phone (iPhones not even simulated), this version on the live site, other browsers than Chrome, and the frame rate with ten people on a weak computer.

## How the user likes to work

- Simple English, short answers. Say honestly what was tested and what was not.
- Ask before downloads and before anything that costs money. Never ask for passwords or tokens. Never put the user's email address into the repository; commits use the GitHub no-reply address.
- Finish and test one thing before the next.
- The repository stays private: it holds the original downloads in `assets-src/`.
