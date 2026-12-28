const TAU = Math.PI * 2;

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Angles are rounded to 16 bits on both sides, so prediction and server use identical values. */
export const packYaw = (yaw: number): number => Math.round((yaw / TAU) * 65536) & 0xffff;
export const unpackYaw = (v: number): number => (v / 65536) * TAU;
export const packPitch = (pitch: number): number => Math.round(clamp(pitch / (Math.PI / 2), -1, 1) * 32767);
export const unpackPitch = (v: number): number => (v / 32767) * (Math.PI / 2);

export function lerpAngle(a: number, b: number, t: number): number {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return a + d * t;
}

export function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))]!;
}
