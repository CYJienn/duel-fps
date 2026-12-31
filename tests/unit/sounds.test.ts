import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import clips from '../../src/client/audio/clips.json' with { type: 'json' };
import { lowpassHz, noiseGain, roomImpulse, shotLayers, Shuffle, volumeGain, wallGain } from '../../src/client/audio/mix.ts';
import { reloadPose } from '../../src/client/render/reload.ts';
import { canHear } from '../../src/server/audibility.ts';
import { Simulation } from '../../src/server/simulation.ts';
import { DT, RELOAD_SOUNDS, SOUND, WEAPONS, type Slot } from '../../src/shared/config.ts';
import { HOME, type Vec3 } from '../../src/shared/map.ts';
import { packYaw } from '../../src/shared/math.ts';
import { BTN } from '../../src/shared/movement.ts';
import { freshPlayer, stepPlayer, type PlayerState } from '../../src/shared/player.ts';
import { blockedShare, groundAt, NoiseMaker, type Noise } from '../../src/shared/sounds.ts';

const EAST = packYaw(-Math.PI / 2);
/** Runs one player for some seconds and lists what was heard, with the time of each noise. */
function listen(p: PlayerState, buttons: (tick: number) => number, seconds: number): { noise: Noise; at: number }[] {
  const maker = new NoiseMaker();
  maker.after(p);
  const out: { noise: Noise; at: number }[] = [];
  for (let t = 0; t < seconds * 60; t++) {
    stepPlayer(HOME, p, buttons(t), EAST, 0, 1, 0);
    for (const noise of maker.after(p)) out.push({ noise, at: t * DT });
  }
  return out;
}
const start = (slot: Slot = 0): PlayerState => ({ ...freshPlayer(HOME.spawns[0]), x: 4.6, z: 0, slot });
/** Back and forth, so nobody runs into a wall. */
const pace = (extra: number) => (t: number): number => (Math.floor(t / 90) % 2 ? BTN.back : BTN.forward) | extra;

describe('footsteps', () => {
  it('come evenly when running, a little faster with the pistol', () => {
    for (const slot of [0, 1] as const) {
      const steps = listen(start(slot), () => BTN.forward, 1.4).filter((n) => n.noise === 'step').map((n) => n.at);
      const gaps = steps.slice(1).map((t, i) => t - steps[i]!);
      expect(steps.length).toBeGreaterThanOrEqual(3);
      const want = SOUND.strideM / WEAPONS[slot].runSpeed;
      for (const g of gaps.slice(1)) expect(Math.abs(g - want)).toBeLessThan(0.034);
    }
  });

  it('are silent when walking or crouching', () => {
    for (const slot of [0, 1] as const) {
      expect(listen(start(slot), pace(BTN.walk), 10)).toEqual([]);
      expect(listen(start(slot), pace(BTN.crouch), 10)).toEqual([]);
    }
  });

  it('of a sprint are a sound of their own, which carries further', () => {
    const heard = listen(start(), () => BTN.forward | BTN.sprint, 1.4).map((n) => n.noise);
    expect(heard.filter((n) => n === 'sprint').length).toBeGreaterThanOrEqual(3);
    expect(heard.slice(1)).not.toContain('step');
    expect(SOUND.range.sprint).toBeGreaterThan(SOUND.range.step);
    // An ordinary run never counts as one, also with the fastest thing in the hand.
    for (const slot of [0, 1, 2, 3, 4, 5, 6] as const) expect(listen(start(slot), () => BTN.forward, 1.2).map((n) => n.noise)).not.toContain('sprint');
  });

  it('cannot be avoided by running in short bursts', () => {
    // A quarter of a second of running, then a quarter of walking.
    const p = start();
    const maker = new NoiseMaker();
    maker.after(p);
    let [loud, steps, x, z] = [0, 0, p.x, p.z];
    for (let t = 0; t < 1200; t++) {
      stepPlayer(HOME, p, pace(Math.floor(t / 15) % 2 ? BTN.walk : 0)(t), EAST, 0, 1, 0);
      if (Math.hypot(p.vx, p.vz) > WEAPONS[0].runSpeed * SOUND.loudShare) loud += Math.hypot(p.x - x, p.z - z);
      [x, z] = [p.x, p.z];
      steps += maker.after(p).filter((n) => n === 'step').length;
    }
    expect(loud).toBeGreaterThan(10);
    expect(Math.abs(steps - loud / SOUND.strideM)).toBeLessThanOrEqual(1.5);
  });

  it('a jump is heard twice, a reload and a change of gun once', () => {
    expect(listen(start(), (t) => (t === 5 ? BTN.jump : 0), 1.5).map((n) => n.noise)).toEqual(['jump', 'land']);
    const p = start();
    p.mags[0] = 5;
    expect(listen(p, (t) => (t < 4 ? BTN.reload : t === 60 ? BTN.slot2 : 0), 4).map((n) => n.noise)).toEqual(['reload', 'deploy']);
  });

  it('a new round makes no noise by itself', () => {
    const maker = new NoiseMaker();
    const p = start(1);
    maker.after({ ...p, grounded: false, vy: -8 });
    expect(maker.after({ ...p, slot: 0, life: 1 })).toEqual([]);
  });

  it('knows what is under the feet', () => {
    expect(groundAt(HOME.solids, 0, 0, 5)).toBe('stone');
    expect(groundAt(HOME.solids, -5.6, 1.45, -1.3)).toBe('wood');
    expect(groundAt(HOME.solids, -17.3, 0.91, -11.7)).toBe('metal');
  });
});

describe('who is told', () => {
  const ear: Vec3 = [7.5, 1.63, 0];
  it('nobody beyond the range', () => {
    // The long lane along the south side is open from one end to the other.
    const lane = (x: number): Vec3 => [x, 1.2, 10.5];
    expect(blockedShare([], ear, lane(3))).toBe(0);
    for (const noise of ['step', 'jump', 'land'] as const) {
      const range = SOUND.range[noise];
      expect(canHear([], [0, 1.2, 0], noise, [range - 0.1, 1.2, 0])).toBe(true);
      expect(canHear([], [0, 1.2, 0], noise, [range + 0.1, 1.2, 0])).toBe(false);
    }
  });

  it('walls shorten the range, and hands behind a wall are not reported from afar', () => {
    const [a, b]: [Vec3, Vec3] = [[-16.5, 1.63, 0], [-11, 1.2, 0]];
    expect(blockedShare(HOME.solids, a, b)).toBe(1);
    expect(canHear(HOME.solids, a, 'step', b)).toBe(true);
    const far: Vec3 = [4, 1.2, 0];
    expect(blockedShare(HOME.solids, a, far)).toBe(1);
    expect(Math.hypot(20.5, 0.43)).toBeLessThan(SOUND.range.step);
    expect(canHear(HOME.solids, a, 'step', far)).toBe(false);
    expect(canHear(HOME.solids, a, 'reload', far)).toBe(false);
    // In plain sight the hands can be seen, however faint the click.
    expect(canHear([], a, 'reload', [16, 1.2, 0])).toBe(true);
  });

  it('a wall edge opens the sound step by step', () => {
    const shares = [-1, -0.5, -0.2, 0.2, 0.5, 1].map((dz) => blockedShare(HOME.solids, [-6, 1.63, 1 + dz], [6, 1.2, 1 + dz]));
    expect(Math.max(...shares)).toBeGreaterThan(Math.min(...shares));
    for (const s of shares) expect([0, 1 / 3, 2 / 3, 1]).toContain(s);
  });

  it('only the other player hears about a noise, once, and shots stay with both', () => {
    const sim = new Simulation({ seed: 5, map: HOME, size: 1 });
    sim.match.phase = 'live';
    sim.match.phaseEndTick = 1e9;
    Object.assign(sim.players[0]!.state, { x: 7.5, z: 0 });
    Object.assign(sim.players[5]!.state, { x: 11.7, z: 0 });
    for (let t = 1; t <= 90; t++) {
      sim.players[0]!.queue.push([{ seq: t, buttons: t < 45 ? BTN.right : BTN.left, yaw: EAST, pitch: 0, viewTime: 0 }]);
      sim.step();
    }
    const kinds = (seat: 0 | 5): string[] => sim.snapshotFor(seat, 0).events.map((e) => (e.t === 'noise' ? e.noise : e.t));
    expect(kinds(0)).toEqual([]);
    const heard = kinds(5);
    expect(heard.length).toBeGreaterThanOrEqual(2);
    expect(new Set(heard)).toEqual(new Set(['step']));
    expect(kinds(5)).toEqual([]);
  });
});

describe('volume', () => {
  it('the crack of a shot fades first and the echo takes over', () => {
    const [near, far] = [shotLayers(2), shotLayers(30)];
    expect(far.crack / near.crack).toBeLessThan(0.25);
    expect(far.body / near.body).toBeGreaterThan(0.3);
    expect(far.crack / near.crack).toBeLessThan((far.body / near.body) / 2);
    expect(far.tail).toBeGreaterThan(near.tail * 2);
  });

  it('noises fall steadily and reach zero at their range', () => {
    let last = Infinity;
    for (let d = 0; d <= SOUND.range.step; d += 0.5) {
      const g = noiseGain(d, SOUND.range.step);
      expect(g).toBeLessThan(last);
      last = g;
    }
    expect(last).toBe(0);
    expect(noiseGain(1e3, 10)).toBe(0);
  });

  it('walls make sounds duller and 6 to 9 dB quieter', () => {
    expect(lowpassHz(5, 1)).toBeGreaterThanOrEqual(700);
    expect(lowpassHz(5, 1)).toBeLessThanOrEqual(1200);
    expect(lowpassHz(5, 0)).toBeGreaterThan(10_000);
    const db = -20 * Math.log10(wallGain(1));
    expect(db).toBeGreaterThanOrEqual(6);
    expect(db).toBeLessThanOrEqual(9);
    expect(wallGain(0)).toBe(1);
  });

  it('the slider goes from silent to full', () => {
    expect([volumeGain(0), volumeGain(1), volumeGain(9)]).toEqual([0, 1, 1]);
  });

  it('never plays the same recording twice in a row, and uses all of them', () => {
    const s = new Shuffle();
    let last = -1;
    const seen = new Set<number>();
    for (let i = 0; i < 300; i++) {
      const n = s.pick('a', 4, Math.random());
      expect(n).not.toBe(last);
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThan(4);
      seen.add((last = n));
    }
    expect(seen.size).toBe(4);
    expect(s.pick('b', 1, 0.99)).toBe(0);
  });

  it('the room echo is short, different for each ear and never too loud', () => {
    const [l, r] = roomImpulse(48_000, SOUND.roomSeconds, Math.random);
    expect(l.length / 48_000).toBeCloseTo(SOUND.roomSeconds, 2);
    const energy = (a: Float32Array, from: number, to: number): number => a.slice(from, to).reduce((n, v) => n + v * v, 0);
    expect(energy(l, 0, 9600)).toBeGreaterThan(energy(l, 33_600, 43_200) * 100);
    expect(l.some((v, i) => Math.abs(v - r[i]!) > 0.01)).toBe(true);
    expect(Math.max(...l.map(Math.abs))).toBeLessThan(1);
  });
});

describe('reload', () => {
  it('each sound comes at the moment the hands do it', () => {
    const at = (slot: 0 | 1, what: string): number => RELOAD_SOUNDS[slot].find(([, n]) => n.endsWith(what))![0];
    for (const slot of [0, 1] as const) {
      // Out: the magazine starts to move within a tenth of the reload. In: it has just arrived.
      expect(reloadPose(slot, at(slot, 'mag-out')).magDown).toBeLessThan(0.01);
      expect(reloadPose(slot, at(slot, 'mag-out') + 0.1).magDown).toBeGreaterThan(0.05);
      expect(reloadPose(slot, at(slot, 'mag-in')).magDown).toBeLessThan(0.02);
      expect(reloadPose(slot, at(slot, 'mag-in') - 0.12).magDown).toBeGreaterThan(0.1);
    }
    expect(reloadPose(1, at(1, 'slide') + 0.02).rack).toBeGreaterThan(0.3);
    expect(reloadPose(0, at(0, 'bolt')).toBolt).toBeGreaterThan(0.8);
  });
});

describe('sound files', () => {
  const list = clips as unknown as Record<string, [number, number][]>;
  it('has at least four recordings of everything that repeats', () => {
    for (const gun of ['rifle', 'pistol']) {
      for (const layer of ['crack', 'body', 'mech']) expect(list[`${gun}-${layer}`]?.length, `${gun}-${layer}`).toBeGreaterThanOrEqual(4);
      expect(list[`${gun}-tail`]?.length).toBeGreaterThanOrEqual(2);
    }
    for (const s of ['stone', 'metal', 'wood']) {
      for (const what of ['step', 'impact']) expect(list[`${what}-${s}`]?.length, `${what}-${s}`).toBeGreaterThanOrEqual(4);
      expect(list[`land-${s}`]?.length).toBeGreaterThanOrEqual(1);
    }
    for (const [, name] of Object.values(RELOAD_SOUNDS).flat()) expect(list[name], name).toBeDefined();
    for (const name of ['rifle-deploy', 'pistol-deploy', 'jump', 'shell', 'hit-body', 'hit-armour', 'hit-head', 'kill', 'hurt',
      'voice-ace', 'signal-start', 'signal-planted', 'signal-defused', 'signal-won', 'signal-lost', 'bomb-hands', 'bomb-beep', 'bomb-blast', 'bomb-rumble']) expect(list[name], name).toBeDefined();
  });

  it('no clip overlaps another one', () => {
    const all = Object.values(list).flat().sort((a, b) => a[0] - b[0]);
    for (let i = 1; i < all.length; i++) expect(all[i]![0]).toBeGreaterThanOrEqual(all[i - 1]![0] + all[i - 1]![1]);
    expect(statSync('public/assets/sounds.flac').size).toBeLessThan(4e6);
  });

  it('credits every recording that was downloaded', () => {
    if (!existsSync('assets-src/audio')) return;
    const file = readFileSync('CREDITS.md', 'utf8');
    for (const name of readdirSync('assets-src/audio')) expect(file, name).toContain(`assets-src/audio/${name}`);
  });
});
