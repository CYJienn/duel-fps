# Customisable characters: models, licences, skin colour, team readability, performance

Checked on 29 December 2026. No model was downloaded.

Labels: **[read]** the page or file was opened. **[seen]** search results only. **[local]** measured in files or packages already in the project. **[own test]** a small experiment made for these notes.

## 1. Which Microsoft Rocketbox avatars suit a male and a female soldier?

### Takeaway
Use `Military_Male_04` (already in the game) and `Military_Female_02`, with `Military_Female_01` and `Military_Male_01` / `_03` as extra faces. The female soldiers wear almost the same helmet, vest, uniform and gloves as the current male, and the licence is MIT. Two things need checking after download: the female bone names, and what is under the female helmet.

### Cited Findings

**Licence**
- `LICENSE.md` is the plain MIT licence, "Copyright (c) 2020 Microsoft". It allows use, modification, distribution and sale, but the copyright and permission notice "shall be included in all copies or substantial portions". [read] — [LICENSE.md](https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/master/LICENSE.md)
- The README confirms the move to MIT (November and December 2020). [read] — [README](https://github.com/microsoft/Microsoft-Rocketbox)
- The 2020 paper contradicts this: its Table 1 says "Free for research and academic use". It describes the older terms. The repository licence is the later one. [read] — [Frontiers paper](https://www.frontiersin.org/journals/virtual-reality/articles/10.3389/frvir.2020.561558/full)
- The repository is archived (read-only), last pushed on 2 October 2022. No account is needed to download. [read] — [GitHub API](https://api.github.com/repos/microsoft/Microsoft-Rocketbox)

**Tactical avatars that exist** (file names from the [repository listing](https://api.github.com/repos/microsoft/Microsoft-Rocketbox/git/trees/master?recursive=1) [read]; looks from the preview pictures [read])

All are under `Assets/Avatars/Professions/<name>/`, with `Export/<name>.fbx`, `Export/<name>_facial.fbx`, `Textures/` and a preview `<name>.png`.

| Avatar | Texture prefix | What the preview shows |
|---|---|---|
| [Military_Female_01](https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/master/Assets/Avatars/Professions/Military_Female_01/Military_Female_01.png) | `sf003` | Helmet, vest, pouches, long sleeves, gloves, one knee pad. Light skin |
| [Military_Female_02](https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/master/Assets/Avatars/Professions/Military_Female_02/Military_Female_02.png) | `sf004` | Same outfit. Medium, tan skin |
| [Military_Male_01](https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/master/Assets/Avatars/Professions/Military_Male_01/Military_Male_01.png) | `sm002` | Helmet with goggles, vest, knife on the chest. Dark skin |
| [Military_Male_02](https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/master/Assets/Avatars/Professions/Military_Male_02/Military_Male_02.png) | `sm024` | Patrol cap, no vest, bare hands. Light to medium skin |
| [Military_Male_03](https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/master/Assets/Avatars/Professions/Military_Male_03/Military_Male_03.png) | `sm004` | Helmet, sunglasses, vest, rolled sleeves with bare forearms. Light skin |
| [Military_Male_04](https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/master/Assets/Avatars/Professions/Military_Male_04/Military_Male_04.png) (in use) | `sm005` | Helmet with folded night goggles, vest, gloves. Medium brown skin |
| [Military_Male_05](https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/master/Assets/Avatars/Professions/Military_Male_05/Military_Male_05.png) | `sm022` | Patrol cap, no vest. Light skin |
| Military_Male_06 | `sm021` | Preview not opened. Body and head textures only, so no separate vest or helmet texture |
| [Police_Female_01](https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/master/Assets/Avatars/Professions/Police_Female_01/Police_Female_01.png) | `m157` | Black riot gear, helmet, clear visor, face covered. "POLICE" text |
| [Police_Male_02](https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/master/Assets/Avatars/Professions/Police_Male_02/Police_Male_02.png) | `m158` | Black assault gear, helmet, balaclava, open-finger gloves. "S.W.A.T." text |
| [Security_Female_01](https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/master/Assets/Avatars/Professions/Security_Female_01/Security_Female_01.png) | `f170` | Black jacket and baseball cap, no armour. Light skin |

- Both military women have separate `body`, `head`, `helmet` and `equipment` textures named exactly like the current male (`sf004_body_color_acu.tga`, `sf004_helmet_normal.tga` and so on). Body, head and helmet files are 12.6 MB each, the same size as the male files, which are 2048 x 2048. [read, local] — [repository listing](https://api.github.com/repos/microsoft/Microsoft-Rocketbox/git/trees/master?recursive=1)

**Skeleton and clips**
- The library has 471 clip files (the README says 417), in largely matched `f_` and `m_` sets. `f_idle_neutral_01`, `f_walk_neutral`, `f_run_neutral` and `f_crouch_idle` match the four male clips in use. Crouch in, crouch out, walk start, walk stop, injured walk and turns also exist for both. [read] — [repository listing](https://api.github.com/repos/microsoft/Microsoft-Rocketbox/git/trees/master?recursive=1)
- No clip name contains aim, rifle, strafe, jump, death or fall. [read] — same listing
- The README calls the clips "compatible with the Microsoft Rocketbox Avatars" and makes no exception for sex. [read] — [README](https://github.com/microsoft/Microsoft-Rocketbox)
- Microsoft's import script uses one hard-coded bone path for every avatar: `Bip01 > Bip01 Pelvis > Bip01 Spine > Spine1 > Spine2 > Neck > L/R Clavicle`. It also renames bones for avatars whose root is `Bip02`, so **some avatars do use `Bip02`**. [read] — [FixRocketboxMaxImport.cs](https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/master/Assets/Editor/FixRocketboxMaxImport.cs)
- `Military_Male_04.fbx` uses `Bip01` names and calls its mesh `sm005_hipoly_81_bones`. The clip file `m_walk_neutral.max.fbx` uses the same names. [local] — `assets-src/opponent/`

**Size**
- The paper lists four detail levels: about 10,000, 5,000, 2,500 and 500 triangles. It says textures usually come at 2048 x 2048, with separate head and body pictures. [read] — [Frontiers paper](https://www.frontiersin.org/journals/virtual-reality/articles/10.3389/frvir.2020.561558/full)
- In practice the exported `Military_Male_04.fbx` holds only the "hipoly" mesh, and the shipped soldier has 13,789 triangles in 4 materials (body 5,641, head 2,944, helmet 1,754, equipment 3,450). [local] — `assets-src/opponent/`, `public/assets/soldier.glb`
- The paper gives two bone counts: 56 body bones in the text, and 53 body plus 28 facial bones in a figure caption. The second matches the 81 in the mesh name. [read, local]

**Mixing parts**
- One ring of edges at the neck is identical for all avatars of the same sex, which makes swapping heads easier. Face and hand texture layouts are standardised, so those textures can be swapped. Clothing is part of the mesh. [read] — [Frontiers paper](https://www.frontiersin.org/journals/virtual-reality/articles/10.3389/frvir.2020.561558/full)

### Inferences
- `tools/bake/build_soldier.py` copies clips by world direction, bone by bone, so it should work for the female body with few changes: new file name, `sf004` prefix, and a rename from `Bip02` to `Bip01` if needed.
- Drive both bodies with the **same** clips (the male set). The server has one set of hit shapes, so different poses would make hits unfair. The `f_` clips are a fallback if the shared clips look wrong.
- Remove the flags, unit patches, "POLICE" and "S.W.A.T." text, as was done for the male.
- More faces can come from other same-sex Rocketbox avatars (17 adult women, 21 adult men) by swapping heads at the neck ring.
- The police pair is less suitable: covered faces hide the customisation, the visor needs transparency, and the woman and man wear different gear.

### Gaps
- **Not verified:** the female skeleton's exact bone names, bone lengths, height and triangle count. The file must be opened first. The evidence above makes a shared skeleton layout likely, not certain.
- Unknown whether the military women have hair or a finished scalp under the helmet. This matters because the helmet disappears in pistol rounds. If the scalp is bare, use a head from an adult female avatar or add a cap.
- Repository name listing does not show skin tone. A full catalogue with pictures exists at `Docs/all.pdf` (7.7 MB, not opened).

## 2. What are the other options, and what do their licences say?

### Takeaway
Rocketbox is enough, so no other source is needed. MakeHuman/MPFB (CC0 core) is the best fallback for extra bodies, faces and skins. Avoid Mixamo characters as downloadable web files, and forget Ready Player Me: it closed in January 2026.

### Cited Findings

| Source | Licence and status | Fit |
|---|---|---|
| MPFB / MakeHuman | "All core assets are shared under Creative Commons, CC0", no attribution needed. MPFB code is GPL, MakeHuman code is AGPL [read] — [licence page](https://static.makehumancommunity.org/about/license.html). Use in a closed-source game: "Yes"; third-party assets keep their own licence [read] — [FAQ](https://static.makehumancommunity.org/mpfb/faq/use_in_closed_source.html) | Realistic bodies, needs Blender work |
| MPFB asset packs | CC0: Hats 02 (helmets), Gloves 01, Shoes 01, Pants 01, Skins 01 (female), Skins 02 (male). CC BY: Hats 04 (helmets), Shoes 03 (boots), Suits 03. No pack is named military or uniform [read] — [asset packs](https://static.makehumancommunity.org/assets/assetpacks.html) | Check each pack's own licence |
| Quaternius | Each kit is CC0 or "QAL", which differs by forbidding direct resale. No attribution, commercial use allowed. The licence text is inside each download [read] — [FAQ](https://quaternius.com/faq.html) | Stylised look, does not match a realistic soldier (own judgement) |
| Mixamo | Free with an Adobe ID. Characters and animations are "royalty free for personal, commercial, and non-profit projects", including video games. Page last updated 14 September 2021 [read] — [Adobe FAQ](https://helpx.adobe.com/creative-cloud/faq/mixamo-faq.html) | Needs the user's own login |
| Ready Player Me | Services announced to end on 31 January 2026 after Netflix bought the company [read] — [TechCrunch](https://techcrunch.com/2025/12/19/netflix-acquires-gaming-avatar-maker-ready-player-me/). A competitor confirmed in August 2026 that it shut down and was not relaunched [read, vendor source] — [Avatar SDK](https://avatarsdk.com/blog/2026/08/31/avatar-platforms-2026-whos-alive-whos-gone/) | Not usable |

- Mixamo's redistribution limit is not in Adobe's FAQ. It comes from a community post: "really the only thing you can't do is distribute the raw character and animation files". The page shows no staff label for its author, although a 2026 reply describes a linked FAQ as first published by a staff member. [read] — [Adobe community, 2022](https://community.adobe.com/questions-696/mixamo-faq-licensing-royalties-ownership-eula-and-tos-589400)
- In November 2026 someone asked directly about Mixamo animations in a commercial web app. A "Community Expert" pointed to the FAQs and did not answer the web question. [read] — [Adobe community, 2026](https://community.adobe.com/questions-696/using-mixamo-animations-for-various-chatbot-avatars-in-a-commercial-web-app-embedded-not-distributed-as-files-1656361)

### Inferences
- **Credits and the user's request to hide them:** the MIT notice for Rocketbox must stay available with the game. Removing the Credits button from the main page is possible, but the notices still have to be reachable, for example in a plain licence file served with the site. The same applies to any CC BY asset. This is not legal advice.
- Mixamo stays useful only for missing clips (death, jump, rifle strafe), merged into the game's own GLB. The project's asset doc already calls web serving "not clearly covered", and nothing newer changes that.

### Gaps
- No official Adobe statement on serving Mixamo files in a browser game was found.
- No realistic, CC0, rigged female soldier outside Rocketbox was searched for in depth, because Rocketbox already covers the need.

## 3. How to change skin colour and clothing at runtime

### Takeaway
Use one head texture per face plus a skin mask, and recolour in the shader with: chosen tone x (texture / the texture's average face colour). Plain multiplying fails, because it can only darken. Offer the ten Monk tones as buttons, but map each to a tested in-game colour.

### Cited Findings

**How games do it**
- One developer's skin system uses an RGB mask for tintable regions, desaturates the original texture to keep detail, then multiplies by a tint. It cut 704 textures to 44 (1K), with 16 colours for each of 4 parts. [read] — [Arnau Aguilar, skin system](https://sites.google.com/view/arnauaguilar/projects/skin-system)
- VALORANT fakes light scattering in skin by shifting the shadow falloff towards red, and adds an underglow, masked by vertex colours. [read] — [Riot, shaders and clarity](https://www.riotgames.com/en/news/valorant-shaders-and-gameplay-clarity)

**What three.js 0.187 allows**
- `onBeforeCompile` can edit built-in materials, but only with `WebGLRenderer`, which this project uses. `customProgramCacheKey` tells three.js when shaders can be shared. [read] — [three.js Material docs](https://threejs.org/docs/pages/Material.html)
- In 0.187 the base colour is `diffuseColor *= sampledDiffuseColor`, so `material.color` only multiplies. `map_fragment` runs before the roughness and metalness code, and the roughness texture is already declared, so its spare channels can be read there. [local] — `node_modules/three/src/renderers/shaders/`
- Roughness reads green, metalness reads blue, ambient occlusion reads red. The soldier's packed texture has red fixed at 1 and blue fixed at 0, so **both are free for masks**. [local] — `ShaderChunk/`, `tools/bake/build_soldier.py`
- `Material.copy` does not copy `onBeforeCompile`, so it must be set again after `clone()`. The default cache key is the text of the function, so clones with the same function share one shader program. [local] — `src/materials/Material.js`

**Own test** on the project's `sm005_head_color.tga` [own test]

| Method | Result |
|---|---|
| Texture x tone | Always too dark. The lightest tone gave `#774d33`, darker than the original skin |
| Grey texture x tone | Reaches the target, but looks flat: lips and redness disappear |
| Texture / average x tone | Reaches the target and keeps lips and redness. Best of the three |

- The reference must come from the cheeks and forehead (`#a66c49` in this texture). Using the whole head picture, which includes the dark scalp, made about 46% of skin pixels clip to white on the lightest tone. With the face reference, 3.5% clipped.
- Raising the detail to a power of 0.6 and lowering the lightest tone removed the clipping.
- Stubble and scalp turned blue-grey on light tones, and the inside of the eyes glowed on dark tones. Both need masking.

**Skin tone scales**
- Monk Skin Tone, 1 to 10: `#f6ede4`, `#f3e7db`, `#f7ead0`, `#eadaba`, `#d7bd96`, `#a07e56`, `#825c43`, `#604134`, `#3a312a`, `#292420`. Two sources agree. [read] — [Wikipedia](https://en.wikipedia.org/wiki/Monk_Skin_Tone_Scale), [Made Good Designs](https://madegooddesigns.com/tools/skin-tone-color-palette/)
- Its licence is CC BY 4.0, so it needs credit: "Monk, Ellis. 'Monk Skin Tone Scale,' 2019, skintone.google". [read, secondary] — same two pages
- Google: "We're openly releasing the scale so anyone can use it for research and product development", and people with darker skin in particular found it more representative. [read] — [Google blog](https://blog.google/products/search/monk-skin-tone-scale/)
- Fitzpatrick has only 6 levels, was made to estimate sun-related risk in lighter skin, and an IEEE study found it "poorly predictive of skin tone". [read] — [Wikipedia](https://en.wikipedia.org/wiki/Monk_Skin_Tone_Scale)
- The Physically Based database has six skin base colours made for rendering, from Skin I `[0.847, 0.638, 0.552]` to Skin VI `[0.09, 0.05, 0.02]`, all with roughness 0.5. [read] — [API](https://api.physicallybased.info/materials). The data is CC0. [read] — [README](https://raw.githubusercontent.com/AntonPalmqvist/physically-based-api/main/README.md)

### Inferences

**Suggested shader** (not compiled or tested). Red channel = skin mask, blue channel = cloth mask.

```glsl
#include <map_fragment>
vec2 look = texture2D( roughnessMap, vRoughnessMapUv ).rb;
vec3 grain = pow( max( sampledDiffuseColor.rgb, vec3( 1e-4 ) ) / uSkinRef, vec3( 0.7 ) );
diffuseColor.rgb = mix( diffuseColor.rgb, uSkinTone * min( grain, vec3( 1.6 ) ), look.r );
diffuseColor.rgb = mix( diffuseColor.rgb, uCloth * dot( sampledDiffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) / uClothRef, look.g );
```

- Set `metalnessMap` and `aoMap` to `null` on these materials, or the masks will be read as metal and shadow. Pass tones as linear colours (`THREE.Color` converts hex values).
- Each player needs an own cloned material with own uniforms. The shader program is still compiled once.
- Paint the mask by hand or by region in the bake script. Exclude eyes, inside of the mouth, brows, stubble and scalp, with soft edges. Do not detect skin by colour.
- Any visible neck, hands or forearms must use the same tone. `Military_Male_04` and both women wear gloves and long sleeves, so only the head texture matters. `Military_Male_03` has bare forearms in the body texture.
- The Monk colours are swatches for screens, not surface colours. Monk 1 is about 0.92 / 0.85 / 0.78 in linear light, brighter than Skin I (0.85 / 0.64 / 0.55). Monk 9 and 10 looked grey in the test. Use Monk for the ten buttons, blend the in-game colour towards the Physically Based values, and check each one in the real map light.
- Keep roughness the same for all tones. Check dark tones in the darkest part of each map, because a fill or rim light helps them more than a lighter colour does.
- **Simpler fallback:** bake one head picture per tone. The current 1K head colour picture is 169 KB, so ten tones for two faces is about 3.4 MB on the server, and a client loads at most ten of them. No shader change is needed, and each picture can be checked by eye.

### Gaps
- The official Skin Tone page would not show its text in two tools, so the hex values and licence come from secondary pages. Open skintone.google in a normal browser before shipping.
- The Physically Based page did not state its colour space. Linear values are assumed.
- The recolouring was tested on a flat picture only, not on the lit model.

## 4. Character creator wording and options

### Takeaway
Keep body, face, skin tone and voice as separate choices, use presets instead of sliders, and call the first choice "Body" with two pictures. For this game, five choices are enough.

### Cited Findings
- Baldur's Gate 3 separates identity, body and voice: "Gender is not defined by your body, genitals or your voice in our game". It uses body presets instead of sliders. [read] — [Game Developer](https://gamedeveloper.com/art/building-an-inclusive-character-creator-for-the-fantasy-world-of-baldur-s-gate-3)
- World of Warcraft: Dragonflight renamed "male" and "female" to "body type 1" and "body type 2". The Sims 4 lets players choose body and voice separately. [seen] — [Axios](https://www.axios.com/2022/11/21/character-creation-lgbtq-hogwarts-legacy-world-of-warcraft)
- Babylon's Fall was criticised because its darkest option did not look dark on the actual character. [seen] — [TheGamer](https://www.thegamer.com/babylons-fall-demo-lack-of-dark-skin-tones-community-response/)

### Inferences
- Suggested screen: **Body** (two pictures), **Face** (2 to 4), **Skin tone** (10 buttons, named "Tone 1" to "Tone 10", no food or ethnic names), **Headgear when not wearing a helmet** (none, cap), **Outfit** (2 or 3 patterns in the team's colour range).
- The user asked for "gender". Labels such as "Male body" and "Female body" meet that request plainly; "Body 1 / Body 2" with pictures is the more inclusive option. This is the user's choice.
- Add a **Random** button, choose a random starting look rather than one fixed default, and save the choice on the device.
- Show the preview in the same light as the map, with the team's uniform colour and a button to turn the character.

### Gaps
- No formal industry standard for this wording was found. The evidence is examples from games.

## 5. Fair hit areas and readable teams

### Takeaway
Hit shapes must never depend on looks, and the server already works that way except for the helmet. Lock uniform colour, vest, arm band and outline to the team. Body, face, skin tone and cap can be free.

### Cited Findings
- VALORANT gives every agent the same health and hit area. Lead designer Trevor Romleski: "Changing the health or hitbox [of an agent] has a significant impact on gameplay." [read] — [Dexerto, 4 March 2020](https://dexerto.com/valorant/valorant-dev-explains-every-agent-same-stats-hitbox-1336740)
- Some players say thin agents such as Jett are smaller than their hit area, so shots that look like misses can count. [seen, forum and press] — [MeinMMO](https://mein-mmo.de/en/valorant-popular-agent-jett-dies-faster-than-the-others-why,500318)
- VALORANT lights the character's edges by side: "enemies have a red fresnel, and allies have a neutral, blue fresnel". The effect is stronger on the upper body and grows with distance, and distant characters are brightened. [read] — [Riot, shaders and clarity](https://www.riotgames.com/en/news/valorant-shaders-and-gameplay-clarity). PC Gamer calls the ally glow green. [seen] — [PC Gamer](https://www.pcgamer.com/valorants-boring-characters-are-a-feature-not-a-bug)
- VALORANT's enemy outline can be red, purple or one of two yellows, for colour-blind players. [seen] — [Dot Esports](https://dotesports.com/valorant/news/how-to-change-enemy-highlight-color-in-valorant)
- In June 2020 Valve added "Boost Player Contrast", on by default. It "increases the character's contrast against the background at far distances". Valve also changed the textures of some characters. [read, copy of the Valve post] — [Dev tracker](https://devtrackers.gg/csgo/p/0a0cf62c-enemy-spotted)
- Counter-Strike agents belong to one side, T or CT. [seen] — [PC Gamer](https://www.pcgamer.com/counter-strike-has-characters-now)
- CS2 agents share the same hit areas according to several guides, but none cites Valve. [seen] — [WeCoach](https://wecoach.gg/blog/article/are-cs2-agents-pay-to-win)
- This project's hit shapes are fixed capsules. The only variation is the head: radius 0.12 m with a helmet, 0.094 m without. [local] — `src/shared/hitboxes.ts`

### Inferences

| Locked to the team | Free for the player |
|---|---|
| Uniform and vest base colour, for example dark blue-grey against sand | Body, face, skin tone |
| Arm band and back patch in the team colour | Pattern within the team's colour range |
| Edge light: enemy or teammate, seen from the viewer | Cap or bare head, when no helmet is bought |
| Helmet, shown only when the player owns one | Glove and boot shade, within dark limits |

- **Fit the female model to the existing capsules**, not the other way round: same standing height, eye line and head centre, same crouch. Measure with `tools/look/heads.mjs`. A thinner body inside the same shapes means shots beside it would count, so scale the vest and shoulders to fill them.
- A cap must stay inside the bare-head shape visually, and no cosmetic may look like a helmet, because the helmet tells opponents about armour.
- No outfit colour may match the map. Set a minimum difference in brightness from the walls, and test at the longest sight line of each map.
- In a bomb game sides swap at half-time. Tie the uniform to the **role** (attack or defence) and the edge light to **friend or enemy**, so both messages stay correct after the swap.
- Do not rely on red against green. Offer at least red, yellow and purple for enemies.
- Teammate name tags may show through walls. Enemy outlines must not, and the edge light must be hidden wherever the body is hidden.

### Gaps
- No Valve page was found that states CS2 agents share hit areas. Riot's statement is a press quote.
- No published brightness or contrast numbers were found.

## 6. Performance: ten skinned characters on phones and laptops

### Takeaway
Ten characters are realistic for laptops and probably for recent phones. The cost to watch is draw calls and pixels, not bones. Merge each soldier to one or two materials, add two simpler meshes, and animate distant players less often. Do not use instancing.

### Cited Findings
- On an older gaming laptop (i7-4720HQ), three.js dropped below 60 fps after about 200 skinned characters of 900 triangles and 25 bones. Most time went to `AnimationMixer.update()`, bone matrices and skeleton updates. Animating every fourth frame allowed 500. [read, user report] — [three.js forum](https://discourse.threejs.org/t/optimization-of-large-amounts-100-1000-of-skinned-meshes-cpu-bottlenecks/58196)
- PlayCanvas: "100-200 draw calls is a rough target for low end mobile devices". Skinning "has a cost for each bone". [read] — [PlayCanvas guidelines](https://developer.playcanvas.com/user-manual/optimization/guidelines/)
- three.js has no built-in instancing for skinned characters. [seen] — [three.js forum](https://discourse.threejs.org/t/how-to-optimize-performance-using-instancing-in-a-scene-full-of-skinned-mesh/5502)
- KTX2 pictures are converted to a compressed format that the graphics chip supports. [read] — [KTX2Loader docs](https://threejs.org/docs/pages/KTX2Loader.html)
- VALORANT keeps characters detailed on low settings by dropping shine, not readability: 128 shader instructions fall to 84. [read] — [Riot, shaders and clarity](https://www.riotgames.com/en/news/valorant-shaders-and-gameplay-clarity)
- Current soldier: 13,789 triangles, 4 materials, 80 bones, 3.0 MB file, 240 animation tracks per clip, KTX2 pictures (body colour and relief 2048 x 2048, head colour 1024 x 1024). [local] — `public/assets/soldier.glb`

### Inferences

Calculated for ten soldiers with the present file:

| Item | Now | Suggested |
|---|---|---|
| Triangles | 138,000, doubled with shadows | About 14,000 near, 6,000 middle, 2,000 far, each |
| Draw calls | 40, up to 80 with shadows | 10 to 20, up to 40 with shadows |
| Bones updated per frame | 800 | About 520 without the 28 face bones |
| Picture memory per avatar | About 9 to 18 MB (71 MB if uncompressed) | About 5 to 9 MB with body pictures at 1024 |

- 800 bones is about a tenth of the 7,500 in the forum case, so animation should not be the limit.
- Most useful steps, in order:
  1. Combine body, helmet, equipment and head pictures into one atlas per avatar. Keep the helmet as a separate mesh, so it can be hidden.
  2. Make simpler meshes with `gltf-transform` or Blender. The Rocketbox export contains only the detailed mesh.
  3. Remove the 28 face bones and their animation tracks.
  4. Animate players beyond about 25 m every second frame, and skip hidden ones. Never skip the pose used for a nearby enemy.
  5. On phones, use the middle mesh as the maximum, 1024 pictures, and a simple round shadow under players instead of real shadows.
- Copy characters with `SkeletonUtils.clone`, so geometry and pictures are shared. Load the female file only when a player in the match uses it.
- Dead bodies count too. Freeze their pose and stop their animation.

### Gaps
- No measured frame rates for ten 14,000-triangle soldiers on phones were found. Test on a real phone. A headless browser cannot prove this.
- The distances and triangle targets are starting values, not sourced facts.
