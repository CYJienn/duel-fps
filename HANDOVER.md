# Handover, 2 January 2027

What is still open. The results of the last update are at the end of section 7 in `PLAN.md`.

## Where things stand

- **The live game** has everything up to pull request 17 (commit `8cfba65`, network protocol version 14), uploaded under its secret name on 2 January in the evening and opened from the laptop: a match against a bot works there. The old name is deleted. After a large upload Cloudflare can answer with an error for new, big files for up to half an hour. Everybody who plays there uses the free daily limit of the owner. So its address is a secret: it has a name that nobody can guess, and it must never be written in this repository, a pull request or a commit. The owner has it, and the laptop keeps the name in `.wrangler/live-name.txt`, which git ignores. Strangers are sent to "Put your own copy online" in the README.
- **The repository is public.** The whole history was searched for secrets and private data before that. Only the owner can push and create pull requests, and nobody can push by force or delete a branch: see the rulesets and the pull request permissions in the settings on GitHub. So changes come as pull requests that the owner merges, and old branches stay.
- **The game shows no licences any more.** The credits are in the README and in `/licences.txt`.

## What is left to do

0. **Upload the new grenade rules and the seven seconds after a round** (protocol version 15), once it is merged. While it goes online nobody should play. The line `TESTED` in the file on the laptop has to name the tree of the newest commit on `main`.
1. **Measure the frame rate** on the laptop and on a phone. The new look was only tested without a graphics chip. **F3** shows it. What costs most is the reflection in the floor (`SURFACE.mirror`).
2. **Film the demo video again** some day: its crosshair does not climb yet (`tools/demo/record.mjs`, about 40 s for one picture without a graphics chip).
3. **Try the button "Deploy to Cloudflare"** in the README once. Nobody has yet. If it fails because the repository is too large, take it out.
4. **Play it** with a real mouse and a real phone, also the scope with the wheel and with a touchpad (`SCOPE`). Prices and the numbers of the sniper and the machine gun are starting values in `src/shared/config.ts`, and so are those of the grenades.
5. **Browser tests with the real picture** on the laptop, plugged in: `npx playwright test --workers=1`. In the cloud they run without drawing the 3D scene (`DUEL_NO_PICTURE=1`).
6. If "shooting with 0 ms added delay" fails again, look at "worst snapshot gap" in its output. The reason of the one failure on the laptop is not known. Do not loosen the limit before it is clear.

## Questions for the user

1. **A sound for the ACE.** There is none. It has to be an own recording or one with a licence that allows it, never one from another game. The code that played one is in the history of git (`git show 5d7b754:src/client/audio/engine.ts`, `ace()`).
2. **Cloudflare plan.** With ten people in a match the free plan may last only minutes to about two hours a day (risk R1 in `PLAN.md`). The paid plan costs at least 5 US dollars a month. Changing to a second free account when the limit is used up is against Cloudflare's terms (2.2.1 c). Sending fewer messages would stretch the limit. Ask before anything that costs money.
3. **Spectators** see live through any player's eyes, so they could help a friend. A delay would prevent that.
4. **Starting places.** On Harbour and Old Town the defenders can work out from their own start where the attackers are. More starts would prevent that.
5. **Sounds of the two new guns** are the rifle's, played slower, and those of the grenades are the bomb's and the rifle's, played faster. For their own, `tools/audio/pack.py` has to run where `assets-src/audio/guns.7z` is complete (Git LFS).

## Known traps

- **Putting a version online** needs the user's yes and their Cloudflare login, so it runs on the laptop: `git checkout main`, `git pull`, `npm ci`, `npm run deploy`. Or the user double-clicks `Put Duel FPS online.cmd` in the folder, a file that is not in the repository. It uploads only the commit in its line `TESTED`, so change that line first. By hand, the name has to be given: `npm run deploy -- --name <name>`. Without it, a second game goes online under the name in `wrangler.jsonc`, which everybody can read.
- For some seconds after an upload the site can answer with the start page instead of its new code, and the page stays dark. Loading it again helps. The wrong answer is not stored.
- Windows puts programs without a window on four energy-saving cores. `tests/e2e/setup.ts` deals with it. On battery everything is slower, and with the lid closed the laptop sleeps.
- Never run browser tests on the laptop or deploy while the user is playing.
- In the cloud Blender works as the Python module `bpy` 5.3.1, on the processor only. Baking Depot takes about 45 minutes there, the outdoor maps 25 to 45. The machine itself can restart and kill it: look whether it still runs (`pgrep -f build_map.py`), not only at the log. Smoke and fire simulations of Blender fail in that module, so `tools/bake/explosion.py` has its own. Heavy work beside the browser tests makes them fail.
- A test must not keep its own process busy for seconds: the delay proxy lives in it, and the game loses its connection.

## Not tested by anybody yet

Several real people in one match, a real mouse, a real phone (iPhones not even simulated), other browsers than Chrome, and the frame rate with ten people on a weak computer.

## Working on this project

- Say honestly what was tested and what was not. Finish and test one thing before the next.
- Ask before downloads and before anything that costs money.
- Everything here is public: no passwords, tokens, email addresses, paths with user names, or the address of the live game. Commits use the GitHub no-reply address.
