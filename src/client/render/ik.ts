import * as THREE from 'three';

const a = new THREE.Vector3();
const b = new THREE.Vector3();
const c = new THREE.Vector3();
const d = new THREE.Vector3();
const side = new THREE.Vector3();
const n = new THREE.Vector3();
const y = new THREE.Vector3();
const joint = new THREE.Vector3();
const basis = new THREE.Matrix4();
const q = new THREE.Quaternion();
const pq = new THREE.Quaternion();

/** Turns a bone so that it points as asked in the world, whatever its parents do. */
export function setWorldRotation(bone: THREE.Object3D, rotation: THREE.Quaternion): void {
  bone.parent!.getWorldQuaternion(pq);
  bone.quaternion.copy(pq.invert().multiply(rotation));
  bone.updateWorldMatrix(false, true);
}

/** World rotation from the directions of a bone's own x and z axes. */
export function axes(x: THREE.Vector3, z: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion {
  y.crossVectors(z, x).normalize();
  n.crossVectors(x, y).normalize();
  return out.setFromRotationMatrix(basis.makeBasis(x, y, n));
}

/** An arm or a leg: two bones that bend in one plane. In this skeleton bones run along their x axis and bend about z. */
export class Limb {
  private readonly sign: number;
  private readonly first: number;
  private readonly second: number;
  readonly upper: THREE.Object3D;
  readonly lower: THREE.Object3D;
  readonly end: THREE.Object3D;

  /** pole is where the elbow or knee points while the skeleton is still in its first pose. */
  constructor(upper: THREE.Object3D, lower: THREE.Object3D, end: THREE.Object3D, pole: THREE.Vector3) {
    this.upper = upper;
    this.lower = lower;
    this.end = end;
    upper.getWorldPosition(a);
    lower.getWorldPosition(b);
    end.getWorldPosition(c);
    this.first = a.distanceTo(b);
    this.second = b.distanceTo(c);
    d.subVectors(c, a).normalize();
    n.crossVectors(d, pole);
    side.set(0, 0, 1).applyQuaternion(upper.getWorldQuaternion(q));
    this.sign = Math.sign(side.dot(n)) || 1;
  }

  /** Reaches for a point in the world. The elbow or knee points towards pole. */
  reach(target: THREE.Vector3, pole: THREE.Vector3): void {
    this.upper.getWorldPosition(a);
    d.subVectors(target, a);
    const { first, second } = this;
    const far = Math.min(Math.max(d.length(), Math.abs(first - second) + 0.01), (first + second) * 0.999);
    d.normalize();
    side.copy(pole).addScaledVector(d, -pole.dot(d)).normalize();
    const along = (first * first + far * far - second * second) / (2 * far);
    const out = Math.sqrt(Math.max(0, first * first - along * along));
    joint.copy(a).addScaledVector(d, along).addScaledVector(side, out);
    const bend = new THREE.Vector3().crossVectors(d, side).multiplyScalar(this.sign);
    setWorldRotation(this.upper, axes(b.subVectors(joint, a).normalize(), bend, q));
    c.copy(a).addScaledVector(d, far);
    setWorldRotation(this.lower, axes(b.subVectors(c, joint).normalize(), bend, q));
  }
}

/** Curls the fingers of one hand. Each number is a bend in radians: the three joints share it. */
export function curlFingers(bones: ReadonlyMap<string, THREE.Bone>, hand: 'L' | 'R', bend: readonly [number, number, number, number], thumb: readonly [number, number, number]): void {
  for (let f = 1; f <= 4; f++) {
    ['', '1', '2'].forEach((joint_, i) => {
      const bone = bones.get(`${hand}_Finger${f}${joint_}`);
      if (!bone) return;
      bone.quaternion.copy(bone.userData.rest as THREE.Quaternion);
      bone.rotateZ(bend[f - 1]! * [0.85, 1.15, 0.8][i]!);
    });
  }
  const base = bones.get(`${hand}_Finger0`);
  if (base) {
    base.quaternion.copy(base.userData.rest as THREE.Quaternion);
    base.rotateX(thumb[0]).rotateY(thumb[1]).rotateZ(thumb[2]);
  }
  for (const j of ['1', '2']) {
    const bone = bones.get(`${hand}_Finger0${j}`);
    if (!bone) continue;
    bone.quaternion.copy(bone.userData.rest as THREE.Quaternion);
    bone.rotateZ(thumb[2] * 0.6);
  }
}

/** Bones by their short name, for example "R_Forearm", with their first pose remembered. */
export function readBones(root: THREE.Object3D): Map<string, THREE.Bone> {
  const out = new Map<string, THREE.Bone>();
  root.traverse((o) => {
    if (!(o instanceof THREE.Bone)) return;
    o.userData.rest = o.quaternion.clone();
    o.userData.restPosition = o.position.clone();
    out.set(o.name.replace(/^Bip01_/, ''), o);
  });
  return out;
}
