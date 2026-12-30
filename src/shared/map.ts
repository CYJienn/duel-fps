import depot from './maps/depot.json' with { type: 'json' };
import harbour from './maps/harbour.json' with { type: 'json' };
import oldtown from './maps/oldtown.json' with { type: 'json' };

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

/** A rectangle on the floor: west, north, east, south. */
export type Rect = readonly [number, number, number, number];
export const inside = ([west, north, east, south]: Rect, x: number, z: number): boolean => x >= west && x <= east && z >= north && z <= south;
export const middleOfRect = ([west, north, east, south]: Rect): [number, number] => [(west + east) / 2, (north + south) / 2];

export const ZONES = ['A', 'B', 'C'] as const;
export type ZoneName = (typeof ZONES)[number];

/** Where the bomb can be planted. */
export interface Zone {
  name: ZoneName;
  at: Rect;
}

/** What players call a part of the map. */
export interface Place {
  name: string;
  at: Rect;
}

/** Where both teams start in a round. The zone the attackers start in is closed for that round. */
export interface Layout {
  attack: readonly Spawn[];
  defend: readonly Spawn[];
  closed: ZoneName | null;
}

export const MAP_IDS = ['depot', 'harbour', 'oldtown'] as const;
export type MapId = (typeof MAP_IDS)[number];
export const isMapId = (v: unknown): v is MapId => MAP_IDS.includes(v as MapId);

export interface GameMap {
  id: MapId;
  name: string;
  /** One line for the player who chooses a map. */
  about: string;
  /** The largest team for which it is drawn at random. It can always be chosen by hand. */
  upTo: number;
  solids: Solid[];
  /** The first starting place of each side of the first layout. */
  spawns: [Spawn, Spawn];
  zones: Zone[];
  places: Place[];
  layouts: Layout[];
  /** Everything a player can reach lies inside. */
  bounds: Rect;
  /** From the floor to the ceiling, or to the top of the walls outdoors. */
  height: number;
  /** Where the picture for reflections is taken. */
  reflections: Vec3;
}

/** What a file in maps/ holds. */
interface MapFile {
  name: string;
  about: string;
  upTo?: number;
  height: number;
  reflections: number[];
  whole: unknown;
  half: unknown;
  zones: unknown;
  places: unknown;
  areas: Record<string, { yawDeg: number; at: number[][] }>;
  layouts: { attack: string; defend: string; closed: string | null }[];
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

/** Also used by the tools in tools/maps, for plans that are not in the game yet. */
export function buildMap(id: MapId, file: MapFile): GameMap {
  const half = file.half as Solid[];
  const solids = [...(file.whole as Solid[]), ...half, ...half.map(rotate180)];
  const area = (name: string): Spawn[] => {
    const a = file.areas[name];
    if (!a) throw new Error(`${id} has no area called ${name}`);
    return a.at.map(([x, y, z]) => ({ x: x!, y: y!, z: z!, yaw: (a.yawDeg * Math.PI) / 180 }));
  };
  const layouts = file.layouts.map(({ attack, defend, closed }): Layout => ({ attack: area(attack), defend: area(defend), closed: closed as ZoneName | null }));
  const edge = (i: 0 | 2, pick: (...n: number[]) => number, side: 'min' | 'max'): number => pick(...solids.map((s) => s[side][i]));
  return {
    id, name: file.name, about: file.about, upTo: file.upTo ?? 5, solids, layouts, height: file.height, reflections: file.reflections as unknown as Vec3,
    zones: file.zones as Zone[], places: file.places as Place[],
    spawns: [layouts[0]!.attack[0]!, layouts[0]!.defend[0]!],
    bounds: [edge(0, Math.min, 'min'), edge(2, Math.min, 'min'), edge(0, Math.max, 'max'), edge(2, Math.max, 'max')],
  };
}

/** FNV-1a. Not security: it only catches a browser holding an old copy of a map. */
function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}

export const MAPS: Readonly<Record<MapId, GameMap>> = {
  depot: buildMap('depot', depot as unknown as MapFile),
  harbour: buildMap('harbour', harbour as unknown as MapFile),
  oldtown: buildMap('oldtown', oldtown as unknown as MapFile),
};
/** Practice, the demo and most tests are played here. */
export const HOME: GameMap = MAPS.depot;
export const MAPS_HASH: string = hash(JSON.stringify(MAPS));

export const zoneAt = (map: GameMap, x: number, z: number): ZoneName | null => map.zones.find((n) => inside(n.at, x, z))?.name ?? null;
export const placeAt = (map: GameMap, x: number, z: number): string => map.places.find((n) => inside(n.at, x, z))?.name ?? '';
