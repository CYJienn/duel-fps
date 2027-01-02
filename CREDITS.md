# Credits

Every asset needs an entry here before it is added to the game. `node tools/licences.mjs` turns this list into `public/licences.txt`, which is delivered with the game at `/licences.txt`. The licences below ask for the credits and notices, so three things must stay: that file, its `<link rel="license">` in `index.html`, and the section "Credits" in the README. The game itself does not show them.

## Our own work

The three maps with their layouts and buildings, the sky pictures, the textures `own_setts`, `own_slabs`, `own_blocks` and `own_tiles` (`tools/bake/patterns.py`), the traces of use on all surfaces (`public/assets/wear.webp`, `tools/bake/wear.py`), the gloves (`tools/bake/glove.py`), the names of the shipping lines on the containers (none of them exists), the bomb, the soldiers' team colours, the small map, the knife, the red dot sight on the rifle, the sniper and the machine gun (`tools/bake/build_arms.py`, designed after no real model), the grenade and the flashbang (`src/client/render/nade.ts`, likewise), the fire and smoke of explosions (`tools/bake/explosion.py`, a simulation of our own), the lanterns, papers and fireworks for Chinese New Year (`src/client/render/festive.ts`, `tools/bake/festive.py`; the characters on the papers are set in Noto Serif CJK by Adobe and Google, SIL Open Font License 1.1, and the font itself is not part of the game), the signs on the small map, the weapon, armour and headshot symbols, the glove fabric, bullet marks, muzzle flash, smoke, chips, sparks, shell cases, page icon, the signal tones, all sounds of the bomb, the deep thump in shots and slices, the air behind the knife and the echo of the hall are made by our own code (`tools/bake/`, `tools/audio/`, `src/client/`). The letters on the walls were made with Blender's built-in font.

The demo video (`public/assets/demo.mp4`) is our own recording of this game, made with `tools/demo/`. It shows the assets listed below and has no sound.

## Assets

**Changes to the two guns:** only the guns themselves are used, not the arms or animations in those files. They were straightened, scaled, split into moving parts, given smaller textures, and the lettering on the pistol was removed (`tools/import-guns.mjs`). Licence: https://creativecommons.org/licenses/by/4.0/

Downloaded in December 2026 by `tools/assets/download.mjs`, the hair in January 2027. The originals are in `assets-src/`; the game only contains reduced copies, recoloured to fit the map. Those of the hair (260 MB) are too large for the repository: the same script gets them, and `tools/bake/build_hair.py` cuts the hair out.

| What | Source | Author | Licence | Used for |
|---|---|---|---|---|
| AK-74M Animations (BLENDER), `assets-src/rifle` | https://sketchfab.com/3d-models/ak-74m-animations-blender-effd52406532433eaac9454740572c57 | LokitoBlu. Weapon mesh by FJH: https://sketchfab.com/3d-models/ak-74m-assault-rifle-9084c3bae8224d338103997bc3101480 | CC BY 4.0 (both pages) | Rifle |
| Pistol Animations (BLENDER), `assets-src/pistol` | https://sketchfab.com/3d-models/pistol-animations-blender-93e5143258aa48b4a20c836177969f34 | LokitoBlu. Weapon mesh by TORI106: https://sketchfab.com/3d-models/9mm-pistol-43bc09f5aace4346a8a2b6e1580fc03f | CC BY 4.0 (both pages) | Pistol |
| Concrete Floor 03 | https://polyhaven.com/a/concrete_floor_03 | Rob Tuytel (processing), Matterfield (photography) | CC0 1.0 | Floor |
| Concrete Wall 008 | https://polyhaven.com/a/concrete_wall_008 | Dario Barresi, Charlotte Baglioni | CC0 1.0 | Outer walls, pillars, platform |
| Painted Concrete 02 | https://polyhaven.com/a/painted_concrete_02 | Rob Tuytel | CC0 1.0 | Dark wall base |
| Painted Plaster Wall | https://polyhaven.com/a/painted_plaster_wall | Amal Kumar | CC0 1.0 | Inner walls, teal and orange bands |
| Rusty Painted Metal | https://polyhaven.com/a/rusty_painted_metal | Amal Kumar | CC0 1.0 | Container |
| Corrugated Iron | https://polyhaven.com/a/corrugated_iron | Jenelle van Heerden, Dimitrios Savva | CC0 1.0 | Ceiling, container |
| Wood Planks | https://polyhaven.com/a/wood_planks | Amal Kumar | CC0 1.0 | Shipping crates |
| Wooden Crate 02 | https://polyhaven.com/a/wooden_crate_02 | James Ray Cock, Jurita Burger | CC0 1.0 | Boxes on the shelves |
| Wooden Military Crate | https://polyhaven.com/a/wooden_military_crate | Prabhjinder Singh | CC0 1.0 | Chests |
| Barrel 02 | https://polyhaven.com/a/Barrel_02 | Jorge Camacho | CC0 1.0 | Blue barrel |
| Barrel 03 | https://polyhaven.com/a/barrel_03 | Serhii Khromov | CC0 1.0 | Steel barrel |
| Steel Frame Shelves 01 | https://polyhaven.com/a/steel_frame_shelves_01 | James Ray Cock | CC0 1.0 | Shelves |
| Concrete Road Barrier 02 | https://polyhaven.com/a/concrete_road_barrier_02 | Amal Kumar | CC0 1.0 | Barrier |
| Rollershutter Door | https://polyhaven.com/a/rollershutter_door | MP | CC0 1.0 | Shutter doors |
| Modular Industrial Pipes 01 | https://polyhaven.com/a/modular_industrial_pipes_01 | Jorge Camacho | CC0 1.0 | Pipes |
| Microsoft Rocketbox, `Military_Male_04` and four clips (idle, walk, run, crouch) | https://github.com/microsoft/Microsoft-Rocketbox | Copyright (c) 2020 Microsoft | MIT, text in `assets-src/opponent/LICENSE.md` | Opponent and first-person arms. Changed: face shapes, skin, shirt and shoes in colours of the player's choice, uniform darkened, flag, badges and goggles removed, gloves replaced, sleeves made slimmer, clips moved to this skeleton |
| Microsoft Rocketbox, `Military_Female_02` | https://github.com/microsoft/Microsoft-Rocketbox | Copyright (c) 2020 Microsoft | MIT, text in `assets-src/opponent-female/LICENSE.md` | The female soldier. Changed: moved to the skeleton of the other soldier, her modelled hair, hair clip, flags and name tag removed, face shapes, skin, hair, shirt and shoes in colours of the player's choice, uniform darkened |
| Microsoft Rocketbox, the hair of `Male_Adult_01`, `_02`, `_04`, `_10`, `Female_Adult_01`, `_05`, `_08`, `_13`, `_17` and `Sports_Male_03` | https://github.com/microsoft/Microsoft-Rocketbox | Copyright (c) 2020 Microsoft | MIT, text in `assets-src/opponent/LICENSE.md` | The hair of both soldiers. Changed: cut out of the heads, fitted to ours, made grey so that it takes the colour of the player's choice, and the mohawk made of single strands |

### Sounds

Downloaded in December 2026 by the same script. The game only contains `sounds.flac`: short pieces that were cut out, filtered, layered, made louder or quieter and changed in pitch by `tools/audio/pack.py`. The authors do not endorse this game.

| What | Files in the project | Source | Author | Licence | Used for |
|---|---|---|---|---|---|
| The Free Firearm Sound Library | `assets-src/audio/guns.7z` | https://opengameart.org/content/the-free-firearm-sound-library | Ben Jaszczak, Brian Nelson, Kevin Heras, Matthew Nanney | CC0 1.0 | Shots of all guns, near and far. The sniper and the machine gun use the recordings of the rifle, played slower. Grenades and flashbangs use the crack of the rifle and the bang of the bomb, played faster |
| Real Foley SFX, 20 recorded sounds | `assets-src/audio/dailysounds.zip` | https://opengameart.org/content/real-foley-sfx-20-recorded-sounds | Sound effects by DailySounds (dailysounds.org) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Bolt, clicks inside shots, falling shell cases, blade of the knife, clicks at the bomb |
| Footsteps on different surfaces | `assets-src/audio/footsteps.zip` | https://opengameart.org/content/footsteps-on-different-surfaces | Pack by congusbongus. Concrete (https://freesound.org/people/swuing/sounds/38873/) and wood (https://freesound.org/people/swuing/sounds/38876/) by swuing, metal (https://freesound.org/people/Eelke/sounds/462598/) by Eelke | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) | Steps, jumps, landings, wood chips |
| Gravel, from the same pack | `assets-src/audio/footsteps.zip` | https://freesound.org/people/Ali_6868/packs/21608/ | Ali_6868 | CC0 1.0 | Grit after a bullet hits stone |
| Thwack sounds | `assets-src/audio/thwack.zip` | https://opengameart.org/content/thwack-sounds | Jordan Irwin | CC0 1.0 | Bullet impacts, hit sounds, slices, being hit |
| Metal impact sounds | `assets-src/audio/metal` | https://opengameart.org/content/metal-impact-sounds | BMacZero | CC0 1.0 | Bullets on metal, hits on armour and head, kill, drawing the knife |
| Gun reload sounds | `assets-src/audio/reload` (`assaultriflereload1`, `gunreload1`, `shotguncock`) | https://opengameart.org/content/gun-reload-sounds | SpringySpringo | CC0 1.0 | Magazine of the big guns, taking out a gun or the knife, hands at the bomb |
| Handgun reload sound effect | `assets-src/audio/reload` (`handgun`) | https://opengameart.org/content/handgun-reload-sound-effect | zer0_sol | CC0 1.0 | Pistol magazine and slide, clicks at the bomb |

### Not in the game

Downloaded but not used: `assets-src/audio/reload/shotguncock.wav` and `click.mp3` (https://opengameart.org/content/gun-reload-lock-or-click-sound, pauliuw, CC0 1.0). Metal Plate by Rob Tuytel (https://polyhaven.com/a/metal_plate) and Empty Warehouse 01 by Sergej Majboroda (https://polyhaven.com/a/empty_warehouse_01), both CC0 1.0.

## Software shipped to players

- [three.js](https://github.com/mrdoob/three.js) 0.187.0. Licence: MIT. Its loaders include [KTX-Parse](https://github.com/donmccurdy/KTX-Parse) and [zstddec](https://github.com/donmccurdy/zstddec-wasm) (Don McCurdy, MIT, with Zstandard by Yann Collet and Facebook, BSD), parts of TinyEXR (Syoyo Fujita, BSD) and OpenEXR (Industrial Light & Magic, BSD), [fflate](https://github.com/101arrowz/fflate) (Arjun Barrett, MIT) and the [meshoptimizer](https://github.com/zeux/meshoptimizer) decoder (Arseny Kapoulkine, MIT).
- [Basis Universal transcoder](https://github.com/BinomialLLC/basis_universal), the copy that comes with three.js. Licence: Apache 2.0.
- [postprocessing](https://github.com/pmndrs/postprocessing) 6.39.6. Licence: Zlib.
- [n8ao](https://github.com/N8python/n8ao) 2.1.2. Licence: CC0-1.0.

## Tools used, not shipped

Blender 5.2.6 (GPL; what you make with it is your own), KTX-Software 4.4.2 (Apache 2.0), glTF Transform 4.5.1 (MIT).
