import './ui/style.css';
import { AudioEngine } from './audio/engine.ts';
import { Combat } from './combat.ts';
import { Game, hasSeat } from './game.ts';
import { Keyboard } from './input/keyboard.ts';
import { Mouse } from './input/mouse.ts';
import { looksIntegrated, Renderer } from './render/renderer.ts';
import { DebugOverlay } from './ui/debug.ts';
import { byId } from './ui/dom.ts';
import { Hud } from './ui/hud.ts';
import * as screens from './ui/screens.ts';
import type { BotLevel, Quality } from '../shared/config.ts';
import {
  applyCrosshair, calmControl, crosshairControl, loadCalm, loadName, loadOutput, loadQuality, loadSensitivity, loadVolume, nextQuality,
  outputControl, qualityControl, sensitivityControl, volumeControl,
} from './ui/settings.ts';

const testing = new URLSearchParams(location.search).has('test');
const canvas = byId<HTMLCanvasElement>('view');
const hud = byId<HTMLElement>('hud');
const pingLabel = byId<HTMLElement>('ping');

const keyboard = new Keyboard();
const mouse = new Mouse(canvas, () => refresh(), !testing);
mouse.sensitivity = loadSensitivity();
const renderer = new Renderer(canvas, loadQuality());
const debug = new DebugOverlay(renderer.gpu);
const audio = new AudioEngine();
audio.volume = loadVolume();
audio.output = loadOutput();
applyCrosshair();
const combat = new Combat(renderer, new Hud(), audio, mouse);
combat.calm = loadCalm();
const gpuHint = looksIntegrated(renderer.gpu)
  ? `The browser is using ${renderer.gpu}. If this computer also has a faster graphics chip: Windows Settings > System > Display > Graphics, set your browser to High performance, then restart it.`
  : null;

let game: Game | null = null;
let endPaused: (() => void) | null = null;
let settingsOpen = false;
let soundHint: string | null = null;
/** Average time of a frame during play, and how many seconds of play it covers. */
const pace = { ms: 0, seconds: 0 };
/** Share of the 3D files that has arrived, or null when they could not be loaded. */
let loaded: number | null = 0;

// The files load behind the menu, so they are usually there before the friend has opened the link.
renderer.load((share) => {
  // One file failed: the others may still be on their way, but the game cannot start.
  if (loaded === null) return;
  loaded = share;
  screens.showLoading(share);
}).then(() => {
  screens.showLoading(1);
  refresh();
}, (e: unknown) => {
  console.error(e);
  loaded = null;
  refresh();
});

// A duel without sound is still a duel, so this never stops anybody.
audio.load().catch((e: unknown) => {
  console.error(e);
  soundHint = 'The sounds could not be loaded. Reload the page to try again.';
  refresh();
});
// Browsers allow sound only after a click. Creating or joining a battle is one.
for (const type of ['pointerup', 'keydown'] as const) addEventListener(type, () => audio.unlock());

function setQuality(quality: Quality): void {
  if (renderer.ready) renderer.setQuality(quality);
  else renderer.quality = quality;
  Object.assign(pace, { ms: 0, seconds: 0 });
}

const controls = (): HTMLElement[] => [
  sensitivityControl(() => mouse.sensitivity, (v) => (mouse.sensitivity = v)),
  volumeControl(() => audio.volume, (v) => (audio.volume = v), () => audio.signal('start')),
  outputControl(audio.output, (v) => (audio.output = v)),
  qualityControl(() => renderer.quality, (v) => setQuality(v)),
  crosshairControl(),
  calmControl(() => combat.calm, (v) => (combat.calm = v)),
];

function openSettings(back: () => void): void {
  settingsOpen = true;
  screens.settings(controls(), () => {
    settingsOpen = false;
    back();
  });
}

const showHome = (): void => screens.home(createBattle, () => openSettings(showHome));

function join(id: string, name: string): void {
  game?.dispose();
  screens.connecting('Joining');
  game = new Game(id, name, mouse, keyboard, combat, refresh);
  combat.game = game;
  combat.spawned();
}

const leave = (): void => {
  mouse.unlock();
  game?.leave();
};

/** Chooses the screen for the current state. Called whenever something changes. */
function refresh(): void {
  endPaused?.();
  endPaused = null;
  if (!game) return;
  const { room, link } = game;
  keyboard.active = game.playing && mouse.locked;
  if (!keyboard.active) keyboard.clear();
  hud.hidden = !(link === 'joined' && room && ['freeze', 'live', 'roundEnd', 'paused'].includes(room.phase));

  if (loaded === null) return screens.notice('files');
  if (link === 'connecting' || (link === 'joined' && !room)) return screens.connecting('Joining');
  if (link === 'reconnecting') return screens.connecting('Connection lost. Reconnecting');
  if (link !== 'joined') {
    mouse.unlock();
    return screens.notice(link);
  }
  if (room!.phase === 'lobby' || room!.phase === 'ended') {
    mouse.unlock();
    // News from the room must not close the settings. The start of a match does.
    if (settingsOpen) return;
    return screens.lobby(game, leave, () => openSettings(refresh), renderer.ready);
  }
  settingsOpen = false;
  if (room!.phase === 'paused') {
    const them = game.seat === 0 ? 1 : 0;
    const current = game;
    endPaused = screens.paused(room!.players[them]?.name ?? 'Your opponent', () => {
      const hold = current.room?.holdMs[them] ?? 0;
      return Math.max(0, Math.ceil((hold - (performance.now() - current.roomAt)) / 1000));
    }, leave);
    return;
  }
  if (!renderer.ready) return screens.loading();
  if (mouse.locked) return screens.hide();
  const slowHint = pace.seconds > 5 && pace.ms > 20 && renderer.quality !== 'low'
    ? `The picture runs at about ${Math.round(1000 / pace.ms)} frames per second. A lower graphics level makes aiming easier.` : null;
  screens.clickToPlay(() => void mouse.lock(), leave, controls(), [gpuHint, soundHint, slowHint]);
}

async function createBattle(name: string, bot: BotLevel | null): Promise<string | null> {
  try {
    const r = await fetch(`/api/rooms${bot ? `?bot=${bot}` : ''}`, { method: 'POST', priority: 'high' });
    if (r.status === 429) return 'Too many battles created. Wait a minute and try again.';
    if (!r.ok) return 'The server could not create a battle. Try again.';
    const { id, path } = (await r.json()) as { id: string; path: string };
    history.pushState(null, '', path + location.search);
    join(id, name);
    return null;
  } catch {
    return 'Cannot reach the server. Check your connection.';
  }
}

async function route(): Promise<void> {
  const id = /^\/r\/([A-Za-z0-9_-]{22})$/.exec(location.pathname)?.[1];
  if (!id) return location.pathname === '/' ? showHome() : screens.notice('expired');
  // Coming back after a refresh: take the same seat without asking.
  if (hasSeat(id)) return join(id, loadName() || 'Player');
  screens.connecting('Opening the invite');
  try {
    // Looking never takes a seat, so link previews in chat apps are harmless.
    const { status } = (await (await fetch(`/api/rooms/${id}`, { priority: 'high' })).json()) as { status: 'open' | 'full' | 'expired' };
    if (status === 'open') screens.invite((name) => join(id, name));
    else screens.notice(status);
  } catch {
    screens.notice('offline');
  }
}

addEventListener('popstate', () => location.reload());
addEventListener('keydown', (e) => {
  if (e.code !== 'F3' && e.code !== 'F4') return;
  if (e.altKey) return; // Alt+F4 closes the window.
  e.preventDefault();
  if (e.code === 'F3') return debug.toggle();
  if (renderer.ready) setQuality(nextQuality(renderer.quality));
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

let lastFrame = performance.now();
function frame(now: number): void {
  requestAnimationFrame(frame);
  const ms = Math.max(0, now - lastFrame);
  lastFrame = now;
  if (!game) return;
  const eye = game.frame(performance.now(), ms);
  debug.update(game, mouse, renderer, audio.status);
  if (eye) {
    combat.update(eye, ms, debug.open);
    // Long gaps are a hidden window, not a slow computer.
    if (mouse.locked && ms < 250) {
      pace.ms += (ms - pace.ms) * Math.min(1, ms / Math.min(5000, 1000 * pace.seconds + 1));
      pace.seconds += ms / 1000;
    }
    const ping = `${Math.round(game.ping)} ms`;
    if (pingLabel.textContent !== ping) pingLabel.textContent = ping;
  }
  if (eye || !hud.hidden) renderer.draw();
}

// Read-only view for the automated browser tests. Opened only with ?test in the address.
if (testing) Object.assign(window, { duel: { get game() { return game; }, mouse, renderer, combat, audio } });

void route();
requestAnimationFrame(frame);
