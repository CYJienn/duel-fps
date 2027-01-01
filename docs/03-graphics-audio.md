# Graphics, performance, collision, sound and mouse

Labels: **[read]** checked in research, **[seen]** search only, **[tested]** code ran during research, **[start]** project starting value to tune. Tests used a software GPU, so they prove compatibility, **not frame rate**.

**Main idea:** realism comes from baked light, texture detail, roughness variation, bevels and decals. More post effects will not fix a flat scene.

## Versions

Pin `three@0.187.0`, `postprocessing@6.39.6`, `n8ao@2.1.2`. They were tested together. three r188 is newer, but `postprocessing` does not declare support for it, and [r188 removed](https://github.com/mrdoob/three.js/releases/tag/r188) [read] several passes that tutorials still use.

Use `WebGLRenderer`. The [official manual](https://threejs.org/manual/en/webgpurenderer) [read] still calls `WebGPURenderer` experimental, and it does not support `EffectComposer` or `ShaderMaterial`.

Old tutorials will mislead you: `RGBELoader` is now `HDRLoader`, `Clock` is now `Timer`, and `LightProbeGrid` is `LightProbeGridWebGL` for WebGL. See the [migration guide](https://github.com/mrdoob/three.js/wiki/Migration-Guide) [read].

```js
const renderer = new THREE.WebGLRenderer({
  antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.NoToneMapping;   // tone map once, in the post stack
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
```

Chrome on Windows may ignore `powerPreference` and use the integrated GPU, so show the GPU name in the game.

## Lighting

1. **Static map:** lightmap baked in Blender.
2. **Characters and weapon:** `LightProbeGridWebGL` plus an indoor environment map through `PMREMGenerator`.
3. **One** shadow-casting light, for characters and props. Do not count it twice with the bake.
4. **Muzzle flash:** 1 or 2 pooled point lights that always exist at intensity 0, so shaders do not recompile mid-fight.

### Blender bake [start]

1. Apply transforms. Add a second UV map with no overlaps and at least 4 texels of padding.
2. Cycles, bake type Diffuse, Direct and Indirect on, **Color off**, 32-bit float, 512+ samples. Cycles silently skips denoising for Diffuse bakes, so save the EXR from Python and denoise it as a separate step.
3. One or two 2048² atlases, 20 to 40 texels per metre.
4. Export EXR or HDR and load it separately, because core glTF has no lightmap slot.
5. Set `texture.channel = 1`, match `flipY`, use linear colour, and start at `lightMapIntensity = Math.PI`. Calibrate against a white plane.

If Blender is not available in the session, say so and ask the user. Do not silently replace the bake with real-time lights.

### The larger Depot (built 30 December 2026, again larger on 1 January 2027)

- `sh tools/bake/bake.sh depot <work folder> 64`. The walls and floors have a light picture of 3072², trims and props one of 2560², about 21 pixels per metre. With the denoiser 64 samples are enough. On two processor cores without a graphics chip this takes about 90 minutes, or longer when something else runs.
- **Size:** 19.4 MB instead of 14.9 MB. With everything else a first start on Depot downloads 37 MB. The light is packed at quality 60 (1% average error on walls), the pictures of floor and concrete have 1536 pixels, those of small props 512.
- The two loading bays are 5.8 m high, the rest stays at 4.2 m. Containers in the bays are 2.6 m high: nobody gets on top of them, and the view from above looks over them.

### Explosions (1 January 2027)

- `tools/bake/explosion.py` solves burning gas on a grid of 120³ cells: it is carried along, swirls, rises when it is hot, spreads while it burns and cannot go through the floor. Then it is looked at from the side in 64 moments over 2.7 s. The picture (`blast.webp`, 0.2 MB) holds heat, light on the smoke and cover, one in each colour. This is our own work, so no licence is needed. Blender's own simulation does not run in the Python module.
- `src/client/render/blast.ts` shows the moments one after the other on a flat picture that turns to the camera, with a little of the next one mixed in. The colour of the fire comes from its heat, and the smoke takes the light of the place.
- Around it: a flash and a light that die away, sparks, stones, and soot on the floor. After about one second the smoke gets thin, so nobody can hide in it for long.
- **A flashbang is pure white.** While the white goes away, the picture is up to 15 times too bright (`FX.dazzle`): white at half strength over a dark picture would look grey.

### Chinese New Year (1 January 2027)

- What other shooters do: Valorant celebrates with passes, sprays and gun skins in red, black and gold, and I found no map of it that was decorated. For CS:GO I only found gun skins. Overwatch hangs lanterns on a map and has fireworks. So the style is theirs (lanterns, red and gold, fireworks), and every piece is our own.
- `tools/look/festive.mjs` finds the places on the drawn walls: ropes with lanterns from wall to wall, papers on flat pieces of wall, with the light that falls there. It leaves out everything that a player could touch, or that hangs between two players who can see each other. `tests/unit/festive.test.ts` checks that again.
- It costs four draw calls and is only downloaded in rooms that want it (0.2 MB). Fireworks are only in the sky while nobody fights.

### Real surfaces (1 January 2027)

What made the maps look like a game was not the number of triangles. Everything was clean, evenly lit, and nothing reflected.

- **Traces of use** (`src/client/render/surface.ts`). One picture (`wear.webp`, 0.25 MB, drawn by `tools/bake/wear.py`) holds stains, scuffs and cracks. The shader lays it over every baked surface by its place in the world, at several sizes, so no two walls and no two containers look the same: dirt at the foot of walls, water that ran down, rust that starts at chips, render that fell off and shows bricks, paint that flakes off letters and lines, puddles and damp ground outdoors, polish and dust on the hall floor. How much of each: `SURFACE.maps` in the config. On Low it looks into the picture once less.
- **Reflections in the floor** (`mirror.ts`). The world is drawn a second time as the floor sees it, at 0.4 of the size on Medium and 0.6 on High, and read more or less blurred, pulled long on rough ground. All floors are flat and at height 0, so one picture is enough. Small parts are left out of it. Not on Low and not on phones: there the one reflection for the whole map stays, kept blurred because it has the wrong things in the wrong places.
- **Sunbeams** (`shafts.ts`) under four skylights of Depot and their twins. In Blender the roof has real holes there, and a lamp whose light all goes one way is the sun (`SUN` and `SUNNY` in `build_map.py`). The same beams are in `lamps/depot.json`, so a player who steps into one gets bright. The dust in the air is faint (`SURFACE.shaft`): it must not hide anybody. Not on Low.
- **Grading** after AgX (`post.ts`, `GRADE`): AgX alone looks as if there was mist. A little contrast and colour, darker corners, and film grain, which also hides steps in smooth surfaces.
- **Light on the outline of players** (`LIGHT.outline`): a grey uniform gets lost in front of detailed walls. Everybody gets the same, on every quality, and only from two metres on.
- **Stones, tiles and brick** in Old Town are our own (`patterns.py`): worked out as heights in metres, with broken edges, moss in the joints and shade in every corner.
- **The gloves** (`tools/bake/glove.py`) are one distance field round the finger bones of the soldier: seams with stitches, rubber on the knuckles, a leather palm, a cuff with a strap. The mesh comes from it (5,600 triangles in front of the camera, 1,500 on a soldier), and so do colour, relief and shade.
- **Shade on the soldiers** (`soldiers.shade`): Blender works out how little light reaches the places between pouches and under straps. The head is done without the helmet.
- **Traps.** Thousands of small parts took all the room of the light picture: each piece needs a margin. So walls and floors have a picture of their own on every map, and small parts get a margin of one pixel. `outdoor.py ... pack` and `build_map.py ... pack` tell the sharpness without baking. A dark plane under the ground, against gaps, ended up in the reflection as if it were the world: it is shown only after that is taken. In Blender, anything that asks for the whole scene again and again (pipes, letters, rounded edges) is made in a scene of its own, or thousands of parts take hours.

### The two outdoor maps (built 30 December 2026, new look 1 January 2027)

- `sh tools/bake/bake.sh harbour <work folder> 64` (or `oldtown`) runs everything: Blender builds the map from the plan (`tools/bake/outdoor.py`), bakes sun and sky into one picture of 3072² for floors and walls and one of 2048² for everything small. With the denoiser 32 to 64 samples are enough (23 to 45 minutes on two processor cores). It paints the sky picture, and the files are made small.
- **Nothing in the light picture is thinner than 3.2 pixels.** A thinner strip, such as a ledge, got no light at all and turned black.
- **One light for players and guns: the sun**, or nothing when a wall is in the way. Its shadow only takes the sun away. `LIGHT.sunShade` keeps it from making the shade of a house darker than it is.
- **`LIGHT.sunExposure`** makes the picture outdoors brighter, like an eye that gets used to the shade. Without it the shade was about half as bright as in Depot and enemies were hard to see there.
- **Is the drawn map the solid map?** `LOOK_MAP=harbour LOOK_PORT=4193 node tools/look/run.mjs <places.json> <folder> 320 180 low --gaps` looks from random places and lists every wall that is drawn and not solid, or the other way round. Small differences at barrels, pillars and corners are normal: their solid shapes are boxes.

### Fix for double brightness [tested on r187]

three.js adds environment and probe light on top of lightmaps, so baked walls look too bright. Run this before any material compiles, and assert that both replacements happened:

```js
const C = THREE.ShaderChunk;
C.lights_fragment_begin = C.lights_fragment_begin.replace(
  '#if NUM_LIGHT_PROBE_GRIDS > 0', '#if NUM_LIGHT_PROBE_GRIDS > 0 && ! defined( USE_LIGHTMAP )');
C.lights_fragment_maps = C.lights_fragment_maps.replace(
  /(?:iblI|i)rradiance \+= getIBLIrradiance\( geometryNormal \);/,
  m => `\n#ifndef USE_LIGHTMAP\n${m}\n#endif\n`);
```

Colour textures use `SRGBColorSpace`. Normal, roughness, metalness, AO and lightmaps are linear.

More: [realistic rendering lesson](https://threejs-journey.com/lessons/realistic-render) [seen], [tone mapping compared](https://discourse.threejs.org/t/tone-mapping-overview/75204) [seen], [N8AO settings](https://github.com/N8python/n8ao) [read].

## Post-processing order [tested]

```js
const composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType, multisampling: 0 });
composer.addPass(new RenderPass(world, camera));
const ao = new N8AOPostPass(world, camera, w, h);
ao.setQualityMode('Low'); ao.configuration.halfRes = true;
composer.addPass(ao);

const viewmodelPass = new RenderPass(viewScene, viewCamera);   // arms and gun
viewmodelPass.clearPass.setClearFlags(false, true, false);     // clear depth only
viewmodelPass.ignoreBackground = true;
viewmodelPass.skipShadowMapUpdate = true;
composer.addPass(viewmodelPass);

composer.addPass(new EffectPass(camera,
  new BloomEffect({ mipmapBlur: true, luminanceThreshold: 1 }),
  new ToneMappingEffect({ mode: ToneMappingMode.AGX }), new Grade()));
// Its own pass: EffectPass reorders effects, so SMAA would run before tone mapping
composer.addPass(new EffectPass(camera, new SMAAEffect({ preset: SMAAPreset.MEDIUM })));
```

Use SMAA because N8AO does not work with hardware anti-aliasing. Avoid TAA, motion blur, depth of field and heavy chromatic aberration: they make enemies harder to track.

## First-person arms and weapon

- Separate scene and camera, drawn after clearing depth, so the gun never clips into walls. Background: [forum thread](https://discourse.threejs.org/t/rendering-a-gun-on-another-layer/80805) [read].
- World camera: vertical FOV **73.7** (three.js uses vertical FOV), near 0.05, far 100. Weapon camera: vertical FOV about 54, near 0.01, far 5.
- Share the environment map. Copy the main light relative to the camera, and dim it when the player stands in shadow, or the gun looks pasted on.
- Bake AO into the weapon texture, because screen-space AO skips it.
- The bullet ray starts at the **eye**. The tracer starts at the muzzle, converted between the two cameras.

## Performance [start]

| Item | Target | Limit |
|---|---|---|
| Draw calls | 150 | 300 |
| Visible triangles | 300k | 700k |
| Arms and weapon | 25k to 40k | 60k |
| Opponent | 15k to 25k | 40k |
| Texture memory | 200 MB | 350 MB |
| First download | 25 MB | 50 MB |

- **Low:** no AO, 0.7 render scale, no dynamic shadow. **Medium:** the stack above. **High:** full-resolution AO, 2048² shadow, pixel ratio up to 1.5.
- **Phones** never get corner shading, because it costs them more than everything else together. Their picture is made of fewer dots (`QUALITY.*.phonePixelRatio`).
- Pool shells, decals and smoke. No allocation in the frame loop.
- Before the round starts, call `renderer.setRenderTarget(composer.inputBuffer)`, then `renderer.compileAsync()`, then reset the target (otherwise it compiles the wrong shader versions), and render one hidden frame with flash, smoke and decals, to avoid a stutter on the first shot.

### Asset compression

[glTF Transform CLI](https://gltf-transform.dev/cli) [read]. KTX2 output also needs [KTX-Software](https://github.com/KhronosGroup/KTX-Software) [seen].

```bash
# Map. --prune-attributes false is essential: the default deletes the lightmap UVs
gltf-transform optimize map.glb map.tmp.glb --compress false --texture-compress ktx2 \
  --texture-size 2048 --simplify false --palette false --instance false --prune-attributes false
# 16 bits: the default 12 rounds lightmap UVs to half a texel
gltf-transform meshopt map.tmp.glb map.opt.glb --quantize-texcoord 16

# Weapons and characters: keep the hierarchy for animation
gltf-transform optimize gun.glb gun.opt.glb --compress meshopt --texture-compress ktx2 \
  --simplify false --flatten false --join false --palette false
```

The flags were checked in the source, but these full commands were not run.

## Collision

- One shared module: upright player cylinder against boxes and ramps. Export simple collision shapes from Blender to JSON, and use the same JSON in the browser and the Worker. Compare its hash when a player joins.
- Player and movement sizes are in `02-gunplay-map.md`.
- Fallback for complex shapes: three.js `Octree` and `Capsule`, which run in the Workers runtime [tested].
- `rapier3d-compat` **fails** there: "Wasm code generation disallowed by embedder" [tested].
- Exact determinism is not needed, because the server corrects the client. Use the same fixed step and rounded angles on both sides.

## Sound [start]

Background: [how to design a weapon sound](https://splice.com/blog/design-weapon-sound-video-games/) [seen], [five gunshot layers](https://www.liortega.com/post/first-person-shooter-gun-sound-design) [seen], [MDN panning models](https://developer.mozilla.org/en-US/docs/Web/API/PannerNode/panningModel) [read].

- **Layers:** crack (0 to 30 ms), body (50 to 200 ms), mechanical click (own gun only), low thump, room tail (0.4 to 1.2 s). At least 4 variations with 3% pitch change.
- **Own weapon:** normal stereo. **Enemy shots and footsteps:** `HRTF` panner.
- **Distance:** the crack fades first, the tail grows.
- **Behind walls:** ray-cast about 10 times a second; if blocked, low-pass at 700 to 1200 Hz and lower by 6 to 9 dB, smoothly.
- **Reverb:** one short room impulse response. A generated one avoids licence questions.
- **Footsteps** decide duels: clear when running, silent when walking or crouching. The server sends only sounds the player could hear.

## Mouse

```js
async function lockPointer(el) {
  try { await el.requestPointerLock({ unadjustedMovement: true }); }
  catch (e) {
    if (e.name === 'NotSupportedError') await el.requestPointerLock();
    else showClickToResume();
  }
}
```

- This turns off operating system mouse acceleration where supported: [web.dev](https://web.dev/articles/disable-mouse-acceleration) [read], [MDN](https://developer.mozilla.org/en-US/docs/Web/API/Element/requestPointerLock) [read].
- Sensitivity: `yaw -= movementX * sens * 0.022 * PI / 180`. Apply it every frame, with no smoothing and no delta time.
- After Esc, show "Click to resume"; the browser refuses an immediate re-lock. Clear all held keys when the window loses focus.

## Done when

- [ ] Real laptop: 60 FPS on Medium, with GPU, resolution and settings recorded. *Phase 4: about 10 ms per frame at 1920×1080 on the RTX 4050, measured in Chrome without a window. Phase 5: the Intel GPU takes 12 to 16 ms on Low and 32 to 35 on Medium. Still to do: the FPS number (F3) in a normal window*
- [x] Baked walls match the Blender render in brightness (test room within 1.2%, final map in `PLAN.md`)
- [x] The gun never clips into walls and darkens in shadow
- [x] No stutter on the first shot (nothing is prepared late; longest frame 17 to 50 ms with four game windows on one laptop)
- [ ] With eyes closed and headphones on, you can tell where the enemy is walking
