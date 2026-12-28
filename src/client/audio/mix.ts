import { SOUND } from '../../shared/config.ts';
import { clamp } from '../../shared/math.ts';

/* How loud and how dull a sound is. No Web Audio here, so all of it can be tested in Node. */

const halved = (d: number, halfAt: number): number => 1 / (1 + d / halfAt);

/** Volume of the layers of a shot at this distance. The crack fades first and the echo takes over. */
export function shotLayers(distance: number): { crack: number; body: number; tail: number } {
  const { halfAtM, tailNear, tailFullAtM } = SOUND;
  return {
    crack: halved(distance, halfAtM.crack) ** 1.5,
    body: halved(distance, halfAtM.body),
    tail: tailNear + (1 - tailNear) * clamp(distance / tailFullAtM, 0, 1),
  };
}

/** Volume of any other noise. It has faded out completely at its range, so nothing is cut off suddenly. */
export function noiseGain(distance: number, range: number, halfAt: number = SOUND.halfAtM.noise): number {
  const end = clamp((range - distance) / (range * 0.25), 0, 1);
  return halved(distance, halfAt) * end;
}

/** Cut-off of the low-pass filter for distance and walls together. */
export function lowpassHz(distance: number, blocked: number): number {
  const { near, far, perM } = SOUND.airLowpassHz;
  const air = far + (near - far) * Math.exp(-distance * perM);
  // Halfway between open and blocked in what the ear hears, not in hertz.
  return air * (SOUND.wallLowpassHz / air) ** clamp(blocked, 0, 1);
}

export const wallGain = (blocked: number): number => 10 ** ((-SOUND.wallLossDb * clamp(blocked, 0, 1)) / 20);

/** The slider feels even when the loudness follows its square. */
export const volumeGain = (slider: number): number => clamp(slider, 0, 1) ** 2;

/** Picks a random entry, but never the same one twice in a row. */
export class Shuffle {
  private readonly last = new Map<string, number>();
  pick(name: string, count: number, random: number): number {
    if (count < 2) return 0;
    const was = this.last.get(name);
    let i = Math.floor(random * (was === undefined ? count : count - 1));
    if (was !== undefined && i >= was) i++;
    this.last.set(name, i);
    return i;
  }
}

/** Two channels of a made-up hall: a few early reflections, then noise that dies away and gets duller. */
export function roomImpulse(rate: number, seconds: number, random: () => number): [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] {
  const n = Math.ceil(rate * seconds);
  const early = [[0.011, 0.5], [0.017, 0.42], [0.026, 0.36], [0.037, 0.3], [0.052, 0.22]] as const;
  const make = (side: number): Float32Array<ArrayBuffer> => {
    const out = new Float32Array(n);
    let low = 0;
    for (let i = 0; i < n; i++) {
      const t = i / rate;
      // Down by 60 dB at the end, with a soft start behind the first reflections.
      const level = Math.exp((-6.9 * t) / seconds) * Math.min(1, t / 0.03);
      const dull = 0.55 * Math.exp(-3.5 * (t / seconds)) + 0.05;
      low += dull * (random() * 2 - 1 - low);
      out[i] = low * level;
    }
    for (const [at, gain] of early) {
      const i = Math.round((at + side * 0.0023 * (1 + at * 10)) * rate);
      if (i < n) out[i]! += gain * (side ? 0.85 : 1);
    }
    return out;
  };
  return [make(0), make(1)];
}
