import * as THREE from 'three';
import { trace } from '../../shared/collision.ts';
import { FX } from '../../shared/config.ts';
import { HOME, type GameMap, type Vec3 } from '../../shared/map.ts';
import { clamp, lerp } from '../../shared/math.ts';
import { surfaceOf, type Surface } from '../../shared/sounds.ts';
import { Blasts } from './blast.ts';
import { lampLight, newKeyLight } from './lighting.ts';

type Pixel = (x: number, y: number) => readonly [number, number, number, number];

/** A picture drawn by a formula. x and y run from -1 to 1. */
function picture(size: number, colour: boolean, at: Pixel): THREE.Texture {
  const data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const p = at((i + 0.5) / size * 2 - 1, (j + 0.5) / size * 2 - 1);
      for (let k = 0; k < 4; k++) data[(j * size + i) * 4 + k] = Math.round(clamp(p[k]!, 0, 1) * 255);
    }
  }
  const t = new THREE.DataTexture(data, size, size);
  t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

const hash = (x: number, y: number, seed: number): number => {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
  return n - Math.floor(n);
};
const smooth = (t: number): number => t * t * (3 - 2 * t);
/** Soft noise from 0 to 1. */
function noise(x: number, y: number, seed: number): number {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [smooth(x - i), smooth(y - j)];
  return lerp(lerp(hash(i, j, seed), hash(i + 1, j, seed), u), lerp(hash(i, j + 1, seed), hash(i + 1, j + 1, seed), u), v);
}
const clouds = (x: number, y: number, seed: number): number =>
  noise(x, y, seed) * 0.55 + noise(x * 2.1, y * 2.1, seed + 1) * 0.3 + noise(x * 4.3, y * 4.3, seed + 2) * 0.15;

/** Burning gas: a white core and a few uneven tongues that turn orange and red as they thin out. */
export const flashTexture = (): THREE.Texture => picture(256, true, (x, y) => {
  const r = Math.hypot(x, y);
  const angle = Math.atan2(y, x);
  const [cx, cy] = [Math.cos(angle), Math.sin(angle)];
  // Noise along the circle decides how far each tongue reaches.
  const reach = 0.22 + 0.62 * smooth(clamp((noise(cx * 2.6 + 9, cy * 2.6 + 9, 3) - 0.34) * 2.4, 0, 1));
  const ragged = 0.75 + 0.5 * clouds(x * 7, y * 7, 11);
  const heat = 1.25 * Math.exp(-((r / 0.17) ** 2)) + 0.85 * Math.exp(-((r / (reach * ragged * 0.62)) ** 2)) + 0.10 * Math.exp(-((r / 0.5) ** 2));
  const fade = clamp((1 - r) * 4, 0, 1);
  const h = heat * fade;
  return [clamp(h * 1.5, 0, 1), clamp(h * 1.02 - 0.07, 0, 1), clamp(h * 0.85 - 0.30, 0, 1), clamp(h * 1.3, 0, 1)];
});

const smokeTexture = (): THREE.Texture => picture(128, false, (x, y) => {
  const r = Math.hypot(x, y);
  const body = clamp(1 - r, 0, 1) ** 1.3;
  return [1, 1, 1, clamp(body * (clouds(x * 2.4 + 5, y * 2.4 + 5, 21) * 2.4 - 0.45), 0, 1)];
});

/**
 * Bullet marks. Half grey leaves the wall as it is, darker darkens it and lighter brightens it,
 * so a mark takes the light of the place it is in without any lamp of its own.
 */
const HOLES: Record<Surface, { size: number; at: (r: number, x: number, y: number) => number }> = {
  // A small hole in a pale, chipped crater.
  stone: { size: 0.15, at: (r, x, y) => {
    const edge = 0.50 + 0.30 * clouds(x * 3 + 7, y * 3 + 7, 31);
    if (r < 0.16) return 0.06;
    if (r < edge) return 0.62 - 0.30 * (1 - (r - 0.16) / (edge - 0.16)) + 0.22 * (clouds(x * 9, y * 9, 33) - 0.5);
    return 0.5 - 0.10 * clamp(1 - (r - edge) / 0.3, 0, 1) * clouds(x * 5, y * 5, 34);
  } },
  // Torn along the grain.
  wood: { size: 0.15, at: (r, x, y) => {
    const torn = Math.hypot(x * 1.8, y * 0.8) + 0.25 * (noise(x * 14, y * 2, 41) - 0.5);
    if (r < 0.13) return 0.05;
    return torn < 0.5 ? 0.86 - 0.34 * noise(x * 16, y * 3, 42) : 0.5;
  } },
  // A clean hole with the paint gone around it.
  metal: { size: 0.075, at: (r, x, y) => {
    if (r < 0.26) return 0.03;
    const edge = 0.50 + 0.12 * noise(x * 4 + 3, y * 4 + 3, 51);
    return r < edge ? 0.74 - 0.5 * Math.abs(r - 0.34) : 0.5 - 0.12 * clamp(1 - (r - edge) / 0.3, 0, 1);
  } },
};

/** Soot: black in the middle, with rays where more of it was blown away. */
const SCORCH = { size: 1, at: (r: number, x: number, y: number): number => {
  const a = Math.atan2(y, x);
  const [cx, cy] = [Math.cos(a), Math.sin(a)];
  const reach = 0.34 + 0.5 * noise(cx * 3.1 + 5, cy * 3.1 + 5, 61) * noise(cx * 9 + 9, cy * 9 + 9, 62) + 0.12 * noise(cx * 17 + 20, cy * 17 + 20, 63);
  const soot = clamp(1 - r / (reach * 1.25), 0, 1) ** 0.75 * (0.62 + 0.6 * clouds(x * 6 + 3, y * 6 + 3, 64));
  return 0.5 - 0.44 * clamp(soot, 0, 1);
} };

interface Puff {
  sprite: THREE.Sprite;
  age: number;
  life: number;
  size: number;
  opacity: number;
  vx: number;
  vy: number;
  vz: number;
}

interface Tracer {
  mesh: THREE.Mesh;
  from: THREE.Vector3;
  dir: THREE.Vector3;
  length: number;
  at: number;
}

/** Small solid things that fly and fall: shell cases, chips and sparks. One draw call for each kind. */
class Flying {
  readonly mesh: THREE.InstancedMesh;
  private readonly items: { p: THREE.Vector3; v: THREE.Vector3; turn: THREE.Euler; age: number; life: number; floor: number; size: number }[] = [];
  private next = 0;
  private live = false;
  private readonly bounce: number;
  private readonly streaks: boolean;

  /** streaks point where they fly, like sparks. Other things tumble. */
  constructor(count: number, geometry: THREE.BufferGeometry, material: THREE.Material, bounce: number, streaks = false) {
    this.mesh = new THREE.InstancedMesh(geometry, material, count);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.bounce = bounce;
    this.streaks = streaks;
    for (let i = 0; i < count; i++) {
      this.items.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), turn: new THREE.Euler(), age: 1, life: 0, floor: 0, size: 1 });
      this.mesh.setMatrixAt(i, m.makeScale(0, 0, 0));
      this.mesh.setColorAt(i, new THREE.Color(1, 1, 1));
    }
    this.mesh.visible = false;
  }

  throw(p: THREE.Vector3, v: THREE.Vector3, life: number, floor: number, size: number, colour?: THREE.Color): void {
    const i = this.next++ % this.items.length;
    const o = this.items[i]!;
    o.p.copy(p);
    o.v.copy(v);
    o.turn.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    Object.assign(o, { age: 0, life, floor, size });
    if (colour) {
      this.mesh.setColorAt(i, colour);
      this.mesh.instanceColor!.needsUpdate = true;
    }
    this.live = this.mesh.visible = true;
  }

  update(dt: number): void {
    if (!this.live) return;
    this.live = false;
    this.items.forEach((o, i) => {
      if (o.age >= o.life) return;
      o.age += dt;
      this.live = true;
      if (o.p.y <= o.floor && o.v.y <= 0) {
        o.v.set(o.v.x * 0.55, o.v.y < -0.5 ? -o.v.y * this.bounce : 0, o.v.z * 0.55);
        o.p.y = o.floor;
        if (o.v.y === 0) o.turn.set(Math.PI / 2, o.turn.y, 0);
      } else {
        o.v.y -= 9.8 * dt;
        o.turn.x += 17 * dt;
        o.turn.z += 11 * dt;
      }
      o.p.addScaledVector(o.v, dt);
      const size = o.age >= o.life ? 0 : o.size * Math.min(1, (o.life - o.age) / (o.life * 0.25));
      if (this.streaks) q.setFromUnitVectors(FORWARD, dir.copy(o.v).normalize());
      else q.setFromEuler(o.turn);
      this.mesh.setMatrixAt(i, m.compose(o.p, q, scale.setScalar(size)));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.visible = this.live;
  }
}

const m = new THREE.Matrix4();
const q = new THREE.Quaternion();
const scale = new THREE.Vector3();
const dir = new THREE.Vector3();
const FORWARD = new THREE.Vector3(0, 0, 1);
/** Light reflected by a white surface at a place: smoke and chips have no lighting of their own. */
const local = newKeyLight();
function brightness(p: THREE.Vector3, out: THREE.Color): THREE.Color {
  lampLight(p.x, p.y, p.z, local);
  return out.copy(local.colour).multiplyScalar(0.6 / Math.PI).addScalar(FX.smokeAmbient);
}

/** A rifle case: body, shoulder and neck. */
function caseGeometry(): THREE.BufferGeometry {
  const line = [[0, 0], [0.0045, 0], [0.0048, 0.001], [0.0036, 0.002], [0.0048, 0.003], [0.0045, 0.026], [0.0030, 0.030], [0.0030, 0.036], [0.0025, 0.036]];
  const g = new THREE.LatheGeometry(line.map(([x, y]) => new THREE.Vector2(x, y)), 10);
  g.translate(0, -0.018, 0);
  return g;
}

/** Everything is created once and reused, so firing never allocates or compiles anything. */
export class Effects {
  readonly group = new THREE.Group();
  private readonly decals: Record<Surface, { mesh: THREE.InstancedMesh; next: number }>;
  private readonly puffs: Puff[] = [];
  private nextPuff = 0;
  private readonly tracers: Tracer[] = [];
  private nextTracer = 0;
  private readonly shells: Flying;
  private readonly chips: Flying;
  private readonly sparks: Flying;
  private readonly lights: { light: THREE.PointLight; left: number; long: number; strength: number }[] = [];
  /** Fire and smoke of what explodes. */
  readonly blasts = new Blasts(5);
  /** Burnt floor under an explosion. */
  private readonly scorch: { mesh: THREE.InstancedMesh; next: number };
  private readonly blast: { sprite: THREE.Sprite; left: number; long: number; size: number };
  private readonly enemyFlash: THREE.Sprite;
  private enemyFlashLeft = 0;
  private readonly v = new THREE.Vector3();
  private readonly spin = new THREE.Quaternion();
  private readonly colour = new THREE.Color();
  private readonly n = new THREE.Vector3();
  calm = false;
  map: GameMap = HOME;

  constructor(flash: THREE.Texture) {
    const decal = (kind: Surface | 'scorch', count: number = FX.decals): { mesh: THREE.InstancedMesh; next: number } => {
      const { size, at } = kind === 'scorch' ? SCORCH : HOLES[kind];
      const map = picture(kind === 'scorch' ? 256 : 64, false, (x, y) => {
        const r = Math.hypot(x, y);
        // The edge of the picture must be exactly neutral.
        const v = lerp(at(r, x, y), 0.5, smooth(clamp((r - 0.72) / 0.24, 0, 1)));
        return [v, v, v, 1];
      });
      const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({
        map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, toneMapped: false,
        blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.SrcColorFactor, blendEquation: THREE.AddEquation,
        blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      }), count);
      mesh.frustumCulled = false;
      return { mesh, next: 0 };
    };
    this.decals = { stone: decal('stone'), wood: decal('wood'), metal: decal('metal') };
    this.scorch = decal('scorch', 6);
    this.clearDecals();
    const soft = smokeTexture();
    for (let i = 0; i < 24; i++) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: soft, transparent: true, depthWrite: false }));
      sprite.visible = false;
      this.puffs.push({ sprite, age: 0, life: 0, size: 1, opacity: 1, vx: 0, vy: 0, vz: 0 });
    }
    const streak = new THREE.MeshBasicMaterial({
      color: new THREE.Color(9, 5.5, 2.4), transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    for (let i = 0; i < 8; i++) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 1), streak);
      mesh.visible = false;
      this.tracers.push({ mesh, from: new THREE.Vector3(), dir: new THREE.Vector3(), length: 0, at: 0 });
    }
    this.shells = new Flying(16, caseGeometry(), new THREE.MeshStandardMaterial({ color: 0xb98a3c, roughness: 0.32, metalness: 0.95 }), 0.38);
    this.chips = new Flying(90, new THREE.TetrahedronGeometry(0.007), new THREE.MeshBasicMaterial(), 0.3);
    this.sparks = new Flying(70, new THREE.BoxGeometry(0.005, 0.005, 0.06), new THREE.MeshBasicMaterial({ color: new THREE.Color(20, 10, 3) }), 0.4, true);
    // Always in the scene at zero brightness: adding a light later would recompile every material.
    for (let i = 0; i < 2; i++) {
      const light = new THREE.PointLight(0xffb566, 0, 9, 1.6);
      this.lights.push({ light, left: 0, long: 1, strength: FX.flashLight });
    }
    this.enemyFlash = new THREE.Sprite(new THREE.SpriteMaterial({
      map: flash, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, color: new THREE.Color(4, 3, 1.8),
    }));
    this.enemyFlash.visible = false;
    this.blast = { left: 0, long: FX.blastMs, size: 14, sprite: new THREE.Sprite(new THREE.SpriteMaterial({ map: flash, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, color: new THREE.Color(9, 5, 2) })) };
    this.blast.sprite.visible = false;
    this.group.add(this.blast.sprite, this.blasts.root, this.scorch.mesh, ...Object.values(this.decals).map((d) => d.mesh), this.enemyFlash, ...this.puffs.map((p) => p.sprite), ...this.tracers.map((t) => t.mesh),
      this.shells.mesh, this.chips.mesh, this.sparks.mesh, ...this.lights.map((l) => l.light));
  }

  /** Puts one of everything in sight for the warm-up. */
  show(on: boolean): void {
    this.blasts.warm(on);
    for (const o of [this.blast.sprite, this.enemyFlash, this.puffs[0]!.sprite, this.tracers[0]!.mesh, this.shells.mesh, this.chips.mesh, this.sparks.mesh]) o.visible = on;
    for (const l of this.lights) l.light.intensity = on ? 0.01 : 0;
  }

  clearDecals(): void {
    for (const { mesh } of Object.values(this.decals)) {
      for (let i = 0; i < FX.decals; i++) mesh.setMatrixAt(i, m.makeScale(0, 0, 0));
      mesh.instanceMatrix.needsUpdate = true;
    }
    for (let i = 0; i < this.scorch.mesh.count; i++) this.scorch.mesh.setMatrixAt(i, m.makeScale(0, 0, 0));
    this.scorch.mesh.instanceMatrix.needsUpdate = true;
    this.blasts.clear();
  }

  light(which: 0 | 1, at: THREE.Vector3): void {
    if (this.calm) return;
    const l = this.lights[which]!;
    l.light.position.copy(at);
    l.left = l.long = FX.flashMs;
    l.strength = FX.flashLight;
    l.light.color.set(0xffb566);
    l.light.distance = 9;
  }

  muzzleFlash(at: THREE.Vector3): void {
    this.enemyFlash.position.copy(at);
    this.enemyFlash.material.rotation = Math.random() * 6;
    this.enemyFlash.scale.setScalar(0.35 + Math.random() * 0.2);
    this.enemyFlashLeft = FX.flashMs;
    this.light(1, at);
  }

  /** The bright moment itself, and the light that it throws on everything around. */
  private burstLight(middle: THREE.Vector3, size: number, ms: number, strength: number, far: number, colour: THREE.Color): void {
    const { blast } = this;
    blast.sprite.position.copy(middle);
    blast.sprite.material.color.copy(colour).multiplyScalar(9);
    blast.sprite.material.rotation = Math.random() * 6;
    blast.left = blast.long = ms;
    blast.size = size;
    const l = this.lights[1]!;
    l.light.position.copy(middle).setY(middle.y + 0.35);
    l.light.color.copy(colour);
    l.light.distance = far;
    l.left = l.long = this.calm ? 0 : ms * 3.2;
    l.strength = strength;
  }

  /** The colour of the smoke of an explosion here. Also right below a lamp it stays dark. */
  private soot(at: THREE.Vector3): THREE.Color {
    const c = brightness(at, new THREE.Color());
    return c.multiplyScalar(FX.blastSmoke / (1 + 1.4 * Math.max(c.r, c.g, c.b)));
  }

  /** Burning pieces and stones. */
  private debris(middle: THREE.Vector3, sparks: number, stones: number, fast: number): void {
    const out = (up: number, by: number): THREE.Vector3 => this.v.set(Math.random() - 0.5, Math.random() * up, Math.random() - 0.5).normalize().multiplyScalar(by * (0.25 + 0.75 * Math.random()));
    for (let i = 0; i < sparks; i++) this.sparks.throw(middle, out(0.9, fast * 1.5), 0.25 + Math.random() * 0.75, 0.005, 1.4 + Math.random() * 1.6);
    const light = brightness(middle, new THREE.Color());
    for (let i = 0; i < stones; i++) this.chips.throw(middle, out(1.1, fast), 0.8 + Math.random() * 1.2, 0.005, 0.8 + Math.random() ** 3 * 5, this.colour.set(i % 3 === 0 ? 0x2b2622 : 0x6a645b).multiply(light));
  }

  /** Soot on the floor below. */
  private burn(at: Vec3, wide: number): void {
    const floor = trace(this.map.solids, [at[0], at[1] + 0.1, at[2]], [0, -1, 0], 1.2);
    if (!floor || floor.normal[1] < 0.99) return;
    q.setFromUnitVectors(FORWARD, this.n.set(0, 1, 0)).multiply(this.spin.setFromAxisAngle(FORWARD, Math.random() * 6));
    this.scorch.mesh.setMatrixAt(this.scorch.next++ % this.scorch.mesh.count, m.compose(this.v.set(at[0], at[1] + 0.1 - floor.dist + 0.006, at[2]), q, scale.setScalar(wide)));
    this.scorch.mesh.instanceMatrix.needsUpdate = true;
  }

  /** The bomb goes off. */
  explosion(at: Vec3): void {
    const middle = new THREE.Vector3(at[0], at[1] + 0.8, at[2]);
    this.burstLight(middle, 26, FX.blastMs * 0.4, FX.blastLight, 34, this.colour.set(1, 0.62, 0.28));
    const light = this.soot(middle);
    // One great fireball, and two smaller ones that make it uneven.
    this.blasts.start(at, 19, 1.5, light);
    for (const side of [-1, 1]) this.blasts.start([at[0] + side * (1.6 + Math.random()), at[1], at[2] + (Math.random() - 0.5) * 3], 11 + Math.random() * 3, 1.25, light);
    this.debris(middle, 60, 70, 15);
    this.burn(at, 8);
  }

  /** A grenade: fire, black smoke, flying stones and soot on the floor. A flashbang: only white light and thin smoke. */
  bang(at: Vec3, flash: boolean): void {
    const middle = new THREE.Vector3(at[0], at[1] + 0.2, at[2]);
    if (flash) {
      this.burstLight(middle, 11, FX.grenadeMs * 0.5, FX.grenadeLight * 2.4, 30, this.colour.set(1, 1, 1));
      for (let i = 0; i < 7; i++) this.puff([at[0] + (Math.random() - 0.5) * 1.1, at[1] + 0.2 + Math.random() * 0.8, at[2] + (Math.random() - 0.5) * 1.1], 0xe6eaec, 1.4 + Math.random() * 0.9, 1.3 + Math.random() * 0.7, 0.42, 0.5);
      for (let i = 0; i < 22; i++) this.sparks.throw(middle, this.v.set(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).multiplyScalar(13), 0.2 + Math.random() * 0.35, 0.005, 1.6);
      this.burn(at, 1.1);
      return;
    }
    this.burstLight(middle, 9.5, FX.grenadeMs * 0.3, FX.grenadeLight, 24, this.colour.set(1, 0.66, 0.33));
    this.blasts.start(at, 9, 1, this.soot(middle));
    this.debris(middle, 46, 46, 11);
    this.burn(at, 3.4);
  }

  puff(at: Vec3 | THREE.Vector3, colour: number, size: number, life: number, opacity: number, rise = 0.25): void {
    const p = this.puffs[this.nextPuff++ % this.puffs.length]!;
    if (at instanceof THREE.Vector3) p.sprite.position.copy(at);
    else p.sprite.position.set(...at);
    p.sprite.material.color.set(colour).multiply(brightness(p.sprite.position, this.colour));
    p.sprite.material.rotation = Math.random() * 6;
    p.sprite.visible = true;
    Object.assign(p, { age: 0, life, size, opacity, vx: (Math.random() - 0.5) * 0.3, vy: rise, vz: (Math.random() - 0.5) * 0.3 });
  }

  tracer(from: THREE.Vector3, to: Vec3): void {
    const t = this.tracers[this.nextTracer++ % this.tracers.length]!;
    t.from.copy(from);
    t.dir.set(...to).sub(from);
    t.length = t.dir.length();
    if (t.length < 1) return;
    t.dir.divideScalar(t.length);
    t.at = 0;
  }

  /** Hole and dust where a bullet meets the map. from only has to be roughly right. Returns what was hit. */
  impact(from: Vec3, to: Vec3): Surface | null {
    const dir = this.v.set(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
    const length = dir.length();
    if (length < 1e-3) return null;
    dir.divideScalar(length);
    const start = Math.max(0, length - 0.4);
    const near = [from[0] + dir.x * start, from[1] + dir.y * start, from[2] + dir.z * start];
    const hit = trace(this.map.solids, near, [dir.x, dir.y, dir.z], 0.8);
    if (!hit) return null;
    const { n } = this;
    n.set(...hit.normal);
    const kind = surfaceOf(hit.solid);
    const d = this.decals[kind];
    q.setFromUnitVectors(FORWARD, n);
    // Wood is torn along its grain, which runs sideways here. Other holes are turned at random.
    const turn = kind === 'wood' ? Math.PI / 2 : Math.random() * 6;
    q.multiply(this.spin.setFromAxisAngle(FORWARD, turn));
    d.mesh.setMatrixAt(d.next++ % FX.decals, m.compose(this.v.set(...to).addScaledVector(n, 0.004), q, scale.setScalar(0.85 + Math.random() * 0.35)));
    d.mesh.instanceMatrix.needsUpdate = true;

    const at = new THREE.Vector3(...to).addScaledVector(n, 0.03);
    const away = (speed: number): THREE.Vector3 =>
      this.v.set(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).multiplyScalar(1.5).add(n).multiplyScalar(speed * (0.5 + Math.random()));
    // Things that fly off fall to the floor below, which is good enough for something this small.
    if (kind === 'metal') {
      for (let i = 0; i < 7; i++) this.sparks.throw(at, away(3), 0.12 + Math.random() * 0.25, 0.005, 1);
      this.puff(at, 0x808080, 0.22, FX.dustSeconds * 0.5, 0.16);
      return kind;
    }
    const light = brightness(at, new THREE.Color());
    const colour = new THREE.Color(kind === 'wood' ? 0x9a7448 : 0xa8a59c);
    for (let i = 0; i < 6; i++) this.chips.throw(at, away(1.9), 0.5 + Math.random() * 0.4, 0.005, 0.5 + Math.random(), this.colour.copy(colour).multiply(light));
    this.puff(at, kind === 'wood' ? 0xb79d78 : 0xc2beb4, 0.5, FX.dustSeconds, 0.55);
    return kind;
    this.puff(at.addScaledVector(n, 0.06), kind === 'wood' ? 0xb79d78 : 0xc2beb4, 0.28, FX.dustSeconds * 0.5, 0.7);
  }

  shell(at: THREE.Vector3, yaw: number, feet: number): void {
    const push = 1.5 + Math.random() * 0.7;
    const back = 0.2 + Math.random() * 0.4;
    this.v.set(Math.cos(yaw) * push + Math.sin(yaw) * back, 1.5 + Math.random() * 0.6, -Math.sin(yaw) * push + Math.cos(yaw) * back);
    this.shells.throw(at, this.v, FX.shellSeconds, feet + 0.005, 1);
  }

  update(dt: number): void {
    const ms = dt * 1000;
    for (const l of this.lights) {
      // A blast dies away, the flash of a gun is just on and off.
      l.light.intensity = l.left <= 0 ? 0 : l.long > FX.flashMs ? l.strength * (l.left / l.long) ** 1.6 : l.strength;
      l.left -= ms;
    }
    this.enemyFlash.visible = this.enemyFlashLeft > 0;
    this.enemyFlash.material.opacity = this.calm ? 0.35 : 1;
    this.enemyFlashLeft -= ms;
    const { blast } = this;
    blast.left -= ms;
    blast.sprite.visible = blast.left > 0;
    if (blast.left > 0) {
      const k = 1 - blast.left / blast.long;
      blast.sprite.scale.setScalar(blast.size * (0.21 + 0.79 * Math.sqrt(k)));
      blast.sprite.material.opacity = (this.calm ? 0.3 : 1) * (1 - k) ** 2;
    }
    for (const p of this.puffs) {
      if (!p.sprite.visible) continue;
      p.age += dt;
      const k = p.age / p.life;
      if (k >= 1) {
        p.sprite.visible = false;
        continue;
      }
      p.sprite.position.x += p.vx * dt;
      p.sprite.position.y += p.vy * dt;
      p.sprite.position.z += p.vz * dt;
      p.sprite.scale.setScalar(p.size * (0.35 + Math.sqrt(k)));
      p.sprite.material.opacity = p.opacity * (1 - k) ** 1.5;
    }
    for (const t of this.tracers) {
      const tail = t.at;
      t.mesh.visible = tail < t.length && t.length > 0;
      if (!t.mesh.visible) continue;
      const head = Math.min(t.length, tail + FX.tracerLengthM);
      t.mesh.position.copy(t.from).addScaledVector(t.dir, (tail + head) / 2);
      t.mesh.scale.z = Math.max(0.01, head - tail);
      t.mesh.lookAt(this.v.copy(t.mesh.position).add(t.dir));
      t.at += FX.tracerSpeed * dt;
    }
    this.blasts.calm = this.calm;
    this.blasts.update(dt);
    this.shells.update(dt);
    this.chips.update(dt);
    this.sparks.update(dt);
  }
}
