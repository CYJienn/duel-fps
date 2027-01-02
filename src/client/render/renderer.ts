import { N8AOPostPass } from 'n8ao';
import type { EffectComposer } from 'postprocessing';
import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { ABOVE, FX, LIGHT, QUALITY, SURFACE, VIEW, type Quality, type Team } from '../../shared/config.ts';
import { BODIES, DEFAULT_LOOK, type BodyKind, type Look } from '../../shared/look.ts';
import { MAPS, type MapId } from '../../shared/map.ts';
import type { BodyView } from '../net/interpolation.ts';
import { loadAssets, loadMap, loadPicture, type Assets } from './assets.ts';
import { BombModel } from './bomb.ts';
import { Effects, flashTexture } from './effects.ts';
import { FloorGuns } from './items.ts';
import { FlyingNades } from './nade.ts';
import { measure } from './tailor.ts';
import { breathe, patchShaders, shareProbes, sunOf } from './lighting.ts';
import { OpponentModel } from './opponent.ts';
import { mirrorUniforms } from './mirror.ts';
import { createPost } from './post.ts';
import { surfaceUniforms } from './surface.ts';
import { ViewModel } from './viewmodel.ts';
import { warmUp } from './warmup.ts';
import { Wardrobe } from './wardrobe.ts';
import { World } from './world.ts';

/** How somebody is dressed. */
export interface Dress {
  team: Team | null;
  look: Look;
}

export class Renderer {
  readonly gl: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(VIEW.fovVertical, 1, VIEW.near, VIEW.far);
  /** Every body that has been made. They are given to whoever has to be drawn. */
  readonly bodies: OpponentModel[] = [];
  private readonly bySeat = new Map<number, OpponentModel>();
  readonly world = new World();
  readonly bomb = new BombModel();
  readonly floor = new FloorGuns();
  readonly nades = new FlyingNades();
  readonly effects: Effects;
  readonly viewmodel: ViewModel;
  /** Name of the graphics chip the browser is really using. */
  readonly gpu: string;
  quality: Quality;
  /** Small screens get their own sharpness and no corner shading. */
  private readonly phone: boolean;
  /** The map that is loaded, compiled and drawn once. */
  map: MapId | null = null;
  private post: EffectComposer | null = null;
  private readonly wardrobe = new Wardrobe();
  private common: Promise<Assets> | null = null;
  /** How much of the soldiers and guns, and of the map, has arrived. */
  private readonly shares = { common: 0, map: 0 };
  /** The map that is wanted. A newer wish replaces one that has not begun yet. */
  private wanted: MapId | null = null;
  /** The decoration: whether it is wanted, and on which map it hangs. */
  private party = false;
  private hung: MapId | null = null;
  /** How bright this map is shown when nothing dazzles us. */
  private exposure = 1;
  private working: Promise<void> | null = null;
  /** A soldier that has never moved, for making more of them. */
  private another: ((kind: BodyKind) => OpponentModel) | null = null;

  constructor(canvas: HTMLCanvasElement, quality: Quality | null, phone = false) {
    this.phone = phone;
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
    this.quality = quality ?? (phone || looksIntegrated(this.gpu) ? 'low' : 'medium');
    const flash = flashTexture();
    this.effects = new Effects(flash);
    this.viewmodel = new ViewModel(flash);
    this.world.scene.add(this.bomb.root, this.floor.root, this.nades.root, this.effects.group);
    addEventListener('resize', () => this.fit());
    this.fit();
  }

  /** Soldiers and guns only, while nobody has chosen a map yet. */
  preload(onProgress: (share: number) => void): Promise<Assets> {
    this.common ??= loadAssets(this.gl, (share) => this.tell(onProgress, { common: share }));
    this.common.catch(() => (this.common = null));
    return this.common;
  }

  /** One number for everything that is still needed. The map is the larger half. */
  private tell(onProgress: (share: number) => void, now: Partial<typeof this.shares>): void {
    const { common, map } = Object.assign(this.shares, now);
    onProgress(this.another ? map : common * 0.4 + map * 0.6);
  }

  /** Loads this map, and the first time everything else as well. Resolves when the last map that was asked for is ready. */
  want(map: MapId, onProgress: (share: number) => void): Promise<void> {
    this.wanted = map;
    this.working ??= this.work(onProgress).finally(() => (this.working = null));
    return this.working;
  }

  private async work(onProgress: (share: number) => void): Promise<void> {
    while (this.wanted && this.wanted !== this.map) {
      const id = this.wanted;
      const first = !this.another;
      this.map = null;
      this.shares.map = 0;
      // After a failure everything is tried again.
      const [assets, files] = await Promise.all([this.preload(onProgress), loadMap(this.gl, id, (share) => this.tell(onProgress, { map: share }))]);
      // Another map is wanted by now.
      if (this.wanted !== id) continue;
      await this.world.build(this.gl, MAPS[id], files);
      this.exposure = this.gl.toneMappingExposure = sunOf(MAPS[id]) ? LIGHT.sunExposure : 1;
      this.effects.map = MAPS[id];
      this.effects.clearDecals();
      if (first) await this.prepare(assets);
      else this.setQuality(this.quality);
      this.viewmodel.setPlace(this.world.scene.environment, shareProbes(this.world.probes!, MAPS[id]), sunOf(MAPS[id]) ? LIGHT.gunFill.outdoors : LIGHT.gunFill.indoors);
      await breathe();
      await warmUp(this.gl, this.post!, [[this.world.scene, this.camera], [this.viewmodel.scene, this.viewmodel.camera]], (on) => {
        for (const b of this.bodies) b.show(on);
        this.effects.show(on);
        this.viewmodel.show(on);
        this.bomb.root.visible = on;
        this.world.opened(on);
        this.floor.warm(on);
        this.nades.warm(on);
      });
      this.map = id;
      this.newYear(this.party);
    }
  }

  /** Soldiers, guns and hands, which every map uses. */
  private async prepare(assets: Assets): Promise<void> {
    const { soldier, woman } = assets;
    // Both wear the same gloves. Their pictures are in his file only.
    const parts = (scene: THREE.Object3D, name: string): THREE.Mesh[] => {
      const out: THREE.Mesh[] = [];
      scene.traverse((o) => void (o instanceof THREE.Mesh && (o.material as THREE.Material).name === name && out.push(o)));
      return out;
    };
    const glove = parts(soldier.scene, 'soldier-glove')[0];
    if (glove) for (const o of parts(woman.scene, 'woman-glove')) o.material = glove.material as THREE.Material;
    // Nobody has to wait for the film of the explosions. Until it is here they are only light and stones.
    void loadPicture('/assets/blast.webp').then((film) => this.effects.blasts.film(film)).catch((e: unknown) => console.warn(e));
    this.wardrobe.setHair(assets.hair, { male: measure(soldier.scene), female: measure(woman.scene) });
    this.viewmodel.setModels(soldier, assets, this.wardrobe);
    this.floor.setModels(assets);
    await breathe();
    // She moves like him, but her joints stay where hers are.
    const hers = soldier.animations.map((c) => new THREE.AnimationClip(c.name, c.duration, c.tracks.filter((t) => t.name.endsWith('.quaternion') || t.name.endsWith('Pelvis.position'))));
    const still = { male: soldier, female: { ...woman, animations: hers } } as const;
    this.another = (kind) => {
      const body = new OpponentModel(kind);
      body.setModel({ ...still[kind], scene: clone(still[kind].scene) as THREE.Group }, assets, this.wardrobe);
      this.world.scene.add(body.root);
      this.bodies.push(body);
      return body;
    };
    // One of each kind and team, so that every material is ready before somebody is seen. One of them has hair.
    for (const team of [0, 1] as const) this.another(BODIES[team]).dress(team, { ...DEFAULT_LOOK, body: BODIES[team], hair: 1 + team });
    await breathe();
    this.setQuality(this.quality);
  }

  /** Everything that a map needs is there. */
  has(map: MapId): boolean {
    return this.map === map;
  }

  /** The body of this player on screen, if there is one. */
  bodyOf(seat: number): OpponentModel | null {
    return this.bySeat.get(seat) ?? null;
  }

  /** Draws exactly these people. The body of somebody who has gone out of sight is free for the next one. */
  people(views: ReadonlyMap<number, BodyView>, dress: (seat: number) => Dress, seconds: number): void {
    for (const [seat, body] of this.bySeat) {
      if (views.has(seat)) continue;
      body.update(null, seconds);
      this.bySeat.delete(seat);
    }
    for (const [seat, view] of views) {
      const { team, look } = dress(seat);
      let body = this.bySeat.get(seat);
      if (body?.kind !== look.body) {
        // Nobody yet, or somebody has just chosen the other one.
        body?.update(null, seconds);
        const taken = new Set(this.bySeat.values());
        const free = this.bodies.find((b) => b.kind === look.body && !taken.has(b)) ?? this.another?.(look.body);
        if (!free) continue;
        this.bySeat.set(seat, (body = free));
      }
      body.dress(team, look);
      body.update(view, seconds);
    }
  }

  private fit(): void {
    const q = QUALITY[this.quality];
    this.gl.setPixelRatio(this.phone ? Math.min(devicePixelRatio, q.phonePixelRatio) : Math.min(devicePixelRatio, q.maxPixelRatio) * q.renderScale);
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
    this.shadows(true);
    if (q.shadowMap > 0 && key.shadow.mapSize.x !== q.shadowMap) {
      key.shadow.mapSize.set(q.shadowMap, q.shadowMap);
      key.shadow.map?.dispose();
      key.shadow.map = null;
    }
    this.world.shafts.root.visible = quality !== 'low';
    this.world.mirror.share = this.phone ? 0 : SURFACE.mirror[quality];
    surfaceUniforms.wearFine.value = quality === 'low' ? 0 : 1;
    this.post?.dispose();
    this.post = null;
    this.fit();
    this.post = createPost(this.gl, { world: this.world.scene, camera: this.camera, gun: this.viewmodel.scene, gunCamera: this.viewmodel.camera }, quality, this.phone);
  }

  /** Close to a face the shadow of an arm is too coarse. */
  shadows(on: boolean): void {
    this.world.key.shadow.intensity = on && QUALITY[this.quality].shadowMap > 0 ? this.world.shade : 0;
  }

  /** Whether this battle has the decoration for Chinese New Year. */
  newYear(on: boolean): void {
    this.party = on;
    const map = on ? this.map : null;
    if (map === this.hung) return;
    this.hung = map;
    this.world.festive.show(map, map !== null && sunOf(MAPS[map]) !== null).catch((e: unknown) => console.warn(e));
  }

  /** After a flashbang: white 0 to 1. The picture itself is far too bright then, as for real eyes. */
  dazzle(white: number): void {
    this.gl.toneMappingExposure = this.exposure * (1 + FX.dazzle * white * white);
  }

  /** Whether the last picture was one from above. */
  private open = false;

  /**
   * From above: nothing over ABOVE.cutM is drawn. The near end of what the camera sees is laid along that height, so no
   * material has to change. (E. Lengyel, "Oblique View Frustum Depth Projection and Clipping".)
   */
  cut(on: boolean): void {
    const { camera } = this;
    if (on !== this.open) {
      this.open = on;
      this.world.opened(on);
      // It reckons distances with the usual frustum.
      for (const pass of this.post?.passes ?? []) if (pass instanceof N8AOPostPass) pass.enabled = !on;
      camera.updateProjectionMatrix();
    }
    if (!on) return;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    const plane = this.lid.set(this.down.set(0, -1, 0), ABOVE.cutM).applyMatrix4(camera.matrixWorldInverse);
    const c = this.c.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const p = camera.projectionMatrix.elements;
    const q = this.q.set((Math.sign(c.x) + p[8]!) / p[0]!, (Math.sign(c.y) + p[9]!) / p[5]!, -1, (1 + p[10]!) / p[14]!);
    c.multiplyScalar(2 / c.dot(q));
    [p[2], p[6], p[10], p[14]] = [c.x, c.y, c.z + 1, c.w];
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  }
  private readonly lid = new THREE.Plane();
  private readonly down = new THREE.Vector3();
  private readonly c = new THREE.Vector4();
  private readonly q = new THREE.Vector4();

  draw(): void {
    if (!this.map || !this.post) return;
    this.gl.info.reset();
    // From above the lids lie on the walls, and a reflection would only show them from below.
    if (!this.open) this.world.mirror.draw(this.gl, this.world.scene, this.camera);
    else mirrorUniforms.mirrorOn.value = 0;
    this.post.render();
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
