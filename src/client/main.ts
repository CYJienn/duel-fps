import './ui/style.css';
import { AudioEngine } from './audio/engine.ts';
import { Combat } from './combat.ts';
import { Game, hasSeat } from './game.ts';
import { Keyboard } from './input/keyboard.ts';
import { readLayout } from './input/keys.ts';
import { Mouse } from './input/mouse.ts';
import { Practice } from './practice/practice.ts';
import { looksIntegrated, Renderer } from './render/renderer.ts';
import { DebugOverlay } from './ui/debug.ts';
import { loadDemo } from './ui/demo.ts';
import { byId } from './ui/dom.ts';
import { Hud } from './ui/hud.ts';
import { keysControl } from './ui/keysControl.ts';
import * as screens from './ui/screens.ts';
import { PRACTICE, type BotLevel, type Quality } from '../shared/config.ts';
import {
  applyCrosshair, calmControl, crosshairControl, loadBest, loadCalm, loadName, loadOutput, loadPractice, loadQuality, loadSensitivity,
  loadVolume, nextQuality, outputControl, qualityControl, saveBest, sensitivityControl, volumeControl,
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
const display = new Hud();
const combat = new Combat(renderer, display, audio, mouse);
combat.calm = loadCalm();
const gpuHint = looksIntegrated(renderer.gpu)
  ? `The browser is using ${renderer.gpu}. If this computer also has a faster graphics chip: Windows Settings > System > Display > Graphics, set your browser to High performance, then restart it.`
  : null;

let game: Game | null = null;
/** Set instead of game while practising. */
let practice: Practice | null = null;
const choice = loadPractice();
let isBest = false;
let endPaused: (() => void) | null = null;
/** The settings or the guide are open. News from the room must not close them. */
let reading = false;
/** The guide before a duel is shown once for every invite link. */
let briefed = false;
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

void readLayout();

const controls = (allKeys = false): HTMLElement[] => [
  sensitivityControl(() => mouse.sensitivity, (v) => (mouse.sensitivity = v)),
  volumeControl(() => audio.volume, (v) => (audio.volume = v), () => audio.signal('start')),
  outputControl(audio.output, (v) => (audio.output = v)),
  qualityControl(() => renderer.quality, (v) => setQuality(v)),
  crosshairControl(),
  calmControl(() => combat.calm, (v) => (combat.calm = v)),
  keysControl(keyboard, allKeys),
];

function openSettings(back: () => void): void {
  reading = true;
  screens.settings(controls(true), () => {
    reading = false;
    back();
  });
}

const showHome = (): void => screens.home(createBattle, { practice: openPractice, guide: showGuide, settings: () => openSettings(showHome) });
const showGuide = (): void => screens.guide(keyboard.keys, showHome, openPractice);

function openPractice(): void {
  isBest = false;
  practice = new Practice(mouse, keyboard, combat, () => {
    isBest = practice!.left !== null && saveBest(choice.kind, practice!.score.points);
    audio.signal('won');
    mouse.unlock();
    refresh();
  });
  combat.practice = practice;
  combat.fresh();
  pingLabel.textContent = '';
  refresh();
}

function closePractice(): void {
  mouse.unlock();
  practice = combat.practice = null;
  keyboard.active = false;
  hud.hidden = true;
  showHome();
}

function refreshPractice(p: Practice): void {
  keyboard.active = p.phase === 'playing' && mouse.locked;
  if (!keyboard.active) keyboard.clear();
  hud.hidden = p.phase !== 'playing';
  if (loaded === null) return screens.notice('files');
  if (renderer.ready) renderer.people(PRACTICE.targets);
  if (keyboard.active) return screens.hide();
  screens.practice(p, {
    choice, best: loadBest(choice.kind), isBest, mapReady: renderer.ready, keys: keyboard.keys,
    start: () => {
      p.start(choice.kind, choice.time === 'timed');
      void mouse.lock();
      refresh();
    },
    resume: () => void mouse.lock(),
    again: openPractice, leave: closePractice, settings: controls(), hints: [gpuHint, soundHint, slowHint()],
  });
}

function join(id: string, name: string): void {
  game?.dispose();
  screens.connecting('Joining');
  briefed = false;
  game = new Game(id, name, mouse, keyboard, combat, refresh);
  combat.game = game;
  combat.fresh();
}

const leave = (): void => {
  mouse.unlock();
  game?.leave();
};

/** The first Ready of a duel shows how to play. The player is ready when that has ended. */
function ready(): void {
  const current = game!;
  const now = current.room!.players[current.seat]!.ready;
  if (now || briefed || current.bot) return current.ready(!now);
  reading = true;
  screens.briefing(keyboard.keys, () => {
    reading = false;
    briefed = true;
    current.ready(true);
    refresh();
  });
  screens.briefingNews(current);
}

const slowHint = (): string | null => pace.seconds > 5 && pace.ms > 20 && renderer.quality !== 'low'
  ? `The picture runs at about ${Math.round(1000 / pace.ms)} frames per second. A lower graphics level makes aiming easier.` : null;

/** Chooses the screen for the current state. Called whenever something changes. */
function refresh(): void {
  display.weaponKeys(keyboard.keys);
  endPaused?.();
  endPaused = null;
  if (practice) return refreshPractice(practice);
  if (!game) return;
  const { room, link } = game;
  keyboard.active = game.playing && mouse.locked;
  if (!keyboard.active) keyboard.clear();
  hud.hidden = !(link === 'joined' && room && ['freeze', 'live', 'roundEnd', 'paused'].includes(room.phase));

  const waiting = link === 'joined' && (room?.phase === 'lobby' || room?.phase === 'ended');
  if (!waiting || loaded === null) reading = false;
  if (loaded === null) return screens.notice('files');
  if (link === 'connecting' || (link === 'joined' && !room)) return screens.connecting('Joining');
  if (link === 'reconnecting') return screens.connecting('Connection lost. Reconnecting');
  if (link !== 'joined') {
    mouse.unlock();
    return screens.notice(link);
  }
  if (waiting) {
    mouse.unlock();
    if (reading) return screens.briefingNews(game);
    // After the map, while the player waits: then the guide can start at once.
    if (renderer.ready && !briefed && !game.bot) loadDemo().catch(() => undefined);
    return screens.lobby(game, ready, leave, () => openSettings(refresh), renderer.ready);
  }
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
  screens.clickToPlay(() => void mouse.lock(), leave, controls(), [gpuHint, soundHint, slowHint()], keyboard.keys);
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
  if (!game && !practice) return;
  const eye = game ? game.frame(performance.now(), ms) : practice!.frame(ms, mouse.locked);
  debug.update(game, (game ?? practice)!.prediction.state, mouse, renderer, audio.status);
  if (eye) {
    combat.update(eye, ms, debug.open);
    // Long gaps are a hidden window, not a slow computer.
    if (mouse.locked && ms < 250) {
      pace.ms += (ms - pace.ms) * Math.min(1, ms / Math.min(5000, 1000 * pace.seconds + 1));
      pace.seconds += ms / 1000;
    }
    const ping = game ? `${Math.round(game.ping)} ms` : '';
    if (pingLabel.textContent !== ping) pingLabel.textContent = ping;
  }
  if (eye || !hud.hidden) renderer.draw();
}

// Read-only view for the automated browser tests. Opened only with ?test in the address.
if (testing) Object.assign(window, { duel: { get game() { return game; }, get practice() { return practice; }, mouse, keyboard, renderer, combat, audio } });

void route();
requestAnimationFrame(frame);
