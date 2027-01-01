import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Limb } from '../../src/client/render/ik.ts';
import { FILES, MAP_FILES } from '../../src/client/render/assets.ts';
import { faceOf } from '../../src/client/render/tailor.ts';
import { TEAM_COLOURS } from '../../src/client/render/wardrobe.ts';
import { LAMPS, lampLight, lightFrom, newKeyLight, sunOf } from '../../src/client/render/lighting.ts';
import {
  BANDS, botLook, DEFAULT_LOOK, EYE_COLOURS, EYES, GUN_COLOURS, HAIR_COLOURS, HAIRS, lookFrom, MOUTHS, NOSES, SHIRTS, SHOES, SKINS,
} from '../../src/shared/look.ts';
import { MAP_IDS, MAPS } from '../../src/shared/map.ts';
// @ts-expect-error A plain script.
import { licences } from '../../tools/licences.mjs';

function arm(): { root: THREE.Group; limb: Limb; hand: THREE.Object3D; upper: THREE.Object3D } {
  // Bones run along x, like the soldier's. The elbow bends a little about z so that the bend has a direction.
  const [root, upper, lower, hand] = [new THREE.Group(), new THREE.Object3D(), new THREE.Object3D(), new THREE.Object3D()];
  root.position.set(3, 1, -2);
  root.rotation.set(0.3, 1.1, -0.2);
  root.add(upper);
  upper.add(lower);
  lower.position.x = 0.28;
  lower.rotation.z = 0.2;
  lower.add(hand);
  hand.position.x = 0.25;
  root.updateMatrixWorld(true);
  const pole = new THREE.Vector3(0, -1, 0).applyQuaternion(root.quaternion);
  return { root, upper, hand, limb: new Limb(upper, lower, hand, pole) };
}

describe('arms and legs', () => {
  it('put the hand exactly on any point within reach', () => {
    const { upper, hand, limb } = arm();
    const from = upper.getWorldPosition(new THREE.Vector3());
    for (const [x, y, z] of [[0.3, 0.1, -0.2], [-0.2, -0.3, 0.1], [0, 0.5, 0], [0.1, 0, 0.1], [0.3, 0.3, 0.3]] as const) {
      const target = from.clone().add(new THREE.Vector3(x, y, z));
      limb.reach(target, new THREE.Vector3(0.3, -1, 0.2));
      expect(hand.getWorldPosition(new THREE.Vector3()).distanceTo(target)).toBeLessThan(0.002);
    }
  });

  it('stretch towards a point that is too far away', () => {
    const { upper, hand, limb } = arm();
    const from = upper.getWorldPosition(new THREE.Vector3());
    limb.reach(from.clone().add(new THREE.Vector3(0, 0, -4)), new THREE.Vector3(0, -1, 0));
    const reach = hand.getWorldPosition(new THREE.Vector3()).sub(from);
    expect(reach.length()).toBeGreaterThan(0.525);
    expect(reach.length()).toBeLessThan(0.531);
    expect(reach.normalize().z).toBeLessThan(-0.999);
  });
});

describe('the look of a player', () => {
  const all = { skin: SKINS, hair: HAIRS, hairColour: HAIR_COLOURS, eyes: EYES, eyeColour: EYE_COLOURS, nose: NOSES, mouth: MOUTHS, shirt: SHIRTS, shoes: SHOES, gun: GUN_COLOURS, bands: BANDS } as const;

  it('is always one that exists, whatever a browser sends', () => {
    expect(lookFrom(null)).toEqual(DEFAULT_LOOK);
    // Somebody who chose before there was more than gender and skin. She gets a ponytail, he stays as he was.
    expect(lookFrom({ body: 'female', skin: 7 })).toEqual({ ...DEFAULT_LOOK, body: 'female', skin: 7, hair: HAIRS.indexOf('ponytail') });
    expect(lookFrom({ body: 'male', skin: 7 })).toEqual({ ...DEFAULT_LOOK, skin: 7 });
    expect(lookFrom({ body: 'female', hair: 0 }).hair).toBe(0);
    const last = Object.fromEntries(Object.entries(all).map(([k, list]) => [k, list.length - 1]));
    expect(lookFrom({ body: 'male', ...last })).toEqual({ body: 'male', ...last });
    for (const bad of [-1, 0.5, 99, NaN, '1', null, [], {}]) {
      expect(lookFrom({ body: bad, ...Object.fromEntries(Object.keys(all).map((k) => [k, bad])), extra: 'x'.repeat(1e4) }), String(bad)).toEqual(DEFAULT_LOOK);
    }
  });

  it('exists for every bot, and bots differ', () => {
    const looks = Array.from({ length: 10 }, (_, seat) => [1, 2, 3].map((match) => botLook(seat, match))).flat();
    for (const look of looks) expect(lookFrom(look)).toEqual(look);
    expect(new Set(looks.slice(0, 30).map((l) => JSON.stringify(l))).size).toBe(30);
  });

  it('has a hair style in the file for every choice, and what is left of long hair under a helmet', () => {
    const file = readFileSync('public/assets/hair.glb');
    const { nodes } = JSON.parse(file.toString('utf8', 20, 20 + file.readUInt32LE(12))) as { nodes: { name: string }[] };
    const names = nodes.map((n) => n.name);
    for (const style of HAIRS.filter((s) => s !== 'shaved' && s !== 'buzz')) expect(names).toContain(`hair-male-${style}`);
    for (const style of ['bun', 'ponytail', 'bob', 'long', 'dreads']) expect(names).toContain(`hair-male-${style}-low`);
  });

  it('never makes somebody hard to see or look like the other team', () => {
    for (const [name, hex] of SHIRTS) {
      if (!hex) continue;
      const c = new THREE.Color(hex);
      const light = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
      expect(light, `${name} is not too dark`).toBeGreaterThan(0.05);
      expect(light, `${name} is not too bright`).toBeLessThan(0.4);
      const [a, b] = [c.getHSL({ h: 0, s: 0, l: 0 }), { h: 0, s: 0, l: 0 }];
      for (const team of TEAM_COLOURS) {
        new THREE.Color(team).getHSL(b);
        const apart = Math.abs(((a.h - b.h + 1.5) % 1) - 0.5) * 360;
        // Either another colour, or far less of it.
        expect(apart > 15 || a.s < b.s * 0.5, `${name} is not ${team}`).toBe(true);
      }
    }
  });

  it('changes the face only around eyes, nose and mouth', () => {
    // A flat face of 41 x 41 corners, 20 cm wide, with everything where it belongs.
    const flat = new THREE.PlaneGeometry(0.2, 0.2, 40, 40);
    flat.getAttribute('uv').needsUpdate = true;
    const uv = flat.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5, 0.3);
    flat.userData.face = {
      metres: new THREE.Matrix4(), eyes: [new THREE.Vector3(0.032, 0.03, -0.01), new THREE.Vector3(-0.032, 0.03, -0.01)], nose: new THREE.Vector3(0, 0, 0.02), mouth: new THREE.Vector3(0, -0.04, 0.01),
    };
    expect(faceOf(flat, DEFAULT_LOOK)).toBe(flat);
    const at = flat.getAttribute('position');
    for (const [part, count] of [['eyes', EYES.length], ['nose', NOSES.length], ['mouth', MOUTHS.length]] as const) {
      for (let n = 1; n < count; n++) {
        const made = faceOf(flat, { ...DEFAULT_LOOK, [part]: n });
        expect(faceOf(flat, { ...DEFAULT_LOOK, [part]: n })).toBe(made);
        const now = made.getAttribute('position');
        let most = 0;
        for (let i = 0; i < at.count; i++) {
          const moved = Math.hypot(now.getX(i) - at.getX(i), now.getY(i) - at.getY(i), now.getZ(i) - at.getZ(i));
          most = Math.max(most, moved);
          // Ears, chin and forehead stay, so hair and helmet always fit.
          if (Math.abs(at.getX(i)) > 0.075 || Math.abs(at.getY(i)) > 0.075) expect(moved).toBeLessThan(1e-6);
          // The left half moves like the right half.
          const other = i - (i % 41) + (40 - (i % 41));
          expect(now.getX(i)).toBeCloseTo(-now.getX(other), 6);
          expect(now.getY(i)).toBeCloseTo(now.getY(other), 6);
        }
        expect(most, `${part} ${n}`).toBeGreaterThan(0.001);
        expect(most, `${part} ${n}`).toBeLessThan(0.012);
      }
    }
  });
});

describe('art files', () => {
  it.each(MAP_IDS)('%s has lamps that hang free, or a sun above the horizon', (id) => {
    const { solids } = MAPS[id];
    for (const { at, sun } of LAMPS[id]) {
      const [x, y, z] = at as [number, number, number];
      if (sun) expect([Math.hypot(...sun), sun[1]! > 0.4]).toEqual([expect.closeTo(1, 3), true]);
      else expect(solids.some((s) => x > s.min[0] && x < s.max[0] && y > s.min[1] && y < s.max[1] && z > s.min[2] && z < s.max[2])).toBe(false);
    }
    expect(LAMPS[id].length > 5 || sunOf(MAPS[id]) !== null).toBe(true);
  });

  it('puts players in the sun or in the shade of the houses', () => {
    for (const id of ['harbour', 'oldtown'] as const) {
      const map = MAPS[id];
      const sun = sunOf(map)!;
      lightFrom(map);
      const light = newKeyLight();
      // Above all roofs there is always sun, and it comes from where the picture says.
      lampLight(0, 30, 0, light);
      expect(light.colour.r).toBeCloseTo(sun.watts * sun.colour[0]!, 3);
      expect(light.dir.dot(new THREE.Vector3(...(sun.sun as [number, number, number])))).toBeCloseTo(1, 4);
      // Some places of the map are lit and some are not.
      const share = map.places.map(({ at: [w, n, e, s] }) => lampLight((w + e) / 2, 1.3, (n + s) / 2, light).colour.r > sun.watts * 0.5);
      expect(new Set(share).size, id).toBe(2);
    }
    lightFrom(MAPS.depot);
  });

  it('lights players who stand in a sunbeam, and nobody beside it', () => {
    lightFrom(MAPS.depot);
    const beams = LAMPS.depot.filter((l) => l.beam);
    expect(beams.length).toBeGreaterThan(3);
    const light = newKeyLight();
    for (const { at, size, beam, watts } of beams) {
      const [x, y, z] = at as [number, number, number];
      const [dx, dy, dz] = beam as [number, number, number];
      expect(Math.hypot(dx, dy, dz)).toBeCloseTo(1, 3);
      // The same sun falls on both halves, turned round like everything else. So no team has more of it.
      expect(beams.some((b) => Math.abs(b.at[0]! + x) < 1e-6 && Math.abs(b.at[2]! + z) < 1e-6 && Math.abs(b.beam![0]! + dx) < 1e-3 && Math.abs(b.beam![2]! + dz) < 1e-3)).toBe(true);
      const down = 1.2;
      const [px, pz] = [x + (dx / -dy) * down, z + (dz / -dy) * down];
      const within = lampLight(px, y - down, pz, light).colour.r;
      expect(within).toBeGreaterThan(watts * 0.7);
      expect(light.dir.dot(new THREE.Vector3(-dx, -dy, -dz))).toBeGreaterThan(0.95);
      expect(lampLight(px + size[0]! / 2 + 0.3, y - down, pz, light).colour.r).toBeLessThan(within * 0.6);
    }
  });

  it('stays below the size limits', () => {
    const size = (file: string): number => statSync(`public/assets/${file}`).size;
    const common = [...Object.values(FILES).map(([f]) => f), 'sounds.flac'].map(size);
    for (const id of MAP_IDS) {
      const all = [...common, ...Object.values(MAP_FILES[id]).map(([f]) => size(f))];
      // Cloudflare refuses files above 25 MiB. docs/03 aims at 25 MB for one map with everything. Depot needs 7 MB more since it is four times as large as at first, hair 3 MB, the woman 2 MB, and the real look 4 MB. The program itself adds about 0.6 MB.
      expect(Math.max(...all)).toBeLessThan(25 * 1024 * 1024);
      expect(all.reduce((a, b) => a + b), id).toBeLessThan(40e6);
    }
    // The traces of use on all surfaces, and the picture behind the menus.
    expect(size('wear.webp') + size('menu.webp')).toBeLessThan(0.4e6);
    // The demo video comes on top, but only for those who open the guide.
    expect(size('demo.mp4')).toBeLessThan(5e6);
    // The progress bar needs roughly the right sizes.
    for (const [file, mb] of [FILES, ...Object.values(MAP_FILES)].flatMap((f) => Object.values(f) as [string, number][])) {
      expect(size(file) / 1e6 / mb, file).toBeGreaterThan(0.6);
      expect(size(file) / 1e6 / mb, file).toBeLessThan(1.6);
    }
  });

  it('has every part and point of all guns', () => {
    for (const [name, moving, from] of [['rifle', 'bolt', 'rifle'], ['pistol', 'slide', 'pistol'], ['sniper', 'bolt', 'arms'], ['heavy', 'bolt', 'arms']] as const) {
      const file = readFileSync(`public/assets/${from}.glb`);
      const { nodes } = JSON.parse(file.toString('utf8', 20, 20 + file.readUInt32LE(12))) as { nodes: { name: string }[] };
      for (const id of ['body', 'mag', moving, 'muzzle', 'port', 'grip-right', 'grip-left', 'grip-mag', 'grip-bolt']) expect(nodes.map((n) => n.name)).toContain(`${name}-${id}`);
    }
  });

  it('has a woman whose joints are where the joints of the man are, so she moves, aims and is hit like him', () => {
    interface File { nodes: { name: string; translation?: number[]; rotation?: number[] }[]; animations?: unknown[]; materials: { name: string }[] }
    const [man, woman] = ['soldier', 'woman'].map((name) => {
      const file = readFileSync(`public/assets/${name}.glb`);
      return JSON.parse(file.toString('utf8', 20, 20 + file.readUInt32LE(12))) as File;
    }) as [File, File];
    expect(woman.materials.map((m) => m.name).sort()).toEqual(['woman-body', 'woman-equipment', 'woman-glove', 'woman-head', 'woman-helmet']);
    // His clips move her too.
    expect(woman.animations ?? []).toHaveLength(0);
    const hers = new Map(woman.nodes.map((n) => [n.name, n]));
    const bones = man.nodes.filter((n) => n.name.startsWith('Bip01 '));
    expect(bones.length).toBeGreaterThan(70);
    for (const bone of bones) {
      const other = hers.get(bone.name);
      expect(other, bone.name).toBeDefined();
      // The bones are in centimetres. Her arms begin 2 cm further in, and the parts of her face are her own.
      const apart = Math.hypot(...[0, 1, 2].map((i) => (bone.translation?.[i] ?? 0) - (other!.translation?.[i] ?? 0)));
      expect(apart, bone.name).toBeLessThan(/UpperArm|Eye|Nose|Mouth|Jaw|Cheek|Caninus|Masseter|[Ll]ip/.test(bone.name) ? 2 : 0.01);
      for (const i of [0, 1, 2, 3]) expect(other!.rotation?.[i] ?? +(i === 3), bone.name).toBeCloseTo(bone.rotation?.[i] ?? +(i === 3), 3);
    }
  });

  it('does not tell the public where the live game is, because everybody there uses the daily limit of the owner', () => {
    // Only made-up addresses, as in https://duel-fps.your-name.workers.dev.
    const invented = /\.(your-name|<your-subdomain>|example)\.workers\.dev/;
    const skip = /^(node_modules|dist|public|assets-src|test-results|playwright-report|\.git|\.wrangler)$/;
    const texts = (folder: string): string[] => readdirSync(folder, { withFileTypes: true }).flatMap((f) =>
      skip.test(f.name) ? [] : f.isDirectory() ? texts(`${folder}/${f.name}`) : /\.(md|ts|mjs|js|json|jsonc|html|py|css)$/.test(f.name) ? [`${folder}/${f.name}`] : []);
    const found = texts('.').flatMap((path) => (readFileSync(path, 'utf8').match(/[a-z0-9-]+\.[a-z0-9<>-]+\.workers\.dev/gi) ?? []).filter((a) => !invented.test(a)).map((a) => `${path}: ${a}`));
    expect(found).toEqual([]);
  });

  it('credits everything that was downloaded', () => {
    const file = readFileSync('CREDITS.md', 'utf8');
    if (!existsSync('assets-src')) return;
    for (const folder of ['textures', 'props']) {
      // Pictures called own_ were drawn by tools/bake/patterns.py.
      for (const name of readdirSync(`assets-src/${folder}`)) expect(file).toContain(name.startsWith('own_') ? name : `https://polyhaven.com/a/${name}`);
    }
    for (const by of ['Military_Male_04', 'Military_Female_02', 'FJH', 'TORI106', 'LokitoBlu']) expect(file).toContain(by);
  });

  it('keeps the notices that the licences ask for in the file beside the game', () => {
    const file = readFileSync('CREDITS.md', 'utf8');
    const page = readFileSync('public/licences.txt', 'utf8');
    // Written by tools/licences.mjs. When this fails, run it again.
    expect(page).toBe(licences());
    const used = file.replace(/### Not in the game[\s\S]*?(?=\n## )/, '');
    for (const [, link] of used.matchAll(/(https?:\/\/[^\s)>|:]+[^\s)>|:,.])/g)) expect(page).toContain(link);
    for (const text of ['Apache License', 'Copyright (c) 2020 Microsoft', 'Creative Commons Attribution', 'Sound effects by DailySounds (dailysounds.org)', 'Yann Collet, Facebook', 'Binomial LLC', 'Industrial Light']) expect(page).toContain(text);
    // The first page of the repository names everybody whose licence asks for a credit.
    const readme = readFileSync('README.md', 'utf8');
    for (const by of ['LokitoBlu', 'FJH', 'TORI106', 'DailySounds', 'congusbongus', 'swuing', 'Eelke', 'Microsoft']) expect(readme).toContain(by);
    // Nothing about our own files.
    expect(page).not.toMatch(/assets-src|tools\//);
  });
});
