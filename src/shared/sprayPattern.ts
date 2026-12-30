/*
 * Our own patterns, written by hand for this game. Each entry is where that bullet goes relative to
 * the crosshair at the start of the spray: [degrees up, degrees right].
 */
export type Pattern = readonly (readonly [number, number])[];

/** The machine gun climbs less than the rifle, and then swings slowly from side to side for as long as it fires. */
const swinging = (shots: number): Pattern => Array.from({ length: shots }, (_, i) => {
  const climb = 5.2 * (1 - Math.exp(-i / 7));
  const wide = 1.9 * (1 - Math.exp(-Math.max(0, i - 5) / 8));
  return [climb + 0.25 * Math.sin(i * 0.9), wide * Math.sin((i - 5) * 0.24)] as const;
});

export const SPRAY: readonly [Pattern, Pattern, Pattern, Pattern, Pattern, Pattern, Pattern] = [
  [
    // 1 to 8: climb
    [0, 0], [0.55, 0.05], [1.35, -0.1], [2.3, 0.1], [3.3, 0.25], [4.3, 0.3], [5.2, 0.2], [6, 0.1],
    // 9 to 16: drift right
    [6.3, 0.5], [6.5, 0.95], [6.7, 1.4], [6.8, 1.8], [6.9, 2.15], [7, 2.4], [7, 2.55], [7.05, 2.6],
    // 17 to 24: swing back left
    [7.1, 2.3], [7.2, 1.8], [7.25, 1.2], [7.2, 0.6], [7.15, 0], [7.2, -0.6], [7.3, -1.1], [7.3, -1.4],
    // 25 to 30: return a little
    [7.25, -1.3], [7.3, -1.1], [7.35, -0.9], [7.3, -0.7], [7.35, -0.55], [7.4, -0.4],
  ],
  [
    [0, 0], [0.9, 0.1], [1.7, -0.1], [2.4, 0.15], [3, -0.05], [3.5, 0.2], [3.9, 0],
    [4.2, 0.25], [4.5, 0.05], [4.7, 0.3], [4.9, 0.1], [5, 0.3], [5.1, 0.15],
  ],
  // The knife.
  [[0, 0]],
  // The sniper has long settled before the next shot.
  [[0, 0], [2.6, 0.2], [4.2, -0.1]],
  swinging(60),
  // What is thrown.
  [[0, 0]], [[0, 0]],
];
