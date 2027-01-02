import { describe, expect, it } from 'vitest';
import { BODY, COMBAT, HEAVY, KNIFE, KNIFE_REACH_M, PISTOL, RIFLE, SNIPER, SOUND, TICK_RATE, WEAPONS, type Slot } from '../../src/shared/config.ts';
import { damageFor } from '../../src/shared/damage.ts';
import { slicePose } from '../../src/client/render/reload.ts';
import { hitboxes, hitPlayer, localHitboxes, middleOf, PARTS, type Pose, type Capsule } from '../../src/shared/hitboxes.ts';
import { HOME } from '../../src/shared/map.ts';
import { packPitch, packYaw } from '../../src/shared/math.ts';
import { bodyHeight, BTN, eyeHeight } from '../../src/shared/movement.ts';
import { freshPlayer, NOTHING, stepPlayer, type PlayerState } from '../../src/shared/player.ts';
import { SPRAY } from '../../src/shared/sprayPattern.ts';
import { isBehind, strike } from '../../src/shared/strike.ts';
import { ACTION, aimAngles, coneOf, recoilOffset, reloadTicks, stepWeapon, type Shot } from '../../src/shared/weapons.ts';

const player = (slot: Slot = 0): PlayerState => {
  const p = freshPlayer(HOME.spawns[0]);
  return Object.assign(p, { slot });
};
const floorOnly = { ...HOME, solids: HOME.solids.filter((s) => s.id === 'floor') };
const step = (p: PlayerState, buttons: number, seed = 1): Shot | null => stepPlayer(HOME, p, buttons, 0, 0, seed, 0);
const run = (p: PlayerState, buttons: number, ticks: number): Shot[] => {
  const out: Shot[] = [];
  for (let i = 0; i < ticks; i++) {
    const s = step(p, buttons);
    if (s) out.push(s);
  }
  return out;
};

describe('fire rate and ammunition', () => {
  it.each([[0, 620], [1, 380]] as const)('weapon %i fires at %i rounds per minute', (slot, rpm) => {
    const p = player(slot);
    let shots = 0;
    for (let i = 0; i < TICK_RATE * 600; i++) {
      p.mags[slot] = 10;
      p.triggerUsed = false;
      if (step(p, BTN.fire)) shots++;
    }
    expect(shots / 10).toBeGreaterThan(rpm - 0.5);
    expect(shots / 10).toBeLessThan(rpm + 0.5);
  });

  it('holding the trigger fires the rifle on, but the pistol only once', () => {
    expect(run(player(0), BTN.fire, 60).length).toBeGreaterThan(9);
    expect(run(player(1), BTN.fire, 60)).toHaveLength(1);
  });

  it('waiting does not save up extra shots', () => {
    const p = player(0);
    run(p, 0, 600);
    expect(run(p, BTN.fire, 5).length).toBe(1);
  });

  it.each([0, 1] as const)('weapon %i empties its magazine, then reloads by itself', (slot) => {
    const p = player(slot);
    let shots = 0;
    while (p.mags[slot] > 0) {
      p.triggerUsed = false;
      if (step(p, BTN.fire)) shots++;
    }
    expect(shots).toBe(WEAPONS[slot].magazine);
    while (p.action === ACTION.none) step(p, 0);
    expect(run(p, BTN.fire, reloadTicks(slot) - 1)).toHaveLength(0);
    expect(p.mags[slot]).toBe(0);
    step(p, 0);
    expect(p.mags[slot]).toBe(WEAPONS[slot].magazine);
  });

  it('switching weapons cancels a reload and blocks firing until the weapon is up', () => {
    const p = player(0);
    run(p, BTN.fire, 20);
    const left = p.mags[0];
    run(p, BTN.reload, 30);
    expect(p.action).toBe(ACTION.reload);
    step(p, BTN.slot2);
    expect([p.slot, p.action]).toEqual([1, ACTION.deploy]);
    const ticks = Math.round(WEAPONS[1].deploySeconds * TICK_RATE);
    expect(run(p, BTN.fire, ticks - 1)).toHaveLength(0);
    expect(run(p, BTN.fire, 1)).toHaveLength(1);
    expect(p.mags[0]).toBe(left);
  });
});

describe('recoil and accuracy', () => {
  it('has a pattern entry for every bullet, in the shape described in the docs', () => {
    const rifle = SPRAY[0];
    expect(rifle).toHaveLength(WEAPONS[0].magazine);
    expect(SPRAY[1]).toHaveLength(WEAPONS[1].magazine);
    expect(rifle[0]).toEqual([0, 0]);
    expect(rifle[7]![0]).toBeCloseTo(6, 5);
    expect(Math.max(...rifle.slice(0, 8).map((r) => Math.abs(r[1])))).toBeLessThan(0.5);
    expect(rifle[15]![1] - rifle[7]![1]).toBeCloseTo(2.5, 1);
    expect(rifle[23]![1] - rifle[15]![1]).toBeCloseTo(-4, 1);
  });

  it('repeats the same spray on a wall, with only the random cone on top', () => {
    const spray = (seed: number): { aim: [number, number]; off: number; cone: number }[] => {
      const p = player(0);
      const out = [];
      while (p.mags[0] > 0) {
        const before = structuredClone(p);
        const s = step(p, BTN.fire, seed);
        if (!s) continue;
        // The step updates the timers before it fires, so rebuild the state it fired from.
        before.recoil = p.recoil >= 29_000 && out.length >= 29 ? 29_000 : p.recoil - 1000;
        before.flinchUp = before.flinchRight = 0;
        const { yaw, pitch } = aimAngles(before, 0, 0);
        const centre = [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
        const cos = centre.reduce((n, c, i) => n + c * s.dir[i]!, 0);
        out.push({ aim: [pitch, yaw] as [number, number], off: Math.acos(Math.min(1, cos)), cone: coneOf(before) });
      }
      return out;
    };
    const [a, b] = [spray(11), spray(99)];
    expect(a.map((s) => s.aim)).toEqual(b.map((s) => s.aim));
    expect(a.map((s) => s.off)).not.toEqual(b.map((s) => s.off));
    for (const s of [...a, ...b]) expect(s.off).toBeLessThanOrEqual(s.cone + 1e-6);
  });

  it('resets the spray about 0.4 s after the last shot', () => {
    for (const shots of [3, 10, 29]) {
      const p = player(0);
      for (let n = 0; n < shots;) if (step(p, BTN.fire)) n++;
      let ticks = 0;
      while (p.recoil > 0) {
        step(p, 0);
        ticks++;
      }
      expect(ticks / TICK_RATE).toBeGreaterThan(0.15);
      expect(ticks / TICK_RATE).toBeLessThan(0.45);
    }
  });

  /** Share of first shots that hit the head of somebody who looks back, with its middle under the crosshair. */
  const headshots = (p: PlayerState, metres: number): number => {
    let hits = 0;
    const n = 4000;
    const foe: Pose = { x: 0, y: 0, z: 0, yaw: Math.PI, pitch: 0, crouch: 0, helmet: true };
    const [x, y, z] = middleOf('head', foe);
    foe.z = -metres - z;
    foe.x = -x;
    foe.y = p.y + eyeHeight(p.crouch) - y;
    for (let i = 0; i < n; i++) {
      const s = stepPlayer(floorOnly, Object.assign(structuredClone(p), { shotNumber: i }), BTN.fire, 0, 0, 7, 0)!;
      if (hitPlayer([0, s.origin[1], 0], s.dir, foe, 100)?.part === 'head') hits++;
    }
    return hits / n;
  };

  it('standing first shots hit a head at 25 m about 85% of the time', () => {
    expect(headshots(player(0), 25)).toBeGreaterThan(0.82);
    expect(headshots(player(0), 25)).toBeLessThan(0.88);
  });

  it('running ruins the rifle but only bothers the pistol', () => {
    const cone = (slot: Slot, speed: number): number => coneOf(Object.assign(player(slot), { vx: WEAPONS[slot].runSpeed * speed })) * 1000;
    expect(cone(0, 1)).toBeCloseTo(120, 3);
    expect(cone(1, 1)).toBeCloseTo(20, 3);
    expect(cone(0, 0.33)).toBeCloseTo(6, 3);
    expect(cone(0, 0.5)).toBeGreaterThan(30);
    expect(cone(0, 0)).toBeCloseTo(6, 3);
    expect(coneOf(Object.assign(player(0), { crouch: BODY.crouchTicks })) * 1000).toBeCloseTo(4.5, 3);
    expect(coneOf(Object.assign(player(0), { grounded: false })) * 1000).toBeCloseTo(140, 3);
  });

  it('landing spoils accuracy for a moment', () => {
    const p = player(0);
    step(p, BTN.jump);
    while (!p.grounded) step(p, 0);
    expect(coneOf(p) * 1000).toBeGreaterThan(40);
    run(p, 0, 45);
    expect(coneOf(p) * 1000).toBeLessThan(7);
  });
});

describe('aiming', () => {
  /** Share of a burst that hits somebody who stands there. The mouse does not move after the first shot. */
  const burst = (slot: 0 | 4, metres: number, aimed: boolean, pace = 0): number => {
    let hits = 0;
    for (let n = 0; n < 60; n++) {
      const p = Object.assign(player(slot), { vx: WEAPONS[slot].runSpeed * pace, aim: aimed ? COMBAT.aimTicks : 0, action: 0, actionTicks: 0, shotNumber: n * 97 });
      const pitch = packPitch(Math.atan2(1.3 - 1.63, metres));
      for (let fired = 0; fired < 8;) {
        const shot = stepWeapon(p, BTN.fire | (aimed ? BTN.aim : 0), packYaw(0), pitch, false, 40 + n, 0);
        if (!shot) continue;
        fired++;
        if (hitPlayer(shot.origin, shot.dir, { x: p.x, y: p.y, z: p.z - metres, yaw: Math.PI, pitch: 0, crouch: 0, helmet: true }, 100)) hits++;
      }
    }
    return hits / (60 * 8);
  };

  it('tames the climb, so that most of a burst hits what the sight is on, also while walking with it', () => {
    for (const slot of [0, 4] as const) {
      expect(burst(slot, 10, true), `${slot}`).toBeGreaterThan(0.9);
      expect(burst(slot, 15, true), `${slot}`).toBeGreaterThan(0.7);
      expect(burst(slot, 15, true), `${slot}`).toBeGreaterThan(burst(slot, 15, false) * 1.5);
      expect(burst(slot, 10, true, WEAPONS[slot].aim!.speed), `${slot}`).toBeGreaterThan(0.75);
    }
    // Running and firing from the hip stays a bad idea.
    expect(burst(0, 10, false, 1)).toBeLessThan(0.3);
    const [hip, eye] = [0, COMBAT.aimTicks].map((aim) => recoilOffset({ slot: 0, recoil: 9000, aim }).up);
    expect(eye! / hip!).toBeCloseTo(WEAPONS[0].recoil[1] / WEAPONS[0].recoil[0], 5);
  });

  it('brings the gun up in under 0.2 s and makes a standing shot more accurate', () => {
    for (const slot of [0, 1] as const) {
      const p = player(slot);
      const hip = coneOf(p);
      let steps = 0;
      while (p.aim < COMBAT.aimTicks) {
        step(p, BTN.aim);
        steps++;
      }
      expect(steps / TICK_RATE).toBeLessThan(0.2);
      expect(coneOf(p) / hip).toBeCloseTo(WEAPONS[slot].aim!.cone, 5);
      run(p, 0, COMBAT.aimTicks);
      expect([p.aim, coneOf(p)]).toEqual([0, hip]);
    }
  });

  it('slows down, but the feet can still be heard', () => {
    for (const slot of [0, 1] as const) {
      const p = Object.assign(player(slot), { x: -10, z: 0 });
      for (let i = 0; i < 60; i++) stepPlayer(floorOnly, p, BTN.aim | BTN.forward, packYaw(-Math.PI / 2), 0, 1, 0);
      const { runSpeed, aim } = WEAPONS[slot];
      expect(Math.hypot(p.vx, p.vz)).toBeCloseTo(runSpeed * aim!.speed, 1);
      expect(aim!.speed).toBeGreaterThan(SOUND.loudShare);
    }
  });

  it('ends for a reload and another weapon, and never makes a jump accurate', () => {
    const p = player(0);
    run(p, BTN.fire | BTN.aim, 30);
    expect(p.aim).toBe(COMBAT.aimTicks);
    run(p, BTN.reload | BTN.aim, 20);
    expect([p.action, p.aim]).toEqual([ACTION.reload, 0]);
    run(p, BTN.aim, reloadTicks(0));
    expect([p.action, p.aim]).toEqual([ACTION.none, COMBAT.aimTicks]);
    expect(coneOf(Object.assign(player(0), { grounded: false, aim: COMBAT.aimTicks })) * 1000).toBeCloseTo(140, 3);
    step(p, BTN.slot2 | BTN.aim);
    expect([p.slot, p.aim]).toEqual([1, 0]);
  });
});

describe('knife', () => {
  const pose = (z: number, over: Partial<Pose> = {}): Pose => ({ x: 0, y: 0, z, yaw: 0, pitch: 0, crouch: 0, helmet: true, ...over });
  const slice = (at: Pose, dir: readonly [number, number, number] = [0, 0, -1], solids: typeof HOME.solids = []) =>
    strike(solids, { slot: KNIFE, origin: [0, 1.6, 0], dir }, at).hit;

  it('comes out with its own key, also without a big gun, and needs no ammunition', () => {
    const p = freshPlayer(HOME.spawns[0], NOTHING);
    step(p, BTN.slot3);
    expect([p.slot, p.action]).toEqual([KNIFE, ACTION.deploy]);
    const ticks = Math.round(WEAPONS[KNIFE].deploySeconds * TICK_RATE);
    expect(run(p, BTN.fire, ticks - 1)).toHaveLength(0);
    const before = [...p.mags, ...p.spare];
    const slices = run(p, BTN.fire | BTN.reload, 3 * TICK_RATE);
    // Two a second, and the first one at once.
    expect(slices.length).toBe(7);
    expect(slices.every((s) => s.slot === KNIFE && Math.abs(s.dir[0]) + Math.abs(s.dir[1]) < 1e-4)).toBe(true);
    expect([...p.mags, ...p.spare, p.action]).toEqual([...before, ACTION.none]);
    // There is no big gun to take.
    step(p, BTN.slot1);
    expect(p.slot).toBe(KNIFE);
    step(p, BTN.slot2);
    expect(p.slot).toBe(1);
  });

  it('runs faster than with a gun', () => {
    expect(WEAPONS[KNIFE].runSpeed).toBeGreaterThan(Math.max(WEAPONS[0].runSpeed, WEAPONS[1].runSpeed));
  });

  it('two slices kill, and one from behind, with or without armour', () => {
    for (const part of PARTS) for (const [armour, helmet] of [[0, false], [100, true], [5, true]] as const) {
      // The game always counts a slice as the chest. The other parts would only be stronger, except the legs.
      if (part !== 'chest') continue;
      const { hp } = damageFor(KNIFE, part, 1, armour, helmet);
      expect(hp, `${part} ${armour}`).toBeLessThan(COMBAT.hp);
      expect(2 * hp, `${part} ${armour}`).toBeGreaterThanOrEqual(COMBAT.hp);
      expect(damageFor(KNIFE, part, 1, armour, helmet, true).hp, `${part} ${armour}`).toBeGreaterThanOrEqual(COMBAT.hp);
    }
  });

  it('knows which side is behind', () => {
    // The victim stands at 0 and looks north, towards smaller z.
    const back = (deg: number): boolean => isBehind([Math.sin((deg * Math.PI) / 180), 1.6, Math.cos((deg * Math.PI) / 180)], { x: 0, z: 0, yaw: 0 });
    expect([0, 55, -55, 65, -65, 90, 180].map(back)).toEqual([true, true, true, false, false, false, false]);
  });

  it('reaches only somebody who is close and in front', () => {
    expect(slice(pose(-1))).toMatchObject({ part: 'chest' });
    expect(slice(pose(-1.6))).not.toBeNull();
    expect(slice(pose(-1.9 - KNIFE_REACH_M * 0.3))).toBeNull();
    expect(slice(pose(1))).toBeNull();
    // Slightly beside the crosshair is enough, far beside is not.
    expect(slice(pose(-1.2, { x: 0.38 }))).not.toBeNull();
    expect(slice(pose(-1.2, { x: 0.9 }))).toBeNull();
  });

  it('is drawn from right to left, and is back before the next slice', () => {
    expect(slicePose(1e9)).toMatchObject({ out: 0, low: 0 });
    const cut = Array.from({ length: 13 }, (_, i) => slicePose(45 + i * 10));
    for (const [i, s] of cut.entries()) {
      expect(s.out).toBeCloseTo(1, 5);
      if (i > 0) expect(s.across).toBeGreaterThan(cut[i - 1]!.across);
    }
    expect(cut[0]!.across).toBeLessThan(-0.9);
    expect(cut.at(-1)!.across).toBe(1);
    // It crosses the middle a tenth of a second after the click.
    expect(slicePose(100).across).toBeGreaterThan(0);
    expect(slicePose(60_000 / WEAPONS[KNIFE].rpm).out).toBe(0);
  });

  it('does not reach through a wall', () => {
    const wall = { ...HOME.solids[0]!, id: 'wall', min: [-3, 0, -0.75], max: [3, 3, -0.65] } as unknown as (typeof HOME.solids)[number];
    expect(slice(pose(-1.2))).not.toBeNull();
    expect(slice(pose(-1.2), [0, 0, -1], [wall])).toBeNull();
  });
});

describe('hitboxes', () => {
  const pose = (crouch = 0, pitch = 0, helmet = true): Pose => ({ x: 0, y: 0, z: 0, yaw: 0, pitch, crouch, helmet });

  it('stay inside the height used for collision', () => {
    for (let c = 0; c <= BODY.crouchTicks; c++) {
      const tops = localHitboxes(c).map((h) => Math.max(h.a[1], h.b[1]) + h.r);
      const lows = localHitboxes(c).map((h) => Math.min(h.a[1], h.b[1]) - h.r);
      expect(Math.max(...tops)).toBeLessThanOrEqual(bodyHeight(c));
      expect(Math.min(...lows)).toBeGreaterThanOrEqual(-1e-9);
    }
  });

  it.each([
    ['head', 0, 1.68], ['chest', 0, 1.38], ['stomach', 0, 1.02], ['legs', 0.12, 0.4],
  ] as const)('a level shot at the %s hits the %s', (part, x, y) => {
    for (const yaw of [0, Math.PI]) {
      const from = [x, y, yaw === 0 ? 10 : -10] as const;
      const dir = [0, 0, yaw === 0 ? -1 : 1] as const;
      expect(hitPlayer(from, dir, { ...pose(), yaw: Math.PI }, 100)?.part).toBe(part);
    }
  });

  it('a head without a helmet is smaller, and sits inside the one with', () => {
    const from = (y: number, helmet: boolean): string | undefined => hitPlayer([0.02, y, 5], [0, 0, -1], pose(0, 0, helmet), 100)?.part;
    // Seen from behind: the head counts in both cases, the top of the helmet only when there is one.
    for (const y of [1.64, 1.7, 1.76]) expect([from(y, false), from(y, true)], `${y}`).toEqual(['head', 'head']);
    expect([from(1.81, false), from(1.81, true)]).toEqual([undefined, 'head']);
    for (const crouch of [0, 4, BODY.crouchTicks]) {
      const [bare, covered] = [false, true].map((h) => localHitboxes(crouch, 0, h)[0]!) as [Capsule, Capsule];
      expect(Math.max(bare.a[1], bare.b[1]) + bare.r).toBeLessThan(Math.max(covered.a[1], covered.b[1]) + covered.r);
      expect(bare.r).toBeLessThan(covered.r);
    }
  });

  it('crouching moves the head down', () => {
    const at = (y: number, crouch: number): string | undefined => hitPlayer([0, y, 10], [0, 0, -1], pose(crouch), 100)?.part;
    expect(at(1.68, BODY.crouchTicks)).toBeUndefined();
    expect(at(1.22, BODY.crouchTicks)).toBe('head');
    expect(eyeHeight(BODY.crouchTicks)).toBeCloseTo(1.17, 5);
  });

  it('the head follows the view, as in the picture', () => {
    // From the side: looking down brings it forward and lower, looking up takes it back.
    const side = (fwd: number, y: number, p: Pose): string | undefined => hitPlayer([10, y, -fwd], [-1, 0, 0], p, 100)?.part;
    const RAD = Math.PI / 180;
    expect(side(0.07, 1.7, pose())).toBe('head');
    expect(side(0.2, 1.65, pose(0, -35 * RAD))).toBe('head');
    expect(side(0.2, 1.65, pose())).not.toBe('head');
    expect(side(-0.08, 1.69, pose(0, 35 * RAD))).toBe('head');
    expect(side(-0.08, 1.69, pose())).not.toBe('head');
    // Nothing else moves.
    for (const crouch of [0, BODY.crouchTicks]) expect(hitboxes(pose(crouch, 0.5)).slice(1)).toEqual(hitboxes(pose(crouch)).slice(1));
  });

  it('knows the middle of every part, for the mark where somebody was hit', () => {
    for (const crouch of [0, BODY.crouchTicks]) for (const part of PARTS) {
      const [x, y, z] = middleOf(part, pose(crouch));
      expect(hitPlayer([x, y, z - 0.001], [0, 0, 1], pose(crouch), 100)?.dist, `${part} ${crouch}`).toBe(0);
    }
    expect(middleOf('head', pose(BODY.crouchTicks))[1]).toBeLessThan(BODY.crouchHeight);
  });

  it('misses beside, above, behind and out of range', () => {
    expect(hitPlayer([0.6, 1.3, 10], [0, 0, -1], pose(), 100)).toBeNull();
    expect(hitPlayer([0, 1.85, 10], [0, 0, -1], pose(), 100)).toBeNull();
    expect(hitPlayer([0, 1.3, 10], [0, 0, 1], pose(), 100)).toBeNull();
    expect(hitPlayer([0, 1.3, 10], [0, 0, -1], pose(), 9)).toBeNull();
  });

  it('a shot fired from inside the other player hits, whichever way it points', () => {
    // Players can walk through each other, so the shooter\'s eye can end up inside a body.
    for (const c of hitboxes(pose())) {
      const middle = c.a.map((v, k) => (v + c.b[k]!) / 2) as [number, number, number];
      for (const start of [c.a, c.b, middle]) {
        for (const d of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const) {
          expect(hitPlayer(start, d, pose(), 100)).toMatchObject({ dist: 0 });
        }
      }
    }
  });

  it('the quick reject never hides a real hit', () => {
    let hits = 0;
    // About one in five hits. A fixed number of shots had too few hits about once in 500 runs, by chance alone.
    for (let i = 0; i < 700 || (hits <= 100 && i < 7000); i++) {
      const r = (): number => Math.random() * 2 - 1;
      const o = [r() * 4, 1 + r(), r() * 4] as const;
      const to = [r() * 0.7, 1 + r(), r() * 0.7];
      const len = Math.hypot(...to.map((t, k) => t - o[k]!));
      const d = to.map((t, k) => (t - o[k]!) / len) as [number, number, number];
      const p = { ...pose(Math.random() * 9, r() * 1.55), yaw: r() * 4 };
      const slow = hitboxes(p).some((c) => {
        for (let t = 0; t < len + 1.5; t += 0.02) {
          const q = o.map((v, k) => v + d[k]! * t);
          const ab = c.b.map((v, k) => v - c.a[k]!);
          const l2 = ab.reduce((n, v) => n + v * v, 0);
          const f = l2 ? Math.max(0, Math.min(1, ab.reduce((n, v, k) => n + v * (q[k]! - c.a[k]!), 0) / l2)) : 0;
          if (Math.hypot(...q.map((v, k) => v - c.a[k]! - ab[k]! * f)) < c.r - 0.008) return true;
        }
        return false;
      });
      if (slow) {
        hits++;
        expect(hitPlayer(o, d, p, 100), JSON.stringify({ o, d, p })).not.toBeNull();
      }
    }
    expect(hits).toBeGreaterThan(100);
  });
});

describe('damage', () => {
  // Point-blank values worked out by hand from the table in docs/02.
  it.each([
    [0, 'head', 140, 95], [0, 'chest', 35, 26], [0, 'stomach', 43, 32], [0, 'legs', 26, 26],
    [1, 'head', 128, 66], [1, 'chest', 32, 16], [1, 'stomach', 40, 20], [1, 'legs', 24, 24],
  ] as const)('weapon %i to the %s: %i bare, %i armoured', (slot, part, bare, armoured) => {
    expect(damageFor(slot, part, 0, 0, false).hp).toBe(bare);
    expect(damageFor(slot, part, 0, 100, true).hp).toBe(armoured);
  });

  it('covers every body part', () => expect(Object.keys(COMBAT.bodyPart).sort()).toEqual([...PARTS].sort()));

  it('a helmet stops the first shot to the head from the rifle and the machine gun, and not the second', () => {
    for (const slot of [RIFLE, HEAVY] as const) for (const far of [0, 1, 5, 12, 25, 40, 55]) {
      let [hp, armour] = [COMBAT.hp as number, COMBAT.armour as number];
      const kills = (helmet: boolean): boolean => {
        const d = damageFor(slot, 'head', far, armour, helmet);
        [hp, armour] = [hp - d.hp, armour - d.armour];
        return hp <= 0;
      };
      expect([kills(true), kills(true)], `${WEAPONS[slot].name} at ${far} m`).toEqual([false, true]);
      // With the last bit of armour the helmet still does its work.
      expect(damageFor(slot, 'head', far, 1, true).hp).toBeLessThan(COMBAT.hp);
      // Without a helmet one is enough, whatever is worn below it.
      expect(damageFor(slot, 'head', far, 100, false).hp).toBeGreaterThanOrEqual(COMBAT.hp);
    }
  });

  it('a helmet does not help against the sniper', () => {
    for (const far of [0, 25, 55]) expect(damageFor(SNIPER, 'head', far, 100, true).hp).toBeGreaterThanOrEqual(COMBAT.hp);
  });

  it('the pistol does the least damage of all guns to somebody with full armour', () => {
    for (const part of ['head', 'chest', 'stomach'] as const) for (const far of [0, 12, 40]) {
      for (const slot of [RIFLE, SNIPER, HEAVY] as const) expect(damageFor(PISTOL, part, far, 100, true).hp).toBeLessThan(damageFor(slot, part, far, 100, true).hp);
    }
  });

  it('falls with distance, much faster for the pistol', () => {
    expect(damageFor(0, 'chest', 25.4, 0, false).hp).toBe(Math.floor(35 * 0.98 ** 2));
    expect(damageFor(1, 'chest', 25.4, 0, false).hp).toBe(Math.floor(32 * 0.81));
  });

  it('armour wears out and then stops only what it still can', () => {
    const fresh = damageFor(0, 'chest', 0, 100, true);
    expect(fresh.armour).toBe(5);
    expect(damageFor(0, 'chest', 0, 2, true)).toEqual({ hp: 31, armour: 2, armoured: true });
    expect(damageFor(0, 'head', 0, 100, false).armoured).toBe(false);
  });
});

describe('being hit', () => {
  it('caps speed at once and gives it back over about half a second', () => {
    const p = player(0);
    const go = (n: number): void => {
      for (let i = 0; i < n; i++) stepPlayer(floorOnly, p, BTN.forward, packYaw(-Math.PI / 2), packPitch(0), 1, 0);
    };
    go(60);
    const speed = (): number => Math.hypot(p.vx, p.vz) / WEAPONS[0].runSpeed;
    expect(speed()).toBeGreaterThan(0.99);
    p.slow = Math.round(1000 * (1 - WEAPONS[0].tagSpeed));
    go(1);
    expect(speed()).toBeLessThanOrEqual(0.451);
    go(15);
    expect(speed()).toBeLessThan(0.75);
    go(25);
    expect(p.slow).toBe(0);
    expect(speed()).toBeGreaterThan(0.93);
  });
});
