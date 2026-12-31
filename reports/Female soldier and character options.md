# Female soldier and character options

31 December 2026. Question: which free female soldier can Duel FPS use, and how can players change hair, face, clothes and gun colours without making the game unfair or slow?

## Short answer

1. **Use `Military_Female_02` from Microsoft Rocketbox.** It is free, the licence is clear, and it is made by the same studio in the same style as the soldier that is in the game now.
2. **No second download is needed.** Hair, faces and colours are made in the project itself. They are finished on the branch.
3. **Looks must never change the hit areas**, and the team must stay easy to see. Both are kept.

## 1. The female soldier

| Source | Licence | Fits? |
|---|---|---|
| [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox), `Military_Female_01` and `_02` | MIT | **Yes.** Same kind of helmet, vest, uniform and gloves as the present soldier |
| [MakeHuman / MPFB](https://static.makehumancommunity.org/about/license.html) | Core parts CC0 | Fallback. Good bodies, but no soldier uniform, so much more work |
| CGTrader, for example [this one](https://www.cgtrader.com/3d-models/character/woman/female-soldier-npc-tactical-combat-character-game-ready-pbr) | The shop's own "Royalty Free" | No. Many cost money, and the shop's terms for files that every visitor's browser downloads were not checked |
| Mixamo | Free with an Adobe login | No. Adobe's pages do not say clearly whether a web game may serve the files |

**What the Rocketbox licence asks for:** the copyright notice must stay with the game. It is already in `CREDITS.md` and on the Licences page, because the male soldier comes from the same place.

**What has to be downloaded:** `Military_Female_02.fbx` (0.8 MB) and twelve pictures `sf004_*.tga` (132 MB). They stay in the private project. Players download a shrunk version of about 3 MB, the same as for the man.

**Not certain until the file is open:**
- whether her bones have exactly the same names as his (very likely: Microsoft's own import script uses one set of names, but some characters in the collection start with `Bip02` instead of `Bip01`),
- whether there is a finished head under her helmet. If not, a hair style covers it.

## 2. Hair

- MakeHuman offers [25 hair styles under CC0](https://static.makehumancommunity.org/assets/assetpacks/hair01.html), but the pack is about 217 MB and made for another head.
- OpenGameArt has a few CC0 hair models, mostly very simple ones of a few hundred triangles.
- **Chosen instead:** nine styles grown by a script from the shape of our own soldier's head (`tools/bake/build_hair.py`). No licence, no download, and they fit exactly. All together are 1 MB. Two more styles, shaved and buzz cut, are painted on.

## 3. Faces

- The Rocketbox versions with facial shapes hold **expressions** (smile, blink, speech). They do not hold different noses or eyes, so they do not help here.
- **Chosen instead:** the corners of the head around eyes, nose and mouth are moved a few millimetres when a player is dressed. It is done once and costs nothing while playing.

## 4. Fair play

- Riot writes about VALORANT that characters must always stand out from what is behind them, and gives enemies a red edge and team-mates a blue one ([Riot Games](https://www.riotgames.com/en/news/valorant-shaders-and-gameplay-clarity)).
- Fortnite was criticised because some outfits are harder to see, although the hit areas are the same ([TechRadar](https://techradar.com/features/fortnites-miles-morales-outfit-is-seriously-pay-to-win)).

What Duel FPS does with that:
- Man, woman and every hair style have **the same hit areas**.
- Helmet and upper armbands **always** show the team.
- There is no nearly black or white shirt, and no turquoise or orange one.
- The server checks every choice. A changed browser cannot invent a look.

## 5. Speed

- Ten players share the same pictures. A colour is a number for the graphics chip, not another picture.
- Hair is about 2,300 to 5,300 triangles and is only drawn in full without a helmet, which is mostly in the first round. Under a helmet only the ends of long hair are left (300 to 1,200 triangles).
- Not measured: the frame rate on a real phone.

## What was not checked

- The planned three-part research was stopped half-way, so this report rests on fewer sources than planned: the pages linked above, the project's own notes of 29 December, and measurements in the project's files.
- This is not legal advice.
