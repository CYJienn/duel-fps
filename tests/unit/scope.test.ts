import { describe, expect, it, vi } from 'vitest';
import { ScopeZoom } from '../../src/client/input/scope.ts';
import { SCOPE, SNIPER, WEAPONS } from '../../src/shared/config.ts';

describe('the scope of the sniper', () => {
  it('goes from 2 to 8 times and stays as it was set', () => {
    const kept = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v) });
    const scope = new ScopeZoom();
    expect([scope.want, scope.now, scope.known]).toEqual([SCOPE.start, SCOPE.start, false]);
    expect(SCOPE.start).toBe(WEAPONS[SNIPER].aim!.zoom);
    scope.turn(1);
    scope.turn(-1);
    expect(scope.want).toBeCloseTo(SCOPE.start, 6);
    // The small parts of a touchpad add up to the same.
    for (let i = 0; i < 4; i++) scope.turn(0.25);
    expect(scope.want).toBeCloseTo(SCOPE.start * SCOPE.step, 6);
    for (let i = 0; i < 30; i++) scope.turn(1);
    expect(scope.want).toBe(SCOPE.most);
    expect(scope.now).toBe(SCOPE.start);
    for (let i = 0; i < 60; i++) scope.ease(16);
    expect(scope.now).toBeCloseTo(SCOPE.most, 3);
    for (let i = 0; i < 30; i++) scope.turn(-1);
    expect(new ScopeZoom().want).toBe(SCOPE.least);
    expect(new ScopeZoom().known).toBe(true);
    for (const bad of ['', 'x', '-3', 'NaN']) {
      kept.set('duel:scope', bad);
      expect(new ScopeZoom().want, bad).toBe(SCOPE.start);
    }
    kept.set('duel:scope', '900');
    expect(new ScopeZoom().want).toBe(SCOPE.most);
    vi.unstubAllGlobals();
  });
});
