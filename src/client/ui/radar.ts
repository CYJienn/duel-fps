import { onFloor } from '../../shared/bomb.ts';
import { FX, SIGHT, teamOf, TICK_RATE } from '../../shared/config.ts';
import { inside, middleOfRect, type GameMap } from '../../shared/map.ts';
import type { Eye, Game } from '../game.ts';
import { TEAM_COLOURS } from '../render/wardrobe.ts';
import { byId } from './dom.ts';

/** Dots of the drawn map for each metre. */
const DOTS = 12;
/** Metres around the map that stay empty. */
const EDGE = 2;
/** Team-mates by their place in the team. Easy to tell apart, also for the colour-blind. */
export const MATE_COLOURS = ['#6cc4f5', '#2fc79a', '#f3df4d', '#e08fc0', '#b7a0ff'] as const;
const ENEMY = '#ff4b38';
const BOMB = '#ff5a47';

/** What the maps show. In practice there is only the player. */
export type Shown = Pick<Game, 'map' | 'layout' | 'marks' | 'bomb' | 'views' | 'camera' | 'team' | 'body' | 'nameOf' | 'floor'>;
export const alone = (map: GameMap, body: Game['body']): Shown =>
  ({ map, layout: null, marks: [], bomb: null, views: new Map(), camera: 0, team: 0, body, nameOf: () => '', floor: { items: [], fallen: [] } });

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

  private bomb(game: Shown, to: (x: number, z: number) => [number, number], px: number): void {
    const { bomb } = game;
    if (!bomb || bomb.state === 'exploded') return;
    const carrier = bomb.state === 'carried' && bomb.seat !== null ? game.views.get(bomb.seat) : null;
    if (!onFloor(bomb) && !carrier && bomb.state !== 'defused') return;
    const [x, y] = this.keep(to(carrier?.x ?? bomb.x, carrier?.z ?? bomb.z), this.canvas.width, this.canvas.height, 8 * px);
    const { g } = this;
    const pulse = bomb.state === 'planted' ? 1 + 0.25 * Math.sin(performance.now() / 130) : 1;
    g.fillStyle = bomb.state === 'defused' ? '#7fc58a' : BOMB;
    g.strokeStyle = '#000b';
    g.lineWidth = 1.5 * px;
    const [bw, bh] = [11 * px * pulse, 8 * px * pulse];
    const up = carrier ? 10 * px : 0;
    g.fillRect(x - bw / 2, y - bh / 2 - up, bw, bh);
    g.strokeRect(x - bw / 2, y - bh / 2 - up, bw, bh);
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
