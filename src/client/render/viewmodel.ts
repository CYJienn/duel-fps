import * as THREE from 'three';
import type { LightProbeGridWebGL } from 'three/addons/lighting/LightProbeGridWebGL.js';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { FX, LIGHT, VIEW, WEAPONS } from '../../shared/config.ts';
import { clamp } from '../../shared/math.ts';
import type { PlayerState } from '../../shared/player.ts';
import { ACTION, deployTicks, reloadTicks } from '../../shared/weapons.ts';
import { Gun } from './gun.ts';
import { curlFingers, Limb, readBones, setWorldRotation } from './ik.ts';
import { easeKeyLight, lampLight, newKeyLight } from './lighting.ts';
import { handOnGun } from './opponent.ts';
import { reloadPose } from './reload.ts';

const RAD = Math.PI / 180;

/** Where each gun rests in front of the eye, and how it is turned. Metres and degrees. */
const REST = [
  { at: [0.108, -0.128, -0.275], turn: [0.6, 2.2, -1.5] },
  { at: [0.088, -0.098, -0.43], turn: [1.4, 5.0, -2.5] },
] as const;
/** Both shoulders, for each gun. */
const SHOULDER = [
  { R: new THREE.Vector3(0.215, -0.29, 0.02), L: new THREE.Vector3(-0.17, -0.30, -0.10) },
  { R: new THREE.Vector3(0.29, -0.31, 0.09), L: new THREE.Vector3(-0.20, -0.33, 0.07) },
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
  private guns: [Gun, Gun] | null = null;
  private arms: { R: Limb; L: Limb } | null = null;
  private bones = new Map<string, THREE.Bone>();
  private readonly flash: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly flashLight = new THREE.PointLight(0xffc27a, 0, 3);
  private readonly key = new THREE.DirectionalLight(0xffffff, 1);
  private readonly light = newKeyLight();
  private readonly lightAim = newKeyLight();
  private sinceShot = 1e9;
  private bobPhase = 0;
  private bob = 0;
  private sway = { x: 0, y: 0 };
  private last = { yaw: 0, pitch: 0 };
  /** Share of the reload that has passed. Runs smoothly between the 60 steps a second of the simulation. */
  private reload = 0;
  private pose = reloadPose(0, 0);
  private wasEmpty = false;
  private forced = false;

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
    this.scene.add(this.eye, this.key, this.key.target, new THREE.AmbientLight(0xffffff, LIGHT.gunFill));
    this.scene.visible = false;
  }

  setModels(soldier: GLTF, rifle: GLTF, pistol: GLTF, reflections: THREE.Texture | null, probes: LightProbeGridWebGL): void {
    this.scene.environment = reflections;
    this.scene.add(probes);
    this.guns = [new Gun(rifle, 0), new Gun(pistol, 1)];
    this.holder.add(this.guns[0].root, this.guns[1].root);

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
      if (o instanceof THREE.Mesh) o.frustumCulled = false;
    });
  }

  show(on: boolean): void {
    this.forced = on;
    this.scene.visible = on;
    this.flash.visible = on;
    for (const g of this.guns ?? []) g.root.visible = on;
  }

  fired(): void {
    this.sinceShot = 0;
    this.flash.rotation.z = Math.floor(Math.random() * 4) * 1.4 + Math.random();
    this.flash.scale.setScalar(0.8 + Math.random() * 0.5);
  }

  update(p: PlayerState, yaw: number, pitch: number, world: THREE.PerspectiveCamera, frameMs: number, calm: boolean): void {
    this.sinceShot += frameMs;
    this.scene.visible = this.guns !== null && p.hp > 0;
    if (!this.guns || !this.scene.visible) return;
    const seconds = frameMs / 1000;
    this.camera.position.copy(world.position);
    this.camera.quaternion.copy(world.quaternion);
    this.eye.position.copy(world.position);
    this.eye.quaternion.copy(world.quaternion);
    this.guns[0].root.visible = this.forced || p.slot === 0;
    this.guns[1].root.visible = this.forced || p.slot === 1;
    const gun = this.guns[p.slot];

    // Kick: up fast, down slower.
    const t = this.sinceShot;
    const kick = t < FX.kickPeakMs ? t / FX.kickPeakMs : clamp(1 - (t - FX.kickPeakMs) / FX.kickSettleMs, 0, 1) ** 2;
    const strength = p.slot === 0 ? 1 : 1.5;

    const speed = p.grounded ? Math.hypot(p.vx, p.vz) / WEAPONS[p.slot].runSpeed : 0;
    this.bobPhase += frameMs * 0.0095 * (0.4 + speed);
    this.bob += (speed - this.bob) * Math.min(1, frameMs / 90);
    const bob = this.bob * FX.bobM * (calm ? 0.3 : 1);

    // The gun lags slightly behind the mouse.
    const max = FX.swayDeg * RAD;
    const follow = 1 - Math.exp(-frameMs / 70);
    const turn = Math.atan2(Math.sin(yaw - this.last.yaw), Math.cos(yaw - this.last.yaw));
    this.sway.x += (clamp(-turn * 1.5, -max, max) - this.sway.x) * follow;
    this.sway.y += (clamp((this.last.pitch - pitch) * 1.5, -max, max) - this.sway.y) * follow;
    this.last = { yaw, pitch };

    // Drawing a gun: it comes up from below.
    const draw = p.action === ACTION.deploy ? (p.actionTicks / deployTicks(p.slot)) ** 2 : 0;
    if (p.action === ACTION.reload) {
      const real = 1 - p.actionTicks / reloadTicks(p.slot);
      if (real < this.reload - 0.2 || this.reload === 0) {
        this.reload = real;
        this.wasEmpty = p.mags[p.slot] === 0;
      }
      this.reload += seconds / WEAPONS[p.slot].reloadSeconds;
      this.reload = clamp(this.reload + (real - this.reload) * 0.15, 0.0001, 1);
    } else this.reload = 0;
    const r = this.reload;
    this.pose = reloadPose(p.slot, r);
    const { tilt, toBolt } = this.pose;
    const bump = r > 0 ? Math.max(0, 1 - Math.abs(r - (p.slot === 0 ? 0.63 : 0.575)) / 0.035) + 0.6 * Math.max(0, 1 - Math.abs(r - 0.77) / 0.03) : 0;

    const { holder } = this;
    const rest = REST[p.slot]!;
    holder.position.set(
      rest.at[0] + Math.sin(this.bobPhase) * bob - tilt * (p.slot === 0 ? 0.03 : 0.015),
      rest.at[1] - Math.abs(Math.cos(this.bobPhase)) * bob - draw * 0.30 + tilt * (p.slot === 0 ? 0.030 : 0.035) + bump * 0.008,
      rest.at[2] + kick * FX.kickBackM * strength + draw * 0.05,
    );
    holder.rotation.set(
      rest.turn[0] * RAD + this.sway.y + kick * FX.kickUpDeg * RAD * strength - draw * 0.9 + tilt * (p.slot === 0 ? 0.20 : 0.26) + bump * 0.02,
      rest.turn[1] * RAD + this.sway.x + tilt * (p.slot === 0 ? -0.10 : 0.12),
      rest.turn[2] * RAD + tilt * (p.slot === 0 ? -0.42 : -0.30) + (p.slot === 0 ? toBolt * 0.70 : 0) + Math.sin(this.bobPhase) * bob * 1.4,
    );
    this.arms!.R.upper.position.copy(SHOULDER[p.slot]!.R);
    this.arms!.L.upper.position.copy(SHOULDER[p.slot]!.L);
    this.eye.updateMatrixWorld(true);
    this.hands(p, gun, t);

    const lit = t < FX.flashMs;
    const muzzle = gun.point('muzzle');
    this.flash.visible = lit || this.forced;
    this.flash.position.copy(muzzle);
    this.flash.position.z -= 0.02;
    this.flash.material.opacity = calm ? 0.35 : 1;
    this.flashLight.position.copy(muzzle).add(this.offset.set(0, 0.05, 0.02));
    this.flashLight.intensity = lit && !calm ? 1.2 : 0;

    lampLight(world.position.x, world.position.y - 0.1, world.position.z, this.lightAim);
    easeKeyLight(this.light, this.lightAim, seconds);
    this.key.color.copy(this.light.colour);
    this.key.target.position.copy(world.position);
    this.key.position.copy(world.position).add(this.light.dir);

    // The gun is drawn with a narrower lens, so its points are spread out to match the world camera.
    this.eye.updateMatrixWorld(true);
    const widen = Math.tan((VIEW.fovVertical * RAD) / 2) / Math.tan((FX.viewmodelFov * RAD) / 2);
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
    const rifle = p.slot === 0;
    // The slide of an empty pistol stays open. The rifle always closes.
    const empty = !rifle && (r > 0 ? this.wasEmpty && r < 0.77 : p.mags[p.slot] === 0);
    const cycle = sinceShot < 18 ? sinceShot / 18 : clamp(1 - (sinceShot - 18) / 55, 0, 1);
    const { magDown, magSeen, toMag, toBolt, handDown, rack } = this.pose;
    gun.setBolt(Math.max(empty ? 1 : cycle, rack));
    gun.setMag(magDown, magSeen);

    const arms = this.arms!;
    handOnGun(gun, 'grip-right', null, this.handAt, this.handTurn);
    arms.R.reach(this.handAt, this.pole.set(p.slot === 0 ? 0.55 : 1, -1, 0.3).applyQuaternion(this.eye.quaternion));
    setWorldRotation(arms.R.end, this.handTurn);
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
