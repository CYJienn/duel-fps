const HAVEN = 'https://polyhaven.com/a/';
/** Same list as CREDITS.md: [what, by, licence, page]. */
export const ART: readonly (readonly [string, string, string, string])[] = [
  ['Rifle', 'FJH, LokitoBlu', 'CC BY 4.0, changed', 'https://sketchfab.com/3d-models/ak-74m-animations-blender-effd52406532433eaac9454740572c57'],
  ['Pistol', 'TORI106, LokitoBlu', 'CC BY 4.0, changed', 'https://sketchfab.com/3d-models/pistol-animations-blender-93e5143258aa48b4a20c836177969f34'],
  ['Concrete floor texture', 'Rob Tuytel, photography by Matterfield', 'CC0', `${HAVEN}concrete_floor_03`],
  ['Concrete wall texture', 'Dario Barresi, Charlotte Baglioni', 'CC0', `${HAVEN}concrete_wall_008`],
  ['Painted concrete texture', 'Rob Tuytel', 'CC0', `${HAVEN}painted_concrete_02`],
  ['Painted plaster texture', 'Amal Kumar', 'CC0', `${HAVEN}painted_plaster_wall`],
  ['Rusty painted metal texture', 'Amal Kumar', 'CC0', `${HAVEN}rusty_painted_metal`],
  ['Corrugated iron texture', 'Jenelle van Heerden, Dimitrios Savva', 'CC0', `${HAVEN}corrugated_iron`],
  ['Wood planks texture', 'Amal Kumar', 'CC0', `${HAVEN}wood_planks`],
  ['Wooden box', 'James Ray Cock, Jurita Burger', 'CC0', `${HAVEN}wooden_crate_02`],
  ['Wooden chest', 'Prabhjinder Singh', 'CC0', `${HAVEN}wooden_military_crate`],
  ['Plastic barrel', 'Jorge Camacho', 'CC0', `${HAVEN}Barrel_02`],
  ['Steel barrel', 'Serhii Khromov', 'CC0', `${HAVEN}barrel_03`],
  ['Steel shelves', 'James Ray Cock', 'CC0', `${HAVEN}steel_frame_shelves_01`],
  ['Road barrier', 'Amal Kumar', 'CC0', `${HAVEN}concrete_road_barrier_02`],
  ['Shutter door', 'MP', 'CC0', `${HAVEN}rollershutter_door`],
  ['Industrial pipes', 'Jorge Camacho', 'CC0', `${HAVEN}modular_industrial_pipes_01`],
  ['Soldier, arms and their movement (changed)', 'Microsoft Rocketbox Avatar Library, Copyright (c) 2020 Microsoft', 'MIT', 'https://github.com/microsoft/Microsoft-Rocketbox'],
];
const OGA = 'https://opengameart.org/content/';
/** All of them were cut, filtered and mixed for this game, which the CC BY licences ask us to say. */
export const SOUNDS: readonly (readonly [string, string, string, string])[] = [
  ['Shots', 'Ben Jaszczak, Brian Nelson, Kevin Heras, Matthew Nanney', 'CC0', `${OGA}the-free-firearm-sound-library`],
  ['Bolt, clicks, shell cases and knife', 'DailySounds (https://dailysounds.org)', 'CC BY 4.0, changed', `${OGA}real-foley-sfx-20-recorded-sounds`],
  ['Footsteps on concrete, wood and metal', 'congusbongus, swuing, Eelke', 'CC BY 3.0, changed', `${OGA}footsteps-on-different-surfaces`],
  ['Gravel', 'Ali_6868', 'CC0', 'https://freesound.org/people/Ali_6868/packs/21608/'],
  ['Bullet impacts and hits', 'Jordan Irwin', 'CC0', `${OGA}thwack-sounds`],
  ['Metal impacts', 'BMacZero', 'CC0', `${OGA}metal-impact-sounds`],
  ['Rifle reload', 'SpringySpringo', 'CC0', `${OGA}gun-reload-sounds`],
  ['Pistol reload', 'zer0_sol', 'CC0', `${OGA}handgun-reload-sound-effect`],
];
export const CODE: readonly (readonly [string, string, string, string])[] = [
  ['three.js', 'three.js authors', 'MIT', 'https://github.com/mrdoob/three.js'],
  ['postprocessing', 'Raoul van Rüschen', 'Zlib', 'https://github.com/pmndrs/postprocessing'],
  ['n8ao', 'N8python', 'CC0', 'https://github.com/N8python/n8ao'],
  ['meshoptimizer decoder', 'Arseny Kapoulkine', 'MIT', 'https://github.com/zeux/meshoptimizer'],
  ['Basis Universal transcoder', 'Binomial LLC', 'Apache 2.0', 'https://github.com/BinomialLLC/basis_universal'],
  ['KTX-Parse, zstddec', 'Don McCurdy', 'MIT', 'https://github.com/donmccurdy/KTX-Parse'],
  ['fflate', 'Arjun Barrett', 'MIT', 'https://github.com/101arrowz/fflate'],
];

/** Every author, one by one. */
export const creditsText: readonly string[] = [...ART, ...SOUNDS, ...CODE].flatMap(([, by]) => by.replace(', photography by', ',').replace('Microsoft Rocketbox Avatar Library, ', '').split(', ').filter((n) => !/authors|N8python|Raoul|Binomial/.test(n)));
