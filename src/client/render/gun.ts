import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { Slot } from '../../shared/config.ts';
import { between } from './reload.ts';

export type Grip = 'grip-right' | 'grip-left' | 'grip-mag' | 'grip-bolt';
export type Point = 'muzzle' | 'port' | Grip;
const NAMES = ['rifle', 'pistol'] as const;
/** How far the bolt or slide opens, how far the magazine moves back for each metre down, and how far it rocks forward first. */
const MOVES = [{ bolt: 0.085, back: 0.05, rock: 0.42 }, { bolt: 0.036, back: 0.36, rock: 0 }] as const;

const SIDEWAYS = new THREE.Vector3(1, 0, 0);

/** One gun with its moving parts and the named points that hands, flashes and shells use. */
export class Gun {
  readonly root: THREE.Group;
  readonly mag: THREE.Object3D;
  /** The part that jumps back with every shot. */
  readonly bolt: THREE.Object3D;
  readonly slot: Slot;
  private readonly points = new Map<Point, THREE.Vector3>();
  private readonly magHome: THREE.Vector3;
  private readonly boltHome: THREE.Vector3;

  constructor(file: GLTF, slot: Slot) {
    this.slot = slot;
    const name = NAMES[slot];
    this.root = file.scene.clone(true);
    const part = (id: string): THREE.Object3D => {
      const o = this.root.getObjectByName(`${name}-${id}`);
      if (!o) throw new Error(`The ${name} file has no part called ${id}`);
      return o;
    };
    this.mag = part('mag');
    this.bolt = part(slot === 0 ? 'bolt' : 'slide');
    this.magHome = this.mag.position.clone();
    this.boltHome = this.bolt.position.clone();
    this.root.updateMatrixWorld(true);
    for (const id of ['muzzle', 'port', 'grip-right', 'grip-left', 'grip-mag', 'grip-bolt'] as const) {
      this.points.set(id, part(id).getWorldPosition(new THREE.Vector3()));
    }
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh) o.castShadow = true;
    });
  }

  /** In gun space: x right, y up, -z forward. */
  point(id: Point): THREE.Vector3 {
    return this.points.get(id)!;
  }

  /** back is 0 for closed, 1 for fully open. */
  setBolt(back: number): void {
    this.bolt.position.copy(this.boltHome);
    this.bolt.position.z += this.travel(back);
  }

  travel(back: number): number {
    return back * MOVES[this.slot].bolt;
  }

  setMag(down: number, visible: boolean): void {
    this.mag.visible = visible;
    this.mag.position.copy(this.magHome);
    this.mag.position.y -= down;
    this.mag.position.z += down * MOVES[this.slot].back;
    this.mag.rotation.x = this.rock(down);
  }

  /** How far a hand on the magazine has moved when the magazine is this far down. */
  magShift(down: number, out: THREE.Vector3): THREE.Vector3 {
    const grip = this.point('grip-mag');
    out.copy(grip).sub(this.magHome).applyAxisAngle(SIDEWAYS, this.rock(down)).add(this.magHome).sub(grip);
    out.x -= 0.02 * between(down, 0, 0.1);
    out.y -= down;
    out.z += down * MOVES[this.slot].back;
    return out;
  }

  private rock(down: number): number {
    return MOVES[this.slot].rock * between(down, 0, 0.09);
  }
}
