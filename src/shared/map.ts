import data from './map.json' with { type: 'json' };

export type Vec3 = readonly [number, number, number];

export interface Ramp {
  axis: 'x' | 'z';
  /** +1: rises towards larger coordinates. */
  dir: 1 | -1;
  /** Height at the low end. The high end is the solid's top. */
  low: number;
}

export interface Solid {
  id: string;
  mat: string;
  min: Vec3;
  max: Vec3;
  ramp?: Ramp;
}

export interface Spawn {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface GameMap {
  name: string;
  solids: Solid[];
  spawns: [Spawn, Spawn];
}

function rotate180(s: Solid): Solid {
  const out: Solid = {
    id: `${s.id}~`,
    mat: s.mat,
    min: [-s.max[0], s.min[1], -s.max[2]],
    max: [-s.min[0], s.max[1], -s.min[2]],
  };
  if (s.ramp) out.ramp = { ...s.ramp, dir: s.ramp.dir === 1 ? -1 : 1 };
  return out;
}

function build(): GameMap {
  const whole = data.whole as unknown as Solid[];
  const half = data.half as unknown as Solid[];
  const [x, y, z] = data.spawn.pos as unknown as Vec3;
  const yaw = (data.spawn.yawDeg * Math.PI) / 180;
  return {
    name: data.name,
    solids: [...whole, ...half, ...half.map(rotate180)],
    spawns: [
      { x, y, z, yaw },
      { x: -x, y, z: -z, yaw: yaw + Math.PI },
    ],
  };
}

/** FNV-1a. Not security: it only catches a browser holding an old copy of the map. */
function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}

export const MAP: GameMap = build();
export const MAP_HASH: string = hash(JSON.stringify(MAP));
