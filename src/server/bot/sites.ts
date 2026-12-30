import type { GameMap, Vec3, ZoneName } from '../../shared/map.ts';
import { inside, middleOfRect } from '../../shared/map.ts';
import { navOf, type Nav } from '../../shared/nav.ts';

/** A place to stand, and what to keep an eye on from there. */
export interface Post {
  at: Vec3;
  watch: Vec3[];
  /** Whether the middle of the zone can be seen from here. */
  guards: boolean;
}

/** A way into a zone. */
export interface Door {
  /** The last place out of sight of the zone. */
  gather: Vec3;
  /** The first place from which it can be seen. */
  at: Vec3;
}

export interface Site {
  zone: ZoneName;
  middle: Vec3;
  plants: Vec3[];
  doors: Door[];
  posts: Post[];
}

const EYE = 1.6;
export const flat = (a: Vec3, b: Vec3): number => Math.hypot(b[0] - a[0], b[2] - a[2]);
const up = (p: Vec3, h: number): Vec3 => [p[0], p[1] + h, p[2]];

/** Picks the best ones that are not too close together. */
function spread<T>(all: { item: T; at: Vec3; score: number }[], most: number, apart: number): T[] {
  all.sort((a, b) => b.score - a.score);
  const out: { item: T; at: Vec3 }[] = [];
  for (const c of all) {
    if (out.length >= most) break;
    if (out.every((o) => flat(o.at, c.at) >= apart)) out.push(c);
  }
  return out.map((o) => o.item);
}

/** How many of eight directions have something to hide behind within a step. */
function shelter(nav: Nav, p: Vec3): number {
  let n = 0;
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    if (!nav.clearView(up(p, 0.9), [p[0] + Math.sin(a) * 1.3, p[1] + 0.9, p[2] + Math.cos(a) * 1.3])) n++;
  }
  return n;
}

/** Points every half metre along the way. */
function dense(from: Vec3, path: readonly Vec3[]): Vec3[] {
  const out: Vec3[] = [];
  let at = from;
  for (const p of path) {
    const n = Math.max(1, Math.round(flat(at, p) / 0.5));
    for (let i = 1; i <= n; i++) out.push([at[0] + ((p[0] - at[0]) * i) / n, at[1] + ((p[1] - at[1]) * i) / n, at[2] + ((p[2] - at[2]) * i) / n]);
    at = p;
  }
  return out;
}

function siteOf(map: GameMap, nav: Nav, name: ZoneName, starts: readonly Vec3[]): Site {
  const { at: rect } = map.zones.find((z) => z.name === name)!;
  const [mx, mz] = middleOfRect(rect);
  const all = nav.reachable();
  const inZone = all.filter((p) => inside(rect, p[0], p[2]));
  const middle = inZone.reduce((best, p) => (flat(p, [mx, 0, mz]) < flat(best, [mx, 0, mz]) ? p : best), inZone[0]!);
  const plants = spread(inZone.map((p) => ({ item: p, at: p, score: shelter(nav, p) - flat(p, middle) * 0.1 })), 5, 2);

  const doors: Door[] = [];
  for (const start of starts) {
    if (inside(rect, start[0], start[2])) continue;
    const way = dense(start, nav.findPath(start, middle) ?? []);
    const first = way.findIndex((p) => flat(p, middle) < 22 && nav.clearView(up(p, EYE), up(middle, 1.2)));
    if (first < 0) continue;
    const door = way[first]!;
    if (doors.some((d) => flat(d.at, door) < 3)) continue;
    let back = first;
    while (back > 0 && first - back < 9 && !(first - back >= 4 && !nav.clearView(up(way[back]!, EYE), up(middle, 1.2)))) back--;
    doors.push({ at: door, gather: way[back]! });
  }

  const posts = spread(all.flatMap((p) => {
    const far = flat(p, middle);
    if (far < 2.5 || far > 14) return [];
    const watch = doors.map((d) => up(d.at, 1.5)).filter((d) => flat(p, d) > 4 && nav.clearView(up(p, EYE), d));
    const guards = nav.clearView(up(p, EYE), up(middle, 0.6));
    if (watch.length === 0 && !guards) return [];
    const post: Post = { at: p, watch: watch.length > 0 ? watch : [up(middle, 1.2)], guards };
    // Something at the back is good, but nobody likes a post that everybody can see into.
    return [{ item: post, at: p, score: shelter(nav, p) + Math.min(2, watch.length) * 1.5 + (guards ? 1 : 0) - Math.abs(far - 7.5) * 0.25 }];
  }), 12, 2.5);
  return { zone: name, middle, plants, doors, posts };
}

const made = new WeakMap<GameMap, Site[]>();
/** Worked out from the map itself, so a new map needs no hand-placed points. */
export function sitesOf(map: GameMap): Site[] {
  const known = made.get(map);
  if (known) return known;
  const nav = navOf(map);
  const starts: Vec3[] = map.layouts.flatMap((l) => [l.attack[0]!, l.defend[0]!]).map((s) => [s.x, s.y, s.z]);
  for (const z of map.zones) {
    const [x, zz] = middleOfRect(z.at);
    starts.push([x, nav.groundAt(x, zz) ?? 0, zz]);
  }
  const sites = map.zones.map((z) => siteOf(map, nav, z.name, starts));
  made.set(map, sites);
  return sites;
}
