import { download } from '../net/download.ts';
import { FLASHBANG, GRENADE, HEAVY, isGun, isThrown, KNIFE, PISTOL, RELOAD_SOUNDS, SNIPER, SOUND, WEAPONS, type Slot, type ThrownSlot } from '../../shared/config.ts';
import { HOME, type Solid, type Vec3 } from '../../shared/map.ts';
import { blockedShare, type Noise, type Surface } from '../../shared/sounds.ts';
import clips from './clips.json' with { type: 'json' };
import { lowpassHz, noiseGain, roomImpulse, shotLayers, Shuffle, volumeGain, wallGain } from './mix.ts';

/** Start and length in seconds inside the one packed file. */
type Clip = readonly [number, number];
const CLIPS = clips as unknown as Record<string, readonly Clip[]>;
const FILE = '/assets/sounds.flac';

/** headphones: full 3D for each ear. speakers: only left and right, because 3D filters sound wrong on them. */
export type Output = 'headphones' | 'speakers';

/** One sound with a place in the world. */
interface Voice {
  sources: AudioBufferSourceNode[];
  panner: PannerNode;
  filter: BiquadFilterNode;
  wall: GainNode;
  at: Vec3;
  distance: number;
  endsAt: number;
  /** Whose hands make it. It moves with them, and stops when their hands do something else. */
  hands: number | null;
}

/**
 * Which recording each gun uses, how fast it is played, how loud it is and how long it echoes. The sniper and the
 * machine gun are our rifle recordings played slower, which makes them deeper and heavier.
 */
const VOICE: Readonly<Record<Slot, { gun: 'rifle' | 'pistol'; pace: number; loud: number; long: number }>> = {
  0: { gun: 'rifle', pace: 1, loud: 1, long: 1 },
  [PISTOL]: { gun: 'pistol', pace: 1, loud: 1, long: 1 },
  [KNIFE]: { gun: 'pistol', pace: 1, loud: 0, long: 0 },
  [SNIPER]: { gun: 'rifle', pace: 0.68, loud: 1.2, long: 1.9 },
  [HEAVY]: { gun: 'rifle', pace: 0.86, loud: 1.02, long: 0.9 },
  [GRENADE]: { gun: 'pistol', pace: 1, loud: 0, long: 0 },
  [FLASHBANG]: { gun: 'pistol', pace: 1, loud: 0, long: 0 },
};

/** Everything the player hears. The own gun is plain stereo, everything else has a place in the world. */
export class AudioEngine {
  /** Counted for the automated tests. */
  readonly counts: Record<string, number> = {};
  private ctx: BaseAudioContext | null = null;
  private buffer: AudioBuffer | null = null;
  private master!: GainNode;
  private room!: GainNode;
  private voices: Voice[] = [];
  private ownHandling: AudioBufferSourceNode[] = [];
  private tails = new Map<string, { gain: GainNode; source: AudioBufferSourceNode }>();
  private readonly shuffle = new Shuffle();
  private ear: Vec3 = [0, 1.6, 0];
  private yaw = 0;
  private lastWallCheck = 0;
  private slider: number = SOUND.defaultVolume;
  private kind: Output = 'headphones';
  /** The walls of the map we are on. */
  solids: readonly Solid[] = HOME.solids;

  // ---- Setting up

  /** Downloads and unpacks all sounds. Needs no click, so no sound has to be prepared during play. */
  async load(): Promise<void> {
    const file = await download(FILE);
    this.buffer = await new OfflineAudioContext(1, 1, 48_000).decodeAudioData(await file.arrayBuffer());
    if (this.ctx) this.warmUp();
  }

  /** Browsers allow sound only after a click. Safe to call at every click. */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx instanceof AudioContext && this.ctx.state !== 'running') void this.ctx.resume();
      return;
    }
    this.build(new AudioContext({ latencyHint: 'interactive' }));
    this.warmUp();
  }

  /** Silent sounds through every part, so the first real one does not have to wait for anything. */
  private warmUp(): void {
    this.positioned([this.source('step-stone', 0)], [0, 1, -3], 1, 1, null);
    this.tail('own', 'rifle-tail', 0, 0, 5000);
  }

  private build(ctx: BaseAudioContext): void {
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = volumeGain(this.slider);
    const limiter = new DynamicsCompressorNode(ctx, { threshold: -5, knee: 4, ratio: 20, attack: 0.002, release: 0.12 });
    this.master.connect(limiter).connect(ctx.destination);
    const [left, right] = roomImpulse(ctx.sampleRate, SOUND.roomSeconds, Math.random);
    const impulse = ctx.createBuffer(2, left.length, ctx.sampleRate);
    impulse.copyToChannel(left, 0);
    impulse.copyToChannel(right, 1);
    this.room = ctx.createGain();
    this.room.connect(new ConvolverNode(ctx, { buffer: impulse })).connect(this.master);
    this.face(this.ear, this.yaw, 0);
  }

  /** The same engine without loudspeakers: returns what each ear would get. For the automated tests. */
  async render(seconds: number, play: (engine: AudioEngine) => void): Promise<[Float32Array, Float32Array]> {
    const ctx = new OfflineAudioContext(2, Math.ceil(seconds * 48_000), 48_000);
    const copy = new AudioEngine();
    copy.buffer = this.buffer;
    copy.slider = 1;
    copy.kind = this.kind;
    copy.build(ctx);
    play(copy);
    const out = await ctx.startRendering();
    return [out.getChannelData(0), out.getChannelData(1)];
  }

  get loaded(): boolean {
    return this.buffer !== null;
  }

  get volume(): number {
    return this.slider;
  }

  set volume(v: number) {
    this.slider = v;
    if (this.ctx) this.master.gain.setTargetAtTime(volumeGain(v), this.ctx.currentTime, 0.02);
  }

  get output(): Output {
    return this.kind;
  }

  set output(o: Output) {
    this.kind = o;
  }

  /** For the F3 overlay. */
  get status(): string {
    const { ctx } = this;
    if (!this.buffer) return 'not loaded';
    if (!(ctx instanceof AudioContext)) return 'waiting for a click';
    const delay = (ctx.baseLatency + (ctx.outputLatency || 0)) * 1000;
    return `${ctx.state}, ${this.kind}, ${this.voices.length} placed, ${delay.toFixed(0)} ms output delay`;
  }

  // ---- Where we are

  private face(ear: Vec3, yaw: number, pitch: number): void {
    this.ear = ear;
    this.yaw = yaw;
    const l = this.ctx!.listener;
    const forward: Vec3 = [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
    const up: Vec3 = [Math.sin(yaw) * Math.sin(pitch), Math.cos(pitch), Math.cos(yaw) * Math.sin(pitch)];
    // Older Firefox has only the two functions.
    if (!('positionX' in l)) {
      (l as AudioListener).setPosition(...ear);
      (l as AudioListener).setOrientation(...forward, ...up);
      return;
    }
    [l.positionX.value, l.positionY.value, l.positionZ.value] = ear;
    [l.forwardX.value, l.forwardY.value, l.forwardZ.value] = forward;
    [l.upX.value, l.upY.value, l.upZ.value] = up;
  }

  /** Once per frame. people: whom we see now, by seat. */
  update(ear: Vec3, yaw: number, pitch: number, people: ReadonlyMap<number, { x: number; y: number; z: number }>): void {
    const { ctx } = this;
    if (!ctx) return;
    this.face(ear, yaw, pitch);
    const now = ctx.currentTime;
    this.voices = this.voices.filter((v) => v.endsAt > now);
    const check = now - this.lastWallCheck >= 1 / SOUND.wallChecksPerSecond;
    if (check) this.lastWallCheck = now;
    for (const v of this.voices) {
      const who = v.hands === null ? undefined : people.get(v.hands);
      if (who) {
        v.at = [who.x, who.y + SOUND.sourceHeight, who.z];
        this.place(v.panner, v.at);
      }
      if (check) this.muffle(v, now);
    }
  }

  private muffle(v: Voice, now: number | null): void {
    const blocked = blockedShare(this.solids, this.ear, v.at);
    const [hz, gain] = [lowpassHz(v.distance, blocked), wallGain(blocked)];
    if (now === null) {
      v.filter.frequency.value = hz;
      v.wall.gain.value = gain;
      return;
    }
    v.filter.frequency.setTargetAtTime(hz, now, SOUND.wallEaseSeconds);
    v.wall.gain.setTargetAtTime(gain, now, SOUND.wallEaseSeconds);
  }

  private place(panner: PannerNode, [x, y, z]: Vec3): void {
    panner.positionX.value = x;
    panner.positionY.value = y;
    panner.positionZ.value = z;
  }

  // ---- Building blocks

  /** A clip that is already running, with nothing connected yet. */
  private source(name: string, gain: number, delay = 0, pace = 1): { source: AudioBufferSourceNode; gain: GainNode; seconds: number } | null {
    const { ctx, buffer } = this;
    const list = CLIPS[name];
    if (!ctx || !buffer || !list) return null;
    const [start, length] = list[this.shuffle.pick(name, list.length, Math.random())]!;
    const rate = pace * (1 + (Math.random() * 2 - 1) * SOUND.pitchSpread);
    const source = new AudioBufferSourceNode(ctx, { buffer, playbackRate: rate });
    const level = new GainNode(ctx, { gain });
    source.connect(level);
    source.start(ctx.currentTime + delay, start, length);
    return { source, gain: level, seconds: delay + length / rate };
  }

  /** Straight to both ears: our own gun, feet and signals. */
  private plain(name: string, gain: number, send = 0, delay = 0, pace = 1): AudioBufferSourceNode | null {
    const s = this.source(name, gain, delay, pace);
    if (!s) return null;
    s.gain.connect(this.master);
    if (send > 0) s.gain.connect(new GainNode(this.ctx!, { gain: send })).connect(this.room);
    return s.source;
  }

  private positioned(parts: ReturnType<AudioEngine['source']>[], at: Vec3, distance: number, send: number, hands: number | null): void {
    const { ctx } = this;
    const real = parts.filter((p) => p !== null);
    if (!ctx || real.length === 0) return;
    const panner = new PannerNode(ctx, {
      panningModel: this.kind === 'headphones' ? 'HRTF' : 'equalpower',
      // Distance is worked out in mix.ts, for each layer on its own.
      rolloffFactor: 0,
    });
    this.place(panner, at);
    const v: Voice = {
      sources: real.map((p) => p.source), panner, at, distance, hands,
      filter: new BiquadFilterNode(ctx, { type: 'lowpass', Q: 0.5 }), wall: new GainNode(ctx),
      endsAt: ctx.currentTime + Math.max(...real.map((p) => p.seconds)),
    };
    this.muffle(v, null);
    for (const p of real) p.gain.connect(v.filter);
    v.filter.connect(v.wall).connect(panner).connect(this.master);
    if (send > 0) v.wall.connect(new GainNode(ctx, { gain: send })).connect(this.room);
    if (this.voices.length >= SOUND.maxVoices) this.stop(this.voices.shift()!.sources);
    this.voices.push(v);
  }

  private stop(sources: AudioBufferSourceNode[]): void {
    for (const s of sources) s.stop();
  }

  /** The long echo of a gun. A new shot takes over from the last echo, or a spray would pile them up. */
  private tail(key: string, name: string, gain: number, pan: number, hz: number, pace = 1): void {
    const { ctx } = this;
    const s = this.source(name, gain, 0, pace);
    if (!ctx || !s) return;
    s.gain.connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: hz, Q: 0.5 }))
      .connect(new StereoPannerNode(ctx, { pan })).connect(this.master);
    const old = this.tails.get(key);
    if (old) {
      old.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
      old.source.stop(ctx.currentTime + 0.2);
    }
    this.tails.set(key, s);
  }

  private distanceTo([x, y, z]: Vec3): number {
    return Math.hypot(x - this.ear[0], y - this.ear[1], z - this.ear[2]);
  }

  private count(what: string): void {
    this.counts[what] = (this.counts[what] ?? 0) + 1;
  }

  // ---- What can be heard

  ownShot(slot: Slot): void {
    if (isThrown(slot)) {
      this.count('own-throw');
      this.plain('knife-swing', SOUND.level.own.slice * 0.7, SOUND.send.own / 2, 0, 0.8);
      return;
    }
    if (slot === KNIFE) {
      this.count('own-slice');
      this.plain('knife-swing', SOUND.level.own.slice, SOUND.send.own / 2);
      return;
    }
    this.count('own-shot');
    const { gun, pace, loud, long } = VOICE[slot];
    const { crack, body, mech, tail } = SOUND.level.own;
    this.plain(`${gun}-crack`, crack * loud, 0, 0, pace);
    this.plain(`${gun}-body`, body * loud, SOUND.send.own * long, 0, pace);
    this.plain(`${gun}-mech`, mech, 0, 0, pace);
    // The bolt of the sniper is pulled by hand after every shot.
    if (slot === SNIPER) this.ownHandling = [this.plain('rifle-bolt', SOUND.level.own.reload, SOUND.send.own / 2, 0.5)].filter((s) => s !== null);
    // Two different echoes, one for each side, make the hall around us wide.
    for (const side of [-0.7, 0.7]) this.tail(`own${side}`, `${gun}-tail`, tail * long, side, 20_000, pace);
  }

  otherShot(slot: Slot, at: Vec3): void {
    if (slot === KNIFE || isThrown(slot)) {
      this.count(slot === KNIFE ? 'slice' : 'throw');
      const far = this.distanceTo(at);
      const gain = SOUND.level.other.slice * noiseGain(far, SOUND.range.slice);
      if (gain > 0) this.positioned([this.source('knife-swing', gain)], at, far, SOUND.send.noise, null);
      return;
    }
    this.count('shot');
    const { gun, pace, loud, long } = VOICE[slot];
    const d = this.distanceTo(at);
    const [layer, level] = [shotLayers(d), SOUND.level.other];
    this.positioned([this.source(`${gun}-crack`, level.crack * layer.crack * loud, 0, pace), this.source(`${gun}-body`, level.body * layer.body * loud, 0, pace)], at, d, SOUND.send.shot, null);
    const blocked = blockedShare(this.solids, this.ear, at);
    const across = ((at[0] - this.ear[0]) * Math.cos(this.yaw) - (at[2] - this.ear[2]) * Math.sin(this.yaw)) / Math.max(d, 1);
    // An echo comes from the whole hall, so it leans only a little to the side of the gun.
    this.tail('other', `${gun}-tail`, level.tail * layer.tail * long * wallGain(blocked / 2), across * 0.4, lowpassHz(d * 2, blocked * 0.6), pace);
  }

  /** at is the player's feet and seat is theirs. null means our own body. */
  noise(noise: Noise, slot: Slot, ground: Surface, at: Vec3 | null, seat = 0): void {
    this.count(`${at ? 'other' : 'own'}-${noise}`);
    if (noise === 'reload' || noise === 'deploy') return this.handling(noise, slot, at, seat);
    const name = noise === 'step' || noise === 'sprint' ? `step-${ground}` : noise === 'jump' ? 'jump' : noise === 'bomb' ? 'bomb-hands' : noise === 'defuse' ? 'bomb-defuse' : `land-${ground}`;
    // Whoever taps the key again and again makes one sound after the other, and not all of them at once.
    const hands = noise === 'defuse';
    if (hands) this.stopHandling(at && seat);
    if (!at) {
      const own = this.plain(name, SOUND.level.own[noise], SOUND.send.own / 2);
      if (hands && own) this.ownHandling = [own];
      return;
    }
    const from: Vec3 = [at[0], at[1] + SOUND.sourceHeight, at[2]];
    const d = this.distanceTo(from);
    this.positioned([this.source(name, SOUND.level.other[noise] * noiseGain(d, SOUND.range[noise]))], from, d, SOUND.send.noise, hands ? seat : null);
  }

  private handling(noise: 'reload' | 'deploy', slot: Slot, at: Vec3 | null, seat: number): void {
    this.stopHandling(at && seat);
    const parts = noise === 'reload' && isGun(slot)
      ? RELOAD_SOUNDS[slot].map(([share, name]) => [share * WEAPONS[slot].reloadSeconds, name] as const)
      : [[0.02, slot === KNIFE || isThrown(slot) ? 'knife-deploy' : slot === PISTOL ? 'pistol-deploy' : 'rifle-deploy'] as const];
    if (!at) {
      const level = SOUND.level.own[noise];
      this.ownHandling = parts.map(([delay, name]) => this.plain(name, level, SOUND.send.own / 2, delay)).filter((s) => s !== null);
      return;
    }
    const from: Vec3 = [at[0], at[1] + SOUND.sourceHeight, at[2]];
    const d = this.distanceTo(from);
    const gain = SOUND.level.other[noise] * noiseGain(d, SOUND.range[noise]);
    if (gain > 0) this.positioned(parts.map(([delay, name]) => this.source(name, gain, delay)), from, d, SOUND.send.noise, seat);
  }

  /** A reload that was broken off must go quiet. null: our own, 'all': everybody's. */
  stopHandling(whose: number | null | 'all'): void {
    if (whose === null || whose === 'all') {
      this.stop(this.ownHandling);
      this.ownHandling = [];
      if (whose === null) return;
    }
    const theirs = (v: Voice): boolean => v.hands !== null && (whose === 'all' || v.hands === whose);
    for (const v of this.voices) if (theirs(v)) this.stop(v.sources);
    this.voices = this.voices.filter((v) => !theirs(v));
  }

  impact(surface: Surface, at: Vec3): void {
    this.count('impact');
    const d = this.distanceTo(at);
    const gain = SOUND.level.impact * noiseGain(d, 40, SOUND.halfAtM.impact);
    this.positioned([this.source(`impact-${surface}`, gain)], at, d, SOUND.send.noise, null);
  }

  /** Our own empty shell reaches the floor. */
  shell(): void {
    this.plain('shell', SOUND.level.own.shell, SOUND.send.own / 2, 0.38 + Math.random() * 0.1);
  }

  /** Confirmed by the server. */
  hit(kind: 'body' | 'armour' | 'head'): void {
    this.count(`hit-${kind}`);
    this.plain(`hit-${kind}`, SOUND.level.hit);
  }

  /** Our knife went in. Confirmed by the server. */
  sliced(): void {
    this.count('hit-knife');
    this.plain('hit-knife', SOUND.level.hit);
  }

  kill(): void {
    this.count('kill');
    this.plain('kill', SOUND.level.kill, 0, 0.06);
  }

  /** We were hit. */
  hurt(): void {
    this.count('hurt');
    this.plain('hurt', SOUND.level.hurt);
  }

  /** The bomb beeps. Everybody nearby hears where it is. */
  beep(at: Vec3): void {
    this.count('beep');
    const d = this.distanceTo(at);
    const gain = SOUND.level.beep * noiseGain(d, SOUND.range.beep);
    if (gain > 0) this.positioned([this.source('bomb-beep', gain)], at, d, SOUND.send.noise, null);
  }

  /** It goes off. The whole map hears it. */
  explosion(at: Vec3): void {
    this.count('explosion');
    const d = this.distanceTo(at);
    const near = shotLayers(d);
    this.positioned([this.source('bomb-blast', SOUND.level.blast * Math.max(0.35, near.body))], at, d, SOUND.send.shot, null);
    this.tail('bomb', 'bomb-rumble', SOUND.level.blast * 0.8, 0, 6000);
  }

  /** Our own hand pulls the pin. */
  pin(): void {
    this.count('pin');
    this.plain('pistol-mag-out', SOUND.level.own.reload, 0, 0.05, 1.5);
  }

  /** A grenade meets a wall or the floor. fast: metres per second. */
  clink(at: Vec3, fast: number): void {
    this.count('clink');
    const d = this.distanceTo(at);
    const gain = SOUND.level.clink * Math.min(1, fast / 6) * noiseGain(d, SOUND.range.clink);
    if (gain > 0) this.positioned([this.source('shell', gain, 0, 0.55), this.source('impact-metal', gain * 0.35, 0, 1.3)], at, d, SOUND.send.noise, null);
  }

  /** A grenade or a flashbang goes off. The recording of the bomb, played faster, and the crack of a gun in front of it. */
  bang(slot: ThrownSlot, at: Vec3): void {
    this.count(slot === GRENADE ? 'grenade' : 'flash');
    const d = this.distanceTo(at);
    const near = shotLayers(d);
    const flash = slot === FLASHBANG;
    const level = flash ? SOUND.level.flash : SOUND.level.grenade;
    this.positioned([
      this.source('rifle-crack', level * near.crack * 1.4, 0, flash ? 0.9 : 0.5),
      this.source('bomb-blast', level * Math.max(0.22, near.body) * (flash ? 0.6 : 1), 0, flash ? 2.4 : 1.45),
    ], at, d, SOUND.send.shot, null);
  }

  /** The ears ring after a flashbang: a thin tone that dies away. */
  ringing(ms: number): void {
    this.count('ringing');
    const { ctx } = this;
    if (!ctx) return;
    const seconds = ms / 1000;
    const level = new GainNode(ctx, { gain: 0 });
    level.gain.setValueAtTime(SOUND.level.ring * Math.min(1, ms / 1500), ctx.currentTime);
    level.gain.exponentialRampToValueAtTime(0.0004, ctx.currentTime + seconds);
    level.connect(this.master);
    for (const frequency of [3520, 3533]) {
      const tone = new OscillatorNode(ctx, { frequency });
      tone.connect(level);
      tone.start();
      tone.stop(ctx.currentTime + seconds);
    }
  }

  /** start: the round goes live. planted and defused: news about the bomb for everybody. */
  signal(what: 'start' | 'won' | 'lost' | 'planted' | 'defused'): void {
    this.count(what);
    this.plain(`signal-${what}`, SOUND.level.signal);
  }
}
