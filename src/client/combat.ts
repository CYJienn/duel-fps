import * as THREE from 'three';
import { FX, KNIFE, SOUND, TICK_RATE, VIEW, WEAPONS } from '../shared/config.ts';
import { MAP, type Vec3 } from '../shared/map.ts';
import { isRevealed } from '../shared/match.ts';
import { lerp, unpackYaw } from '../shared/math.ts';
import type { PlayerState } from '../shared/player.ts';
import type { GameEvent } from '../shared/protocol.ts';
import { groundAt, NoiseMaker, surfaceOf } from '../shared/sounds.ts';
import { strike } from '../shared/strike.ts';
import { aimShare, recoilOffset, type Shot } from '../shared/weapons.ts';
import type { AudioEngine } from './audio/engine.ts';
import type { Game } from './game.ts';
import type { Mouse } from './input/mouse.ts';
import type { OpponentView } from './net/interpolation.ts';
import { accuracy, type Practice, type PracticeFeedback } from './practice/practice.ts';
import type { Renderer } from './render/renderer.ts';
import type { Hud } from './ui/hud.ts';
import { clockText, minutes, type RoundView } from './ui/roundText.ts';

const RAD = Math.PI / 180;

/** Turns shots and hits into flashes, sounds and camera movement. It never changes a bullet's path. */
export class Combat implements PracticeFeedback {
  /** Less shake, flash and weapon movement, for players who need it. */
  calm = false;
  game: Game | null = null;
  /** Set instead of game while practising. */
  practice: Practice | null = null;
  /** Counted for the automated tests. */
  readonly counts = { fired: 0, hits: 0, kills: 0, hurt: 0, enemyShots: 0 };
  private recoil = { up: 0, side: 0 };
  private shake = { pitch: 0, yaw: 0, roll: 0, left: 0 };
  private deadFor = 0;
  /** How far the gun is at the eye, and how much closer everything looks. */
  private aimed = 0;
  private zoom = 1;
  private lastPhase = '';
  private wasRevealed = false;
  /** What the clock showed when the round ended. */
  private lastLeft = 0;
  private readonly renderer: Renderer;
  private readonly hud: Hud;
  private readonly audio: AudioEngine;
  private readonly noises = new NoiseMaker();
  private readonly mouse: Mouse;

  constructor(renderer: Renderer, hud: Hud, audio: AudioEngine, mouse: Mouse) {
    this.renderer = renderer;
    this.hud = hud;
    this.audio = audio;
    this.mouse = mouse;
  }

  private get me(): PlayerState | null {
    return (this.game ?? this.practice)?.prediction.state ?? null;
  }

  /** Everybody who can be seen and hit: one opponent, or the bots of a practice round. */
  private get foes(): readonly (OpponentView | null)[] {
    return this.practice ? this.practice.views : [this.game?.opponentView ?? null];
  }

  // ---- What happened

  fired(shot: Shot): void {
    const { effects, viewmodel } = this.renderer;
    this.counts.fired++;
    this.audio.ownShot(shot.slot);
    viewmodel.fired(shot.slot);
    const found = this.foes.map((foe) => strike(MAP.solids, shot, foe?.alive ? foe : null));
    const { wall, reach } = found[0] ?? strike(MAP.solids, shot, null);
    const bodies = found.flatMap(({ hit }) => hit?.dist ?? []);
    const end = shot.origin.map((o, i) => o + shot.dir[i]! * Math.min(reach, ...bodies)) as unknown as Vec3;
    if (shot.slot === KNIFE) {
      // A scratch and some dust, no bullet hole.
      if (wall && bodies.length === 0) {
        effects.puff(new THREE.Vector3(...end), 0xb9b4ab, 0.14, FX.dustSeconds / 2, 0.3, 0.1);
        this.audio.impact(surfaceOf(wall.solid.id), end);
      }
      return;
    }
    this.audio.shell();
    effects.light(0, viewmodel.muzzle);
    effects.puff(viewmodel.muzzle, 0xcfd3d6, 0.22, FX.smokeSeconds, 0.12, 0.35);
    effects.shell(viewmodel.port, this.mouse.yaw, this.me?.y ?? 0);
    const sign = Math.random() < 0.5 ? -1 : 1;
    this.shake = { pitch: FX.shakeDeg * RAD, yaw: FX.shakeDeg * 0.5 * sign * RAD, roll: FX.shakeDeg * sign * RAD, left: FX.shakeMs };

    if (shot.slot === 0 && shot.number % FX.tracerEvery === 0) effects.tracer(viewmodel.muzzle, end);
    // A bullet that seems to hit somebody leaves no mark until that is confirmed.
    if (wall && bodies.length === 0) {
      effects.impact(shot.origin, end);
      this.audio.impact(surfaceOf(wall.solid.id), end);
    }
  }

  stepped(me: PlayerState): void {
    for (const noise of this.noises.after(me)) this.audio.noise(noise, me.slot, groundAt(MAP.solids, me.x, me.y, me.z), null);
  }

  event(e: GameEvent, hit?: OpponentView): void {
    const { effects, opponent } = this.renderer;
    switch (e.t) {
      case 'shot': {
        this.counts.enemyShots++;
        const { muzzle } = opponent;
        const from: Vec3 = [muzzle.x, muzzle.y, muzzle.z];
        this.audio.otherShot(e.slot, from);
        opponent.fired(e.slot);
        if (e.slot === KNIFE) break;
        effects.muzzleFlash(muzzle);
        const end: Vec3 = [e.x, e.y, e.z];
        if (e.slot === 0 && e.number % FX.tracerEvery === 0) effects.tracer(muzzle, end);
        if (e.target === 'world') {
          const wall = effects.impact(from, end);
          if (wall) this.audio.impact(wall, end);
        }
        break;
      }
      case 'noise': {
        this.audio.noise(e.noise, this.game?.opponentView?.slot ?? 0, groundAt(MAP.solids, e.x, e.y, e.z), [e.x, e.y, e.z]);
        if (e.noise === 'reload') opponent.reload();
        break;
      }
      case 'hit': {
        this.counts.hits++;
        if (e.kill) {
          this.counts.kills++;
          this.audio.kill();
        }
        if (this.me?.slot === KNIFE) this.audio.stabbed();
        else this.audio.hit(e.part === 'head' ? 'head' : e.armoured ? 'armour' : 'body');
        this.hud.hit(e.kill ? 'kill' : e.part === 'head' ? 'head' : 'body');
        const foe = hit ?? this.game?.opponentView;
        if (foe) effects.puff([foe.x, foe.y + (e.part === 'head' ? 1.65 : e.part === 'legs' ? 0.5 : 1.25), foe.z], 0x8c1f16, 0.3, 0.35, 0.6, 0);
        break;
      }
      case 'damaged':
        this.counts.hurt++;
        this.audio.hurt();
        this.hud.hurt(unpackYaw(e.fromYaw), e.damage);
        break;
      case 'kill': {
        const mine = e.seat === (this.game?.seat ?? 0);
        // The dead do not go on reloading.
        this.audio.stopHandling(mine);
        const them = this.game ? this.game.room?.players[1 - this.game.seat]?.name ?? 'Opponent' : 'Bot';
        this.hud.killed(mine ? 'You' : them, e.slot, e.headshot, mine ? them : 'You', mine);
        if (mine) this.hud.message(e.headshot ? 'Headshot kill' : 'Kill', 1500);
      }
    }
  }

  scored(points: number, head: boolean): void {
    this.hud.message(`+${points}${head ? '  Headshot' : ''}`, 1100);
  }

  /** Another match or another practice round: nothing from the last one is left on the screen. */
  fresh(): void {
    this.hud.clearKills();
    this.spawned();
  }

  spawned(): void {
    this.deadFor = 0;
    this.recoil = { up: 0, side: 0 };
    this.renderer.effects.clearDecals();
    this.audio.stopHandling(false);
    this.audio.stopHandling(true);
  }

  /** Clock, score, messages and the reveal near the end of a round. */
  private showRound(game: Game): void {
    const { room, seat } = game;
    if (!room?.round) return;
    const view: RoundView = {
      phase: game.phase, round: room.round, score: room.score, seat,
      opponent: room.players[1 - seat]?.name ?? 'Opponent', ticksLeft: game.ticksLeft,
    };
    if (game.phase === 'live') this.lastLeft = game.ticksLeft;
    const revealed = isRevealed(game.phase, game.ticksLeft);
    if (game.phase !== this.lastPhase || revealed !== this.wasRevealed) {
      if (game.phase === 'live' && this.lastPhase === 'freeze') this.audio.signal('start');
      const winner = game.phase === 'roundEnd' && this.lastPhase === 'live' ? room.round.result?.winner : null;
      if (winner != null) this.audio.signal(winner === seat ? 'won' : 'lost');
      if (revealed) {
        this.audio.signal('reveal');
        this.hud.message('Positions revealed');
      }
      this.lastPhase = game.phase;
      this.wasRevealed = revealed;
    }
    this.hud.round(view, clockText(view, this.lastLeft), revealed);
    const foe = revealed && game.opponentView?.alive ? game.opponentView : null;
    this.hud.reveal(foe && this.onScreen(foe.x, foe.y + 2.05, foe.z));
  }

  private showPractice({ score, left }: Practice): void {
    this.hud.practice(score.points, left === null ? 'No limit' : minutes(left), left !== null && left <= 10 * TICK_RATE,
      `${accuracy(score)}%`);
  }

  /** Position from the screen centre, in half screens. Pulled to the edge when out of view. */
  private onScreen(x: number, y: number, z: number): { x: number; y: number } {
    const { camera } = this.renderer;
    const v = new THREE.Vector3(x, y, z).applyMatrix4(camera.matrixWorldInverse);
    const tan = Math.tan((camera.fov * Math.PI) / 360);
    const depth = Math.max(Math.abs(v.z), 0.01);
    let sx = v.x / (depth * tan * camera.aspect);
    let sy = v.y / (depth * tan);
    // Behind us: the arrow belongs on the edge of the side we would have to turn to.
    if (v.z > 0) [sx, sy] = [Math.sign(sx || 1) * Math.max(1, Math.abs(sx)), Math.min(sy, 0)];
    const over = Math.max(1, Math.abs(sx) / 0.94, Math.abs(sy) / 0.86);
    return { x: sx / over, y: sy / over };
  }

  // ---- Every frame

  update(eye: { x: number; y: number; z: number }, frameMs: number, showAim: boolean): void {
    const { game, mouse, renderer, me: p, foes } = this;
    if (!p) return;
    const { camera, viewmodel, effects } = renderer;
    effects.calm = this.calm;

    // The camera follows part of the recoil: quickly up, slowly back.
    const want = recoilOffset(p);
    const ease = (now: number, target: number, back: number): number =>
      now + (target - now) * (1 - Math.exp(-frameMs / (Math.abs(target) > Math.abs(now) ? FX.recoilRiseMs : back)));
    this.recoil.up = ease(this.recoil.up, want.up * FX.cameraRecoil, FX.recoilReturnMs.up);
    this.recoil.side = ease(this.recoil.side, want.right * FX.cameraRecoil, FX.recoilReturnMs.side);

    this.shake.left = Math.max(0, this.shake.left - frameMs);
    const shake = this.calm ? 0 : (this.shake.left / FX.shakeMs) ** 2;
    this.deadFor = p.hp > 0 ? 0 : this.deadFor + frameMs;
    const fall = Math.min(1, this.deadFor / 350);

    // Aiming: everything comes closer, and the mouse slows down by the same share.
    const { aim } = WEAPONS[p.slot];
    const share = aim && p.hp > 0 ? aimShare(p) : 0;
    const follow = 1 - Math.exp(-frameMs / FX.aimEaseMs);
    this.aimed += (share * share * (3 - 2 * share) - this.aimed) * follow;
    this.zoom += (lerp(1, aim?.zoom ?? 1, share * share * (3 - 2 * share)) - this.zoom) * follow;
    mouse.zoom = this.zoom;
    const fov = (Math.atan(Math.tan((VIEW.fovVertical * RAD) / 2) / this.zoom) * 2) / RAD;
    if (Math.abs(camera.fov - fov) > 1e-3) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }

    camera.position.set(eye.x, eye.y - fall * Math.max(0, eye.y - p.y - 0.3), eye.z);
    camera.rotation.set(
      mouse.pitch + this.recoil.up + p.flinchUp / 1e5 + shake * this.shake.pitch,
      mouse.yaw - this.recoil.side - p.flinchRight / 1e5 + shake * this.shake.yaw,
      shake * this.shake.roll + fall * 0.5,
    );
    camera.updateMatrixWorld(true);
    renderer.bodies.forEach((b, i) => b.update(foes[i] ?? null, frameMs / 1000));
    if (this.practice) renderer.world.lightAll(this.practice.views, frameMs / 1000);
    else renderer.world.light(foes[0] ?? null, frameMs / 1000);
    viewmodel.update(p, mouse.yaw, mouse.pitch, camera, frameMs, this.calm, this.aimed);
    effects.update(frameMs / 1000);
    const foe = game?.opponentView;
    this.audio.update([eye.x, eye.y, eye.z], mouse.yaw, mouse.pitch, foe ? [foe.x, foe.y + SOUND.sourceHeight, foe.z] : null);
    // The dot in the sight of the rifle takes the place of the crosshair.
    this.hud.update(p, mouse.yaw, frameMs, showAim, p.slot === 0 && this.aimed > 0.5, camera.fov);
    if (game) this.showRound(game);
    else if (this.practice) this.showPractice(this.practice);
  }
}
