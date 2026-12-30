import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GRENADE, pouchOf, THROW, THROWN, type ThrownSlot } from '../../shared/config.ts';
import { placeOfFlight, type Airborne } from '../net/flights.ts';

/*
 * Our own drawings of a grenade and a flashbang, upright, with the middle of the body at 0. Every part has its colour in
 * its points, so each of them is one mesh.
 */

const painted = (g: THREE.BufferGeometry, colour: number): THREE.BufferGeometry => {
  const plain = g.index ? g.toNonIndexed() : g;
  const c = new THREE.Color(colour);
  const n = plain.getAttribute('position').count;
  const all = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) all.set([c.r, c.g, c.b], i * 3);
  plain.setAttribute('color', new THREE.BufferAttribute(all, 3));
  plain.deleteAttribute('uv');
  return plain;
};
/** A body turned round its long axis, from [radius, height] pairs from the bottom to the top. */
const turned = (line: readonly (readonly [number, number])[], colour: number, round = 28): THREE.BufferGeometry =>
  painted(new THREE.LatheGeometry(line.map(([r, y]) => new THREE.Vector2(r, y)), round), colour);
const box = (w: number, h: number, d: number, x: number, y: number, z: number, colour: number, tilt = 0): THREE.BufferGeometry => {
  const g = new THREE.BoxGeometry(w, h, d);
  g.rotateX(tilt);
  g.translate(x, y, z);
  return painted(g, colour);
};
const ring = (radius: number, thick: number, x: number, y: number, z: number, colour: number, up = false): THREE.BufferGeometry => {
  const g = new THREE.TorusGeometry(radius, thick, 8, 24);
  if (up) g.rotateX(Math.PI / 2);
  else g.rotateY(Math.PI / 2);
  g.translate(x, y, z);
  return painted(g, colour);
};

const OLIVE = 0x4b5236;
const STEEL = 0x8b9196;
const DARK = 0x24282b;
const PALE = 0x9aa19c;

/** The neck with the lever along the back and the ring at the side. */
const fuse = (y: number, long: number, away: number): THREE.BufferGeometry[] => [
  turned([[0, y - 0.004], [0.0125, y - 0.004], [0.0125, y + 0.004], [0.0095, y + 0.006], [0.0095, y + 0.019], [0.007, y + 0.0225], [0, y + 0.0225]], STEEL, 18),
  box(0.012, 0.0035, 0.026, 0, y + 0.0215, 0.008, PALE),
  box(0.012, long, 0.0028, 0, y + 0.0205 - (long / 2) * Math.cos(0.16), away, PALE, -0.16),
  ring(0.0125, 0.0013, 0.0225, y + 0.012, 0, STEEL),
  box(0.013, 0.002, 0.002, 0.0135, y + 0.012, 0, STEEL),
];

function grenade(): THREE.BufferGeometry {
  // A round body with a flat foot and a seam round the middle.
  const line: [number, number][] = [[0, -0.031], [0.014, -0.031]];
  for (let i = 1; i <= 20; i++) {
    const a = -1.05 + (i / 20) * (1.05 + 1.22);
    line.push([0.0335 * Math.cos(a), 0.0325 * Math.sin(a)]);
  }
  line.push([0, 0.0315]);
  return mergeGeometries([turned(line, OLIVE, 36), ring(0.0334, 0.0011, 0, 0, 0, 0x3d432c, true), ring(0.0232, 0.0012, 0, 0.0232, 0, 0xb09a3a, true), ...fuse(0.031, 0.05, 0.029)])!;
}

function flashbang(): THREE.BufferGeometry {
  // A tube with holes all round, between two dark caps.
  const parts = [
    turned([[0, -0.054], [0.0175, -0.054], [0.0215, -0.051], [0.0215, -0.041], [0.0195, -0.039]], DARK, 6),
    turned([[0.0185, -0.041], [0.0185, 0.037]], 0x5d6a68),
    turned([[0.0195, 0.035], [0.0215, 0.037], [0.0215, 0.046], [0.0175, 0.049], [0, 0.049]], DARK, 6),
    turned([[0.0187, -0.006], [0.0188, -0.005], [0.0188, 0.002], [0.0187, 0.003]], 0xc9c4b4),
  ];
  for (const y of [-0.027, 0.02]) for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + (y > 0 ? 0.5 : 0);
    const hole = new THREE.CircleGeometry(0.0062, 16);
    hole.translate(0, 0, 0.01875);
    hole.rotateY(a);
    hole.translate(0, y, 0);
    parts.push(painted(hole, 0x0c0f10));
  }
  return mergeGeometries([...parts, ...fuse(0.049, 0.068, 0.0235)])!;
}

let made: readonly [THREE.BufferGeometry, THREE.BufferGeometry] | null = null;
let stuff: THREE.MeshStandardMaterial | null = null;

export function nadeMesh(slot: ThrownSlot): THREE.Mesh {
  made ??= [grenade(), flashbang()];
  stuff ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.25 });
  const mesh = new THREE.Mesh(made[slot === GRENADE ? 0 : 1], stuff);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** In the world they are larger than in the hand and shine a little: nobody may die of something too small to see. */
const LARGER = 1.6;
/** The middle of each when it lies on its side, below the middle of the ball that the rules know. */
const SINK = [THROW.radiusM - 0.0335 * LARGER, THROW.radiusM - 0.0215 * LARGER] as const;
/** Enough for five people who throw everything they have. More are made when they are needed. */
const READY = 3;

/** Everything that flies or lies on the floor before it goes off. */
export class FlyingNades {
  readonly root = new THREE.Group();
  private readonly made: readonly [THREE.Mesh[], THREE.Mesh[]] = [[], []];
  private readonly stuff = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.1, emissive: 0x3a3f33 });

  constructor() {
    for (let i = 0; i < READY; i++) for (const slot of THROWN) this.make(slot);
  }

  private make(slot: ThrownSlot): THREE.Mesh {
    const mesh = nadeMesh(slot);
    mesh.material = this.stuff;
    mesh.scale.setScalar(LARGER);
    mesh.visible = false;
    this.root.add(mesh);
    this.made[pouchOf(slot)].push(mesh);
    return mesh;
  }

  /** For the warm-up. */
  warm(on: boolean): void {
    for (const all of this.made) for (const mesh of all) mesh.visible = on;
  }

  show(list: readonly Airborne[], alpha: number): void {
    const used = [0, 0];
    for (const all of this.made) for (const mesh of all) mesh.visible = false;
    for (const a of list) {
      const { slot } = a.f;
      const kind = pouchOf(slot);
      const mesh = this.made[kind][used[kind]!] ?? this.make(slot);
      used[kind]!++;
      mesh.visible = true;
      const [x, y, z] = placeOfFlight(a, alpha);
      mesh.position.set(x, y - SINK[kind], z);
      // It tumbles as far as it flies, and comes to lie on its side.
      const turn = a.way * 2.6;
      mesh.rotation.set(a.f.still ? Math.PI / 2 : turn, a.seat * 1.7 + a.way, a.f.still ? 0 : turn * 0.4, 'YXZ');
    }
  }
}
