# Rendering stack and lightmap pipeline (three@0.187.0, postprocessing@6.39.6, n8ao@2.1.2; checked 28 December 2026)

Method: mostly direct reading of tagged source code and registry metadata. Nothing was installed, run or benchmarked. "Cited Findings" = stated in the source. "Inferences" = my reasoning from it, not run. Blender's own sites (docs.blender.org, developer.blender.org, projects.blender.org) returned HTTP 403 to automated fetches, so Blender facts come from the GitHub mirror of its source, or from search summaries where marked [search summary].

## 1. Do the three pinned versions work together, and are there known bugs?

### Takeaway
The peer ranges are satisfied, and the r187 half-resolution crash in n8ao was fixed before 2.1.2. No bug was found for N8AOPostPass plus a second RenderPass, or for AgX. One flaw in the design notes: with SMAA, bloom and tone mapping in a single EffectPass, SMAA runs first, on HDR colour. Put SMAA in its own later EffectPass.

### Cited Findings
- postprocessing 6.39.6 peer range is `three >= 0.168.0 < 0.188.0`; it is still npm `latest`, so three 0.188.0 (21 Dec 2026) is outside the range — [npm registry](https://registry.npmjs.org/postprocessing/6.39.6), [three](https://registry.npmjs.org/three)
- n8ao 2.1.2 (17 Dec 2026) peers: `three >=0.137`, `postprocessing >=6.30.0` — [npm registry](https://registry.npmjs.org/n8ao/2.1.2)
- n8ao 2.0.1 + three 0.187.0 + postprocessing 6.39.6 threw on every frame with `halfRes` on (`Cannot read properties of undefined (reading 'length')`) — [n8ao issue 57](https://github.com/N8python/n8ao/issues/57). Fixed in 2.0.2 — [n8ao PR 56](https://github.com/N8python/n8ao/pull/56). So do not go below 2.0.2 on r187.
- 2.1.1 fixed blank N8AOPostPass output with reversed depth buffers and added a `depthMips` on/off option; 2.1.2 only corrected the licence field to CC0-1.0 (no code change) — [n8ao commits](https://github.com/N8python/n8ao/commits/master)
- Open: n8ao 2.1.0 with halfRes loses the WebGL context on A13/A14 iPads in Safari; 2.0.2 does not. The reporter did not see it in desktop Chrome on an RTX 3060 — [n8ao issue 59](https://github.com/N8python/n8ao/issues/59)
- Open: continuous `glBlitFramebuffer ... cannot be the same image` console warnings, reported with n8ao 1.10.1, postprocessing 6.39.1, three 0.184, `multisampling={4}`, halfRes; output still looked right — [n8ao issue 53](https://github.com/N8python/n8ao/issues/53)
- Open: halfRes draws the sky black when `scene.background` is a texture — [n8ao issue 51](https://github.com/N8python/n8ao/issues/51)
- `EffectPass` sorts effects by attribute value, highest first, and refuses to merge two convolution effects — [EffectPass.js](https://github.com/pmndrs/postprocessing/blob/v6.39.6/src/passes/EffectPass.js). `SMAAEffect` declares `CONVOLUTION | DEPTH` — [SMAAEffect.js](https://github.com/pmndrs/postprocessing/blob/v6.39.6/src/effects/SMAAEffect.js). Its shader blends samples read straight from the pass's `inputBuffer` — [smaa.frag](https://github.com/pmndrs/postprocessing/blob/v6.39.6/src/effects/glsl/smaa.frag)
- AgX in postprocessing maps to three's own `AgXToneMapping()` and is the default mode — [ToneMappingEffect.js](https://github.com/pmndrs/postprocessing/blob/v6.39.6/src/effects/ToneMappingEffect.js)
- Half-float hazard: a positive `BrightnessContrastEffect` followed by a pass with bloom can create NaN that bloom spreads until the whole image is black. The fix PR was still open on 28 Dec 2026, so it is not in 6.39.6 — [postprocessing PR 765](https://github.com/pmndrs/postprocessing/pull/765)
- 6.39.x copies depth into a separate stable depth texture; `RenderPass` sets `needsDepthBlit = true` — [RenderPass.js](https://github.com/pmndrs/postprocessing/blob/v6.39.6/src/passes/RenderPass.js), [EffectComposer.js](https://github.com/pmndrs/postprocessing/blob/v6.39.6/src/core/EffectComposer.js)

### Inferences
- In the notes' single EffectPass the real order is SMAA, then bloom, then tone mapping. SMAA therefore finds and blends edges in un-tone-mapped HDR, which weakens it on bright edges (lamps, windows). Safer: `EffectPass(bloom, toneMapping)` then `EffectPass(smaa)`, at the cost of one more full-screen pass. Compare screenshots locally.
- The viewmodel RenderPass also triggers a depth copy, so a depth-based effect placed after it would see mostly gun depth. SMAA's depth predication is off by default, so the current stack should not be affected. Keep N8AO before the viewmodel pass, as the notes do.
- Avoid contrast effects before bloom unless negatives are clamped.
- Baked light already holds large-scale occlusion, so keep N8AO intensity and radius low on the map.

### Gaps
- No issue was found about N8AOPostPass + second RenderPass + SMAA. I read the 40 most recently updated issues/PRs in each of the two repositories, not the full history.

## 2. LightProbeGridWebGL in r187

### Takeaway
It is a real, WebGL-only class with three official examples. It bakes at load time on the GPU, so nothing needs serialising, and it can bake a few probes per frame. It has no visibility test, so light can leak through walls. The simplest fallback is a small table of ambient colours sampled per character on the CPU.

### Cited Findings
- It is "a 3D grid of L2 Spherical Harmonic irradiance probes", usable only with `WebGLRenderer`. Baking is "fully GPU-resident ... with zero CPU readback" — [LightProbeGridWebGL.js r187](https://github.com/mrdoob/three.js/blob/r187/examples/jsm/lighting/LightProbeGridWebGL.js)
- API: `new LightProbeGridWebGL(width, height, depth, nx, ny, nz)`, then `bake(renderer, scene, { cubemapSize=8, near=0.1, far=100, bounces=0, start, count, pass })`. `start`/`count` bake a range at a time; `pass` handles incremental bounces — same source
- Each probe renders a cube map of the scene; shadow maps render once per bake call — same source
- Storage is one RGBA 32-bit float 3D texture of `nx * ny * 7*(nz+2)` texels. The class file defines no save, load or `toJSON` method of its own — same source
- Shader cost: seven 3D-texture reads plus the SH sum per lit fragment. The sample is offset half a cell along the normal and clamped to the grid; there is no occlusion or visibility term — [lightprobes_pars_fragment](https://github.com/mrdoob/three.js/blob/r187/src/renderers/shaders/ShaderChunk/lightprobes_pars_fragment.glsl.js)
- Examples: [webgl_lightprobes](https://threejs.org/examples/webgl_lightprobes.html), [webgl_lightprobes_complex](https://threejs.org/examples/webgl_lightprobes_complex.html) (two rooms, one grid each, cubemapSize 32), [webgl_lightprobes_sponza](https://threejs.org/examples/webgl_lightprobes_sponza.html) (default 10 x 7 x 7, 1 bounce, at most 4 probes per frame). File list: [r187 examples](https://github.com/mrdoob/three.js/tree/r187/examples)
- The strings the notes' double-brightness patch targets are present in the r187 shader chunks — [lights_fragment_begin](https://github.com/mrdoob/three.js/blob/r187/src/renderers/shaders/ShaderChunk/lights_fragment_begin.glsl.js), [lights_fragment_maps](https://github.com/mrdoob/three.js/blob/r187/src/renderers/shaders/ShaderChunk/lights_fragment_maps.glsl.js)
- r188 changes the class further (e.g. a HalfFloat fallback where float-linear filtering is missing) — [r188 release](https://github.com/mrdoob/three.js/releases/tag/r188)

### Inferences
- Because probes capture the rendered scene, lightmapped walls should feed baked light into the grid. Load the lightmaps first, hide characters and the gun, then bake with `bounces: 0`, since the bounce light is already in the lightmap.
- Example: 12 x 3 x 12 = 432 probes = 2,592 cube-face renders. The texture is about 56 KB. At 4 probes a frame that is 108 frames, about 2 s at 60 FPS. The unknown is draw-call cost per face; merge the static map first.
- Probes inside solid boxes give wrong colours that bleed into nearby samples. Use one grid per room, or choose spacing that keeps probes out of walls.
- The number of baked grids is part of the shader key (section 8), so bake the grid before `compileAsync()`.
- The gun is in a separate scene, and an object has only one parent. Add a second grid instance there sharing the first one's `texture`, `resolution` and bounds, and give the weapon camera the world camera's real transform so world positions match. Needs a test.
- Fallback: at load, store one ambient colour (or six directional colours) per floor cell in JSON, interpolate at the character's position on the CPU, and set one `LightProbe` or `HemisphereLight` that affects only characters. No per-pixel 3D sampling and easy to debug.

### Gaps
- No published bake time or frame cost for this class was found. Needs a local test.

## 3. Headless Blender bake on Windows

### Takeaway
Yes, from the source this can be scripted, and generating the map from the shared JSON is the more robust route. Three corrections matter: Cycles silently skips denoising for the Diffuse bake type, "external" saving is ignored for image bakes, and OptiX must be requested after a bare `--`. Use Blender 5.2 LTS.

### Cited Findings
**Versions**
- Newest tags: v5.3.1 (committed 7 Dec 2026) and v5.2.6 (14 Dec 2026) — [Blender mirror tags](https://github.com/blender/blender/tags)
- 5.2 is the LTS, released 14 July 2026, supported to July 2028 [search summary] — [Blender 5.2 LTS](https://www.blender.org/releases/5-2/)
- winget lists Blender packages up to 5.3.1 and an `LTS` entry — [winget manifests](https://github.com/microsoft/winget-pkgs/tree/master/manifests/b/BlenderFoundation/Blender)

**OptiX from the command line**
- Cycles parses its own arguments only after `--`. `--cycles-device` accepts CPU, CUDA, OPTIX, HIP, ONEAPI, METAL, optionally with `+CPU`, and overrides both user preferences and the scene setting. Blender exits with code 1 if the device cannot be set — [engine.py v5.2.0](https://github.com/blender/blender/blob/v5.2.0/intern/cycles/blender/addon/engine.py)
- Minimum NVIDIA driver for OptiX in 5.3.1: 580 — [properties.py v5.3.1](https://github.com/blender/blender/blob/v5.3.1/intern/cycles/blender/addon/properties.py). In 5.2.0 the same UI text says 535 — [v5.2.0](https://github.com/blender/blender/blob/v5.2.0/intern/cycles/blender/addon/properties.py)

**Denoising**
- The bake code turns the denoiser off when the pass does not support it — [session.cpp v5.3.1](https://github.com/blender/blender/blob/v5.3.1/intern/cycles/blender/session.cpp). `PASS_DIFFUSE`, `PASS_DIFFUSE_DIRECT` and `PASS_DIFFUSE_INDIRECT` do not set `support_denoise`; `PASS_COMBINED` does — [pass.cpp v5.3.1](https://github.com/blender/blender/blob/v5.3.1/intern/cycles/scene/pass.cpp)
- Denoising a bake was also reported to cause black seams at UV island edges, because the margin is extended from darkened edge pixels [search summary, current status not verified] — [Blender issue 94573](https://projects.blender.org/blender/blender/issues/94573)

**Saving and operator behaviour**
- For the bake operator, `save_mode='EXTERNAL'` is overridden to internal, with the comment "hack to force saving to always be internal". A UV layer can be chosen with `uv_layer`. Baking to image textures needs an image texture node that is active and selected in each material — [object_bake_api.cc v5.3.1](https://github.com/blender/blender/blob/v5.3.1/source/blender/editors/object/object_bake_api.cc)
- Pass `type=` explicitly; calling the operator without it uses COMBINED [search summary] — [Blender issue 113732](https://projects.blender.org/blender/blender/issues/113732)

**Second UV set**
- The built-in Lightmap Pack operator can create a new UV map, share one texture space between objects, and set a margin — [uvcalc_lightmap.py v5.3.1](https://github.com/blender/blender/blob/v5.3.1/scripts/startup/bl_operators/uvcalc_lightmap.py)
- The glTF exporter writes every UV layer in order as `TEXCOORD_0`, `TEXCOORD_1`, and so on, when UV export is on (the default) — [primitive_extract.py](https://github.com/blender/blender/blob/v5.3.1/scripts/addons_core/io_scene_gltf2/blender/exp/primitive_extract.py), [exporter options](https://github.com/blender/blender/blob/v5.3.1/scripts/addons_core/io_scene_gltf2/__init__.py)

**Precedent**
- No complete JSON-to-level-to-lightmap-to-three.js project was found. A partial match is an add-on that bakes lightmaps and exports JSON [search summary] — [blender-probes-export](https://github.com/gillesboisson/blender-probes-export)

### Inferences
- Command shape: `blender.exe --background --factory-startup --python-exit-code 1 --python bake.py -- --cycles-device OPTIX --layout map.json`. The part after `--` is confirmed; the options before it are long-standing Blender flags that I could not re-check today. Since `--cycles-device` overrides the scene, the script should print the devices in use.
- An RTX 4050 Laptop GPU is an RTX card and should qualify for OptiX; the likely blocker is an old driver. Not tested.
- Working recipe: create a 32-bit float image; add UV layer 0 for textures and layer 1 for the lightmap; make the bake image node active; call `bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT','INDIRECT'}, uv_layer='Lightmap', margin=...)`; then save the image from Python as OpenEXR.
- Denoise as a separate step (Blender compositor Denoise node or Intel's standalone OIDN tool), or use many samples. Run it before the final edge padding, or fill the background first, to avoid dark seams.
- Generating the map from JSON is practical and arguably best here: boxes and ramps have known faces, so the script can assign non-overlapping lightmap rectangles itself instead of relying on automatic unwrap, and the visual map cannot drift from the collision map. Its weak point is looks: pure boxes look flat, so the script must add bevels, trims and placed props, while collision stays simple.
- Linked duplicates share one UV map, so every copy would get the same lightmap patch. Make static objects single-user before the bake.

### Gaps
- Not run: bake time on the laptop, VRAM use, headless denoise, EXR save. First local test: one box room at 512 px.
- I found no list of 5.2/5.3 bake regressions, because the release notes could not be opened.

## 4. HDR lightmap compression

### Takeaway
r187 can load UASTC HDR KTX2 lightmaps and turn them into BC6H on desktop GPUs: 4 MiB of video memory per 2048 x 2048 map instead of 32 MiB. Encoding needs KTX-Software 5.0 (release candidate only) or `basisu`. Start with half-float EXR and add KTX2 once the look is right.

### Cited Findings
- r187 `KTX2Loader` recognises Basis UASTC HDR. It uses the data directly where HDR ASTC is supported, transcodes to BC6H when `EXT_texture_compression_bptc` is present, and otherwise falls back to uncompressed half-float RGBA — [KTX2Loader.js r187](https://github.com/mrdoob/three.js/blob/r187/examples/jsm/loaders/KTX2Loader.js)
- That file has no `VK_FORMAT_BC6H` entry, so a KTX2 file that already contains BC6H is not accepted; ship UASTC HDR instead — same source
- `ktx create` in 5.0.0-rc2 takes EXR input and offers `uastc-hdr-4x4` and `uastc-hdr-6x6i`; Zstd cannot be combined with 6x6i — [command_create.cpp](https://github.com/KhronosGroup/KTX-Software/blob/v5.0.0-rc2/tools/ktx/command_create.cpp). UASTC HDR support is a v5 feature, and v5 is still a pre-release — [KTX releases](https://github.com/KhronosGroup/KTX-Software/releases)
- Environment-map sizes, vendor figures and not lightmaps [search summary]: 2K EXR 5.6 MB, Ultra HDR 2.1 MB, KTX2 UASTC HDR 1.9 MB; 4K 21.2 / 8.2 / 7.3 MB — [Needle HDRIs](https://cloud.needle.tools/hdris). A related article instead puts a 2k EXR at about 8-10 MB, and names `basisu -hdr_4x4` as the encoder — [Needle article](https://cloud.needle.tools/articles/fasthdr-environment-maps)
- Ultra HDR (JPEG plus gain map) makes the download smaller but not video memory, since it is uploaded uncompressed — [Needle article](https://cloud.needle.tools/articles/fasthdr-environment-maps). three r187 ships `UltraHDRLoader`, with half-float output by default — [UltraHDRLoader.js](https://github.com/mrdoob/three.js/blob/r187/examples/jsm/loaders/UltraHDRLoader.js)
- A published baked-light kitchen on r187 stores each light layer as two ordinary images, normal range plus highlights — [forum post](https://discourse.threejs.org/t/kitchen-configurator-with-baked-lighting-you-can-still-recolour-runs-on-phones/97564)

### Inferences
Arithmetic for one 2048 x 2048 map, no mipmaps (add a third for mipmaps):

| Format | Before file compression | Video memory |
|---|---|---|
| EXR RGB half float, loaded as RGBA16F | 24 MiB | 32 MiB |
| Radiance .hdr (4 bytes per pixel) | 16 MiB | 32 MiB when loaded as half float |
| Ultra HDR / gain map | JPEG-sized | 32 MiB |
| UASTC HDR 4x4 to BC6H (8 bits per pixel) | 4 MiB | 4 MiB |

- Real file sizes depend on noise and empty atlas space. My estimate, not measured: compressed EXR 5-15 MB, UASTC HDR with Zstd 2-4 MB, gain map 1-3 MB.
- Two uncompressed maps take 64 MiB of the notes' 200 MB texture target; as BC6H, 8 MiB.
- Skip RGBM: it needs a custom shader decode and filters poorly.
- BC6H is lossy; look for blocking in smooth gradients.

### Gaps
- No published size or quality comparison for actual lightmaps was found.

## 5. glTF Transform flags and KTX-Software on Windows

### Takeaway
In CLI 4.5.1 the four flags exist and behave as the notes say. Three problems remain for the map command: lightmap UVs are cut to 12 bits, named meshes are not merged (so draw calls stay high), and instancing is on by default. Install KTX-Software 4.4.2 for ordinary textures.

### Cited Findings
- Version 4.5.1, Node 20 or newer — [npm](https://registry.npmjs.org/@gltf-transform%2fcli/latest)
- All of `--palette`, `--simplify`, `--prune-attributes`, `--join-named` and `--instance` default to true. `--texture-compress ktx2` uses UASTC for normal, occlusion and metal-roughness textures and ETC1S for the rest — [cli.ts v4.5.1](https://github.com/donmccurdy/glTF-Transform/blob/v4.5.1/packages/cli/src/cli.ts)
- With attribute pruning on, any `TEXCOORD_n` not used by the material is removed, and remaining UV sets are renumbered. This confirms the notes' warning — [prune.ts](https://github.com/donmccurdy/glTF-Transform/blob/v4.5.1/packages/functions/src/prune.ts)
- `--join-named false` keeps each named node separate — [join.ts](https://github.com/donmccurdy/glTF-Transform/blob/v4.5.1/packages/functions/src/join.ts)
- Meshopt compression quantises UVs, 12 bits by default; UVs outside 0-1 are skipped — [quantize.ts](https://github.com/donmccurdy/glTF-Transform/blob/v4.5.1/packages/functions/src/quantize.ts), [meshopt.ts](https://github.com/donmccurdy/glTF-Transform/blob/v4.5.1/packages/functions/src/meshopt.ts). `optimize` has no UV-precision option; the separate `meshopt` command has `--quantize-texcoord` — [cli.ts](https://github.com/donmccurdy/glTF-Transform/blob/v4.5.1/packages/cli/src/cli.ts)
- Instancing starts at 5 uses of the same mesh — [instance.ts](https://github.com/donmccurdy/glTF-Transform/blob/v4.5.1/packages/functions/src/instance.ts)
- KTX2 output runs the `ktx` command, which must be found by the shell and be 4.4.0 or newer — [toktx.ts](https://github.com/donmccurdy/glTF-Transform/blob/v4.5.1/packages/cli/src/transforms/toktx.ts)
- Latest stable is 4.4.2 (4 Oct 2025): `KTX-Software-4.4.2-Windows-x64.exe`, 6.4 MB. 5.0.0-rc2 (17 Aug 2026) is a pre-release that removes the legacy tools — [KTX releases](https://github.com/KhronosGroup/KTX-Software/releases)
- The Khronos folder in winget lists only Vulkan packages — [winget manifests](https://github.com/microsoft/winget-pkgs/tree/master/manifests/k/KhronosGroup)

### Inferences
- 12 bits gives 4,096 steps, i.e. half a texel on a 2048 atlas, which can cause faint seams. Run `optimize` with `--compress false`, then `gltf-transform meshopt --quantize-texcoord 16`.
- Blender normally names every object, so `--join-named false` means almost nothing is merged. For the static map either merge by material in the Blender script or leave `--join-named` on. Give each lightmap atlas its own material, so meshes from different atlases are never merged.
- Add `--instance false` for the lightmapped map. Repeated copies would share lightmap UVs.
- For weapons and characters, also use `--instance false`, and check that attachment nodes survive pruning.
- After installing KTX-Software, open a new terminal and check `ktx --version`. If 5.0-rc is needed for HDR maps, keep it separate from 4.4.2; I did not check glTF Transform against 5.0.

### Gaps
- The full commands were still not run.

## 6. What realistic browser projects do, and measured frame rates

### Takeaway
Authors credit baked light, few materials, merged geometry and compression, rather than post effects. No source gave N8AO, SMAA or bloom timings on a mid-range laptop GPU at 1080p, so the notes' 60 FPS target remains unproven.

### Cited Findings
- Kitchen configurator (three r187): separate baked light layers, a patched `MeshStandardMaterial`, one box-projected environment map per light group, reflections faded where the lightmap is dark, AO in vertex colours for loose objects, parallel shader compilation. No frame rates given — [forum post](https://discourse.threejs.org/t/kitchen-configurator-with-baked-lighting-you-can-still-recolour-runs-on-phones/97564)
- Belle Oaks (an outdoor district, not indoor): Cycles bakes, all materials unlit at runtime, shadows off, pixel ratio capped at 1.5, about 51,000 triangles in 13 meshes, 13 MB total. No frame rates given — [forum post](https://discourse.threejs.org/t/belle-oaks-an-8-gb-district-rebuilt-as-a-13-mb-3d-map-with-baked-light/97586)
- Half-Life-inspired scene: light baked to textures and vertex colours, KTX compression, one mesh per room, area-based visibility. The author states 60 FPS on a MacBook Air and phones — [forum post](https://discourse.threejs.org/t/half-life-inspired-scene-and-how-i-made-it-happen/20115)
- A large real-time-lit scene with AgX but no AO: "30-60fps on mid-range hardware", GPU not named — [forum post](https://discourse.threejs.org/t/feedback-on-realistic-lighting-and-performance/91097)
- N8AO at 1080p on an Apple M5 Max (author's figures): Medium about 0.70 ms, Ultra about 2.0 ms. halfRes is "generally 2x-4x" faster. The author recommends Performance, Low, Medium or Neural-Performance for laptops — [n8ao README](https://github.com/N8python/n8ao)

### Inferences
- The kitchen's reflection trick suits this game: scale environment reflections by lightmap brightness, so dark corners do not shine.
- Post effects scale with pixel count, so render scale is the most effective quality setting.

### Gaps
- No 1080p SMAA or bloom timings were found, and no RTX 4050-class N8AO figure. Measure with GPU timer queries (`EXT_disjoint_timer_query_webgl2`) if available, toggling one pass at a time.
- I found no published, realistic, lightmapped three.js shooter with measurements. My search here was short.

## 7. Laptops with two GPUs

### Takeaway
No: in Chrome on Windows, `powerPreference: 'high-performance'` should not be relied on to pick the NVIDIA GPU. The player must set it in Windows, and the game should show which GPU is in use.

### Cited Findings
- Chrome's documentation says that on Windows it uses the same adapter as its other work, usually the integrated GPU on laptops, that `powerPreference` therefore has no effect on WebGPU's `requestAdapter()`, and that Chrome does not support using several adapters at once. It recommends `chrome://flags/#force-high-performance-gpu` and a restart — [Chrome WebGPU troubleshooting](https://developer.chrome.com/docs/web-platform/webgpu/troubleshooting-tips)
- The Chromium feature that lets a WebGL or WebGPU context use the fast GPU while Chrome uses the slow one (`EGLDualGPURendering`) is enabled by default only on macOS; elsewhere it is disabled by default (main branch, read 28 Dec 2026) — [gl_features.cc](https://chromium.googlesource.com/chromium/src/+/main/ui/gl/gl_features.cc)
- The "Force High Performance GPU" flag exists for Windows only — [about_flags.cc](https://chromium.googlesource.com/chromium/src/+/main/chrome/browser/about_flags.cc)
- Users report that setting Chrome to high performance in Windows Graphics settings works [search summary] — [three.js forum](https://discourse.threejs.org/t/running-webgl-renderer-on-discrete-graphics-card/18948)

### Inferences
- Player steps: Windows Settings > System > Display > Graphics > add Chrome or Edge > Options > High performance; fully quit and reopen the browser; confirm in `chrome://gpu`.
- Keep `powerPreference` in the code; it is harmless and helps on macOS. Read the GPU name through `WEBGL_debug_renderer_info` and show a hint if it looks integrated.
- Edge shares Chromium's code, so probably behaves the same, but Microsoft may set different defaults. Not verified.

### Gaps
- Test on the actual laptop: compare the reported GPU before and after the Windows setting.

## 8. Shader compile stutter and compileAsync

### Takeaway
`compileAsync()` in r187 compiles for whichever render target is active when it is called. With an EffectComposer, calling it the obvious way builds the wrong shader versions. Set the composer's input buffer as render target first, and still render hidden warm-up frames.

### Cited Findings
- `compileAsync()` calls `compile()` synchronously, then checks every 10 ms whether each material's current program is ready, using `KHR_parallel_shader_compile` where available — [WebGLRenderer.js r187](https://github.com/mrdoob/three.js/blob/r187/src/renderers/WebGLRenderer.js)
- `compile()` visits all meshes, points, lines and sprites, including hidden ones, but gathers lights only from visible objects — same source
- Output colour space and tone mapping depend on `renderer.getRenderTarget()` at that moment, and both, along with the number of baked probe grids, are part of the shader key — [WebGLPrograms.js r187](https://github.com/mrdoob/three.js/blob/r187/src/renderers/webgl/WebGLPrograms.js)
- For ordinary WebGL materials `compile()` does not render shadow maps; it does so only when a node handler is present — [WebGLRenderer.js r187](https://github.com/mrdoob/three.js/blob/r187/src/renderers/WebGLRenderer.js)
- Shader error checking (`renderer.debug.checkShaderErrors`) reads the program log and link status — [WebGLProgram.js r187](https://github.com/mrdoob/three.js/blob/r187/src/renderers/webgl/WebGLProgram.js)

### Inferences
- Pattern:
  ```js
  // after lightmaps are loaded and the probe grid is baked
  renderer.setRenderTarget(composer.inputBuffer);
  const a = renderer.compileAsync(world, camera);
  const b = renderer.compileAsync(viewScene, viewCamera);
  renderer.setRenderTarget(null);
  await Promise.all([a, b]);
  // then 2-3 real composer.render() frames behind the loading screen
  ```
- Not covered: shadow-depth materials, the composer's own effect shaders, texture uploads and buffer uploads. The hidden warm-up frames must show flash, smoke, decals, shells, the enemy and the shadow light. `renderer.initTexture()` can upload textures early.
- Later triggers for recompiling: changing the number of visible lights, adding a probe grid, turning on fog or shadows, changing N8AO quality. The notes' pooled lights at intensity 0 are right, provided they stay `visible = true`.
- Set `renderer.debug.checkShaderErrors = false` in production builds only.

### Gaps
- Needs a local test: record a Performance trace of the first shot in Chrome and look for long `getProgramParameter`, `linkProgram` or `texImage` calls.
