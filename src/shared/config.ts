// Every tuning value lives here. Units: metres, seconds, radians unless the name says otherwise.

export const PROTOCOL_VERSION = 15;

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
  /** Without a snapshot for this long during play, the browser takes the connection for dead and makes a new one. */
  deadAfterMs: 5000,
  /** After this many ticks without commands the server lets the player fall and stop. */
  starvedTicksBeforeIdle: 15,

  /** A shot is judged against where the target was on the shooter's screen, up to this far back. */
  rewindMaxMs: 400,
  historyTicks: 60,

  maxMessageBytes: 256,
  /** Lobby messages also carry the look of a player. */
  maxTextBytes: 1024,
  messagesPerSecond: 40,
  messageBurst: 90,
  /** Everybody who fits in a room, and spare places for people who come back before their old connection has ended. */
  maxSocketsPerRoom: 24,
} as const;

/** Seats 0 to 4 are the first team, 5 to 9 the second, and the rest only watch. */
export const TEAM = {
  size: 5,
  players: 10,
  spectators: 4,
  sizes: [1, 2, 3, 4, 5],
  names: ['Team Teal', 'Team Orange'],
} as const;
export type Team = 0 | 1;
export type TeamSize = (typeof TEAM.sizes)[number];
export const SEATS = TEAM.players + TEAM.spectators;
export const teamOf = (seat: number): Team | null => (seat < TEAM.size ? 0 : seat < TEAM.players ? 1 : null);
/** Place 0 to 4 within a team. */
export const placeOf = (seat: number): number => seat % TEAM.size;

export const ROOM = {
  seatHoldMs: 30_000,
  expiryMs: 60 * 60_000,
  maxNameLength: 16,
  /** The room remembers this many people whom its owner has sent away. */
  mostKicked: 20,
} as const;

export const MOVE = {
  /** Speeds with the rifle. Other weapons scale all three by their own run speed. */
  runSpeed: 5.46,
  /** Silent, and a little faster than crouching. */
  walkSpeed: 2.3,
  /** Sprinting forward: this many times the speed of running. Not while shooting, aiming, crouching or going back. */
  sprint: 1.28,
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
  /** The same for a helmet, when it is not equally good. */
  helmetRatio?: number;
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
  /** Aiming with the right mouse button: how much closer everything looks, and what is left of the cone, of the speed, and of the extra cone while moving. */
  aim: { zoom: number; cone: number; speed: number; moving: number } | null;
  /** Share of the spray pattern at the hip and while aiming. */
  recoil: readonly [hip: number, aimed: number];
  /** Aiming shows a round picture with a black edge instead of the gun. */
  scope: boolean;
  /** Dollars in the shop, and for every kill with it. */
  price: number;
  reward: number;
}

/** Every weapon by its number. The rifle, the sniper and the machine gun share one place: nobody carries two of them. */
export type Slot = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export const RIFLE = 0;
export const PISTOL = 1;
export const KNIFE = 2;
export const SNIPER = 3;
export const HEAVY = 4;
export const GRENADE = 5;
export const FLASHBANG = 6;
/** The big guns. They are bought, dropped and picked up. */
export type Primary = 0 | 3 | 4;
export const PRIMARIES: readonly Primary[] = [RIFLE, SNIPER, HEAVY];
export const isPrimary = (v: unknown): v is Primary => PRIMARIES.includes(v as Primary);
/** What is thrown: it is used up. */
export type ThrownSlot = 5 | 6;
export const THROWN: readonly ThrownSlot[] = [GRENADE, FLASHBANG];
export const isThrown = (slot: Slot): slot is ThrownSlot => slot >= GRENADE;
/** Where they are counted: the grenade first, then the flashbangs. */
export const pouchOf = (slot: ThrownSlot): 0 | 1 => (slot === GRENADE ? 0 : 1);
/** The weapons that need ammunition. */
export type GunSlot = 0 | 1 | 3 | 4;
export const isGun = (slot: Slot): slot is GunSlot => slot !== KNIFE && !isThrown(slot);
/** Where the ammunition of a gun is counted: the big gun first, then the pistol. */
export const pocketOf = (slot: GunSlot): 0 | 1 => (slot === PISTOL ? 1 : 0);

const NO_CONE = { crouch: 0, stand: 0, run: 0, jump: 0 } as const;

export const WEAPONS: readonly [WeaponSpec, WeaponSpec, WeaponSpec, WeaponSpec, WeaponSpec, WeaponSpec, WeaponSpec] = [
  {
    // A helmet stops the first shot to the head from any distance, and not the second one.
    name: 'Rifle', damage: 35, armourRatio: 0.75, helmetRatio: 0.68, rangeKeep: 0.98, rpm: 620, auto: true,
    magazine: 30, spare: 90, reloadSeconds: 2.5, deploySeconds: 0.7, runSpeed: 5.46,
    cone: { crouch: 4.5, stand: 6, run: 120, jump: 140 }, recoil: [0.8, 0.35],
    conePerShot: 7, coneRecovery: 0.36, coneLanding: 40, tagSpeed: 0.45,
    // Fast enough that feet can still be heard: walking stays the only silent way to move.
    aim: { zoom: 1.7, cone: 0.6, speed: 0.65, moving: 0.4 }, scope: false, price: 2700, reward: 300,
  },
  {
    name: 'Pistol', damage: 32, armourRatio: 0.52, rangeKeep: 0.9, rpm: 380, auto: false,
    magazine: 13, spare: 39, reloadSeconds: 2.1, deploySeconds: 0.45, runSpeed: 6.1,
    cone: { crouch: 5, stand: 6.5, run: 20, jump: 100 }, recoil: [1, 0.6],
    conePerShot: 40, coneRecovery: 0.3, coneLanding: 20, tagSpeed: 0.55,
    aim: { zoom: 1.3, cone: 0.7, speed: 0.8, moving: 0.7 }, scope: false, price: 0, reward: 300,
  },
  {
    // Two slices kill, wherever they land and whatever the armour. From behind one is enough: see COMBAT. rpm is the time between two.
    name: 'Knife', damage: 55, armourRatio: 1, rangeKeep: 1, rpm: 120, auto: true,
    magazine: 0, spare: 0, reloadSeconds: 0, deploySeconds: 0.45, runSpeed: 6.35,
    cone: { crouch: 0, stand: 0, run: 0, jump: 0 }, recoil: [0, 0],
    conePerShot: 0, coneRecovery: 0.3, coneLanding: 0, tagSpeed: 0.55,
    aim: null, scope: false, price: 0, reward: 1500,
  },
  {
    // One hit above the legs kills, also through armour. From the hip it hits only what stands very close.
    name: 'Sniper', damage: 115, armourRatio: 0.97, rangeKeep: 0.99, rpm: 44, auto: false,
    magazine: 5, spare: 15, reloadSeconds: 3.3, deploySeconds: 1.1, runSpeed: 5,
    cone: { crouch: 45, stand: 60, run: 400, jump: 400 }, recoil: [1, 1],
    conePerShot: 60, coneRecovery: 0.7, coneLanding: 60, tagSpeed: 0.3,
    aim: { zoom: 3.6, cone: 0.045, speed: 0.4, moving: 1 }, scope: true, price: 2500, reward: 100,
  },
  {
    // A hundred rounds without a break, but slow to carry, to take out and above all to reload.
    name: 'Machine gun', damage: 31, armourRatio: 0.72, rangeKeep: 0.97, rpm: 720, auto: true,
    magazine: 100, spare: 100, reloadSeconds: 5.2, deploySeconds: 1.1, runSpeed: 4.6,
    cone: { crouch: 6, stand: 10, run: 145, jump: 190 }, recoil: [0.8, 0.4],
    conePerShot: 5, coneRecovery: 0.42, coneLanding: 50, tagSpeed: 0.45,
    aim: { zoom: 1.4, cone: 0.65, speed: 0.6, moving: 0.4 }, scope: false, price: 3000, reward: 300,
  },
  {
    // The damage in the middle of the blast. See THROW for the rest.
    name: 'Grenade', damage: 98, armourRatio: 0.585, rangeKeep: 1, rpm: 60, auto: false,
    magazine: 0, spare: 0, reloadSeconds: 0, deploySeconds: 0.45, runSpeed: 6.1, cone: NO_CONE, recoil: [0, 0],
    conePerShot: 0, coneRecovery: 0.3, coneLanding: 0, tagSpeed: 0.6, aim: null, scope: false, price: 300, reward: 300,
  },
  {
    name: 'Flashbang', damage: 0, armourRatio: 1, rangeKeep: 1, rpm: 60, auto: false,
    magazine: 0, spare: 0, reloadSeconds: 0, deploySeconds: 0.45, runSpeed: 6.1, cone: NO_CONE, recoil: [0, 0],
    conePerShot: 0, coneRecovery: 0.3, coneLanding: 0, tagSpeed: 1, aim: null, scope: false, price: 200, reward: 300,
  },
];

/** Grenades and flashbangs. Their flight is the same in the browser and on the server. */
export const THROW = {
  /** How many somebody can carry of each, and of both together. */
  most: [4, 2],
  total: 4,
  /** Pulling the pin, and the arm following through. */
  pinMs: 220,
  followMs: 260,
  /** Metres per second: with the fire button, and gently with the aim button. */
  speed: 15.5,
  soft: 7,
  /** Thrown a little above the crosshair, and less so when looking up or down. */
  upDeg: 9,
  /** Share of the thrower's own speed that is added. */
  carry: 0.8,
  gravity: 12,
  radiusM: 0.06,
  /** Speed kept into and along a surface at every bounce. */
  bounce: 0.4,
  slide: 0.75,
  /** Slower than this on the floor it lies still. */
  restSpeed: 0.7,
  /**
   * From the moment the pin is out to the bang, for each. It burns in the hand too: whoever holds it longer throws
   * something that goes off sooner, and whoever holds it too long still has it in the hand when it does.
   */
  fuseMs: [3500, 2400],
  /** An enemy hears it fall this close, also round a corner. */
  hearM: 11,
} as const;

/** The blast of a grenade: weaker with every step away from it, and nothing at the end of its reach. Walls stop it. */
export const BLAST = { reachM: 9 } as const;

/** Being blinded by a flashbang. */
export const BLIND = {
  mostMs: 4200,
  /** Up to here it is as strong as can be, and it gets weaker as far as this. */
  nearM: 12,
  farM: 46,
  /** What is left at the far end, and for somebody who looks away. */
  farShare: 0.4,
  awayShare: 0.18,
  /** Looking at it means inside the first angle. Outside the second one somebody looks away. */
  seenDeg: 58,
  awayDeg: 125,
  /** The picture stays white for this share of the time and then comes back. */
  whole: 0.4,
} as const;

export const MODES = ['classic', 'deathmatch'] as const;
/** Classic: the bomb. Deathmatch: rounds without it, the last team alive wins. */
export type Mode = (typeof MODES)[number];
export const isMode = (v: unknown): v is Mode => MODES.includes(v as Mode);
/** How many rounds win a match. */
export type Length = 7 | 14;

/** Dollars. Kept for the whole half, and never more than most. */
export const MONEY = {
  start: 800,
  most: 16_000,
  /** At the start of the extra rounds after 6 to 6. */
  extra: 10_000,
  /** For everybody in the team: a round won, and one won by the bomb. */
  win: 3250,
  winBomb: 3500,
  /** For a round lost: more after every further round lost in a row. */
  loss: [1900, 2400, 2900, 3400],
  /** On top for the attackers who planted and still lost. */
  planted: 800,
  /** For one player: planting or defusing, and being alive at the end of the round. */
  work: 300,
  survive: 300,
} as const;

/** What the shop sells besides guns. The full set also covers the head. */
export const ARMOUR = { vest: 650, full: 1000, helmet: 350 } as const;

export const SHOP = {
  /** The shop stays open this long after the start, for those who are still near where they started. */
  liveMs: 15_000,
  reachM: 9,
} as const;

/** Guns on the floor. */
export const FLOOR = {
  pickupM: 1.1,
  /** How far a gun flies when it is dropped. */
  throwM: 1.7,
  /** Whoever dropped it does not take it back at once. */
  blockMs: 900,
  /** More than this many: the oldest one goes. */
  most: 16,
} as const;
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
  /** A slice from behind. Behind means: it goes the same way as the victim looks, or at most this far to either side. */
  knifeBehind: { damage: 150, deg: 60 },
  /** Steps from the hip to the eye. */
  aimTicks: 11,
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
  /**
   * How many rounds win a match. The owner of the room chooses, or lets it be drawn. The sides change after one round
   * less than that. When both teams have won as many, one round more than usual wins.
   */
  lengths: [7, 14] as readonly Length[],
  /** Players stand still at the start of a round. Longer when the sides have just changed. */
  freezeMs: 8000,
  switchFreezeMs: 10_000,
  /** Time to plant the bomb, for 1 to 5 players a team. */
  roundMs: [75_000, 75_000, 90_000, 100_000, 100_000],
  /** After a round is decided everybody plays on for this long. Nothing that happens then changes the score. */
  resultMs: 7000,
  /** Deathmatch: this long before the end everybody is shown on the small map, so that nobody can hide. */
  revealMs: 25_000,
  /** After this many rounds in a row without any input the match ends, so the server can stop. */
  idleRounds: 3,
} as const;

export const BOMB = {
  plantMs: 3200,
  fuseMs: 40_000,
  defuseMs: 7000,
  /** How close somebody must come to pick it up, and to defuse it. */
  pickupM: 1,
  defuseM: 1.5,
  /** Whoever dropped it cannot take it back for this long. */
  dropBlockMs: 900,
  /** Everybody this close dies. Further away the blast gets weaker, and walls stop it. */
  lethalM: 7,
  radiusM: 19,
  damage: 500,
  /** Seconds between two beeps: this much, and this much more while all the time is left. */
  beep: { least: 0.15, more: 0.85 },
} as const;

/** What the server tells a browser about the others. Whoever cannot be seen is left out, so nobody can look through walls. */
export const SIGHT = {
  /** Both people are also tried where they will be this many seconds later, so nobody appears out of nothing. */
  aheadSeconds: 0.2,
  /** Somebody who was in sight stays in the messages this much longer. */
  holdMs: 500,
  /** The small map shows an enemy whom a team-mate really sees: inside this angle, checked this often. */
  spotDeg: 106,
  spotEveryTicks: 6,
  /** How long the last known place stays on the small map. */
  markMs: 3000,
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
  /** Takes cover to reload and takes out the pistol when the rifle is empty. */
  clever: boolean;
  /** From this share of planting or defusing on it finishes, even with an enemy in sight. */
  commit: number;
  /** How often it throws something when that could help, and how many degrees off. */
  throws: number;
  throwErrorDeg: number;
}

export const BOT: Readonly<Record<BotLevel, BotSpec>> = {
  easy: {
    name: 'Easy bot', reactionMs: 620, trackMs: 240, aimErrorDeg: 2.5, flickError: 0.2, settleMs: 480, turnGain: 0.08, turnDegPerS: 220,
    headShare: 0, recoilControl: 0.3, patienceM: 0.8, triggerM: 0.85, burst: [6, 4, 3], pauseMs: [450, 900], clickMs: 310,
    strafe: 0.15, counterStrafe: false, crouch: 0.05, hearing: 0.35, hearError: 0.35, memoryMs: 5000, push: 0.5, sneak: 0, clever: false, commit: 0.2, throws: 0.15, throwErrorDeg: 7,
  },
  medium: {
    name: 'Medium bot', reactionMs: 430, trackMs: 170, aimErrorDeg: 1.35, flickError: 0.13, settleMs: 340, turnGain: 0.11, turnDegPerS: 320,
    headShare: 0.12, recoilControl: 0.6, patienceM: 0.45, triggerM: 0.45, burst: [10, 5, 3], pauseMs: [300, 600], clickMs: 245,
    strafe: 0.5, counterStrafe: false, crouch: 0.15, hearing: 0.75, hearError: 0.2, memoryMs: 8000, push: 0.6, sneak: 0.15, clever: false, commit: 0.45, throws: 0.35, throwErrorDeg: 4,
  },
  hard: {
    name: 'Hard bot', reactionMs: 290, trackMs: 110, aimErrorDeg: 0.75, flickError: 0.08, settleMs: 220, turnGain: 0.17, turnDegPerS: 520,
    headShare: 0.35, recoilControl: 0.82, patienceM: 0.3, triggerM: 0.25, burst: [14, 6, 3], pauseMs: [200, 400], clickMs: 215,
    strafe: 0.8, counterStrafe: true, crouch: 0.25, hearing: 1, hearError: 0.11, memoryMs: 12_000, push: 0.55, sneak: 0.35, clever: true, commit: 0.65, throws: 0.6, throwErrorDeg: 2,
  },
  expert: {
    name: 'Expert bot', reactionMs: 200, trackMs: 70, aimErrorDeg: 0.42, flickError: 0.05, settleMs: 140, turnGain: 0.25, turnDegPerS: 760,
    headShare: 0.65, recoilControl: 0.94, patienceM: 0.24, triggerM: 0.2, burst: [18, 7, 3], pauseMs: [130, 280], clickMs: 175,
    strafe: 0.95, counterStrafe: true, crouch: 0.3, hearing: 1, hearError: 0.06, memoryMs: 16_000, push: 0.5, sneak: 0.5, clever: true, commit: 0.75, throws: 0.8, throwErrorDeg: 1,
  },
};

/** How bots play as a team. */
export const TEAM_BOT = {
  /** Until a team-mate has said what they see, and how long the others count on it. */
  callMs: 900,
  reportMs: 7000,
  /** Reports this close to a zone count for it, and this many enemies bring the others over. */
  nearM: 15,
  rotateAt: 2,
  /** How often attackers run in at once, wait for long, come from two sides, or send one alone. */
  rush: 0.17,
  slow: 0.15,
  split: 0.35,
  lone: 0.35,
  /** With less time than this they go in, whatever the plan was. */
  lastCallMs: 38_000,
  /** A defender keeps a post at least this long. */
  keepPostMs: 14_000,
  /** How far from its post a defender goes after somebody. */
  leashM: 12,
  names: ['Ada', 'Bruno', 'Cleo', 'Dario', 'Esme', 'Felix', 'Greta', 'Hugo', 'Iris', 'Jonas'],
} as const;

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
  /** Shots from further away than this are somebody else's fight. */
  shotRangeM: 28,
  /** Throwing: from this far to that far away, how long it remembers a place well enough, and how long it thinks between two ideas. */
  throwM: [10, 26],
  throwMemoryMs: 3500,
  /** How far from the place it means a throw may end, for each. */
  throwOffM: [3, 7],
  /** How many it buys of each. The second grenade only with this much money left, so that the next round is not a poor one. */
  pouch: [2, 2],
  richAt: 3500,
  /** A good one holds it so long that it goes off this soon after it lands. */
  throwSpareMs: 450,
  throwThinkMs: [500, 1100],
  /** It runs from a grenade that will go off this close. */
  fleeM: 8.5,
  /** Being blinded, it sees again after this share of the time. */
  blindShare: 0.8,
} as const;

export const SOUND = {
  /** Distance between two footsteps, about 0.32 s at a run. */
  strideM: 1.75,
  /** Below this share of run speed feet make no sound. Walking is 0.42, crouching 0.34. */
  loudShare: 0.62,
  /** Above this share they are the feet of somebody who sprints, and heard from further away. */
  sprintShare: 1.1,
  /** Falling slower than this is silent, in m/s. */
  landSpeed: 3,
  /** Furthest away each noise can be heard. Shots are heard everywhere. */
  range: { step: 24, sprint: 32, jump: 14, land: 26, reload: 16, deploy: 10, slice: 12, bomb: 22, defuse: 22, beep: 45, clink: 18 },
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
    own: { crack: 0.5, body: 0.72, mech: 0.28, tail: 0.2, step: 0.2, sprint: 0.27, jump: 0.14, land: 0.26, reload: 0.22, deploy: 0.2, bomb: 0.3, defuse: 0.35, shell: 0.1, slice: 0.4 },
    other: { crack: 0.9, body: 1, tail: 0.36, step: 0.95, sprint: 1.2, jump: 0.5, land: 1, reload: 0.7, deploy: 0.55, bomb: 0.9, defuse: 1.1, slice: 0.9 },
    impact: 0.9, hit: 0.6, kill: 0.4, hurt: 0.5, signal: 0.22, beep: 0.5, blast: 1.3, grenade: 1.15, flash: 1, clink: 0.55, ring: 0.05,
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
export const RELOAD_SOUNDS: Readonly<Record<GunSlot, readonly (readonly [number, string])[]>> = {
  0: [[0.17, 'rifle-mag-out'], [0.6, 'rifle-mag-in'], [0.745, 'rifle-bolt']],
  1: [[0.09, 'pistol-mag-out'], [0.555, 'pistol-mag-in'], [0.71, 'pistol-slide']],
  3: [[0.17, 'rifle-mag-out'], [0.6, 'rifle-mag-in'], [0.745, 'rifle-bolt']],
  4: [[0.17, 'rifle-mag-out'], [0.6, 'rifle-mag-in'], [0.745, 'rifle-bolt']],
};

/** How the map's light reaches players and guns. The map itself is baked: see tools/bake. */
export const LIGHT = {
  /** Samples of bounced light: metres between two of them, and layers one above the other. */
  probeM: 2,
  probeLayers: 2,
  /** No map gets many more samples than this, and none above this height. */
  probesMost: 800,
  probeTopM: 4.4,
  lampRangeM: 14,
  /** Nothing further away than this keeps the sun off a player. */
  sunReachM: 60,
  /** The brightest shade outdoors, as a share of the sun. Players' shadows are never darker. */
  sunShade: 0.3,
  /** How much brighter the picture is outdoors, like an eye that gets used to the shade. Players must be easy to see there. */
  sunExposure: 1.75,
  /** Seconds for the light on the gun to follow a change. */
  adaptSeconds: 0.12,
  /** How bright the place is where the reflections are captured. */
  reflectionBounce: 1.2,
  /** Light on the outline of everybody at a distance, so that nobody gets lost in front of a detailed wall. */
  outline: 0.55,
  /** Light on our own gun and hands that is there even in the darkest corner. */
  gunFill: { indoors: 0.3, outdoors: 0.5 },
  /** Darkness of a player's shadow on the floor, 0 to 1. */
  shadowStrength: 0.75,
  /** With several people around, one shadow picture covers everybody this close to the camera. */
  groupM: 15,
} as const;

/** The traces of use on walls and floors, and how the floor reflects. Only seen: no bullet and no step knows about it. */
export const SURFACE = {
  /** How much smaller the picture for the reflection is, for each quality. 0 is none. Phones never draw it. */
  mirror: { low: 0, medium: 0.4, high: 0.6 },
  mirrorNearM: 0.003,
  /** How fast a rough floor blurs it: steps of half the size, and how far it is pulled long, as a share of the picture. */
  mirrorBlur: 7.5,
  mirrorStretch: 0.085,
  mirrorStrength: 1.3,
  ripple: 0.05,
  /** The sun in the dust under a skylight, and how many grains of it can be seen in each beam. */
  shaft: 0.12,
  grains: 90,
  /**
   * For each map: the darkest and lightest stains, water that ran down a wall, the floor where it is smooth and where it is dull,
   * how full the hollows are (0 is dry), and from which height of a stain render falls off and rust begins. Above 1.5 is never.
   */
  maps: {
    depot: { dark: 0.60, light: 1.06, run: 0.80, polished: 0.07, dull: 0.58, puddle: -1, peel: 9, rust: 0.95 },
    harbour: { dark: 0.76, light: 1.10, run: 0.84, polished: 0.34, dull: 0.9, puddle: 0.37, peel: 9, rust: 0.90 },
    oldtown: { dark: 0.72, light: 1.10, run: 0.76, polished: 0.32, dull: 0.88, puddle: 0.31, peel: 0.73, rust: 0.90 },
  },
} as const;

/** The last touch on the picture, after the light has been turned into colours. */
export const GRADE = {
  /** More than 1 pulls dark and bright apart round the middle. */
  contrast: 1.12,
  middle: 0.40,
  saturation: 1.10,
  /** How much darker the corners are, and how strong the grain of the film is. */
  corners: 0.20,
  grain: 0.016,
} as const;

/** The Chinese New Year decoration. It is only seen: nothing of it stops a bullet or hides anybody. */
export const FESTIVE = {
  lanternM: 0.46,
  tasselM: 0.2,
  /** One lantern for so many metres of rope, and how far the rope hangs down for each metre of its length. */
  everyM: 1.5,
  sag: 0.045,
  /** Nothing hangs lower than this: a jumping player does not touch it, and no head is in front of it. */
  lowestM: 3,
  /** The long papers beside a door, and how far their middles are from the middle of the door. */
  line: { w: 0.42, h: 1.68, gap: 0.92 },
  paperM: 0.7,
  yearM: 1.7,
  /** From the wall. */
  offM: 0.025,
  /** How much light the papers throw back, and how bright the lanterns and the fireworks are. */
  paper: 0.9,
  glow: 1,
  fireworks: 1.1,
} as const;

/** The view from above for spectators, and beside the bomb for a team that is down. */
export const ABOVE = {
  /** From the ground to the camera, along the view. */
  farM: { min: 9, max: 62 },
  /** How steep it looks down at first, and between which angles it can be turned. */
  pitchDeg: -62,
  steepDeg: -88,
  flatDeg: -38,
  /** Metres per second for each metre of distance. */
  speed: 0.85,
  /** How much closer everything looks than through somebody's eyes. */
  zoom: 1.45,
  /** One step of the wheel or a tap on the button. */
  step: 1.18,
  /** Roofs and walls are cut off at this height. Somebody on the highest platform still stands below it. */
  cutM: 2.95,
  /** The ears are over the point in the middle. */
  earM: 1.7,
  /** From the bomb to the camera, for a team that is down, and how close to it enemies are shown. */
  bombM: 3.4,
  bombSeenM: 12,
} as const;

/** Playing with the fingers. Distances are in CSS pixels. */
export const TOUCH = {
  /** Radians for one pixel of dragging, at normal speed. */
  turn: 0.0052,
  speed: { min: 0.3, max: 3 },
  /** The stick appears under the thumb. Its reach, the still middle, and the push below which we walk silently. */
  stickPx: 58,
  stickDead: 0.16,
  stickWalk: 0.62,
  /** Touching the stick again this soon after letting go, and pushing it forward, is a sprint. */
  sprintTapMs: 350,
} as const;

/** Pressing the forward key twice within this time is a sprint, for as long as it stays down. */
export const DOUBLE_TAP_MS = 320;

/** Graphics levels. Low has no corner shading and no moving shadows. */
export const QUALITY = {
  low: { renderScale: 0.7, maxPixelRatio: 1, phonePixelRatio: 1.1, shadowMap: 0 },
  medium: { renderScale: 1, maxPixelRatio: 1, phonePixelRatio: 1.5, shadowMap: 1024 },
  high: { renderScale: 1, maxPixelRatio: 1.5, phonePixelRatio: 2, shadowMap: 2048 },
} as const;
export type Quality = keyof typeof QUALITY;

/** Practice against targets that never shoot. It runs in the browser only, so nothing here changes a match. */
export const PRACTICE = {
  /** Grenades and flashbangs. They never run out. */
  pouch: [2, 2],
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
/** The scope of the sniper. Everything is shown so many times closer. */
export const SCOPE = {
  start: WEAPONS[SNIPER].aim!.zoom,
  least: 2,
  most: 8,
  /** One click of the wheel, one press of a key or one tap on a phone. */
  step: 1.25,
  easeMs: 60,
  /** A button that is held on a phone goes on after this time, one step each. */
  holdMs: { first: 350, next: 110 },
} as const;

/** Looks only. Nothing here can change where a bullet goes. */
export const FX = {
  /** Share of the recoil shown by the camera, so later bullets land above the crosshair. */
  /** Share of the climb that the camera shows at the hip. The crosshair shows the rest. At the eye the camera shows all of it, so that the sight points where the bullets go. */
  cameraRecoil: 0.45,
  /** The crosshair opens with the cone: never less, and never more pixels than this between its lines. */
  crosshairGap: { least: 6, most: 72, easeMs: 45 },
  recoilRiseMs: 28,
  recoilReturnMs: { up: 90, side: 60 },
  shakeDeg: 0.3,
  shakeMs: 100,
  flashMs: 40,
  flashLight: 15,
  /** The explosion of the bomb. */
  blastMs: 700,
  blastLight: 900,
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
  aimFov: [38, 44, 54, 30, 42, 54, 54],
  aimDistanceM: [0.135, 0.48, 0.4, 0.1, 0.17, 0.4, 0.4],
  aimSteady: 0.12,
  /** The picture follows the hands into and out of aiming with this delay. */
  aimEaseMs: 26,
  /** The sign of the planted bomb lights up for so long with every beep. */
  bombSignMs: 110,
  /** How long a line about a kill stays at the top right, and how many there can be. */
  killLineMs: 5000,
  /** A line stays this much longer for the third, the fourth and the fifth enemy of one player in a round. */
  killGlowMs: 800,
  /** The word ACE on every screen, when one player has taken down the whole other team. */
  aceMs: 1000,
  /** The sign of a planted bomb on the small map: on for so long, and off for the same time. */
  bombBlinkMs: 270,
  /** Bodies are taken away this long after the fall, so that nobody hides behind them. */
  bodyMs: 1000,
  /** So long we see where we have fallen ourselves, before the camera goes on. The same as AFTERLIFE_TICKS on the server. */
  ownFallMs: 1600,
  killLines: 5,
  /** A grenade going off, how long the signs of it and of noises stay on the small map. */
  grenadeMs: 420,
  /** How bright the fire of an explosion is, and how much light its smoke throws back: it is nearly black. */
  fireHeat: 7,
  blastSmoke: 0.34,
  grenadeLight: 260,
  signMs: { shot: 1800, burst: 1900 },
  /** With less shake and flash the white of a flashbang takes so long to come up. */
  softFlashMs: 450,
  /** While the eyes get used to it again, the picture is up to this many times too bright. Without that, white over it looks grey. */
  dazzle: 14,
  /** The small map: metres from side to side, and its share of the height of the screen. */
  radarM: 38,
  /** Names over team-mates get smaller with distance, down to this size. */
  tagFarM: 40,
} as const;
