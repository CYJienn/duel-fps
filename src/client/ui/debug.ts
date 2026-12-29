import { percentile } from '../../shared/math.ts';
import type { PlayerState } from '../../shared/player.ts';
import type { Game } from '../game.ts';
import { byId } from './dom.ts';

const panel = byId<HTMLElement>('debug');
const f = (n: number): string => n.toFixed(1);

/** F3 overlay. In practice there is no network to show. Numbers cover the whole match so far, except FPS and corrections per second. */
export class DebugOverlay {
  private last = performance.now();
  private frames = 0;
  private readonly gpu: string;
  constructor(gpu: string) {
    this.gpu = gpu;
  }

  get open(): boolean {
    return !panel.hidden;
  }

  toggle(): void {
    panel.hidden = !panel.hidden;
  }

  /** Call it once per frame. */
  update(game: Game | null, state: PlayerState | null, mouse: { raw: boolean; spikes: number }, view: { quality: string; stats(): { calls: number; triangles: number } }, sound: string): void {
    this.frames++;
    const now = performance.now();
    if (now - this.last < 500) return;
    const seconds = (now - this.last) / 1000;
    const fps = this.frames / seconds;
    this.frames = 0;
    this.last = now;
    const corrections = game?.prediction.corrections.splice(0) ?? [];
    if (panel.hidden) return;
    const drawn = view.stats();
    panel.textContent = [
      `fps          ${f(fps)}`,
      `gpu          ${this.gpu}, graphics ${view.quality}`,
      `drawn        ${drawn.calls} calls, ${Math.round(drawn.triangles / 1000)} thousand triangles`,
      `sound        ${sound}`,
      ...(game ? this.network(game, corrections, seconds) : []),
      `mouse        ${mouse.raw ? 'raw' : 'system acceleration'}, ${mouse.spikes} spikes ignored`,
      state ? `position     ${state.x.toFixed(2)} ${state.y.toFixed(2)} ${state.z.toFixed(2)}   speed ${Math.hypot(state.vx, state.vz).toFixed(2)} m/s` : '',
    ].join('\n');
  }

  private network(game: Game, corrections: number[], seconds: number): string[] {
    const { stats } = game;
    const { loop } = stats;
    return [
      `ping         ${f(game.ping)} ms`,
      `snapshot gap ${f(percentile(stats.gaps, 0.5))} median  ${f(percentile(stats.gaps, 0.95))} p95  ${f(percentile(stats.gaps, 1))} worst`,
      `corrections  ${f(corrections.length / seconds)} per s, largest ${(Math.max(0, ...corrections) * 100).toFixed(1)} cm`,
      `interpolation ${f(game.clock.delayMs)} ms`,
      `server queue ${stats.queueDepth}   unconfirmed ${game.prediction.pendingCount}`,
      `server timer ${loop ? `${loop.p50} median  ${loop.p95} p95  ${loop.max} worst ms` : 'measuring'}`,
      `shots        ${stats.shotErrors.length} confirmed, furthest from ours ${(Math.max(0, ...stats.shotErrors.slice(-200)) * 100).toFixed(1)} cm, rewind ${loop?.rewindMs ?? 0} ms`,
      `server place ${game.colo || 'local'}`,
    ];
  }
}
