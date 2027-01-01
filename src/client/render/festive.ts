import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FESTIVE } from '../../shared/config.ts';
import type { MapId } from '../../shared/map.ts';
import { loadPicture } from './assets.ts';
import { lanternsOf, onRope, PLANS, type FestivePlan } from './festive/places.ts';

/** Left, top, right and bottom of each paper in public/assets/new-year.webp, in shares of it from the top. See tools/bake/festive.py. */
const SHEET = {
  line: (i: number) => [i / 8, 0, (i + 1) / 8, 0.5],
  luck: [0, 0.5, 0.3125, 0.8125],
  spring: [0.3125, 0.5, 0.625, 0.8125],
  year: [0.625, 0.5, 1, 0.875],
  over: [0, 0.875, 0.5, 1],
} as const;
type Box = readonly number[];

const colour = (hex: number, k = 1): THREE.Color => new THREE.Color(hex).multiplyScalar(k);
const RED = colour(0xc4141c);
const GOLD = colour(0xe0a83a);
const ROPE = colour(0x3a0d0f);

/** Gives every corner a colour that depends on where it is. */
function tint(g: THREE.BufferGeometry, of: (x: number, y: number, z: number) => THREE.Color): THREE.BufferGeometry {
  const p = g.attributes.position!;
  const c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) of(p.getX(i), p.getY(i), p.getZ(i)).toArray(c, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  return g;
}

/** A round lantern with ribs, two golden rings and a tassel. It hangs from 0 downwards, and it glows by itself. */
function lantern(): THREE.BufferGeometry {
  const r = FESTIVE.lanternM / 2;
  const ribs = 12;
  const body = new THREE.SphereGeometry(r, ribs * 2, 9);
  const p = body.attributes.position!;
  for (let i = 0; i < p.count; i++) {
    // Between two ribs the paper bulges out.
    const a = Math.atan2(p.getZ(i), p.getX(i));
    const k = 1 - 0.07 * Math.abs(Math.cos((a * ribs) / 2));
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * 0.78, p.getZ(i) * k);
  }
  const middle = -0.16 - r * 0.78;
  body.translate(0, middle, 0);
  const lit = (x: number, y: number, z: number): THREE.Color => {
    const rib = Math.abs(Math.cos((Math.atan2(z, x) * ribs) / 2));
    const inside = 1 - Math.abs(y - middle) / (r * 0.78);
    return RED.clone().lerp(colour(0xff3a12), 0.1 + 0.4 * inside).multiplyScalar(0.5 + 0.62 * inside - 0.26 * rib);
  };
  const ring = (y: number): THREE.BufferGeometry => tint(new THREE.CylinderGeometry(r * 0.44, r * 0.44, 0.05, 12), () => GOLD).translate(0, y, 0);
  const low = middle - r * 0.78;
  const parts = [
    tint(body, lit),
    ring(middle + r * 0.76), ring(low + 0.015),
    tint(new THREE.CylinderGeometry(0.006, 0.006, 0.16, 4, 1, true).translate(0, -0.07, 0), () => ROPE),
    tint(new THREE.CylinderGeometry(0.018, 0.045, FESTIVE.tasselM, 7, 1, true).translate(0, low - FESTIVE.tasselM / 2, 0), (_x, y) => RED.clone().lerp(GOLD, y > low - 0.05 ? 0.8 : 0)),
  ];
  return mergeGeometries(parts.map((g) => g.toNonIndexed()))!;
}

/** A piece of paper on a wall: its middle, how it is turned on the wall, and which piece of the picture is on it. */
function sheet(at: THREE.Matrix4, w: number, h: number, box: Box, x = 0, y = 0, turn = 0, round = false): THREE.BufferGeometry {
  const g = round ? new THREE.CircleGeometry(w / 2, 32) : new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv!;
  const [left, top, right, bottom] = box as [number, number, number, number];
  // A little inside, so that no neighbour shines through from far away.
  const e = 0.003;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, left + e + (right - left - 2 * e) * uv.getX(i), 1 - (bottom - e - (bottom - top - 2 * e) * uv.getY(i)));
  return g.rotateZ(turn).translate(x, y, 0).applyMatrix4(at);
}

export class Festive {
  readonly root = new THREE.Group();
  private built: MapId | null = null;
  /** The light on each paper is measured when its place is found, and is in its points. */
  private readonly paper = new THREE.MeshBasicMaterial({ vertexColors: true });
  private readonly glow = new THREE.MeshBasicMaterial({ vertexColors: true });
  private readonly clock = { value: 0 };
  private readonly works = new Fireworks();
  private picture: Promise<void> | null = null;

  constructor() {
    this.root.visible = false;
    // The papers lie on the wall.
    Object.assign(this.paper, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    // The lanterns hang from their ropes and swing a little in the draught, each in its own time.
    this.glow.onBeforeCompile = (s) => {
      s.uniforms.clock = this.clock;
      s.vertexShader = `uniform float clock;\n${s.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          float own = instanceMatrix[3].x * 1.7 + instanceMatrix[3].z * 2.3;
          transformed.xz += vec2(sin(clock * 1.1 + own), cos(clock * 0.83 + own * 1.4)) * 0.05 * -position.y;
        #endif`);
    };
  }

  private clear(): void {
    for (const o of [...this.root.children]) {
      o.removeFromParent();
      if (o === this.works.root) continue;
      if (o instanceof THREE.InstancedMesh) o.dispose();
      (o as THREE.Mesh).geometry.dispose();
    }
    this.built = null;
  }

  /** The picture is only loaded by those who want to see it. */
  private load(): Promise<void> {
    this.picture ??= loadPicture('/assets/new-year.webp').then((t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      this.paper.map = t;
      this.paper.needsUpdate = true;
      for (const o of this.root.children) o.visible = true;
    }).catch((e: unknown) => {
      this.picture = null;
      throw e;
    });
    return this.picture;
  }

  /** Without a map everything is taken down. sky: whether there is one, for the fireworks. */
  async show(map: MapId | null, sky = false): Promise<void> {
    if (!map) {
      this.root.visible = false;
      return;
    }
    if (this.built !== map) {
      this.clear();
      this.built = map;
      this.build(PLANS[map]);
      if (sky) this.root.add(this.works.root);
    }
    this.root.visible = true;
    await this.load();
  }

  /** Fireworks only while nobody fights: they must never take anybody's eyes off an enemy. */
  update(seconds: number, resting: boolean): void {
    if (!this.root.visible) return;
    this.clock.value = (this.clock.value + seconds) % 3600;
    if (this.works.root.parent) this.works.update(seconds, resting);
  }

  private build({ ropes, doors, papers, years }: FestivePlan): void {
    const flat: THREE.BufferGeometry[] = [];
    const wall = ([x, y, z, yaw]: number[], up = 0): THREE.Matrix4 => new THREE.Matrix4().makeRotationY(yaw!).setPosition(x! + Math.sin(yaw!) * FESTIVE.offM, y! + up, z! + Math.cos(yaw!) * FESTIVE.offM);
    const turn = -Math.PI / 4;
    /** Everything that hangs in one place has the light of that place. */
    const lit = ([, , , , r, g, b]: number[], sheets: THREE.BufferGeometry[]): void => {
      for (const s of sheets) {
        const n = s.attributes.position!.count;
        const c = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) c.set([r!, g!, b!], i * 3);
        flat.push(s.setAttribute('color', new THREE.BufferAttribute(c, 3)));
      }
    };
    doors.forEach((d, i) => {
      const at = wall(d);
      const pair = (i % 4) * 2;
      const { w, h, gap } = FESTIVE.line;
      lit(d, [
        sheet(at, w, h, SHEET.line(pair), gap), sheet(at, w, h, SHEET.line(pair + 1), -gap),
        sheet(at, 1.5, 0.375, SHEET.over, 0, h / 2 + 0.02), sheet(at, 0.62, 0.62, i % 2 ? SHEET.spring : SHEET.luck, 0, -0.12, turn),
      ]);
    });
    papers.forEach((p, i) => lit(p, [sheet(wall(p), FESTIVE.paperM, FESTIVE.paperM, i % 3 === 2 ? SHEET.spring : SHEET.luck, 0, 0, turn)]));
    for (const y of years) lit(y, [sheet(wall(y), FESTIVE.yearM, FESTIVE.yearM, SHEET.year, 0, 0, 0, true)]);
    if (flat.length > 0) {
      const walls = new THREE.Mesh(mergeGeometries(flat)!, this.paper);
      walls.matrixAutoUpdate = false;
      // Without their picture the papers would be white.
      walls.visible = this.paper.map !== null;
      this.root.add(walls);
    }
    this.paper.color.setScalar(FESTIVE.paper);
    this.glow.color.setScalar(FESTIVE.glow);

    const hang: THREE.Matrix4[] = [];
    const lines: THREE.BufferGeometry[] = [];
    for (const rope of ropes) {
      const steps = Math.max(6, Math.round(Math.hypot(rope[3]! - rope[0]!, rope[5]! - rope[2]!) / 0.8));
      const curve = new THREE.CatmullRomCurve3(Array.from({ length: steps + 1 }, (_, i) => new THREE.Vector3(...onRope(rope, i / steps))));
      lines.push(tint(new THREE.TubeGeometry(curve, steps, 0.012, 4), () => ROPE).toNonIndexed());
      lanternsOf(rope).forEach((p, i) => {
        // Not all alike: a little larger and smaller, and each turned another way.
        const k = 0.9 + 0.2 * (((i * 7 + Math.round(rope[0]! * 3)) % 5 + 5) % 5) / 4;
        hang.push(new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), i * 1.7), new THREE.Vector3(k, k, k)));
      });
    }
    if (hang.length === 0) return;
    const one = new THREE.InstancedMesh(lantern(), this.glow, hang.length);
    hang.forEach((m, i) => one.setMatrixAt(i, m));
    one.computeBoundingSphere();
    this.root.add(one, new THREE.Mesh(mergeGeometries(lines)!, this.glow));
  }
}

const ROCKET_VERTEX = `
attribute vec3 way;
uniform float age;
uniform vec3 middle;
varying float left;
void main() {
  // Fast at first, then slowed down by the air, and falling at the end.
  float t = age;
  vec3 p = middle + way * (1.0 - exp(-2.6 * t)) + vec3(0.0, -1.9 * t * t, 0.0);
  left = 1.0 - t / 2.4;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  gl_PointSize = clamp(900.0 / gl_Position.w, 3.0, 22.0) * (0.5 + 0.5 * left);
}`;
const ROCKET_FRAGMENT = `
uniform vec3 tint;
uniform float seed;
varying float left;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float glitter = left < 0.45 ? step(0.45, fract(sin(gl_FragCoord.x * 12.9 + gl_FragCoord.y * 78.2 + seed) * 43758.5)) : 1.0;
  // Not added to the sky but laid over it: by day light alone would hardly be seen.
  gl_FragColor = vec4(tint, smoothstep(1.0, 0.25, r) * smoothstep(0.0, 0.5, left) * glitter);
}`;

/** Fireworks high above the roofs, far outside the map. */
class Fireworks {
  readonly root = new THREE.Group();
  private readonly shells: { points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>; age: number }[] = [];
  private wait = 1;

  constructor() {
    const n = 150;
    for (let i = 0; i < 6; i++) {
      const g = new THREE.BufferGeometry();
      const way = new Float32Array(n * 3);
      for (let k = 0; k < n; k++) {
        // Even in all directions, on two shells.
        const y = 1 - (2 * (k + 0.5)) / n;
        const a = k * 2.39996 + i;
        const far = (k % 3 === 0 ? 8 : 14) * (0.92 + 0.16 * Math.abs(Math.sin(k * 7.7 + i)));
        way.set([Math.cos(a) * Math.sqrt(1 - y * y) * far, y * far, Math.sin(a) * Math.sqrt(1 - y * y) * far], k * 3);
      }
      g.setAttribute('position', new THREE.BufferAttribute(way, 3));
      g.setAttribute('way', new THREE.BufferAttribute(way, 3));
      const points = new THREE.Points(g, new THREE.ShaderMaterial({
        vertexShader: ROCKET_VERTEX, fragmentShader: ROCKET_FRAGMENT, transparent: true, depthWrite: false,
        uniforms: { age: { value: 9 }, middle: { value: new THREE.Vector3() }, tint: { value: new THREE.Color() }, seed: { value: 0 } },
      }));
      points.frustumCulled = false;
      points.visible = false;
      this.root.add(points);
      this.shells.push({ points, age: 9 });
    }
  }

  update(seconds: number, resting: boolean): void {
    this.wait -= seconds;
    for (const s of this.shells) {
      const u = s.points.material.uniforms;
      if (s.points.visible) {
        s.age += seconds;
        u.age!.value = s.age;
        u.seed!.value = Math.random();
        if (s.age > 2.4) s.points.visible = false;
      } else if (resting && this.wait <= 0) {
        this.wait = 0.35 + Math.random() * 0.8;
        s.age = 0;
        u.age!.value = 0;
        const [a, far] = [Math.random() * Math.PI * 2, 44 + Math.random() * 16];
        (u.middle!.value as THREE.Vector3).set(Math.sin(a) * far, 34 + Math.random() * 14, Math.cos(a) * far);
        (u.tint!.value as THREE.Color).setHSL([0.0, 0.07, 0.12, 0.94, 0.38][Math.floor(Math.random() * 5)]!, 1, 0.42).multiplyScalar(FESTIVE.fireworks);
        s.points.visible = true;
        s.points.material.uniformsNeedUpdate = true;
      }
    }
  }
}
