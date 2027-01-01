// Turns the big Blender exports into small files for the browser, in public/assets.
//   node tools/optimise-assets.mjs map <folder with map.glb and the light pictures> <id of the map>
//   node tools/optimise-assets.mjs model <in.glb> <name>
// Needs the "ktx" program from KTX-Software 4.4.2: on the PATH, or in ~/Tools/ktx-4.4.2/bin.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRTextureBasisu } from '@gltf-transform/extensions';
import { dedup, prune, textureCompress, weld } from '@gltf-transform/functions';
import sharp from 'sharp';

const OUT = 'public/assets';
mkdirSync(OUT, { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), 'duel-opt-'));
const env = { ...process.env, PATH: join(homedir(), 'Tools/ktx-4.4.2/bin') + delimiter + process.env.PATH };
const cli = (...args) => execFileSync(process.execPath, ['node_modules/@gltf-transform/cli/bin/cli.js', ...args], {
  stdio: ['ignore', 'ignore', 'inherit'], env,
});
const mb = (f) => `${(statSync(f).size / 1e6).toFixed(2)} MB`;

// Longest side in pixels for each texture: [colour, relief, roughness]. Chosen so every surface has 400 to 800 pixels per metre.
const SIZES = { floor: [1536, 1024, 512], concrete: [1536, 1024, 512], plaster: [1024, 1024, 512], dark: [1024, 1024, 512], teal: [1024, 1024, 512], orange: [1024, 1024, 512], wood: [1024, 1024, 512],
  'soldier-body': [2048, 2048, 512], 'soldier-head': [1024, 512, 256], 'soldier-glove': [1024, 1536, 512], 'soldier-helmet': [1024, 1024, 256], 'soldier-equipment': [1024, 512, 256],
  'woman-body': [2048, 1024, 256], 'woman-head': [1024, 512, 256], 'woman-helmet': [1024, 512, 256], 'woman-equipment': [1024, 512, 256], rifle: [2048, 2048, 1024], pistol: [1024, 1024, 512], 'pistol-2': [1024, 1024, 512], gear: [1024, 1024, 512], arms: [2048, 1024, 512],
  // Things that stand along the walls. Each of them is there once in the file, however often it is seen.
  wooden_military_crate: [512, 512, 256], wooden_crate_02: [512, 512, 256], modular_industrial_pipes_01_group01: [512, 512, 256], 'modular_industrial_pipes_01_group02.001': [512, 512, 256],
  steel_frame_shelves_01: [512, 512, 256], Barrel_02: [512, 512, 256], barrel_03: [1024, 512, 256], concrete_road_barrier_02: [1024, 512, 256], rollershutter_door: [1024, 512, 256] };
const DEFAULT = [1024, 512, 512];

async function squeeze(input, name, sizes = SIZES, fallback = DEFAULT, simplify = []) {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const doc = await io.read(input);
  for (const m of doc.getRoot().listMaterials()) {
    // Poly Haven packs shade, roughness and metal in one picture. Blender only exports the last two links.
    const arm = m.getMetallicRoughnessTexture();
    if (arm && /arm|rough/i.test(arm.getName() + arm.getURI())) m.setOcclusionTexture(arm).getOcclusionTextureInfo()?.setTexCoord(m.getMetallicRoughnessTextureInfo()?.getTexCoord() ?? 0);
    const [colour, relief, rough] = sizes[m.getName()] ?? fallback;
    for (const [t, side] of [[m.getBaseColorTexture(), colour], [m.getNormalTexture(), relief], [arm, rough]]) {
      if (!t) continue;
      const [w, h] = t.getSize();
      if (Math.max(w, h) <= side) continue;
      t.setImage(new Uint8Array(await sharp(t.getImage()).resize(Math.round((w * side) / Math.max(w, h)), Math.round((h * side) / Math.max(w, h))).png().toBuffer())).setMimeType('image/png');
    }
  }
  await doc.transform(dedup(), weld(), prune({ keepAttributes: true, keepSolidTextures: true, keepLeaves: true }), ...simplify);
  const [a, c, out] = [join(tmp, 'a.glb'), join(tmp, 'c.glb'), join(OUT, `${name}.glb`)];
  // The guns are right in front of the camera, so their relief gets the better format. Average error in the direction of the
  // surface, measured on the rifle: 1.6 degrees instead of 4.1. Elsewhere the small format is good enough.
  const close = ['rifle', 'pistol', 'gear', 'arms'].includes(name);
  // The ktx program is called directly, because gltf-transform leaves out the size reduction ("rdo") for relief.
  if (close) for (const t of new Set(doc.getRoot().listMaterials().map((m) => m.getNormalTexture()).filter(Boolean))) {
    const [png, ktx] = [join(tmp, 'relief.png'), join(tmp, 'relief.ktx2')];
    writeFileSync(png, t.getImage());
    execFileSync('ktx', ['create', '--format', 'R8G8B8_UNORM', '--assign-tf', 'linear', '--generate-mipmap', '--encode', 'uastc', '--uastc-quality', '2',
      '--uastc-rdo', '--uastc-rdo-l', '4', '--uastc-rdo-d', '1024', '--uastc-rdo-b', '10', '--zstd', '20', png, ktx], { stdio: ['ignore', 'ignore', 'inherit'], env });
    t.setImage(new Uint8Array(readFileSync(ktx))).setMimeType('image/ktx2');
    doc.createExtension(KHRTextureBasisu).setRequired(true);
  }
  await io.write(a, doc);
  cli('etc1s', a, c, '--slots', close ? '{baseColorTexture,emissiveTexture,occlusionTexture,metallicRoughnessTexture}' : '*', '--quality', name === 'hair' ? '150' : '255', '--compression', '2');
  // Maps are large and mostly flat, so their directions need fewer steps than a gun in front of the camera.
  // Hair is many small strips, where a tenth of a millimetre does not matter.
  const [level, position, uv, normal] = name === 'hair' ? ['high', '12', '10', '8'] : name.startsWith('maps') ? ['high', '16', '16', '8'] : ['medium', '16', '16', '10'];
  cli('meshopt', c, out, '--level', level, '--quantize-position', position, '--quantize-texcoord', uv, '--quantize-normal', normal);
  const root = doc.getRoot();
  let triangles = 0;
  for (const m of root.listMeshes()) for (const p of m.listPrimitives()) triangles += (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3;
  console.log(`${out}: ${mb(input)} -> ${mb(out)}, ${Math.round(triangles)} triangles, ${root.listMaterials().length} materials, ${root.listTextures().length} textures`);
}

const [kind, from, name] = process.argv.slice(2);
try {
  if (kind === 'map') {
    if (!name) throw new Error('Which map?');
    const to = join('maps', name);
    mkdirSync(join(OUT, to), { recursive: true });
    await squeeze(join(from, 'map.glb'), join(to, 'map'), SIZES, DEFAULT);
    for (const f of ['map-light.exr', 'props-light.exr', 'sky.jpg']) if (existsSync(join(from, f))) copyFileSync(join(from, f), join(OUT, to, f));
    copyFileSync(join(from, 'lights.json'), `src/client/render/lamps/${name}.json`);
    console.log(`light: ${mb(join(OUT, to, 'map-light.exr'))} + ${mb(join(OUT, to, 'props-light.exr'))}`);
  } else if (kind === 'model') {
    await squeeze(from, name);
  } else throw new Error('Say "map" or "model".');
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
