import { FLASHBANG, PRACTICE, TEAM, THROW, TICK_MS, TICK_RATE, WEAPONS, type Slot } from '../../shared/config.ts';
import { blindMs, startOf, type Flight } from '../../shared/grenade.ts';
import { HOME, type Vec3 } from '../../shared/map.ts';
import { packPitch, packYaw } from '../../shared/math.ts';
import { eyeHeight } from '../../shared/movement.ts';
import { FULL_KIT, freshPlayer } from '../../shared/player.ts';
import { strikeFirst } from '../../shared/strike.ts';
import { gunOf, type Good } from '../../shared/shop.ts';
import { giveGun, isThrow, type Shot } from '../../shared/weapons.ts';
import type { Eye, GameFeedback } from '../game.ts';
import type { Keyboard } from '../input/keyboard.ts';
import type { Mouse } from '../input/mouse.ts';
import { Flights } from '../net/flights.ts';
import type { BodyView } from '../net/interpolation.ts';
import { Prediction } from '../net/prediction.ts';
import { Targets, type Kind } from './targets.ts';

export interface Score {
  points: number;
  shots: number;
  hits: number;
  kills: number;
  heads: number;
}
export const accuracy = (s: Score): number => (s.shots === 0 ? 0 : Math.round((100 * s.hits) / s.shots));

export interface PracticeFeedback extends GameFeedback {
  scored(points: number, head: boolean): void;
}

/**
 * Shooting at bots that never shoot back. There is no opponent, so there is nothing to cheat and no
 * server: this browser decides everything, with the same movement, guns and damage as in a match.
 */
export class Practice {
  readonly prediction = new Prediction();
  /** Where the bots are on screen. Shots are judged by exactly this. */
  views: BodyView[] = [];
  score: Score = { points: 0, shots: 0, hits: 0, kills: 0, heads: 0 };
  /** Ticks left, or null without a limit. */
  left: number | null = null;
  /** 'ready' until the player starts, 'over' when the time is up. */
  phase: 'ready' | 'playing' | 'over' = 'ready';
  readonly targets: Targets;
  readonly flights = new Flights();
  /** Progress towards the next step, 0 to 1. */
  alpha = 0;
  /** The player has fired or thrown something in this round. */
  private begun = false;
  private accumulator = 0;
  private readonly mouse: Mouse;
  private readonly keyboard: Keyboard;
  private readonly feedback: PracticeFeedback;
  private readonly onOver: () => void;

  constructor(mouse: Mouse, keyboard: Keyboard, feedback: PracticeFeedback, onOver: () => void, random?: () => number) {
    this.mouse = mouse;
    this.keyboard = keyboard;
    this.feedback = feedback;
    this.onOver = onOver;
    this.targets = new Targets(random);
    this.reset('both');
  }

  private reset(kind: Kind): void {
    this.prediction.seed = Math.floor(Math.random() * 2 ** 31);
    this.prediction.place(freshPlayer(PRACTICE.start, { ...FULL_KIT, pouch: [...THROW.most] }));
    this.flights.clear();
    this.begun = false;
    this.mouse.yaw = PRACTICE.start.yaw;
    this.mouse.pitch = 0;
    this.accumulator = 0;
    this.score = { points: 0, shots: 0, hits: 0, kills: 0, heads: 0 };
    this.targets.start(kind, this.prediction.state!, this.mouse.yaw);
    this.feedback.spawned();
  }

  start(kind: Kind, timed: boolean): void {
    this.reset(kind);
    this.left = timed ? PRACTICE.seconds * TICK_RATE : null;
    this.phase = 'playing';
  }

  /** Every gun is free here. */
  take(good: Good): void {
    const gun = gunOf(good);
    if (gun !== null && this.prediction.state) giveGun(this.prediction.state, gun);
  }

  /** Time stands still while running is false. */
  frame(frameMs: number, running: boolean): Eye | null {
    if (running && this.phase === 'playing') {
      this.accumulator = Math.min(this.accumulator + frameMs, 250);
      while (this.accumulator >= TICK_MS && this.phase === 'playing') {
        this.accumulator -= TICK_MS;
        this.step();
      }
    }
    const alpha = (this.alpha = this.accumulator / TICK_MS);
    const eye = this.prediction.eye(alpha, frameMs / 1000);
    if (eye) this.views = this.targets.list.map((t, i) => t.view(alpha, [eye.x, eye.y, eye.z], TEAM.size + i));
    return eye && { ...eye, turned: null };
  }

  private step(): void {
    const { prediction, mouse } = this;
    const me = prediction.state!;
    const shot = prediction.apply({
      seq: 0, buttons: this.keyboard.take(), yaw: packYaw(mouse.yaw), pitch: packPitch(mouse.pitch), viewTime: 0,
    });
    prediction.settle();
    // There is always another magazine.
    me.spare = [WEAPONS[0].spare, WEAPONS[1].spare];
    me.pouch = [...THROW.most];
    this.fly();
    if (shot) {
      this.begun = true;
      this.feedback.fired(shot);
      if (isThrow(shot)) this.flights.own(0, startOf(HOME, shot.slot, shot.origin, shot.dir, shot.vel));
      else this.resolve(shot);
    }
    this.feedback.stepped(me);
    this.targets.step(me, mouse.yaw);
    // The clock waits for the first shot, so there is time to look round and to try the mouse.
    if (this.left === null || !this.begun || --this.left > 0) return;
    this.phase = 'over';
    this.onOver();
  }

  private resolve(shot: Shot): void {
    const { score, views } = this;
    const { list } = this.targets;
    score.shots++;
    const { hit, who } = strikeFirst(HOME.solids, shot, views.map((view, i) => (view.alive && list[i]!.alive ? view : null)));
    if (!hit) return;
    const [target, view, { part }] = [list[who]!, views[who]!, hit];
    const d = target.hit(shot.slot, part, hit.dist);
    score.hits++;
    this.feedback.event({ t: 'hit', part, damage: d.hp, armoured: d.armoured, kill: d.kill }, view);
    if (d.kill) this.killed(who, shot.slot, part === 'head');
  }

  private fly(): void {
    this.flights.step(HOME, (at, fast) => this.feedback.bounced(at, fast));
    for (const { f } of this.flights.list.filter((a) => a.f.left <= 0)) this.goOff(f);
    this.flights.list = this.flights.list.filter((a) => a.f.left > 0);
  }

  private goOff({ slot, x, y, z }: Flight): void {
    this.feedback.event({ t: 'burst', id: 0, seat: 0, slot, x, y, z });
    const at: Vec3 = [x, y, z];
    if (slot === FLASHBANG) {
      const me = this.prediction.state!;
      const ms = blindMs(HOME.solids, [me.x, me.y + eyeHeight(me.crouch), me.z], this.mouse.yaw, this.mouse.pitch, at);
      if (ms > 150) this.feedback.event({ t: 'blinded', ms });
      return;
    }
    // It cannot hurt us here.
    this.targets.list.forEach((target, who) => {
      const d = target.blast([x, y + 0.05, z]);
      if (!d) return;
      this.feedback.event({ t: 'hit', part: 'chest', damage: d.hp, armoured: d.armoured, kill: d.kill, blast: true });
      if (d.kill) this.killed(who, slot, false);
    });
  }

  private killed(who: number, weapon: Slot, head: boolean): void {
    const { score } = this;
    const [target, view] = [this.targets.list[who]!, this.views[who]!];
    const points = PRACTICE.points.kill + (head ? PRACTICE.points.head : 0) + (target.track ? PRACTICE.points.moving : 0);
    score.kills++;
    if (head) score.heads++;
    score.points += points;
    this.feedback.event({ t: 'kill', seat: 0, victim: view.seat, weapon, headshot: head, helpers: [] });
    this.feedback.scored(points, head);
  }
}
