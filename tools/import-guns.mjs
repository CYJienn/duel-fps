// Turns the two downloaded guns into the game's own layout: straight, in metres, split into body, magazine and bolt or slide,
// with named points for hands, muzzle and shells. The arms and animations in those files are left out.
//   node tools/import-guns.mjs <output folder> [rifle,pistol]
//   node tools/optimise-assets.mjs model <output folder>/rifle.glb rifle
// Gun space: x right, y up, z back. The bore points to -z.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import sharp from 'sharp';

/** Height of the bore above the origin. The same as in the first guns, so the hands and the view fit. */
const GUNS = {
  rifle: {
    file: 'assets-src/rifle/rifle.glb', scale: 0.025, bore: [-4.864, -2.63], roll: 0, height: 0.012, shift: 0.156,
    parts: { Gun: 'body', Shot: 'body', Movement: 'body', Magazine: 'mag', Bullet: 'mag', Slide: 'bolt' },
    // The file shows this cartridge in the chamber. Here it is the top one in the magazine. In the file's own units.
    moved: { Bullet: [0, -0.56, -0.72] },
    // The magazine turns about its front edge.
    pivots: { mag: [0, -0.024, -0.138] },
    points: { muzzle: [0, 0.012, -0.622], port: [0.022, 0.030, -0.122], 'grip-right': [0, -0.070, 0.036], 'grip-left': [0, -0.016, -0.285], 'grip-mag': [0, -0.118, -0.146], 'grip-bolt': [0.030, 0.050, -0.160] },
    text: {},
  },
  pistol: {
    file: 'assets-src/pistol/pistol.glb', scale: 0.0185, bore: [-5.486, -3.0], roll: Math.atan2(0.116, 0.9932), height: 0.0165, shift: 0.355,
    parts: { Weapon: 'body', Shot: 'body', Mag: 'mag', Slide: 'slide', Bullet: null },
    moved: {},
    pivots: {},
    points: { muzzle: [0, 0.0165, -0.131], port: [0.012, 0.028, -0.034], 'grip-right': [0, -0.045, 0.024], 'grip-left': [0, -0.052, 0.022], 'grip-mag': [0, -0.094, 0.044], 'grip-bolt': [-0.012, 0.020, 0.030] },
    // Model names on the slide and frame: x, y, width, height in pixels, then x, y and height of a clean piece that lends its grain.
    text: { material_4: [[52, 340, 74, 142, 52, 490, 140], [52, 688, 74, 92, 52, 580, 100], [48, 918, 86, 182, 48, 784, 130], [482, 340, 56, 130, 482, 480, 130]], material: [[1384, 892, 58, 214, 1322, 892, 214]] },
  },
};
/** Colour, roughness and metal for the visible cartridge, instead of three pictures of 4096 pixels. */
const BRASS = [[0.60, 0.40, 0.16, 1], 0.32, 1];

/** Fills rectangles with the colours beside them, plus the grain of a clean piece of the same surface. */
async function wipe(bytes, boxes) {
  const { data, info: { width: w, height: h, channels: c } } = await sharp(bytes).raw().toBuffer({ resolveWithObject: true });
  const before = Uint8Array.from(data);
  const mean = (x0, x1, y, k) => {
    let [sum, n] = [0, 0];
    for (let x = x0; x < x1; x++) for (let j = Math.max(0, y - 5); j <= Math.min(h - 1, y + 5); j++) { sum += before[(j * w + x) * c + k]; n++; }
    return sum / n;
  };
  for (const [x0, y0, bw, bh, gx, gy, gh] of boxes) {
    for (let y = 0; y < bh; y++) for (let k = 0; k < Math.min(c, 3); k++) {
      const [left, right] = [mean(x0 - 4, x0, y0 + y, k), mean(x0 + bw, x0 + bw + 4, y0 + y, k)];
      const from = gy + (y % gh);
      for (let x = 0; x < bw; x++) {
        const grain = before[(from * w + gx + x) * c + k] - mean(gx + x - 5, gx + x + 6, from, k);
        data[((y0 + y) * w + x0 + x) * c + k] = Math.max(0, Math.min(255, Math.round(left + ((right - left) * (x + 0.5)) / bw + grain)));
      }
    }
  }
  return new Uint8Array(await sharp(data, { raw: { width: w, height: h, channels: c } }).png().toBuffer());
}

const [out, wanted = 'rifle,pistol'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
for (const name of wanted.split(',')) {
  const g = GUNS[name];
  const from = await io.read(g.file);
  const doc = new Document();
  const buffer = doc.createBuffer();
  const scene = doc.createScene(name);
  const joints = from.getRoot().listSkins()[0].listJoints().map((j) => j.getName());
  const [cos, sin] = [Math.cos(g.roll), Math.sin(g.roll)];
  // Straighten, then turn half round: the files point to +z.
  const turn = ([x, y, z]) => [-(x * cos - y * sin), x * sin + y * cos, -z];
  const [bx, by] = turn([...g.bore, 0]);
  const place = (v) => { const [x, y, z] = turn(v); return [(x - bx) * g.scale, (y - by) * g.scale + g.height, z * g.scale + g.shift]; };

  const materials = new Map();
  const material = async (m) => {
    const plain = /shell|bullet/.test(m.getName());
    const key = plain ? 'brass' : m.getName();
    if (materials.has(key)) return materials.get(key);
    const n = doc.createMaterial(plain ? 'brass' : materials.size === 0 || name === 'rifle' ? name : `${name}-2`);
    materials.set(key, n);
    if (plain) return n.setBaseColorFactor(BRASS[0]).setRoughnessFactor(BRASS[1]).setMetallicFactor(BRASS[2]);
    const copy = async (t, id) => doc.createTexture(`${n.getName()}-${id}`).setMimeType('image/png')
      .setImage(g.text[key] ? await wipe(t.getImage(), g.text[key]) : t.getImage());
    const arm = await copy(m.getMetallicRoughnessTexture(), 'arm');
    return n.setBaseColorTexture(await copy(m.getBaseColorTexture(), 'colour')).setNormalTexture(await copy(m.getNormalTexture(), 'relief'))
      .setMetallicRoughnessTexture(arm).setRoughnessFactor(1).setMetallicFactor(1);
  };

  /** part -> material -> triangles */
  const pieces = new Map();
  for (const mesh of from.getRoot().listMeshes()) {
    for (const p of mesh.listPrimitives()) {
      if (/arm|organic|sleeve/.test(p.getMaterial().getName())) continue;
      const [pos, normal, uv, joint, weight] = ['POSITION', 'NORMAL', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0'].map((s) => p.getAttribute(s));
      const index = p.getIndices().getArray();
      const shift = [];
      const part = Array.from({ length: pos.getCount() }, (_, i) => {
        const w = weight.getElement(i, []);
        const bone = joints[joint.getElement(i, [])[w.indexOf(Math.max(...w))]];
        const key = Object.keys(g.parts).find((k) => bone.startsWith(k));
        if (key === undefined) throw new Error(`${name}: no part for ${bone}`);
        shift[i] = g.moved[key] ?? [0, 0, 0];
        return g.parts[key];
      });
      let mat = null;
      for (let i = 0; i < index.length; i += 3) {
        const id = part[index[i]];
        if (!id) continue;
        mat ??= await material(p.getMaterial());
        const byMat = pieces.get(id) ?? pieces.set(id, new Map()).get(id);
        const q = byMat.get(mat) ?? byMat.set(mat, { pos: [], normal: [], uv: [], index: [], seen: new Map() }).get(mat);
        const pivot = g.pivots[id] ?? [0, 0, 0];
        for (let k = 0; k < 3; k++) {
          const v = index[i + k];
          const label = `${mesh.getName()}/${v}`;
          if (!q.seen.has(label)) {
            q.seen.set(label, q.seen.size);
            q.pos.push(...place(pos.getElement(v, []).map((x, a) => x + shift[v][a])).map((x, a) => x - pivot[a]));
            q.normal.push(...turn(normal.getElement(v, [])));
            q.uv.push(...uv.getElement(v, []));
          }
          q.index.push(q.seen.get(label));
        }
      }
    }
  }
  const acc = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  for (const [id, byMat] of pieces) {
    const mesh = doc.createMesh(`${name}-${id}`);
    for (const [mat, q] of byMat) {
      mesh.addPrimitive(doc.createPrimitive().setMaterial(mat).setIndices(acc('SCALAR', new Uint32Array(q.index)))
        .setAttribute('POSITION', acc('VEC3', new Float32Array(q.pos))).setAttribute('NORMAL', acc('VEC3', new Float32Array(q.normal))).setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(q.uv))));
      console.log(`${name}-${id} ${mat.getName()}: ${q.index.length / 3} triangles`);
    }
    scene.addChild(doc.createNode(`${name}-${id}`).setMesh(mesh).setTranslation(g.pivots[id] ?? [0, 0, 0]));
  }
  for (const [id, at] of Object.entries(g.points)) scene.addChild(doc.createNode(`${name}-${id}`).setTranslation(at));
  await io.write(join(out, `${name}.glb`), doc);
}
