// Downloads the free art that needs no login into assets-src/. Licences are listed in CREDITS.md.
//   node tools/assets/download.mjs
import { createHash } from 'node:crypto';
import { access, mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const headers = { 'User-Agent': 'asset-downloader' };
const TEXTURES = ['concrete_floor_03', 'concrete_wall_008', 'painted_concrete_02', 'painted_plaster_wall', 'rusty_painted_metal', 'metal_plate', 'corrugated_iron', 'wood_planks'];
const PROPS = ['wooden_crate_02', 'wooden_military_crate', 'Barrel_02', 'barrel_03', 'steel_frame_shelves_01', 'concrete_road_barrier_02', 'rollershutter_door', 'modular_industrial_pipes_01'];
const ANIMATIONS = ['m_idle_neutral_01', 'm_walk_neutral', 'm_run_neutral', 'm_crouch_idle'];
/** People whose hair the soldiers wear. 260 MB, so they are not kept in the repository. */
const HAIR = ['Adults/Male_Adult_01', 'Adults/Male_Adult_02', 'Adults/Male_Adult_04', 'Adults/Male_Adult_10', 'Adults/Female_Adult_01', 'Adults/Female_Adult_05', 'Adults/Female_Adult_08',
  'Adults/Female_Adult_13', 'Adults/Female_Adult_17', 'Professions/Sports_Male_03'];
/** Folder in assets-src, and the avatar in it. */
const SOLDIERS = { opponent: 'Military_Male_04', 'opponent-female': 'Military_Female_02' };

const OGA = 'https://opengameart.org/sites/default/files/';
const SOUNDS = {
  'guns.7z': 'Prepared%20SFX%20Library.7z',
  'reload/assaultriflereload1.wav': 'assaultriflereload1_0.wav',
  'reload/gunreload1.wav': 'gunreload1.wav',
  'reload/shotguncock.wav': 'shotguncock_0.wav',
  'reload/click.mp3': 'gun_reload_lock_or_click_sound.mp3',
  'reload/handgun.wav': 'reload.wav',
  ...Object.fromEntries(['bing1', 'bong1', 'clink1_0', 'clink2', 'clink3', 'thud2', 'thud3'].map((n) => [`metal/${n}.wav`, `${n}.wav`])),
  'thwack.zip': 'thwack-1.0.zip',
  'dailysounds.zip': 'dailysounds_real_foley_sfx_cc-by.zip',
  'footsteps.zip': 'footsteps_0.zip',
};

const json = async (url) => {
  const r = await fetch(url, { headers });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.json();
};
const jobs = [];
const add = (to, url, md5) => jobs.push({ to: join('assets-src', to), url, md5 });
for (const [to, file] of Object.entries(SOUNDS)) add(`audio/${to}`, OGA + file);

await Promise.all([
  ...TEXTURES.map(async (id) => {
    const f = await json(`https://api.polyhaven.com/files/${id}`);
    for (const map of ['Diffuse', 'nor_gl', 'arm']) {
      const { url, md5 } = f[map]['2k'].jpg;
      add(`textures/${id}/${map}.jpg`, url, md5);
    }
  }),
  ...PROPS.map(async (id) => {
    const { gltf } = (await json(`https://api.polyhaven.com/files/${id}`)).gltf['2k'];
    add(`props/${id}/${id}.gltf`, gltf.url, gltf.md5);
    for (const [path, f] of Object.entries(gltf.include)) add(`props/${id}/${path}`, f.url, f.md5);
  }),
  (async () => {
    const { url, md5 } = (await json('https://api.polyhaven.com/files/empty_warehouse_01')).hdri['1k'].hdr;
    add('hdri/empty_warehouse_01_1k.hdr', url, md5);
  })(),
  (async () => {
    const repo = 'https://github.com/microsoft/Microsoft-Rocketbox/raw/master/';
    const { tree } = await json('https://api.github.com/repos/microsoft/Microsoft-Rocketbox/git/trees/master?recursive=1');
    for (const { path, type } of tree) {
      if (type !== 'blob') continue;
      const name = path.split('/').pop();
      const from = repo + path.split('/').map(encodeURIComponent).join('/');
      for (const [folder, soldier] of Object.entries(SOLDIERS)) {
        const base = `Assets/Avatars/Professions/${soldier}/`;
        if (path === 'LICENSE.md' || path === `${base}Export/${soldier}.fbx` || path.startsWith(`${base}Textures/`)) add(`${folder}/${name}`, from);
      }
      if (path === 'LICENSE.md' || HAIR.some((p) => path === `Assets/Avatars/${p}/Export/${p.split('/')[1]}.fbx` || (path.startsWith(`Assets/Avatars/${p}/Textures/`) && /_(head|opacity)_color\.tga$/.test(name)))) add(`hair/${name}`, from);
      // Both walk alike: the same hit areas have to fit.
      if (path.startsWith('Assets/Animations/') && ANIMATIONS.includes(name.replace('.max.fbx', ''))) add(`opponent/${name}`, from);
    }
  })(),
]);

let bytes = 0;
const next = async () => {
  for (let j = jobs.shift(); j; j = jobs.shift()) {
    if (await access(j.to).then(() => true, () => false)) continue;
    const r = await fetch(j.url, { headers });
    if (!r.ok) throw new Error(`${r.status} ${j.url}`);
    const data = Buffer.from(await r.arrayBuffer());
    if (j.md5 && createHash('md5').update(data).digest('hex') !== j.md5) throw new Error(`Damaged download: ${j.url}`);
    await mkdir(dirname(j.to), { recursive: true });
    await writeFile(j.to, data);
    bytes += data.length;
  }
};
await Promise.all([next(), next(), next(), next(), next(), next()]);
console.log(`Downloaded ${(bytes / 1e6).toFixed(1)} MB`);
