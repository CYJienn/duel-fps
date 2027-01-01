import { TICK_RATE } from '../../src/shared/config.ts';
import { newBomb } from '../../src/shared/bomb.ts';
import { FULL_KIT } from '../../src/shared/player.ts';
import { HOME, type Vec3 } from '../../src/shared/map.ts';
import { newMatch } from '../../src/shared/match.ts';
import { packPitch, packYaw } from '../../src/shared/math.ts';
import { BTN, eyeHeight } from '../../src/shared/movement.ts';
import { navOf } from '../../src/shared/nav.ts';
import type { Command } from '../../src/shared/protocol.ts';
import { recoilOffset } from '../../src/shared/weapons.ts';
import { Simulation } from '../../src/server/simulation.ts';
import { DEMO } from '../../src/client/ui/demo.ts';

/*
 * The match that the demo video shows. The rules, the guns and every hit are the real ones: only the
 * hands of both players follow a script. It always plays out in the same way.
 */

const SEED = 20;
/** Seconds into the last fight at which the opponent steps out. */
const OUT = 2.75;
/** Seconds into the scene at which the bomb is planted. */
const PLANTED = 6.6;
/** In zone B, close to the doorway to the side hall. */
const BOMB_AT: readonly [number, number] = [-1.4, -21.0];
/** In the side hall, from where the doorway shows the bomb. */
const POST: readonly [number, number] = [-3.6, -15.2];
/** The doorway from the middle hall to the side hall, and the one from there into the loading bay. */
const DOORS = [[-5.7, -12.4], [-2.6, -17.9]] as const;
const turn = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const RAD = Math.PI / 180;

/** Presses the keys and moves the mouse of one player, as smoothly as a hand would. */
class Hands {
  yaw: number;
  pitch = 0;
  buttons = 0;
  /** Walk to this place, wherever the view points. */
  goal: readonly [number, number] | null = null;
  /** Look at this point, or along this direction when it is an angle. */
  look: Vec3 | number;
  /** How quickly the view follows. */
  speed = 9;
  /** Pull the mouse down against the climbing gun: 0 not at all, 1 completely. */
  pull = 0;
  private turning = { yaw: 0, pitch: 0 };
  readonly seat: 0 | 5;
  private seq = 0;

  constructor(seat: 0 | 5, yaw: number) {
    this.seat = seat;
    this.yaw = this.look = yaw;
  }

  arrived(sim: Simulation, within = 0.35): boolean {
    const { x, z } = sim.players[this.seat]!.state;
    return !this.goal || Math.hypot(this.goal[0] - x, this.goal[1] - z) < within;
  }

  command(sim: Simulation): Command {
    const s = sim.players[this.seat]!.state;
    let [yaw, pitch] = [this.look as number, 0];
    if (typeof this.look !== 'number') {
      const [x, y, z] = [this.look[0] - s.x, this.look[1] - s.y - eyeHeight(s.crouch), this.look[2] - s.z];
      [yaw, pitch] = [Math.atan2(-x, -z), Math.atan2(y, Math.hypot(x, z))];
    }
    const kick = recoilOffset(s);
    // A spring without any overshoot.
    const [w, dt] = [this.speed, 1 / TICK_RATE];
    const follow = (key: 'yaw' | 'pitch', off: number): number => {
      this.turning[key] += (off * w * w - 2 * w * this.turning[key]) * dt;
      return this.turning[key] * dt;
    };
    this.yaw += follow('yaw', turn(yaw + kick.right * this.pull - this.yaw));
    this.pitch += follow('pitch', pitch - kick.up * this.pull - this.pitch);

    let b = this.buttons;
    if (this.goal && !this.arrived(sim, 0.15)) {
      const way = turn(Math.atan2(s.x - this.goal[0], s.z - this.goal[1]) - this.yaw);
      if (Math.cos(way) > 0.38) b |= BTN.forward;
      if (Math.cos(way) < -0.38) b |= BTN.back;
      if (Math.sin(way) > 0.38) b |= BTN.left;
      if (Math.sin(way) < -0.38) b |= BTN.right;
    }
    return { seq: ++this.seq, buttons: b, yaw: packYaw(this.yaw), pitch: packPitch(this.pitch), viewTime: sim.tick * 256 };
  }
}

export interface Take {
  sim: Simulation;
  seed: number;
  /** What our player pressed in the last tick, for drawing. */
  last: Command | null;
  seconds: number;
  step(): void;
}

export function demo(): Take {
  // Round 5 at 3 to 1. We attack from the west and carry the bomb.
  const match = { ...newMatch(0, 1, HOME, SEED), round: 5, score: [3, 1] as [number, number], layout: 0, bomb: newBomb(0) };
  const sim = new Simulation({ seed: SEED, map: HOME, size: 1 }, {
    tick: 0, match, players: null, seats: [0, 5], tallies: [], streaks: [0, 0], items: [], estates: [0, 1].map(() => ({ money: 0, kit: FULL_KIT, alive: true })),
  });
  sim.match.bomb = newBomb(0);
  const me = new Hands(0, -90 * RAD);
  const them = new Hands(5, 90 * RAD);
  const tick = (commands: [Command, Command]): void => {
    commands.forEach((c, i) => sim.players[i * 5]!.queue.push([c]));
    sim.step();
  };
  while (sim.match.phase === 'freeze') tick([me.command(sim), them.command(sim)]);
  sim.players[0]!.events = [];
  // The film begins on the way, or it would only show running.
  Object.assign(sim.players[0]!.state, { x: -16.5, z: 0 });

  const starts = DEMO.map((_, i) => DEMO.slice(0, i).reduce((sum, s) => sum + s.seconds, 0));
  const at = Object.fromEntries(DEMO.map((s, i) => [s.id, starts[i]!]));
  const way: (readonly [number, number])[] = [[-16.2, -8.6], [-13.4, -10.1], [-7.4, -9.9], [-5.6, -8.4]];
  const wall: Vec3 = [-2.6, 1.55, -3.3];
  const corner: Vec3 = [-0.3, 1.45, -20.6];
  /** Behind the wall in the loading bay, and then beside the doorway, both out of our sight. */
  const waits: Vec3 = [7.6, 0, -19.4];
  const hidden: Vec3 = [1.5, 0, -19.7];
  const walk = (from: Vec3, to: Vec3): (readonly [number, number])[] => navOf(HOME).findPath(from, to)!.map(([x, , z]) => [x, z] as const);
  Object.assign(sim.players[5]!.state, { x: waits[0], z: waits[2] });
  let theirWay: (readonly [number, number])[] = [[waits[0], waits[2]]];
  let coming = false;
  let step = 0;
  let t = 0;
  /** Between two moments of the current scene. */
  const during = (scene: string, from: number, to: number): boolean => t >= at[scene]! + from && t < at[scene]! + to;
  const after = (scene: string, from = 0): boolean => t >= at[scene]! + from;

  const direct = (): void => {
    const s = sim.players[0]!.state;
    const foe = sim.players[5]!.state;
    me.buttons = 0;
    if (!after('spray')) {
      if (me.arrived(sim, 1.1) && step < way.length) me.goal = way[step++]!;
      const [x, z] = me.goal!;
      // The eyes lead the way: a little past the next corner.
      const next = way[step] ?? [wall[0], wall[2]];
      const near = Math.max(0, 1 - Math.hypot(x - s.x, z - s.z) / 3.5);
      me.look = [x + (next[0] - x) * near, 1.55, z + (next[1] - z) * near];
      me.speed = 6;
      if (during('move', 2.35, 2.45)) me.buttons |= BTN.jump;
      if (during('move', 3.2, 5)) me.buttons |= BTN.walk;
    } else if (!after('reload')) {
      me.goal = null;
      me.look = wall;
      me.speed = 7;
      me.pull = during('spray', 0.9, 2.2) ? 0.35 : 1;
      if (during('spray', 0.75, 1.95) || during('spray', 2.75, 2.98) || during('spray', 3.45, 3.68)) me.buttons |= BTN.fire;
    } else if (!after('plant')) {
      me.pull = 0;
      me.goal = during('reload', 0.1, 2.6) ? [-6.3, -7.6] : [-5.7, -8.3];
      me.look = during('reload', 2.9, 4.4) ? wall : [-1.5, 1.45, -4.2];
      me.speed = 5;
      if (during('reload', 0.15, 0.25)) me.buttons |= BTN.reload;
      if (during('reload', 2.75, 2.85)) me.buttons |= BTN.slot2;
      if (during('reload', 3.5, 3.55) || during('reload', 3.85, 3.9)) me.buttons |= BTN.fire;
      if (during('reload', 4.3, 4.4)) me.buttons |= BTN.slot3;
      if (during('reload', 5.1, 5.15)) me.buttons |= BTN.fire;
      if (during('reload', 5.85, 5.95)) me.buttons |= BTN.slot1;
    } else if (!after('aim')) {
      // Through both doorways into the zone, both hands at the bomb, and back to the side hall.
      me.speed = 6;
      const [first, second] = DOORS;
      const done = after('plant', PLANTED);
      const goal = done ? (s.z < -18.4 ? [-2.6, -17.7] as const : POST) : s.z > -12 ? first : s.z > -17.4 ? second : BOMB_AT;
      me.goal = goal;
      me.look = done ? [POST[0], 1.5, POST[1]] : goal === BOMB_AT ? [BOMB_AT[0] + 0.7, 0.2, BOMB_AT[1] - 0.7] : [goal[0] + 0.6, 1.4, goal[1] - 2];
      if (during('plant', 2.6, PLANTED) && s.z < -20.5) me.buttons |= BTN.use;
    } else {
      const seen = foe.hp > 0 && foe.x < 0.4 && after('aim', OUT);
      me.goal = after('aim', 2.9) ? null : s.z < -18.4 ? [-2.6, -17.7] : POST;
      me.look = !after('aim', 0.4) ? [POST[0], 1.5, POST[1]] : seen ? [foe.x, foe.y + (after('aim', 4.25) ? 1.68 : 1.25), foe.z] : foe.hp > 0 ? corner : [foe.x, 0.7, foe.z];
      me.speed = seen ? 11 : 6;
      me.pull = 1;
      if (after('aim', 0.8) && !after('aim', 2.9)) me.buttons |= BTN.walk;
      if (after('aim', 1.1) && foe.hp > 0) me.buttons |= BTN.aim;
      if (after('aim', 3.7) && foe.hp > 0) me.buttons |= BTN.crouch;
      if (seen && (during('aim', 3.93, 4.1) || (after('aim', 4.65) && foe.hp > 0))) me.buttons |= BTN.fire;
    }
    // The opponent waits behind the corner, steps out, shoots and steps back and forth.
    them.buttons = 0;
    them.speed = 8;
    if (!after('aim', OUT)) {
      if (!coming && after('plant', PLANTED + 0.1)) {
        coming = true;
        theirWay = walk([foe.x, 0, foe.z], hidden);
        them.goal = theirWay[0]!;
      }
      if (theirWay.length > 1 && them.arrived(sim)) theirWay.shift();
      const [x, z] = theirWay[0]!;
      them.goal = [x, z];
      them.look = [x, 1.6, z];
      if (after('aim', OUT - 1)) them.look = [s.x, 1.7, s.z];
    } else {
      them.goal = !after('aim', OUT + 0.95) ? [-0.5, -20.6] : [0, -20.4];
      them.look = [s.x, s.y + (after('aim', 3.55) ? 0.75 : 2.1), s.z];
    }
    if (during('aim', 3.2, 3.5) || during('aim', 4.28, 4.4)) them.buttons |= BTN.fire;
  };

  const take: Take = {
    sim, seed: SEED, last: null, seconds: 0,
    step: () => {
      direct();
      take.last = me.command(sim);
      // The picture stays when the result is over.
      if (sim.match.round === 5) tick([take.last, them.command(sim)]);
      t += 1 / TICK_RATE;
      take.seconds = t;
    },
  };
  return take;
}
