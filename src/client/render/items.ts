import * as THREE from 'three';
import { HEAVY, PRIMARIES, type Slot } from '../../shared/config.ts';
import type { Item } from '../../shared/protocol.ts';
import { Gun, type GunFiles } from './gun.ts';

/** The guns that lie on the floor. */
export class FloorGuns {
  readonly root = new THREE.Group();
  private files: GunFiles | null = null;
  /** Every gun that has been made, by kind. They are used again. */
  private readonly made = new Map<Slot, THREE.Object3D[]>();
  private last: readonly Item[] = [];

  /** One of each is made now, so that its materials are ready before the first one is dropped. */
  setModels(files: GunFiles): void {
    this.files = files;
    for (const slot of PRIMARIES) this.make(slot);
  }

  /** For the warm-up. */
  warm(on: boolean): void {
    for (const all of this.made.values()) for (const g of all) g.visible = on;
    this.last = [];
  }

  show(items: readonly Item[]): void {
    // The list is a new one whenever something has changed.
    if (items === this.last || !this.files) return;
    this.last = items;
    const used = new Map<Slot, number>();
    for (const all of this.made.values()) for (const g of all) g.visible = false;
    for (const { id, gun, x, y, z } of items) {
      const n = used.get(gun) ?? 0;
      used.set(gun, n + 1);
      const g = this.made.get(gun)?.[n] ?? this.make(gun);
      g.visible = true;
      g.position.set(x, y + (gun === HEAVY ? 0.05 : 0.026), z);
      // On its side, in a direction of its own.
      g.rotation.set(0, id * 2.4, Math.PI / 2, 'YXZ');
    }
  }

  private make(slot: Slot): THREE.Object3D {
    const { root } = new Gun(this.files!, slot, false);
    root.visible = false;
    this.root.add(root);
    this.made.set(slot, [...(this.made.get(slot) ?? []), root]);
    return root;
  }
}
