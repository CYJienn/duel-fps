import * as THREE from 'three';
import type { Bomb } from '../../shared/bomb.ts';

const RED = new THREE.Color(14, 0.7, 0.4);
const GREEN = new THREE.Color(0.7, 9, 1.6);
const OFF = new THREE.Color(0.05, 0.02, 0.02);

/** Our own drawing of an explosive charge: two wrapped blocks, a control box with a lamp, and wires. */
export class BombModel {
  readonly root = new THREE.Group();
  private readonly lamp: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  private blink = 0;

  constructor() {
    const stuff = (color: number, roughness: number, metalness = 0): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color, roughness, metalness });
    const [wrap, tape, box, screen] = [stuff(0x6b6248, 0.75), stuff(0x23262a, 0.55), stuff(0x2c3135, 0.45, 0.3), stuff(0x0b1210, 0.2)];
    const add = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number): THREE.Mesh => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      mesh.position.set(x, y, z);
      mesh.castShadow = mesh.receiveShadow = true;
      this.root.add(mesh);
      return mesh;
    };
    for (const x of [-0.105, 0, 0.105]) add(0.098, 0.085, 0.24, wrap, x, 0.0425, 0);
    for (const z of [-0.07, 0.07]) add(0.322, 0.09, 0.034, tape, 0, 0.0425, z);
    add(0.15, 0.036, 0.105, box, 0, 0.103, 0);
    add(0.082, 0.004, 0.034, screen, -0.018, 0.122, -0.022);
    for (let i = 0; i < 6; i++) add(0.013, 0.005, 0.011, tape, -0.044 + (i % 3) * 0.02, 0.123, 0.012 + Math.floor(i / 3) * 0.017);
    for (const [side, color] of [[-1, 0x8f2a20], [1, 0x2a4f7a]] as const) {
      const path = new THREE.CatmullRomCurve3([[0.07, 0.105, 0.02], [0.1, 0.13, 0.04], [0.125, 0.1, 0.075], [0.12, 0.07, 0.11]].map(([x, y, z]) => new THREE.Vector3(x! * side, y, z)));
      this.root.add(new THREE.Mesh(new THREE.TubeGeometry(path, 14, 0.0035, 6), stuff(color, 0.6)));
    }
    this.lamp = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 10, 8), new THREE.MeshBasicMaterial({ color: OFF }));
    this.lamp.position.set(0.055, 0.125, -0.022);
    this.root.add(this.lamp);
    this.root.visible = false;
  }

  /** The lamp lights up with every beep. */
  beep(): void {
    this.blink = 0.12;
  }

  /** back: the back of whoever carries it, when we see them. */
  update(bomb: Bomb | null, back: THREE.Object3D | null, seconds: number): void {
    this.blink -= seconds;
    const { root } = this;
    const carried = bomb?.state === 'carried';
    root.visible = bomb !== null && bomb.state !== 'exploded' && (!carried || back !== null);
    if (!root.visible) return;
    this.lamp.material.color.copy(bomb!.state === 'defused' ? GREEN : this.blink > 0 ? RED : OFF);
    if (carried) {
      // On the pack, lamp outwards.
      back!.updateWorldMatrix(true, false);
      back!.getWorldPosition(root.position);
      back!.getWorldQuaternion(root.quaternion);
      return;
    }
    root.position.set(bomb!.x, bomb!.y, bomb!.z);
    root.quaternion.setFromAxisAngle(UP, (bomb!.x * 7.3 + bomb!.z * 3.1) % (2 * Math.PI));
  }
}
const UP = new THREE.Vector3(0, 1, 0);
