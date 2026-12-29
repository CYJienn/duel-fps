import { PRACTICE, TICK_MS, TICK_RATE, WEAPONS } from '../../shared/config.ts';
import type { Part } from '../../shared/hitboxes.ts';
import { MAP } from '../../shared/map.ts';
import { packPitch, packYaw } from '../../shared/math.ts';
import { freshPlayer } from '../../shared/player.ts';
import { strike } from '../../shared/strike.ts';
import type { Shot } from '../../shared/weapons.ts';
import type { GameFeedback } from '../game.ts';
import { AimKey } from '../input/aimKey.ts';
import type { Keyboard } from '../input/keyboard.ts';
import type { Mouse } from '../input/mouse.ts';
import type { OpponentView } from '../net/interpolation.ts';
import { Prediction } from '../net/prediction.ts';
import { Targets, type Kind, type Target } from './targets.ts';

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
  views: OpponentView[] = [];
  score: Score = { points: 0, shots: 0, hits: 0, kills: 0, heads: 0 };
  /** Ticks left, or null without a limit. */
  left: number | null = null;
  /** 'ready' until the player starts, 'over' when the time is up. */
  phase: 'ready' | 'playing' | 'over' = 'ready';
  readonly targets: Targets;
  private accumulator = 0;
  private readonly aimKey = new AimKey();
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
    this.prediction.place(freshPlayer(PRACTICE.start));
    this.mouse.yaw = PRACTICE.start.yaw;
    this.mouse.pitch = 0;
    this.accumulator = 0;
    this.aimKey.reset();
    this.score = { points: 0, shots: 0, hits: 0, kills: 0, heads: 0 };
    this.targets.start(kind, this.prediction.state!, this.mouse.yaw);
    this.feedback.spawned();
  }

  start(kind: Kind, timed: boolean): void {
    this.reset(kind);
    this.left = timed ? PRACTICE.seconds * TICK_RATE : null;
    this.phase = 'playing';
  }

  /** Time stands still while running is false. */
  frame(frameMs: number, running: boolean): { x: number; y: number; z: number } | null {
    if (running && this.phase === 'playing') {
      this.accumulator = Math.min(this.accumulator + frameMs, 250);
      while (this.accumulator >= TICK_MS && this.phase === 'playing') {
        this.accumulator -= TICK_MS;
        this.step();
      }
    }
    const alpha = this.accumulator / TICK_MS;
    const eye = this.prediction.eye(alpha, frameMs / 1000);
    if (eye) this.views = this.targets.list.map((t) => t.view(alpha, [eye.x, eye.y, eye.z]));
    return eye;
  }

  private step(): void {
    const { prediction, mouse } = this;
    const me = prediction.state!;
    const shot = prediction.apply({
      seq: 0, buttons: this.aimKey.read(this.keyboard.take(), me), yaw: packYaw(mouse.yaw), pitch: packPitch(mouse.pitch), viewTime: 0,
    });
    prediction.settle();
    // There is always another magazine.
    me.spare = [WEAPONS[0].spare, WEAPONS[1].spare];
    if (shot) {
      this.feedback.fired(shot);
      this.resolve(shot);
    }
    this.feedback.stepped(me);
    this.targets.step(me, mouse.yaw);
    // The clock waits for the first shot, so there is time to look round and to try the mouse.
    if (this.left === null || this.score.shots === 0 || --this.left > 0) return;
    this.phase = 'over';
    this.onOver();
  }

  private resolve(shot: Shot): void {
    const { score, views } = this;
    const { list } = this.targets;
    score.shots++;
    let reach = Infinity;
    let first: { target: Target; part: Part; view: OpponentView } | null = null;
    for (const [i, view] of views.entries()) {
      const target = list[i]!;
      const { hit } = strike(MAP.solids, shot, view.alive && target.alive ? view : null);
      if (!hit || hit.dist >= reach) continue;
      reach = hit.dist;
      first = { target, part: hit.part, view };
    }
    if (!first) return;
    const { target, part, view } = first;
    const d = target.hit(shot.slot, part, reach);
    score.hits++;
    this.feedback.event({ t: 'hit', part, damage: d.hp, armoured: d.armoured, kill: d.kill }, view);
    if (!d.kill) return;
    const head = part === 'head';
    const points = PRACTICE.points.kill + (head ? PRACTICE.points.head : 0) + (target.track ? PRACTICE.points.moving : 0);
    score.kills++;
    if (head) score.heads++;
    score.points += points;
    this.feedback.event({ t: 'kill', seat: 0, slot: shot.slot, headshot: head });
    this.feedback.scored(points, head);
  }
}
