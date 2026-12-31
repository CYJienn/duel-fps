import * as THREE from 'three';
import { EYES, MOUTHS, NOSES, type Look } from '../../shared/look.ts';

/** What a corner of the uniform belongs to. The numbers are used in the shader of the wardrobe. */
const ZONE = { other: 0, shirt: 1, shoes: 2, gloves: 3 } as const;

/** A head as it is in the file: its corners in metres, and where eyes, nose and mouth are. */
interface Face {
  /** From the numbers in the file to metres. */
  metres: THREE.Matrix4;
  eyes: readonly [THREE.Vector3, THREE.Vector3];
  nose: THREE.Vector3;
  mouth: THREE.Vector3;
}

/**
 * Finds out where shirt, shoes and wrists are, and where eyes, nose and mouth are. Works on every body with these bones,
 * because it asks the skeleton. Once for each file, before anybody has moved. Returns the point between the eyes.
 */
export function measure(scene: THREE.Object3D): THREE.Vector3 {
  const between = new THREE.Vector3();
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    if (!(o instanceof THREE.SkinnedMesh)) return;
    const { bones, boneInverses } = o.skeleton;
    const index = (name: string): number => bones.findIndex((b) => b.name === `Bip01_${name}`);
    const at = (name: string): THREE.Vector3 => bones[index(name)]!.getWorldPosition(new THREE.Vector3());
    const any = bones.findIndex((b) => /Head$|Forearm$/.test(b.name));
    const metres = new THREE.Matrix4().multiplyMatrices(bones[any]!.matrixWorld, boneInverses[any]!);
    const kind = (o.material as THREE.Material).name.split('-')[1];
    if (kind === 'head') {
      const face: Face = { metres, eyes: [at('LEye'), at('REye')], nose: at('MNose'), mouth: at('LMouthCorner').add(at('RMouthCorner')).multiplyScalar(0.5) };
      o.geometry.userData.face = face;
      between.addVectors(...face.eyes).multiplyScalar(0.5);
    } else if (kind === 'body') wear(o.geometry, metres, (['L', 'R'] as const).map((s) => [at(`${s}_Forearm`), at(`${s}_Hand`)] as const));
  });
  return between;
}

/** Adds to every corner which piece of clothing it belongs to, and how far along the forearm it is: 0 at the elbow, 1 at the wrist. */
function wear(geometry: THREE.BufferGeometry, metres: THREE.Matrix4, forearms: readonly (readonly [THREE.Vector3, THREE.Vector3])[]): void {
  const pos = geometry.getAttribute('position');
  const n = pos.count;
  const p = new THREE.Vector3();
  const line = new THREE.Line3();
  const near = new THREE.Vector3();
  const [height, along] = [new Float32Array(n), new Float32Array(n)];
  // Every piece of cloth has a place of its own in the picture: corners of one triangle are one piece.
  const parent = Int32Array.from({ length: n }, (_, i) => i);
  const root = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]!]!;
    return i;
  };
  const wide = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    p.fromBufferAttribute(pos, i).applyMatrix4(metres);
    [height[i], wide[i]] = [p.y, Math.abs(p.x)];
    const [a, b] = forearms[p.x > 0 === forearms[0]![0].x > 0 ? 0 : 1]!;
    line.set(a, b);
    const t = line.closestPointToPointParameter(p, false);
    // Far from the arm it means nothing.
    along[i] = line.at(t, near).distanceTo(p) < 0.13 ? t : -5;
  }
  const corners = geometry.getIndex()!;
  for (let i = 0; i < corners.count; i += 3) for (const k of [1, 2]) parent[root(corners.getX(i + k))] = root(corners.getX(i));
  const uv = geometry.getAttribute('uv');
  const pieces = new Map<number, { low: number; high: number; out: number; first: number; left: number; right: number; top: number; end: number }>();
  for (let i = 0; i < n; i++) {
    const r = root(i);
    const piece = pieces.get(r) ?? pieces.set(r, { low: 9, high: 0, out: 0, first: 9, left: 9, right: 0, top: 9, end: 0 }).get(r)!;
    piece.out = Math.max(piece.out, wide[i]!);
    [piece.left, piece.right] = [Math.min(piece.left, uv.getX(i)), Math.max(piece.right, uv.getX(i))];
    [piece.top, piece.end] = [Math.min(piece.top, uv.getY(i)), Math.max(piece.end, uv.getY(i))];
    piece.low = Math.min(piece.low, height[i]!);
    piece.high = Math.max(piece.high, height[i]!);
    piece.first = Math.min(piece.first, along[i]!);
  }
  const out = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const { low, high, out: far, first, left, right, top, end } = pieces.get(root(i))!;
    // Collar and hem lie above and below the vest in the middle of the picture. The vest itself belongs to the team.
    const [u, v] = [(left + right) / 2, (top + end) / 2];
    const body = low > 0.75 && Math.abs(u - 0.5) < 0.17 && (v < 0.12 || v > 0.71);
    out[2 * i] = high < 0.25 ? ZONE.shoes : first > 0.85 ? ZONE.gloves : far > 0.25 || body ? ZONE.shirt : ZONE.other;
    out[2 * i + 1] = along[i]!;
  }
  geometry.setAttribute('wear', new THREE.BufferAttribute(out, 2));
}

// ---- Faces

/** 1 in the middle, 0 from a distance of 1. flat: how far it stays 1. */
const near = (d: number, flat = 0): number => {
  const t = Math.min(1, Math.max(0, (d - flat) / (1 - flat)));
  return (1 - t * t) ** 2;
};
/** For each kind of eyes: how much wider and higher they are, and how far the outer corner goes up, in radians. */
const EYE_SHAPE: Readonly<Record<(typeof EYES)[number], readonly [number, number, number]>> = {
  normal: [1, 1, 0], big: [1.10, 1.38, 0], narrow: [1.04, 0.62, 0], upturned: [1.05, 0.95, 0.2], downturned: [1.02, 1.0, -0.2],
};
/** Width, how far it stands out, and how far the tip goes down and forward, in metres. */
const NOSE_SHAPE: Readonly<Record<(typeof NOSES)[number], readonly [number, number, number, number]>> = {
  normal: [1, 1, 0, 0], small: [0.82, 0.74, -0.003, 0], wide: [1.34, 0.95, 0, 0], long: [0.98, 1.1, 0.007, 0.003], pointed: [0.74, 1.06, -0.002, 0.007],
};
/** Width and height of the mouth, and how far the lips stand out, in metres. */
const MOUTH_SHAPE: Readonly<Record<(typeof MOUTHS)[number], readonly [number, number, number]>> = {
  normal: [1, 1, 0], full: [0.98, 1.55, 0.003], thin: [1.02, 0.58, -0.0015], wide: [1.28, 1.05, 0], small: [0.76, 1.1, 0.0015],
};

/** Moves one corner of the skin. Everything fades out around the eyes, the nose and the mouth. */
function shape(p: THREE.Vector3, face: Face, look: Look): void {
  const [wide, high, up] = EYE_SHAPE[EYES[look.eyes]!];
  for (const e of face.eyes) {
    const out = Math.sign(e.x);
    const [x, y] = [(p.x - e.x) * out, p.y - e.y];
    const w = p.z > e.z ? near(Math.hypot(x / (x < 0 ? 0.028 : 0.036), y / 0.026), 0.42) : 0;
    if (w === 0) continue;
    const turn = up * w;
    const [sx, sy] = [x * (1 + (wide - 1) * w), y * (1 + (high - 1) * w)];
    p.x = e.x + out * (sx * Math.cos(turn) - sy * Math.sin(turn));
    p.y = e.y + sx * Math.sin(turn) + sy * Math.cos(turn);
  }
  const n = face.nose;
  const [nw, stand, down, ahead] = NOSE_SHAPE[NOSES[look.nose]!];
  {
    const y = p.y - n.y;
    // From the nostrils to the bridge between the eyes.
    const w = near(Math.abs(p.x) / 0.030, 0.45) * near(y < 0 ? -y / 0.018 : y / 0.042, 0.35) * (p.z > n.z - 0.045 ? 1 : 0);
    const tip = near(Math.hypot(p.x / 0.024, y / 0.020), 0.2) * (p.z > n.z - 0.045 ? 1 : 0);
    const base = n.z - 0.030;
    p.x *= 1 + (nw - 1) * w;
    if (p.z > base) p.z = base + (p.z - base) * (1 + (stand - 1) * w);
    p.y -= down * tip;
    p.z += ahead * tip;
  }
  const m = face.mouth;
  const [mw, mh, lips] = MOUTH_SHAPE[MOUTHS[look.mouth]!];
  const y = p.y - m.y;
  const w = p.z > m.z - 0.03 ? near(Math.hypot(p.x / 0.048, y / 0.024), 0.5) : 0;
  p.x *= 1 + (mw - 1) * w;
  p.y = m.y + y * (1 + (mh - 1) * w);
  p.z += lips * near(Math.hypot(p.x / 0.03, y / 0.013), 0.3) * (w > 0 ? 1 : 0);
}

/** Directions of the surface, one for all corners in the same place. */
function directions(at: Float32Array, place: Int32Array, corners: THREE.BufferAttribute): Float32Array {
  const sum = new Float32Array(at.length);
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i < corners.count; i += 3) {
    const three = [0, 1, 2].map((k) => corners.getX(i + k)) as [number, number, number];
    a.fromArray(at, three[0] * 3);
    b.fromArray(at, three[1] * 3).sub(a);
    c.fromArray(at, three[2] * 3).sub(a);
    b.cross(c);
    for (const k of three) for (const [j, v] of [b.x, b.y, b.z].entries()) sum[place[k]! * 3 + j]! += v;
  }
  for (let i = 0; i < sum.length; i += 3) a.fromArray(sum, i).normalize().toArray(sum, i);
  return sum;
}

const faces = new Map<string, THREE.BufferGeometry>();

/** The head with the chosen eyes, nose and mouth. Two people with the same face share it. */
export function faceOf(plain: THREE.BufferGeometry, look: Look): THREE.BufferGeometry {
  const face = plain.userData.face as Face | undefined;
  if (!face || look.eyes + look.nose + look.mouth === 0) return plain;
  const key = `${plain.uuid} ${look.eyes} ${look.nose} ${look.mouth}`;
  const known = faces.get(key);
  if (known) return known;
  const [pos, uv, normal, corners] = [plain.getAttribute('position'), plain.getAttribute('uv'), plain.getAttribute('normal'), plain.getIndex()!];
  const n = pos.count;
  const back = face.metres.clone().invert();
  const [before, after] = [new Float32Array(n * 3), new Float32Array(n * 3)];
  const place = new Int32Array(n);
  const same = new Map<string, number>();
  const p = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    p.fromBufferAttribute(pos, i);
    const at = `${p.x} ${p.y} ${p.z}`;
    place[i] = same.get(at) ?? i;
    same.set(at, place[i]!);
    p.applyMatrix4(face.metres).toArray(before, i * 3);
    // The lower left corner of the picture holds the eyeballs and the inside of the mouth: they stay.
    const [u, v] = [uv.getX(i), uv.getY(i)];
    if (!(v > 0.72 || (v > 0.59 && u < 0.17))) shape(p, face, look);
    p.toArray(after, i * 3);
  }
  const [old, now] = [directions(before, place, corners as THREE.BufferAttribute), directions(after, place, corners as THREE.BufferAttribute)];
  const [at, out] = [new Float32Array(n * 3), new Float32Array(n * 3)];
  for (let i = 0; i < n; i++) {
    p.fromArray(after, i * 3).applyMatrix4(back).toArray(at, i * 3);
    const k = place[i]! * 3;
    p.fromBufferAttribute(normal, i);
    // The file's numbers have the same directions as metres, only another size.
    p.x += now[k]! - old[k]!;
    p.y += now[k + 1]! - old[k + 1]!;
    p.z += now[k + 2]! - old[k + 2]!;
    p.normalize().toArray(out, i * 3);
  }
  const made = plain.clone();
  made.setAttribute('position', new THREE.BufferAttribute(at, 3));
  made.setAttribute('normal', new THREE.BufferAttribute(out, 3));
  faces.set(key, made);
  return made;
}
