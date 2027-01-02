import { HALF_TICKS, leftToDefuse, PLANT_TICKS } from '../../shared/bomb.ts';
import { SOUND, TEAM_BOT, TEAM, teamOf, TICK_RATE, type Team } from '../../shared/config.ts';
import type { Vec3 } from '../../shared/map.ts';
import { navOf, type Nav } from '../../shared/nav.ts';
import { shotRandom } from '../../shared/rng.ts';
import { eyeHeight } from '../../shared/movement.ts';
import { canHear } from '../audibility.ts';
import type { Simulation } from '../simulation.ts';
import { flat, sitesOf, type Door, type Post, type Site } from './sites.ts';

const ticks = (ms: number): number => Math.round((ms / 1000) * TICK_RATE);
/** Rough walking speed, for estimates of time. */
const PACE = 4.8;

/** What the team wants one bot to do. How it gets there, looks and fights is up to the bot. */
export interface Order {
  to: Vec3;
  watch: Vec3[];
  task: 'plant' | 'defuse' | null;
  /** Do it now, whoever is around. */
  urgent: boolean;
  /** Has a place to keep, so it does not run after every noise. */
  stay: boolean;
}

interface Report {
  at: Vec3;
  tick: number;
}

const place = (p: { x: number; y: number; z: number }): Vec3 => [p.x, p.y, p.z];

/**
 * The plan of one team, made twice a second for its bots. It knows only what team-mates see, with the delay
 * of somebody saying it aloud, and what everybody is told. A person is never given orders: the bots follow them.
 */
export class Squad {
  private readonly team: Team;
  private readonly random: () => number;
  private life = -1;
  private nextPlan = 0;
  private bombState = '';
  private readonly orders = new Map<number, Order>();
  private readonly reports = new Map<number, Report>();
  private readonly told = new Map<number, number>();
  /** Attackers: where they go this round, by which ways, and when they stop waiting. */
  private site!: Site;
  private door = new Map<number, Door>();
  private goAt = 0;
  private gone = false;
  private lastSites: Site[] = [];
  /** Defenders: who looks after which zone. */
  private post = new Map<number, { site: Site; post: Post; since: number }>();
  private lone: number | null = null;
  private defuser: number | null = null;
  /** Attackers: one of them has heard somebody at the planted bomb. */
  private touched = false;
  /** Without a bomb: where everybody looks next, and until when. */
  private readonly roam = new Map<number, { to: Vec3; watch: Vec3[]; until: number }>();

  constructor(team: Team, seed: number) {
    this.team = team;
    this.random = shotRandom(seed, 71, team);
  }

  orderFor(seat: number): Order | null {
    return this.orders.get(seat) ?? null;
  }

  private pick = <T>(all: readonly T[]): T => all[Math.floor(this.random() * all.length)]!;

  /** Call as often as you like: it works once per step at most, and plans anew only twice a second. */
  think(sim: Simulation): void {
    if (sim.match.life !== this.life) this.newRound(sim);
    this.listen(sim);
    const { bomb } = sim.match;
    if (bomb.state !== this.bombState) {
      this.bombState = bomb.state;
      this.nextPlan = sim.tick;
      this.defuser = null;
    }
    if (sim.tick < this.nextPlan) return;
    this.nextPlan = sim.tick + ticks(500);
    const nav = navOf(sim.map);
    const bots = sim.alive(this.team).filter((s) => sim.players[s]!.bot);
    for (const s of this.orders.keys()) if (!bots.includes(s)) this.orders.delete(s);
    if (bots.length === 0) return;
    if (!sim.classic) return this.hunt(sim, nav, bots);
    if (sim.attackers === this.team) this.attack(sim, nav, bots);
    else this.defend(sim, nav, bots);
  }

  private openSites(sim: Simulation): Site[] {
    return sitesOf(sim.map).filter((s) => s.zone !== sim.layout.closed);
  }

  /** Team-mates call out what they see. It takes them a moment. */
  private listen(sim: Simulation): void {
    const delay = ticks(TEAM_BOT.callMs);
    const marks = sim.marksFor(this.team);
    for (const m of marks) {
      if (!m.seen) continue;
      const since = this.told.get(m.seat) ?? sim.tick;
      this.told.set(m.seat, since);
      if (sim.tick - since >= delay) this.reports.set(m.seat, { at: [m.x, 0, m.z], tick: sim.tick });
    }
    for (const s of this.told.keys()) if (!marks.some((m) => m.seat === s)) this.told.delete(s);
    for (const [s, r] of this.reports) if (sim.players[s]!.state.hp <= 0 || sim.tick - r.tick > ticks(TEAM_BOT.reportMs)) this.reports.delete(s);
  }

  /** How many enemies were reported near a zone lately. */
  private seenNear(site: Site): number {
    return [...this.reports.values()].filter((r) => flat(r.at, site.middle) < TEAM_BOT.nearM).length;
  }

  private newRound(sim: Simulation): void {
    this.life = sim.match.life;
    this.orders.clear();
    this.reports.clear();
    this.told.clear();
    this.door.clear();
    this.post.clear();
    this.gone = false;
    this.lone = null;
    this.defuser = null;
    this.touched = false;
    this.nextPlan = sim.tick;
    this.roam.clear();
    if (!sim.classic) return;
    const open = this.openSites(sim);
    if (sim.attackers === this.team) {
      // Never the same one three times in a row.
      const [a, b] = this.lastSites.slice(-2);
      const choice = a && a === b ? open.filter((s) => s !== a) : open;
      this.setSite(sim, this.pick(choice.length > 0 ? choice : open));
      this.lastSites.push(this.site);
      const start = sim.match.phaseEndTick;
      const { rush, slow } = TEAM_BOT;
      const kind = this.random();
      const wait = kind < rush ? 0 : kind < rush + slow ? sim.match.liveTicks * (0.35 + 0.2 * this.random()) : ticks(9000 + 9000 * this.random());
      this.goAt = start + wait;
      this.gone = wait === 0;
      const bots = sim.alive(this.team).filter((s) => sim.players[s]!.bot && sim.match.bomb.seat !== s);
      if (sim.alive(this.team).length >= 4 && this.random() < TEAM_BOT.lone) this.lone = this.pick(bots) ?? null;
      return;
    }
    this.setUp(sim, open);
  }

  // ---- Without a bomb

  /** Goes where enemies were reported, and otherwise through the map in two groups. */
  private hunt(sim: Simulation, nav: Nav, bots: number[]): void {
    const sites = sitesOf(sim.map);
    const spots = sites.flatMap((s) => s.posts);
    const news = [...this.reports.values()].map((r) => r.at);
    bots.forEach((s, i) => {
      const me = place(sim.players[s]!.state);
      if (news.length > 0) {
        const at = news.reduce((a, b) => (nav.walk(me, b) < nav.walk(me, a) ? b : a));
        return this.orders.set(s, { to: at, watch: [[at[0], at[1] + 1.4, at[2]]], task: null, urgent: false, stay: false });
      }
      let now = this.roam.get(s);
      if (!now) {
        // The first way leads both groups to different parts of the map.
        const site = sites[(i + Math.floor(this.random() * 2)) % sites.length]!;
        now = { to: site.middle, watch: [], until: Infinity };
      } else if (flat(me, now.to) < 1.5 && now.until === Infinity) now.until = sim.tick + ticks(1500 + 3500 * this.random());
      else if (sim.tick > now.until) {
        const away = spots.filter((p) => flat(p.at, me) > 10);
        const next = this.pick(away.length > 0 ? away : spots);
        now = { to: next.at, watch: next.watch, until: Infinity };
      }
      this.roam.set(s, now);
      return this.orders.set(s, { to: now.to, watch: now.watch, task: null, urgent: false, stay: false });
    });
  }

  // ---- Attackers

  /** Every attacker gets a way in. Two groups come from two sides when there is a second way that is not much longer. */
  private setSite(sim: Simulation, site: Site): void {
    this.site = site;
    this.door.clear();
    const nav = navOf(sim.map);
    const mates = sim.seats.filter((s) => teamOf(s) === this.team);
    const from = place(sim.players[mates[0]!]!.state);
    const long = site.doors.map((d) => ({ d, far: nav.walk(from, d.gather) + nav.walk(d.gather, site.middle) })).sort((a, b) => a.far - b.far);
    const good = long.filter((l) => l.far < long[0]!.far * 1.5 + 4).map((l) => l.d);
    const main = this.pick(good.slice(0, 2)) ?? good[0];
    const second = good.find((d) => d !== main);
    const split = second && mates.length >= 3 && this.random() < TEAM_BOT.split;
    mates.forEach((s, i) => {
      const d = split && i % 2 ? second : main;
      if (d) this.door.set(s, d);
    });
  }

  private attack(sim: Simulation, nav: Nav, bots: number[]): void {
    const { match, tick } = sim;
    const { bomb } = match;
    if (bomb.state === 'planted') return this.guardBomb(sim, nav, bots);
    const left = match.phase === 'freeze' ? match.liveTicks : match.phaseEndTick - tick;
    const carrier = bomb.state === 'carried' ? bomb.seat : null;
    const lead = carrier !== null && !sim.players[carrier]!.bot ? carrier : null;
    if (lead !== null) this.followPerson(sim, nav, lead);

    let fetcher: number | null = null;
    if (bomb.state === 'dropped') {
      const at = place(bomb);
      const far = (s: number): number => nav.walk(place(sim.players[s]!.state), at);
      fetcher = [...bots].sort((a, b) => far(a) - far(b))[0]!;
      // Somebody close by picks it up themselves.
      const person = sim.alive(this.team).some((s) => !sim.players[s]!.bot && flat(place(sim.players[s]!.state), at) < 7);
      const early = match.phase === 'freeze' || match.liveTicks - left < ticks(6000);
      if (person && early) fetcher = null;
    }

    if (!this.gone) {
      const here = bots.filter((s) => s !== this.lone && this.door.has(s));
      const ready = here.filter((s) => flat(place(sim.players[s]!.state), this.door.get(s)!.gather) < 3.5);
      const person = lead !== null && flat(place(sim.players[lead]!.state), this.site.middle) < 15;
      const contact = this.seenNear(this.site) > 0;
      if ((tick >= this.goAt && ready.length >= here.length * 0.7) || tick >= this.goAt + ticks(9000) || person || contact || left < ticks(TEAM_BOT.lastCallMs)) this.gone = true;
    }

    const posts = [...this.site.posts].sort((a, b) => flat(a.at, this.site.middle) - flat(b.at, this.site.middle));
    bots.forEach((s, i) => {
      const at = place(sim.players[s]!.state);
      const door = this.door.get(s);
      const inside: Vec3[] = [[this.site.middle[0], this.site.middle[1] + 1.4, this.site.middle[2]]];
      if (s === fetcher) return this.orders.set(s, { to: place(bomb), watch: [], task: null, urgent: true, stay: false });
      if (s === carrier) {
        const plant = this.orders.get(s)?.task === 'plant' ? this.orders.get(s)!.to : this.pick(this.site.plants);
        const travel = (nav.walk(at, plant) / PACE) * TICK_RATE;
        const late = left < travel + PLANT_TICKS + ticks(5000);
        const go = this.gone || late || !door;
        return this.orders.set(s, go
          ? { to: plant, watch: inside, task: 'plant', urgent: late, stay: false }
          : { to: door.gather, watch: [door.at], task: null, urgent: false, stay: true });
      }
      if (this.gone || !door || s === this.lone) {
        const post = posts[(i * 2 + (s % TEAM.size)) % Math.max(1, posts.length)];
        return this.orders.set(s, { to: post?.at ?? this.site.middle, watch: post?.watch ?? inside, task: null, urgent: false, stay: false });
      }
      // Beside each other, not inside each other.
      const near = nav.reachable().filter((p) => flat(p, door.gather) < 2.6 && Math.abs(p[1] - door.gather[1]) < 0.4);
      const kept = this.orders.get(s);
      const to = kept?.stay && flat(kept.to, door.gather) < 2.7 ? kept.to : (this.pick(near) ?? door.gather);
      return this.orders.set(s, { to, watch: [[door.at[0], door.at[1] + 1.4, door.at[2]]], task: null, urgent: false, stay: true });
    });
  }

  /** A person with the bomb decides where to go. The bots see it from the way they walk. */
  private followPerson(sim: Simulation, nav: Nav, person: number): void {
    const at = place(sim.players[person]!.state);
    const spawn = sim.spawnOf(person);
    const home: Vec3 = [spawn.x, spawn.y, spawn.z];
    if (flat(at, home) < 8) return;
    const gain = (s: Site): number => nav.walk(home, s.middle) - nav.walk(at, s.middle);
    const best = this.openSites(sim).sort((a, b) => gain(b) - gain(a))[0]!;
    if (best !== this.site && gain(best) > gain(this.site) + 5) this.setSite(sim, best);
  }

  /** The bomb is planted: everybody takes another post, and at least one of them sees it. */
  private guardBomb(sim: Simulation, nav: Nav, bots: number[]): void {
    const { bomb } = sim.match;
    const at = place(bomb);
    const site = sitesOf(sim.map).find((s) => s.zone === bomb.zone) ?? this.site;
    const eyes: Vec3 = [at[0], at[1] + 0.8, at[2]];
    const free = site.posts.filter((p) => flat(p.at, at) > 3.5).map((p) => ({ p, sees: nav.clearView([p.at[0], p.at[1] + 1.6, p.at[2]], eyes) }));
    const taken = new Set<Post>();
    // Seconds before the end nobody can stop it any more, and it is better to be somewhere else.
    // Like everybody else, they know that somebody is at it only when they are near enough to hear it.
    const heard = sim.alive((1 - this.team) as Team).some((s) => {
      const { x, y, z, use } = sim.players[s]!.state;
      return use > 0 && bots.some((b) => {
        const ear = sim.players[b]!.state;
        return canHear(sim.map.solids, [ear.x, ear.y + eyeHeight(ear.crouch), ear.z], 'defuse', [x, y + SOUND.sourceHeight, z]);
      });
    });
    this.touched ||= heard;
    // Half of the work may be done by then, and the other half takes less time.
    const leave = bomb.endTick - sim.tick < (this.touched ? HALF_TICKS : ticks(5000)) && !heard;
    bots.forEach((s, i) => {
      const now = this.orders.get(s);
      if (leave) {
        const far = nav.reachable().filter((p) => flat(p, at) > 20);
        const me = place(sim.players[s]!.state);
        if (far.length > 0 && flat(now?.to ?? at, at) < 20) {
          const some = Array.from({ length: 12 }, () => this.pick(far)).sort((a, b) => nav.walk(me, a) - nav.walk(me, b));
          this.orders.set(s, { to: some[0]!, watch: [], task: null, urgent: true, stay: false });
        }
        return;
      }
      const kept = free.find((f) => now?.stay && flat(f.p.at, now.to) < 0.5 && !taken.has(f.p));
      const best = kept ?? free.filter((f) => !taken.has(f.p) && (i > 0 || f.sees)).sort((a, b) => flat(a.p.at, place(sim.players[s]!.state)) - flat(b.p.at, place(sim.players[s]!.state)))[0];
      if (!best) return;
      taken.add(best.p);
      this.orders.set(s, { to: best.p.at, watch: best.sees ? [eyes, ...best.p.watch] : best.p.watch, task: null, urgent: false, stay: true });
    });
  }

  // ---- Defenders

  /** Spreads the team over the open zones. Which zone gets more of them changes from round to round. */
  private setUp(sim: Simulation, open: Site[]): void {
    const bots = sim.alive(this.team).filter((s) => sim.players[s]!.bot);
    const order = this.random() < 0.5 ? open : [...open].reverse();
    bots.forEach((s, i) => this.giveSite(s, order[i % order.length]!, sim.tick));
  }

  private giveSite(seat: number, site: Site, tick: number): void {
    const taken = [...this.post.values()].map((p) => p.post);
    const free = site.posts.filter((p) => !taken.includes(p));
    const post = this.pick(free.slice(0, 6)) ?? site.posts[0];
    if (post) this.post.set(seat, { site, post, since: tick });
  }

  private defend(sim: Simulation, nav: Nav, bots: number[]): void {
    const { bomb } = sim.match;
    if (bomb.state === 'planted') return this.retake(sim, nav, bots);
    const open = this.openSites(sim);
    const hot = open.map((site) => ({ site, n: this.seenNear(site) })).sort((a, b) => b.n - a.n)[0]!;
    const enough = Math.min(TEAM_BOT.rotateAt, sim.alive((1 - this.team) as Team).length);
    for (const s of bots) {
      if (!this.post.has(s)) this.giveSite(s, this.pick(open), sim.tick);
      const mine = this.post.get(s)!;
      const others = bots.filter((o) => o !== s && this.post.get(o)?.site === mine.site).length;
      // Help where the enemies are. One stays behind until the bomb is planted.
      if (hot.n >= enough && mine.site !== hot.site && (others > 0 || bots.length <= 2 || hot.n >= 3)) this.giveSite(s, hot.site, sim.tick);
      else if (sim.tick - mine.since > ticks(TEAM_BOT.keepPostMs) && this.random() < 0.04) this.giveSite(s, mine.site, sim.tick);
      const { post } = this.post.get(s)!;
      this.orders.set(s, { to: post.at, watch: post.watch, task: null, urgent: false, stay: true });
    }
  }

  private retake(sim: Simulation, nav: Nav, bots: number[]): void {
    const { bomb } = sim.match;
    const at = place(bomb);
    const far = new Map(bots.map((s) => [s, nav.walk(place(sim.players[s]!.state), at)]));
    const left = bomb.endTick - sim.tick;
    const nearest = [...bots].sort((a, b) => far.get(a)! - far.get(b)!)[0]!;
    const person = sim.alive(this.team).find((s) => !sim.players[s]!.bot && flat(place(sim.players[s]!.state), at) < 4);
    if (this.defuser === null || !bots.includes(this.defuser) || far.get(this.defuser)! > far.get(nearest)! + 6) this.defuser = nearest;
    const slack = left - leftToDefuse(bomb) - (far.get(this.defuser)! / PACE) * TICK_RATE;
    // Somebody at the bomb may do it, as long as there is time.
    const leaveIt = person !== undefined && slack > ticks(3000);
    const site = sitesOf(sim.map).find((s) => s.zone === bomb.zone);
    const posts = [...(site?.posts ?? [])].filter((p) => flat(p.at, at) < 9);
    bots.forEach((s, i) => {
      if (s === this.defuser && !leaveIt) {
        this.orders.set(s, { to: at, watch: site?.posts[0]?.watch ?? [], task: 'defuse', urgent: slack < ticks(4000), stay: false });
        return;
      }
      const post = posts[(i * 3 + s) % Math.max(1, posts.length)];
      this.orders.set(s, { to: post?.at ?? at, watch: post?.watch ?? [], task: null, urgent: false, stay: false });
    });
  }
}

const squads = new WeakMap<Simulation, [Squad, Squad]>();
export function squadOf(sim: Simulation, team: Team): Squad {
  let both = squads.get(sim);
  if (!both) squads.set(sim, (both = [new Squad(0, sim.seed ^ 0x51ed), new Squad(1, sim.seed ^ 0x51ed)]));
  return both[team];
}
