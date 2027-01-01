/* Shows the scripted match with the real graphics and the real display. Used by tools/demo/record.mjs only. */
import '../../src/client/ui/style.css';
import type { AudioEngine } from '../../src/client/audio/engine.ts';
import { Combat } from '../../src/client/combat.ts';
import { Game } from '../../src/client/game.ts';
import type { Mouse } from '../../src/client/input/mouse.ts';
import { Flights } from '../../src/client/net/flights.ts';
import { Prediction } from '../../src/client/net/prediction.ts';
import { Renderer } from '../../src/client/render/renderer.ts';
import { TICK_MS, type Quality } from '../../src/shared/config.ts';
import { DEFAULT_LOOK } from '../../src/shared/look.ts';
import { HOME } from '../../src/shared/map.ts';
import { buttonsIn } from '../../src/shared/match.ts';
import { clonePlayer, stepPlayer } from '../../src/shared/player.ts';
import { unpackPitch, unpackYaw } from '../../src/shared/math.ts';
import { demo } from './play.ts';

// The same smoke and dust every time.
let dice = 7;
Math.random = () => (dice = (dice * 16807) % 2147483647) / 2147483647;

// The same crosshair, clock and health as in the game.
const page = new DOMParser().parseFromString(await (await fetch('/index.html')).text(), 'text/html');
document.body.append(...['hud', 'scope', 'glare'].map((id) => page.getElementById(id)!));
document.getElementById('hud')!.hidden = false;
const { Hud } = await import('../../src/client/ui/hud.ts');

const renderer = new Renderer(document.querySelector('canvas')!, (new URLSearchParams(location.search).get('quality') ?? 'high') as Quality);
const mouse = { yaw: 0, pitch: 0 } as Mouse;
const silent = new Proxy({}, { get: () => () => undefined }) as AudioEngine;
const combat = new Combat(renderer, new Hud(), silent, mouse);
const prediction = new Prediction();
const film = demo();

/** The parts of a real game that the picture is made of. */
const game = Object.assign(Object.create(Game.prototype) as Game, { prediction, seat: 0, watched: null, above: null, downAt: Infinity, flights: new Flights(), link: 'joined' as const });
const person = (name: string) => ({ name, look: DEFAULT_LOOK, connected: true });
prediction.map = HOME;

function view(): void {
  const { match, tick, seed } = film.sim;
  const { state: foe, yaw, pitch } = film.sim.players[5]!;
  const { bodies, marks, bomb, alive } = film.sim.snapshotFor(0, 0);
  const seats = Array.from({ length: 14 }, (_, i) => (i === 0 ? person('You') : i === 5 ? person('Opponent') : null));
  Object.assign(game, {
    phase: match.phase, floor: { items: [], fallen: [] }, table: { tally: [], money: [2350], shop: false }, phaseEndTick: match.phaseEndTick, tick, viewTick: tick, marks, bomb, aliveBits: alive,
    room: { map: 'depot', seed, phase: match.phase, setup: { size: 1, mode: 'classic', newYear: false }, round: { length: match.length, first: match.first, number: match.round, layout: match.layout, liveTicks: match.liveTicks, result: match.result }, score: match.score, seats },
    views: new Map(bodies.length ? [[5, { ...foe, seat: 5, yaw: unpackYaw(yaw), pitch: unpackPitch(pitch), alive: foe.hp > 0, busy: false, tick }]] : []),
  });
}

function tick(): void {
  const { phase } = film.sim.match;
  const before = clonePlayer(film.sim.players[0]!.state);
  film.step();
  const c = film.last!;
  Object.assign(mouse, { yaw: unpackYaw(c.yaw), pitch: unpackPitch(c.pitch) });
  prediction.place(clonePlayer(film.sim.players[0]!.state));
  view();
  combat.game = game;
  const shot = stepPlayer(HOME, before, buttonsIn(phase, c.buttons, before.slot), c.yaw, c.pitch, film.seed, 0);
  if (shot) combat.fired(shot);
  for (const e of film.sim.players[0]!.events.splice(0)) if (e.t !== 'noise' && !(e.t === 'shot' && e.seat === 0)) combat.event(e);
  combat.update({ ...prediction.eye(1, TICK_MS / 1000)!, turned: null }, TICK_MS, false);
}

Object.assign(window, {
  loading: renderer.want('depot', () => undefined).then(() => combat.spawned()),
  /** Goes on by one picture. The match goes on without drawing when nobody wants to see this part. */
  next: (ticks: number, show = true) => {
    for (let i = 0; i < ticks; i++) tick();
    if (show) renderer.draw();
    return film.seconds;
  },
});
