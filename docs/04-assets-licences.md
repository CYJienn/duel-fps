# Assets and licences

Labels: **[read]** page checked in research, **[seen]** search only. No files were downloaded during research, so quality, clip names and GLB export are untested. Check the licence on the page again before downloading. This is not legal advice.

## Download list for the user

Put originals in `assets-src/`. The repo is **public** since 31 December 2026, so only files whose licence allows sharing the original may go there: CC0, CC BY and MIT are fine. Mixamo, Sonniss and most shops are not.

| # | Asset | Licence | Folder |
|---|---|---|---|
| 1 | [AK-74M Animations](https://sketchfab.com/3d-models/ak-74m-animations-blender-effd52406532433eaac9454740572c57) [read]: rifle with idle, walk, jump, draw, fire, reload | CC BY 4.0 | `assets-src/rifle/` |
| 2 | [Pistol Animations](https://sketchfab.com/3d-models/pistol-animations-blender-93e5143258aa48b4a20c836177969f34) [read]: pistol and arms, similar clips | CC BY 4.0 | `assets-src/pistol/` |
| 3 | [Mixamo](https://helpx.adobe.com/creative-cloud/faq/mixamo-faq.html) [read, FAQ]: one soldier plus rifle idle, run, strafe, crouch, reload, death | Free in games | `assets-src/opponent/` |
| 4 | [Empty Warehouse 01](https://polyhaven.com/a/empty_warehouse_01) [read]: indoor HDRI, 1K is enough | CC0 | `assets-src/hdri/` |
| 5 | Concrete textures below, 2K | CC0 | `assets-src/textures/` |
| 6 | [Free Firearm Sound Library](https://opengameart.org/content/the-free-firearm-sound-library) [read]: 194 MB, too big for GitHub, so keep it out of git; tags include automatic rifle and pistol | CC0 | `assets-src/audio/` |

Sketchfab and Mixamo need the user's own login.

**Check before using 1 and 2:** the gun meshes were made by other people (FJH for the rifle, TORI106 for the pistol). Open their original pages and confirm that their licences allow this. The rifle page lists an arms texture but does not clearly say arms are included; if not, use the pistol's arms.

**Poly Haven surfaces** [seen]: [concrete_floor_03](https://polyhaven.com/a/concrete_floor_03), [damaged_concrete_floor](https://polyhaven.com/a/damaged_concrete_floor), [garage_floor](https://polyhaven.com/a/garage_floor), [concrete_wall_008](https://polyhaven.com/a/concrete_wall_008), [painted_concrete_02](https://polyhaven.com/a/painted_concrete_02), [brushed_concrete_2](https://polyhaven.com/a/brushed_concrete_2), [cracked_concrete](https://polyhaven.com/a/cracked_concrete). Prop: [modular_industrial_pipes_01](https://polyhaven.com/a/modular_industrial_pipes_01).

**Still to find:** crates, barrels, shelving, concrete footsteps, shell casings, bullet impacts. Search Poly Haven and [ambientCG](https://docs.ambientcg.com/license/) [read, CC0] for surfaces and props, and Freesound filtered to CC0 for sounds.

## Source rules

| Source | Rule |
|---|---|
| [Poly Haven](https://polyhaven.com/license) [read], [ambientCG](https://docs.ambientcg.com/license/) [read] | CC0. Safest choice; no credit needed |
| Sketchfab CC BY | Allowed on a public site with credit, if the uploader had the rights |
| Mixamo | Free in video games. Serving files on a web page is **not clearly covered**. A [community post](https://community.adobe.com/questions-696/mixamo-faq-licensing-royalties-ownership-eula-and-tos-589400) [read] says raw files may not be shared. Keep FBX files private and ship one merged GLB |
| [Sonniss GDC sounds](https://sonniss.com/gdc-bundle-license/) [read] | Allowed in games without credit. Not allowed as standalone sound files or for AI training. Pack them into combined audio files |
| [CGTrader](https://www.cgtrader.com/pages/terms-and-conditions) [read] | Avoid. Its terms require reasonable steps to stop users accessing the model, and browser files are easy to save |
| OpenGameArt "Animated FPS HAND" | Do not use. Its files were withdrawn over possible licensing problems |

## Never use

- Models ripped from CS:GO, CS2 or Call of Duty, even if labelled CC BY. Warning signs: a game name in the title, "ripped", "ported", or file names starting `v_` or `w_`.
- Files marked NC (non-commercial), ND (no changes) or Editorial.
- Real gun brands, or "CS:GO" and "Counter-Strike" in the game's name or branding. Rename the weapons and remove maker logos.

## CREDITS.md format

CC BY credits must be where people can find them: the section "Credits" in the README, and `/licences.txt` beside the game.

```
"AK-74M Animations (Blender)" by LokitoBlu
Source: https://sketchfab.com/3d-models/ak-74m-animations-blender-effd52406532433eaac9454740572c57
Weapon mesh by FJH. Licence: CC BY 4.0 https://creativecommons.org/licenses/by/4.0/
Changes: converted to GLB, textures compressed, renamed, logos removed.
```

## Making the parts look like one game

- Same texel density and roughness range across all assets.
- Use one pair of arms and one sleeve texture for both weapons.
- Add dust, edge wear and decals to props so they match the map.
