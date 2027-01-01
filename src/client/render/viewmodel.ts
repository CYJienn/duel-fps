import * as THREE from 'three';
import type { LightProbeGridWebGL } from 'three/addons/lighting/LightProbeGridWebGL.js';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { FX, isGun, isPrimary, isThrown, KNIFE, LIGHT, PISTOL, SNIPER, SOUND, WEAPONS, type Slot } from '../../shared/config.ts';
import { DEFAULT_LOOK, type Look } from '../../shared/look.ts';
import { clamp, lerp } from '../../shared/math.ts';
import type { PlayerState } from '../../shared/player.ts';
import { ACTION, ammoOf, deployTicks, isWoundUp, reloadTicks } from '../../shared/weapons.ts';
import { makeGuns, paintGun, type Gun, type GunFiles, type Guns } from './gun.ts';
import { curlFingers, Limb, readBones, setWorldRotation } from './ik.ts';
import { easeKeyLight, lampLight, newKeyLight } from './lighting.ts';
import { FIST, handOnGun, THUMB } from './opponent.ts';
import { boltPose, reloadPose, slicePose, throwPose } from './reload.ts';
import type { Wardrobe } from './wardrobe.ts';

const RAD = Math.PI / 180;

/** Where each gun rests in front of the eye, and how it is turned. Metres and degrees. */
const REST = [
  { at: [0.108, -0.128, -0.275], turn: [0.6, 2.2, -1.5] },
  { at: [0.088, -0.098, -0.43], turn: [1.4, 5.0, -2.5] },
  { at: [0.135, -0.130, -0.36], turn: [22, 30, -24] },
  { at: [0.108, -0.134, -0.285], turn: [0.6, 2.0, -1.5] },
  { at: [0.122, -0.138, -0.285], turn: [0.6, 2.4, -2.5] },
  { at: [0.128, -0.128, -0.36], turn: [-6, -18, -14] },
  { at: [0.128, -0.128, -0.36], turn: [-6, -18, -16] },
] as const;
/** The knife during a slice, from right (-1) to left (1): the hand on a flat arc, the edge ahead, the tip up at the crosshair. */
const sliceAt = (across: number): { at: readonly number[]; turn: readonly number[] } => ({
  at: [0.03 - 0.23 * across, -0.075 - 0.035 * across, -0.38 - 0.09 * (1 - across * across)], turn: [34, 66 * across, -66],
});
const NO_SLICE = { out: 0, across: -1, low: 0 } as const;
/** The body leans into a slice, and into a pistol held out in front of the eye. */
const LEAN = new THREE.Vector3(0, 0.05, -0.17);
const LONG = { R: new THREE.Vector3(0.215, -0.29, 0.02), L: new THREE.Vector3(-0.17, -0.30, -0.10) } as const;
/** Both shoulders, for each gun. */
const SHOULDER = [
  LONG,
  { R: new THREE.Vector3(0.29, -0.31, 0.09), L: new THREE.Vector3(-0.20, -0.33, 0.07) },
  { R: new THREE.Vector3(0.29, -0.30, 0.06), L: new THREE.Vector3(-0.24, -0.42, 0.10) },
  LONG, LONG,
  { R: new THREE.Vector3(0.29, -0.31, 0.07), L: new THREE.Vector3(-0.22, -0.34, 0.07) },
  { R: new THREE.Vector3(0.29, -0.31, 0.07), L: new THREE.Vector3(-0.22, -0.34, 0.07) },
] as const;

/**
 * Our own hands and gun. They have a scene and a lens of their own, so they never sink into walls,
 * but they stand at the real place in the map: lamps, bounced light and reflections match what is around us.
 */
export class ViewModel {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(FX.viewmodelFov, 1, 0.01, 5);
  /** Muzzle position in world space, for tracers. */
  readonly muzzle = new THREE.Vector3();
  /** Where shells leave the gun, in world space. */
  readonly port = new THREE.Vector3();
  private readonly eye = new THREE.Group();
  private readonly holder = new THREE.Group();
  private guns: Guns | null = null;
  private arms: { R: Limb; L: Limb } | null = null;
  private bones = new Map<string, THREE.Bone>();
  private wardrobe: Wardrobe | null = null;
  private look: Look | null = null;
  private dressed = '';
  private readonly sleeves: THREE.Mesh[] = [];
  private readonly flash: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly flashLight = new THREE.PointLight(0xffc27a, 0, 3);
  private readonly fill = new THREE.AmbientLight(0xffffff, LIGHT.gunFill.indoors);
  private readonly key = new THREE.DirectionalLight(0xffffff, 1);
  private readonly light = newKeyLight();
  private readonly lightAim = newKeyLight();
  private sinceShot = 1e9;
  private sinceSlice = 1e9;
  /** Milliseconds since the pin was pulled, or -1, and since something was thrown. */
  private sincePin = -1;
  private sinceThrow = 1e9;
  /** How far the gun is lowered by a sprint, 0 to 1. */
  private rush = 0;
  private bobPhase = 0;
  private bob = 0;
  private sway = { x: 0, y: 0 };
  private last = { yaw: 0, pitch: 0 };
  /** Share of the reload that has passed. Runs smoothly between the 60 steps a second of the simulation. */
  private reload = 0;
  private pose = reloadPose(0, 0);
  private wasEmpty = false;
  /** How far the gun has gone down for the bomb, 0 to 1. */
  private away = 0;
  private forced = false;
  private probes: LightProbeGridWebGL | null = null;

  private readonly handAt = new THREE.Vector3();
  private readonly handTurn = new THREE.Quaternion();
  private readonly otherAt = new THREE.Vector3();
  private readonly otherTurn = new THREE.Quaternion();
  private readonly offset = new THREE.Vector3();
  private readonly pole = new THREE.Vector3();

  constructor(flashTexture: THREE.Texture) {
    this.flash = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.2), new THREE.MeshBasicMaterial({
      map: flashTexture, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, color: new THREE.Color(9, 6.5, 3.6),
    }));
    this.flash.visible = false;
    this.holder.add(this.flash, this.flashLight);
    this.eye.add(this.holder);
    // A little light everywhere, so the hands can still be seen in the darkest corner.
    this.scene.add(this.eye, this.key, this.key.target, this.fill);
    this.scene.visible = false;
  }

  /** The light and the reflections of the map around us. fill: how much light there is even in the darkest corner. */
  setPlace(reflections: THREE.Texture | null, probes: LightProbeGridWebGL, fill: number): void {
    this.fill.intensity = fill;
    this.scene.environment = reflections;
    this.probes?.removeFromParent();
    this.probes = probes;
    this.scene.add(probes);
  }

  /** Sleeves, wristbands and guns of whoever we look through. */
  dress(look: Look): void {
    if (look === this.look || !this.wardrobe) return;
    this.look = look;
    const key = [look.shirt, look.bands, look.gun].join(' ');
    if (key === this.dressed) return;
    this.dressed = key;
    for (const m of this.sleeves) m.material = this.wardrobe.material(m.material as THREE.Material, null, look);
    for (const g of this.guns ?? []) paintGun(g, this.wardrobe, look);
  }

  setModels(soldier: GLTF, files: GunFiles, wardrobe: Wardrobe): void {
    this.wardrobe = wardrobe;
    this.guns = makeGuns(files, true);
    this.holder.add(...this.guns.map((g) => g.root));

    const body = clone(soldier.scene);
    body.getObjectByName('soldier')?.removeFromParent();
    body.rotation.y = Math.PI;
    this.eye.add(body);
    this.scene.updateMatrixWorld(true);
    this.bones = readBones(body);
    const back = new THREE.Vector3(0, 0, 1);
    const limb = (s: 'L' | 'R'): Limb => {
      const [u, f, h] = ['UpperArm', 'Forearm', 'Hand'].map((n) => this.bones.get(`${s}_${n}`)!) as [THREE.Bone, THREE.Bone, THREE.Bone];
      const l = new Limb(u, f, h, back);
      // The arm no longer hangs on a chest: its shoulder is placed straight in front of the camera.
      this.eye.attach(u);
      return l;
    };
    this.arms = { R: limb('R'), L: limb('L') };
    body.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.frustumCulled = false;
      this.sleeves.push(o);
    });
    this.dress(DEFAULT_LOOK);
  }

  show(on: boolean): void {
    this.forced = on;
    this.scene.visible = on;
    this.flash.visible = on;
    for (const g of this.guns ?? []) g.root.visible = on;
  }

  hide(): void {
    this.scene.visible = false;
  }

  fired(slot: Slot): void {
    if (slot === KNIFE) {
      this.sinceSlice = 0;
      return;
    }
    if (isThrown(slot)) {
      this.sinceThrow = 0;
      return;
    }
    this.sinceShot = 0;
    this.flash.rotation.z = Math.floor(Math.random() * 4) * 1.4 + Math.random();
    this.flash.scale.setScalar(0.8 + Math.random() * 0.5);
  }

  /** aimed: how far the gun is at the eye, 0 to 1. */
  update(p: PlayerState, yaw: number, pitch: number, world: THREE.PerspectiveCamera, frameMs: number, calm: boolean, aimed = 0): void {
    this.sinceShot += frameMs;
    this.sinceSlice += frameMs;
    this.sinceThrow += frameMs;
    this.sincePin = isWoundUp(p) ? (this.sincePin < 0 ? 0 : this.sincePin + frameMs) : -1;
    this.scene.visible = this.guns !== null && p.hp > 0;
    if (!this.guns || !this.scene.visible) return;
    const seconds = frameMs / 1000;
    this.camera.position.copy(world.position);
    this.camera.quaternion.copy(world.quaternion);
    this.eye.position.copy(world.position);
    this.eye.quaternion.copy(world.quaternion);
    for (const g of this.guns) g.root.visible = this.forced || p.slot === g.slot;
    const gun = this.guns[p.slot];
    const { slot } = p;
    const long = isPrimary(slot);
    const up = isGun(slot) ? aimed : 0;
    const steady = lerp(1, FX.aimSteady, up);
    const fov = isGun(slot) ? lerp(FX.viewmodelFov, FX.aimFov[slot], up) : FX.viewmodelFov;
    if (Math.abs(fov - this.camera.fov) > 1e-3) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }

    // Kick: up fast, down slower.
    const t = this.sinceShot;
    const kick = t < FX.kickPeakMs ? t / FX.kickPeakMs : clamp(1 - (t - FX.kickPeakMs) / FX.kickSettleMs, 0, 1) ** 2;
    const strength = (slot === SNIPER ? 2.6 : long ? 1 : 1.5) * lerp(1, 0.5, up);

    const speed = p.grounded ? Math.hypot(p.vx, p.vz) / WEAPONS[slot].runSpeed : 0;
    this.bobPhase += frameMs * 0.0095 * (0.4 + speed);
    this.bob += (speed - this.bob) * Math.min(1, frameMs / 90);
    const bob = this.bob * FX.bobM * (calm ? 0.3 : 1) * steady;
    // Nobody holds a gun up while sprinting. It comes back at once when it is needed.
    const rushing = p.grounded && speed > SOUND.sprintShare && p.action !== ACTION.reload && !isWoundUp(p);
    this.rush += ((rushing ? 1 : 0) - this.rush) * (1 - Math.exp(-frameMs / (this.sinceShot < 80 || p.triggerUsed ? 18 : 75)));

    // The gun lags slightly behind the mouse.
    const max = FX.swayDeg * RAD;
    const follow = 1 - Math.exp(-frameMs / 70);
    const turn = Math.atan2(Math.sin(yaw - this.last.yaw), Math.cos(yaw - this.last.yaw));
    this.sway.x += (clamp(-turn * 1.5, -max, max) - this.sway.x) * follow;
    this.sway.y += (clamp((this.last.pitch - pitch) * 1.5, -max, max) - this.sway.y) * follow;
    this.last = { yaw, pitch };

    // Drawing a gun: it comes up from below.
    const draw = p.action === ACTION.deploy ? (p.actionTicks / deployTicks(slot)) ** 2 : 0;
    // Both hands are at the bomb: the gun goes down and stays there.
    this.away += ((p.use > 0 ? 1 : 0) - this.away) * (1 - Math.exp(-frameMs / 70));
    if (p.action === ACTION.reload && isGun(slot)) {
      const real = 1 - p.actionTicks / reloadTicks(slot);
      if (real < this.reload - 0.2 || this.reload === 0) {
        this.reload = real;
        this.wasEmpty = ammoOf(p, slot).mag === 0;
      }
      this.reload += seconds / WEAPONS[slot].reloadSeconds;
      this.reload = clamp(this.reload + (real - this.reload) * 0.15, 0.0001, 1);
    } else this.reload = 0;
    const r = this.reload;
    this.pose = reloadPose(isGun(slot) ? slot : PISTOL, r);
    const { tilt, toBolt } = this.pose;
    const bump = r > 0 ? Math.max(0, 1 - Math.abs(r - (long ? 0.63 : 0.575)) / 0.035) + 0.6 * Math.max(0, 1 - Math.abs(r - 0.77) / 0.03) : 0;

    const { holder } = this;
    const rest = REST[slot];
    const { out, across, low } = slot === KNIFE ? slicePose(this.sinceSlice) : NO_SLICE;
    const slice = sliceAt(across);
    const [atRest, turned] = [rest.at.map((v, i) => lerp(v, slice.at[i]!, out)), rest.turn.map((v, i) => lerp(v, slice.turn[i]!, out) * (1 - up))] as [number[], number[]];
    holder.position.set(
      atRest[0]! + Math.sin(this.bobPhase) * bob - tilt * (long ? 0.03 : 0.015),
      atRest[1]! - Math.abs(Math.cos(this.bobPhase)) * bob - (draw + this.away) * 0.30 - low * 0.12 + tilt * (long ? 0.030 : 0.035) + bump * 0.008,
      atRest[2]! + kick * FX.kickBackM * strength + draw * 0.05,
    );
    if (isThrown(slot)) {
      // Back over the shoulder, then forward and out of the picture.
      const { back, ahead } = throwPose(this.sincePin, p.action === ACTION.follow ? this.sinceThrow : 1e9);
      const gone = p.action === ACTION.follow ? clamp((this.sinceThrow - 90) / 150, 0, 1) : 0;
      gun.root.visible = this.forced || p.action !== ACTION.follow;
      holder.position.x += 0.06 * back - 0.12 * ahead;
      holder.position.y += 0.085 * back + 0.06 * ahead - 0.4 * gone * gone;
      holder.position.z += 0.13 * back - 0.16 * ahead;
      turned[0]! += 34 * back - 48 * ahead;
      turned[2]! += -10 * back;
    }
    if (this.rush > 0.001) {
      const k = this.rush * (1 - up);
      holder.position.x -= (long ? 0.05 : 0.02) * k;
      holder.position.y -= (long ? 0.055 : 0.075) * k;
      holder.position.z += 0.03 * k;
      turned[0]! += (long ? -16 : -26) * k;
      turned[1]! += (long ? 38 : 14) * k;
      turned[2]! += (long ? 12 : 6) * k;
    }
    if (up > 0) {
      // The sight comes to the middle of the picture. Bob and kick stay on top of it, but smaller.
      const eye = gun.point('eye');
      this.offset.set(-eye.x + Math.sin(this.bobPhase) * bob, -eye.y - Math.abs(Math.cos(this.bobPhase)) * bob, -FX.aimDistanceM[slot] - eye.z + kick * FX.kickBackM * strength);
      holder.position.lerp(this.offset, up);
    }
    holder.rotation.set(
      turned[0]! * RAD + this.sway.y * steady + kick * FX.kickUpDeg * RAD * strength - (draw + this.away) * 0.9 + tilt * (long ? 0.20 : 0.26) + bump * 0.02,
      turned[1]! * RAD + this.sway.x * steady + tilt * (long ? -0.10 : 0.12),
      turned[2]! * RAD + tilt * (long ? -0.42 : -0.30) + (long && slot !== SNIPER ? toBolt * 0.70 : 0) + Math.sin(this.bobPhase) * bob * 1.4,
    );
    if (slot === SNIPER && r === 0) {
      // Its bolt is on the right side: that side turns up while the hand works.
      const { hand, rack } = boltPose(t);
      const k = hand * (1 - up);
      holder.position.x -= 0.035 * k;
      holder.position.y += 0.045 * k;
      holder.position.z -= 0.05 * k - 0.012 * rack * k;
      holder.rotation.z += 0.55 * k;
      holder.rotation.x += 0.06 * k;
    }
    const lean = slot === 1 ? up : out;
    this.arms!.R.upper.position.copy(SHOULDER[slot].R).addScaledVector(LEAN, lean);
    // The body turns with the arm.
    this.arms!.R.upper.position.x -= 0.12 * out * Math.max(0, across);
    this.arms!.L.upper.position.copy(SHOULDER[slot].L).addScaledVector(LEAN, lean);
    this.eye.updateMatrixWorld(true);
    this.hands(p, gun, t);

    const lit = t < FX.flashMs && isGun(slot);
    const muzzle = gun.point('muzzle');
    this.flash.visible = lit || this.forced;
    this.flash.position.copy(muzzle);
    this.flash.position.z -= 0.02;
    // In front of a sight the full flash would hide what is being shot at.
    this.flash.material.opacity = (calm ? 0.35 : 1) * lerp(1, 0.45, up);
    this.flashLight.position.copy(muzzle).add(this.offset.set(0, 0.05, 0.02));
    this.flashLight.intensity = lit && !calm ? 1.2 : 0;

    lampLight(world.position.x, world.position.y - 0.1, world.position.z, this.lightAim);
    easeKeyLight(this.light, this.lightAim, seconds);
    this.key.color.copy(this.light.colour);
    this.key.target.position.copy(world.position);
    this.key.position.copy(world.position).add(this.light.dir);

    // The gun is drawn with a narrower lens, so its points are spread out to match the world camera.
    this.eye.updateMatrixWorld(true);
    const widen = Math.tan((world.fov * RAD) / 2) / Math.tan((fov * RAD) / 2);
    const toWorld = (out: THREE.Vector3, point: THREE.Vector3): void => {
      out.copy(point).applyMatrix4(holder.matrix);
      out.x *= widen;
      out.y *= widen;
      out.applyMatrix4(world.matrixWorld);
    };
    toWorld(this.muzzle, muzzle);
    toWorld(this.port, gun.point('port'));
  }

  /** Both hands, the magazine and the bolt, from the same clock as the ammunition. */
  private hands(p: PlayerState, gun: Gun, sinceShot: number): void {
    const r = this.reload;
    const { slot } = p;
    const rifle = isPrimary(slot);
    // The slide of an empty pistol stays open. The big guns always close.
    const empty = !rifle && (r > 0 ? this.wasEmpty && r < 0.77 : isGun(slot) && ammoOf(p, slot).mag === 0);
    const { magDown, magSeen, toMag, handDown, rack } = this.pose;
    // The sniper is loaded by hand after every shot, with the right hand. In the others the shot itself does it.
    const byHand = slot === SNIPER ? boltPose(r > 0 ? 1e9 : sinceShot) : null;
    const cycle = byHand ? byHand.rack : sinceShot < 18 ? sinceShot / 18 : clamp(1 - (sinceShot - 18) / 55, 0, 1);
    const toBolt = byHand ? 0 : this.pose.toBolt;
    gun.setBolt(Math.max(empty ? 1 : cycle, rack));
    gun.setMag(magDown, magSeen);

    const arms = this.arms!;
    handOnGun(gun, 'grip-right', null, this.handAt, this.handTurn);
    const atBolt = byHand ? Math.max(byHand.hand, this.pose.toBolt) : 0;
    if (atBolt > 0) {
      handOnGun(gun, 'grip-bolt', this.offset.set(0, 0, gun.travel(Math.max(cycle, rack))), this.otherAt, this.otherTurn);
      this.handAt.lerp(this.otherAt, atBolt);
      this.handTurn.slerp(this.otherTurn, atBolt);
    }
    arms.R.reach(this.handAt, this.pole.set(rifle ? 0.55 : 1, -1, 0.3).applyQuaternion(this.eye.quaternion));
    setWorldRotation(arms.R.end, this.handTurn);
    if (slot === KNIFE) {
      curlFingers(this.bones, 'R', FIST, THUMB);
      // The other hand stays below the picture.
      arms.L.reach(this.handAt.set(-0.28, -0.62, 0.05).applyMatrix4(this.eye.matrixWorld), this.pole.set(-1, -1, 0.15).applyQuaternion(this.eye.quaternion));
      return;
    }
    if (isThrown(slot)) {
      const { pull, ahead } = throwPose(this.sincePin, p.action === ACTION.follow ? this.sinceThrow : 1e9);
      const open = 1 - 0.75 * ahead;
      curlFingers(this.bones, 'R', [0.72 * open, 0.86 * open, 0.92 * open, 0.98 * open], [0.12, 0.2, 0.42]);
      // The other hand comes up only for the pin.
      handOnGun(gun, 'grip-left', null, this.otherAt, this.otherTurn);
      this.handAt.set(-0.28, -0.62, 0.05).applyMatrix4(this.eye.matrixWorld).lerp(this.otherAt, pull);
      arms.L.reach(this.handAt, this.pole.set(-1, -1, 0.15).applyQuaternion(this.eye.quaternion));
      if (pull > 0) setWorldRotation(arms.L.end, this.otherTurn);
      curlFingers(this.bones, 'L', [0.9, 1.1, 1.2, 1.2], [0.1, 0.2, 0.4]);
      return;
    }
    // The trigger finger rests on the guard and pulls with each shot.
    curlFingers(this.bones, 'R', [sinceShot < 60 ? 0.62 : 0.5, 1.05, 1.12, 1.15], [0.05, 0.1, 0.38]);

    handOnGun(gun, 'grip-left', null, this.handAt, this.handTurn);
    if (toMag > 0) {
      handOnGun(gun, 'grip-mag', gun.magShift(handDown, this.offset), this.otherAt, this.otherTurn);
      this.handAt.lerp(this.otherAt, toMag);
      this.handTurn.slerp(this.otherTurn, toMag);
    }
    if (toBolt > 0) {
      handOnGun(gun, 'grip-bolt', this.offset.set(0, 0, gun.travel(rack)), this.otherAt, this.otherTurn);
      this.handAt.lerp(this.otherAt, toBolt);
      this.handTurn.slerp(this.otherTurn, toBolt);
    }
    arms.L.reach(this.handAt, this.pole.set(rifle ? -0.6 : -1, -1, 0.15).applyQuaternion(this.eye.quaternion));
    setWorldRotation(arms.L.end, this.handTurn);
    const busy = Math.max(toMag, toBolt);
    const wrap = (rifle ? 0.78 : 1.0) * (1 - busy) + 0.85 * busy;
    curlFingers(this.bones, 'L', [wrap, wrap, wrap, wrap * 1.05], [0.05, 0.1, 0.25]);
  }
}
