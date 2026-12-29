import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Limb } from '../../src/client/render/ik.ts';
import { FILES } from '../../src/client/render/assets.ts';
import lamps from '../../src/client/render/lamps.json' with { type: 'json' };
import { creditsText } from '../../src/client/ui/creditsData.ts';
import { MAP } from '../../src/shared/map.ts';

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
  it('has a lamp list that fits the map', () => {
    expect(lamps.length).toBeGreaterThan(5);
    for (const l of lamps) {
      const [x, y, z] = l.at as [number, number, number];
      expect(MAP.solids.some((s) => x > s.min[0] && x < s.max[0] && y > s.min[1] && y < s.max[1] && z > s.min[2] && z < s.max[2])).toBe(false);
    }
  });

  it('stays below the size limits', () => {
    const sizes = ['map.glb', 'map-light.exr', 'props-light.exr', 'soldier.glb', 'rifle.glb', 'pistol.glb', 'sounds.flac'].map((f) => statSync(`public/assets/${f}`).size);
    // Cloudflare refuses files above 25 MiB. docs/03 aims at 25 MB for everything. The program itself adds about 0.6 MB.
    expect(Math.max(...sizes)).toBeLessThan(25 * 1024 * 1024);
    expect(sizes.reduce((a, b) => a + b)).toBeLessThan(26e6);
    // The demo video comes on top, but only for those who open the guide.
    expect(statSync('public/assets/demo.mp4').size).toBeLessThan(4e6);
    // The progress bar needs roughly the right sizes.
    for (const [file, mb] of Object.values(FILES)) expect(statSync(`public/assets/${file}`).size / 1e6 / mb, file).toBeCloseTo(1, 0.9);
  });

  it('has every part and point of both guns', () => {
    for (const [name, moving] of [['rifle', 'bolt'], ['pistol', 'slide']] as const) {
      const file = readFileSync(`public/assets/${name}.glb`);
      const { nodes } = JSON.parse(file.toString('utf8', 20, 20 + file.readUInt32LE(12))) as { nodes: { name: string }[] };
      for (const id of ['body', 'mag', moving, 'muzzle', 'port', 'grip-right', 'grip-left', 'grip-mag', 'grip-bolt']) expect(nodes.map((n) => n.name)).toContain(`${name}-${id}`);
    }
  });

  it('credits everything that was downloaded', () => {
    const file = readFileSync('CREDITS.md', 'utf8');
    if (!existsSync('assets-src')) return;
    for (const folder of ['textures', 'props']) {
      for (const name of readdirSync(`assets-src/${folder}`)) expect(file).toContain(`https://polyhaven.com/a/${name}`);
    }
    for (const by of ['Rocketbox', 'FJH', 'TORI106', 'LokitoBlu']) expect(file).toContain(by);
    // The page in the game lists the same people.
    for (const by of creditsText) expect(file).toContain(by);
  });
});
