// Every tuning value lives here. Units: metres, seconds, radians unless the name says otherwise.

export const PROTOCOL_VERSION = 7;

export const TICK_RATE = 60;
export const DT = 1 / TICK_RATE;
export const TICK_MS = 1000 / TICK_RATE;

export const NET = {
  commandsPerPacket: 2,
  ticksPerSnapshot: 2,
  /** Server timer period. Steps come from an accumulator, never one per callback. */
  loopIntervalMs: 8,
  maxCatchUpSteps: 10,

  interpMinMs: 66,
  interpMaxMs: 100,
  extrapolateMs: 100,

  /** Corrections above this are counted; every correction is eased out. */
  correctionCountM: 0.02,
  correctionSnapM: 1,
  correctionEaseMs: 100,
  /** Stop predicting when this many commands are unconfirmed (2 s). */
  maxPendingCommands: 120,

  queueTarget: 2,
  /** Commands that may wait on top of the ticks a player has saved up. Anything older is dropped. */
  queueMax: 8,
  /** Ticks saved while a player's commands were late, so a pause up to 267 ms loses no shots. */
  commandBudgetMax: 16,
  /** After this many ticks without commands the server lets the player fall and stop. */
  starvedTicksBeforeIdle: 15,

  /** A shot is judged against where the target was on the shooter's screen, up to this far back. */
  rewindMaxMs: 400,
  historyTicks: 60,

  maxMessageBytes: 256,
  messagesPerSecond: 40,
  messageBurst: 90,
  maxSocketsPerRoom: 8,
} as const;

export const ROOM = {
  seatHoldMs: 30_000,
  expiryMs: 60 * 60_000,
  maxNameLength: 16,
} as const;

export const MOVE = {
  /** Speeds with the rifle. Other weapons scale all three by their own run speed. */
  runSpeed: 5.46,
  /** Silent, and a little faster than crouching. */
  walkSpeed: 2.3,
  crouchSpeed: 1.85,
  friction: 5.2,
  accel: 5.5,
  stopSpeed: 2.03,
  /** Slow stances accelerate as if aiming for this speed; otherwise friction wins and crouching crawls at 0.7 m/s. */
  accelFloorSpeed: 2.84,
  airAccel: 12,
  airWishCap: 0.76,
  gravity: 20.3,
  jumpSpeed: 7.5,
} as const;

export const BODY = {
  radius: 0.4,
  standHeight: 1.83,
  crouchHeight: 1.37,
  standEye: 1.63,
  crouchEye: 1.17,
  stepHeight: 0.46,
  /** Ticks to go from standing to fully crouched. */
  crouchTicks: 9,
  /** The head follows the view up and down: by this share of the angle, about a point this high, standing and crouched. */
  headTilt: { up: 0.33, down: 0.42, pivot: [1.14, 0.69] },
} as const;

export const VIEW = {
  fovVertical: 73.7,
  near: 0.05,
  far: 100,
  maxPitch: (89 * Math.PI) / 180,
  /** Degrees per mouse count at sensitivity 1. */
  degreesPerCount: 0.022,
  defaultSensitivity: 2,
} as const;

/** Cones are in milliradians and are totals, not additions. */
export interface WeaponSpec {
  name: string;
  damage: number;
  /** Share of the damage that gets through armour. */
  armourRatio: number;
  /** Damage kept for every 12.7 m of distance. */
  rangeKeep: number;
  rpm: number;
  auto: boolean;
  magazine: number;
  spare: number;
  reloadSeconds: number;
  deploySeconds: number;
  runSpeed: number;
  cone: { crouch: number; stand: number; run: number; jump: number };
  /** Added to the cone by every shot, falling to 10% after coneRecovery seconds. */
  conePerShot: number;
  coneRecovery: number;
  coneLanding: number;
  /** Speed left right after hitting somebody with this weapon. */
  tagSpeed: number;
  /** Aiming with the right mouse button: how much closer everything looks, and what is left of the cone and the speed. */
  aim: { zoom: number; cone: number; speed: number } | null;
}

export type Slot = 0 | 1 | 2;
export const KNIFE = 2;
/** The weapons that need ammunition. */
export type GunSlot = 0 | 1;
export const isGun = (slot: Slot): slot is GunSlot => slot !== KNIFE;

export const WEAPONS: readonly [WeaponSpec, WeaponSpec, WeaponSpec] = [
  {
    name: 'Rifle', damage: 35, armourRatio: 0.75, rangeKeep: 0.98, rpm: 620, auto: true,
    magazine: 30, spare: 90, reloadSeconds: 2.5, deploySeconds: 0.7, runSpeed: 5.46,
    cone: { crouch: 4.5, stand: 6, run: 160, jump: 140 },
    conePerShot: 7, coneRecovery: 0.36, coneLanding: 40, tagSpeed: 0.45,
    // Fast enough that feet can still be heard: walking stays the only silent way to move.
    aim: { zoom: 1.7, cone: 0.6, speed: 0.65 },
  },
  {
    name: 'Pistol', damage: 32, armourRatio: 0.52, rangeKeep: 0.9, rpm: 380, auto: false,
    magazine: 13, spare: 39, reloadSeconds: 2.1, deploySeconds: 0.45, runSpeed: 6.1,
    cone: { crouch: 5, stand: 6.5, run: 20, jump: 100 },
    conePerShot: 40, coneRecovery: 0.3, coneLanding: 20, tagSpeed: 0.55,
    aim: { zoom: 1.3, cone: 0.7, speed: 0.8 },
  },
  {
    // One slice kills, wherever it lands. rpm is the time between two slices.
    name: 'Knife', damage: 200, armourRatio: 1, rangeKeep: 1, rpm: 120, auto: true,
    magazine: 0, spare: 0, reloadSeconds: 0, deploySeconds: 0.45, runSpeed: 6.35,
    cone: { crouch: 0, stand: 0, run: 0, jump: 0 },
    conePerShot: 0, coneRecovery: 0.3, coneLanding: 0, tagSpeed: 0.55,
    aim: null,
  },
];
/** From the eye to the body of the other player. */
export const KNIFE_REACH_M = 1.7;

export const COMBAT = {
  hp: 100,
  armour: 100,
  /** Armour lost for each point of damage it absorbs. */
  armourWear: 0.5,
  bodyPart: { head: 4, chest: 1, stomach: 1.25, legs: 0.75 },
  rangeStepM: 12.7,
  bulletRangeM: 100,
  /** A slice also reaches this far beside the crosshair. */
  knifeWidthM: 0.2,
  /** Steps from the hip to the eye. */
  aimTicks: 11,
  /** A right click no longer than this keeps the gun at the eye. A longer one aims only while it is held. */
  aimClickTicks: 14,
  /** Below this share of run speed a moving player shoots as if standing still. */
  accurateSpeed: 0.34,
  /** After firing stops the spray position falls by this share per tick, and by at least recoilMinStep shots. */
  recoilDecay: 0.2,
  recoilMinStep: 0.25,
  /** Speed regained per tick after being hit, in thousandths. 550 lost takes 0.5 s. */
  tagRecovery: 18,
  /** Upward aim kick when hit, in degrees. */
  flinch: { bare: 1.7, armoured: 0.5 },
  flinchKeep: 0.86,
} as const;

export const MATCH = {
  roundsToWin: 7,
  /** Players stand still at the start of a round, and again after a pause. */
  freezeMs: 3000,
  roundMs: 60_000,
  resultMs: 3000,
  /** After this long both players see where the other one is. */
  revealAfterMs: 45_000,
  /** Pistol only, without helmets. */
  pistolRounds: [1, 7] as readonly number[],
  /** After this many replays in a row without any input the match ends, so the server can stop. */
  idleReplays: 3,
} as const;

export const BOT_LEVELS = ['easy', 'medium', 'hard', 'expert'] as const;
export type BotLevel = (typeof BOT_LEVELS)[number];
export const isBotLevel = (v: unknown): v is BotLevel => BOT_LEVELS.includes(v as BotLevel);

/** How well a bot plays. It has the same body, guns, recoil and spread as a player at every level. */
export interface BotSpec {
  name: string;
  /** From something coming into view, or a sound, to reacting to it. */
  reactionMs: number;
  /** How old its picture of a moving target is. It guesses the rest from the speed it saw. */
  trackMs: number;
  /** Size of the slow wandering of its aim. */
  aimErrorDeg: number;
  /** Share of a sudden turn by which it misses at first, and how long it takes to correct that. */
  flickError: number;
  settleMs: number;
  /** Share of the remaining turn done in each step, and the fastest turn. */
  turnGain: number;
  turnDegPerS: number;
  /** How often it goes for the head instead of the chest. */
  headShare: number;
  /** Share of the climbing recoil that it pulls down again. */
  recoilControl: number;
  /** It waits with the first shot until the bullet cone at the target is smaller than this. */
  patienceM: number;
  /** It shoots when its aim has come this close to where it wants it. Beginners shoot too early. */
  triggerM: number;
  /** Rifle shots in one go: up to 7 m, up to 15 m, further. */
  burst: readonly [number, number, number];
  pauseMs: readonly [number, number];
  /** Time between two clicks with the pistol. */
  clickMs: number;
  /** How often it steps aside between bursts, and whether it stops with the opposite key. */
  strafe: number;
  counterStrafe: boolean;
  crouch: number;
  /** Share of quiet noises that it notices, and how far off its guess is for each metre of distance. */
  hearing: number;
  hearError: number;
  /** How long it stays interested in where the player was. */
  memoryMs: number;
  /** How often it goes after the player at once instead of waiting for them. */
  push: number;
  /** How often it walks silently for the last metres. */
  sneak: number;
  /** Takes cover to reload, takes out the pistol when the rifle is empty, and waits out the clock when ahead. */
  clever: boolean;
}

export const BOT: Readonly<Record<BotLevel, BotSpec>> = {
  easy: {
    name: 'Easy bot', reactionMs: 620, trackMs: 240, aimErrorDeg: 2.5, flickError: 0.2, settleMs: 480, turnGain: 0.08, turnDegPerS: 220,
    headShare: 0, recoilControl: 0.3, patienceM: 0.8, triggerM: 0.85, burst: [6, 4, 3], pauseMs: [450, 900], clickMs: 310,
    strafe: 0.15, counterStrafe: false, crouch: 0.05, hearing: 0.35, hearError: 0.35, memoryMs: 5000, push: 0.5, sneak: 0, clever: false,
  },
  medium: {
    name: 'Medium bot', reactionMs: 430, trackMs: 170, aimErrorDeg: 1.35, flickError: 0.13, settleMs: 340, turnGain: 0.11, turnDegPerS: 320,
    headShare: 0.12, recoilControl: 0.6, patienceM: 0.45, triggerM: 0.45, burst: [10, 5, 3], pauseMs: [300, 600], clickMs: 245,
    strafe: 0.5, counterStrafe: false, crouch: 0.15, hearing: 0.75, hearError: 0.2, memoryMs: 8000, push: 0.6, sneak: 0.15, clever: false,
  },
  hard: {
    name: 'Hard bot', reactionMs: 290, trackMs: 110, aimErrorDeg: 0.75, flickError: 0.08, settleMs: 220, turnGain: 0.17, turnDegPerS: 520,
    headShare: 0.35, recoilControl: 0.82, patienceM: 0.3, triggerM: 0.25, burst: [14, 6, 3], pauseMs: [200, 400], clickMs: 215,
    strafe: 0.8, counterStrafe: true, crouch: 0.25, hearing: 1, hearError: 0.11, memoryMs: 12_000, push: 0.55, sneak: 0.35, clever: true,
  },
  expert: {
    name: 'Expert bot', reactionMs: 200, trackMs: 70, aimErrorDeg: 0.42, flickError: 0.05, settleMs: 140, turnGain: 0.25, turnDegPerS: 760,
    headShare: 0.65, recoilControl: 0.94, patienceM: 0.24, triggerM: 0.2, burst: [18, 7, 3], pauseMs: [130, 280], clickMs: 175,
    strafe: 0.95, counterStrafe: true, crouch: 0.3, hearing: 1, hearError: 0.06, memoryMs: 16_000, push: 0.5, sneak: 0.5, clever: true,
  },
};

/** The same for every level. */
export const BOT_BODY = {
  /** What it can see at once, as wide as a player's screen. */
  viewDeg: 104,
  /** Somebody who was out of view this long has to be noticed again. */
  loseMs: 180,
  /** It reloads in peace below this share of a magazine. */
  reloadShare: 0.5,
  /** Quiet time before it reloads or takes out the rifle again. */
  calmMs: 1200,
  /** How long it watches a corner. */
  holdMs: [1200, 3800],
  /** After the positions are shown, it looks at them this often. */
  revealMs: 700,
} as const;

export const SOUND = {
  /** Distance between two footsteps, about 0.32 s at a run. */
  strideM: 1.75,
  /** Below this share of run speed feet make no sound. Walking is 0.42, crouching 0.34. */
  loudShare: 0.62,
  /** Falling slower than this is silent, in m/s. */
  landSpeed: 3,
  /** Furthest away each noise can be heard. Shots are heard everywhere. */
  range: { step: 24, jump: 14, land: 26, reload: 16, deploy: 10, slice: 12 },
  /** Share of the range that is left behind a wall. */
  wallRangeShare: 0.75,
  /** Height of a player's noises above the feet, and how far beside them we listen for a gap in a wall. */
  sourceHeight: 1.2,
  sourceHalfWidth: 0.6,
  wallChecksPerSecond: 10,
  wallLowpassHz: 900,
  wallLossDb: 7.5,
  wallEaseSeconds: 0.06,
  /** Air swallows high tones with distance. */
  airLowpassHz: { near: 20_000, far: 3500, perM: 1 / 14 },
  /** Distance at which each layer of a shot, or another noise, has half its volume. */
  halfAtM: { crack: 11, body: 14, noise: 7, impact: 7 },
  /** The echo of a shot is quiet up close and takes over far away. */
  tailNear: 0.3,
  tailFullAtM: 26,
  /** One room echo for everything. */
  roomSeconds: 0.9,
  /** Volume of each kind, 0 to 1, for the player's own sounds and for the opponent's. */
  level: {
    own: { crack: 0.5, body: 0.72, mech: 0.28, tail: 0.2, step: 0.2, jump: 0.14, land: 0.26, reload: 0.22, deploy: 0.2, shell: 0.1, slice: 0.4 },
    other: { crack: 0.9, body: 1, tail: 0.36, step: 0.95, jump: 0.5, land: 1, reload: 0.7, deploy: 0.55, slice: 0.9 },
    impact: 0.9, hit: 0.6, kill: 0.4, hurt: 0.5, signal: 0.22,
  },
  /** Share of each sound that also goes into the room echo. */
  send: { own: 0.16, shot: 0.32, noise: 0.1 },
  /** Every repeat is played at a slightly different speed. */
  pitchSpread: 0.03,
  /** More positioned sounds than this at once push out the oldest. */
  maxVoices: 20,
  defaultVolume: 0.7,
} as const;

/** When each part of a reload is heard, as a share of its time. Matches the hands in viewmodel.ts. */
export const RELOAD_SOUNDS: readonly [readonly (readonly [number, string])[], readonly (readonly [number, string])[]] = [
  [[0.17, 'rifle-mag-out'], [0.6, 'rifle-mag-in'], [0.745, 'rifle-bolt']],
  [[0.09, 'pistol-mag-out'], [0.555, 'pistol-mag-in'], [0.71, 'pistol-slide']],
];

/** How the map's light reaches players and guns. The map itself is baked: see tools/bake. */
export const LIGHT = {
  /** Samples of bounced light along x, y and z, about two metres apart. */
  probes: [18, 2, 12],
  lampRangeM: 14,
  /** Seconds for the light on the gun to follow a change. */
  adaptSeconds: 0.12,
  /** Where the reflections are captured, and how bright that place is. */
  reflectionPoint: [-2.2, 1.9, 0],
  reflectionBounce: 1.2, gunFill: 0.15,
  /** Darkness of a player's shadow on the floor, 0 to 1. */
  shadowStrength: 0.75,
  /** In practice one shadow picture covers everybody: metres from the middle of the map to its edge. */
  groupM: 19.5,
} as const;

/** Graphics levels. Low has no corner shading and no moving shadows. */
export const QUALITY = {
  low: { renderScale: 0.7, maxPixelRatio: 1, shadowMap: 0 },
  medium: { renderScale: 1, maxPixelRatio: 1, shadowMap: 1024 },
  high: { renderScale: 1, maxPixelRatio: 1.5, shadowMap: 2048 },
} as const;
export type Quality = keyof typeof QUALITY;

/** Looks only. Nothing here can change where a bullet goes. */
/** Practice against targets that never shoot. It runs in the browser only, so nothing here changes a match. */
export const PRACTICE = {
  /** A round is this long, and starts with the first shot. */
  seconds: 60,
  /** Bots on the map at the same time. */
  targets: 4,
  points: { kill: 100, head: 50, moving: 50 },
  /** In the south-west corner, with most of the hall in front. */
  start: { x: -16.25, y: 0, z: -11.25, yaw: (-140 * Math.PI) / 180 },
  /** How far away a new bot may stand, and how far from the middle of the view. */
  near: 5,
  far: 21,
  viewDeg: 38,
  /** Space between two bots, in metres and as seen by the player. */
  apartM: 2.2,
  apartDeg: 7,
  /** From a bot's fall until the next one stands somewhere else. */
  againMs: 900,
  /** A bot nobody can see from here moves to another place after this time. */
  lostMs: 2000,
  /** Moving bots run left and right on a line of this length, and turn round after a random time. */
  track: { min: 3, max: 7 },
  turnMs: { min: 450, max: 1700 },
} as const;
export const FX = {
  /** Share of the recoil shown by the camera, so later bullets land above the crosshair. */
  cameraRecoil: 0.45,
  recoilRiseMs: 28,
  recoilReturnMs: { up: 90, side: 60 },
  shakeDeg: 0.3,
  shakeMs: 100,
  flashMs: 40,
  flashLight: 15,
  kickBackM: 0.03,
  kickUpDeg: 2.2,
  kickPeakMs: 30,
  kickSettleMs: 150,
  bobM: 0.007,
  swayDeg: 2,
  tracerEvery: 3,
  tracerSpeed: 260,
  tracerLengthM: 3,
  smokeSeconds: 0.6,
  dustSeconds: 0.9,
  shellSeconds: 2.5,
  /** Light on smoke and dust where no lamp reaches directly. */
  smokeAmbient: 0.12,
  /** Bullet marks kept for each kind of surface. */
  decals: 64,
  hitMarkerMs: 130,
  damageArrowMs: 900,
  viewmodelFov: 54,
  /** Aiming: the lens for our own hands, how far the sight is from the eye, and the share of bob and sway that is left. */
  aimFov: [38, 44],
  aimDistanceM: [0.135, 0.48],
  aimSteady: 0.12,
  /** The picture follows the hands into and out of aiming with this delay. */
  aimEaseMs: 26,
  /** How long a line about a kill stays at the top right, and how many there can be. */
  killLineMs: 5000,
  killLines: 5,
} as const;
