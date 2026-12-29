import * as THREE from 'three';
import type { LightProbeGridWebGL } from 'three/addons/lighting/LightProbeGridWebGL.js';
import { LIGHT } from '../../shared/config.ts';
import type { Assets } from './assets.ts';
import { breathe, captureProbes, captureReflections, easeKeyLight, lampLight, LIGHTMAP_SCALE, newKeyLight } from './lighting.ts';

/** The finished map. Its shapes come from the same file as the collision, and its light is baked. */
export class World {
  readonly scene = new THREE.Scene();
  probes: LightProbeGridWebGL | null = null;
  /** Lights the opponent and throws their shadow. It follows them, so the shadow stays sharp. */
  readonly key = new THREE.DirectionalLight(0xffffff, 1);
  private readonly aim = newKeyLight();
  private readonly now = newKeyLight();
  private placed = false;
  private covered = 0;

  constructor() {
    this.scene.background = new THREE.Color(0x050607);
    const { key } = this;
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.normalBias = 0.012;
    key.shadow.bias = -0.0008;
    key.shadow.radius = 3;
    key.shadow.intensity = LIGHT.shadowStrength;
    this.cover(1.9);
    this.scene.add(key, key.target);
  }

  /** Puts the map in, then captures bounced light and reflections from it. */
  async build(gl: THREE.WebGLRenderer, assets: Assets): Promise<void> {
    const lamps: THREE.Object3D[] = [];
    assets.map.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      // Both groups use some of the same materials, but each has its own picture of baked light.
      let group: 'map' | 'props' | null = null;
      for (let up: THREE.Object3D | null = o; up && !group; up = up.parent) if (up.name === 'map' || up.name === 'props') group = up.name;
      if (!group) return;
      if ((o.material as THREE.Material).name === 'joint') {
        // Cuts in the floor are too thin for a light texture of their own: they darken the lit floor below.
        o.material = new THREE.MeshBasicMaterial({ color: 0x8c8c8c, blending: THREE.MultiplyBlending, transparent: true, premultipliedAlpha: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
        return;
      }
      const m = (o.material as THREE.MeshStandardMaterial).clone();
      o.material = m;
      m.lightMap = assets.light[group];
      m.lightMapIntensity = LIGHTMAP_SCALE;
      m.aoMapIntensity = 0.8;
      for (const t of [m.map, m.normalMap, m.roughnessMap]) if (t) t.anisotropy = 8;
      o.receiveShadow = true;
      o.matrixAutoUpdate = false;
      o.updateMatrix();
      if (m.emissive.getHex() !== 0) lamps.push(o);
    });
    this.scene.add(assets.map.scene);
    this.scene.updateMatrixWorld(true);
    // The pictures go to the graphics chip one at a time.
    const pictures = new Set<THREE.Texture>();
    assets.map.scene.traverse((o) => {
      if (o instanceof THREE.Mesh) for (const v of Object.values(o.material as object)) if (v instanceof THREE.Texture) pictures.add(v);
    });
    for (const t of pictures) {
      gl.initTexture(t);
      await breathe();
    }
    this.scene.environment = captureReflections(gl, this.scene);
    await breathe();
    this.probes = await captureProbes(gl, this.scene, lamps);
  }

  /** The shadow picture covers this many metres to each side. */
  private cover(m: number): void {
    if (this.covered === m) return;
    this.covered = m;
    const { shadow } = this.key;
    Object.assign(shadow.camera, { left: -m, right: m, top: m, bottom: -m, near: 0.1, far: m < 5 ? 9 : 4 * m });
    shadow.camera.updateProjectionMatrix();
    // One dot of a larger picture is wider, so a surface needs more distance from its own shadow.
    shadow.normalBias = m < 5 ? 0.012 : 0.05;
    this.placed = false;
  }

  /** One light for a whole group: from above, as bright as the lamps are where they stand. */
  lightAll(group: readonly { x: number; y: number; z: number; alive: boolean }[], seconds: number): void {
    const { key, now, aim } = this;
    this.cover(LIGHT.groupM);
    const colour = new THREE.Color(0, 0, 0);
    let n = 0;
    for (const p of group) {
      if (!p.alive) continue;
      colour.add(lampLight(p.x, p.y + 1.3, p.z, aim).colour);
      n++;
    }
    if (n > 0) now.colour.lerp(colour.multiplyScalar(1 / n), this.placed ? 1 - Math.exp(-seconds / 0.5) : 1);
    this.placed = true;
    // It hangs over the middle of the map and never moves, or every shadow would crawl.
    key.target.position.set(0, 0, 0);
    key.position.set(0.3, 1, 0.2).normalize().multiplyScalar(LIGHT.groupM * 1.6);
    key.color.copy(now.colour);
    key.intensity = 1;
    key.updateMatrixWorld();
    key.target.updateMatrixWorld();
  }

  /** Points the player light at the opponent from the nearest lamps. */
  light(at: { x: number; y: number; z: number } | null, seconds: number): void {
    const { key } = this;
    this.cover(1.9);
    if (!at) {
      key.intensity = 0;
      this.placed = false;
      return;
    }
    lampLight(at.x, at.y + 1.3, at.z, this.aim);
    easeKeyLight(this.now, this.aim, this.placed ? seconds : 1e3);
    this.placed = true;
    // A light from exactly the side would throw a shadow longer than its map.
    const up = Math.max(0.55, this.now.dir.y);
    key.target.position.set(at.x, at.y + 0.9, at.z);
    key.position.set(this.now.dir.x, up, this.now.dir.z).normalize().multiplyScalar(4).add(key.target.position);
    key.color.copy(this.now.colour);
    key.intensity = 1;
    key.updateMatrixWorld();
    key.target.updateMatrixWorld();
  }
}
