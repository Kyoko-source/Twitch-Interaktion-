// The chickens at the bottom of the stream: one for everybody who writes in the chat, with hats,
// duels, the fox, the raid bus, the police and the hunter; the wedding, the sub party and the UFO are in flock-shows.js, affairs and the tank in flock-drama.js, funerals and the rain of grain in flock-events.js, eggs, chicks and karaoke in flock-family.js, the two scenes that fill the whole picture in flock-finale.js. Data from backend/app/twitch_bot_flock.py. Drawn on a strip
// 1920 wide, and only while there is something to see, so Streamlabs has nothing to do otherwise.
import { COLORS, Chicken, GROUND, H, W, clamp, hash, mix, rand, stepTo } from "./flock-base.js";
import { Affair, BACK, Revenge } from "./flock-drama.js";
import { Feast, Funeral } from "./flock-events.js";
import { Families, Karaoke } from "./flock-family.js";
import { Night, Nuke } from "./flock-finale.js";
import { Grill } from "./flock-grill.js";
import { Idle } from "./flock-idle.js";
import { Train } from "./flock-train.js";
import { Swat, drawGear, drawRifle } from "./flock-swat.js";
import { Zilla } from "./flock-zilla.js";
import { Star, Ufo, Wedding } from "./flock-shows.js";

const FRAME = 1000 / 31;
const DRINKS = ["🍹", "🍺", "🥤", "🍾", "🧋"], CHEERS = ["Prost!", "Hicks!", "Party!", "Wuhu!", "Noch eins!"];

export class Flock {
  constructor(canvas, sound = () => {}) {
    this.canvas = canvas; this.ctx = canvas.getContext("2d"); this.sound = sound;
    this.birds = new Map(); this.guests = []; this.feathers = []; this.labels = new Map();
    this.duel = null; this.fox = null; this.bus = null; this.police = null; this.wanted = []; this.hunt = null; this.blood = []; this.pools = []; this.speaker = null; this.show = null; this.shows = []; this.onNews = () => {}; this.onBounty = () => {}; this.onBeam = () => {}; this.onBig = () => {}; this.big = null; this.party = false; this.zilla = null; this.idle = new Idle(this); this.ids = {}; this.scale = 1; this.first = true; this.seen = new Set();
    this.t = 0; this.last = 0; this.raf = 0; this.px = 1; this.wardrobe = new Map(); this.families = new Families(this); this.karaoke = new Karaoke(this); this.grill = new Grill(this);
    this.loop = this.loop.bind(this);
  }

  dispose() { cancelAnimationFrame(this.raf); this.raf = 0; }

  /** Once a second: what the server says. */
  update(data, scale = 1) {
    if (scale !== this.scale) { this.scale = scale; this.labels.clear(); }
    const list = data?.birds || [], names = new Set(list.map((b) => b.name));
    for (const [id, svg] of Object.entries(data?.wardrobe || {})) this.hang(id, svg);
    for (const b of list) {
      let bird = this.birds.get(b.name);
      if (!bird) {
        bird = new Chicken(b.name, this.first || b.sleeps ? rand(120, W - 120) : Math.random() < 0.5 ? -60 : W + 60);
        bird.acted = this.first ? b.acted : 0;
        this.birds.set(b.name, bird);
      }
      if (b.hat && bird.worn !== b.hat && !this.first) { bird.jumpAt = this.t; this.sound("pop"); }   // proudly shows the new one
      bird.worn = b.hat || ""; bird.hats = b.hats || []; bird.bored = b.sleeps && !b.lurks; bird.sleeps = b.sleeps && !bird.held && (b.lurks || bird.idle?.what === "schlafen" && bird.idle.there); bird.leaves = false;
      bird.king = Boolean(b.king);   // Huhnzilla has won
      bird.label = b.shield?.length ? `🛡️${b.shield.map((what) => (what === "fox" ? "🦊" : "🛸")).join("")} ${b.name}` : b.name;
      if (b.lurks && !bird.lurks && !this.first) this.sound("pop");
      bird.lurks = Boolean(b.lurks); bird.drunk = b.drunk || 0;
      const fights = this.duel && (this.duel.a === bird || this.duel.b === bird);
      if (!fights && b.name !== data.duel?.a && b.name !== data.duel?.b) bird.cup = b.cup;   // the cup must not give away who wins
      if (b.act && b.acted !== bird.acted) {
        if (b.act === "tanz") bird.danceUntil = this.t + 4; else if (b.act === "trinken") { bird.shotAt = this.t; this.sound("gulp"); } else { bird.jumpAt = this.t; this.sound("pop"); }
      }
      bird.acted = b.acted; if (!bird.held) { bird.mate = b.mate || ""; bird.rides = b.rides || ""; bird.sad = Boolean(b.sad); }
      if (this.show?.prey !== bird) bird.alien = b.alien;   // only green once the UFO lets go
    }
    for (const bird of this.birds.values()) if (bird.king && !bird.label?.startsWith("🦖")) bird.label = `🦖 ${bird.label}`;
    const { duel, fox, bus, snipe, police = [], shows = [] } = data || {};
    this.zilla = data?.zilla || null;
    for (const s of shows) if (!this.seen.has(s.id)) { this.seen.add(s.id); if ((!this.first && s.age < 10) || s.what === "zilla") this.shows.push({ ...s, since: this.t }); }
    for (const p of police) if (!this.seen.has(p.id)) { this.seen.add(p.id); if (!this.first && p.age < 15) this.arrest(p.name); }
    if (snipe && snipe.id !== this.ids.snipe) { this.ids.snipe = snipe.id; if (!this.first && snipe.age < 8) this.startHunt(snipe); }
    if (duel && duel.id !== this.ids.duel) { this.ids.duel = duel.id; this.startDuel(duel); }
    if (bus && bus.id !== this.ids.bus) { this.ids.bus = bus.id; if (bus.age < 12) this.startBus(bus); }
    if (fox && fox.id !== this.ids.fox) { this.ids.fox = fox.id; if (!fox.end) this.startFox(fox); }
    if (this.fox && fox?.id === this.fox.id) this.foxNews(fox);
    for (const bird of this.birds.values()) if (!names.has(bird.name) && !this.taken(bird)) bird.leaves = true;
    if (!data) { this.show?.silence?.(); this.birds.clear(); this.guests = []; this.feathers = []; this.duel = this.fox = this.bus = this.police = this.hunt = this.show = null; this.wanted = []; this.shows = []; this.blood = []; this.pools = []; this.families.clear(); this.karaoke.clear(); this.grill.clear(); this.onBig(null); }
    this.families.update(data?.families || [], this.first); this.karaoke.update(data?.singer, this.first); this.grill.update(data?.grill);
    this.first = !data;   // switched on again: they are simply there
    if (!this.raf && this.alive()) { this.last = 0; this.raf = requestAnimationFrame(this.loop); }
  }

  /** A hat from the shop. Drawn once as a small picture, because scaling an SVG anew for every frame is slow. */
  hang(id, svg) {
    if (this.wardrobe.has(id)) return;
    const img = new Image();
    this.wardrobe.set(id, null);
    img.onload = () => {
      const c = document.createElement("canvas"); c.width = 200; c.height = 260;
      c.getContext("2d").drawImage(img, 0, 0, 200, 260);
      this.wardrobe.set(id, c);
    };
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }

  alive() { return this.birds.size > 0 || this.guests.length > 0 || Boolean(this.duel || this.fox || this.bus || this.police || this.hunt || this.show || this.shows.length || this.blood.length || this.pools.length || this.feathers.length || this.families.alive() || this.grill.alive()); }

  // ---- What happens ----

  /** In the middle of something; nothing else may happen to this chicken now. */
  taken(bird) {
    return Boolean(bird.held) || this.wanted.includes(bird) || [this.fox?.prey, this.police?.prey, this.hunt?.prey, this.hunt?.foe, this.duel?.a, this.duel?.b].includes(bird);
  }

  /** The chicken with this name, for a scene that cannot do without it. If it is not here yet, it comes in from the side. */
  call(name) {
    let bird = this.birds.get(name);
    if (!bird) { bird = new Chicken(name, Math.random() < 0.5 ? -60 : W + 60); this.birds.set(name, bird); }
    bird.leaves = false;
    return bird;
  }

  colorOf(name) { return COLORS[hash(name) % COLORS.length]; }

  /** One scene after the other, and not in the middle of something else. */
  nextShow() {
    const s = this.shows[0], names = s.names || (["bits", "night"].includes(s.what) ? [] : [s.name]), late = this.t - s.since;
    if (late > 30) { this.shows.shift(); return; }
    if (names.some((name) => this.birds.has(name) && this.taken(this.birds.get(name)))) return;
    if (late < 14 && (this.hunt || this.duel || this.police || this.bus)) return;
    this.shows.shift();
    const Scene = { wedding: Wedding, star: Star, ufo: Ufo, affair: Affair, revenge: Revenge, funeral: Funeral, bits: Feast, nuke: Nuke, night: Night, train: Train, swat: Swat, zilla: Zilla }[s.what];
    if (Scene) this.show = new Scene(this, ...names.map((name) => name && this.call(name)), s);
  }

  startDuel(duel) {
    const a = this.birds.get(duel.a), b = this.birds.get(duel.b);
    if (!a || !b || duel.age > 4) return;
    const left = a.x <= b.x ? a : b, right = left === a ? b : a, middle = clamp((a.x + b.x) / 2, 300, W - 300);
    for (const bird of [a, b]) { this.show?.drop(bird); bird.sleeps = false; bird.danceUntil = 0; bird.cup = false; bird.from = bird.x; bird.leaves = false; }
    this.duel = { a, b, left, right, middle, winner: duel.winner === a.name ? a : b, at: this.t - duel.age, hit: 0, done: false };
  }

  moveDuel() {
    const d = this.duel, t = this.t - d.at, k = clamp(t / 2, 0, 1), gap = 46 * this.scale;
    d.left.dir = 1; d.right.dir = -1;
    for (const [bird, side] of [[d.left, -1], [d.right, 1]]) {
      bird.sleeps = false;
      bird.x = bird.from + (d.middle + side * gap - bird.from) * k;
      bird.walking = k < 1;
      if (t > 2 && t < 6.5) { bird.x -= side * Math.max(0, Math.sin(t * 9 + side)) * 26 * this.scale; bird.hop = Math.abs(Math.sin(t * 8 + side)) * 34; }
      else bird.hop = 0;
    }
    if (t > 2 && t < 6.5 && t > d.hit) { d.hit = t + 0.45; this.puff(d.middle, GROUND - 50 * this.scale, 7, [d.left.color, d.right.color]); this.sound("cluck"); }
    if (t >= 6.5) {
      const loser = d.winner === d.a ? d.b : d.a;
      if (!d.done) { d.done = true; d.winner.cup = true; this.puff(loser.x, GROUND - 40 * this.scale, 16, [loser.color]); this.sound("splat"); }
      loser.fallen = true;
      d.winner.hop = Math.abs(Math.sin(t * 7)) * 30;
    }
    if (t >= 9) {
      for (const bird of [d.a, d.b]) { bird.fallen = false; bird.hop = 0; bird.rest = this.t + 1; }
      this.duel = null;
    }
  }

  startFox(fox) {
    const side = Math.random() < 0.5 ? -1 : 1;
    this.fox = { id: fox.id, side, x: side < 0 ? -170 : W + 170, dir: -side, at: this.t - fox.age, seconds: fox.seconds, need: fox.need, have: fox.have, end: "", prey: null, carries: false };
    this.sound("fox");
  }

  foxNews(fox) {
    const f = this.fox;
    f.have = fox.have;
    if (!fox.end || f.end) return;
    f.end = fox.end; f.endAt = this.t;
    if (fox.end === "geschnappt") f.prey = this.birds.get(fox.victim) || null;
    if (f.prey) this.show?.drop(f.prey);
    if (fox.end === "weg") this.sound("boo");
  }

  moveFox(dt) {
    const f = this.fox;
    f.speed = 0;
    if (!f.end) {   // sneaks closer, stopping again and again
      const k = clamp((this.t - f.at) / f.seconds, 0, 1), goal = f.side < 0 ? -170 + k * (W * 0.45) : W + 170 - k * (W * 0.45);
      if (Math.sin(this.t * 1.1) <= 0.55) { const step = clamp(goal - f.x, -130 * dt, 130 * dt); f.x += step; f.speed = Math.abs(step) > 0.1 ? 1 : 0; }
      f.dir = -f.side;
      if (this.t - f.at > f.seconds + 12) this.fox = null;   // no news any more
      return;
    }
    f.speed = 3;
    if (f.prey && !f.carries) {
      f.dir = Math.sign(f.prey.x - f.x) || 1;
      f.x += f.dir * 780 * dt;
      f.prey.danceUntil = 0; f.prey.hop = Math.abs(Math.sin(this.t * 14)) * 20;
      if (Math.abs(f.prey.x - f.x) < 70) { f.carries = true; this.puff(f.prey.x, GROUND - 40 * this.scale, 26, [f.prey.color]); this.sound("cluck"); this.sound("splat"); f.out = f.x < W / 2 ? -1 : 1; }
      return;
    }
    f.dir = f.prey ? f.out : f.end === "weg" ? f.side : -f.side;
    if (f.end === "leer") f.speed = 1.5;
    f.x += f.dir * (f.end === "leer" ? 330 : f.prey ? 520 : 720) * dt;
    if (f.carries) { f.prey.x = f.x + f.dir * 92 * this.scale; f.prey.hop = 26; f.prey.dir = -f.dir; }
    if (f.x < -260 || f.x > W + 260) { if (f.prey) this.birds.delete(f.prey.name); this.fox = null; }
  }

  startBus(bus) {
    this.bus = { x: -560, name: bus.name, people: bus.people, left: Math.min(30, Math.max(1, bus.people)), next: 0, stop: rand(W * 0.3, W * 0.5), phase: "in" };
    this.sound("honk");
  }

  moveBus(dt) {
    const b = this.bus;
    if (b.phase === "in") {
      b.x += Math.max(60, (b.stop - b.x) * 1.7) * dt;
      if (b.x >= b.stop - 2) { b.phase = "out"; b.next = this.t + 0.6; this.sound("honk"); }
    } else if (b.phase === "out") {
      if (this.t < b.next) return;
      if (!b.left) { b.phase = "away"; b.speed = 0; return; }
      b.left -= 1; b.next = this.t + (b.left ? 0.22 : 1.6);
      const guest = new Chicken(`gast${Math.random()}`, b.x + 168, Math.floor(rand(0, 4)));
      Object.assign(guest, { guest: true, size: 0.8, jumpAt: this.t, until: this.t + rand(70, 100), speed: rand(70, 130) });
      this.guests.push(guest);
      if (b.left % 3 === 0) this.sound("cluck");
    } else {
      b.speed = Math.min(900, b.speed + 420 * dt); b.x += b.speed * dt;
      if (b.x > W + 600) this.bus = null;
    }
  }

  /** Somebody got a timeout. One car at a time, the others wait for theirs. */
  arrest(name) {
    const known = this.birds.get(name);
    if (this.wanted.length >= 3 || (known && (this.hunt?.prey === known || this.wanted.includes(known) || this.police?.prey === known))) return;
    this.wanted.push(this.call(name));   // may be gone before it was ever seen
  }

  startPolice() {
    const prey = this.wanted.shift(), spot = clamp(prey.x, 170, W - 170), dir = spot > W / 2 ? 1 : -1;
    const cop = (lane) => Object.assign(new Chicken(`polizei${lane}`, 0, lane), { guest: true, color: "#5b86e0", hats: ["polizei"], speed: 150 });
    this.show?.drop(prey);
    Object.assign(prey, { held: true, sleeps: false, danceUntil: 0, fallen: false });
    this.police = { prey, spot, dir, x: dir > 0 ? -330 : W + 330, stop: spot - dir * 330, phase: "in", at: this.t, speed: 0, cops: [cop(0), cop(3)], out: 0, caught: false };
    this.sound("siren");
  }

  movePolice(dt) {
    const p = this.police, { prey, dir, cops } = p, s = this.scale, t = this.t - p.at, door = p.x - dir * 20;
    const go = (bird, x, speed) => stepTo(bird, x, speed * dt);
    const next = (phase) => { p.phase = phase; p.at = this.t; };
    Object.assign(prey, { sleeps: false, leaves: false, hop: 0 });
    if (p.phase === "in") {
      p.x += dir * Math.min(Math.max(70, Math.abs(p.stop - p.x) * 1.8) * dt, Math.abs(p.stop - p.x));
      if (go(prey, p.spot, 220)) { prey.dir = -dir; prey.hop = Math.abs(Math.sin(this.t * 16)) * 7; }   // trembles
      if (Math.abs(p.stop - p.x) < 1) next("out");
    } else if (p.phase === "out") {
      prey.walking = false; prey.hop = Math.abs(Math.sin(this.t * 16)) * 7;
      if (p.out < 2 && t > 0.4 + p.out * 0.5) { Object.assign(cops[p.out], { x: door, jumpAt: this.t }); p.out += 1; this.sound("cluck"); }
      let there = p.out === 2;
      for (let i = 0; i < p.out; i++) there = go(cops[i], prey.x + (i ? -dir : dir) * 66 * s, 250) && there;   // one on each side
      if (there) { cops[0].dir = -dir; cops[1].dir = dir; next("caught"); this.puff(prey.x, GROUND - 40 * s, 9, [prey.color]); this.sound("splat"); }
    } else if (p.phase === "caught") {
      p.caught = true;
      if (t > 1.3) next("back");
    } else if (p.phase === "back") {
      for (const bird of [cops[1], prey, cops[0]]) if (!bird.inside && go(bird, door, 165)) { bird.inside = true; this.sound("pop"); }
      if (prey.inside && cops.every((c) => c.inside)) { next("away"); this.sound("siren"); }
    } else if (t > 0.5) {
      p.speed = Math.min(950, p.speed + 480 * dt); p.x += dir * p.speed * dt;
      if (p.x < -400 || p.x > W + 400) { this.birds.delete(prey.name); this.police = null; }   // free again already: walks in anew
    }
  }

  /** "!snipe NAME": a hunter comes, aims and shoots. The chicken flies, with far too much blood. */
  startHunt({ by, name, shield, broken }) {
    if (this.hunt) return;
    let foe = null;
    if (shield) {   // a mod: it will hit whoever sent the hunter
      foe = this.call(by);
      this.show?.drop(foe);
    }
    const prey = this.call(name);
    if (this.wanted.includes(prey) || this.police?.prey === prey || this.fox?.prey === prey || this.show?.main.includes(prey)) return;
    this.show?.drop(prey);
    Object.assign(prey, { held: true, leaves: false, fallen: false });
    const spot = clamp(prey.x, 170, W - 170), dir = spot > W / 2 ? 1 : -1;
    this.sound("hunter");
    this.hunt = { by, foe, broken, guard: 0, prey, spot, dir, x: dir > 0 ? -120 : W + 120, stop: clamp(spot - dir * 640, 130, W - 130), phase: "in", at: this.t, lift: 0, step: 0 };
  }

  moveHunt(dt) {
    const h = this.hunt, { prey, dir } = h, s = this.scale, t = this.t - h.at;
    const next = (phase) => { h.phase = phase; h.at = this.t; };
    h.walks = false;
    if (h.foe && ["in", "aim", "block", "talk", "call"].includes(h.phase)) {   // strolls off, so that the beam does not hit the mod as well
      const side = h.spot + dir * 380, goal = side > 130 && side < W - 130 ? side : h.spot - dir * 380, way = goal - h.foe.x;
      Object.assign(h.foe, { held: true, sleeps: false, hop: 0, walking: Math.abs(way) > 3 });
      if (h.foe.walking) { h.foe.dir = Math.sign(way); h.foe.x += h.foe.dir * Math.min(Math.abs(way), 150 * dt); }
      else if (h.phase !== "in") h.foe.dir = Math.sign(h.spot - h.foe.x) || 1;
    }
    if (h.phase === "in" || h.phase === "aim") {   // it has no idea
      const way = h.spot - prey.x;
      prey.leaves = false; prey.walking = Math.abs(way) > 2; prey.hop = 0;
      if (prey.walking) { prey.sleeps = false; prey.dir = Math.sign(way); prey.x += prey.dir * Math.min(Math.abs(way), 200 * dt); }
    }
    if (h.phase === "in") {
      h.x += dir * Math.min(Math.abs(h.stop - h.x), 340 * dt); h.walks = true; h.step += dt * 11;
      if (Math.abs(h.stop - h.x) < 1 && !prey.walking) { next("aim"); this.sound("cock"); }
    } else if (h.phase === "aim") {
      h.lift = clamp(t / 0.6, 0, 1);
      if (t < 2.4) return;
      if (h.foe) { next("block"); this.sound("shot"); this.sound("shield"); Object.assign(prey, { sleeps: false, danceUntil: 0, dir: -dir }); return; }
      next("shot"); this.sound("shot"); this.sound("splat"); this.sound("cluck");
      Object.assign(prey, { sleeps: false, danceUntil: 0, walking: false, dir: -dir, spin: 0, hop: 0 });
      Object.assign(h, { vx: dir * 620, vy: 620, spurt: 0, told: false, rests: false });
      this.bleed(prey.x, GROUND - 48 * s, 170, dir);
      this.puff(prey.x, GROUND - 45 * s, 22, [prey.color]);
      if (h.broken) { this.sound("glass"); this.puff(prey.x, GROUND - 60 * s, 45, ["#9bd8ff", "#ffffff", "#57c8ff"]); }
    } else if (h.foe) this.moveBeam(dt, h, t, next);
    else if (h.phase === "shot") {
      if (!h.rests) {
        prey.x += h.vx * dt; h.vy -= 1250 * dt; prey.hop = Math.max(0, prey.hop + (h.vy * dt) / s); prey.spin += dir * 13 * dt;
        if (prey.x < 60 || prey.x > W - 60) { prey.x = clamp(prey.x, 60, W - 60); h.vx *= -0.4; this.bleed(prey.x, GROUND - (prey.hop + 40) * s, 40, -dir); this.sound("splat"); }
        if (prey.hop <= 0 && h.vy < 0) {
          this.sound("splat"); this.bleed(prey.x, GROUND - 20 * s, 60, dir); this.pools.push({ x: prey.x, size: 0, most: 95 * s, life: 9 });
          if (h.vy > -260) { h.rests = true; prey.hop = 0; prey.spin = dir * Math.PI * 0.95; } else { h.vy *= -0.4; h.vx *= 0.5; }
        }
      }
      if (t < 2.8 && t > h.spurt) { h.spurt = t + 0.05; this.bleed(prey.x, GROUND - (prey.hop + 40) * s, 7, h.rests ? 0 : -dir); }
      if (!h.told && t > 0.8) { h.told = true; this.onBounty({ by: h.by, name: prey.name, broken: h.broken }); }
      if (t > 2.2) h.lift = clamp(1 - (t - 2.2) / 0.5, 0, 1);
      if (t > 4.6) { this.puff(prey.x, GROUND - 25 * s, 14, [prey.color]); this.sound("pop"); this.birds.delete(prey.name); next("away"); h.soul = { x: prey.x, at: this.t }; }
    } else {
      h.walks = true; h.step += dt * 11; h.x -= dir * 340 * dt;
      if (h.x < -130 || h.x > W + 130) this.hunt = null;
    }
  }

  /** A mod was the target: the shield holds, then comes a short phone call and a beam from above. */
  moveBeam(dt, h, t, next) {
    const { prey, foe, dir } = h, s = this.scale;
    Object.assign(prey, { sleeps: false, walking: false, hop: 0 });
    h.guard = h.phase === "end" ? Math.max(0, h.guard - dt * 1.5) : 1;
    foe.leaves = false;
    if (["talk", "call", "lock", "beam", "end"].includes(h.phase) && (h.phase !== "talk" || t > 1)) {   // the hunter runs for it
      h.flees = true; h.lift = 0; h.walks = true; h.step += dt * 19; h.x -= dir * 560 * dt;
    }
    if (h.phase === "block") { if (t > 1.3) next("talk"); }
    else if (h.phase === "talk") { if (t > 2) { next("call"); this.sound("dial"); } }
    else if (h.phase === "call") {
      if (t < 2.8) return;
      next("lock"); this.sound("charge");
      Object.assign(foe, { held: true, sleeps: false, danceUntil: 0, walking: false, x: clamp(foe.x, 130, W - 130) });
      this.onBeam({ x: foe.x / W, fire: false });
    } else if (h.phase === "lock") {
      foe.hop = Math.abs(Math.sin(this.t * 17)) * 9;
      prey.dir = Math.sign(foe.x - prey.x) || 1;
      if (t > 1.3) { next("beam"); this.sound("ion"); this.onBeam({ x: foe.x / W, fire: true }); }
    } else if (h.phase === "beam") {
      foe.burnt = true; foe.hop = 18 + Math.sin(this.t * 40) * 5;
      if (this.feathers.length < 90) this.puff(foe.x + rand(-40, 40), GROUND - 30 * s, 3, ["#2b2b33", "#6fd0ff", foe.color]);
      if (t > 2.1) { next("end"); this.onBeam(null); this.onBounty({ by: h.by, name: prey.name, shield: true }); foe.hop = 0; h.ash = foe.x; }
    } else {
      if (t > 1.5 && !h.crumbled) { h.crumbled = true; this.puff(foe.x, GROUND - 30 * s, 45, ["#1d1d22", "#3a3a42", "#55555e"]); this.sound("pop"); this.birds.delete(foe.name); }
      if (t > 0.4) prey.hop = Math.abs(Math.sin(this.t * 7)) * 26;   // happy
      if (t > 3.6) { prey.held = false; prey.hop = 0; this.hunt = null; }
    }
  }

  drawBeam(ctx, h) {
    const { prey, foe } = h, s = this.scale, t = this.t - h.at, y = GROUND - 42 * s - (prey.hop || 0) * s;
    if (h.guard > 0) {
      const hit = h.phase === "block" ? Math.max(0, 1 - t / 0.7) : 0, r = (70 + hit * 10 + Math.sin(this.t * 4) * 2) * s, glow = ctx.createRadialGradient(prey.x, y, r * 0.3, prey.x, y, r);
      ctx.globalAlpha = h.guard * Math.min(1, 0.75 + hit);
      glow.addColorStop(0, "rgba(80,170,255,0.06)"); glow.addColorStop(0.75, `rgba(70,160,255,${0.22 + hit * 0.3})`); glow.addColorStop(1, "rgba(150,215,255,0.8)");
      ctx.fillStyle = glow; ctx.strokeStyle = "#9bd8ff"; ctx.lineWidth = 4 + hit * 5; ctx.beginPath(); ctx.arc(prey.x, y, r, 0, 7); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,0.75)"; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(prey.x, y, r * 0.82, -2.6, -1.9); ctx.stroke();
      if (hit) {   // the bullet bounces off
        const x = prey.x - h.dir * r, far = (1 - hit) * 420;
        ctx.strokeStyle = "#ffe36e"; ctx.lineWidth = 6; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(x - h.dir * far, y - far * 1.1); ctx.lineTo(x - h.dir * (far + 44), y - (far + 44) * 1.1); ctx.stroke();
        for (let i = 0; i < 9; i++) { const a = i * 0.7, d = r * 0.3 + (1 - hit) * 80; ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * d * 0.6, y + Math.sin(a) * d * 0.6); ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d); ctx.stroke(); }
      }
      ctx.globalAlpha = 1;
    }
    const says = h.phase === "talk" && t > 0.15 ? "Was soll das …?" : h.phase === "call" ? (t < 1 ? "📞 Tuut … tuut …" : "Hallo? Einmal Ionenstrahl, bitte.") : "";
    if (says) this.write(ctx, says, prey.x, GROUND - 176 * s, 42, "#1b1729", "#fff");
    if (h.phase === "call") {   // a small phone at the ear
      ctx.save(); ctx.translate(prey.x + prey.dir * 8 * s, GROUND - 58 * s + Math.sin(this.t * 9) * 2); ctx.scale(prey.dir * s * clamp(t * 4, 0, 1), s * clamp(t * 4, 0, 1)); ctx.rotate(0.35);
      ctx.fillStyle = "#15161c"; ctx.strokeStyle = "#f4f6fb"; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.rect(-9, -17, 18, 34); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#57c8ff"; ctx.fillRect(-6, -12, 12, 22); ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(6, -17); ctx.lineTo(6, -28); ctx.stroke();
      ctx.strokeStyle = "#8fe0ff"; for (const r of [8, 15]) { ctx.globalAlpha = (Math.sin(this.t * 8 - r) + 1) / 2; ctx.beginPath(); ctx.arc(6, -30, r, -2.4, -0.7); ctx.stroke(); }
      ctx.restore();
    }
    if (h.phase === "lock") {
      const r = (120 - t * 55) * s;
      ctx.strokeStyle = "#57c8ff"; ctx.lineWidth = 5; ctx.beginPath(); ctx.ellipse(foe.x, GROUND, r, r * 0.16, 0, 0, 7); ctx.ellipse(foe.x, GROUND, r * 0.55, r * 0.09, 0, 0, 7); ctx.stroke();
      this.emoji(ctx, "❗", foe.x + 44 * s, GROUND - 92 * s, 40 * s);
    }
    if (h.ash && h.phase === "end") {
      ctx.globalAlpha = clamp(3.6 - t, 0, 1); ctx.fillStyle = "rgba(15,12,20,0.75)"; ctx.beginPath(); ctx.ellipse(h.ash, GROUND + 3, 130 * s, 11 * s, 0, 0, 7); ctx.fill();
      if (h.crumbled) { ctx.fillStyle = "#34343c"; ctx.beginPath(); ctx.ellipse(h.ash, GROUND, 34 * s, 13 * s, 0, Math.PI, 0); ctx.fill(); }
      ctx.globalAlpha = 1;
    }
  }

  bleed(x, y, n, way) {
    for (let i = 0; i < n && this.blood.length < 600; i++) {
      const a = rand(-Math.PI, 0), v = rand(80, 760);
      this.blood.push({ x, y, vx: Math.cos(a) * v * 0.8 + way * rand(0, 380), vy: Math.sin(a) * v, r: Math.random() < 0.12 ? rand(8, 15) : rand(2, 7), color: ["#b80f0a", "#d4140e", "#8f0805", "#e8261c"][i % 4] });
    }
  }

  drawBlood(ctx, dt) {
    for (const p of this.pools) {
      p.life -= dt; p.size = Math.min(p.most, p.size + p.most * dt * 1.3);
      ctx.globalAlpha = clamp(p.life, 0, 1) * 0.92; ctx.fillStyle = "#980a06";
      ctx.beginPath(); ctx.ellipse(p.x, GROUND + 4, p.size, p.size * 0.11, 0, 0, 7); ctx.ellipse(p.x + p.size * 0.5, GROUND + 7, p.size * 0.75, p.size * 0.08, 0, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1; ctx.lineCap = "round";
    for (const b of this.blood) {
      b.vy += 1500 * dt; b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.y >= GROUND + 4) { b.gone = true; if (b.r > 5 && this.pools.length < 45) this.pools.push({ x: b.x, size: b.r, most: b.r * rand(1.6, 3.2), life: rand(5, 8) }); continue; }
      ctx.strokeStyle = b.color; ctx.lineWidth = b.r * 2; ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x - b.vx * 0.022, b.y - b.vy * 0.022); ctx.stroke();
    }
    this.blood = this.blood.filter((b) => !b.gone); this.pools = this.pools.filter((p) => p.life > 0);
  }

  drawHunt(ctx, h) {
    const { prey, dir } = h, s = 1.2 * this.scale, t = this.t - h.at, away = h.phase === "away" || h.flees, bang = h.phase === "shot" || h.phase === "block", face = away ? -dir : dir, kneel = h.lift * 26, swing = h.walks ? Math.sin(h.step) * 13 : 0;
    const kick = bang ? Math.max(0, 1 - t * 4) : 0, floor = GROUND + 2, target = GROUND - 48 * this.scale;
    const gunX = h.x + face * 20 * s, gunY = floor - (102 - kneel) * s, angle = h.lift ? Math.atan2(target - gunY, Math.abs(h.spot - gunX)) * h.lift - kick * 0.35 : 0.5;
    const tipX = gunX + face * Math.cos(angle) * 98 * s, tipY = gunY + Math.sin(angle) * 98 * s;
    ctx.save(); ctx.lineCap = ctx.lineJoin = "round";
    if (h.phase === "aim" && h.lift === 1) {   // laser and crosshair
      const x = prey.x + Math.sin(this.t * 5) * 9 * clamp(2 - t, 0, 1), y = target + Math.cos(this.t * 4) * 9 * clamp(2 - t, 0, 1), r = (34 + clamp(1.6 - t, 0, 1) * 50) * this.scale;
      ctx.strokeStyle = "rgba(255,40,40,0.55)"; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(tipX, tipY); ctx.lineTo(x, y); ctx.stroke();
      ctx.strokeStyle = "#ff2a2a"; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(x, y, r, 0, 7);
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { ctx.moveTo(x + a * r * 0.6, y + b * r * 0.6); ctx.lineTo(x + a * r * 1.4, y + b * r * 1.4); }
      ctx.stroke(); ctx.fillStyle = "#ff2a2a"; ctx.beginPath(); ctx.arc(x, y, 5, 0, 7); ctx.fill();
    }
    if (h.broken && h.phase === "aim") {   // a mod feels safe behind the shield, but this one flickers
      const r = 72 * this.scale, weak = 0.45 + Math.sin(this.t * 7) * 0.2;
      ctx.globalAlpha = weak; ctx.fillStyle = "rgba(70,160,255,0.3)"; ctx.strokeStyle = "#9bd8ff"; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(prey.x, GROUND - 42 * this.scale, r, 0, 7); ctx.fill(); ctx.stroke(); ctx.globalAlpha = 1;
    }
    if (h.broken && h.phase === "shot" && t < 2.6) this.write(ctx, "🛡️ Schild kaputt!", h.spot, GROUND - 200 * this.scale, 44, "#fff", "rgba(30,90,180,0.95)");
    ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.beginPath(); ctx.ellipse(h.x, floor, 40 * s, 6 * s, 0, 0, 7); ctx.fill();
    ctx.translate(h.x - face * kick * 14, floor); ctx.scale(face * s, s);
    ctx.strokeStyle = "#1d1a12"; ctx.lineWidth = 3;
    const shape = (color, draw) => { ctx.fillStyle = color; ctx.beginPath(); draw(); ctx.closePath(); ctx.fill(); ctx.stroke(); };
    for (const k of [-1, 1]) {   // legs, kneeling while he aims
      const foot = k * 9 + swing * k - (k < 0 ? h.lift * 22 : -h.lift * 12), knee = k < 0 ? -10 : 16 * h.lift + 6;
      ctx.strokeStyle = "#1d1a12"; ctx.lineWidth = 17; ctx.beginPath(); ctx.moveTo(k * 7, -56 + kneel); ctx.lineTo(knee, -28 + kneel * (k < 0 ? 0.9 : 0.1)); ctx.lineTo(foot, -7); ctx.stroke();
      ctx.strokeStyle = "#6b4a2b"; ctx.lineWidth = 12; ctx.stroke();
      ctx.strokeStyle = "#1d1a12"; ctx.lineWidth = 3; shape("#33241a", () => { ctx.moveTo(foot - 8, 0); ctx.lineTo(foot - 8, -13); ctx.lineTo(foot + 5, -13); ctx.lineTo(foot + 17, -4); ctx.lineTo(foot + 17, 0); });
    }
    ctx.translate(0, kneel);
    shape("#4f6b35", () => { ctx.moveTo(-19, -50); ctx.lineTo(-18, -100); ctx.quadraticCurveTo(0, -116, 18, -100); ctx.lineTo(20, -50); });   // coat
    ctx.fillStyle = "#33241a"; ctx.fillRect(-18, -66, 37, 7); ctx.fillStyle = "#ffd23f"; ctx.fillRect(1, -67, 9, 9);
    shape("#f0b98d", () => ctx.ellipse(4, -124, 17, 18, 0, 0, 7));   // head
    shape("#c4602a", () => { ctx.moveTo(-9, -120); ctx.quadraticCurveTo(-8, -98, 10, -96); ctx.quadraticCurveTo(24, -102, 21, -118); ctx.quadraticCurveTo(8, -110, -9, -120); });   // beard
    ctx.fillStyle = "#f0a27c"; ctx.beginPath(); ctx.ellipse(21, -122, 6, 5, 0, 0, 7); ctx.fill(); ctx.stroke();
    ctx.lineWidth = 3; ctx.fillStyle = "#1d1a12"; ctx.beginPath(); if (h.lift > 0.5 && !kick) { ctx.moveTo(8, -129); ctx.lineTo(15, -128); ctx.stroke(); } else { ctx.arc(12, -129, 2.6, 0, 7); ctx.fill(); }
    shape("#3c5428", () => { ctx.moveTo(-26, -134); ctx.quadraticCurveTo(0, -142, 33, -132); ctx.lineTo(31, -138); ctx.lineTo(20, -140); ctx.quadraticCurveTo(16, -164, 0, -160); ctx.quadraticCurveTo(-13, -164, -14, -141); ctx.lineTo(-26, -139); });   // hat
    ctx.strokeStyle = "#e23b3b"; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(-10, -146); ctx.quadraticCurveTo(-20, -164, -30, -168); ctx.stroke();
    ctx.translate(20, -102); ctx.rotate(angle);   // rifle and arms
    ctx.strokeStyle = "#1d1a12"; ctx.lineWidth = 3;
    shape("#7a4a22", () => { ctx.moveTo(-30, 2); ctx.lineTo(-30, 16); ctx.lineTo(-4, 8); ctx.lineTo(36, 7); ctx.lineTo(36, -2); ctx.lineTo(-6, -3); });
    shape("#3a3f4a", () => ctx.rect(30, -4, 68, 6)); shape("#22262e", () => ctx.rect(2, -15, 30, 8));
    for (const [a, b, c, d] of [[-24, -2, 2, 9], [-16, 2, 38, 9]]) { ctx.strokeStyle = "#1d1a12"; ctx.lineWidth = 14; ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.stroke(); ctx.strokeStyle = "#4f6b35"; ctx.lineWidth = 9; ctx.stroke(); ctx.fillStyle = "#f0b98d"; ctx.beginPath(); ctx.arc(c, d, 6, 0, 7); ctx.fill(); }
    ctx.restore();
    if (bang && t < 0.14) {
      ctx.fillStyle = "#ffe36e"; ctx.beginPath();
      for (let i = 0; i < 14; i++) { const r = (i % 2 ? 18 : 62) * s, a = (i / 14) * Math.PI * 2; ctx.lineTo(tipX + Math.cos(a) * r, tipY + Math.sin(a) * r); }
      ctx.fill();
      ctx.strokeStyle = "rgba(255,240,180,0.9)"; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(tipX, tipY); ctx.lineTo(h.spot, target); ctx.stroke();
    }
    if (bang && t > 0.1 && t < 2) for (let i = 0; i < 5; i++) { ctx.fillStyle = `rgba(220,220,225,${0.4 * (1 - t / 2)})`; ctx.beginPath(); ctx.arc(tipX + Math.sin(t * 3 + i) * 12, tipY - t * (28 + i * 14), (8 + i * 2 + t * 12) * s, 0, 7); ctx.fill(); }
    if (h.soul && this.t - h.soul.at < 2.6) { const k = (this.t - h.soul.at) / 2.6; ctx.globalAlpha = 1 - k; this.emoji(ctx, "👻", h.soul.x + Math.sin(k * 12) * 22, GROUND - 50 - k * 300, 64 * this.scale); ctx.globalAlpha = 1; }
  }

  puff(x, y, n, colors) {
    for (let i = 0; i < n && this.feathers.length < 120; i++) this.feathers.push({ x, y, vx: rand(-170, 170), vy: rand(-260, -60), r: rand(0, 6), vr: rand(-5, 5), life: rand(1, 2.2), color: colors[i % colors.length] });
  }

  /** Party mode: everybody dances, each in an own way, and drinks in between. */
  raves(bird) { return this.party && !bird.sings && !bird.held && !bird.lurks && !bird.leaves && !bird.fallen && bird.x > 60 && bird.x < W - 60 && this.fox?.prey !== bird && this.duel?.a !== bird && this.duel?.b !== bird && !bird.hats.includes("polizei"); }

  rave(bird) {
    const own = (bird.rhythm ??= hash(bird.name)), t = this.t + (own % 97) / 10, k = this.t * 8.4 + (own % 3) * 0.5, beat = Math.abs(Math.sin(k)), turn = t % 7.4;
    const drink = DRINKS[own % DRINKS.length];
    if (turn < 1.9) return { hop: 0, tilt: -0.5 * clamp(turn * 4, 0, 1) * clamp((1.9 - turn) * 4, 0, 1), drink, drinks: true };
    const cheer = turn < 3 ? CHEERS[(own + Math.floor(t / 7.4)) % CHEERS.length] : "";
    switch ((own + Math.floor(t / 7.4)) % 6) {
      case 0: return { hop: beat * 74, tilt: Math.sin(k) * 0.22, drink, cheer };                                        // pogo
      case 1: return { hop: beat * 9, tilt: 0.25 + Math.sin(k * 2) * 0.5, drink, cheer };                              // headbanging
      case 2: { const p = (k / (Math.PI * 2)) % 1.5; return p < 1 ? { hop: Math.sin(p * Math.PI) * 130, spin: -p * Math.PI * 2, cheer } : { hop: 0, tilt: 0, cheer }; }   // backflips
      case 3: return { hop: beat * 16, tilt: Math.sin(k) * 0.12, dx: Math.sin(k / 2) * 62, turn: Math.cos(k / 2) < 0, drink, cheer };   // shuffle
      case 4: return { hop: 0, head: Math.cos(k * 1.2), cheer };                                                       // spins on its head
      default: return { hop: beat * 24, tilt: Math.sin(k * 0.5) * 0.45, turn: Math.sin(k / 4) < 0, drink, cheer };     // sways
    }
  }

  drawNotes(ctx) {
    for (let i = 0; i < 9; i++) {
      const k = (this.t * 0.28 + i / 9) % 1, x = ((i * 0.37 + Math.floor(this.t * 0.28 + i / 9) * 0.23) % 1) * (W - 200) + 100;
      ctx.globalAlpha = Math.sin(k * Math.PI);
      this.write(ctx, i % 2 ? "♪" : "♫", x + Math.sin(k * 9 + i) * 26, GROUND - 90 - k * 260, 46, ["#ff5fd2", "#5fe3ff", "#ffe25f", "#8dff6a"][i % 4]);
    }
    ctx.globalAlpha = 1;
  }

  walk(bird, dt) {
    bird.walking = false;
    if (this.karaoke.walk(bird, dt) || this.grill.walk(bird, dt)) return;
    if (this.raves(bird)) {   // room to dance
      for (const other of this.birds.values()) if (other !== bird && Math.abs(other.x - bird.x) < 95 * this.scale) bird.x = clamp(bird.x + (Math.sign(bird.x - other.x) || (bird.name < other.name ? 1 : -1)) * 45 * dt, 70, W - 70);
      return;
    }
    if (this.carried(bird) || this.idle.walk(bird, dt) || this.follows(bird, dt)) return;
    if (bird.leaves) bird.target = bird.x < W / 2 ? -90 : W + 90;
    else if (bird.x > 70 && bird.x < W - 70 && (bird.sleeps || bird.danceUntil > this.t || bird.rest > this.t)) return;
    const way = bird.target - bird.x;
    bird.walking = true;
    bird.dir = Math.sign(way) || 1;
    bird.x += bird.dir * Math.min(Math.abs(way), bird.speed * (bird.leaves ? 2 : 1) * dt);
    if (Math.abs(way) < 3) { bird.rest = this.t + rand(1.5, 7); bird.target = rand(110, W - 110); }
  }

  /** During an affair it sits on somebody else's back. */
  carried(bird) {
    const other = bird.rides && this.birds.get(bird.rides);
    if (!other || bird.leaves || other.leaves || this.taken(other)) return false;
    Object.assign(bird, { x: other.x, dir: other.dir, hop: BACK + (bird.lane - other.lane) * 6 / this.scale });
    return true;
  }

  /** The other half of a couple, if both of them are out for a walk. */
  partner(bird) {
    const mate = bird.mate && this.birds.get(bird.mate);
    return mate && mate.mate === bird.name && !bird.leaves && !mate.leaves && !this.taken(bird) && !this.taken(mate) && !bird.sings && !mate.sings ? mate : null;
  }

  /** A couple strolls side by side: one leads, the other stays next to it. True if this one is being led. */
  follows(bird, dt) {
    const mate = this.partner(bird);
    if (!mate) return false;
    if (bird.name < mate.name) {   // leads, and waits for the other one
      if (Math.abs(mate.x - bird.x) > 130 * this.scale || mate.sleeps || mate.idle) bird.rest = Math.max(bird.rest, this.t + 0.2);
      return false;
    }
    if (bird.sleeps) return true;
    const spot = clamp(mate.x - 66 * this.scale, 10, W - 70), far = Math.abs(spot - bird.x);
    stepTo(bird, spot, Math.max(mate.speed, Math.min(260, far * 2)) * dt);
    if (far < 12) { bird.walking = mate.walking; bird.dir = mate.walking ? mate.dir : 1; if (!mate.walking) mate.dir = -1; }   // they look at each other
    return true;
  }

  drawCouples(ctx) {
    const s = this.scale, y = GROUND - 38 * s;
    for (const bird of this.birds.values()) {
      if (bird.held || bird.leaves) continue;
      if (bird.sad) this.emoji(ctx, "💔", bird.x + bird.dir * 42 * s, GROUND - 100 * s, (30 + Math.sin(this.t * 4) * 3) * s);
      if (bird.rides && bird.hop > 30) for (let i = 0; i < 3; i++) {
        const k = (this.t * 0.5 + i / 3) % 1;
        ctx.globalAlpha = Math.sin(k * Math.PI); this.emoji(ctx, "❤️", bird.x + Math.sin(k * 7 + i * 2) * 34 * s, GROUND - (110 + k * 90) * s, 26 * s);
      }
      ctx.globalAlpha = 1;
      const mate = this.partner(bird);
      if (!mate || bird.name < mate.name || this.party || Math.abs(mate.x - bird.x) > 95 * s) continue;
      const x = (bird.x + mate.x) / 2;
      ctx.lineCap = "round"; ctx.strokeStyle = "rgba(40,22,10,0.9)"; ctx.lineWidth = 11 * s;
      ctx.beginPath(); ctx.moveTo(x - 26 * s, y); ctx.quadraticCurveTo(x, y + 18 * s, x + 26 * s, y); ctx.stroke();   // wing in wing
      ctx.strokeStyle = bird.color; ctx.lineWidth = 7 * s; ctx.stroke();
      this.emoji(ctx, "❤️", x, GROUND - 142 * s, (26 + Math.sin(this.t * 5) * 4) * s);
    }
  }

  // ---- Drawing ----

  loop(now) {
    this.raf = requestAnimationFrame(this.loop);
    if (this.last && now - this.last < FRAME - 4) return;
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0.03;
    this.last = now; this.t += dt;
    const { canvas, ctx } = this, width = Math.round(canvas.clientWidth) || W;
    if (canvas.width !== width) { canvas.width = width; canvas.height = Math.round((H * width) / W); this.labels.clear(); }
    const px = this.px = width / W;
    ctx.setTransform(px, 0, 0, px, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const fighters = this.duel ? [this.duel.a, this.duel.b] : [];
    this.karaoke.move(dt); this.families.move(dt); this.grill.move(dt); this.idle.move();
    if (this.duel) this.moveDuel();
    if (this.bus) this.moveBus(dt);
    if (this.fox) this.moveFox(dt);
    if (this.hunt) this.moveHunt(dt);
    if (this.wanted.length && !this.police && !this.duel && !this.bus && !this.show?.main.includes(this.wanted[0])) this.startPolice();
    if (this.shows.length && !this.show) this.nextShow();
    if (this.show) this.show.move(dt);
    if (this.show?.jolt) ctx.translate(this.show.jolt.x, this.show.jolt.y);   // the ground shakes
    if (this.show?.over) this.show = null;
    if (this.police) this.movePolice(dt);
    if (this.police) this.drawPolice(ctx, this.police);
    if (this.bus) this.drawBus(ctx, this.bus);
    this.karaoke.back(ctx); this.families.back(ctx); this.grill.back(ctx);
    if (this.show) this.show.back(ctx);
    for (const guest of this.guests) if (this.t > guest.until) guest.leaves = true;
    const cops = this.police ? this.police.cops.slice(0, this.police.out) : [];
    const all = [...this.birds.values(), ...this.guests, ...cops].filter((b) => !b.inside).sort((a, b) => a.lane - b.lane || 0);
    const above = all.filter((b) => b.hop > 30 && (b.rides || this.show?.cheat === b || this.show?.mate === b));   // sits on somebody: drawn after them
    if (above.length) all.sort((a, b) => above.includes(a) - above.includes(b));
    for (const bird of all) {
      if (!fighters.includes(bird) && this.fox?.prey !== bird && !bird.held && !cops.includes(bird)) { bird.hop = 0; this.walk(bird, dt); }
      ctx.globalAlpha = bird.fade ?? 1; this.idle.back(ctx, bird); this.drawBird(ctx, bird, dt); this.idle.front(ctx, bird); ctx.globalAlpha = 1;
    }
    const left = (bird) => bird.leaves && (bird.x < -70 || bird.x > W + 70);
    for (const bird of all) if (left(bird)) this.birds.delete(bird.name);
    this.guests = this.guests.filter((g) => !left(g));
    this.drawCouples(ctx); this.families.front(ctx); this.karaoke.front(ctx); this.grill.front(ctx);
    if (this.show) this.show.front(ctx);
    if (this.fox) this.drawFox(ctx, this.fox);
    if (this.duel) this.drawDuel(ctx, this.duel);
    if (this.hunt) this.drawHunt(ctx, this.hunt);
    if (this.hunt?.foe) this.drawBeam(ctx, this.hunt);
    this.drawBlood(ctx, dt);
    if (this.party && this.birds.size) this.drawNotes(ctx);
    this.drawFeathers(ctx, dt);
    if (this.big && this.show?.whole) {
      const c = this.big, wide = Math.min(1280, Math.round(c.clientWidth) || W), full = (W * c.clientHeight) / (c.clientWidth || 1) || 1080, high = Math.round((wide * full) / W), g = c.getContext("2d");
      if (c.width !== wide || c.height !== high) { c.width = wide; c.height = high; }
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, wide, high); g.setTransform(wide / W, 0, 0, wide / W, 0, ((full - H) * wide) / W);
      this.show.whole(g, full);
    }
    if (!this.alive()) { ctx.clearRect(0, 0, W, H); cancelAnimationFrame(this.raf); this.raf = 0; }
  }

  /** Text is slow to draw, so each label is drawn once and then copied. */
  label(text, size, color = "#fff", back = "") {
    const key = `${text}|${size}|${color}`, found = this.labels.get(key);
    if (found) return found;
    if (this.labels.size > 150) this.labels.clear();
    const c = document.createElement("canvas"), x = c.getContext("2d"), font = `800 ${size * this.px}px Inter, system-ui, sans-serif`, pad = size * (back ? 0.7 : 0.4) * this.px;
    x.font = font;
    c.width = Math.ceil(x.measureText(text).width + pad * 2); c.height = Math.ceil(size * this.px * 1.6);
    x.font = font; x.textBaseline = "middle"; x.lineJoin = "round";
    if (back) { x.fillStyle = back; const r = c.height / 2; x.beginPath(); x.arc(r, r, r, Math.PI / 2, Math.PI * 1.5); x.arc(c.width - r, r, r, -Math.PI / 2, Math.PI / 2); x.fill(); }
    else { x.strokeStyle = "rgba(0,0,0,0.85)"; x.lineWidth = size * 0.24 * this.px; x.strokeText(text, pad, c.height / 2); }
    x.fillStyle = color; x.fillText(text, pad, c.height / 2);
    this.labels.set(key, c);
    return c;
  }

  write(ctx, text, x, y, size, color, back) {
    const c = this.label(text, size, color, back), w = c.width / this.px, h = c.height / this.px;
    ctx.drawImage(c, clamp(x - w / 2, 4, Math.max(4, W - w - 4)), Math.max(0, y - h), w, h);
  }

  emoji(ctx, sign, x, y, size) {
    const key = `emoji|${sign}`;
    let c = this.labels.get(key);
    if (!c) {
      c = document.createElement("canvas"); c.width = c.height = Math.ceil(90 * this.px);
      const g = c.getContext("2d");
      g.font = `${60 * this.px}px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText(sign, c.width / 2, c.height / 2);
      this.labels.set(key, c);
    }
    const w = size * 1.5;
    ctx.drawImage(c, x - w / 2, y - w / 2, w, w);
  }

  drawBird(ctx, bird, dt) {
    const s = this.scale * bird.size, t = this.t, dance = bird.danceUntil > t, j = t - bird.jumpAt;
    const bought = bird.worn && !bird.dress && !bird.guest && !(bird.lurks && bird.sleeps) && this.wardrobe.get(bird.worn);
    const hats = [bird.king && !bird.hats.includes("krone") && !bird.worn && "krone", ...bird.hats.filter((h) => h !== "krone" || !(bought || bird.dress || (bird.lurks && bird.sleeps))), bird.dress, bird.alien && "fühler", bird.lurks && bird.sleeps && "schlafmütze"], hat = ["schlafmütze", "krone", "polizei", "zylinder", "pfarrer", "stahlhelm", "sek"].some((h) => hats.includes(h)) || Boolean(bought);
    const jump = j >= 0 && j < 0.75 ? Math.sin((j / 0.75) * Math.PI) * 105 : 0;
    const rave = this.raves(bird) ? this.rave(bird) : null;
    const hop = (bird.hop || 0) + jump + (rave ? rave.hop : dance ? Math.abs(Math.sin(t * 9)) * 16 : 0);
    const floor = GROUND - 18 + bird.lane * 6, y = floor - hop * this.scale - (bird.lift || 0) * s, asleep = bird.sleeps && !bird.leaves && !rave, at = bird.x + (rave?.dx || bird.dx || 0) * s;
    if (bird.walking) bird.step += dt * (bird.speed / 60) * 9;
    const swing = bird.walking ? Math.sin(bird.step) : 0;
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.beginPath(); ctx.ellipse(at, floor + 1 - (bird.sings ? bird.lift || 0 : 0) * s, 26 * s, 5 * s, 0, 0, 7); ctx.fill();
    ctx.save();
    ctx.translate(at, y);
    ctx.scale(s * (rave ? (rave.turn ? -bird.dir : bird.dir) : dance && Math.sin(t * 4.5) > 0 ? -bird.dir : bird.dir), s);
    if (bird.spin) { ctx.translate(0, -40); ctx.rotate(bird.spin * bird.dir); ctx.translate(0, 40); }
    if (bird.tilt) ctx.rotate(bird.tilt);
    if (bird.drunk > 1 && !bird.held && !rave) ctx.rotate(Math.sin(t * 2.4 + bird.step * 0.2) * 0.05 * Math.min(bird.drunk, 4));   // too many shots
    if (bird.fallen) { ctx.translate(0, -80); ctx.rotate(Math.PI * 0.95); }
    if (rave?.head !== undefined) { ctx.translate(0, -76); ctx.rotate(Math.PI); ctx.scale(rave.head, 1); }
    if (rave?.spin) { ctx.translate(0, -40); ctx.rotate(rave.spin); ctx.translate(0, 40); }
    if (rave?.tilt) ctx.rotate(rave.tilt);
    if (dance && !rave) ctx.rotate(Math.sin(t * 9) * 0.2);
    ctx.lineWidth = 3.5; ctx.lineCap = "round"; ctx.lineJoin = "round";
    const low = asleep || bird.ducks, down = low ? 14 : 0;   // ducks: flat on the ground, but wide awake
    if (bird.lurks && asleep) { ctx.fillStyle = "#f4f1ff"; ctx.strokeStyle = "#9a93b8"; ctx.beginPath(); ctx.ellipse(-2, -2, 50, 11, 0, 0, 7); ctx.fill(); ctx.stroke(); }   // pillow
    if (!low) {   // legs
      ctx.strokeStyle = "#e08a1e";
      for (const side of [-1, 1]) {
        const foot = side * 6 + swing * side * 9;
        ctx.beginPath(); ctx.moveTo(side * 5, -16); ctx.lineTo(foot, 0); ctx.lineTo(foot + 8, 0); ctx.stroke();
      }
    }
    ctx.strokeStyle = "rgba(40,22,10,0.9)"; ctx.lineWidth = 2.5;
    const color = bird.burnt ? "#17171c" : bird.alien ? "#7ddc4a" : bird.color;
    ctx.fillStyle = bird.blinks ? mix(color, "#ff1808", bird.blinks * 0.92) : color;
    ctx.beginPath();   // tail, body and neck in one shape
    ctx.moveTo(-18, -38 + down); ctx.quadraticCurveTo(-42, -62 + down, -38, -34 + down); ctx.quadraticCurveTo(-34, -12 + down, -4, -13 + down);
    ctx.quadraticCurveTo(26, -13 + down, 27, -38 + down); ctx.lineTo(30, -60 + down); ctx.arc(19, -60 + down, 11, 0, Math.PI, true);
    ctx.quadraticCurveTo(6, -40 + down, -18, -38 + down); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.save(); ctx.translate(-4, -30 + down); ctx.rotate(dance || rave || hop > 8 ? -0.5 + Math.sin(t * 22) * 0.5 : 0.1);   // wing
    ctx.fillStyle = "rgba(0,0,0,0.15)"; ctx.beginPath(); ctx.ellipse(-3, 2, 15, 9, 0, 0, 7); ctx.fill(); ctx.restore();
    ctx.fillStyle = "#e23b3b";   // comb and wattle
    if (!hat) { ctx.beginPath(); ctx.arc(13, -72 + down, 4.5, 0, 7); ctx.arc(19, -74 + down, 5, 0, 7); ctx.arc(25, -71 + down, 4, 0, 7); ctx.fill(); }
    ctx.beginPath(); ctx.ellipse(30, -51 + down, 3, 5, 0, 0, 7); ctx.fill();
    const open = bird.roar !== undefined ? bird.roar : this.speaker && !bird.guest && this.speaker.name === bird.name ? this.speaker.open() : bird.sings ? this.karaoke.open(bird) : null;
    if (open === null) { ctx.fillStyle = "#f5a623"; ctx.beginPath(); ctx.moveTo(29, -64 + down); ctx.lineTo(41, -59 + down); ctx.lineTo(29, -55 + down); ctx.closePath(); ctx.fill(); }
    else this.drawBeak(ctx, open, down);
    if (asleep) { ctx.strokeStyle = "#222"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(22, -62 + down, 3.5, 0.2, Math.PI - 0.2); ctx.stroke(); }
    else { ctx.fillStyle = "#1c1410"; ctx.beginPath(); ctx.arc(23, -62 + down, 2.6, 0, 7); ctx.fill(); }
    if (!bird.burnt) this.drawHats(ctx, hats, down);
    if (hats.includes("sek")) drawGear(ctx, bird); else if (bird.rifle) drawRifle(ctx);
    if (!bird.burnt && bought) ctx.drawImage(bought, -6, -109 + down, 50, 65);   // the head of the drawing is at (50, 98) of 100 x 130
    if (bird.lurks && asleep) this.drawBlanket(ctx, bird);
    if (bird.bag) this.emoji(ctx, "🧳", 42, -15, 30);
    if (bird.sings && bird.lift) this.karaoke.drawMic(ctx);
    if (t - (bird.shotAt ?? -9) < 1.4) { ctx.save(); ctx.translate(44, -64); ctx.rotate(-0.9 + Math.sin(t * 14) * 0.05); this.emoji(ctx, "🥃", 0, 0, 24); ctx.restore(); }   // "!trinken"
    if (rave?.drink) {
      ctx.save();
      if (rave.drinks) { ctx.translate(46, -66); ctx.rotate(-0.75 + Math.sin(t * 14) * 0.06); } else { ctx.translate(36, -30); ctx.rotate(Math.sin(t * 8) * 0.25); }
      this.emoji(ctx, rave.drink, 0, 0, 27); ctx.restore();
    }
    ctx.restore();
    if (rave?.cheer && !bird.guest) this.write(ctx, rave.cheer, at + bird.dir * 46 * s, y - 112 * s, 25, "#ffe25f");
    if (bird.cup) this.emoji(ctx, "🏆", bird.x - bird.dir * 44 * s, y - 20 * s, 32 * s);
    if (!bird.guest && !bird.quiet && !bird.fallen && !bird.spin) this.write(ctx, bird.label || bird.name, at, y - ((bought ? 110 : hats.includes("zylinder") ? 108 : hats.includes("fühler") ? 100 : hats.includes("krone") ? 92 : 80) - down) * s - (3 - bird.lane) * 15, 21 * Math.max(0.8, this.scale), "#fff");
    if (asleep) {
      for (let i = 0; i < 3; i++) {
        const k = (t * 0.45 + i / 3 + bird.lane / 5) % 1;
        ctx.globalAlpha = Math.sin(k * Math.PI);
        this.write(ctx, i ? "z" : "Z", bird.x + bird.dir * (44 + k * 26) * s, y - (36 + k * 52) * s, 26, "#cfe4ff");
      }
      ctx.globalAlpha = 1;
    }
  }

  /** "!lurk": tucked in up to the neck. */
  drawBlanket(ctx, bird) {
    const [color, dots] = [["#4f7fe0", "#ffe25f"], ["#b0479e", "#ffd0ef"], ["#2f9b7a", "#d8ffe9"], ["#d9683a", "#ffe9c9"]][hash(bird.name) % 4], breath = Math.sin(this.t * 1.8) * 1.6;
    ctx.fillStyle = color; ctx.strokeStyle = "rgba(20,14,30,0.9)"; ctx.lineWidth = 2.5; ctx.beginPath();
    ctx.moveTo(-52, 1); ctx.quadraticCurveTo(-56, -30 - breath, -34, -37 - breath); ctx.quadraticCurveTo(-8, -33 - breath, 12, -38); ctx.lineTo(33, -36); ctx.quadraticCurveTo(44, -16, 42, 1); ctx.quadraticCurveTo(22, 6, 10, 1); ctx.quadraticCurveTo(-8, 7, -24, 1); ctx.quadraticCurveTo(-38, 6, -52, 1); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(-32, -33 - breath); ctx.quadraticCurveTo(-8, -29 - breath, 12, -34); ctx.lineTo(32, -32); ctx.stroke();   // turned down
    ctx.fillStyle = dots; for (const [x, y] of [[-38, -18], [-22, -8], [-14, -21], [2, -10], [16, -22], [28, -9]]) { ctx.beginPath(); ctx.arc(x, y, 3.4, 0, 7); ctx.fill(); }
  }

  /** Speaks: the beak goes up and down with the voice. */
  drawBeak(ctx, open, down) {
    ctx.save(); ctx.translate(28, -59.5 + down);
    if (open > 0.08) { ctx.fillStyle = "#7c1d1d"; ctx.beginPath(); ctx.moveTo(0, -4); ctx.lineTo(13, -open * 11); ctx.lineTo(12, open * 11); ctx.lineTo(0, 4); ctx.closePath(); ctx.fill(); }
    ctx.fillStyle = "#f5a623"; ctx.strokeStyle = "#8a5a00"; ctx.lineWidth = 1.2;
    for (const way of [-1, 1]) { ctx.save(); ctx.rotate(way * open * 0.72); ctx.beginPath(); ctx.moveTo(-1, way * 5.5); ctx.lineTo(17, way * 0.5); ctx.lineTo(-1, 0); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore(); }
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 2.5;
    for (const [i, r] of [24, 33, 42].entries()) { ctx.globalAlpha = clamp(open * 2 - i * 0.45, 0, 1); ctx.beginPath(); ctx.arc(2, 0, r, -0.5, 0.5); ctx.stroke(); }
    ctx.restore();
  }

  drawHats(ctx, hats, down) {
    ctx.save(); ctx.translate(0, down); ctx.lineJoin = "round";
    if (hats.includes("schal")) {
      const blow = Math.sin(this.t * 5);
      ctx.strokeStyle = "#d6246e"; ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(8, -46); ctx.quadraticCurveTo(18, -40, 29, -46); ctx.stroke();
      ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(11, -44); ctx.quadraticCurveTo(0, -38 + blow * 3, -12, -42 + blow * 5); ctx.stroke();
      ctx.strokeStyle = "#fff"; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(16, -47); ctx.lineTo(16, -39); ctx.moveTo(23, -47); ctx.lineTo(23, -39); ctx.stroke();
    }
    if (hats.includes("star")) {   // golden star glasses
      ctx.fillStyle = "#ffd23f"; ctx.strokeStyle = "#8a5a00"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(7, -65); ctx.lineTo(20, -64); ctx.stroke();
      ctx.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 5 : 12, a = (i / 10) * Math.PI * 2 - Math.PI / 2; ctx.lineTo(25 + Math.cos(a) * r, -62 + Math.sin(a) * r); } ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    if (hats.includes("zylinder")) {   // with a bow tie
      ctx.fillStyle = "#17171f"; ctx.strokeStyle = "#8d90a4"; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.rect(6, -103, 25, 32); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.ellipse(18, -70, 22, 4, 0, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#d8324a"; ctx.fillRect(6, -80, 25, 6);
      ctx.beginPath(); ctx.moveTo(25, -44); ctx.lineTo(15, -50); ctx.lineTo(15, -38); ctx.closePath(); ctx.moveTo(25, -44); ctx.lineTo(35, -50); ctx.lineTo(35, -38); ctx.closePath(); ctx.fill();
    }
    if (hats.includes("schleier")) {
      const blow = Math.sin(this.t * 3) * 4;
      ctx.fillStyle = "rgba(255,255,255,0.72)"; ctx.strokeStyle = "#fff"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(24, -74); ctx.quadraticCurveTo(-6, -80, -18, -50); ctx.quadraticCurveTo(-30, -24, -56 + blow, -8); ctx.lineTo(-14, -6); ctx.quadraticCurveTo(2, -36, 10, -62); ctx.closePath(); ctx.fill(); ctx.stroke();
      for (const [x, y, color] of [[8, -73, "#ff9ec4"], [16, -76, "#fff"], [24, -74, "#ff9ec4"]]) { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, 5.5, 0, 7); ctx.fill(); ctx.fillStyle = "#ffd23f"; ctx.beginPath(); ctx.arc(x, y, 2, 0, 7); ctx.fill(); }
    }
    if (hats.includes("pfarrer")) {
      ctx.fillStyle = "#17171f"; ctx.beginPath(); ctx.ellipse(18, -71, 25, 4.5, 0, 0, 7); ctx.fill(); ctx.beginPath(); ctx.arc(18, -72, 13, Math.PI, 0); ctx.fill();
      ctx.beginPath(); ctx.moveTo(5, -44); ctx.lineTo(29, -44); ctx.lineTo(27, -24); ctx.quadraticCurveTo(0, -10, -24, -18); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#fff"; ctx.fillRect(14, -47, 15, 6);
    }
    if (hats.includes("schlafmütze")) {
      ctx.fillStyle = "#4f7fe0"; ctx.strokeStyle = "rgba(20,14,30,0.9)"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(4, -67); ctx.lineTo(33, -67); ctx.quadraticCurveTo(30, -93, 8, -92); ctx.quadraticCurveTo(-16, -92, -24, -65); ctx.quadraticCurveTo(-12, -77, 4, -74); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(-24, -63, 6, 0, 7); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.rect(3, -71, 31, 7); ctx.fill(); ctx.stroke();
    }
    if (hats.includes("anzug")) {   // black suit, white shirt, sunglasses
      ctx.fillStyle = "#15151c"; ctx.strokeStyle = "#000"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(6, -46); ctx.lineTo(29, -46); ctx.lineTo(27, -24); ctx.quadraticCurveTo(0, -8, -30, -20); ctx.quadraticCurveTo(-22, -38, 6, -40); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.moveTo(18, -47); ctx.lineTo(30, -47); ctx.lineTo(25, -31); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#15151c"; ctx.fillRect(23, -45, 3.5, 12); ctx.fillRect(15, -67, 19, 8); ctx.fillRect(8, -66, 10, 2.5);
    }
    if (hats.includes("stahlhelm")) {
      ctx.fillStyle = "#4d5a30"; ctx.strokeStyle = "#1c2113"; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(-1, -64); ctx.quadraticCurveTo(0, -90, 19, -90); ctx.quadraticCurveTo(36, -88, 38, -68); ctx.quadraticCurveTo(18, -74, -1, -64); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    if (hats.includes("fühler")) {
      ctx.lineCap = "round";
      for (const [x, k] of [[12, -1], [24, 1]]) { const tip = x + k * 7 + Math.sin(this.t * 6 + k) * 4; ctx.strokeStyle = "#3f8f1f"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x, -70); ctx.quadraticCurveTo(x, -84, tip, -92); ctx.stroke(); ctx.fillStyle = "#e8ff5a"; ctx.beginPath(); ctx.arc(tip, -93, 5, 0, 7); ctx.fill(); }
    }
    if (hats.includes("brille") && !hats.includes("star")) {
      ctx.fillStyle = "#0b0b12"; ctx.strokeStyle = "#0b0b12"; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(8, -64); ctx.lineTo(33, -66); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(16, -67); ctx.lineTo(34, -67); ctx.quadraticCurveTo(34, -57, 27, -57); ctx.quadraticCurveTo(17, -57, 16, -67); ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.8)"; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(21, -64.5); ctx.lineTo(25, -60); ctx.stroke();
    }
    if (hats.includes("polizei")) {
      ctx.fillStyle = "#16264f"; ctx.strokeStyle = "#0a1228"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(6, -69); ctx.quadraticCurveTo(-2, -84, 12, -87); ctx.quadraticCurveTo(26, -93, 35, -82); ctx.lineTo(32, -70); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#fff"; ctx.fillRect(7, -73, 25, 3.5);
      ctx.fillStyle = "#0a1228"; ctx.beginPath(); ctx.moveTo(24, -70); ctx.lineTo(43, -67); ctx.lineTo(31, -65); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#ffd23f"; ctx.beginPath(); ctx.arc(22, -80, 3.6, 0, 7); ctx.arc(12, -34, 4, 0, 7); ctx.fill();
    }
    if (hats.includes("krone")) {
      ctx.fillStyle = "#ffd23f"; ctx.strokeStyle = "#8a5a00"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(6, -69); ctx.lineTo(4, -87); ctx.lineTo(12, -79); ctx.lineTo(19, -91); ctx.lineTo(26, -79); ctx.lineTo(34, -87); ctx.lineTo(32, -69); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#e23b3b"; ctx.beginPath(); ctx.arc(19, -75, 3, 0, 7); ctx.fill();
    }
    ctx.restore();
  }

  drawDuel(ctx, d) {
    const t = this.t - d.at, y = GROUND - 170 * this.scale;
    if (t < 6.5) {
      this.write(ctx, `${d.left.name} gegen ${d.right.name}`, d.middle, y - 30, 32, "#ffd84a", "rgba(20,17,31,0.9)");
      if (t > 2) this.emoji(ctx, "⚔️", d.middle, y + 10, 44 + Math.sin(t * 12) * 6);
    } else this.write(ctx, `🏆 ${d.winner.name} gewinnt!`, d.middle, y - 20, 38, "#ffd84a", "rgba(20,17,31,0.94)");
  }

  drawFox(ctx, f) {
    const s = 1.25 * this.scale, t = this.t, run = f.speed > 1, step = f.speed ? Math.sin(t * (run ? 26 : 7)) : 0, low = f.end ? 0 : 8, wag = Math.sin(t * (run ? 14 : 3)) * 6;
    const shape = (color, draw) => { ctx.fillStyle = color; ctx.beginPath(); draw(); ctx.closePath(); ctx.fill(); ctx.stroke(); };
    ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.beginPath(); ctx.ellipse(f.x, GROUND + 2, 62 * s, 6 * s, 0, 0, 7); ctx.fill();
    ctx.save();
    ctx.translate(f.x, GROUND + 2 - (run ? Math.abs(step) * 10 * s : 0)); ctx.scale(s * f.dir, s);
    ctx.lineCap = ctx.lineJoin = "round"; ctx.strokeStyle = "#3a1c0c"; ctx.lineWidth = 7;
    for (const [x, k] of [[-30, 1], [-20, -1], [24, -1], [34, 1]]) { ctx.beginPath(); ctx.moveTo(x, -22 + low); ctx.lineTo(x + step * k * (run ? 18 : 8), -1); ctx.stroke(); }
    ctx.lineWidth = 2.5;
    ctx.save(); ctx.translate(0, low);
    shape("#e8702a", () => { ctx.moveTo(-38, -36); ctx.quadraticCurveTo(-70, -64 + wag, -104, -44 + wag); ctx.quadraticCurveTo(-74, -22 + wag, -38, -24); });
    shape("#fff4e6", () => { ctx.moveTo(-84, -52 + wag); ctx.lineTo(-104, -44 + wag); ctx.quadraticCurveTo(-92, -33 + wag, -80, -32 + wag); });
    shape("#e8702a", () => ctx.ellipse(0, -32, 44, 18, -0.04, 0, 7));
    ctx.fillStyle = "#fff4e6"; ctx.beginPath(); ctx.ellipse(16, -23, 22, 7, 0, 0, 7); ctx.fill();
    ctx.restore();
    ctx.translate(44, -46 + low * 1.6);   // head
    for (const x of [-14, 6]) shape("#e8702a", () => { ctx.moveTo(x, -12); ctx.lineTo(x + 4, -36); ctx.lineTo(x + 16, -14); });
    shape("#e8702a", () => { ctx.moveTo(-18, -8); ctx.quadraticCurveTo(0, -26, 20, -12); ctx.lineTo(46, 4); ctx.quadraticCurveTo(30, 16, 6, 14); ctx.quadraticCurveTo(-18, 12, -18, -8); });
    const dot = (color, x, y, rx, ry = rx) => { ctx.fillStyle = color; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, 7); ctx.fill(); };
    ctx.fillStyle = "#fff4e6"; ctx.beginPath(); ctx.moveTo(8, 4); ctx.lineTo(45, 4); ctx.quadraticCurveTo(28, 15, 6, 13); ctx.closePath(); ctx.fill();
    dot("#1c1410", 45, 3, 4.5);
    if (f.end === "weg") { dot("#fff", 14, -5, 6.5); dot("#1c1410", 14, -5, 2.5); }   // scared
    else { dot("#ffe14a", 14, -4, 5.5, 3.6); dot("#1c1410", 15, -4, 1.6, 3.4); ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(6, -11); ctx.lineTo(21, -7); ctx.stroke(); }
    ctx.restore();
    const y = GROUND - 150 * this.scale;
    if (!f.end) this.write(ctx, `🦊 Schnell, schreibt !buh  ${f.have} / ${f.need}`, f.x + f.dir * 30, y, 38, "#fff", "rgba(170,40,10,0.94)");
    else if (f.end === "weg" && t - f.endAt < 1.6) this.write(ctx, "BUH! 💨", f.x, y, 54, "#fff", "rgba(30,130,60,0.95)");
    else if (f.carries) this.write(ctx, `Schnapp! ${f.prey.name} ist weg`, f.x, y, 38, "#fff", "rgba(170,20,20,0.95)");
  }

  drawBus(ctx, b) {
    const bounce = Math.sin(this.t * 18) * 1.7;
    ctx.save(); ctx.translate(b.x, GROUND - 8 + bounce); ctx.scale(1.1, 1.1);
    ctx.lineJoin = "round"; ctx.strokeStyle = "#2a1c05"; ctx.lineWidth = 5;
    const box = (x, y, w, h, r, color) => {
      ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
      ctx.fillStyle = color; ctx.fill(); ctx.stroke();
    };
    box(-230, -190, 440, 165, 26, "#ffc928");
    ctx.fillStyle = "#2a1c05"; ctx.fillRect(-228, -82, 340, 7);
    ctx.lineWidth = 4;
    for (let i = 0; i < 4; i++) {
      const x = -212 + i * 82, nod = Math.sin(this.t * 9 + i) * 3;
      box(x, -172, 70, 62, 10, "#bfe9ff");
      if (i * 6 >= b.left) continue;   // passengers looking out
      ctx.fillStyle = COLORS[i * 2 + 1]; ctx.beginPath(); ctx.arc(x + 34, -114, 22, Math.PI, 0); ctx.arc(x + 38, -138 + nod, 13, 0, 7); ctx.fill();
      ctx.fillStyle = "#1c1410"; ctx.beginPath(); ctx.arc(x + 43, -140 + nod, 2.6, 0, 7); ctx.fill();
      ctx.fillStyle = "#e23b3b"; ctx.beginPath(); ctx.arc(x + 37, -152 + nod, 5, 0, 7); ctx.fill();
      ctx.fillStyle = "#f5a623"; ctx.beginPath(); ctx.moveTo(x + 50, -141 + nod); ctx.lineTo(x + 62, -136 + nod); ctx.lineTo(x + 50, -132 + nod); ctx.fill();
    }
    box(122, -172, 62, 144, 8, b.phase === "out" ? "#3a2c10" : "#bfe9ff");
    for (const x of [-150, 80]) {
      ctx.save(); ctx.translate(x, -22);
      ctx.fillStyle = "#22222a"; ctx.beginPath(); ctx.arc(0, 0, 32, 0, 7); ctx.fill();
      ctx.fillStyle = "#c9ccd6"; ctx.beginPath(); ctx.arc(0, 0, 14, 0, 7); ctx.fill();
      ctx.rotate(b.x / 34); ctx.strokeStyle = "#22222a"; ctx.beginPath(); ctx.moveTo(-12, 0); ctx.lineTo(12, 0); ctx.moveTo(0, -12); ctx.lineTo(0, 12); ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
    if (!b.label || b.x > -150) this.write(ctx, b.label || `${b.name} kommt mit ${b.people} ${b.people === 1 ? "Huhn" : "Hühnern"}!`, b.x, GROUND - 232, 42, "#fff", "rgba(122,63,240,0.95)");
  }

  drawPolice(ctx, p) {
    const s = 1.15, beat = Math.sin(this.t * 9), drives = p.phase === "in" || p.phase === "away";   // under 3 flashes a second
    ctx.save(); ctx.translate(p.x, GROUND - 6 + (drives ? Math.sin(this.t * 20) * 1.4 : 0)); ctx.scale(s * p.dir, s);
    ctx.lineJoin = ctx.lineCap = "round"; ctx.strokeStyle = "#10182c"; ctx.lineWidth = 4.5;
    const shape = (color, draw) => { ctx.fillStyle = color; ctx.beginPath(); draw(); ctx.closePath(); ctx.fill(); ctx.stroke(); };
    for (const [x, k] of [[-34, beat], [8, -beat]]) {   // blue light
      const on = clamp(k * 1.4, 0, 1), glow = ctx.createRadialGradient(x, -170, 4, x, -170, 120);
      glow.addColorStop(0, `rgba(60,130,255,${0.75 * on})`); glow.addColorStop(1, "rgba(60,130,255,0)");
      ctx.fillStyle = glow; ctx.fillRect(x - 120, -290, 240, 240);
      shape(on > 0.3 ? "#8cc2ff" : "#1c4fc0", () => { ctx.moveTo(x - 15, -158); ctx.lineTo(x - 12, -176); ctx.quadraticCurveTo(x, -184, x + 12, -176); ctx.lineTo(x + 15, -158); });
    }
    shape("#f4f6fb", () => { ctx.moveTo(-190, -30); ctx.lineTo(-190, -92); ctx.quadraticCurveTo(-188, -104, -150, -106); ctx.lineTo(-112, -152); ctx.quadraticCurveTo(-106, -158, -94, -158); ctx.lineTo(48, -158); ctx.quadraticCurveTo(62, -158, 72, -148); ctx.lineTo(110, -106); ctx.quadraticCurveTo(180, -100, 192, -78); ctx.lineTo(196, -30); });
    ctx.fillStyle = "#1f57d6"; ctx.fillRect(-187, -82, 378, 30);
    const windows = [[-100, -112, -90, -146, -20, -146, -20, -112], [-8, -112, -8, -146, 48, -146, 82, -112]];
    for (const w of windows) shape("#bfe9ff", () => { for (let i = 0; i < 8; i += 2) ctx.lineTo(w[i], w[i + 1]); });
    const head = (x, color, cap) => {
      const y = -128 + Math.sin(this.t * 9 + x) * 1.5, dot = (c, dx, dy, r) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x + dx, y + dy, r, 0, 7); ctx.fill(); };
      dot(color, 0, 2, 12); dot("#1c1410", 4, -1, 2.4);
      ctx.fillStyle = "#f5a623"; ctx.beginPath(); ctx.moveTo(x + 11, y); ctx.lineTo(x + 20, y + 4); ctx.lineTo(x + 11, y + 7); ctx.fill();
      if (cap) { ctx.fillStyle = "#16264f"; ctx.fillRect(x - 12, y - 14, 24, 8); } else dot("#e23b3b", 0, -11, 4);
    };
    if (p.phase === "in" || p.cops[0].inside) head(20, "#5b86e0", true);
    if (p.prey.inside) {
      head(-60, p.prey.color, false);
      ctx.lineWidth = 3; ctx.strokeStyle = "#39445e"; ctx.beginPath(); for (let x = -84; x < -20; x += 14) { ctx.moveTo(x, -145); ctx.lineTo(x, -113); } ctx.stroke();
    }
    ctx.strokeStyle = "#10182c"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-14, -146); ctx.lineTo(-14, -36); ctx.moveTo(0, -94); ctx.lineTo(14, -94); ctx.stroke();
    shape("#fff3b0", () => ctx.ellipse(184, -74, 8, 11, 0, 0, 7));
    for (const x of [-118, 116]) {
      ctx.save(); ctx.translate(x, -26);
      ctx.fillStyle = "#1c1f2b"; ctx.beginPath(); ctx.arc(0, 0, 30, 0, 7); ctx.fill();
      ctx.fillStyle = "#c9ccd6"; ctx.beginPath(); ctx.arc(0, 0, 14, 0, 7); ctx.fill();
      ctx.rotate((p.x * p.dir) / 34); ctx.strokeStyle = "#1c1f2b"; ctx.beginPath(); ctx.moveTo(-12, 0); ctx.lineTo(12, 0); ctx.moveTo(0, -12); ctx.lineTo(0, 12); ctx.stroke();
      ctx.restore();
    }
    ctx.scale(p.dir, 1);   // never mirrored
    ctx.fillStyle = "#fff"; ctx.font = "900 24px Inter, system-ui, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("POLIZEI", -6 * p.dir, -66);
    ctx.restore();
    this.write(ctx, p.caught ? `🚨 ${p.prey.name} kommt in den Hühnerknast!` : `🚨 Polizei! ${p.prey.name}, Flügel hoch!`, p.phase === "away" ? p.x : (p.x + p.prey.x) / 2, GROUND - 240, 38, "#fff", "rgba(20,60,170,0.95)");
  }

  drawFeathers(ctx, dt) {
    for (const f of this.feathers) {
      f.life -= dt; f.vy = Math.min(70, f.vy + 420 * dt); f.vx *= 1 - 1.6 * dt; f.x += f.vx * dt + Math.sin(f.r * 2) * 0.8; f.y = Math.min(GROUND, f.y + f.vy * dt); f.r += f.vr * dt;
      ctx.save(); ctx.globalAlpha = clamp(f.life, 0, 1); ctx.translate(f.x, f.y); ctx.rotate(f.r);
      ctx.fillStyle = f.color; ctx.strokeStyle = "rgba(60,40,20,0.6)"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(0, 0, 11, 4, 0, 0, 7); ctx.fill(); ctx.stroke(); ctx.restore();
    }
    this.feathers = this.feathers.filter((f) => f.life > 0);
  }
}
