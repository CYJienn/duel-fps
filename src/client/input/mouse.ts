import { VIEW } from '../../shared/config.ts';
import { clamp } from '../../shared/math.ts';

const SPIKE_COUNTS = 500;
const SPIKE_RATIO = 12;

/** Pointer lock with raw input. Movement is applied at once: no smoothing and no frame time. */
export class Mouse {
  yaw = 0;
  pitch = 0;
  sensitivity: number = VIEW.defaultSensitivity;
  /** How much closer everything looks while aiming. The mouse gets slower by the same share, so it feels the same. */
  zoom = 1;
  /** Whether the browser agreed to switch off mouse acceleration. */
  raw = false;
  /** Lone huge jumps that were ignored. Some Windows systems report these by mistake. */
  spikes = 0;
  private skipNext = false;
  private recent = 0;
  private lastAt = 0;
  private readonly el: HTMLElement;
  private readonly filterSpikes: boolean;

  constructor(el: HTMLElement, onChange: (locked: boolean) => void, filterSpikes: boolean) {
    this.el = el;
    this.filterSpikes = filterSpikes;
    document.addEventListener('pointerlockchange', () => {
      this.skipNext = this.filterSpikes;
      onChange(this.locked);
    });
    document.addEventListener('mousemove', (e) => {
      if (this.locked) this.onMove(e.movementX, e.movementY, e.timeStamp);
    });
  }

  get locked(): boolean {
    return document.pointerLockElement === this.el;
  }

  /** Must be called from a click. Returns false when the browser refuses, for example right after Esc. */
  async lock(): Promise<boolean> {
    try {
      await this.el.requestPointerLock({ unadjustedMovement: true });
      this.raw = true;
      return true;
    } catch (e) {
      if (!(e instanceof DOMException) || e.name !== 'NotSupportedError') return false;
    }
    try {
      await this.el.requestPointerLock();
      this.raw = false;
      return true;
    } catch {
      return false;
    }
  }

  unlock(): void {
    if (this.locked) document.exitPointerLock();
  }

  private onMove(dx: number, dy: number, at: number): void {
    if (this.skipNext) {
      this.skipNext = false;
      return;
    }
    const size = Math.max(Math.abs(dx), Math.abs(dy));
    if (at - this.lastAt > 100) this.recent = 0;
    // Only a huge jump out of slow movement is dropped, so real flicks survive.
    if (this.filterSpikes && size > SPIKE_COUNTS && this.recent > 0 && size > this.recent * SPIKE_RATIO) {
      this.spikes++;
      this.recent = size;
      this.lastAt = at;
      return;
    }
    this.recent = Math.max(size, this.recent * 0.7);
    this.lastAt = at;
    const k = (this.sensitivity * VIEW.degreesPerCount * Math.PI) / 180;
    this.turn(dx * k, dy * k);
  }

  /** Somebody else who is turned instead: the view from above. */
  over: { turn(right: number, down: number): void } | null = null;

  /** Turns the view to the right and down, in radians. While aiming it turns less. */
  turn(right: number, down: number): void {
    if (this.over) return this.over.turn(right, down);
    this.yaw -= right / this.zoom;
    this.pitch = clamp(this.pitch - down / this.zoom, -VIEW.maxPitch, VIEW.maxPitch);
  }
}
