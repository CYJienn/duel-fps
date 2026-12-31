import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { FLASHBANG, GRENADE, HEAVY, isThrown, KNIFE, PISTOL, RIFLE, SNIPER, type Slot } from '../../shared/config.ts';
import { nadeMesh } from './nade.ts';
import { between } from './reload.ts';
import { sightGlass } from './sight.ts';
import type { Look } from '../../shared/look.ts';
import type { Wardrobe } from './wardrobe.ts';

export type Grip = 'grip-right' | 'grip-left' | 'grip-mag' | 'grip-bolt';
/** eye: the middle of the sight, which comes in front of the eye when aiming. The muzzle of the knife is its tip. */
export type Point = 'muzzle' | 'port' | 'eye' | Grip;
const NAMES = ['rifle', 'pistol', 'knife', 'sniper', 'heavy', 'grenade', 'flash'] as const;
/** How far the bolt or slide opens, how far the magazine moves back for each metre down, and how far it rocks forward first. */
const MOVES = [
  { bolt: 0.085, back: 0.05, rock: 0.42 }, { bolt: 0.036, back: 0.36, rock: 0 }, { bolt: 0, back: 0, rock: 0 }, { bolt: 0.07, back: 0.02, rock: 0.12 }, { bolt: 0.05, back: 0.02, rock: 0 },
  { bolt: 0, back: 0, rock: 0 }, { bolt: 0, back: 0, rock: 0 },
] as const;
const GRIPS = ['muzzle', 'port', 'grip-right', 'grip-left', 'grip-mag', 'grip-bolt'] as const;
/** The line over both iron sights of the pistol. The rifle has a red dot sight instead. */
const PISTOL_EYE = new THREE.Vector3(0, 0.0325, 0.045);

const SIDEWAYS = new THREE.Vector3(1, 0, 0);

export interface GunFiles {
  rifle: GLTF;
  pistol: GLTF;
  /** The knife and the red dot sight. */
  gear: GLTF;
  /** The sniper and the machine gun. */
  arms: GLTF;
}
export type Guns = readonly [Gun, Gun, Gun, Gun, Gun, Gun, Gun];
/** One of each. Only our own sight shows the dot, because it is always drawn in the middle of the picture. */
export const makeGuns = (files: GunFiles, own: boolean): Guns => {
  const make = (slot: Slot): Gun => new Gun(files, slot, own);
  return [make(RIFLE), make(PISTOL), make(KNIFE), make(SNIPER), make(HEAVY), make(GRENADE), make(FLASHBANG)];
};

/** The colour that the player has chosen for all guns. */
export const paintGun = (gun: Gun, wardrobe: Wardrobe, look: Look): void => gun.root.traverse((o) => {
  if (o instanceof THREE.Mesh) o.material = Array.isArray(o.material) ? o.material : wardrobe.material(o.material, null, look);
});

/** One weapon with its moving parts and the named points that hands, flashes and shells use. */
export class Gun {
  readonly root: THREE.Group;
  /** The knife and what is thrown have neither of these two: they are empty then. */
  readonly mag: THREE.Object3D;
  /** The part that jumps back with every shot. */
  readonly bolt: THREE.Object3D;
  readonly slot: Slot;
  private readonly points = new Map<Point, THREE.Vector3>();
  private readonly magHome: THREE.Vector3;
  private readonly boltHome: THREE.Vector3;

  constructor({ rifle, pistol, gear, arms }: GunFiles, slot: Slot, own: boolean) {
    this.slot = slot;
    if (isThrown(slot)) {
      this.root = new THREE.Group();
      this.root.add(nadeMesh(slot));
      this.mag = new THREE.Object3D();
      this.bolt = new THREE.Object3D();
      this.magHome = new THREE.Vector3();
      this.boltHome = new THREE.Vector3();
      for (const id of [...GRIPS, 'eye'] as const) this.points.set(id, new THREE.Vector3());
      return;
    }
    const name = NAMES[slot];
    const extra = (slot === SNIPER || slot === HEAVY ? arms : gear).scene.clone(true);
    extra.updateMatrixWorld(true);
    const find = (from: THREE.Object3D, id: string): THREE.Object3D => {
      const o = from.getObjectByName(id);
      if (!o) throw new Error(`The ${name} file has no part called ${id}`);
      return o;
    };
    const place = (from: THREE.Object3D, id: string): THREE.Vector3 => find(from, id).getWorldPosition(new THREE.Vector3());
    if (slot === SNIPER || slot === HEAVY) {
      this.root = new THREE.Group();
      this.mag = find(extra, `${name}-mag`);
      this.bolt = find(extra, `${name}-bolt`);
      for (const id of [...GRIPS, 'eye'] as const) this.points.set(id, place(extra, `${name}-${id}`));
      this.root.add(find(extra, `${name}-body`), this.mag, this.bolt);
    } else if (slot !== KNIFE) {
      this.root = (slot === 0 ? rifle : pistol).scene.clone(true);
      this.mag = find(this.root, `${name}-mag`);
      this.bolt = find(this.root, `${name}-${slot === 0 ? 'bolt' : 'slide'}`);
      this.root.updateMatrixWorld(true);
      for (const id of GRIPS) this.points.set(id, place(this.root, `${name}-${id}`));
      this.points.set('eye', slot === 0 ? place(extra, 'sight-eye') : PISTOL_EYE);
      if (slot === 0) this.root.add(find(extra, 'sight-body'));
    } else {
      this.root = new THREE.Group();
      this.root.add(find(extra, 'knife-body'));
      this.mag = new THREE.Object3D();
      this.bolt = new THREE.Object3D();
      const [tip, grip] = [place(extra, 'knife-tip'), place(extra, 'knife-grip-right')];
      for (const id of ['muzzle', 'port', 'eye'] as const) this.points.set(id, tip);
      for (const id of ['grip-right', 'grip-left', 'grip-mag', 'grip-bolt'] as const) this.points.set(id, grip);
    }
    this.magHome = this.mag.position.clone();
    this.boltHome = this.bolt.position.clone();
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh) o.castShadow = true;
    });
    if (slot === 0) {
      const glass = sightGlass(own);
      glass.position.copy(this.point('eye'));
      this.root.add(glass);
    }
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
