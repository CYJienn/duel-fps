import { onFloor } from '../../shared/bomb.ts';
import { FLASHBANG, FX, SIGHT, teamOf, TICK_RATE } from '../../shared/config.ts';
import { inside, middleOfRect, type GameMap } from '../../shared/map.ts';
import type { Eye, Game } from '../game.ts';
import type { Flights } from '../net/flights.ts';
import { TEAM_COLOURS } from '../render/wardrobe.ts';
import { byId } from './dom.ts';
import { BOMB_SHAPE } from './icons.ts';

/** Dots of the drawn map for each metre. */
const DOTS = 12;
/** Metres around the map that stay empty. */
const EDGE = 2;
/** Team-mates by their place in the team. Easy to tell apart, also for the colour-blind. */
export const MATE_COLOURS = ['#6cc4f5', '#2fc79a', '#f3df4d', '#e08fc0', '#b7a0ff'] as const;
const ENEMY = '#ff4b38';
const BOMB = '#ff5a47';

/** What the maps show. In practice there is only the player. */
export type Shown = Pick<Game, 'map' | 'layout' | 'marks' | 'bomb' | 'views' | 'camera' | 'team' | 'body' | 'nameOf' | 'floor' | 'flights'>;
export const alone = (map: GameMap, body: Game['body'], flights: Flights): Shown =>
  ({ map, flights, layout: null, marks: [], bomb: null, views: new Map(), camera: 0, team: 0, body, nameOf: () => '', floor: { items: [], fallen: [] } });

/** Something that was heard or that went off, and where. */
export interface Sign {
  kind: 'step' | 'shot' | 'blast' | 'flash';
  seat: number;
  x: number;
  z: number;
}
const LIFE = { step: FX.signMs.step, shot: FX.signMs.shot, blast: FX.signMs.burst, flash: FX.signMs.burst } as const;

/** Small pictures, about 20 dots wide, with their middle at 0. */
const PICTURE = {
  // Two soles, one ahead of the other.
  step: new Path2D('M-5.6 6.9a2 2 0 0 0 4 0l.1-1.700h-4.200ZM-5.800 4.100h4.400c.5-2.800 1-4.500.7-6.500-.3-2-1.500-3-2.700-3-1.700 0-3 1.600-3 4.100 0 1.900.4 3.300.6 5.400ZM1.600.9a2 2 0 0 0 4 0l.1-1.700H1.500ZM1.400-1.900h4.400c.2-2.100.6-3.500.6-5.400 0-2.500-1.300-4.100-3-4.100-1.200 0-2.400 1-2.700 3-.3 2 .2 3.700.7 6.500Z'),
  // A rifle, pointing right.
  shot: new Path2D('M-10-2.200-4.600-3H2.400V-4.200H4V-3H10.500V-1.300H4.400V.2H.9C1.100 2 1.800 3.400 2.800 4.700L.1 5.700C-1.200 4-1.900 2.200-2 .2H-3.600L-4.500 4H-6.800L-6 .3-9.800 2.200Z'),
  // A ball with its lever.
  grenade: new Path2D('M-1.800-7.800H4.200L6.800-2.600 5.200-1.900 3-5.900H2.100V-4.300A6 6 0 1 1-2.100-4.300V-5.900H-1.800Z'),
  // A tube with two caps.
  flash: new Path2D('M-1.600-9H3.600L5.800-3.800 4.300-3.200 2.700-7H1.900V-5.600H3.400V-3.700H2.900V5.600H3.600V7.700H-3.600V5.600H-2.900V-3.700H-3.400V-5.600H-1.600Z'),
  bomb: new Path2D(BOMB_SHAPE),
  burst: new Path2D('M0-10 2.200-4.400 7.600-6.700 5.200-1.500 10.500.8 5 2.600 6.200 8.400 1.500 5-1.800 10-2.900 4.500-8.700 5.800-5.400 1.200-10-2.200-4.300-2.600-5.600-8.200-1.500-4.400Z'),
} as const;

/** The walls and zones of a map, drawn once from the same solids that stop the players. */
function drawMap(map: GameMap): HTMLCanvasElement {
  const [west, north, east, south] = map.bounds;
  const c = document.createElement('canvas');
  [c.width, c.height] = [(east - west + 2 * EDGE) * DOTS, (south - north + 2 * EDGE) * DOTS];
  const g = c.getContext('2d')!;
  g.scale(DOTS, DOTS);
  g.translate(EDGE - west, EDGE - north);
  const box = (min: readonly number[], max: readonly number[], colour: string): void => {
    g.fillStyle = colour;
    g.fillRect(min[0]!, min[2]!, max[0]! - min[0]!, max[2]! - min[2]!);
  };
  for (const s of map.solids) if (s.max[1] <= 0.05) box(s.min, s.max, '#39424a');
  for (const { at } of map.zones) {
    g.fillStyle = '#e8b04b3d';
    g.strokeStyle = '#e8b04bb0';
    g.lineWidth = 0.18;
    g.fillRect(at[0], at[1], at[2] - at[0], at[3] - at[1]);
    g.strokeRect(at[0], at[1], at[2] - at[0], at[3] - at[1]);
  }
  // From low to high, so that walls lie over crates and platforms.
  for (const s of [...map.solids].sort((a, b) => a.max[1] - b.max[1])) {
    if (s.max[1] <= 0.05 || s.min[1] > 1.2) continue;
    box(s.min, s.max, s.ramp ? '#4d5861' : s.max[1] > 1.5 ? '#a9b4bc' : s.max[1] > 0.95 ? '#77838c' : '#56616a');
  }
  return c;
}

/** The small map at the top right, and the large one in the middle of the screen. */
export class Radar {
  big = false;
  private readonly canvas = byId<HTMLCanvasElement>('radar');
  private readonly g = this.canvas.getContext('2d')!;
  private readonly pictures = new Map<string, HTMLCanvasElement>();
  private wait = 0;
  private signs: (Sign & { at: number })[] = [];

  /** Of every player only the last sign of each kind is shown. */
  heard(s: Sign): void {
    if (s.kind === 'step' || s.kind === 'shot') this.signs = this.signs.filter((o) => o.seat !== s.seat || o.kind !== s.kind);
    this.signs.push({ ...s, at: performance.now() });
    if (this.signs.length > 40) this.signs.shift();
  }

  /** A new round. */
  quiet(): void {
    this.signs = [];
  }

  toggle(on = !this.big): void {
    this.big = on;
    this.canvas.classList.toggle('big', on);
    this.wait = 0;
  }

  /** eye and yaw belong to the camera. It is drawn at most 40 times a second. */
  update(game: Shown, eye: Eye, yaw: number, seconds: number): void {
    this.wait -= seconds;
    if (this.wait > 0) return;
    this.wait = 1 / 40;
    const { map } = game;
    let picture = this.pictures.get(map.id);
    if (!picture) this.pictures.set(map.id, (picture = drawMap(map)));
    const { canvas, g, big } = this;
    const sharp = Math.min(devicePixelRatio, 2);
    const [w, h] = [Math.round(canvas.clientWidth * sharp), Math.round(canvas.clientHeight * sharp)];
    if (w === 0 || h === 0) return;
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    const [west, north, east, south] = map.bounds;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, w, h);
    // One metre in dots. The small map turns with the view, the large one does not.
    const scale = big ? Math.min(w / (east - west + 2 * EDGE), h / (south - north + 2 * EDGE)) : w / FX.radarM;
    const turn = big ? 0 : yaw;
    const [cx, cz] = big ? [(west + east) / 2, (north + south) / 2] : [eye.x, eye.z];
    // A little below the middle: what lies ahead matters more.
    const [ox, oy] = [w / 2, big ? h / 2 : h * 0.58];
    const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
    const to = (x: number, z: number): [number, number] => {
      const [dx, dz] = [(x - cx) * scale, (z - cz) * scale];
      return [ox + dx * cos - dz * sin, oy + dx * sin + dz * cos];
    };
    g.save();
    g.translate(ox, oy);
    g.rotate(turn);
    g.scale(scale, scale);
    g.drawImage(picture, west - EDGE - cx, north - EDGE - cz, picture.width / DOTS, picture.height / DOTS);
    g.restore();

    const px = sharp * (big ? 1.35 : 1);
    this.letters(game, to, px);
    this.fallen(game, to, px);
    this.marks(game, to, px);
    this.thrown(game, to, px, w, h);
    this.heardNow(game, to, px, w, h);
    this.bomb(game, to, px);
    const mine = game.camera;
    for (const v of game.views.values()) {
      if (v.seat === mine || !v.alive || (game.team !== null && teamOf(v.seat) !== game.team)) continue;
      const colour = game.team === null ? TEAM_COLOURS[teamOf(v.seat)!]! : MATE_COLOURS[v.seat % MATE_COLOURS.length]!;
      const [x, y] = this.keep(to(v.x, v.z), w, h, 7 * px);
      this.arrow(x, y, turn - v.yaw, 7 * px, colour);
      if (big) this.text(game.nameOf(v.seat), x, y - 14 * px, 11 * px, colour);
    }
    const [x, y] = to(eye.x, eye.z);
    if (game.body && game.body.hp > 0) this.view(x, y, turn - yaw, scale);
    this.arrow(x, y, turn - yaw, 8.5 * px, '#ffffff');
  }

  private letters({ map, layout }: Shown, to: (x: number, z: number) => [number, number], px: number): void {
    if (this.big) for (const { name, at } of map.places) {
      if (map.zones.some((z) => z.name === name)) continue;
      const middle = middleOfRect(at);
      // A square with a zone in the middle has its name below the zone, not under the letter.
      const zone = map.zones.find((z) => inside(z.at, ...middle));
      if (zone) middle[1] = zone.at[3] + 1.8;
      const [x, y] = to(...middle);
      this.text(name, x, y, 11 * px, '#d5dce1b0');
    }
    for (const { name, at } of map.zones) {
      const [x, y] = to(...middleOfRect(at));
      const closed = name === layout?.closed;
      this.text(name, x, y, (this.big ? 26 : 19) * px, closed ? '#ff7461' : '#ffd68a');
      if (closed) this.cross(x, y, 11 * px, '#ff7461aa');
    }
  }

  /** A cross where somebody of either team has fallen in this round. */
  private fallen({ floor, team }: Shown, to: (x: number, z: number) => [number, number], px: number): void {
    for (const { seat, x, z } of floor.fallen) {
      const [cx, cy] = to(x, z);
      const colour = team === null ? TEAM_COLOURS[teamOf(seat)!]! : teamOf(seat) === team ? MATE_COLOURS[seat % MATE_COLOURS.length]! : ENEMY;
      this.cross(cx, cy, 6 * px, '#000c');
      this.cross(cx, cy, 4.6 * px, colour);
    }
  }

  /** Enemies: full while somebody in the team sees them, hollow and fading where they were last seen. */
  private marks({ marks }: Shown, to: (x: number, z: number) => [number, number], px: number): void {
    const { g } = this;
    for (const m of marks) {
      const [x, y] = to(m.x, m.z);
      const r = 6 * px;
      g.globalAlpha = m.seen ? 1 : Math.max(0.15, 1 - (m.age / TICK_RATE) * (1000 / SIGHT.markMs));
      g.beginPath();
      g.moveTo(x, y - r);
      g.lineTo(x + r, y);
      g.lineTo(x, y + r);
      g.lineTo(x - r, y);
      g.closePath();
      g.lineWidth = 2 * px;
      g.strokeStyle = m.seen ? '#1a0503' : ENEMY;
      g.fillStyle = ENEMY;
      g.stroke();
      if (m.seen) g.fill();
      g.globalAlpha = 1;
    }
  }

  /** A small picture with a dark edge. */
  private draw(what: Path2D, x: number, y: number, size: number, colour: string, strength = 1): void {
    const { g } = this;
    g.save();
    g.globalAlpha = strength;
    g.translate(x, y);
    g.scale(size / 20, size / 20);
    g.lineJoin = 'round';
    g.lineWidth = 4.5;
    g.strokeStyle = '#0b0f12e6';
    g.stroke(what);
    g.fillStyle = colour;
    g.fill(what);
    g.restore();
  }

  private colourOf({ team }: Shown, seat: number): string {
    return team === null ? TEAM_COLOURS[teamOf(seat)!]! : teamOf(seat) === team ? '#ffffff' : ENEMY;
  }

  /** Grenades on their way. */
  private thrown(game: Shown, to: (x: number, z: number) => [number, number], px: number, w: number, h: number): void {
    for (const { seat, f } of game.flights.list) {
      const [x, y] = this.keep(to(f.x, f.z), w, h, 8 * px);
      this.draw(f.slot === FLASHBANG ? PICTURE.flash : PICTURE.grenade, x, y, 17 * px, this.colourOf(game, seat));
    }
  }

  /** Steps, shots and explosions, fading. Beside an enemy who is seen the sign goes with them. */
  private heardNow(game: Shown, to: (x: number, z: number) => [number, number], px: number, w: number, h: number): void {
    const now = performance.now();
    this.signs = this.signs.filter((s) => now - s.at < LIFE[s.kind]);
    for (const s of this.signs) {
      const age = (now - s.at) / LIFE[s.kind];
      const strength = Math.min(1, (1 - age) * 2);
      const colour = this.colourOf(game, s.seat);
      if (s.kind === 'blast' || s.kind === 'flash') {
        const [x, y] = to(s.x, s.z);
        const grow = 0.6 + 0.4 * Math.min(1, age * 9);
        this.draw(PICTURE.burst, x, y, 27 * px * grow, s.kind === 'flash' ? '#ffffff' : '#ff9d3b', strength);
        this.draw(s.kind === 'flash' ? PICTURE.flash : PICTURE.grenade, x, y, 12 * px * grow, s.kind === 'flash' ? '#5b6b76' : '#5a1c08', strength);
        continue;
      }
      const seen = game.marks.find((m) => m.seat === s.seat && m.seen);
      const body = game.team === null ? game.views.get(s.seat) : undefined;
      let [x, y] = this.keep(to(seen?.x ?? body?.x ?? s.x, seen?.z ?? body?.z ?? s.z), w, h, 10 * px);
      // Above the mark of the enemy, and shots above steps.
      if (seen || body) y -= 15 * px;
      else if (s.kind === 'shot' && this.signs.some((o) => o.kind === 'step' && o.seat === s.seat)) y -= 13 * px;
      if ((seen || body) && s.kind === 'step' && this.signs.some((o) => o.kind === 'shot' && o.seat === s.seat)) x += 17 * px;
      this.draw(PICTURE[s.kind], x, y, (s.kind === 'shot' ? 21 : 17) * px, colour, strength);
    }
  }

  /** The attackers see where their bomb is. Once it is planted it blinks for everybody. */
  private bomb(game: Shown, to: (x: number, z: number) => [number, number], px: number): void {
    const { bomb } = game;
    if (!bomb || bomb.state === 'exploded') return;
    const carried = bomb.state === 'carried';
    const carrier = !carried || bomb.seat === null ? null : bomb.seat === game.camera ? game.body : game.views.get(bomb.seat);
    if (!onFloor(bomb) && !carrier && bomb.state !== 'defused') return;
    const { g, canvas } = this;
    const planted = bomb.state === 'planted';
    const r = (planted ? 13 : 10) * px;
    const at = to(carrier?.x ?? bomb.x, carrier?.z ?? bomb.z);
    // Beside whoever carries it, so that both can be seen.
    if (carrier) at[1] -= 16 * px;
    const [x, y] = this.keep(at, canvas.width, canvas.height, r + 2 * px);
    const now = performance.now() / FX.bombBlinkMs;
    const on = !planted || Math.floor(now) % 2 === 0;
    if (planted) {
      // A ring that runs outwards, twice for every blink.
      const out = (now % 2) / 2;
      g.globalAlpha = 1 - out;
      g.beginPath();
      g.arc(x, y, r * (1 + out), 0, 7);
      g.lineWidth = 2.5 * px;
      g.strokeStyle = BOMB;
      g.stroke();
      g.globalAlpha = 1;
    }
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fillStyle = bomb.state === 'defused' ? '#3f8a4e' : on ? '#e02a17' : '#2a0906';
    g.fill();
    g.lineWidth = 1.6 * px;
    g.strokeStyle = on ? '#fff' : BOMB;
    g.stroke();
    g.save();
    g.translate(x - 0.8 * px * (r / (10 * px)), y + 1.6 * px * (r / (10 * px)));
    g.scale(r / 15.5, r / 15.5);
    g.fillStyle = on ? '#fff' : BOMB;
    g.fill(PICTURE.bomb);
    g.restore();
  }

  /** What our own view covers. */
  private view(x: number, y: number, angle: number, scale: number): void {
    const { g } = this;
    const r = 9 * scale;
    const light = g.createRadialGradient(x, y, 0, x, y, r);
    light.addColorStop(0, '#ffffff38');
    light.addColorStop(1, '#ffffff00');
    g.fillStyle = light;
    g.beginPath();
    g.moveTo(x, y);
    g.arc(x, y, r, angle - Math.PI / 2 - 0.92, angle - Math.PI / 2 + 0.92);
    g.fill();
  }

  /** Points up at angle 0. */
  private arrow(x: number, y: number, angle: number, r: number, colour: string): void {
    const { g } = this;
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    g.beginPath();
    g.moveTo(0, -r);
    g.lineTo(r * 0.72, r * 0.75);
    g.lineTo(0, r * 0.38);
    g.lineTo(-r * 0.72, r * 0.75);
    g.closePath();
    g.lineWidth = r * 0.34;
    g.strokeStyle = '#000c';
    g.stroke();
    g.fillStyle = colour;
    g.fill();
    g.restore();
  }

  private cross(x: number, y: number, r: number, colour: string): void {
    const { g } = this;
    g.strokeStyle = colour;
    g.lineWidth = r * 0.4;
    g.beginPath();
    g.moveTo(x - r, y - r);
    g.lineTo(x + r, y + r);
    g.moveTo(x + r, y - r);
    g.lineTo(x - r, y + r);
    g.stroke();
  }

  private text(what: string, x: number, y: number, size: number, colour: string): void {
    const { g } = this;
    g.font = `700 ${size}px system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = size * 0.22;
    g.strokeStyle = '#000a';
    g.lineJoin = 'round';
    g.strokeText(what, x, y);
    g.fillStyle = colour;
    g.fillText(what, x, y);
  }

  /** Team-mates outside the small map wait at its edge, in the right direction. */
  private keep([x, y]: [number, number], w: number, h: number, edge: number): [number, number] {
    return [Math.min(w - edge, Math.max(edge, x)), Math.min(h - edge, Math.max(edge, y))];
  }
}
