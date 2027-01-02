import { describe, expect, it } from 'vitest';
import { ACTION_LIST, buttonsByCode, changeKey, defaultKeys, keyName, keysText, readKeys, refused } from '../../src/client/input/keys.ts';
import type { Keyboard } from '../../src/client/input/keyboard.ts';
import type { Mouse } from '../../src/client/input/mouse.ts';
import { accuracy, Practice, type PracticeFeedback } from '../../src/client/practice/practice.ts';
import { Targets, type Kind } from '../../src/client/practice/targets.ts';
import { DEMO, DEMO_SECONDS, demoText } from '../../src/client/ui/demo.ts';
import { GRENADE, KNIFE, PRACTICE, TICK_MS, TICK_RATE, WEAPONS } from '../../src/shared/config.ts';
import { HOME, type Vec3 } from '../../src/shared/map.ts';
import { BTN } from '../../src/shared/movement.ts';
import { navOf } from '../../src/shared/nav.ts';
import { freshPlayer } from '../../src/shared/player.ts';
import { demo } from '../../tools/demo/play.ts';

/** The same dice every time. */
function dice(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

describe('keys', () => {
  it('start with the usual ones, and the arrow keys work as well', () => {
    const map = buttonsByCode(defaultKeys());
    expect([map.get('KeyW'), map.get('ArrowUp'), map.get('Mouse0'), map.get('ShiftRight')]).toEqual([BTN.forward, BTN.forward, BTN.fire, BTN.crouch]);
    expect([defaultKeys().crouch, defaultKeys().walk, defaultKeys().aim]).toEqual(['ShiftLeft', 'KeyC', 'Mouse2']);
    expect(new Set(Object.values(defaultKeys())).size).toBe(ACTION_LIST.length);
  });

  it('swap when the new key was already taken, so no action is ever without one', () => {
    const keys = defaultKeys();
    expect(changeKey(keys, 'crouch', 'Space')).toBe('jump');
    expect([keys.crouch, keys.jump]).toEqual(['Space', 'ShiftLeft']);
    expect(changeKey(keys, 'reload', 'Mouse3')).toBe(null);
    const map = buttonsByCode(keys);
    expect([map.get('Mouse3'), map.get('KeyR'), map.get('Space')]).toEqual([BTN.reload, undefined, BTN.crouch]);
    // A chosen arrow key loses its spare job.
    changeKey(keys, 'fire', 'ArrowUp');
    expect(buttonsByCode(keys).get('ArrowUp')).toBe(BTN.fire);
  });

  it('come back from the browser, and nonsense there does no harm', () => {
    const mine = { ...defaultKeys(), jump: 'WheelDown', forward: 'KeyT', wider: 'Space' };
    expect(readKeys(JSON.stringify(mine))).toEqual(mine);
    expect(readKeys(JSON.stringify({ jump: 'KeyV' }))).toEqual({ ...defaultKeys(), jump: 'KeyV' });
    for (const bad of [null, '', '{', '[]', '7', '{"jump":5}', '{"jump":"ControlLeft"}', '{"jump":"KeyW"}']) expect(readKeys(bad), String(bad)).toEqual(defaultKeys());
  });

  it('stay as they were when the game has learned new actions since', () => {
    const { aim: _aim, slot3: _slot3, ...old } = { ...defaultKeys(), crouch: 'ShiftLeft', walk: 'KeyC' };
    expect(readKeys(JSON.stringify(old))).toEqual({ ...old, aim: 'Mouse2', slot3: 'Digit3' });
    // Somebody already uses the right button and the 3 for something else.
    const keys = readKeys(JSON.stringify({ ...old, jump: 'Mouse2', reload: 'Digit3' }));
    expect([keys.jump, keys.reload, keys.walk]).toEqual(['Mouse2', 'Digit3', 'KeyC']);
    expect(new Set(Object.values(keys)).size).toBe(ACTION_LIST.length);
    // The table of players was always on Tab. Now it can go somewhere else, and comes back.
    const { table: _table, ...before } = defaultKeys();
    const now = readKeys(JSON.stringify(before));
    expect(now.table).toBe('Tab');
    expect(changeKey(now, 'table', 'KeyQ')).toBe(null);
    expect(readKeys(JSON.stringify(now)).table).toBe('KeyQ');
    expect(buttonsByCode(now).has('Tab')).toBe(false);
  });

  it('crouching moves to Shift and walking silently to C, but only for those who never changed them, and only once', () => {
    const old = { ...defaultKeys(), crouch: 'KeyC', walk: 'ShiftLeft', jump: 'KeyV' };
    expect(readKeys(JSON.stringify(old))).toEqual({ ...defaultKeys(), jump: 'KeyV' });
    // Their own choice stays.
    expect(readKeys(JSON.stringify({ ...old, crouch: 'KeyQ' }))).toMatchObject({ crouch: 'KeyQ', walk: 'ShiftLeft' });
    // Whoever takes the old ones back keeps them from then on.
    expect(readKeys(keysText(old))).toEqual(old);
  });

  it('refuse those that belong to the browser', () => {
    for (const code of ['ControlLeft', 'AltRight', 'MetaLeft', 'F5', 'Escape', '']) expect(refused(code), code).toBeTruthy();
    for (const code of ['KeyQ', 'Tab', 'Mouse1', 'Mouse4', 'WheelUp', 'CapsLock', 'Numpad0', 'Backspace']) expect(refused(code), code).toBe(null);
  });

  it('have readable names', () => {
    expect(['KeyW', 'Digit1', 'ShiftLeft', 'Space', 'ArrowUp', 'Mouse0', 'WheelDown', 'Numpad5', 'NumpadAdd', 'CapsLock'].map(keyName))
      .toEqual(['W', '1', 'Shift', 'Space', 'Arrow Up', 'Left click', 'Wheel down', 'Numpad 5', 'Numpad Add', 'Caps Lock']);
  });
});

describe('practice bots', () => {
  const me = freshPlayer(PRACTICE.start);
  const eye: Vec3 = [me.x, me.y + 1.63, me.z];

  it('give the player a place to stand', () => {
    expect(navOf(HOME).groundAt(me.x, me.z)).toBe(0);
  });

  for (const kind of ['still', 'moving', 'both'] as const) {
    it(`stand in front of the player, apart from each other and in full view: ${kind}`, () => {
      for (let seed = 1; seed <= 12; seed++) {
        const t = new Targets(dice(seed * 7919));
        t.start(kind, me, PRACTICE.start.yaw);
        const at = t.list.map((x) => x.state);
        expect(at.every((s) => s.hp === 100)).toBe(true);
        for (const s of at) {
          const far = Math.hypot(s.x - me.x, s.z - me.z);
          expect(far).toBeGreaterThanOrEqual(PRACTICE.near);
          expect(far).toBeLessThanOrEqual(PRACTICE.far);
          for (const up of [0.45, 1.3, 1.68]) expect(navOf(HOME).clearView(eye, [s.x, s.y + up, s.z])).toBe(true);
          for (const o of at) if (o !== s) expect(Math.hypot(o.x - s.x, o.z - s.z)).toBeGreaterThanOrEqual(PRACTICE.apartM);
        }
        expect(t.list.filter((x) => x.track).length).toBe(kind === 'still' ? 0 : kind === 'moving' ? 4 : 2);
      }
    });
  }

  it('stand still, or run left and right on their line without ever leaving it', () => {
    const t = new Targets(dice(99));
    t.start('both', me, PRACTICE.start.yaw);
    const from = t.list.map(({ state: s }) => [s.x, s.z] as const);
    const seen = t.list.map(() => ({ min: 0, max: 0, turns: 0, way: 0, top: 0 }));
    for (let i = 0; i < 20 * TICK_RATE; i++) {
      t.step(me, PRACTICE.start.yaw);
      t.list.forEach(({ state: s, track }, k) => {
        const [x, z] = from[k]!;
        if (!track) return expect([s.x, s.z]).toEqual([x, z]);
        const along = (s.x - x) * Math.cos(track.yaw) - (s.z - z) * Math.sin(track.yaw);
        expect(along).toBeLessThan(track.right + 0.35);
        expect(along).toBeGreaterThan(-track.left - 0.35);
        expect(Math.abs(s.y - track.middle[1])).toBeLessThan(0.06);
        const n = seen[k]!;
        if (track.way !== n.way) n.turns++;
        n.way = track.way;
        n.top = Math.max(n.top, Math.hypot(s.vx, s.vz));
      });
    }
    for (const [k, n] of seen.entries()) {
      if (!t.list[k]!.track) continue;
      expect(n.turns).toBeGreaterThan(8);
      // As fast as a player with a rifle, not faster.
      expect(n.top).toBeGreaterThan(WEAPONS[0].runSpeed * 0.9);
      expect(n.top).toBeLessThan(WEAPONS[0].runSpeed + 0.01);
    }
  });

  it('follow a player who walks away', () => {
    const t = new Targets(dice(5));
    t.start('still', me, PRACTICE.start.yaw);
    const there = { ...freshPlayer({ x: 16.5, y: 0, z: 0, yaw: Math.PI / 2 }) };
    for (let i = 0; i < 5 * TICK_RATE; i++) t.step(there, Math.PI / 2);
    for (const { state: s } of t.list) expect(navOf(HOME).clearView([16.5, 1.63, 0], [s.x, s.y + 1.3, s.z])).toBe(true);
  });
});

/** A practice round without a screen. aim looks at a bot, fire pulls the trigger once. */
function round(kind: Kind, timed: boolean) {
  const log: string[] = [];
  const mouse = { yaw: 0, pitch: 0 } as Mouse;
  let buttons = 0;
  const keyboard = { take: () => buttons } as unknown as Keyboard;
  const feedback: PracticeFeedback = {
    fired: () => log.push('fired'), stepped: () => undefined, spawned: () => undefined, bounced: () => undefined,
    event: (e) => log.push(e.t === 'hit' ? `${e.part}${e.kill ? ' kill' : ''}` : e.t === 'kill' ? `weapon ${e.weapon === 'bomb' ? 'bomb' : e.weapon + 1}${e.headshot ? ' headshot' : ''}` : e.t), scored: (n) => log.push(String(n)),
  };
  let over = 0;
  const p = new Practice(mouse, keyboard, feedback, () => over++, dice(3));
  p.start(kind, timed);
  const run = (ticks: number, press = 0): void => {
    buttons = press;
    for (let i = 0; i < ticks; i++) p.frame(TICK_MS, true);
    buttons = 0;
  };
  const aim = (i: number, up: number): void => {
    const [v, s] = [p.views[i]!, p.prediction.state!];
    const [x, y, z] = [v.x - s.x, v.y + up - s.y - 1.63, v.z - s.z];
    Object.assign(mouse, { yaw: Math.atan2(-x, -z), pitch: Math.atan2(y, Math.hypot(x, z)) });
  };
  run(1);
  return { p, log, run, aim, mouse, over: () => over };
}

describe('practice round', () => {
  it('gives points for kills, more for the head, and counts every shot', () => {
    const { p, log, run, aim, mouse } = round('still', true);
    const near = p.views.map((v, i) => [Math.hypot(v.x - p.prediction.state!.x, v.z - p.prediction.state!.z), i] as const).sort((a, b) => a[0] - b[0])[0]![1];
    aim(near, 1.68);
    run(1, BTN.fire);
    // They wear a helmet, as in a match: it stops the first one.
    run(40);
    aim(near, 1.68);
    run(1, BTN.fire);
    expect(log).toEqual(['fired', 'head', 'fired', 'head kill', 'weapon 1 headshot', '150']);
    expect(p.score).toEqual({ points: 150, shots: 2, hits: 2, kills: 1, heads: 1 });
    expect(p.targets.list[near]!.alive).toBe(false);
    // A shot at the ceiling.
    run(30);
    mouse.pitch = 1.2;
    run(1, BTN.fire);
    expect(p.score).toEqual({ points: 150, shots: 3, hits: 2, kills: 1, heads: 1 });
    expect([accuracy(p.score), accuracy({ ...p.score, shots: 0 })]).toEqual([67, 0]);
  });

  it('the knife kills with two slices, but only from close by', () => {
    const { p, log, run, aim } = round('still', true);
    run(1, BTN.slot3);
    run(Math.round(WEAPONS[KNIFE].deploySeconds * TICK_RATE));
    aim(0, 1.3);
    run(1, BTN.fire);
    expect(log).toEqual(['fired']);
    const { x, z } = p.views[0]!;
    const me = p.prediction.state!;
    const far = Math.hypot(me.x - x, me.z - z);
    p.prediction.place({ ...me, x: x + ((me.x - x) / far) * 1.2, z: z + ((me.z - z) / far) * 1.2 });
    run(40);
    aim(0, 1.3);
    run(1, BTN.fire);
    expect(log.slice(1)).toEqual(['fired', 'chest']);
    run(40);
    aim(0, 1.3);
    run(1, BTN.fire);
    expect(log.slice(3)).toEqual(['fired', 'chest kill', 'weapon 3', `${PRACTICE.points.kill}`]);
    expect(p.score).toMatchObject({ shots: 3, hits: 2, kills: 1, heads: 0 });
  });

  it('has a grenade for everybody who wants to try one, and it never runs out', () => {
    const { p, log, run, aim } = round('still', true);
    const far = (i: number): number => Math.hypot(p.views[i]!.x - p.prediction.state!.x, p.views[i]!.z - p.prediction.state!.z);
    run(1, BTN.slot4);
    run(Math.round(WEAPONS[GRENADE].deploySeconds * TICK_RATE) + 1);
    const near = [0, 1, 2, 3].sort((a, b) => far(a) - far(b))[0]!;
    // Beside a bot it kills or hurts it, and it takes no points for a shot that missed.
    const { x, z } = p.views[near]!;
    p.prediction.place({ ...p.prediction.state!, x: x + (p.prediction.state!.x - x) * 0.4, z: z + (p.prediction.state!.z - z) * 0.4 });
    run(1);
    aim(near, 0.4);
    run(20, BTN.aim);
    run(1);
    expect(p.flights.list.length).toBe(1);
    run(230);
    expect(log).toContain('burst');
    expect(p.flights.list.length).toBe(0);
    expect(p.score.shots).toBe(0);
    expect(p.prediction.state).toMatchObject({ pouch: [2, 2], hp: 100, slot: GRENADE });
    // The clock runs from the first throw on.
    expect(p.left).toBeLessThan(PRACTICE.seconds * TICK_RATE);
  });

  it('takes as many bullets to the body as a match, and pays more for a moving bot', () => {
    const { p, log, run, aim } = round('moving', false);
    for (let i = 0; i < 40 && p.score.kills === 0; i++) {
      aim(0, 1.3);
      run(1, BTN.fire);
      run(24);
    }
    expect(log.filter((l) => l === 'chest').length).toBeGreaterThanOrEqual(2);
    expect(p.score.points).toBe(150);
    expect(p.left).toBe(null);
  });

  it('brings a new bot somewhere else after each kill', () => {
    const { p, run, aim } = round('still', true);
    const before = { ...p.views[0]! };
    aim(0, 1.68);
    for (let i = 0; i < 20 && p.targets.list[0]!.alive; i++) {
      run(1, BTN.fire);
      run(20);
    }
    expect(p.targets.list[0]!.alive).toBe(false);
    run(Math.ceil((PRACTICE.againMs / 1000) * TICK_RATE) + 2);
    expect(p.targets.list[0]!.alive).toBe(true);
    expect(Math.hypot(p.views[0]!.x - before.x, p.views[0]!.z - before.z)).toBeGreaterThan(0.4);
  });

  it('starts its clock with the first shot, stops while paused, and ends on time', () => {
    const { p, run, over } = round('still', true);
    const full = PRACTICE.seconds * TICK_RATE;
    run(120);
    expect(p.left).toBe(full);
    run(1, BTN.fire);
    expect(p.left).toBe(full - 1);
    for (let i = 0; i < 60; i++) p.frame(TICK_MS, false);
    expect(p.left).toBe(full - 1);
    run(full + 10);
    expect([p.left, p.phase, over()]).toEqual([0, 'over', 1]);
    // A click afterwards does not count any more.
    const { shots } = p.score;
    run(5, BTN.fire);
    expect(p.score.shots).toBe(shots);
  });

  it('never runs out of magazines', () => {
    const { p, run } = round('still', false);
    run(60 * TICK_RATE, BTN.fire);
    expect(p.score.shots).toBeGreaterThan(WEAPONS[0].magazine + WEAPONS[0].spare);
    expect(p.prediction.pendingCount).toBe(0);
  });
});

describe('demo video', () => {
  // The video is a recording. When this fails, the rules have changed and it must be filmed again: see tools/demo/record.mjs.
  it('still shows what its text says', () => {
    const film = demo();
    const events: [number, string][] = [];
    while (film.seconds < DEMO_SECONDS - 1e-6) {
      film.step();
      for (const e of film.sim.players[0]!.events.splice(0)) if (e.t === 'kill' || e.t === 'damaged' || e.t === 'hit') events.push([film.seconds, e.t === 'kill' ? `${e.t} by ${e.seat}` : e.t]);
    }
    const win = DEMO_SECONDS - DEMO.at(-1)!.seconds;
    const kill = events.find(([, e]) => e === 'kill by 0')!;
    expect(kill[0]).toBeGreaterThan(win - 0.5);
    expect(kill[0]).toBeLessThanOrEqual(win);
    expect(events.filter(([, e]) => e === 'hit').length).toBeGreaterThanOrEqual(2);
    expect(film.sim.match.score).toEqual([4, 1]);
    expect(film.sim.match.bomb).toMatchObject({ state: 'planted', zone: 'B' });
  });

  it('names the keys that the player has chosen', () => {
    const keys = { ...defaultKeys(), reload: 'KeyQ', fire: 'Mouse2' };
    const at = (id: string): number => DEMO.slice(0, DEMO.findIndex((s) => s.id === id)).reduce((sum, s) => sum + s.seconds, 0.1);
    expect(demoText(at('reload'), keys)).toContain('Q reloads');
    expect(demoText(at('spray'), keys)).toContain('Right click fires');
    expect(demoText(999, keys)).toContain('wins the match');
  });
});
