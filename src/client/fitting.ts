import { MAPS } from '../shared/map.ts';
import { clamp } from '../shared/math.ts';
import type { BodyView } from './net/interpolation.ts';
import type { Renderer } from './render/renderer.ts';
import { byId } from './ui/dom.ts';
import { loadLook, lookPart, type Part } from './ui/settings.ts';

/** Metres from the camera to the soldier and up from the floor, the slope of the look, and how the soldier stands, for every page. */
const SHOTS: Readonly<Record<Part, readonly [far: number, up: number, down: number, turn: number]>> = {
  body: [3, 1.12, -0.06, 0.45], hair: [0.95, 1.66, -0.02, 1.05], face: [0.85, 1.63, 0, 0.3], clothes: [2.7, 1.0, -0.04, 0.45], gun: [1.7, 1.42, -0.06, 0.45],
};
const FOV = 42;

/** The character page: our own soldier in the real light of the map, turning when it is dragged. */
export class Fitting {
  private turn = SHOTS[lookPart()][3];
  private swing = 0;
  /** Where the camera is now. It glides to the next page. */
  private readonly shot = [...SHOTS[lookPart()]] as [number, number, number, number];
  private part = lookPart();
  /** Seconds left of turning to the side that the new page is about. */
  private turning = 0;
  private readonly renderer: Renderer;
  private readonly stop = new AbortController();

  constructor(renderer: Renderer) {
    this.renderer = renderer;
    const { signal } = this.stop;
    let from: number | null = null;
    const screen = byId<HTMLElement>('screen');
    screen.addEventListener('pointerdown', (e) => {
      if (e.target !== screen) return;
      from = e.clientX;
      this.turning = 0;
      screen.setPointerCapture(e.pointerId);
    }, { signal });
    screen.addEventListener('pointermove', (e) => {
      if (from === null) return;
      this.swing = (e.clientX - from) * 0.012;
      this.turn += this.swing;
      from = e.clientX;
    }, { signal });
    for (const t of ['pointerup', 'pointercancel'] as const) screen.addEventListener(t, () => (from = null), { signal });
  }

  frame(ms: number): void {
    const { renderer } = this;
    if (!renderer.map) return;
    const seconds = Math.min(ms, 100) / 1000;
    this.swing *= Math.exp(-seconds / 0.15);
    const { camera, world, viewmodel, bomb } = renderer;
    const at = MAPS[renderer.map].layouts[0]!.attack[0]!;
    const view: BodyView = {
      seat: 0, x: at.x, y: at.y, z: at.z, yaw: at.yaw + this.turn, pitch: 0, crouch: 0, alive: true, helmet: false, busy: false, slot: 0, hp: 100, tick: 0,
    };
    // In front of the soldier, looking back. The panel covers the left of a wide screen and the bottom of a narrow one.
    const wide = innerWidth > innerHeight;
    camera.fov = FOV;
    const part = lookPart();
    if (part !== this.part) {
      this.part = part;
      this.turning = 0.7;
    }
    if (this.turning > 0) {
      this.turning -= seconds;
      const way = SHOTS[part][3] - this.turn;
      this.turn += Math.atan2(Math.sin(way), Math.cos(way)) * (1 - Math.exp(-seconds / 0.12));
    }
    for (const i of [0, 1, 2] as const) this.shot[i] += (SHOTS[part][i] - this.shot[i]) * (1 - Math.exp(-seconds / 0.12));
    const [far, up, down] = this.shot;
    camera.position.set(at.x - Math.sin(at.yaw) * far, at.y + up, at.z - Math.cos(at.yaw) * far);
    camera.rotation.set(down, at.yaw + Math.PI, 0);
    const [w, h] = [innerWidth, innerHeight];
    camera.setViewOffset(w, h, wide ? -w * clamp(0.5 * (460 / w), 0.1, 0.25) : 0, wide ? 0 : h * 0.2, w, h);
    camera.updateMatrixWorld(true);
    renderer.people(new Map([[0, view]]), () => ({ team: 0, look: loadLook() }), seconds);
    world.light(view, camera.position, seconds);
    bomb.update(null, null, seconds);
    viewmodel.hide();
    renderer.shadows(part !== 'face' && part !== 'hair');
    renderer.draw();
  }

  close(): void {
    this.stop.abort();
    const { renderer } = this;
    renderer.camera.clearViewOffset();
    renderer.shadows(true);
    renderer.people(new Map(), () => ({ team: 0, look: loadLook() }), 0);
  }
}
