import './ui/style.css';
import { AudioEngine } from './audio/engine.ts';
import { Combat } from './combat.ts';
import { Fitting } from './fitting.ts';
import { Game, hasSeat } from './game.ts';
import { Keyboard } from './input/keyboard.ts';
import { keyName, readLayout } from './input/keys.ts';
import { Mouse } from './input/mouse.ts';
import { isTouch, Touch } from './input/touch.ts';
import { Practice } from './practice/practice.ts';
import { looksIntegrated, Renderer } from './render/renderer.ts';
import { DebugOverlay } from './ui/debug.ts';
import { loadDemo } from './ui/demo.ts';
import { byId } from './ui/dom.ts';
import { Hud } from './ui/hud.ts';
import { keysControl } from './ui/keysControl.ts';
import * as screens from './ui/screens.ts';
import { Shop } from './ui/shop.ts';
import { ABOVE, isThrown, TEAM, type BotLevel, type Quality } from '../shared/config.ts';
import { HOME, type MapId } from '../shared/map.ts';
import type { Setup } from '../shared/protocol.ts';
import { gunOf, GOODS } from '../shared/shop.ts';
import {
  applyCrosshair, calmControl, crosshairControl, loadBest, loadCalm, loadLook, loadName, loadOutput, loadPractice, loadQuality, loadSensitivity, loadSetup,
  loadTouch, loadVolume, nextQuality, outputControl, qualityControl, saveBest, saveSetup, sensitivityControl, setBriefed, touchControl, volumeControl, wasBriefed,
} from './ui/settings.ts';

const testing = new URLSearchParams(location.search).has('test');
const canvas = byId<HTMLCanvasElement>('view');
const hud = byId<HTMLElement>('hud');
const pingLabel = byId<HTMLElement>('ping');

const keyboard = new Keyboard();
const mouse = new Mouse(canvas, () => refresh(), !testing);
mouse.sensitivity = loadSensitivity();
/** Set on a phone or a tablet, instead of the mouse. */
const touch = isTouch() ? new Touch(keyboard, mouse, () => refresh()) : null;
if (touch) touch.speed = loadTouch();
document.documentElement.classList.toggle('touch', touch !== null);
const renderer = new Renderer(canvas, loadQuality(), touch !== null);
const debug = new DebugOverlay(renderer.gpu);
const audio = new AudioEngine();
audio.volume = loadVolume();
audio.output = loadOutput();
applyCrosshair();
const display = new Hud();
display.touch = touch !== null;
display.onWatch = (step) => game?.follow(step);
display.onAbove = () => game?.toggleAbove();
display.onZoom = (by) => game?.above?.zoom(by);
if (touch) touch.onPinch = display.onZoom;
const combat = new Combat(renderer, display, audio, mouse);
combat.calm = loadCalm();
const gpuHint = !touch && looksIntegrated(renderer.gpu)
  ? `The browser is using ${renderer.gpu}. If this computer also has a faster graphics chip: Windows Settings > System > Display > Graphics, set your browser to High performance, then restart it.`
  : null;

let game: Game | null = null;
/** A spectator is looking. They need no captured mouse: their mouse presses the buttons on the screen. */
let looking = false;
/** Radians for each dot that the free mouse is dragged. */
const DRAG = 0.005;
/** The shop is open. Its mouse is free, and the match goes on behind it. */
let shopping = false;
/** The shop has closed by itself, and the browser gives the mouse back only after a key or a click. */
let handsOff = false;
/** The table of players: only while the player wants to see it. */
let tableHeld = false;
let tableShown = false;
/** Set instead of game while practising. */
let practice: Practice | null = null;
/** Set while the character page is open. */
let fitting: Fitting | null = null;
const choice = loadPractice();
let isBest = false;
let endPaused: (() => void) | null = null;
/** The settings, the guide or the character page are open. News from the room must not close them. */
let reading = false;
let soundHint: string | null = null;
/** Average time of a frame during play, and how many seconds of play it covers. */
const pace = { ms: 0, seconds: 0 };
/** The 3D files could not be loaded. */
let broken = false;

/** The mouse is captured, or two thumbs are playing. */
const captured = (): boolean => (touch ? touch.on : shopping || (game && game.room && game.team === null ? looking : mouse.locked));
const capture = (): void => {
  if (touch) touch.start();
  else if (game && game.team === null) {
    looking = true;
    refresh();
  } else void mouse.lock();
};
const release = (): void => {
  touch?.stop();
  looking = false;
  closeShop(false);
  mouse.unlock();
};

// ---- The shop

const shop = new Shop((good) => {
  if (practice) practice.take(good);
  else game?.buy(good);
  // The new gun is worth a look. Armour leaves the shop open.
  if (gunOf(good) !== null) closeShop();
}, () => closeShop());

/** Whether the shop can be open at this moment. */
const shopOpen = (): boolean => (practice ? practice.phase === 'playing' : game !== null && game.playing && game.table.shop && game.eyes === null);

function openShop(): void {
  if (shopping || !captured() || !shopOpen()) return;
  shopping = keyboard.shopping = true;
  mouse.unlock();
}

/** again: goes on playing, so the mouse is captured again. */
function closeShop(again = true): void {
  if (!keyboard.shopping) {
    // The player leaves before the mouse was captured again.
    if (!again) shopping = handsOff = false;
    return;
  }
  keyboard.shopping = false;
  shop.show(null);
  if (again && !touch) void takeMouse();
  else shopping = false;
}

/** After the shop. The match goes on, so a refusal must not bring up the page with the settings. */
async function takeMouse(): Promise<void> {
  const taken = await mouse.lock();
  if (!shopping || keyboard.shopping) return;
  handsOff = !taken;
  if (taken) shopping = false;
  refresh();
}

addEventListener('keydown', (e) => {
  if (handsOff && e.code !== 'Escape') void takeMouse();
}, true);
addEventListener('mousedown', (e) => {
  if (!handsOff) return;
  // This click is for the mouse. It is not a shot.
  e.stopPropagation();
  void takeMouse();
}, true);

function showShop(): void {
  // Between closing it and the moment when the mouse is captured again, shopping is still true.
  if (!keyboard.shopping) return;
  const has = (game ?? practice)?.prediction.state;
  if (!has || !shopOpen()) return closeShop();
  const { primary, armour, helmet, pouch } = has;
  shop.show({ money: game ? (game.money ?? 0) : null, has: { primary, armour, helmet, pouch }, close: touch ? 'Close' : `Close  ${keyName(keyboard.keys.shop)}`, touch: touch !== null });
}

// ---- The table of players

function showTable(): void {
  const show = game !== null && game.playing && tableHeld;
  if (show !== tableShown) screens.table(show ? game : null);
  tableShown = show;
  hud.classList.toggle('results', show);
  hud.classList.toggle('shopping', keyboard.shopping);
  hud.classList.toggle('handsoff', handsOff);
}

const failed = (e: unknown): void => {
  console.error(e);
  broken = true;
  refresh();
};
/** Brings in a map, and draws the page again when it is there. */
function wantMap(map: MapId): void {
  if (renderer.has(map)) return;
  renderer.want(map, screens.showLoading).then(() => {
    screens.showLoading(1);
    refresh();
  }, failed);
}

// A duel without sound is still a duel, so this never stops anybody.
audio.load().catch((e: unknown) => {
  console.error(e);
  soundHint = 'The sounds could not be loaded. Reload the page to try again.';
  refresh();
});
// Browsers allow sound only after a click. Creating or joining a battle is one.
for (const type of ['pointerup', 'keydown'] as const) addEventListener(type, () => audio.unlock());

function setQuality(quality: Quality): void {
  if (renderer.map) renderer.setQuality(quality);
  else renderer.quality = quality;
  Object.assign(pace, { ms: 0, seconds: 0 });
}

void readLayout();

const controls = (allKeys = false): HTMLElement[] => [
  touch ? touchControl(() => touch.speed, (v) => (touch.speed = v)) : sensitivityControl(() => mouse.sensitivity, (v) => (mouse.sensitivity = v)),
  volumeControl(() => audio.volume, (v) => (audio.volume = v), () => audio.signal('start')),
  outputControl(audio.output, (v) => (audio.output = v)),
  qualityControl(() => renderer.quality, (v) => setQuality(v)),
  crosshairControl(),
  calmControl(() => combat.calm, (v) => (combat.calm = v)),
  ...(touch ? [] : [keysControl(keyboard, allKeys)]),
];

function openSettings(back: () => void): void {
  reading = true;
  screens.settings(controls(true), () => {
    reading = false;
    back();
  });
}

function openCharacter(back: () => void): void {
  reading = true;
  if (!renderer.map) wantMap(HOME.id);
  fitting = new Fitting(renderer);
  screens.character(() => game?.dress(), () => {
    fitting?.close();
    fitting = null;
    reading = false;
    back();
  });
}

const showHome = (): void => screens.home(createBattle, {
  practice: openPractice, guide: showGuide, settings: () => openSettings(showHome), character: () => openCharacter(showHome),
});
const showGuide = (): void => screens.guide(keyboard.keys, showHome, openPractice);

function openPractice(): void {
  isBest = false;
  wantMap(HOME.id);
  renderer.newYear(false);
  practice = new Practice(mouse, keyboard, combat, () => {
    isBest = practice!.left !== null && saveBest(choice.kind, practice!.score.points);
    audio.signal('won');
    release();
    refresh();
  });
  combat.practice = practice;
  combat.look = loadLook();
  renderer.world.marking.show(null);
  combat.fresh();
  pingLabel.textContent = '';
  refresh();
}

function closePractice(): void {
  release();
  practice = combat.practice = null;
  keyboard.active = false;
  hud.hidden = true;
  showHome();
}

function refreshPractice(p: Practice): void {
  keyboard.active = p.phase === 'playing' && captured();
  if (!keyboard.active) keyboard.clear();
  hud.hidden = p.phase !== 'playing';
  if (broken) return screens.notice('files');
  if (keyboard.active) return screens.hide();
  screens.practice(p, {
    choice, best: loadBest(choice.kind), isBest, mapReady: renderer.has(HOME.id), keys: keyboard.keys, touch: touch !== null,
    start: () => {
      p.start(choice.kind, choice.time === 'timed');
      capture();
      refresh();
    },
    resume: capture,
    again: openPractice, leave: closePractice, settings: controls(), hints: [gpuHint, soundHint, slowHint()],
  });
}

function join(id: string, name: string): void {
  game?.dispose();
  screens.connecting('Joining');
  game = new Game(id, name, loadLook, mouse, keyboard, combat, refresh);
  game.onTable = () => {
    if (tableShown) screens.table(game);
  };
  combat.game = game;
  combat.fresh();
}

const leave = (): void => {
  release();
  game?.leave();
};

/** Shows how to play once, before the first battle. */
function brief(text: string, then: () => void): void {
  if (wasBriefed()) return then();
  reading = true;
  screens.briefing(keyboard.keys, text, () => {
    reading = false;
    setBriefed();
    then();
  });
}

const slowHint = (): string | null => pace.seconds > 5 && pace.ms > (touch ? 28 : 20) && renderer.quality !== 'low'
  ? `The picture runs at about ${Math.round(1000 / pace.ms)} frames per second. A lower graphics level makes aiming easier.` : null;

/** Chooses the screen for the current state. Called whenever something changes. */
function refresh(): void {
  display.weaponKeys(keyboard.keys);
  endPaused?.();
  endPaused = null;
  if (practice) return refreshPractice(practice);
  if (!game) return;
  const { room, link } = game;
  if (room && link === 'joined') {
    wantMap(room.map);
    renderer.newYear(room.setup.newYear);
    if (renderer.has(room.map)) game.loaded(room.map);
  }
  const mapReady = room !== null && renderer.has(room.map);
  keyboard.active = game.playing && captured() && mapReady;
  if (!keyboard.active) keyboard.clear();
  hud.hidden = !(link === 'joined' && room && ['freeze', 'live', 'roundEnd', 'paused'].includes(room.phase));

  const waiting = link === 'joined' && (room?.phase === 'lobby' || room?.phase === 'ended');
  if (!waiting || broken) {
    reading = false;
    fitting?.close();
    fitting = null;
  }
  if (broken) return screens.notice('files');
  if (link === 'connecting' || (link === 'joined' && !room)) return screens.connecting('Joining');
  if (link === 'reconnecting') return screens.connecting('Connection lost. Reconnecting');
  if (link !== 'joined') {
    release();
    return screens.notice(link);
  }
  const current = game;
  if (waiting) {
    release();
    screens.table(null);
    tableShown = false;
    if (reading) return;
    // After the map, while the player waits: then the guide can start at once.
    if (mapReady && !wasBriefed()) loadDemo().catch(() => undefined);
    // Whoever was invited has to wait for the host anyway.
    if (!game.isOwner && !wasBriefed() && mapReady) return brief('After this you see both teams.', refresh);
    return screens.lobby(game, {
      mapReady, leave, settings: () => openSettings(refresh), character: () => openCharacter(refresh),
      start: () => brief('After this the battle starts.', () => {
        current.start();
        refresh();
      }),
      guide: () => {
        reading = true;
        screens.briefing(keyboard.keys, '', () => {
          reading = false;
          setBriefed();
          refresh();
        });
      },
    });
  }
  if (room!.phase === 'paused') {
    const missing = (): number => current.room?.seats.findIndex((p, s) => s < TEAM.players && p && !p.connected && s !== current.seat) ?? -1;
    endPaused = screens.paused(room!.seats[missing()]?.name ?? 'Your opponent', () => {
      const hold = current.room?.seats[missing()]?.holdMs ?? 0;
      return Math.max(0, Math.ceil((hold - (performance.now() - current.roomAt)) / 1000));
    }, leave);
    return;
  }
  if (!mapReady) return screens.loading();
  if (captured()) return screens.hide();
  screens.clickToPlay(game, { play: capture, leave, settings: controls(), hints: [gpuHint, soundHint, slowHint()], keys: keyboard.keys, touch: touch !== null });
}

keyboard.onMap = () => combat.radar.toggle();
keyboard.onScope = (steps) => combat.turnScope(steps);
keyboard.onTable = (on) => (tableHeld = on);
keyboard.onShop = () => (shopping ? closeShop() : openShop());
keyboard.onPick = (n) => {
  const good = GOODS[n - 1];
  if (good) byId<HTMLElement>(`buy-${good}`)?.dispatchEvent(new PointerEvent('pointerdown'));
};
// While the mouse is free, Esc does not reach the game by itself.
addEventListener('keydown', (e) => {
  if (e.code !== 'Escape') return;
  if (handsOff) {
    closeShop(false);
    refresh();
  } else if (shopping) closeShop();
  else if (looking) {
    looking = false;
    refresh();
  }
});
byId<HTMLElement>('radar').addEventListener('pointerdown', () => combat.radar.toggle());

/** bots: how good the bots are that take every place. Without it the places stay empty. */
async function createBattle(name: string, setup: Setup, bots: BotLevel | null): Promise<string | null> {
  saveSetup(setup);
  try {
    const query = new URLSearchParams(Object.entries(setup).map(([k, v]) => [k, String(v)]));
    if (bots) query.set('bots', bots);
    const r = await fetch(`/api/rooms?${query}`, { method: 'POST', priority: 'high' });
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
  if (!id) {
    if (location.pathname !== '/') return screens.notice('expired');
    showHome();
    // The files load behind the menu. Which map is needed is known when a battle or practice begins.
    const { map } = loadSetup();
    if (map === 'random') renderer.preload(screens.showLoading).catch(failed);
    else wantMap(map);
    return;
  }
  // Coming back after a refresh: take the same seat without asking.
  if (hasSeat(id)) return join(id, loadName() || 'Player');
  screens.connecting('Opening the invite');
  try {
    // Looking never takes a seat, so link previews in chat apps are harmless.
    const { status, map } = (await (await fetch(`/api/rooms/${id}`, { priority: 'high' })).json()) as { status: 'open' | 'full' | 'expired'; map: MapId | null };
    if (status !== 'open') return screens.notice(status);
    if (map) wantMap(map);
    const ask = (): void => screens.invite((name) => join(id, name), { character: () => openCharacter(ask) });
    ask();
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
  if (renderer.map) setQuality(nextQuality(renderer.quality));
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
// A spectator's mouse is free. From above, dragging turns the view and the wheel changes the height.
canvas.addEventListener('pointermove', (e) => {
  if (e.buttons !== 0 && e.pointerType !== 'touch') game?.above?.turn(e.movementX * DRAG, e.movementY * DRAG);
});
addEventListener('wheel', (e) => {
  if (looking && e.deltaY !== 0) game?.above?.zoom(e.deltaY > 0 ? ABOVE.step : 1 / ABOVE.step);
}, { passive: true });

let lastFrame = performance.now();
function frame(now: number): void {
  requestAnimationFrame(frame);
  const ms = Math.max(0, now - lastFrame);
  lastFrame = now;
  if (fitting) return fitting.frame(ms);
  if (!game && !practice) return;
  mouse.over = game?.above ?? null;
  const eye = game ? game.frame(performance.now(), ms) : practice!.frame(ms, captured());
  debug.update(game, (game ?? practice)!.prediction.state, mouse, renderer, audio.status);
  if (eye && renderer.map) {
    combat.update(eye, ms, debug.open);
    const me = (game ?? practice)!.prediction.state;
    const alive = me !== null && me.hp > 0;
    keyboard.hand(alive ? me.slot : null, me?.life ?? 0);
    showShop();
    showTable();
    if (touch) touch.update({
      nade: me !== null && isThrown(me.slot), table: tableHeld,
      use: !game ? null : game.task !== 'none' ? 'bomb' : game.swap ? 'gun' : null,
      drop: game !== null && game.classic && game.bomb?.state === 'carried' && game.bomb.seat === game.seat && game.room!.setup.size > 1,
      toss: game !== null && alive && me.primary !== null, shop: shopOpen(), alive, scoped: combat.inScope,
    });
    // Long gaps are a hidden window, not a slow computer.
    if (captured() && ms < 250) {
      pace.ms += (ms - pace.ms) * Math.min(1, ms / Math.min(5000, 1000 * pace.seconds + 1));
      pace.seconds += ms / 1000;
    }
    const ping = game ? `${Math.round(game.ping)} ms` : '';
    if (pingLabel.textContent !== ping) pingLabel.textContent = ping;
  }
  if (eye || !hud.hidden) renderer.draw();
}

// Read-only view for the automated browser tests. Opened only with ?test in the address.
if (testing) Object.assign(window, { duel: { get game() { return game; }, get practice() { return practice; }, mouse, keyboard, touch, renderer, combat, audio } });

void route();
requestAnimationFrame(frame);
