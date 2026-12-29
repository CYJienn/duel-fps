import { describe, expect, it } from 'vitest';
import { NET, TICK_MS } from '../../src/shared/config.ts';
import { MAP } from '../../src/shared/map.ts';
import { packPitch, packYaw, unpackPitch, unpackYaw } from '../../src/shared/math.ts';
import {
  cleanName, decodeInput, decodeSnapshot, encodeInput, encodeSnapshot, parseClientMessage,
  type Command, type Snapshot,
} from '../../src/shared/protocol.ts';
import { ALL_BUTTONS, BTN } from '../../src/shared/movement.ts';
import { freshPlayer } from '../../src/shared/player.ts';
import { InputQueue } from '../../src/server/inputQueue.ts';
import { TickClock } from '../../src/server/tickLoop.ts';

const cmd = (seq: number): Command => ({ seq, buttons: 5, yaw: 40000, pitch: -1234, viewTime: 987654 });
const cmds = (from: number, n: number): Command[] => Array.from({ length: n }, (_, i) => cmd(from + i));

describe('messages', () => {
  it('input survives a round trip in 32 bytes', () => {
    const packet = { lastTick: 77, pingStamp: 65000, commands: cmds(9, 2) };
    const buf = encodeInput(packet);
    expect(buf.byteLength).toBe(32);
    expect(decodeInput(buf)).toEqual(packet);
  });

  it('snapshots survive a round trip, with and without an opponent', () => {
    const snap: Snapshot = {
      tick: 1000, ackSeq: 55, queueDepth: 2, ping: { stamp: 4242, heldMs: 12 }, phase: 'live', phaseEndTick: 180,
      you: {
        ...freshPlayer(MAP.spawns[0]), x: 1.5, y: 0.25, z: -3, vx: 5, vy: 0, vz: -0.5, crouch: 4, grounded: true, jumpHeld: true,
        hp: 41, armour: 73, helmet: false, slot: 1, mags: [3, 12], spare: [60, 39], action: 1, actionTicks: 126, cooldown: -1000,
        recoil: 29_000, bloom: 65_535, triggerUsed: true, shotNumber: 65_000, flinchUp: 3000, flinchRight: -1000, slow: 550, life: 200, aim: 7,
      },
      opponent: { x: -16.123, y: 1.05, z: 4.5, vx: -5.46, vy: 0, vz: 2, yaw: 1, pitch: -20000, crouch: 9, grounded: false, alive: true, slot: 1 },
      events: [
        { t: 'shot', seat: 1, slot: 0, number: 65_535, x: -17.5, y: 1.25, z: 11.999, target: 'player' },
        { t: 'hit', part: 'head', damage: 100, armoured: true, kill: true },
        { t: 'damaged', part: 'legs', damage: 26, fromYaw: 40_000 },
        { t: 'shot', seat: 0, slot: 2, number: 1, x: 1, y: 1.5, z: 2, target: 'none' },
        { t: 'kill', seat: 0, slot: 1, headshot: true },
        { t: 'kill', seat: 1, slot: 2, headshot: false },
        { t: 'noise', noise: 'deploy', x: -15.25, y: 1.05, z: 10.5 },
      ],
    };
    expect(decodeSnapshot(encodeSnapshot(snap))).toEqual(snap);
    expect(decodeSnapshot(encodeSnapshot({ ...snap, opponent: null, ping: null }))).toEqual({ ...snap, opponent: null, ping: null });
    for (const slot of [0, 1, 2] as const) {
      const other = { ...snap, you: { ...snap.you, slot }, opponent: { ...snap.opponent!, slot } };
      expect(decodeSnapshot(encodeSnapshot(other))).toEqual(other);
    }
    // Every button has a place in the message.
    expect(Object.values(BTN).reduce((a, b) => a | b)).toBe(ALL_BUTTONS);
    expect(ALL_BUTTONS).toBeLessThanOrEqual(0xffff);
  });

  it('a cut or padded snapshot is refused, not half read', () => {
    const p = freshPlayer(MAP.spawns[0]);
    const buf = encodeSnapshot({
      tick: 1, ackSeq: 1, queueDepth: 0, ping: null, phase: 'live', phaseEndTick: 0, you: p, opponent: null,
      events: [{ t: 'kill', seat: 0, slot: 0, headshot: false }, { t: 'noise', noise: 'step', x: 1, y: 0, z: 2 }],
    });
    expect(decodeSnapshot(buf)).not.toBeNull();
    for (let n = 0; n < buf.byteLength; n++) expect(decodeSnapshot(buf.slice(0, n))).toBeNull();
    expect(decodeSnapshot(new Uint8Array([...new Uint8Array(buf), 0]).buffer)).toBeNull();
  });

  it('rejects malformed input', () => {
    const good = new Uint8Array(encodeInput({ lastTick: 1, pingStamp: 1, commands: cmds(1, 2) }));
    const edit = (f: (b: Uint8Array) => void): ArrayBuffer => {
      const b = good.slice();
      f(b);
      return b.buffer;
    };
    expect(decodeInput(new ArrayBuffer(0))).toBeNull();
    expect(decodeInput(new ArrayBuffer(300))).toBeNull();
    expect(decodeInput(good.slice(0, 31).buffer)).toBeNull();
    expect(decodeInput(edit((b) => (b[0] = 9)))).toBeNull();
    expect(decodeInput(edit((b) => (b[1] = 0)))).toBeNull();
    expect(decodeInput(edit((b) => (b[1] = 200)))).toBeNull();
    expect(decodeInput(edit((b) => b.fill(0, 2, 6)))).toBeNull();
  });

  it('random bytes and text never throw', () => {
    for (let i = 0; i < 5000; i++) {
      const b = crypto.getRandomValues(new Uint8Array(Math.floor(Math.random() * 80)));
      b[0] = 1;
      decodeInput(b.buffer);
      decodeSnapshot(b.buffer);
      parseClientMessage(String.fromCharCode(...b));
    }
    for (const t of ['null', '[]', '1', '{"t":"join"}', '{"t":"ready","value":"yes"}', '{"t":"win"}']) {
      expect(parseClientMessage(t)).toBeNull();
    }
  });

  it('cleans names', () => {
    expect(cleanName('  a\u0000b\u202E  c ')).toBe('ab c');
    expect(cleanName('')).toBe('Player');
    expect(cleanName('x'.repeat(50))).toHaveLength(16);
  });

  it('rounds angles by less than 0.01 degrees', () => {
    for (let a = -7; a < 7; a += 0.0137) {
      const d = Math.abs(((unpackYaw(packYaw(a)) - a) % (2 * Math.PI)) / Math.PI) % 2;
      expect(Math.min(d, 2 - d) * 180).toBeLessThan(0.01);
    }
    expect(unpackPitch(packPitch(1.2))).toBeCloseTo(1.2, 3);
  });
});

describe('input queue', () => {
  it('runs one command per tick in normal play', () => {
    const q = new InputQueue();
    let seq = 1;
    let applied = 0;
    for (let tick = 0; tick < 600; tick++) {
      if (tick % 2 === 0) {
        q.push(cmds(seq, 2));
        seq += 2;
      }
      applied += q.take().length;
    }
    expect(applied).toBeGreaterThanOrEqual(598);
    expect(q.depth).toBeLessThanOrEqual(2);
  });

  it('gives no advantage to a client that sends twice as fast', () => {
    const q = new InputQueue();
    let applied = 0;
    for (let tick = 0; tick < 600; tick++) {
      q.push(cmds(1 + tick * 2, 2));
      applied += q.take().length;
    }
    expect(applied).toBeLessThanOrEqual(600 + NET.commandBudgetMax);
  });

  it('gives no advantage to a client that pauses on purpose and then sends extra', () => {
    const q = new InputQueue();
    let applied = 0;
    let seq = 1;
    for (let tick = 0; tick < 6000; tick++) {
      if (tick % 30 === 29) {
        q.push(cmds(seq, 90));
        seq += 90;
      }
      applied += q.take().length;
    }
    expect(applied).toBeLessThanOrEqual(6000 + NET.commandBudgetMax);
  });

  it('keeps only the newest input after a long stall', () => {
    const q = new InputQueue();
    for (let i = 0; i < 120; i++) q.take();
    q.push(cmds(1, 120));
    const kept = NET.queueMax + NET.commandBudgetMax;
    expect(q.depth).toBe(kept);
    expect(q.ackSeq).toBe(120 - kept);
    // The backlog is gone within a quarter of a second, not carried along as extra delay.
    for (let i = 0, seq = 121; i < 15; i++, seq++) {
      q.push(cmds(seq, 1));
      q.take();
    }
    expect(q.depth).toBeLessThanOrEqual(NET.queueMax);
  });

  it('drops old shots but keeps a reload pressed during a stall', () => {
    const kept = new InputQueue();
    kept.push(cmds(1, 60).map((c) => ({ ...c, buttons: c.seq === 10 ? BTN.reload : c.seq < 50 ? BTN.fire : 0 })));
    let all = 0;
    for (let i = 0; i < 20; i++) for (const c of kept.take()) all |= c.buttons;
    expect(all).toBe(BTN.reload);
  });

  it('ignores repeated and old command numbers', () => {
    const q = new InputQueue();
    q.push(cmds(1, 4));
    q.push(cmds(1, 4));
    q.push(cmds(3, 2));
    expect(q.depth).toBe(4);
  });
});

describe('tick clock', () => {
  it('holds 60 steps per second with uneven callbacks', () => {
    let now = 0;
    let steps = 0;
    const clock = new TickClock(0, TICK_MS, NET.maxCatchUpSteps);
    const gaps = [8, 9, 15, 3, 31, 8, 8, 1];
    for (let i = 0; now < 60_000; i++) {
      now += gaps[i % gaps.length]!;
      steps += clock.advance(now);
    }
    expect(steps).toBe(Math.floor(now / TICK_MS + 1e-6));
    expect(clock.dropped).toBe(0);
  });

  it('caps catch-up after a stall and drops the rest', () => {
    const clock = new TickClock(0, TICK_MS, 10);
    expect(clock.advance(2000)).toBe(10);
    expect(clock.dropped).toBe(110);
    expect(clock.advance(2000 + TICK_MS)).toBe(1);
  });
});
