import * as THREE from 'three';
import { FX } from '../../shared/config.ts';
import type { Vec3 } from '../../shared/map.ts';

/*
 * Fire and smoke of an explosion. tools/bake/explosion.py has filmed a simulation of burning gas from the side; here its
 * 64 moments are shown one after the other on a flat picture that always turns to the camera. The picture only says how
 * hot, how lit and how thick the gas is. The colours come from here, so the smoke has the light of the place.
 */

/** The film runs this long, and its moments are farther apart towards the end: moment i is at LONG * (i / 63) ** CURVE. */
const LONG = 2.7;
const CURVE = 1.75;
/** How high above the lower edge of the picture the floor is. */
const FLOOR = 0.03;

const VERTEX = `
uniform float size;
uniform float side;
uniform float lift;
varying vec2 at;
void main() {
  at = vec2(side > 0.0 ? uv.x : 1.0 - uv.x, uv.y);
  // Upright, and turned to the camera. From high above it leans back, or it would be a line.
  vec3 middle = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vec3 away = cameraPosition - middle;
  vec3 right = normalize(vec3(away.z, 0.0, -away.x) + vec3(1e-4, 0.0, 0.0));
  vec3 front = normalize(away);
  vec3 up = normalize(mix(vec3(0.0, 1.0, 0.0), cross(front, right), smoothstep(0.45, 0.95, abs(front.y))));
  // A little towards the camera, so that the wall behind does not cut through it.
  vec3 p = middle + (right * position.x + up * (position.y + lift)) * size + front * min(size * 0.16, length(away) * 0.4);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const FRAGMENT = `
uniform sampler2D film;
uniform float moment;
uniform vec3 light;
uniform float heat;
uniform float cover;
varying vec2 at;
vec4 still(float i) {
  vec2 cell = vec2(mod(i, 8.0), floor(i / 8.0));
  vec2 p = clamp(at, 0.006, 0.994);
  return texture2D(film, vec2((cell.x + p.x) / 8.0, 1.0 - (cell.y + 1.0 - p.y) / 8.0));
}
void main() {
  float i = floor(moment);
  vec4 c = mix(still(i), still(min(i + 1.0, 63.0)), moment - i);
  // The edges of the picture must never be seen.
  float edge = smoothstep(0.0, 0.06, at.x) * smoothstep(0.0, 0.06, 1.0 - at.x) * smoothstep(0.0, 0.05, 1.0 - at.y);
  float glow = pow(c.r * c.r * 4.0, 1.4);
  // From dark red over orange to white, as hot gas does.
  vec3 fire = vec3(glow, pow(glow, 1.3) * 0.44, pow(glow, 2.2) * 0.07) * heat;
  vec3 smoke = c.g * light;
  gl_FragColor = vec4((fire + smoke * cover) * edge, c.b * cover * edge);
}`;

interface One {
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  age: number;
  /** How much slower than the film. */
  slow: number;
}

/** All explosions that can be seen at the same time. */
export class Blasts {
  readonly root = new THREE.Group();
  private readonly all: One[] = [];
  private next = 0;
  calm = false;

  constructor(count: number) {
    const plane = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(plane, new THREE.ShaderMaterial({
        vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, side: THREE.DoubleSide,
        // The picture is laid over the world by its cover, and the fire is added.
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
        uniforms: { film: { value: null }, moment: { value: 0 }, light: { value: new THREE.Color() }, heat: { value: 1 }, cover: { value: 1 }, size: { value: 1 }, side: { value: 1 }, lift: { value: 0.5 - FLOOR } },
      }));
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 3;
      this.root.add(mesh);
      this.all.push({ mesh, age: 0, slow: 1 });
    }
  }

  film(t: THREE.Texture): void {
    for (const { mesh } of this.all) mesh.material.uniforms.film!.value = t;
  }

  /** wide: metres from side to side. light: how bright smoke is here. */
  start(at: Vec3, wide: number, slow: number, light: THREE.Color): void {
    const one = this.all[this.next++ % this.all.length]!;
    const u = one.mesh.material.uniforms;
    one.age = 0;
    one.slow = slow;
    one.mesh.position.set(...at);
    one.mesh.visible = true;
    u.size!.value = wide;
    u.side!.value = Math.random() < 0.5 ? 1 : -1;
    (u.light!.value as THREE.Color).copy(light);
    this.show(one);
  }

  /** For the warm-up. */
  warm(on: boolean): void {
    this.all[0]!.mesh.visible = on;
  }

  clear(): void {
    for (const { mesh } of this.all) mesh.visible = false;
  }

  private show({ mesh, age, slow }: One): void {
    const t = age / slow;
    const u = mesh.material.uniforms;
    u.moment!.value = Math.min(62.999, 63 * (t / LONG) ** (1 / CURVE));
    u.heat!.value = FX.fireHeat * (this.calm ? 0.35 : 1);
    // It thins out soon, so that nobody can hide in it for long.
    u.cover!.value = Math.min(1, (LONG - t) / (LONG * 0.72)) ** 1.3;
  }

  update(dt: number): void {
    for (const one of this.all) {
      if (!one.mesh.visible) continue;
      one.age += dt;
      if (one.age >= LONG * one.slow) one.mesh.visible = false;
      else this.show(one);
    }
  }
}
