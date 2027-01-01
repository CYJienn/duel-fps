import * as THREE from 'three';
import type { LightProbeGridWebGL } from 'three/addons/lighting/LightProbeGridWebGL.js';
import { ABOVE, LIGHT } from '../../shared/config.ts';
import type { GameMap } from '../../shared/map.ts';
import type { MapAssets } from './assets.ts';
import { Festive } from './festive.ts';
import { breathe, captureProbes, captureReflections, easeKeyLight, lampLight, lightFrom, LIGHTMAP_SCALE, newKeyLight, sunOf } from './lighting.ts';
import { Marking } from './marking.ts';
import { Mirror } from './mirror.ts';
import { Shafts } from './shafts.ts';
import { age } from './surface.ts';

interface Slant {
  side: THREE.Vector3;
  up: THREE.Vector3;
  /** Towards the light. */
  away: THREE.Vector3;
}
/** The direction of the light for a group, and the two directions of its shadow picture as three.js turns it. */
function slant(x: number, y: number, z: number): Slant {
  const away = new THREE.Vector3(x, y, z).normalize();
  const side = new THREE.Vector3(0, 1, 0).cross(away).normalize();
  return { side, up: new THREE.Vector3().crossVectors(away, side), away };
}
const LAMPS_ABOVE = slant(0.3, 1, 0.2);
const NIGHT = new THREE.Color(0x050607);

/** The finished map. Its shapes come from the same file as the collision, and its light is baked. */
export class World {
  readonly scene = new THREE.Scene();
  probes: LightProbeGridWebGL | null = null;
  /** The painted plant zones. */
  readonly marking = new Marking();
  private model: THREE.Object3D | null = null;
  /** Lights the opponent and throws their shadow. It follows them, so the shadow stays sharp. */
  readonly key = new THREE.DirectionalLight(0xffffff, 1);
  private readonly aim = newKeyLight();
  private readonly now = newKeyLight();
  private placed = false;
  private covered = 0;
  private readonly middle = new THREE.Vector3();
  private slant = LAMPS_ABOVE;
  /** The colour of the sun, on maps that have one. */
  private sun: THREE.Color | null = null;
  /** Boxes that nobody sees. Outdoors they keep the sun off the players, as the real houses do. */
  private blocks: THREE.InstancedMesh | null = null;
  /** Lids over everything that is cut off for the view from above, so that nobody looks into hollow walls. */
  private lids: THREE.InstancedMesh | null = null;

  /** The reflection in the floor. */
  readonly mirror = new Mirror();
  /** Sunbeams in the dust. */
  readonly shafts = new Shafts();

  /** Lanterns and papers for Chinese New Year. */
  readonly festive = new Festive();

  constructor() {
    this.scene.background = NIGHT;
    const { key } = this;
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.normalBias = 0.012;
    key.shadow.bias = -0.0008;
    key.shadow.radius = 3;
    this.cover(1.9);
    this.scene.add(key, key.target, this.marking.group, this.festive.root, this.shafts.root);
  }

  /** Takes the last map out and frees the graphics memory it used. */
  private clear(): void {
    const { model, probes, scene } = this;
    if (!model) return;
    model.removeFromParent();
    const used = new Set<{ dispose(): void }>();
    model.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      used.add(o.geometry as THREE.BufferGeometry).add(o.material as THREE.Material);
      for (const v of Object.values(o.material as object)) if (v instanceof THREE.Texture) used.add(v);
    });
    for (const u of used) u.dispose();
    scene.environment?.dispose();
    scene.environment = null;
    probes?.removeFromParent();
    probes?.dispose();
    this.shafts.clear();
    this.model = this.probes = null;
    if (scene.background instanceof THREE.Texture) scene.background.dispose();
    scene.background = NIGHT;
    this.blocks?.removeFromParent();
    this.blocks?.dispose();
    this.blocks?.geometry.dispose();
    for (const o of this.blocks?.children ?? []) if (o instanceof THREE.Mesh) o.geometry.dispose();
    this.blocks = null;
    this.lids?.removeFromParent();
    this.lids?.dispose();
    this.lids?.geometry.dispose();
    this.lids = null;
  }

  private closeTops(map: GameMap): void {
    const tall = map.solids.filter((s) => s.min[1] < ABOVE.cutM && s.max[1] > ABOVE.cutM && !s.ramp);
    const lids = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x1b2126 }), tall.length);
    const m = new THREE.Matrix4();
    tall.forEach(({ min, max }, i) => {
      lids.setMatrixAt(i, m.makeScale(max[0] - min[0], 1, max[2] - min[2]).setPosition((min[0] + max[0]) / 2, ABOVE.cutM - 0.01, (min[2] + max[2]) / 2));
    });
    lids.visible = lids.frustumCulled = false;
    this.scene.add((this.lids = lids));
  }

  /** For the view from above. The rest is done by the camera: Renderer.cut(). */
  opened(on: boolean): void {
    if (this.lids) this.lids.visible = on;
  }

  /** Sun, sky and the shade of the houses, or nothing of all that indoors. */
  private outdoors(map: GameMap, sky: THREE.Texture | null): void {
    const { scene } = this;
    const sun = sunOf(map);
    this.sun = null;
    this.slant = LAMPS_ABOVE;
    this.placed = false;
    scene.backgroundIntensity = 1;
    if (!sun) return;
    this.sun = new THREE.Color(...(sun.colour as [number, number, number])).multiplyScalar(sun.watts);
    this.slant = slant(...(sun.sun as [number, number, number]));
    if (sky) {
      scene.background = sky;
      scene.backgroundIntensity = sun.sky ?? 1;
    }
    const solid = map.solids.filter((s) => s.mat !== 'floor' && s.mat !== 'edge' && !s.ramp);
    // Only the far sides throw the shadow, so that no wall ever stripes itself.
    const stuff = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, shadowSide: THREE.BackSide });
    const blocks = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), stuff, solid.length);
    const m = new THREE.Matrix4();
    solid.forEach(({ min, max }, i) => {
      blocks.setMatrixAt(i, m.makeScale(max[0] - min[0], max[1] - min[1], max[2] - min[2]).setPosition((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2));
    });
    blocks.castShadow = true;
    blocks.frustumCulled = false;
    scene.add((this.blocks = blocks));
    // Between two pieces of the ground a dot of the sky could shine through.
    const [west, north, east, south] = map.bounds;
    const below = new THREE.Mesh(new THREE.PlaneGeometry(east - west + 4, south - north + 4).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x14161a }));
    below.position.set((west + east) / 2, -0.04, (north + south) / 2);
    below.visible = false;
    blocks.add(below);
  }

  /** How dark a player's shadow is: outdoors the sun is gone completely, and the light of the sky stays. */
  get shade(): number {
    return this.sun ? 1 : LIGHT.shadowStrength;
  }

  /** Puts a map in, then captures bounced light and reflections from it. */
  async build(gl: THREE.WebGLRenderer, map: GameMap, { model, light, sky }: MapAssets): Promise<void> {
    this.clear();
    lightFrom(map);
    this.outdoors(map, sky);
    this.closeTops(map);
    this.model = model.scene;
    // The ground itself is in the way: it is drawn from both sides.
    this.mirror.skip = [this.marking.group];
    this.marking.paint(map);
    const lamps: THREE.Object3D[] = [];
    model.scene.traverse((o) => {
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
      m.lightMap = light[group];
      m.lightMapIntensity = LIGHTMAP_SCALE;
      m.aoMapIntensity = 0.8;
      if (this.sun) m.defines = { ...m.defines, SUN_SHADE: LIGHT.sunShade.toFixed(3) };
      age(gl, map.id, m);
      for (const t of [m.map, m.normalMap, m.roughnessMap]) if (t) t.anisotropy = 8;
      o.receiveShadow = true;
      o.matrixAutoUpdate = false;
      o.updateMatrix();
      if (m.emissive.getHex() !== 0) lamps.push(o);
      else if (group === 'map' ? /^(floor|flags|letters.*)$/.test(m.name) : !/^(rollershutter|steel$|yellow$|galvanised$|box-|door$)/.test(m.name)) this.mirror.skip.push(o);
    });
    this.scene.add(model.scene);
    this.scene.updateMatrixWorld(true);
    // The pictures go to the graphics chip one at a time.
    const pictures = new Set<THREE.Texture>();
    model.scene.traverse((o) => {
      if (o instanceof THREE.Mesh) for (const v of Object.values(o.material as object)) if (v instanceof THREE.Texture) pictures.add(v);
    });
    for (const t of pictures) {
      gl.initTexture(t);
      await breathe();
    }
    this.scene.environment = captureReflections(gl, this.scene, map.reflections);
    await breathe();
    this.probes = await captureProbes(gl, this.scene, map, lamps);
    // After the samples of the light, or it would count twice.
    this.shafts.show(map);
    // In the picture of the reflections it would stand for the whole world.
    for (const o of this.blocks?.children ?? []) o.visible = true;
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

  /** One light for everybody near the camera: from above, as bright as the lamps are where they stand. */
  lightAll(group: readonly { x: number; y: number; z: number; alive: boolean }[], eye: { x: number; y: number; z: number }, seconds: number): void {
    const { key, now, aim, sun } = this;
    this.cover(LIGHT.groupM);
    const colour = new THREE.Color(0, 0, 0);
    // With moving shadows the sun is the same for everybody, and the houses decide who gets it.
    const exact = sun !== null && key.shadow.intensity > 0;
    let n = 0;
    for (const p of group) {
      if (!p.alive || Math.hypot(p.x - eye.x, p.z - eye.z) > LIGHT.groupM) continue;
      colour.add(lampLight(p.x, p.y + 1.3, p.z, aim).colour);
      n++;
    }
    if (exact) now.colour.copy(sun);
    else if (n > 0) now.colour.lerp(colour.multiplyScalar(1 / n), this.placed ? 1 - Math.exp(-seconds / 0.5) : 1);
    this.placed = true;
    // It moves with the camera in whole dots of the shadow picture, or every shadow would crawl.
    const dot = (2 * LIGHT.groupM) / key.shadow.mapSize.x;
    const { side, up, away } = this.slant;
    const middle = this.middle.set(eye.x, 0, eye.z);
    const [a, b] = [Math.round(middle.dot(side) / dot) * dot, Math.round(middle.dot(up) / dot) * dot];
    key.target.position.copy(side).multiplyScalar(a).addScaledVector(up, b).addScaledVector(away, middle.dot(away));
    key.position.copy(key.target.position).addScaledVector(away, LIGHT.groupM * 1.6);
    key.color.copy(now.colour);
    key.intensity = 1;
    key.updateMatrixWorld();
    key.target.updateMatrixWorld();
  }

  /** Points the player light at the opponent from the nearest lamps. */
  light(at: { x: number; y: number; z: number; alive: boolean } | null, eye: { x: number; y: number; z: number }, seconds: number): void {
    const { key } = this;
    if (this.sun) return this.lightAll(at ? [at] : [], eye, seconds);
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
