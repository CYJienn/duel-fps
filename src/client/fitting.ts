import { MAPS } from '../shared/map.ts';
import { clamp } from '../shared/math.ts';
import type { BodyView } from './net/interpolation.ts';
import type { Renderer } from './render/renderer.ts';
import { byId } from './ui/dom.ts';
import { loadLook } from './ui/settings.ts';

/** Metres from the camera to the soldier. */
const FAR = 3;
const FOV = 42;

/** The character page: our own soldier in the real light of the map, turning when it is dragged. */
export class Fitting {
  private turn = 0.45;
  private swing = 0;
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
    camera.position.set(at.x - Math.sin(at.yaw) * FAR, at.y + 1.12, at.z - Math.cos(at.yaw) * FAR);
    camera.rotation.set(-0.06, at.yaw + Math.PI, 0);
    const [w, h] = [innerWidth, innerHeight];
    camera.setViewOffset(w, h, wide ? -w * clamp(0.5 * (460 / w), 0.1, 0.25) : 0, wide ? 0 : h * 0.2, w, h);
    camera.updateMatrixWorld(true);
    renderer.people(new Map([[0, view]]), () => ({ team: 0, look: loadLook() }), seconds);
    world.light(view, camera.position, seconds);
    bomb.update(null, null, seconds);
    viewmodel.hide();
    renderer.draw();
  }

  close(): void {
    this.stop.abort();
    const { renderer } = this;
    renderer.camera.clearViewOffset();
    renderer.people(new Map(), () => ({ team: 0, look: loadLook() }), 0);
  }
}
