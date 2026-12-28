/* Draws the baked test room from the same camera as Blender and compares the two pictures, in linear light. */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { LightProbeGridWebGL } from 'three/addons/lighting/LightProbeGridWebGL.js';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { LIGHTMAP_SCALE, patchShaders } from '../../../src/client/render/lighting.ts';

const from = '/.wrangler/bake-room/';
const [W, H] = [640, 360];

async function compare(patch: boolean): Promise<object> {
  if (patch) patchShaders();
  const gl = new THREE.WebGLRenderer({ antialias: false });
  gl.setSize(W, H);
  gl.toneMapping = THREE.NoToneMapping;
  document.body.append(gl.domElement);
  const exr = new EXRLoader().setDataType(THREE.FloatType);
  const [gltf, light, truth] = await Promise.all([
    new GLTFLoader().loadAsync(`${from}room.glb`), exr.loadAsync(`${from}light.exr`), new EXRLoader().setDataType(THREE.FloatType).loadAsync(`${from}blender.exr`),
  ]);
  light.channel = 1;
  // EXR rows are stored bottom first here, glTF counts texture rows from the top.
  light.flipY = false;
  const scene = new THREE.Scene();
  scene.add(gltf.scene);
  gltf.scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.material.lightMap = light;
    o.material.lightMapIntensity = LIGHTMAP_SCALE;
    o.material.envMapIntensity = 1;
    o.receiveShadow = true;
    const uv = o.geometry.getAttribute('uv1');
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
  });
  const camera = new THREE.PerspectiveCamera(73.7, W / H, 0.05, 100);
  camera.position.set(0.3, 1.63, 3.6);
  camera.lookAt(0, 1.3, -4);
  // Everything a match also has: environment, probes and the lamp for the players. None may change the walls.
  const pmrem = new THREE.PMREMGenerator(gl);
  scene.environment = pmrem.fromScene(new RoomEnvironment()).texture;
  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.position.set(1, 5, 2);
  sun.castShadow = true;
  gl.shadowMap.enabled = true;
  scene.add(sun);
  const probes = new LightProbeGridWebGL(5, 2.4, 7, 4, 2, 5);
  probes.position.set(0, 1.5, 0);
  scene.add(probes);
  probes.bake(gl, scene, { cubemapSize: 8, near: 0.05, far: 20 });

  const target = new THREE.WebGLRenderTarget(W, H, { type: THREE.FloatType });
  // Materials must lose their mirror-like part: Blender's test room is perfectly matte.
  gltf.scene.traverse((o) => { if (o instanceof THREE.Mesh) Object.assign(o.material, { roughness: 1, metalness: 0 }); });
  gl.setRenderTarget(target);
  gl.render(scene, camera);
  const mine = new Float32Array(W * H * 4);
  gl.readRenderTargetPixels(target, 0, 0, W, H, mine);
  gl.setRenderTarget(null);
  gl.render(scene, camera);

  const t = truth.image.data as Float32Array;
  const channels = t.length / (W * H);
  const spots: Record<string, [number, number]> = {
    'white panel': [0.585, 0.53], 'grey floor': [0.5, 0.15], 'red wall': [0.08, 0.5], 'blue wall': [0.93, 0.5], 'back wall': [0.45, 0.6], ceiling: [0.35, 0.93], 'crate front': [0.4, 0.42],
  };
  const mean = (d: Float32Array, n: number, u: number, v: number): number[] => {
    const sum = [0, 0, 0];
    for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) {
      const i = ((Math.round(v * H) + y) * W + Math.round(u * W) + x) * n;
      for (let c = 0; c < 3; c++) sum[c]! += d[i + c]! / 81;
    }
    return sum;
  };
  const result: Record<string, unknown> = {};
  for (const [name, [u, v]] of Object.entries(spots)) {
    const [a, b] = [mean(mine, 4, u, v), mean(t, channels, u, v)];
    const lum = (c: number[]): number => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
    result[name] = { game: a.map((x) => +x.toFixed(4)), blender: b.map((x) => +x.toFixed(4)), ratio: +(lum(a) / lum(b)).toFixed(3) };
  }
  const ratios: number[] = [];
  for (let i = 0; i < W * H; i++) {
    const l = (d: Float32Array, n: number): number => 0.2126 * d[i * n]! + 0.7152 * d[i * n + 1]! + 0.0722 * d[i * n + 2]!;
    const b = l(t, channels);
    if (b > 0.005) ratios.push(l(mine, 4) / b);
  }
  ratios.sort((a, b) => a - b);
  result.wholePicture = { p5: ratios[Math.floor(ratios.length * 0.05)], median: ratios[ratios.length >> 1], p95: ratios[Math.floor(ratios.length * 0.95)] };
  return result;
}
Object.assign(window, { compare });
