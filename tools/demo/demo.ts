/* Shows the scripted match with the real graphics and the real display. Used by tools/demo/record.mjs only. */
import '../../src/client/ui/style.css';
import type { AudioEngine } from '../../src/client/audio/engine.ts';
import { Combat } from '../../src/client/combat.ts';
import type { Game } from '../../src/client/game.ts';
import type { Mouse } from '../../src/client/input/mouse.ts';
import { Prediction } from '../../src/client/net/prediction.ts';
import { Renderer } from '../../src/client/render/renderer.ts';
import { TICK_MS } from '../../src/shared/config.ts';
import { MAP } from '../../src/shared/map.ts';
import { buttonsIn } from '../../src/shared/match.ts';
import { clonePlayer, stepPlayer } from '../../src/shared/player.ts';
import { unpackPitch, unpackYaw } from '../../src/shared/math.ts';
import { demo } from './play.ts';

// The same smoke and dust every time.
let dice = 7;
Math.random = () => (dice = (dice * 16807) % 2147483647) / 2147483647;

// The same crosshair, clock and health as in the game.
const page = new DOMParser().parseFromString(await (await fetch('/index.html')).text(), 'text/html');
document.body.append(page.getElementById('hud')!);
document.getElementById('hud')!.hidden = false;
const { Hud } = await import('../../src/client/ui/hud.ts');

const renderer = new Renderer(document.querySelector('canvas')!, 'high');
const mouse = { yaw: 0, pitch: 0 } as Mouse;
const silent = new Proxy({}, { get: () => () => undefined }) as AudioEngine;
const combat = new Combat(renderer, new Hud(), silent, mouse);
const prediction = new Prediction();
const film = demo();

function view(): Partial<Game> {
  const { match, tick, players } = film.sim;
  const { state: foe, yaw, pitch } = players[1];
  return {
    prediction, seat: 0, phase: match.phase, ticksLeft: match.phaseEndTick - tick,
    room: { round: { number: match.round, liveTicks: match.liveTicks, result: match.result }, score: match.score, players: [{ name: 'You' }, { name: 'Opponent' }] } as unknown as Game['room'],
    opponentView: { ...foe, yaw: unpackYaw(yaw), pitch: unpackPitch(pitch), alive: foe.hp > 0, tick },
  };
}

function tick(): void {
  const before = clonePlayer(film.sim.players[0].state);
  const { phase } = film.sim.match;
  film.step();
  const c = film.last!;
  Object.assign(mouse, { yaw: unpackYaw(c.yaw), pitch: unpackPitch(c.pitch) });
  prediction.place(clonePlayer(film.sim.players[0].state));
  combat.game = view() as Game;
  const shot = stepPlayer(MAP, before, buttonsIn(phase, c.buttons, before.slot), c.yaw, c.pitch, film.seed, 0);
  if (shot) combat.fired(shot);
  for (const e of film.sim.players[0].events.splice(0)) if (e.t !== 'noise' && !(e.t === 'shot' && e.seat === 0)) combat.event(e);
  combat.update(prediction.eye(1, TICK_MS / 1000)!, TICK_MS, false);
}

Object.assign(window, {
  loading: renderer.load(() => undefined).then(() => combat.spawned()),
  /** Goes on by one picture. */
  next: (ticks: number) => {
    for (let i = 0; i < ticks; i++) tick();
    renderer.draw();
    return film.seconds;
  },
});
