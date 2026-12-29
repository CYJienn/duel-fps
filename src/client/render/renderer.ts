import type { EffectComposer } from 'postprocessing';
import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { QUALITY, VIEW, type Quality } from '../../shared/config.ts';
import { loadAssets } from './assets.ts';
import { Effects, flashTexture } from './effects.ts';
import { breathe, patchShaders, shareProbes } from './lighting.ts';
import { OpponentModel } from './opponent.ts';
import { createPost } from './post.ts';
import { ViewModel } from './viewmodel.ts';
import { warmUp } from './warmup.ts';
import { World } from './world.ts';

export class Renderer {
  readonly gl: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(VIEW.fovVertical, 1, VIEW.near, VIEW.far);
  readonly opponent = new OpponentModel();
  /** Everybody who can be drawn. Practice adds more to the opponent. */
  readonly bodies = [this.opponent];
  readonly world = new World();
  readonly effects: Effects;
  readonly viewmodel: ViewModel;
  /** Name of the graphics chip the browser is really using. */
  readonly gpu: string;
  quality: Quality;
  /** Everything is loaded, compiled and drawn once. */
  ready = false;
  private post: EffectComposer | null = null;
  /** A soldier that has never moved, for making more of them. */
  private another: (() => OpponentModel) | null = null;

  constructor(canvas: HTMLCanvasElement, quality: Quality | null) {
    patchShaders();
    // Edges are smoothed by a later step, so the canvas itself stays simple.
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = THREE.PCFShadowMap;
    this.gl.toneMapping = THREE.NoToneMapping;
    // Counted over a whole frame: see stats().
    this.gl.info.autoReset = false;
    this.camera.rotation.order = 'YXZ';
    this.gpu = readGpu(this.gl.getContext());
    this.quality = quality ?? (looksIntegrated(this.gpu) ? 'low' : 'medium');
    const flash = flashTexture();
    this.effects = new Effects(flash);
    this.viewmodel = new ViewModel(flash);
    this.world.scene.add(this.opponent.root, this.effects.group);
    addEventListener('resize', () => this.fit());
    this.fit();
  }

  async load(onProgress: (share: number) => void): Promise<void> {
    const assets = await loadAssets(this.gl, onProgress);
    await this.world.build(this.gl, assets);
    // The sleeves are copied before the opponent throws them away.
    this.viewmodel.setModels(assets.soldier, assets.rifle, assets.pistol, this.world.scene.environment, shareProbes(this.world.probes!));
    await breathe();
    const { soldier, rifle, pistol } = assets;
    const still = clone(soldier.scene);
    this.another = () => {
      const body = new OpponentModel();
      body.setModel({ ...soldier, scene: clone(still) as THREE.Group }, rifle, pistol);
      this.world.scene.add(body.root);
      return body;
    };
    this.opponent.setModel(soldier, rifle, pistol);
    await breathe();
    this.setQuality(this.quality);
    await warmUp(this.gl, this.post!, [[this.world.scene, this.camera], [this.viewmodel.scene, this.viewmodel.camera]], (on) => {
      this.opponent.show(on);
      this.effects.show(on);
      this.viewmodel.show(on);
    });
    this.ready = true;
  }

  /** Makes sure that this many people can be drawn. They share their shapes and pictures. */
  people(count: number): void {
    while (this.another && this.bodies.length < count) this.bodies.push(this.another());
  }

  private fit(): void {
    const q = QUALITY[this.quality];
    this.gl.setPixelRatio(Math.min(devicePixelRatio, q.maxPixelRatio) * q.renderScale);
    this.gl.setSize(innerWidth, innerHeight, false);
    this.post?.setSize(innerWidth, innerHeight, false);
    for (const c of [this.camera, this.viewmodel.camera]) {
      c.aspect = innerWidth / Math.max(1, innerHeight);
      c.updateProjectionMatrix();
    }
  }

  setQuality(quality: Quality): void {
    this.quality = quality;
    const q = QUALITY[quality];
    const { key } = this.world;
    // Darkness instead of on and off: switching a shadow off would recompile every material.
    this.gl.shadowMap.autoUpdate = q.shadowMap > 0;
    key.shadow.intensity = q.shadowMap > 0 ? key.shadow.intensity || 0.75 : 0;
    if (q.shadowMap > 0 && key.shadow.mapSize.x !== q.shadowMap) {
      key.shadow.mapSize.set(q.shadowMap, q.shadowMap);
      key.shadow.map?.dispose();
      key.shadow.map = null;
    }
    this.post?.dispose();
    this.post = null;
    this.fit();
    this.post = createPost(this.gl, { world: this.world.scene, camera: this.camera, gun: this.viewmodel.scene, gunCamera: this.viewmodel.camera }, quality);
  }

  draw(): void {
    if (!this.ready) return;
    this.gl.info.reset();
    this.post!.render();
  }

  /** What the last frame cost. */
  stats(): { calls: number; triangles: number; textures: number; geometries: number } {
    const { render, memory } = this.gl.info;
    return { calls: render.calls, triangles: render.triangles, textures: memory.textures, geometries: memory.geometries };
  }

  /** Average milliseconds for one frame, measured by waiting for the graphics chip to finish. */
  benchmark(frames: number): number {
    const gl = this.gl.getContext();
    const pixel = new Uint8Array(4);
    const finish = (): void => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    for (let i = 0; i < 20; i++) this.draw();
    finish();
    const start = performance.now();
    for (let i = 0; i < frames; i++) {
      this.draw();
      finish();
    }
    return (performance.now() - start) / frames;
  }
}

function readGpu(gl: WebGLRenderingContext | WebGL2RenderingContext): string {
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const raw = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  // "ANGLE (NVIDIA, NVIDIA GeForce RTX 4050 Laptop GPU (0x...) Direct3D11 ...)" -> the middle part.
  return /^ANGLE \([^,]+, (.+?)(?: \(0x| Direct3D| Vulkan|,|\)$)/.exec(raw)?.[1] ?? raw;
}

export const looksIntegrated = (gpu: string): boolean =>
  /\b(UHD|HD Graphics|Iris|Radeon\(TM\) Graphics|Vega \d)\b/i.test(gpu) || /SwiftShader|Basic Render/i.test(gpu);
