/* A page for looking at the graphics without a match. Used by tools/look/run.mjs only. */
import * as THREE from 'three';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';
import { trace } from '../../src/shared/collision.ts';
import { MAPS, type MapId } from '../../src/shared/map.ts';
import { navOf } from '../../src/shared/nav.ts';
import { DEFAULT_LOOK, type Look } from '../../src/shared/look.ts';
import type { Item } from '../../src/shared/protocol.ts';
import type { Team } from '../../src/shared/config.ts';
import type { BodyView } from '../../src/client/net/interpolation.ts';
import { clamp } from '../../src/shared/math.ts';
import { freshPlayer } from '../../src/shared/player.ts';
import { Renderer } from '../../src/client/render/renderer.ts';
import { hitboxes, type Pose } from '../../src/shared/hitboxes.ts';
import { FESTIVE, GRENADE, isPrimary, KNIFE, MOVE, VIEW, WEAPONS, type Quality, type Slot, type ThrownSlot } from '../../src/shared/config.ts';
import { flightOf } from '../../src/shared/grenade.ts';
import { ACTION } from '../../src/shared/weapons.ts';

const params = new URLSearchParams(location.search);
const r = new Renderer(document.querySelector('canvas')!, (params.get('quality') ?? 'medium') as Quality);
const mapId = (params.get('map') ?? 'depot') as MapId;
const MAP = MAPS[mapId];
const p = freshPlayer(MAP.spawns[0]);
/** The soldier in the pictures sits in this place. */
let dress: { team: Team; look: Look } = { team: 1, look: DEFAULT_LOOK };
const SEAT = 5;
const person = (view: Partial<BodyView> | null, seconds: number): void => r.people(new Map(view ? [[SEAT, { seat: SEAT, hp: 100, busy: false, ...view } as BodyView]] : []), () => dress, seconds);
const soldier = () => r.bodyOf(SEAT)!;
export interface Shot {
  at: [number, number, number];
  yaw: number;
  pitch?: number;
  slot?: Slot;
  /** Share of the reload that has passed. */
  reload?: number;
  noGun?: boolean;
  /** Without shadows, as on the pages for face and hair. */
  flat?: boolean;
  /** Our own sleeves and guns. */
  look?: Partial<Look>;
  /** No bullets left in the magazine. */
  empty?: boolean;
  /** Draws the hitboxes over the opponent. */
  boxes?: boolean;
  fire?: boolean;
  /** Milliseconds since the last shot, for the bolt of the sniper. */
  since?: number;
  /** Guns on the floor. */
  items?: Item[];
  /** How far the gun is at the eye, 0 to 1. The world comes closer with it. */
  aim?: number;
  /** Milliseconds since a slice with the knife began. */
  slice?: number;
  /** Milliseconds since the pin was pulled, and since the throw. */
  pin?: number;
  gone?: number;
  /** We sprint. */
  sprint?: boolean;
  /** Grenades on the floor or in the air, and one that has gone off so many milliseconds ago. */
  nades?: { slot: ThrownSlot; at: [number, number, number]; still?: boolean }[];
  bang?: { at: [number, number, number]; flash?: boolean; ms: number };
  /** The decoration for Chinese New Year, and for how many seconds its fireworks have been going. */
  newYear?: number;
  /** Blinded by a flashbang, 0 to 1. */
  white?: number;
  /** Bullets that hit the map: where from and where to. */
  hits?: [[number, number, number], [number, number, number]][];
  /** A planted bomb. blast: milliseconds since it has gone off. */
  bomb?: [number, number, number];
  blast?: number;
  /** Seconds after the last hit. */
  after?: number;
  /** Looks at our own gun from another place: position and target, seen from the eye. */
  from?: [[number, number, number], [number, number, number]];
  foe?: { x: number; y: number; z: number; yaw: number; pitch?: number; crouch?: number; slot?: Slot; alive?: boolean; vx?: number; vz?: number; seconds?: number; reload?: number; slice?: number; toss?: number; bare?: boolean; busy?: boolean; team?: Team; look?: Partial<Look> };
}
const actions = { reload: 1, ticks: [150, 126, 1, 198, 312, 1, 1] } as const;
const overlay = new THREE.Group();
const see = { head: 0xff4040, chest: 0xffd040, stomach: 0x40ff60, legs: 0x40a0ff } as const;
function drawBoxes(pose: Pose): void {
  r.world.scene.add(overlay);
  for (const c of hitboxes(pose)) {
    const [a, b] = [new THREE.Vector3(...c.a), new THREE.Vector3(...c.b)];
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(c.r, a.distanceTo(b), 6, 12), new THREE.MeshBasicMaterial({ color: see[c.part], transparent: true, opacity: 0.55, depthTest: false }));
    m.position.lerpVectors(a, b, 0.5);
    if (a.distanceTo(b) > 0) m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.sub(a).normalize());
    overlay.add(m);
  }
}
/** Height of the lowest and highest point of the opponent's body, and where the head is. */
function measure(): { low: number; high: number; head: number[] } {
  const v = new THREE.Vector3();
  let [low, high] = [9, -9];
  soldier().root.traverse((o) => {
    if (!(o instanceof THREE.SkinnedMesh) || !o.visible) return;
    for (let i = 0; i < o.geometry.attributes.position!.count; i++) {
      o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld);
      low = Math.min(low, v.y);
      high = Math.max(high, v.y);
    }
  });
  const head = soldier().root.getObjectByName('Bip01_Head')!.getWorldPosition(v);
  return { low, high, head: soldier().root.worldToLocal(head).toArray() };
}
/** What the soldier shows at a point of its skin. Helmet and face are the head; the collar and the neck are not. */
const SHOWN = ['air', 'head', 'neck', 'body'] as const;
/** Corners in the world, nine numbers for each triangle, and what each triangle belongs to, as a place in SHOWN. */
function skin(): { corners: Float32Array; shown: number[] } {
  const corners: number[] = [];
  const shown: number[] = [];
  const v = new THREE.Vector3();
  soldier().root.updateMatrixWorld(true);
  soldier().root.traverse((o) => {
    if (!(o instanceof THREE.SkinnedMesh) || !o.visible) return;
    const { index, attributes } = o.geometry as THREE.BufferGeometry;
    const [joint, weight] = [attributes.skinIndex!, attributes.skinWeight!];
    const names = o.skeleton.bones.map((b: THREE.Bone) => b.name);
    const body = /^Bip01_(Pelvis|Spine\d?|[LR]_.*)$/;
    const all = [...Array(attributes.position!.count).keys()];
    const part = all.map((i) => {
      let best = 0;
      for (let k = 1; k < 4; k++) if (weight.getComponent(i, k) > weight.getComponent(i, best)) best = k;
      const bone = names[joint.getComponent(i, best)]!;
      return body.test(bone) ? 3 : bone === 'Bip01_Neck' ? 2 : 1;
    });
    const at = all.map((i) => o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld).toArray());
    for (let i = 0; i < index!.count; i += 3) {
      const three = [0, 1, 2].map((k) => index!.getX(i + k));
      for (const k of three) corners.push(...at[k]!);
      const parts = three.map((k) => part[k]!);
      shown.push(parts.filter((x) => x === 1).length > 1 ? 1 : parts.includes(3) ? 3 : 2);
    }
  });
  return { corners: new Float32Array(corners), shown };
}
/** What can be seen at the head from some places: straight lines 1 cm apart, HALF to each side of its middle. */
export interface HeadCheck { foe: NonNullable<Shot['foe']>; from: [number, number, number][] }
const HALF = 26;
function heads({ foe: f, from }: HeadCheck): { centre: number[]; size: number[]; views: { aim: number[]; cells: string }[] } {
  person(null, 0);
  dress = { team: 1, look: { ...DEFAULT_LOOK, ...f.look } };
  const steps = Math.round((f.seconds ?? 1) * 60);
  const view = { y: f.y, yaw: f.yaw, pitch: f.pitch ?? 0, crouch: f.crouch ?? 0, slot: f.slot ?? 0, alive: true, helmet: !f.bare, tick: 0, x: 0, z: 0 };
  // A long reload begins at the very first step, and somebody has to be there for it.
  person(view, 0);
  for (let i = -60; i <= steps; i++) {
    const t = (i - steps) / 60;
    Object.assign(view, { x: f.x + (f.vx ?? 0) * t, z: f.z + (f.vz ?? 0) * t });
    if (f.reload !== undefined && i === steps - Math.round(f.reload * actions.ticks[f.slot ?? 0]!)) soldier().reload();
    person(view, 1 / 60);
  }
  const { corners: c, shown } = skin();
  // The head in the player's own space: middle and size of the box around it.
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  shown.forEach((x, i) => { if (x === 1) for (let k = 0; k < 9; k += 3) box.expandByPoint(soldier().root.worldToLocal(v.fromArray(c, i * 9 + k))); });
  const centre = box.getCenter(new THREE.Vector3());
  const aim = soldier().root.localToWorld(centre.clone());
  const wide = 2 * HALF + 1;
  const views = from.map((eye) => {
    const dir = aim.clone().sub(v.fromArray(eye));
    const far = dir.length();
    dir.normalize();
    const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
    const up = new THREE.Vector3().crossVectors(right, dir);
    // Every triangle is laid on the grid of lines. The nearest one wins, as on a screen.
    const [cells, near] = [new Uint8Array(wide * wide), new Float32Array(wide * wide)];
    const p = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (let i = 0; i < shown.length; i++) {
      for (let k = 0; k < 9; k += 3) {
        v.fromArray(c, i * 9 + k).sub(EYE.fromArray(eye));
        const depth = v.dot(dir);
        p[k] = (v.dot(right) / depth) * far * 100 + HALF;
        p[k + 1] = (v.dot(up) / depth) * far * 100 + HALF;
        p[k + 2] = 1 / depth;
      }
      const [ax, ay, az, bx, by, bz, dx, dy, dz] = p as [number, number, number, number, number, number, number, number, number];
      const area = (bx - ax) * (dy - ay) - (dx - ax) * (by - ay);
      if (Math.abs(area) < 1e-9) continue;
      const [x1, y1] = [Math.min(2 * HALF, Math.floor(Math.max(ax, bx, dx))), Math.min(2 * HALF, Math.floor(Math.max(ay, by, dy)))];
      for (let y = Math.max(0, Math.ceil(Math.min(ay, by, dy))); y <= y1; y++) {
        for (let x = Math.max(0, Math.ceil(Math.min(ax, bx, dx))); x <= x1; x++) {
          const wb = ((x - ax) * (dy - ay) - (dx - ax) * (y - ay)) / area;
          const wd = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / area;
          if (wb < 0 || wd < 0 || wb + wd > 1) continue;
          const close = az + (bz - az) * wb + (dz - az) * wd;
          const at = y * wide + x;
          if (close > near[at]!) [near[at], cells[at]] = [close, shown[i]!];
        }
      }
    }
    return { aim: aim.toArray(), cells: cells.join('') };
  });
  return { centre: centre.toArray(), size: box.getSize(new THREE.Vector3()).toArray(), views };
}
const EYE = new THREE.Vector3();
function look(s: Shot): void {
  overlay.clear();
  r.effects.clearDecals();
  r.newYear(s.newYear !== undefined);
  r.dazzle(s.white ?? 0);
  document.body.style.setProperty('--white', String(s.white ?? 0));
  for (let i = 0; i < (s.newYear ?? 0) * 60; i++) r.world.festive.update(1 / 60, true);
  r.camera.position.set(...s.at);
  r.camera.rotation.set(s.pitch ?? 0, s.yaw, 0);
  const zoom = 1 + ((WEAPONS[s.slot ?? 0].aim?.zoom ?? 1) - 1) * (s.aim ?? 0);
  r.camera.fov = (Math.atan(Math.tan((VIEW.fovVertical * Math.PI) / 360) / zoom) * 360) / Math.PI;
  r.camera.updateProjectionMatrix();
  r.camera.updateMatrixWorld(true);
  Object.assign(p, { hp: 100, grounded: true, vx: 0, vz: 0, slot: s.slot ?? 0, action: s.reload === undefined ? 0 : actions.reload, actionTicks: 0 });
  if (isPrimary(p.slot)) p.primary = p.slot;
  p.mags = s.empty ? [0, 0] : [30, 13];
  if (s.sprint) p.vz = -WEAPONS[p.slot].runSpeed * MOVE.sprint;
  if (s.reload !== undefined) p.actionTicks = Math.round((1 - s.reload) * actions.ticks[p.slot]!);
  const action = p.action;
  p.action = 0;
  for (let i = 0; i < 40; i++) {
    if (i === 39) p.action = action;
    r.viewmodel.update(p, s.yaw, s.pitch ?? 0, r.camera, i < 39 ? 200 : 0.001, false, s.aim);
  }
  if (s.fire) {
    r.viewmodel.fired(p.slot);
    r.viewmodel.update(p, s.yaw, s.pitch ?? 0, r.camera, 16, false, s.aim);
    r.effects.light(0, r.viewmodel.muzzle);
  }
  if (s.since !== undefined) {
    r.viewmodel.fired(p.slot);
    r.viewmodel.update(p, s.yaw, s.pitch ?? 0, r.camera, s.since, false, s.aim);
  }
  r.floor.show(s.items ?? []);
  if (s.slice !== undefined) {
    r.viewmodel.fired(KNIFE);
    r.viewmodel.update(p, s.yaw, s.pitch ?? 0, r.camera, s.slice, false);
  }
  if (s.pin !== undefined || s.gone !== undefined) {
    // The moment of the pin, then the time since, then the throw and the time since that.
    p.action = ACTION.pin;
    r.viewmodel.update(p, s.yaw, s.pitch ?? 0, r.camera, 0.001, false);
    r.viewmodel.update(p, s.yaw, s.pitch ?? 0, r.camera, s.pin ?? 400, false);
    if (s.gone !== undefined) {
      p.action = ACTION.follow;
      r.viewmodel.fired(p.slot);
      r.viewmodel.update(p, s.yaw, s.pitch ?? 0, r.camera, s.gone, false);
    }
  }
  r.nades.show((s.nades ?? []).map(({ slot, at, still }, i) => ({ id: i, seat: i, f: flightOf(slot, at, [0, 0, 0], 60, still ?? false), fuse: 60, before: at, way: i * 0.7 })), 1);
  if (s.from) {
    const c = r.viewmodel.camera;
    const to = new THREE.Vector3(...s.from[1]).applyMatrix4(r.camera.matrixWorld);
    c.position.set(...s.from[0]).applyMatrix4(r.camera.matrixWorld);
    c.lookAt(to);
    c.updateMatrixWorld(true);
  }
  if (s.noGun) r.viewmodel.scene.visible = false;
  r.shadows(!s.flat);
  const f = s.foe;
  if (f) dress = { team: f.team ?? 1, look: { ...DEFAULT_LOOK, ...f.look } };
  r.viewmodel.dress({ ...DEFAULT_LOOK, ...s.look });
  person(null, 0);
  if (f) {
    // A reload starts that long ago, so the picture shows the wanted share of it.
    const steps = Math.round((f.seconds ?? 1) * 60);
    const since = f.reload === undefined ? null : steps - Math.round(f.reload * actions.ticks[f.slot ?? 0]!);
    const view = { y: f.y, yaw: f.yaw, pitch: f.pitch ?? 0, crouch: f.crouch ?? 0, slot: f.slot ?? 0, alive: true, helmet: !f.bare, busy: f.busy ?? false, tick: 0, x: 0, z: 0 };
    for (let i = -60; i <= steps; i++) {
      const t = (i - steps) / 60;
      Object.assign(view, { x: f.x + (f.vx ?? 0) * t, z: f.z + (f.vz ?? 0) * t, alive: f.alive !== false || i < 0 });
      if (i === since) soldier().reload();
      if (f.slice !== undefined && i === steps - Math.round(f.slice * 0.06)) soldier().fired(KNIFE);
      if (f.toss !== undefined && i === steps - Math.round(f.toss * 0.06)) soldier().fired(GRENADE);
      person(view, 1 / 60);
      r.world.light(view, r.camera.position, 1 / 60);
    }
    if (s.boxes) drawBoxes(view);
  } else r.world.light(null, r.camera.position, 0);
  if (s.hits) {
    r.effects.clearDecals();
    for (const [from, to] of s.hits) {
      const d = new THREE.Vector3(...to).sub(new THREE.Vector3(...from)).normalize();
      const hit = trace(MAP.solids, from, d.toArray());
      if (hit) r.effects.impact(from, new THREE.Vector3(...from).addScaledVector(d, hit.dist).toArray());
    }
    for (let i = 0; i < (s.after ?? 0) * 60; i++) r.effects.update(1 / 60);
  }
  if (s.fire && s.foe) r.effects.muzzleFlash(soldier().muzzle);
  const [x, y, z] = s.bomb ?? [0, 0, 0];
  r.bomb.update(s.bomb && s.blast === undefined ? { state: 'planted', seat: null, x, y, z, zone: null, endTick: 0, half: false } : null, null, 1 / 60);
  if (s.bomb && s.blast !== undefined) {
    r.effects.explosion(s.bomb);
    for (let ms = 0; ms < s.blast; ms += 1000 / 60) r.effects.update(1 / 60);
  }
  if (s.bang) {
    r.effects.bang(s.bang.at, s.bang.flash ?? false);
    for (let ms = 0; ms < s.bang.ms; ms += 1000 / 60) r.effects.update(1 / 60);
  }
  r.effects.update(0.001);
  r.draw();
}
/** Bounced light on a white ball at a point, up and sideways: the number for LIGHT.reflectionBounce. */
function bounce(at: [number, number, number]): number {
  const scene = new THREE.Scene();
  const grid = r.world.probes!;
  const home = grid.parent!;
  scene.add(grid);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.1, 24, 16), new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }));
  ball.position.set(...at);
  scene.add(ball);
  const cam = new THREE.OrthographicCamera(-0.06, 0.06, 0.06, -0.06, 0.01, 2);
  cam.position.set(at[0], at[1], at[2] + 0.5);
  const target = new THREE.WebGLRenderTarget(8, 8, { type: THREE.FloatType });
  r.gl.setRenderTarget(target);
  r.gl.render(scene, cam);
  const px = new Float32Array(8 * 8 * 4);
  r.gl.readRenderTargetPixels(target, 0, 0, 8, 8, px);
  r.gl.setRenderTarget(null);
  home.add(grid);
  let sum = 0;
  for (let i = 0; i < 64; i++) sum += 0.2126 * px[i * 4]! + 0.7152 * px[i * 4 + 1]! + 0.0722 * px[i * 4 + 2]!;
  return (sum / 64) * Math.PI;
}
/** Compares the plain world picture with the one Blender rendered from the same place. Blocks of 12 x 12 pixels. */
async function compare(url: string, eye: [number, number, number], at: [number, number, number]): Promise<object> {
  const blender = await new EXRLoader().setDataType(THREE.FloatType).loadAsync(url);
  const { width: w, height: h, data } = blender.image as unknown as { width: number; height: number; data: Float32Array };
  const cam = new THREE.PerspectiveCamera(VIEW.fovVertical, w / h, 0.05, 100);
  cam.position.set(...eye);
  cam.lookAt(...at);
  const target = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType, samples: 4 });
  r.world.light(null, cam.position, 0);
  person(null, 0);
  r.effects.clearDecals();
  r.gl.setRenderTarget(target);
  r.gl.clear();
  r.gl.render(r.world.scene, cam);
  const ours = new Float32Array(w * h * 4);
  r.gl.readRenderTargetPixels(target, 0, 0, w, h, ours);
  r.gl.setRenderTarget(null);
  const channels = data.length / (w * h);
  const ratios: number[] = [];
  const picture = document.createElement('canvas');
  [picture.width, picture.height] = [Math.floor(w / 12), Math.floor(h / 12)];
  const g = picture.getContext('2d')!;
  const B = 12;
  for (let y = 0; y + B <= h; y += B) {
    for (let x = 0; x + B <= w; x += B) {
      let [a, b] = [0, 0];
      for (let j = y; j < y + B; j++) {
        for (let i = x; i < x + B; i++) {
          const [p, q] = [(j * w + i) * 4, (j * w + i) * channels];
          a += 0.2126 * ours[p]! + 0.7152 * ours[p + 1]! + 0.0722 * ours[p + 2]!;
          b += 0.2126 * data[q]! + 0.7152 * data[q + 1]! + 0.0722 * data[q + 2]!;
        }
      }
      // Red is darker than Blender's picture, blue is brighter, grey is equal.
      const d = Math.log2(a / b);
      g.fillStyle = `rgb(${128 + clamp(-d, 0, 1) * 127},${128 - Math.min(1, Math.abs(d)) * 100},${128 + clamp(d, 0, 1) * 127})`;
      g.fillRect(x / B, h / B - 1 - y / B, 1, 1);
      // Lamps themselves are pure white in both and would hide differences on the walls.
      if (b / (B * B) < 2 && b / (B * B) > 0.004) ratios.push(a / b);
    }
  }
  ratios.sort((a, b) => a - b);
  const at_ = (q: number): number => +ratios[Math.floor(q * (ratios.length - 1))]!.toFixed(3);
  return { blocks: ratios.length, p5: at_(0.05), p25: at_(0.25), median: at_(0.5), p75: at_(0.75), p95: at_(0.95), picture: picture.toDataURL() };
}
/** Megabytes of pictures on the graphics chip, from the files' own sizes. */
function pictures(): number {
  const seen = new Set<THREE.Texture>();
  for (const scene of [r.world.scene, r.viewmodel.scene]) {
    scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (m) for (const v of Object.values(m)) if (v instanceof THREE.Texture) seen.add(v);
    });
  }
  let bytes = 0;
  // Two textures can share one picture.
  const sources = new Set<unknown>();
  for (const t of seen) {
    if (sources.has(t.source)) continue;
    sources.add(t.source);
    const mips = t.mipmaps as { data: ArrayBufferView }[] | undefined;
    const image = t.image as { width: number; height: number };
    if ((t as THREE.CompressedTexture).isCompressedTexture && mips?.length) for (const m of mips) bytes += m.data.byteLength;
    else bytes += image.width * image.height * (t.type === THREE.HalfFloatType ? 8 : 4) * (t.generateMipmaps ? 4 / 3 : 1);
  }
  return bytes / 1e6;
}
/** What is really drawn of the map, for looks along a line: no players, no light boxes, no paint, no decoration. */
function drawnMap(): (from: THREE.Vector3, dir: THREE.Vector3, far: number, out?: THREE.Vector3) => number {
  const meshes: THREE.Mesh[] = [];
  r.world.scene.updateMatrixWorld(true);
  r.world.scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && (m.material as THREE.MeshStandardMaterial).lightMap) meshes.push(m);
  });
  // Triangles in columns of two metres, or every look would try all of them.
  const CELL = 2;
  const columns = new Map<string, number[]>();
  const corners: number[] = [];
  const v = new THREE.Vector3();
  for (const m of meshes) {
    const at = m.geometry.getAttribute('position');
    const index = m.geometry.getIndex()!;
    for (let i = 0; i < index.count; i += 3) {
      const start = corners.length;
      let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
      for (let k = 0; k < 3; k++) {
        v.fromBufferAttribute(at, index.getX(i + k)).applyMatrix4(m.matrixWorld);
        corners.push(v.x, v.y, v.z);
        [x0, x1, z0, z1] = [Math.min(x0, v.x), Math.max(x1, v.x), Math.min(z0, v.z), Math.max(z1, v.z)];
      }
      for (let x = Math.floor(x0 / CELL); x <= Math.floor(x1 / CELL); x++) for (let z = Math.floor(z0 / CELL); z <= Math.floor(z1 / CELL); z++) {
        const key = `${x},${z}`;
        (columns.get(key) ?? columns.set(key, []).get(key)!).push(start);
      }
    }
  }
  const [A, B, C, hit] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const ray = new THREE.Ray();
  return (from, dir, far, out) => {
    ray.set(from, dir);
    let best = far;
    let which = -1;
    const tried = new Set<string>();
    for (let t = 0; t <= Math.min(best + CELL, far); t += 0.05) {
      const key = `${Math.floor((from.x + dir.x * t) / CELL)},${Math.floor((from.z + dir.z * t) / CELL)}`;
      if (tried.has(key)) continue;
      tried.add(key);
      for (const c of columns.get(key) ?? []) {
        // From the front only, as the graphics chip draws them.
        if (!ray.intersectTriangle(A.fromArray(corners, c), B.fromArray(corners, c + 3), C.fromArray(corners, c + 6), true, hit)) continue;
        const d = hit.distanceTo(from);
        if (d < best) [best, which] = [d, c];
      }
    }
    if (out && which >= 0) new THREE.Triangle(A.fromArray(corners, which), B.fromArray(corners, which + 3), C.fromArray(corners, which + 6)).getNormal(out);
    return best;
  };
}
/**
 * Looks from many places in all directions and compares the picture with the walls that stop players and bullets.
 * Finds holes, walls that are drawn elsewhere, and things that look solid but are not. off is in metres.
 */
function gaps(looks: number, off: number): { compared: number; list: string[] } {
  const places = navOf(MAP).reachable();
  const seen = drawnMap();
  let seed = 11;
  const random = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const wrong = new Map<string, { n: number; solid: number; drawn: number; first: string }>();
  const [from, dir] = [new THREE.Vector3(), new THREE.Vector3()];
  const show = (p: number[]): string => p.map((n) => n.toFixed(2)).join(' ');
  let compared = 0;
  for (let i = 0; i < looks; i++) {
    const [x, y, z] = places[Math.floor(random() * places.length)]!;
    const turn = random() * 2 * Math.PI;
    from.set(x, y + 0.4 + random() * 1.25, z);
    dir.set(Math.cos(turn), random() * 0.24 - 0.12, Math.sin(turn)).normalize();
    const solid = trace(MAP.solids, from.toArray(), dir.toArray());
    if (!solid) continue;
    compared++;
    const drawn = seen(from, dir, solid.dist + 6);
    if (Math.abs(drawn - solid.dist) <= off) continue;
    const spot = from.clone().addScaledVector(dir, Math.min(drawn, solid.dist));
    const key = `${solid.solid.id} near ${[spot.x, spot.z].map((n) => Math.round(n / 2) * 2).join(', ')}`;
    const w = wrong.get(key) ?? wrong.set(key, { n: 0, solid: 0, drawn: 0, first: `${show(from.toArray())} to ${show(from.clone().addScaledVector(dir, solid.dist).toArray())}` }).get(key)!;
    w.n++;
    w.solid += solid.dist;
    w.drawn += drawn;
  }
  return { compared, list: [...wrong].sort((a, b) => b[1].n - a[1].n).map(([k, w]) => `${w.n} x ${k}: ${w.drawn > w.solid ? 'drawn' : 'solid'} ${(Math.abs(w.drawn - w.solid) / w.n).toFixed(2)} m behind, first seen from ${w.first}`) };
}
/** How bright white paper is at a place on a wall, from the light that is baked into the walls. */
function lightOn(at: THREE.Vector3, out: THREE.Vector3): number[] {
  const back: [THREE.Mesh, THREE.Material | THREE.Material[], boolean][] = [];
  r.world.scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    back.push([m, m.material, m.visible]);
    const lit = m.material as THREE.MeshStandardMaterial;
    if (lit.lightMap) m.material = new THREE.MeshBasicMaterial({ lightMap: lit.lightMap, lightMapIntensity: lit.lightMapIntensity });
    else m.visible = false;
  });
  const cam = new THREE.OrthographicCamera(-0.3, 0.3, 0.3, -0.3, 0.01, 0.6);
  cam.position.copy(at).addScaledVector(out, 0.4);
  cam.lookAt(at);
  const target = new THREE.WebGLRenderTarget(8, 8, { type: THREE.FloatType });
  r.gl.setRenderTarget(target);
  r.gl.clear();
  r.gl.render(r.world.scene, cam);
  const px = new Float32Array(8 * 8 * 4);
  r.gl.readRenderTargetPixels(target, 0, 0, 8, 8, px);
  r.gl.setRenderTarget(null);
  target.dispose();
  for (const [m, was, seen] of back) [m.material, m.visible] = [was, seen];
  return [0, 1, 2].map((c) => +(px.reduce((sum, v, i) => (i % 4 === c ? sum + v : sum), 0) / 64).toFixed(3));
}
/**
 * Finds places for the Chinese New Year decoration: ropes from wall to wall, and flat pieces of wall for the papers.
 * Nothing hangs where a player can touch it, or between two players who can see each other.
 */
function festive(want: { ropes: number; doors: number; papers: number; years: number; high: number[] }): object {
  const seen = drawnMap();
  const nodes = navOf(MAP).reachable().map((p) => new THREE.Vector3(...(p as [number, number, number])));
  const down = new THREE.Vector3(0, -1, 0);
  const DROP = 0.16 + FESTIVE.lanternM * 0.78 + FESTIVE.tasselM;
  // The eyes and the head of somebody who stands or jumps. Only high places can have a lantern between them.
  const people = nodes.filter((n) => n.y > 0.4).filter((_, i) => i % 3 === 0);
  const all = nodes.filter((_, i) => i % 5 === 0);
  const between = (p: THREE.Vector3): boolean => {
    const line = new THREE.Line3();
    const near = new THREE.Vector3();
    const middle = p.clone().setY(p.y - DROP * 0.6);
    for (const a of people) for (const b of all) for (const [ya, yb] of [[1.65, 1.8], [2.5, 1.8], [1.65, 2.7]] as const) {
      line.start.copy(a).setY(a.y + ya);
      line.end.copy(b).setY(b.y + yb);
      line.closestPointToPoint(middle, true, near);
      if (near.distanceTo(middle) < 0.5) return true;
    }
    return false;
  };
  const ropes: { a: THREE.Vector3; b: THREE.Vector3; middle: THREE.Vector3; long: number }[] = [];
  const [na, nb] = [new THREE.Vector3(), new THREE.Vector3()];
  for (const n of nodes) for (const [dx, dz] of [[1, 0], [0, 1]] as const) for (const high of want.high) {
    const from = n.clone().setY(high);
    const dir = new THREE.Vector3(dx, 0, dz);
    const back = dir.clone().negate();
    const [d, e] = [seen(from, dir, 20, na), seen(from, back, 20, nb)];
    const long = d + e;
    if (d >= 20 || e >= 20 || long < 4.5 || long > 17 || na.dot(dir) > -0.95 || nb.dot(back) > -0.95) continue;
    // Also a wall a little higher and lower, not only an edge.
    if ([-0.25, 0.2].some((y) => Math.abs(seen(from.clone().setY(high + y), dir, 20) - d) > 0.3 || Math.abs(seen(from.clone().setY(high + y), back, 20) - e) > 0.3)) continue;
    const [a, b] = [from.clone().addScaledVector(back, e), from.clone().addScaledVector(dir, d)];
    const count = Math.max(1, Math.round(long / FESTIVE.everyM) - 1);
    let free = true;
    for (let i = 1; i <= count && free; i++) {
      const t = i / (count + 1);
      const p = a.clone().lerp(b, t).setY(high - 4 * t * (1 - t) * long * FESTIVE.sag);
      const low = p.y - DROP;
      free = low - (p.y - (trace(MAP.solids, p.toArray(), [0, -1, 0])?.dist ?? p.y)) >= FESTIVE.lowestM && seen(p, down, 8) >= low - FESTIVE.lowestM + DROP
        && [0, 1, 2, 3, 4, 5].every((k) => seen(p.clone().setY(p.y - 0.35), new THREE.Vector3(Math.cos((k * Math.PI) / 3), 0, Math.sin((k * Math.PI) / 3)), 1) > 0.5)
        && !between(p);
    }
    if (free) ropes.push({ a, b, middle: a.clone().lerp(b, 0.5), long });
  }
  // Flat pieces of wall. w and h of the paper; up: its middle above the ground.
  const walls = (w: number, h: number, up: number): { at: THREE.Vector3; out: THREE.Vector3 }[] => {
    const found = new Map<string, { at: THREE.Vector3; out: THREE.Vector3 }>();
    const out = new THREE.Vector3();
    for (const n of nodes) for (let k = 0; k < 8; k++) {
      const dir = new THREE.Vector3(Math.cos((k * Math.PI) / 4), 0, Math.sin((k * Math.PI) / 4));
      const from = n.clone().setY(n.y + up);
      const d = seen(from, dir, 4, out);
      if (d >= 4 || Math.abs(out.y) > 0.03) continue;
      out.setY(0).normalize();
      const at = from.addScaledVector(dir, d);
      const key = `${Math.round(at.x * 2)},${Math.round(at.z * 2)},${Math.round(out.x)},${Math.round(out.z)}`;
      if (found.has(key)) continue;
      const side = new THREE.Vector3(out.z, 0, -out.x);
      const wall = out.clone().negate();
      const normal = new THREE.Vector3();
      let flat = true;
      for (let i = -4; i <= 4 && flat; i++) for (let j = -3; j <= 3 && flat; j++) {
        const p = at.clone().addScaledVector(out, 0.5).addScaledVector(side, (i / 8) * w).setY(at.y + (j / 6) * h);
        // A container can stand in front of the wall. From within it nothing of it is seen.
        flat = Math.abs(seen(p, wall, 1, normal) - 0.5) < 0.012 && normal.dot(out) > 0.995
          && !MAP.solids.some(({ min, max }) => p.x > min[0] && p.x < max[0] && p.y > min[1] && p.y < max[1] && p.z > min[2] && p.z < max[2]);
      }
      if (flat) found.set(key, { at, out: out.clone() });
    }
    return [...found.values()];
  };
  const spot = (p: THREE.Vector3): THREE.Vector3 => p.clone().setY(0);
  const zones = MAP.zones.map(({ at: [x0, z0, x1, z1] }) => new THREE.Vector3((x0 + x1) / 2, 0, (z0 + z1) / 2));
  /** The nearest to each bomb site first, then always the one that is farthest from all others. */
  function choose<T>(list: T[], n: number, where: (t: T) => THREE.Vector3, apart: number, taken: THREE.Vector3[] = []): T[] {
    const chosen: T[] = [];
    const far = (t: T): number => Math.min(99, ...taken.map((o) => o.distanceTo(where(t)) * 2), ...chosen.map((o) => where(o).distanceTo(where(t))));
    for (const z of zones) {
      const best = list.filter((t) => far(t) >= apart).sort((a, b) => where(a).distanceTo(z) - where(b).distanceTo(z))[0];
      if (best && where(best).distanceTo(z) < 12 && chosen.length < n) chosen.push(best);
    }
    while (chosen.length < n) {
      const best = list.map((t) => [far(t), t] as const).sort((a, b) => b[0] - a[0])[0];
      if (!best || best[0] < apart) break;
      chosen.push(best[1]);
    }
    return chosen;
  }
  const n2 = (v: number): number => +v.toFixed(2);
  const taken: THREE.Vector3[] = [];
  const papers = (w: number, h: number, up: number, n: number, apart: number): number[][] => {
    const list = choose(walls(w, h, up), n, ({ at }) => spot(at), apart, taken);
    taken.push(...list.map(({ at }) => spot(at)));
    return list.map(({ at, out }) => [n2(at.x), n2(at.y), n2(at.z), +Math.atan2(out.x, out.z).toFixed(3), ...lightOn(at, out)]);
  };
  const years = papers(FESTIVE.yearM + 0.1, FESTIVE.yearM + 0.1, 2.3, want.years, 10);
  const doors = papers(2.4, 2.2, 1.6, want.doors, 7);
  const single = papers(1.1, 1.1, 1.75, want.papers, 4.5);
  const hung = choose(ropes, want.ropes, ({ middle }) => spot(middle), 4.5);
  return { found: ropes.length, plan: { ropes: hung.map(({ a, b }) => [...a.toArray(), ...b.toArray()].map(n2)), doors, papers: single, years } };
}
/** For finding out where a difference comes from: leaves out dirt and small dark corners, or uses other light pictures. */
async function plain(o: { ao?: number; map?: string; props?: string; reflections?: number }): Promise<void> {
  const load = (u?: string): Promise<THREE.Texture | null> => (u ? new EXRLoader().setDataType(THREE.HalfFloatType).loadAsync(u) : Promise.resolve(null));
  const light = { map: await load(o.map), props: await load(o.props) };
  if (o.reflections !== undefined) r.world.scene.environmentIntensity = o.reflections;
  r.world.scene.traverse((x) => {
    const m = (x as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (!m?.lightMap) return;
    if (o.ao !== undefined) m.aoMapIntensity = o.ao;
    for (let up: THREE.Object3D | null = x; up; up = up.parent) {
      const t = up.name === 'map' || up.name === 'props' ? light[up.name] : null;
      if (!t) continue;
      const old = m.lightMap;
      t.channel = old.channel;
      t.repeat.copy(old.repeat);
      t.offset.copy(old.offset);
      [t.wrapS, t.wrapT, t.minFilter, t.magFilter, t.generateMipmaps] = [old.wrapS, old.wrapT, old.minFilter, old.magFilter, false];
      t.needsUpdate = true;
      m.lightMap = t;
    }
  });
}
Object.assign(window, { festive, gaps, heads, SHOWN, plain, pictures, compare, bounce, measure, look, r, THREE, loading: r.want(mapId, () => {}) });
