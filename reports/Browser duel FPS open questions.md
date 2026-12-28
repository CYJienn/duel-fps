# Fix these points before building Duel

The design is sound enough to build, but several instructions will break or mislead you if followed as written. The most urgent are in networking. The 250 ms lag compensation cap is too small to pass the documents' own 150 ms test reliably, the message limit can punish a player for an ordinary network stall, and an unversioned install of Cloudflare's Vite plugin now fetches a version that ignores `wrangler.jsonc`. In graphics, Blender silently skips denoising for the chosen bake type, the shader warm-up step compiles the wrong shader versions, and Chrome on Windows will probably run the game on your slower Intel GPU unless you change a setting. In assets, two Poly Haven links open the wrong kind of file, and the 194 MB sound archive is too big for a normal GitHub push. Two big questions stay open until you measure them: whether the free plan gives about 9 match-hours a day or only 28 minutes, and whether the game reaches 60 FPS on your laptop. The core choices hold up: one Worker plus one Durable Object per match, the three pinned graphics versions, the movement numbers and the first-shot accuracy.

**How to read the labels.** *Confirmed* means read in a primary source, measured on this machine, or calculated from the documents' own numbers. *Inferred* means reasoned from confirmed facts, but not run. *Untested* means nobody has checked it and only a test will settle it. No game code exists yet, so every fix below still needs testing in the real build.

## Ten corrections to put in the plan first

| # | The documents say | Do this instead | Status of the problem | Phase |
|---|---|---|---|---|
| 1 | Install `@cloudflare/vite-plugin` (no version) | Pin `1.72.4` and keep `wrangler.jsonc` | Confirmed | 0 |
| 2 | Rewind cap 250 ms | 400 ms; log every time the cap is hit | Inferred from a delay budget | 2 |
| 3 | 40 messages/s, burst of 20 | Burst of about 90; drop extras, never disconnect; limit commands separately | Inferred | 1 |
| 4 | Test with 150 ms added delay (no method given) | Use a small local TCP delay proxy, not browser throttling | Confirmed by measurement | 1 |
| 5 | 620 and 380 RPM (no timing rule) | Carry the leftover time into the next shot | Confirmed by calculation | 2 |
| 6 | Bake Diffuse in Blender, then denoise | Denoise in a separate step after the bake | Confirmed in source | 4 |
| 7 | Bloom, tone mapping and SMAA in one pass | Put SMAA in its own pass, last | Order confirmed; visible effect untested | 4 |
| 8 | Call `renderer.compileAsync()` | Set the composer's buffer as render target first | Confirmed in source | 4 |
| 9 | `powerPreference: 'high-performance'` | Also set the browser to High performance in Windows, and show the GPU name in game | Inferred for WebGL | 4 |
| 10 | Two Poly Haven links; originals in the repo | Replace both links; keep the sound archive out of Git | Confirmed | 0 and 4 |

## Networking needs the most correction

**Pin the build tools (confirmed).** On npm, `latest` for the Vite plugin is now 2.2.3, while the 1.x line sits under `latest-1` at 1.72.4 ([npm tags](https://registry.npmjs.org/-/package/@cloudflare/vite-plugin/dist-tags)). Version 2 reads `cloudflare.config.ts` and does not support Wrangler configuration files ([release PR](https://github.com/cloudflare/workers-sdk/pull/17416)). Cloudflare's own [get-started page](https://developers.cloudflare.com/workers/vite-plugin/get-started/) still shows the unversioned install, so the mistake is easy to make. The test package was also renamed: use `@cloudflare/vitest-plugin` ([npm](https://registry.npmjs.org/@cloudflare/vitest-plugin/latest)). A sensible starting set is Wrangler 4.177.0, Vite 8.4.6, Vitest 5.1.2 and the plugin at 1.72.4. The published version ranges allow this set, but nobody has installed it together. Start with compatibility date `2026-12-17`, because the current Wrangler ships a runtime from that day ([npm](https://registry.npmjs.org/wrangler/latest)) and may reject a later date.

**Raise the rewind cap (inferred).** The server must rewind by the round trip, plus the interpolation delay, plus small waits for batching and buffering. With 150 ms added, a 20 ms real connection and 66 to 100 ms of interpolation, that comes to about **270 to 300 ms**, and about 370 ms in a bad case. Falling 50 ms short puts a running target 0.27 m from where you aimed, which is more than twice the 0.12 m head radius. [Fragbreak](https://zackproser.com/blog/fragbreak-multiplayer-shooter-cloudflare), the reference project, caps at 600 ms and hit 100 of 100 aimed shots with 150 ms added.

There is a fair argument for a lower cap: VALORANT cut its own from 200 to 140 ms ([patch 6.02](https://playvalorant.com/en-us/news/game-updates/valorant-patch-notes-6-02/)). A large cap lets a victim be shot after reaching cover, and at 400 ms they could have run about 2 m. Two players near Singapore should rarely get near the limit, so 400 ms mainly affects slow connections. Have each shot carry the snapshot tick it was aimed at, not a clock time, and reject ticks that are impossible or far from the server's own estimate.

**Loosen the message limit (inferred).** WebSocket messages arrive in order, so a stall delivers everything at once. A one-second stall releases about 30 messages, and Fragbreak recorded a worst gap of **2,314 ms**, which would release about 70. The documents' burst of 20 would reject honest players. Prevent speed hacks by limiting movement commands instead: run one per tick, allow brief catch-up, and discard the rest. Valve's public engine code uses this kind of budget ([Source SDK](https://github.com/ValveSoftware/source-sdk-2013/blob/master/src/game/server/player.cpp)).

**Do not trust browser throttling (confirmed).** In Chrome 159 on this machine, 150 ms of emulated latency left WebSocket round trips at about 0.3 ms. A TCP proxy adding 75 ms each way gave a median of 164 ms. Without the proxy, your "150 ms" test would pass while testing nothing. The proxy is about 30 lines of Node and should also be able to freeze traffic for two seconds.

**The free-plan allowance is unresolved (untested).** The documents estimate 9 match-hours a day by counting 20 incoming messages as one request. Cloudflare describes that ratio as "[billing-only](https://developers.cloudflare.com/durable-objects/platform/pricing/)" and does not say whether it applies to the free limit of 100,000 requests a day.

| If the 20:1 ratio… | Play time per day | Longest matches (14.3 min) per day |
|---|---|---|
| applies to the free limit | about 9.3 hours | about 38 |
| does not apply | about 28 minutes | **about 1.9** |

The documents say to check the dashboard, but its metrics show raw message counts, so that will not answer the question. Instead, send more than 100,000 messages in one UTC day during phase 1 and see whether requests start failing. If they do, send 15 packets a second with four commands each. That halves the count but adds up to about 33 ms of input delay. The other option is the paid plan.

**Do not treat the location hint as fixed (untested).** Cloudflare says to prefer plain `apac` for general Asia-Pacific use ([data location](https://developers.cloudflare.com/durable-objects/reference/data-location/)). A third-party tracker shows `apac-se` rooms landing in Singapore 64% of the time and Hong Kong 36% ([tracker](https://where.durableobjects.live/region/apac-se)). The same site expects nearly identical latency from Kuala Lumpur with either hint or none, about 17 to 18 ms ([KUL page](https://where.durableobjects.live/colo/KUL)). The evidence is too weak to pick a winner. Make the hint a config value, create about 20 rooms each way, and log where they land.

**Smaller additions.** The documents left the rate-limit syntax unchecked. It is a top-level `ratelimits` array with a period of 10 or 60 seconds ([docs](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)). Cloudflare advises against using IP addresses as the key, but with no accounts, a loose per-IP limit on room creation is a reasonable exception. Whether the binding works on the free plan is unconfirmed. Deploys now wait up to 300 seconds by default for active rooms ([changelog](https://developers.cloudflare.com/changelog/product/durable-objects/)). A long match lasts about 14 minutes, so "do not deploy during a match" still applies.

## Gunplay numbers hold, but timing rules are missing

**The main feel targets pass on paper (confirmed by calculation).** At 60 Hz, counter-strafing drops the rifle below 34% speed in **83 ms**, inside the 70 to 90 ms target. Only releasing the key takes 200 ms. A standing first shot aimed at the exact centre of the head hits **80%** of the time at 25 m, against 3% while running. A rifle headshot through a helmet does 100.1 damage at 30 m, so it kills by a very small margin, and it stops killing at about 31 m. Keep the 30 m sightline limit, and do not round damage down at intermediate steps.

**Fire rate needs one explicit rule (confirmed by calculation).** If the code sets the next shot to "now plus the delay", the 60 Hz tick turns 620 RPM into **600** and 380 into **360**. Use `next = max(next, now - tick) + cycle`, with the player's command tick as "now". This keeps the correct average and stops idle time from banking extra shots.

**Jump height depends on how gravity is coded (confirmed by calculation).** The documents promise about 1.4 m. The simplest 60 Hz method gives **1.32 m**; applying half of gravity before the move and half after gives 1.385 m. Use the half-and-half method.

**Crouch-jumping can break the map (inferred).** The documents do not say how far the feet lift when a player crouches in the air. If they lift by the full 0.46 m height difference, a player reaches 1.85 m and can stand on 1.83 m "full" cover. CS:GO's published ledge heights suggest about 0.23 m ([Mapper's Reference](https://developer.valvesoftware.com/wiki/CS:GO_Mapper%27s_Reference), seen in search only), which gives about 1.62 m here. Use 0.23 m, and allow no stepping up while airborne. Head-peek cover at 1.42 to 1.52 m can still be climbed this way, so decide whether you want that and add it to the map checks.

**Two values are choices, not CS:GO facts.** The 0.4 s spray reset has no reliable source. The hit slowdown (45% or 55% speed for 0.5 s) is milder and shorter than a [2015 description of CS:GO](https://csgoplus.blogspot.com/2015/04/what-is-tagging-and-how-does-it-work.html), where an AK hit left an M4 holder at about 32% and recovery took over a second. Start with the documents' values and tune them by playing. Keep friction 5.2 and acceleration 5.5: the settings dump that says 5 appears to drop decimals.

**Mouse input is mostly right.** Raw input is listed as supported in current Chrome, Edge, Firefox and Safari on Windows and macOS ([MDN data](https://github.com/mdn/browser-compat-data/blob/main/api/Element.json)). The sample code relies on a returned promise, which that data does not list for Firefox, so also listen for `pointerlockchange` and `pointerlockerror`. Some Windows games report sudden false mouse jumps. The cause is unknown, so log extreme lone movements before you filter any.

## The graphics plan works, but its pipeline has traps

**Keep the three pinned versions (confirmed).** `postprocessing` 6.39.6 accepts three.js only below 0.188 ([npm](https://registry.npmjs.org/postprocessing/6.39.6)), so moving to the newest three.js would leave its supported range. A half-resolution crash with three 0.187 was fixed in `n8ao` 2.0.2 ([fix](https://github.com/N8python/n8ao/pull/56)), so 2.1.2 is safe from it.

**Split the final pass.** `postprocessing` sorts the effects inside a pass, whatever order you list them in ([source](https://github.com/pmndrs/postprocessing/blob/v6.39.6/src/passes/EffectPass.js)). SMAA therefore runs before tone mapping, on very bright raw colours, which should weaken edge smoothing around lamps. Use one pass for bloom and tone mapping, then a second for SMAA. Compare screenshots, because nobody has checked how visible the difference is.

**Fix the Blender recipe.** Cycles turns the denoiser off when a pass does not support it ([session code](https://github.com/blender/blender/blob/v5.3.1/intern/cycles/blender/session.cpp)), and the Diffuse passes do not ([pass code](https://github.com/blender/blender/blob/v5.3.1/intern/cycles/scene/pass.cpp)). Bake first, save the image from the script, then denoise it separately. Generate the visible map from the same JSON as the collision map, so the two cannot drift apart. Have the script add bevels and trims, because plain boxes look flat. Blender is not installed on your laptop yet; use 5.2 LTS and start with a one-room bake at 512 pixels.

**Change the map compression command (inferred, not run).** The flags exist and mostly do what the documents say. Three side effects matter for a lightmapped map: lightmap coordinates are cut to 12 bits, which is half a texel on a 2048 atlas ([source](https://github.com/donmccurdy/glTF-Transform/blob/v4.5.1/packages/functions/src/quantize.ts)); `--join-named false` keeps named objects separate, so draw calls stay high ([source](https://github.com/donmccurdy/glTF-Transform/blob/v4.5.1/packages/functions/src/join.ts)); and automatic instancing is on. Give each lightmap atlas its own material, then try:

```bash
gltf-transform optimize map.glb map.tmp.glb --compress false --texture-compress ktx2 \
  --texture-size 2048 --simplify false --palette false --instance false --prune-attributes false
gltf-transform meshopt map.tmp.glb map.opt.glb --quantize-texcoord 16
```

Install [KTX-Software 4.4.2](https://github.com/KhronosGroup/KTX-Software/releases) for this step. Ship the lightmap as a half-float EXR at first. Compressed HDR lightmaps would cut video memory from 32 MiB to 4 MiB each, but the encoder for them is still a release candidate.

**Warm up shaders correctly (confirmed in source).** Three.js picks shader versions using whichever render target is active at that moment ([source](https://github.com/mrdoob/three.js/blob/r187/src/renderers/webgl/WebGLPrograms.js)). Load the lightmaps and bake the light probes first. Then call `renderer.setRenderTarget(composer.inputBuffer)`, compile both scenes, and reset the target. Still render two or three hidden frames with flash, smoke, decals and the enemy, because compiling alone does not cover shadows, effects or texture uploads.

**Light probes are usable, with a known weakness.** `LightProbeGridWebGL` exists in this version, but it has no wall check, so light can leak between rooms ([source](https://github.com/mrdoob/three.js/blob/r187/examples/jsm/lighting/LightProbeGridWebGL.js)). Its bake time is unmeasured. If it leaks or runs slowly, store one ambient colour per floor cell and blend between them.

**60 FPS is unproven, and the GPU matters most.** Your laptop has both Intel UHD Graphics and an RTX 4050. Chrome's documentation says that on Windows it normally uses one GPU for everything, usually the integrated one on laptops, and that the power preference has no effect ([Chrome](https://developer.chrome.com/docs/web-platform/webgpu/troubleshooting-tips)). That page covers WebGPU. Chromium's [feature list](https://chromium.googlesource.com/chromium/src/+/main/ui/gl/gl_features.cc) suggests WebGL behaves the same way. Set your browser to High performance under Windows Settings, Display, Graphics, restart it, and check `chrome://gpu`. Record results for both GPUs, because your friend may not know about this setting. No published timing was found for this effects stack on a similar laptop.

## Assets are mostly usable, with loose ends

**The gun licences check out (confirmed).** FJH published the [original rifle mesh](https://sketchfab.com/3d-models/ak-74m-assault-rifle-9084c3bae8224d338103997bc3101480) under CC BY 4.0, which allows adapted versions with credit. TORI106's [likely original pistol](https://sketchfab.com/3d-models/9mm-pistol-43bc09f5aace4346a8a2b6e1580fc03f) has the same licence. Credit both the animator and the mesh author. **The arms are the gap**: neither page says who made them. Ask the animator, LokitoBlu, before phase 4. If they do not answer, [BAMEN's military arms](https://sketchfab.com/3d-models/free-fps-arms-gameready-rigged-296d30fc705b4dff85c2c8a2d2724e7f) are CC BY, but the animations would need to be transferred to them in Blender.

**Mixamo is still a grey area (unresolved).** Adobe's [FAQ](https://helpx.adobe.com/creative-cloud/faq/mixamo-faq.html) allows video games but does not mention browser delivery. The safer character is [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox), which has realistic military figures under the MIT licence. The cost is extra work, because no rifle, aiming or death clips were found in it. Quaternius offers a [CC0 animation library](https://quaternius.itch.io/universal-animation-library), but its free version's clip list was not visible. If you want speed, use Mixamo, ship only the merged file and accept the uncertainty. If you want clear rights, use Rocketbox.

**Correct the download list.** `industrial_pipe_and_valve_01` and `reinforced_concrete_02` are HDRI lighting files, not a prop and a wall texture. Use [modular_industrial_pipes_01](https://polyhaven.com/a/modular_industrial_pipes_01) and [concrete_wall_008](https://polyhaven.com/a/concrete_wall_008). Poly Haven also covers the missing [crates](https://polyhaven.com/a/wooden_crate_02), [barrels](https://polyhaven.com/a/Barrel_02) and [shelves](https://polyhaven.com/a/steel_frame_shelves_01), all CC0. For sounds, CC0 options exist for [concrete footsteps](https://freesound.org/people/SiriusS19YT/sounds/868548/), [shell casings](https://freesound.org/people/GrayJoy/sounds/210102/) and [metal impacts](https://opengameart.org/content/metal-impact-sounds). Bullet hits on concrete will need layering from several files. Freesound needs your login, as Sketchfab and Mixamo do.

The [firearm sound library](https://opengameart.org/content/the-free-firearm-sound-library) is broader than the documents say: its tags include automatic rifles and handguns. At 194 MB it exceeds GitHub's **100 MiB** limit per file ([GitHub](https://docs.github.com/en/repositories/working-with-files/managing-large-files/about-large-files-on-github)). Keep the archive outside the repo and commit only the clips you use. The rifle model is 55.7 MB as downloaded, more than double the 25 MB target for the whole first download, so compression is required.

## What is settled, and what only a test can settle

**These points are confirmed, so build on them as written:**

| Point | Evidence |
|---|---|
| A light 60 Hz loop fits the CPU limits: each incoming message resets a 30-second allowance (how timer work is counted is not documented) | [Cloudflare limits](https://developers.cloudflare.com/durable-objects/platform/limits/) |
| A waiting lobby can sleep with sockets open once all timers are cleared | [Lifecycle](https://developers.cloudflare.com/durable-objects/concepts/durable-object-lifecycle/) |
| The server clock does not advance during CPU work, so count ticks instead | [Performance APIs](https://developers.cloudflare.com/workers/runtime-apis/performance/) |
| The older `migrations` setting still works; keep it, because the newer `exports` form cannot be undone after deploying | [Migrations](https://developers.cloudflare.com/durable-objects/reference/durable-objects-migrations/index.md) |
| 30 snapshots a second is achievable on this hosting; Fragbreak measured 30.00 | [Fragbreak](https://zackproser.com/blog/fragbreak-multiplayer-shooter-cloudflare) |
| The double-brightness fix targets code that exists in three.js r187 | [r187 source](https://github.com/mrdoob/three.js/blob/r187/src/renderers/shaders/ShaderChunk/lights_fragment_begin.glsl.js) |

Clearing the timer matters more than the documents suggest. With compatibility dates from 1 October 2026, pending timers can keep an empty room awake, and billed, for up to 15 minutes ([changelog](https://developers.cloudflare.com/changelog/product/durable-objects/)).

**These questions need your own tests:**

| Question | Test | When | If it fails |
|---|---|---|---|
| Does 20:1 apply to the free limit? | Send over 100,000 messages in one UTC day | Phase 1 | Fewer, larger packets, or the paid plan |
| Is 66 to 100 ms of interpolation enough? | Log median, 95th percentile and worst snapshot gap for 10 minutes | Phase 1 | Raise the upper limit |
| Which location hint is best? | 20 rooms each way, from both homes | Phase 1 | Change the config value |
| Do rooms survive a restart? | Use `evictDurableObject` in tests; local development never evicts | Phase 1 | Fix saved seats and score |
| Is a 400 ms cap fair? | Count cap hits and "shot behind cover" complaints | Phase 2 | Lower it |
| Does the game reach 60 FPS? | Your laptop on each GPU, toggling one effect at a time | **Phase 2, then 4** | Lower render scale first, then AO |
| Is the bake usable? | One small room, start to finish | Before phase 4 | More samples, or simpler lighting |

## Conclusion

Most of the errors share a pattern: the documents name the right tool but skip a detail that fails silently. The denoiser turns itself off, the browser delays nothing, the fire rate loses 20 RPM, and none of them shows an error. For this project, a visible measurement is worth more than another round of reading. Build the debug overlay in phase 1, showing ping, snapshot gaps, rewind time and GPU name, and keep it through every phase.

I would also change the order of work. The plan leaves performance until phase 5 and the lighting pipeline until phase 4, yet those carry the most uncertainty. Put a rough effects stack on the grey test map in phase 2, and bake one small room before you download the full asset list. If either goes badly, you will find out while changing direction is still cheap.
