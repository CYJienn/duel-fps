import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Limb } from '../../src/client/render/ik.ts';
import { FILES, MAP_FILES } from '../../src/client/render/assets.ts';
import { LAMPS, lampLight, lightFrom, newKeyLight, sunOf } from '../../src/client/render/lighting.ts';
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

  it('stays below the size limits', () => {
    const size = (file: string): number => statSync(`public/assets/${file}`).size;
    const common = [...Object.values(FILES).map(([f]) => f), 'sounds.flac'].map(size);
    for (const id of MAP_IDS) {
      const all = [...common, ...Object.values(MAP_FILES[id]).map(([f]) => size(f))];
      // Cloudflare refuses files above 25 MiB. docs/03 aims at 25 MB for one map with everything. Depot needs 2 MB more since it is twice as large. The program itself adds about 0.6 MB.
      expect(Math.max(...all)).toBeLessThan(25 * 1024 * 1024);
      expect(all.reduce((a, b) => a + b), id).toBeLessThan(27.5e6);
    }
    // The demo video comes on top, but only for those who open the guide.
    expect(size('demo.mp4')).toBeLessThan(4e6);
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

  it('credits everything that was downloaded', () => {
    const file = readFileSync('CREDITS.md', 'utf8');
    if (!existsSync('assets-src')) return;
    for (const folder of ['textures', 'props']) {
      // Pictures called own_ were drawn by tools/bake/patterns.py.
      for (const name of readdirSync(`assets-src/${folder}`)) expect(file).toContain(name.startsWith('own_') ? name : `https://polyhaven.com/a/${name}`);
    }
    for (const by of ['Rocketbox', 'FJH', 'TORI106', 'LokitoBlu']) expect(file).toContain(by);
  });

  it('keeps the notices that the licences ask for within reach of every player', () => {
    const file = readFileSync('CREDITS.md', 'utf8');
    const page = readFileSync('public/licences.txt', 'utf8');
    // Written by tools/licences.mjs. When this fails, run it again.
    expect(page).toBe(licences());
    const used = file.replace(/### Not in the game[\s\S]*?(?=\n## )/, '');
    for (const [, link] of used.matchAll(/(https?:\/\/[^\s)>|:]+[^\s)>|:,.])/g)) expect(page).toContain(link);
    for (const text of ['Apache License', 'Copyright (c) 2020 Microsoft', 'Creative Commons Attribution', 'Sound effects by DailySounds (dailysounds.org)', 'Yann Collet, Facebook', 'Binomial LLC', 'Industrial Light']) expect(page).toContain(text);
    // Nothing about our own files.
    expect(page).not.toMatch(/assets-src|tools\//);
  });
});
