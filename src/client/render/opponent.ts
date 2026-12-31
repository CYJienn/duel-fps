import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { BODY, FX, isGun, isPrimary, isThrown, KNIFE, MOVE, PISTOL, SNIPER, WEAPONS, type Slot, type Team } from '../../shared/config.ts';
import type { BodyKind, Look } from '../../shared/look.ts';
import { clamp, lerp } from '../../shared/math.ts';
import { eyeHeight } from '../../shared/movement.ts';
import type { BodyView } from '../net/interpolation.ts';
import { makeGuns, paintGun, type Gun, type GunFiles, type Grip, type Guns } from './gun.ts';
import { axes, curlFingers, Limb, readBones, setWorldRotation } from './ik.ts';
import { between, reloadPose, slicePose, type ReloadPose } from './reload.ts';
import { faceOf } from './tailor.ts';
import type { Wardrobe } from './wardrobe.ts';

const RAD = Math.PI / 180;
const UP = new THREE.Vector3(0, 1, 0);
const turn = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (t: number): number => t * t * (3 - 2 * t);

/** Speed at which the feet of each clip stay in place, in metres per second. */
const CLIP_SPEED = { walk: 1.35, run: 3.6 } as const;
/** Where the grip of each gun sits: right, below the eye, forward. Close to the arm hitboxes. */
const HOLD: readonly THREE.Vector3[] = [
  new THREE.Vector3(0.09, -0.255, -0.27), new THREE.Vector3(0.03, -0.235, -0.44), new THREE.Vector3(0.17, -0.27, -0.33),
  new THREE.Vector3(0.09, -0.250, -0.27), new THREE.Vector3(0.10, -0.290, -0.25),
  new THREE.Vector3(0.17, -0.25, -0.33), new THREE.Vector3(0.17, -0.25, -0.33),
];
/** The hand of somebody who throws: from behind the head to far in front. */
const TOSS = [new THREE.Vector3(0.26, 0.10, 0.16), new THREE.Vector3(0.06, 0.04, -0.56)] as const;
/** The hand with the knife during a slice, from right (-1) to left (1), in the same measures as HOLD. */
const sliceAt = (across: number, out: THREE.Vector3): THREE.Vector3 =>
  out.set(0.08 - 0.34 * across, -0.2 - 0.03 * across, -0.37 - 0.09 * across - 0.24 * (1 - across * across));
/** With a knife the left hand is held up in front of the chest: where, which way the fingers and the palm point. */
const GUARD = { at: new THREE.Vector3(-0.13, -0.30, -0.30), fingers: new THREE.Vector3(0.45, 0.80, -0.30), palm: new THREE.Vector3(0.55, -0.45, 0.70) } as const;

/** Somebody else. The body follows clips from the waist down; the upper body aims, and the hands hold the gun. */
export class OpponentModel {
  readonly kind: BodyKind;
  readonly root = new THREE.Group();
  /** World position of the weapon's muzzle, for flashes and tracers. */
  readonly muzzle = new THREE.Vector3();
  private readonly pivot = new THREE.Group();
  private mixer: THREE.AnimationMixer | null = null;
  private actions: Record<'idle' | 'walk' | 'run' | 'crouch', THREE.AnimationAction> | null = null;
  private guns: Guns | null = null;
  private helmet: THREE.Object3D[] = [];
  private bones = new Map<string, THREE.Bone>();
  /** Directions of the upper body while standing still and facing forward. */
  private readonly calm = new Map<string, THREE.Quaternion>();
  private arms: { R: Limb; L: Limb } | null = null;
  private legs: { R: Limb; L: Limb } | null = null;
  private last: { x: number; z: number } | null = null;
  private readonly v = new THREE.Vector2();
  private legYaw = 0;
  private stride = 0;
  private fallen = 0;
  /** Seconds since the fall. */
  private gone = 0;
  private kick = 0;
  /** Milliseconds since the last slice. */
  private slice = 1e9;
  /** The same for a throw. */
  private toss = 1e9;
  /** Share of the reload that has passed, and the gun it belongs to. */
  private reloading = 0;
  private slot: Slot = 0;
  /** Seconds spent with both hands at the bomb. */
  private working = 0;
  private forced = false;
  /** The file the body comes from, and the clothes and the skin it has now. */
  private skins: Wardrobe | null = null;
  private dressed = '';
  private readonly meshes: THREE.Mesh[] = [];
  /** The heads as they are in the file. */
  private readonly plain = new Map<THREE.Mesh, THREE.BufferGeometry>();
  private readonly hair = new THREE.Mesh();
  private look: Look | null = null;
  private covered = false;
  /** Where the bomb hangs while they carry it. */
  readonly pack = new THREE.Object3D();

  private readonly q = new THREE.Quaternion();
  private readonly aim = new THREE.Quaternion();
  private readonly t1 = new THREE.Vector3();
  private readonly t2 = new THREE.Vector3();
  private readonly t3 = new THREE.Vector3();

  constructor(kind: BodyKind) {
    this.kind = kind;
    this.root.visible = false;
    this.root.add(this.pivot);
  }

  setModel(soldier: GLTF, files: GunFiles, wardrobe: Wardrobe): void {
    this.skins = wardrobe;
    const body = soldier.scene;
    // The first-person sleeves live in the same file and belong to the other scene.
    body.getObjectByName('arms')?.removeFromParent();
    body.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      if ((o.material as THREE.Material).name.endsWith('-helmet')) this.helmet.push(o);
      this.meshes.push(o);
      if (o.geometry.userData.face) this.plain.set(o, o.geometry);
      o.castShadow = true;
      o.receiveShadow = true;
      // The skeleton moves far from where the file thinks the body is.
      o.frustumCulled = false;
    });
    // The file looks along +z, the game along -z.
    body.rotation.y = Math.PI;
    this.pivot.add(body);
    this.bones = readBones(body);
    this.root.updateMatrixWorld(true);
    const bone = (n: string): THREE.Bone => {
      const b = this.bones.get(n);
      if (!b) throw new Error(`The soldier file has no bone called ${n}`);
      return b;
    };
    const limb = (s: string, parts: [string, string, string], pole: THREE.Vector3): Limb =>
      new Limb(bone(`${s}_${parts[0]}`), bone(`${s}_${parts[1]}`), bone(`${s}_${parts[2]}`), pole);
    const back = new THREE.Vector3(0, 0, 1);
    this.arms = { R: limb('R', ['UpperArm', 'Forearm', 'Hand'], back), L: limb('L', ['UpperArm', 'Forearm', 'Hand'], back) };
    const ahead = new THREE.Vector3(0, 0, -1);
    this.legs = { R: limb('R', ['Thigh', 'Calf', 'Foot'], ahead), L: limb('L', ['Thigh', 'Calf', 'Foot'], ahead) };

    this.mixer = new THREE.AnimationMixer(body);
    const clip = (name: string): THREE.AnimationAction => {
      const c = soldier.animations.find((x) => x.name === name);
      if (!c) throw new Error(`The soldier file has no clip called ${name}`);
      const a = this.mixer!.clipAction(c);
      a.play().setEffectiveWeight(0);
      return a;
    };
    this.actions = { idle: clip('idle'), walk: clip('walk'), run: clip('run'), crouch: clip('crouch') };
    this.actions.idle.setEffectiveWeight(1);
    this.mixer.update(0);
    this.root.updateMatrixWorld(true);
    for (const n of ['Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'L_Clavicle', 'R_Clavicle']) {
      this.calm.set(n, bone(n).getWorldQuaternion(new THREE.Quaternion()));
    }
    // The hair is made in the place where the head is now.
    // Its own shadow would draw hard lines across it. How deep a strand lies is part of the model.
    this.hair.castShadow = true;
    this.hair.visible = false;
    const rack = new THREE.Object3D();
    body.add(rack);
    rack.add(this.hair);
    body.updateMatrixWorld(true);
    bone('Head').attach(rack);
    const spine = bone('Spine2');
    this.root.add(this.pack);
    this.pack.position.copy(spine.getWorldPosition(this.t1)).add(this.t2.set(0, 0.02, 0.2));
    this.pack.rotation.set(Math.PI / 2, 0, 0);
    this.root.updateMatrixWorld(true);
    spine.attach(this.pack);
    this.guns = makeGuns(files, false);
    this.root.add(...this.guns.map((g) => g.root));
  }

  /** Shown somewhere harmless during the warm-up, so its materials are ready before it is first seen. */
  show(on: boolean): void {
    this.forced = on;
    this.root.visible = on;
    for (const g of this.guns ?? []) g.root.visible = on;
  }

  /** The colours of the team, and everything that the player has chosen. */
  dress(team: Team | null, look: Look): void {
    // The room sends new objects with the same choices all the time.
    if (!this.skins || (this.look === look && this.dressed.startsWith(`${team} `))) return;
    this.look = look;
    const key = `${team} ${Object.values(look).join(' ')}`;
    if (key === this.dressed) return;
    this.dressed = key;
    for (const m of this.meshes) m.material = this.skins.material(m.material as THREE.Material, team, look);
    for (const [m, plain] of this.plain) m.geometry = faceOf(plain, look);
    for (const g of this.guns ?? []) paintGun(g, this.skins, look);
    this.skins.comb(this.hair, look, this.covered);
  }

  fired(slot: Slot): void {
    if (slot === KNIFE) this.slice = 0;
    else if (isThrown(slot)) this.toss = 0;
    else this.kick = 1;
    this.reloading = 0;
  }

  /** The server said that they began to reload. */
  reload(): void {
    this.reloading = 1e-4;
  }

  update(v: BodyView | null, seconds: number): void {
    this.root.visible = v !== null && this.guns !== null;
    if (!v || !this.guns || !this.mixer || !this.actions) {
      this.last = null;
      return;
    }
    if (v.alive && this.fallen > 0) this.last = null;
    if (v.slot !== this.slot) this.slice = 1e9;
    this.fallen = v.alive ? 0 : Math.min(1, this.fallen + seconds / 0.75);
    // Bodies are taken away soon, so that nobody hides behind them. Whoever was dead before we first saw them is gone already.
    this.gone = v.alive ? 0 : this.last ? this.gone + seconds : 1e9;
    if (this.gone * 1000 > FX.bodyMs) {
      this.root.visible = false;
      return;
    }
    for (const o of this.helmet) o.visible = v.helmet;
    if (v.helmet !== this.covered && this.look) this.skins!.comb(this.hair, this.look, (this.covered = v.helmet));
    this.root.position.set(v.x, v.y, v.z);
    this.root.rotation.y = v.yaw;
    this.pivot.position.set(0, 0, 0);
    this.pivot.rotation.set(0, 0, 0);

    this.walk(v, seconds);
    const crouch = v.crouch / BODY.crouchTicks;
    this.root.updateMatrixWorld(true);
    this.crouchLegs(crouch, seconds);
    if (this.fallen > 0) this.collapse();
    this.aimUpper(v);
    this.holdGun(v, seconds);
  }

  /** Legs: which clip, how fast, and in which direction. */
  private walk(v: BodyView, seconds: number): void {
    const a = this.actions!;
    if (this.last && seconds > 0) {
      const k = 1 - Math.exp(-seconds / 0.07);
      const jump = Math.hypot(v.x - this.last.x, v.z - this.last.z) > 1.5;
      this.v.x += ((jump ? 0 : (v.x - this.last.x) / seconds) - this.v.x) * k;
      this.v.y += ((jump ? 0 : (v.z - this.last.z) / seconds) - this.v.y) * k;
    } else this.v.set(0, 0);
    this.last = { x: v.x, z: v.z };
    const speed = v.alive ? Math.min(this.v.length(), WEAPONS[KNIFE].runSpeed * MOVE.sprint) : 0;

    // Legs turn towards the movement. Going back, they keep facing forward and step backwards.
    let want = 0;
    let way = 1;
    if (speed > 0.4) {
      const heading = turn(Math.atan2(-this.v.x, -this.v.y) - v.yaw);
      way = Math.abs(heading) > 100 * RAD ? -1 : 1;
      want = clamp(way > 0 ? heading : turn(heading + Math.PI), -75 * RAD, 75 * RAD);
    }
    this.legYaw += turn(want - this.legYaw) * (1 - Math.exp(-seconds / 0.09));

    const crouch = v.crouch / BODY.crouchTicks;
    const moving = clamp(speed / 0.8, 0, 1);
    const run = clamp((speed - 1.6) / 1.6, 0, 1);
    a.crouch.setEffectiveWeight(crouch);
    a.idle.setEffectiveWeight((1 - crouch) * (1 - moving));
    a.walk.setEffectiveWeight((1 - crouch) * moving * (1 - run));
    a.run.setEffectiveWeight((1 - crouch) * moving * run);
    // Both clips take the same number of steps, so blending them never crosses the feet.
    const cycle = lerp(speed / (CLIP_SPEED.walk * a.walk.getClip().duration), speed / (CLIP_SPEED.run * a.run.getClip().duration), run);
    this.stride = (this.stride + cycle * way * seconds + 1) % 1;
    a.walk.time = this.stride * a.walk.getClip().duration;
    a.run.time = this.stride * a.run.getClip().duration;
    a.walk.timeScale = a.run.timeScale = 0;
    this.mixer!.update(seconds);
    this.pivot.rotation.y = this.legYaw;
  }

  /** There is no clip for walking while crouched: the feet of the crouched pose step under the body. */
  private crouchLegs(crouch: number, seconds: number): void {
    if (crouch < 0.05 && this.fallen === 0) return;
    const pelvis = this.bones.get('Pelvis')!;
    const feet = (['R', 'L'] as const).map((s) => ({ s, at: this.legs![s].end.getWorldPosition(new THREE.Vector3()), turn: this.legs![s].end.getWorldQuaternion(new THREE.Quaternion()) }));
    pelvis.getWorldPosition(this.t1);
    this.t1.y += 0.03 * crouch;
    pelvis.parent!.worldToLocal(this.t1);
    pelvis.position.copy(this.t1);
    pelvis.updateWorldMatrix(false, true);
    const speed = this.v.length();
    const step = Math.min(0.3, speed * 0.14) * crouch;
    void seconds;
    for (const { s, at, turn: facing } of feet) {
      const phase = (this.stride + (s === 'R' ? 0 : 0.5)) % 1;
      // Six tenths of the time on the ground moving back, the rest in the air moving forward.
      const swing = phase > 0.6 ? (phase - 0.6) / 0.4 : -1;
      const along = swing < 0 ? lerp(1, -1, phase / 0.6) : lerp(-1, 1, ease(swing));
      if (speed > 0.2) {
        at.x += (this.v.x / speed) * along * step;
        at.z += (this.v.y / speed) * along * step;
        if (swing > 0) at.y += Math.sin(swing * Math.PI) * 0.09 * crouch;
      }
      this.legs![s].reach(at, this.t2.set(0, 0.15, -1).applyAxisAngle(UP, this.root.rotation.y + this.legYaw + (s === 'R' ? -0.25 : 0.25)));
      setWorldRotation(this.legs![s].end, facing);
    }
  }

  /** Falling: the knees give way, then the body goes over backwards. The feet stay where they were for a while. */
  private collapse(): void {
    const t = this.fallen;
    const drop = ease(clamp(t / 0.75, 0, 1));
    const over = ease(clamp((t - 0.15) / 0.85, 0, 1));
    const pelvis = this.bones.get('Pelvis')!;
    const feet = (['R', 'L'] as const).map((s) => ({ s, at: this.legs![s].end.getWorldPosition(new THREE.Vector3()) }));
    pelvis.getWorldPosition(this.t1);
    this.t2.set(0, 0, 1).applyAxisAngle(UP, this.root.rotation.y);
    this.t1.addScaledVector(this.t2, 0.42 * over);
    this.t1.y = lerp(this.t1.y, this.root.position.y + 0.155, drop);
    pelvis.parent!.worldToLocal(this.t1);
    pelvis.position.copy(this.t1);
    const right = this.t3.set(1, 0, 0).applyAxisAngle(UP, this.root.rotation.y);
    pelvis.getWorldQuaternion(this.aim).premultiply(this.q.setFromAxisAngle(right, over * 82 * RAD));
    setWorldRotation(pelvis, this.aim);
    for (const { s, at } of feet) {
      at.addScaledVector(this.t2, -0.12 * over);
      const out = s === 'R' ? 1 : -1;
      at.x += Math.cos(this.root.rotation.y) * 0.1 * over * out;
      at.z -= Math.sin(this.root.rotation.y) * 0.1 * over * out;
      at.y = lerp(at.y, this.root.position.y + 0.08, over);
      this.legs![s].reach(at, new THREE.Vector3(out * 0.35 * over, lerp(0, 1, over), -1 + 0.6 * over).applyAxisAngle(UP, this.root.rotation.y));
    }
  }

  private aimUpper(v: BodyView): void {
    const down = ease(clamp((this.fallen - 0.15) / 0.85, 0, 1));
    // The body turns a little sideways behind a rifle, and bends with the aim. The rest of the bend is in the arms.
    const { out, across } = slicePose(this.slice);
    const blade = (isPrimary(v.slot) ? -24 : isThrown(v.slot) ? -14 : v.slot === KNIFE ? out * (4 + 28 * across) - 14 : -6) * RAD;
    const lean = (7 + 9 * (v.crouch / BODY.crouchTicks)) * RAD;
    // Hitboxes do not bend, so the body bends little and the arms do the rest.
    const tilt = v.pitch * (v.pitch > 0 ? 0.45 : 0.75);
    for (const [name, share, bend, twist] of [
      ['Spine', 0.45, 0.2, 0.4], ['Spine1', 0.75, 0.35, 0.75], ['Spine2', 1, 0.5, 1], ['Neck', 1, 0.6, 0.5], ['Head', 1, 0.85, 0.1],
    ] as const) {
      const bone = this.bones.get(name)!;
      this.aim.setFromAxisAngle(UP, v.yaw + blade * twist);
      this.q.setFromAxisAngle(this.t1.set(1, 0, 0), (name === 'Head' ? v.pitch * 0.8 : tilt * bend) * (1 - down) - lean * (name === 'Head' ? 0.2 : share) + down * 84 * RAD);
      this.aim.multiply(this.q).multiply(this.calm.get(name)!);
      bone.getWorldQuaternion(this.q);
      setWorldRotation(bone, this.q.slerp(this.aim, share));
    }
    for (const s of ['L', 'R'] as const) {
      const bone = this.bones.get(`${s}_Clavicle`)!;
      bone.quaternion.copy(bone.userData.rest as THREE.Quaternion);
      bone.updateWorldMatrix(false, true);
    }
  }

  private holdGun(v: BodyView, seconds: number): void {
    const guns = this.guns!;
    const busy = v.busy && v.alive;
    for (const g of guns) g.root.visible = this.forced || (v.slot === g.slot && !busy);
    const gun = guns[v.slot];
    this.kick = Math.max(0, this.kick - seconds / 0.12);
    this.slice += seconds * 1000;
    if (this.reloading > 0) this.reloading += seconds / Math.max(0.1, WEAPONS[v.slot].reloadSeconds);
    // Changing guns, falling and a new round all end it early.
    if (this.reloading >= 1 || v.slot !== this.slot || !v.alive) this.reloading = 0;
    this.slot = v.slot;
    this.toss += seconds * 1000;
    const pose = reloadPose(isGun(v.slot) ? v.slot : PISTOL, this.reloading);
    // The bolt of the sniper is worked by the other hand.
    if (v.slot === SNIPER) pose.toBolt = 0;
    gun.setBolt(Math.max(0, this.kick * 2 - 1, pose.rack));
    gun.setMag(pose.magDown, pose.magSeen);
    const down = ease(clamp((this.fallen - 0.1) / 0.7, 0, 1));

    // Gun, in the player's own space: the eye is the centre the aim turns about.
    const hold = HOLD[v.slot]!;
    const grip = gun.point('grip-right');
    const g = gun.root;
    g.rotation.order = 'YXZ';
    g.rotation.set(v.pitch + this.kick * 0.03 + pose.tilt * 0.2, 0, pose.tilt * -0.35);
    this.t1.copy(hold).sub(grip);
    this.t1.z += this.kick * 0.035;
    if (v.slot === KNIFE) {
      // Ready in front of the chest with the point up. A slice goes across from right to left with the edge ahead.
      const { out, across, low } = slicePose(this.slice);
      g.rotation.x += 0.45;
      g.rotation.y = 0.35;
      this.t1.copy(hold).applyEuler(g.rotation).lerp(sliceAt(across, this.t2).applyAxisAngle(SIDE, v.pitch), v.alive ? out : 0);
      this.t1.y -= 0.06 * low;
      if (v.alive) g.quaternion.slerp(this.q.setFromEuler(edge.set(v.pitch, 70 * across * RAD, -88 * RAD)), out);
      this.t1.sub(this.t2.copy(grip).applyQuaternion(g.quaternion));
    } else if (this.toss < 420 && v.alive) {
      // The empty hand swings over the shoulder and forward, whatever comes into it next.
      const out = between(this.toss, 0, 30) - between(this.toss, 200, 420);
      this.t1.copy(hold).applyEuler(g.rotation).lerp(this.t2.copy(TOSS[0]).lerp(TOSS[1], between(this.toss, 20, 150)).applyAxisAngle(SIDE, v.pitch), out);
      this.t1.sub(this.t2.copy(grip).applyQuaternion(g.quaternion));
      g.visible = this.forced || this.toss > 230;
    } else this.t1.applyEuler(g.rotation);
    g.position.set(0, eyeHeight(v.crouch), 0).add(this.t1);
    if (down > 0) {
      g.position.lerp(this.t2.set(0.42, 0.045, 0.1), down);
      g.rotation.set(lerp(g.rotation.x, 0.02, down), 0.9 * down, 1.45 * down);
    }
    g.updateMatrixWorld(true);
    this.muzzle.copy(gun.point('muzzle')).applyMatrix4(g.matrixWorld);

    if (busy) return this.workAtBomb(seconds);
    const loose = clamp((this.fallen - 0.05) / 0.35, 0, 1);
    // Elbows hang below a gun. A knife turns too far for that: there they hang below the body.
    const bare = v.slot === KNIFE || isThrown(v.slot);
    const from = bare ? this.root : g;
    placeHand(this.arms!.R, gun, 'grip-right', this.t3.set(0.75, -1, 0.35).applyQuaternion(from.getWorldQuaternion(this.q)), loose, this.root);
    this.t3.set(-0.7, -1, 0.1).applyQuaternion(from.getWorldQuaternion(this.q));
    if (this.reloading > 0) this.reachMag(gun, pose, this.t3);
    else if (bare) this.guard(v, loose);
    else placeHand(this.arms!.L, gun, 'grip-left', this.t3, loose, this.root);
    if (v.slot === KNIFE) curlFingers(this.bones, 'R', FIST, THUMB);
    else if (bare) curlFingers(this.bones, 'R', [0.72, 0.86, 0.92, 0.98], [0.12, 0.2, 0.42]);
    else curlFingers(this.bones, 'R', [0.55, 1.05, 1.1, 1.1], [0.1, 0.1, 0.35]);
    const wrap = isPrimary(v.slot) ? 0.75 : bare ? 1.15 : 0.95;
    curlFingers(this.bones, 'L', [wrap, wrap, wrap, wrap], [0.1, 0.1, 0.25]);
  }

  /** Both hands move over the bomb on the floor. */
  private workAtBomb(seconds: number): void {
    this.working += seconds;
    this.root.getWorldQuaternion(this.q);
    for (const s of ['R', 'L'] as const) {
      const out = s === 'R' ? 1 : -1;
      const t = this.working * 5 + (s === 'R' ? 0 : 2.1);
      at.set(out * (0.1 + 0.025 * Math.sin(t)), 0.24 + 0.03 * Math.max(0, Math.sin(t * 1.7)), -0.5 + 0.03 * Math.cos(t * 1.3));
      this.root.localToWorld(at);
      const arm = this.arms![s];
      arm.reach(at, this.t3.set(out, -0.3, 0.3).applyQuaternion(this.q));
      // Fingers forward and down, palms down.
      x.set(-out * 0.35, -0.55, -0.75).normalize().applyQuaternion(this.q);
      y.set(0, -0.8, 0.6).applyQuaternion(this.q);
      y.addScaledVector(x, -x.dot(y)).normalize();
      axes(x, z.crossVectors(x, y), handTurn);
      setWorldRotation(arm.end, handTurn);
      curlFingers(this.bones, s, [0.45, 0.5, 0.55, 0.6], [0.1, 0.1, 0.2]);
    }
  }

  /** The free hand, while the other one holds a knife. */
  private guard(v: BodyView, loose: number): void {
    at.copy(GUARD.at).applyAxisAngle(SIDE, v.pitch);
    at.y += eyeHeight(v.crouch);
    this.root.localToWorld(at);
    x.copy(GUARD.fingers).normalize();
    y.copy(GUARD.palm).addScaledVector(x, -x.dot(GUARD.palm)).normalize();
    this.root.getWorldQuaternion(this.q);
    x.applyQuaternion(this.q);
    z.crossVectors(x, y.applyQuaternion(this.q));
    axes(x, z, handTurn);
    const arm = this.arms!.L;
    if (loose > 0) at.lerp(hang(arm, -1, this.root), loose);
    arm.reach(at, this.t3);
    if (loose < 1) setWorldRotation(arm.end, handTurn);
  }

  /** The left hand leaves the gun, takes the magazine out, puts one in and loads the first round. */
  private reachMag(gun: Gun, pose: ReloadPose, pole: THREE.Vector3): void {
    handOnGun(gun, 'grip-left', null, at, handTurn);
    if (pose.toMag > 0) {
      handOnGun(gun, 'grip-mag', gun.magShift(pose.handDown, this.t1), this.t2, this.q);
      at.lerp(this.t2, pose.toMag);
      handTurn.slerp(this.q, pose.toMag);
    }
    if (pose.toBolt > 0) {
      handOnGun(gun, 'grip-bolt', this.t1.set(0, 0, gun.travel(pose.rack)), this.t2, this.q);
      at.lerp(this.t2, pose.toBolt);
      handTurn.slerp(this.q, pose.toBolt);
    }
    this.arms!.L.reach(at, pole);
    setWorldRotation(this.arms!.L.end, handTurn);
  }
}

const x = new THREE.Vector3();
const y = new THREE.Vector3();
const z = new THREE.Vector3();
const at = new THREE.Vector3();
const limp = new THREE.Vector3();
const SIDE = new THREE.Vector3(1, 0, 0);
const edge = new THREE.Euler(0, 0, 0, 'YXZ');
const handTurn = new THREE.Quaternion();

/** How each hand sits on a gun, in gun space: finger direction, palm direction, and the way from the grip back to the wrist. */
const HANDS = {
  'right-0': { fingers: [0.1, -0.36, -0.93], palm: [-1, 0, -0.1], back: 0.078, out: 0.030 },
  'right-1': { fingers: [0.08, -0.22, -0.97], palm: [-1, 0, -0.08], back: 0.080, out: 0.031 },
  // Round the handle of the knife, with the thumb on the side of the blade.
  'right-2': { fingers: [0.06, -0.66, -0.75], palm: [-0.97, -0.10, 0.05], back: 0.072, out: 0.030 },
  'left-0': { fingers: [0.62, 0.16, -0.77], palm: [0.12, 1, 0.1], back: 0.075, out: 0.022 },
  'left-1': { fingers: [0.55, -0.30, -0.78], palm: [0.85, 0.05, 0.45], back: 0.080, out: 0.034 },
  'left-2': { fingers: [0.55, -0.30, -0.78], palm: [0.85, 0.05, 0.45], back: 0.080, out: 0.034 },
  // Round a grenade that stands upright in the hand.
  'right-5': { fingers: [-0.22, 0.10, -0.97], palm: [-0.97, 0.05, 0.22], back: 0.088, out: 0.052 },
  'left-5': { fingers: [0.80, 0.25, -0.55], palm: [0.45, -0.25, 0.86], back: 0.095, out: 0.045 },
  mag: { fingers: [0.35, 0.18, -0.92], palm: [0.94, 0.0, 0.34], back: 0.070, out: 0.034 },
  // Over the top of the rifle, to the handle on its right side.
  'bolt-0': { fingers: [0.80, -0.45, -0.40], palm: [-0.45, -0.89, 0.1], back: 0.085, out: 0.020 },
  // The right hand, from outside and behind.
  'bolt-3': { fingers: [-0.30, -0.20, -0.93], palm: [-0.92, -0.25, 0.30], back: 0.085, out: 0.020 },
} as const;
/** Fingers closed round the handle of a knife. */
export const FIST: readonly [number, number, number, number] = [1.22, 1.30, 1.34, 1.36];
export const THUMB: readonly [number, number, number] = [0.15, 0.05, 0.55];

/** Wrist position and direction for a hand on the gun, in the world. */
export function handOnGun(gun: Gun, grip: Grip, offset: THREE.Vector3 | null, position: THREE.Vector3, rotation: THREE.Quaternion): void {
  const { slot } = gun;
  // Every big gun is held like the rifle.
  const kind = isPrimary(slot) ? 0 : isThrown(slot) ? 5 : slot;
  const pose = grip === 'grip-bolt' && slot !== PISTOL ? HANDS[slot === SNIPER ? 'bolt-3' : 'bolt-0']
    : grip === 'grip-mag' || grip === 'grip-bolt' ? HANDS.mag : grip === 'grip-right' ? HANDS[`right-${kind}`] : HANDS[`left-${kind}`];
  x.fromArray(pose.fingers).normalize();
  y.fromArray(pose.palm);
  y.addScaledVector(x, -x.dot(y)).normalize();
  position.copy(gun.point(grip)).addScaledVector(x, -pose.back).addScaledVector(y, -pose.out);
  if (offset) position.add(offset);
  position.applyMatrix4(gun.root.matrixWorld);
  gun.root.getWorldQuaternion(rotation);
  x.applyQuaternion(rotation);
  z.crossVectors(x, y.applyQuaternion(rotation));
  axes(x, z, rotation);
}

/** Where a hand lands beside a falling body. */
function hang(arm: Limb, out: 1 | -1, body: THREE.Object3D): THREE.Vector3 {
  arm.upper.getWorldPosition(limp);
  limp.add(new THREE.Vector3(out * 0.34, -0.2, 0.12).applyAxisAngle(UP, body.rotation.y));
  limp.y = Math.max(body.position.y + 0.05, limp.y - 0.12);
  return limp;
}

function placeHand(arm: Limb, gun: Gun, grip: 'grip-right' | 'grip-left', pole: THREE.Vector3, loose: number, body: THREE.Object3D): void {
  handOnGun(gun, grip, null, at, handTurn);
  if (loose > 0) {
    // Falling: the hands let go and drop beside the body.
    at.lerp(hang(arm, grip === 'grip-right' ? 1 : -1, body), loose);
  }
  arm.reach(at, pole);
  if (loose < 1) setWorldRotation(arm.end, handTurn);
}
