import * as THREE from 'three';
import { beepGap, onFloor, taskTicks } from '../shared/bomb.ts';
import { ABOVE, FLASHBANG, FX, HEAVY, isThrown, KNIFE, RIFLE, SNIPER, TEAM, teamOf, TICK_RATE, VIEW, WEAPONS, type Slot } from '../shared/config.ts';
import { middleOf } from '../shared/hitboxes.ts';
import { DEFAULT_LOOK, type Look } from '../shared/look.ts';
import { HOME, placeAt, type GameMap, type Vec3 } from '../shared/map.ts';
import { lerp, unpackYaw } from '../shared/math.ts';
import type { PlayerState } from '../shared/player.ts';
import type { GameEvent } from '../shared/protocol.ts';
import { groundAt, NoiseMaker, surfaceOf } from '../shared/sounds.ts';
import { strikeFirst } from '../shared/strike.ts';
import { aimShare, fuseTicks, isBurning, isThrow, isWoundUp, recoilOffset, type Shot } from '../shared/weapons.ts';
import type { AudioEngine } from './audio/engine.ts';
import type { Eye, Game } from './game.ts';
import { ScopeZoom } from './input/scope.ts';
import type { Mouse } from './input/mouse.ts';
import type { BodyView } from './net/interpolation.ts';
import { accuracy, type Practice, type PracticeFeedback } from './practice/practice.ts';
import type { Dress, Renderer } from './render/renderer.ts';
import type { Hud, Tag } from './ui/hud.ts';
import { alone, Radar, type Sign } from './ui/radar.ts';
import { clockText, minutes, type RoundView } from './ui/roundText.ts';

const RAD = Math.PI / 180;
/** Which bullets leave a line of light: every one of the sniper, some of a gun that fires fast. */
const glows = (slot: Slot, number: number): boolean => slot === SNIPER || ((slot === RIFLE || slot === HEAVY) && number % FX.tracerEvery === 0);
/** Bots to practise on wear the clothes of the other team. */
const TARGET_DRESS: Dress = { team: 1, look: DEFAULT_LOOK };

/** Turns shots and hits into flashes, sounds and camera movement. It never changes a bullet's path. */
export class Combat implements PracticeFeedback {
  /** Less shake, flash and weapon movement, for players who need it. */
  calm = false;
  game: Game | null = null;
  /** Our own look, for the hands in practice. In a battle the room knows it. */
  look: Look = DEFAULT_LOOK;
  /** Set instead of game while practising. */
  practice: Practice | null = null;
  /** Counted for the automated tests. */
  readonly counts = { fired: 0, hits: 0, kills: 0, hurt: 0, enemyShots: 0 };
  readonly radar = new Radar();
  private recoil = { up: 0, side: 0 };
  private shake = { pitch: 0, yaw: 0, roll: 0, left: 0 };
  private deadFor = 0;
  /** How far the gun is at the eye, and how much closer everything looks. */
  private aimed = 0;
  private zoom = 1;
  /** Our own scope. Whoever we watch has set theirs as they like: there the usual one is shown. */
  readonly scope = new ScopeZoom();
  /** We look through our own scope now, so it can be turned. */
  inScope = false;
  private lastPhase = '';
  private lastRound = 0;
  private lastBomb = '';
  private lastHolder: number | null = null;
  /** What the clock showed when the round ended. */
  private lastLeft = 0;
  /** The tick of the next beep. */
  private nextBeep = 0;
  /** Whom our own shot met on screen, by its number. */
  private aimedAt: BodyView | null = null;
  /** Through whose eyes the last picture was. */
  private lastCamera = 0;
  private wasWound = false;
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

  /** The body at the camera: our own, or of the player we watch. */
  private get me(): PlayerState | null {
    return this.practice ? this.practice.prediction.state : (this.game?.body ?? null);
  }

  private get map(): GameMap {
    return this.game?.map ?? HOME;
  }

  /** Everybody a shot of ours can meet. */
  private get foes(): readonly BodyView[] {
    return this.practice ? this.practice.views.filter((v) => v.alive) : (this.game?.foes() ?? []);
  }

  /** Closer or wider, while we look through the scope. */
  turnScope(steps: number): void {
    if (this.inScope) this.scope.turn(steps);
  }

  // ---- What happened

  /** The flash, the shell and the kick of the gun in our own hands. */
  private ownFlash(slot: Slot, number: number, yaw: number, feet: number, end: Vec3): void {
    const { effects, viewmodel } = this.renderer;
    this.audio.ownShot(slot);
    viewmodel.fired(slot);
    if (slot === KNIFE || isThrown(slot)) return;
    this.audio.shell();
    effects.light(0, viewmodel.muzzle);
    effects.puff(viewmodel.muzzle, 0xcfd3d6, 0.22, FX.smokeSeconds, 0.12, 0.35);
    effects.shell(viewmodel.port, yaw, feet);
    const sign = Math.random() < 0.5 ? -1 : 1;
    this.shake = { pitch: FX.shakeDeg * RAD, yaw: FX.shakeDeg * 0.5 * sign * RAD, roll: FX.shakeDeg * sign * RAD, left: FX.shakeMs };
    if (glows(slot, number)) effects.tracer(viewmodel.muzzle, end);
  }

  fired(shot: Shot): void {
    const { effects } = this.renderer;
    const { foes } = this;
    if (isThrow(shot)) {
      this.audio.ownShot(shot.slot);
      this.renderer.viewmodel.fired(shot.slot);
      return;
    }
    this.counts.fired++;
    const { wall, reach, hit, who } = strikeFirst(this.map.solids, shot, foes);
    this.aimedAt = foes[who] ?? null;
    const end = shot.origin.map((o, i) => o + shot.dir[i]! * Math.min(reach, hit?.dist ?? Infinity)) as unknown as Vec3;
    this.ownFlash(shot.slot, shot.number, this.mouse.yaw, this.me?.y ?? 0, end);
    // A bullet that seems to hit somebody leaves no mark until that is confirmed.
    if (!wall || hit) return;
    // A blade leaves a scratch and some dust, no bullet hole.
    if (shot.slot === KNIFE) effects.puff(new THREE.Vector3(...end), 0xb9b4ab, 0.14, FX.dustSeconds / 2, 0.3, 0.1);
    else effects.impact(shot.origin, end);
    this.audio.impact(surfaceOf(wall.solid), end);
  }

  stepped(me: PlayerState): void {
    for (const noise of this.noises.after(me, !!this.game && this.game.team !== this.game.attackers)) this.audio.noise(noise, me.slot, groundAt(this.map.solids, me.x, me.y, me.z), null);
    const wound = isWoundUp(me);
    if (wound && !this.wasWound) this.audio.pin();
    this.wasWound = wound;
  }

  bounced(at: Vec3, fast: number): void {
    this.audio.clink(at, fast);
  }

  /** A sign on the small map: for what our own team threw, or for everything when we only watch. Nothing of an enemy is ever shown there. */
  private sign(kind: Sign['kind'], seat: number, x: number, z: number): void {
    const { game } = this;
    if (!game || game.team === null || (kind !== 'shot' && teamOf(seat) === game.team)) this.radar.heard({ kind, seat, x, z });
  }

  event(e: GameEvent, hit?: BodyView): void {
    const { renderer, game } = this;
    const { effects } = renderer;
    // From above, or beside the bomb: what happens to one player is not felt.
    if (game && (game.above || game.atBomb) && (e.t === 'blinded' || e.t === 'hit' || e.t === 'damaged')) return;
    switch (e.t) {
      case 'shot': {
        // The player we watch: what they see and hear is what we see and hear.
        if (game?.eyes?.seat === e.seat) {
          this.ownFlash(e.slot, e.number, this.lastYaw, this.me?.y ?? 0, e.to);
          if (e.target === 'world' && e.slot !== KNIFE) {
            const wall = effects.impact(e.from, e.to);
            if (wall) this.audio.impact(wall, e.to);
          }
          break;
        }
        if (game?.isFoe(e.seat)) this.counts.enemyShots++;
        if (e.slot !== KNIFE) this.sign('shot', e.seat, e.from[0], e.from[2]);
        const body = renderer.bodyOf(e.seat);
        const muzzle = body?.muzzle ?? new THREE.Vector3(...e.from);
        const from: Vec3 = [muzzle.x, muzzle.y, muzzle.z];
        this.audio.otherShot(e.slot, from);
        body?.fired(e.slot);
        if (e.slot === KNIFE) break;
        if (body) effects.muzzleFlash(muzzle);
        if (glows(e.slot, e.number)) effects.tracer(muzzle, e.to);
        if (e.target === 'world') {
          const wall = effects.impact(from, e.to);
          if (wall) this.audio.impact(wall, e.to);
        }
        break;
      }
      case 'noise': {
        const mine = game?.eyes?.seat === e.seat;
        const slot = mine ? (this.me?.slot ?? 0) : (game?.views.get(e.seat)?.slot ?? 0);
        this.audio.noise(e.noise, slot, groundAt(this.map.solids, e.x, e.y, e.z), mine ? null : [e.x, e.y, e.z], e.seat);
        if (e.noise === 'reload') renderer.bodyOf(e.seat)?.reload();
        break;
      }
      case 'thrown': {
        if (game?.eyes?.seat === e.seat) {
          this.audio.ownShot(e.slot);
          renderer.viewmodel.fired(e.slot);
          break;
        }
        this.audio.otherShot(e.slot, e.at);
        renderer.bodyOf(e.seat)?.fired(e.slot);
        break;
      }
      case 'burst': {
        const at: Vec3 = [e.x, e.y, e.z];
        const flash = e.slot === FLASHBANG;
        this.audio.bang(e.slot, at);
        effects.bang(at, flash);
        this.sign(flash ? 'flash' : 'blast', e.seat, e.x, e.z);
        const far = Math.hypot(e.x - renderer.camera.position.x, e.y - renderer.camera.position.y, e.z - renderer.camera.position.z);
        if (!flash && far < 14) this.shake = { pitch: 0, yaw: 0, roll: 1.6 * (1 - far / 14) * RAD, left: FX.shakeMs * 3.5 };
        break;
      }
      case 'blinded':
        this.hud.blind(e.ms, this.calm);
        this.audio.ringing(e.ms);
        break;
      case 'hit': {
        this.counts.hits++;
        if (e.kill) {
          this.counts.kills++;
          this.audio.kill();
        }
        if (!e.blast && this.me?.slot === KNIFE) this.audio.sliced();
        else this.audio.hit(e.part === 'head' ? 'head' : e.armoured ? 'armour' : 'body');
        this.hud.hit(e.kill ? 'kill' : e.part === 'head' ? 'head' : 'body');
        // Whom a blast has hit is somewhere else than where we aim.
        const at = e.blast ? null : hit ?? (this.aimedAt && game ? game.views.get(this.aimedAt.seat) : null) ?? this.aimedAt;
        if (at) effects.puff([...middleOf(e.part, at)], 0x8c1f16, 0.3, 0.35, 0.6, 0);
        break;
      }
      case 'damaged':
        this.counts.hurt++;
        this.audio.hurt();
        this.hud.hurt(unpackYaw(e.fromYaw), e.damage);
        break;
      case 'kill': {
        const camera = game?.camera ?? 0;
        // The dead do not go on reloading.
        this.audio.stopHandling(e.victim === camera ? null : e.victim);
        const name = (seat: number | null): string => (seat === null ? '' : !game ? (seat === 0 ? 'You' : 'Bot') : seat === game.seat ? 'You' : game.nameOf(seat));
        this.hud.killed({
          killer: e.seat === e.victim ? '' : name(e.seat), helpers: e.helpers.map(name), victim: name(e.victim), weapon: e.weapon, headshot: e.headshot, streak: e.streak, ours: e.seat === camera || e.victim === camera,
          teams: [e.seat === null ? null : teamOf(e.seat), game ? teamOf(e.victim) : 1],
        }, this.calm);
        if (e.seat === camera && e.victim !== camera) this.hud.message(!e.headshot ? 'Kill' : e.weapon === KNIFE ? 'Stabbed from behind' : 'Headshot kill', 1500);
        else if (e.victim === game?.seat && e.seat !== null) this.hud.message(`${name(e.seat)} killed you`, 2500);
        break;
      }
      case 'ace':
        if (game) this.hud.ace(game.nameOf(e.seat), teamOf(e.seat)!, e.seat === game.seat, this.calm);
    }
  }

  scored(points: number, head: boolean): void {
    this.hud.message(`+${points}${head ? '  Headshot' : ''}`, 1100);
  }

  /** Another match or another practice round: nothing from the last one is left on the screen. */
  fresh(): void {
    this.hud.clearKills();
    this.lastPhase = this.lastBomb = '';
    this.lastRound = 0;
    this.spawned();
  }

  spawned(): void {
    this.deadFor = 0;
    this.recoil = { up: 0, side: 0 };
    this.aimedAt = null;
    this.hud.blind(0, this.calm);
    this.radar.quiet();
    this.renderer.effects.clearDecals();
    this.audio.stopHandling('all');
  }

  // ---- The round

  /** Clock, score and messages. */
  private showRound(game: Game): void {
    const { room } = game;
    if (!room?.round) return;
    const { phase } = game;
    const view: RoundView = {
      phase, round: room.round, score: room.score, team: teamOf(game.camera), size: room.setup.size, mode: room.setup.mode,
      names: this.sides(game), ticksLeft: game.ticksLeft, bomb: game.bomb, zones: game.map.zones.map((z) => z.name), closed: game.layout?.closed ?? null,
      carrier: game.bomb?.state === 'carried' && game.bomb.seat === game.camera,
    };
    if (phase === 'live') this.lastLeft = game.ticksLeft;
    if (phase !== this.lastPhase || room.round.number !== this.lastRound) {
      if (phase === 'live' && this.lastPhase === 'freeze') this.audio.signal('start');
      const { result } = room.round;
      if (phase === 'roundEnd' && result && this.lastPhase === 'live') {
        this.audio.signal(view.team === null || result.winner === view.team ? 'won' : 'lost');
      }
      // The room's news about a result may come a moment after the picture.
      if (phase !== 'roundEnd' || result) [this.lastPhase, this.lastRound] = [phase, room.round.number];
    }
    // Always, because somebody may come back in the middle of a round.
    this.renderer.world.marking.show(view.closed);
    this.hud.round(view, clockText(view, this.lastLeft));
    this.hud.teams([0, 1].map((team) => Array.from({ length: room.setup.size }, (_, i) => team * TEAM.size + i)
      .filter((s) => room.seats[s]).map((s) => ({ alive: game.isAlive(s), me: s === game.camera }))));
  }

  /** What is written on both sides of the score. */
  private sides({ room, seat }: Game): readonly [string, string] {
    if (room!.setup.size > 1) return TEAM.names;
    return [0, TEAM.size].map((s) => (s === seat ? 'You' : (room!.seats[s]?.name ?? ''))) as [string, string];
  }

  private showBomb(game: Game, seconds: number): void {
    const { bomb } = game;
    const { renderer, audio } = this;
    const state = bomb?.state ?? '';
    const at: Vec3 | null = bomb && [bomb.x, bomb.y + 0.1, bomb.z];
    // Everybody in the team is told who has it now.
    const holder = bomb?.state === 'carried' ? bomb.seat : null;
    if (holder !== null && holder !== this.lastHolder && game.phase === 'live') {
      this.hud.message(holder === game.seat ? 'You have the bomb' : `${game.nameOf(holder)} has the bomb`, 2200);
    }
    this.lastHolder = holder;
    if (state !== this.lastBomb) {
      if (state === 'planted' && this.lastBomb !== '') audio.signal('planted');
      if (state === 'defused') audio.signal('defused');
      if (state === 'exploded' && at) {
        renderer.effects.explosion([bomb!.x, bomb!.y, bomb!.z]);
        audio.explosion(at);
        const far = Math.hypot(at[0] - renderer.camera.position.x, at[2] - renderer.camera.position.z);
        this.shake = { pitch: 0, yaw: 0, roll: (far < 40 ? 3 : 1) * RAD, left: FX.shakeMs * 6 };
      }
      if (state === 'planted') this.nextBeep = game.tick;
      this.lastBomb = state;
    }
    if (state === 'planted' && at && game.tick >= this.nextBeep) {
      this.nextBeep = game.tick + beepGap(bomb!.endTick - game.tick) * TICK_RATE;
      audio.beep(at);
      renderer.bomb.beep();
      this.hud.beep();
    }
    const back = bomb?.state === 'carried' && bomb.seat !== null && bomb.seat !== game.camera ? (renderer.bodyOf(bomb.seat)?.pack ?? null) : null;
    renderer.bomb.update(bomb, back, seconds);
  }

  private showTask(game: Game, p: PlayerState): void {
    const { task } = game;
    if (task === 'none' || p.hp <= 0) {
      this.hud.task(null);
      return this.hud.offer(game.swap?.gun ?? null);
    }
    this.hud.task({ task, share: Math.min(1, p.use / taskTicks(task)) });
  }

  /** The names over our team-mates, or over everybody for a spectator. */
  private tags(game: Game): Tag[] {
    const mine = teamOf(game.camera);
    const out: Tag[] = [];
    if (game.room!.setup.size === 1 && game.team !== null) return out;
    for (const v of game.views.values()) {
      if (!v.alive || v.seat === game.camera || (game.team !== null && teamOf(v.seat) !== mine)) continue;
      const at = this.project(v.x, v.y + 2.08, v.z);
      if (at) out.push({ seat: v.seat, name: game.nameOf(v.seat), team: teamOf(v.seat)!, hp: v.hp, bomb: game.bomb?.state === 'carried' && game.bomb.seat === v.seat, high: game.above !== null, ...at });
    }
    return out;
  }

  private showPractice({ score, left }: Practice): void {
    this.hud.practice(score.points, left === null ? 'No limit' : minutes(left), left !== null && left <= 10 * TICK_RATE,
      `${accuracy(score)}%`);
  }

  /** Position from the screen centre, in half screens, and the distance. Null when out of view. */
  private project(x: number, y: number, z: number): { x: number; y: number; far: number } | null {
    const { camera } = this.renderer;
    const v = this.v.set(x, y, z).applyMatrix4(camera.matrixWorldInverse);
    if (v.z > -0.2) return null;
    const tan = Math.tan((camera.fov * Math.PI) / 360);
    const at = { x: v.x / (-v.z * tan * camera.aspect), y: v.y / (-v.z * tan), far: v.length() };
    return Math.abs(at.x) < 1.05 && Math.abs(at.y) < 1.05 ? at : null;
  }
  private readonly v = new THREE.Vector3();
  private lastYaw = 0;

  // ---- Every frame

  update(eye: Eye, frameMs: number, showAim: boolean): void {
    const { game, mouse, renderer, me: p } = this;
    const { camera, viewmodel, effects } = renderer;
    const seconds = frameMs / 1000;
    const [yaw, pitch] = eye.turned ? [eye.turned.yaw, eye.turned.pitch] : [mouse.yaw, mouse.pitch];
    this.lastYaw = yaw;
    effects.calm = this.calm;
    // Somebody else's eyes: nothing from the last picture may ease over into this one.
    const seat = game?.camera ?? 0;
    if (seat !== this.lastCamera) {
      this.lastCamera = seat;
      this.recoil = { up: 0, side: 0 };
      this.aimed = 0;
      this.zoom = 1;
      this.deadFor = 0;
      this.hud.blind(0, this.calm);
    }

    // The gun climbs quickly and comes back slowly. The camera shows part of it and the crosshair the rest. At the eye
    // the camera shows all of it, because the sight is always in the middle of the picture. So wherever somebody looks
    // for it, they see where the next bullet goes. The sniper has settled long before its next shot.
    const want = p ? recoilOffset(p) : { up: 0, right: 0 };
    const ease = (now: number, target: number, back: number): number =>
      now + (target - now) * (1 - Math.exp(-frameMs / (Math.abs(target) > Math.abs(now) ? FX.recoilRiseMs : back)));
    this.recoil.up = ease(this.recoil.up, want.up, FX.recoilReturnMs.up);
    this.recoil.side = ease(this.recoil.side, want.right, FX.recoilReturnMs.side);

    this.shake.left = Math.max(0, this.shake.left - frameMs);
    const shake = this.calm ? 0 : Math.min(1, this.shake.left / FX.shakeMs) ** 2;
    const alive = p !== null && p.hp > 0;
    this.deadFor = alive || !p ? 0 : this.deadFor + frameMs;
    const fall = Math.min(1, this.deadFor / 350);

    // Aiming: everything comes closer, and the mouse slows down by the same share.
    const aim = p ? WEAPONS[p.slot].aim : null;
    const share = aim && alive ? aimShare(p) : 0;
    const follow = 1 - Math.exp(-frameMs / FX.aimEaseMs);
    this.aimed += (share * share * (3 - 2 * share) - this.aimed) * follow;
    const own = p !== null && WEAPONS[p.slot].scope && !eye.turned;
    this.zoom += (lerp(1, own ? this.scope.ease(frameMs) : aim?.zoom ?? 1, share * share * (3 - 2 * share)) - this.zoom) * follow;
    this.inScope = own && alive && share > 0.3;
    mouse.zoom = eye.turned ? 1 : this.zoom;
    const shown = p && WEAPONS[p.slot].scope ? FX.cameraRecoil : lerp(FX.cameraRecoil, 1, this.aimed);
    const above = eye.ground !== undefined;
    const fov = (Math.atan(Math.tan((VIEW.fovVertical * RAD) / 2) / (above ? ABOVE.zoom : this.zoom)) * 2) / RAD;
    if (Math.abs(camera.fov - fov) > 1e-3) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }

    camera.position.set(eye.x, eye.y - fall * Math.max(0, eye.y - (p?.y ?? 0) - 0.3), eye.z);
    camera.rotation.set(
      pitch + this.recoil.up * shown + (p?.flinchUp ?? 0) / 1e5 + shake * this.shake.pitch,
      yaw - this.recoil.side * shown - (p?.flinchRight ?? 0) / 1e5 + shake * this.shake.yaw,
      shake * this.shake.roll + fall * 0.5,
    );
    camera.updateMatrixWorld(true);
    renderer.cut(above);
    // Where we are in the map: from above that is the place in the middle of the picture.
    const here = eye.ground ?? eye;

    const views = this.practice ? new Map(this.practice.views.map((v) => [v.seat, v])) : new Map(game!.views);
    // Whoever we look through has no body in front of the camera.
    if (eye.turned) views.delete(seat);
    renderer.people(views, (s) => (game ? { team: teamOf(s), look: game.room?.seats[s]?.look ?? DEFAULT_LOOK } : TARGET_DRESS), seconds);
    if (views.size > 1 || (game && game.room!.setup.size > 1)) renderer.world.lightAll([...views.values()], here, seconds);
    else renderer.world.light([...views.values()][0] ?? null, here, seconds);
    if (game) this.showBomb(game, seconds);
    else renderer.bomb.update(null, null, seconds);
    // Behind a scope there is only the picture in it.
    const scoped = p !== null && alive && WEAPONS[p.slot].scope && this.aimed > 0.7;
    viewmodel.dress(game ? game.room?.seats[seat]?.look ?? DEFAULT_LOOK : this.look);
    if (p && !scoped) viewmodel.update(p, yaw, pitch, camera, frameMs, this.calm, this.aimed);
    else viewmodel.hide();
    renderer.floor.show(game?.floor.items ?? []);
    const from = game ?? this.practice!;
    renderer.nades.show(from.flights.list, from.alpha);
    effects.update(seconds);
    this.audio.solids = this.map.solids;
    this.audio.update([here.x, here.y, here.z], yaw, above ? 0 : pitch, views);
    // The dot in the sight of the rifle takes the place of the crosshair.
    this.hud.update(p, yaw, { up: this.recoil.up * (1 - shown), right: this.recoil.side * (1 - shown) }, frameMs, showAim, p !== null && (p.slot === RIFLE || p.slot === SNIPER) && this.aimed > 0.5, camera.fov,
      scoped ? { zoom: own ? this.zoom : null, hint: own && !this.scope.known } : null);
    renderer.world.shafts.tick(seconds);
    renderer.world.festive.update(seconds, game !== null && game.phase !== 'live');
    renderer.dazzle(this.hud.white);
    // How long the grenade in the hand has left.
    const fuse = p && alive && !above && isThrown(p.slot) && isBurning(p) ? fuseTicks(p.slot) : 0;
    // And after the throw the next one of ours that goes off, so that we know when to look away or to run in.
    const flying = above ? undefined : from.flights.list.filter((a) => a.seat === seat && a.f.left > 0).sort((a, b) => a.f.left - b.f.left)[0];
    this.hud.fuse(fuse > 0 ? { slot: p!.slot, flying: false, share: 1 - p!.actionTicks / fuse, seconds: p!.actionTicks / TICK_RATE }
      : flying ? { slot: flying.f.slot, flying: true, share: 1 - flying.f.left / fuseTicks(flying.f.slot), seconds: flying.f.left / TICK_RATE } : null);
    this.radar.update(game ?? alone(this.map, p, this.practice!.flights), { ...eye, ...here }, yaw, seconds);
    if (game) {
      this.showRound(game);
      this.hud.tags(this.tags(game));
      if (p) this.showTask(game, p);
      else this.hud.task(null);
      this.hud.purse(game.money, game.table.shop && game.eyes === null);
      const other = game.eyes?.seat ?? null;
      const spectator = game.team === null;
      this.hud.watching(game.above ? { name: 'From above', team: null, spectator, above: true }
        : other !== null ? { name: game.nameOf(other), team: teamOf(other)!, spectator, above: false }
          : game.atBomb ? { name: `Your bomb at ${game.bomb!.zone}`, team: game.team, spectator, above: false, note: 'Nobody of your team is left' } : null);
      this.hud.place(placeAt(this.map, here.x, here.z), onBomb(game));
    } else if (this.practice) {
      this.showPractice(this.practice);
      this.hud.purse(null, true);
      this.hud.place(placeAt(this.map, eye.x, eye.z), '');
    }
  }
}

/** What our team needs to know about a bomb that nobody carries. */
function onBomb(game: Game): string {
  const { bomb, team, attackers, phase, room } = game;
  if (!bomb || !onFloor(bomb) || phase === 'freeze') return '';
  if (bomb.state === 'planted') {
    // The round goes on without them, until somebody has defused it or it goes off.
    const down = room!.seats.every((p, s) => !p || teamOf(s) !== attackers || !game.isAlive(s));
    return down && team !== null && team !== attackers ? `Nobody guards the bomb any more. Defuse it at ${bomb.zone}` : `Bomb planted at ${bomb.zone}`;
  }
  return team === null || team === attackers ? 'The bomb lies on the ground' : '';
}
