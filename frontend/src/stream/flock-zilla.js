// HUHNZILLA: a chicken eats a radioactive grain and grows until it fills half the picture. Tanks, helicopters and jets
// shoot at it all the time; it answers with a laser (duck!) and a stomp (jump!). Who is hit, who is ready and how much life
// is left comes from backend/app/twitch_bot_zilla.py once a second (flock.zilla), everything in between is made up here.
import { GROUND, H, W, clamp, rand, stepTo } from "./flock-base.js";
import { drawTank } from "./flock-drama.js";
import { Show } from "./flock-shows.js";
import { drawHeli } from "./flock-swat.js";

const SIZE = 8.2;         // so many times its size
const GROWN = 9;          // seconds until it stands there
const HOME = 360;         // its place, from the edge of the picture
const BEND = 0.86;        // how far it leans forward to shoot along the ground
const WAVE = 1500;        // the stomp runs along the ground, pixels per second
const MUSIC = 3;          // seconds after the beginning; its first bang is when the monster stands there (GROWN)
const PUMP = 0.75;        // two beats of the music: the ground joins in
const ease = (k) => k * k * (3 - 2 * k);
const COLORS = { laser: "#ff4b3e", stampf: "#2fb4ff" };

export class Zilla extends Show {
  constructor(flock, prey, { age }) {
    super(flock, [prey]);
    this.at = flock.t - age; this.prey = prey; this.from = clamp(prey.x, 80, W - 80);
    this.side = this.from < W / 2 ? -1 : 1; this.home = this.side > 0 ? W - HOME : HOME; this.dir = -this.side;
    this.data = flock.zilla; this.hp = 100; this.lost = 0; this.seenLast = this.data?.last?.id || ""; this.boosts = this.data?.boosts || 0; this.seats = [];
    this.attack = null; this.down = new Set(); this.ready = new Set(); this.shake = 0; this.booms = []; this.shells = [];
    this.nextShot = 2; this.turn = 0; this.jet = null; this.heli = null; this.ion = -9; this.full = 1080; this.cover = true;
    this.tank = { x: this.side > 0 ? -260 : W + 260, dir: this.side, rolls: true, kick: 0, lift: 1, up: 0.42, heart: false };
    this.born = this.at; this.jolt = { x: 0, y: 0, turn: 0 }; this.rubble = []; this.cracks = []; this.music = false; this.volume = this.data?.music ?? 60;
    this.grain = { x: this.from + 46 * prey.dir, y: -260 };
    for (const guest of flock.guests) guest.until = 0;
    prey.quiet = true; prey.x = this.from;
    flock.onBig("zilla"); flock.sound("zilla-ready");
  }

  get floor() { return GROUND - 18 + this.prey.lane * 6; }
  get size() { return this.prey.size * this.flock.scale; }

  /** A point of its body, in the picture; (x, y) as in drawBird. */
  point(x, y) {
    const p = this.prey, a = p.tilt || 0, s = this.size;
    return [p.x + p.dir * s * (x * Math.cos(a) - y * Math.sin(a)), this.floor - (p.hop || 0) * this.flock.scale + s * (x * Math.sin(a) + y * Math.cos(a))];
  }

  /** name: a sound of tools/stream-sounds/battle.py */
  hit(name, gain = 0.8, rate = 1) { this.flock.sound("fight", { name, gain, rate }); }
  quake(power) { this.shake = Math.max(this.shake, power); }
  silence() { this.flock.sound("battle-end"); }

  /** How far everything is moved in this frame. Jerky, but never flickering. */
  tremble(dt) {
    const t = this.flock.t, age = t - this.born, beat = Math.floor((age - MUSIC) / PUMP);
    this.shake = Math.max(0, this.shake - dt * (5 + this.shake * 1.5));
    if (!this.music && age > MUSIC && !this.data.end) { this.music = true; this.flock.sound("battle", { at: age - MUSIC, volume: this.volume }); }
    if ((this.data.music ?? 60) !== this.volume) { this.volume = this.data.music; this.flock.sound("battle-volume", this.volume); }
    if (this.phase === "fight" && beat !== this.beat) { this.beat = beat; this.quake(7); }
    if (t - (this.roars ?? -9) < 1.8) this.quake(34);
    const s = this.shake;
    this.jolt = { x: s * (Math.sin(t * 61) * 0.6 + Math.sin(t * 97 + 2) * 0.4), y: s * (Math.sin(t * 73 + 1) * 0.6 + Math.sin(t * 109) * 0.4) * 0.8, turn: s * Math.sin(t * 47) * 0.00035 };
    if (s > 18 && this.rubble.length < 70 && Math.random() < s / 45) this.rubble.push({ x: rand(0, W), y: H - this.full - 30, vy: rand(150, 420), size: rand(5, 8 + s * 0.35), turn: rand(0, 6), spin: rand(-6, 6) });
    for (const r of this.rubble) { r.vy += 1500 * dt; r.y += r.vy * dt; r.turn += r.spin * dt; }
    this.rubble = this.rubble.filter((r) => r.y < H + 40);
    this.cracks = this.cracks.filter((c) => t - c.at < 2.6);
  }

  /** The picture itself cracks like a window. */
  crack(x, y, size) {
    const arms = [];
    for (let i = 0; i < 11; i++) {
      const turn = (i / 11) * Math.PI * 2 + rand(-0.2, 0.2), dots = [[0, 0]], far = size * rand(0.5, 1);
      for (let k = 1; k <= 6; k++) dots.push([Math.cos(turn) * far * (k / 6) + rand(-18, 18), Math.sin(turn) * far * (k / 6) + rand(-18, 18)]);
      arms.push(dots);
    }
    this.cracks.push({ x, y, arms, at: this.flock.t });
  }

  boom(x, y, size = 1) { this.booms.push({ x, y, size, at: this.flock.t }); if (this.booms.length > 30) this.booms.shift(); }

  /** Everybody who can be seen takes part, also who comes later; under a blanket nobody fights. */
  recruit() {
    const f = this.flock, seats = new Set(this.seats);
    for (const b of f.birds.values()) if (b !== this.prey && !seats.has(b) && !f.taken(b) && !b.lurks && !b.leaves) { this.hold(b); this.crowd.push(b); this.seats.push(b); }
    this.seats = this.seats.filter((b) => this.crowd.includes(b));
    const near = this.side > 0 ? 330 : W - 330, far = this.side > 0 ? W - HOME - 520 : HOME + 520;
    this.seats.forEach((b, i) => { b.seat = near + ((far - near) * (i + 0.5)) / this.seats.length; });
  }

  move(dt) {
    const f = this.flock, t = this.t, { prey, tank } = this;
    if (f.zilla) { this.data = f.zilla; this.lost = 0; } else this.lost += dt;
    const d = this.data;
    prey.inside = Boolean(f.big);
    this.hp += clamp((d?.hp ?? 100) - this.hp, -9 * dt, 9 * dt);
    this.booms = this.booms.filter((b) => f.t - b.at < 1);
    if (!d || (this.lost > 3 && !["won", "lost"].includes(this.phase))) { f.onBig(null); this.end(); return; }   // stopped by hand
    this.tremble(dt);
    this.recruit();
    this.ready = new Set(d.call ? d.ready : []);
    if (d.last?.id === this.seenLast) for (const name of d.down) if (!this.attack?.hit.includes(name)) this.down.add(name);   // the overlay was loaded in the middle
    this.fly(dt);
    if (this.phase === "in") this.grow(t, dt);
    else if (this.phase === "fight") this.fight(dt, d);
    else if (this.phase === "won") { if (this.fall(t)) return; }
    else if (this.feast(t)) return;
    for (const b of this.crowd) this.act(b, dt, d);
    for (const s of this.shells) {
      s.k += dt / s.long;
      if (s.k >= 1) { this.boom(s.to[0], s.to[1], s.size * 1.25); this.hit("blast", s.rocket ? 0.55 : 0.8, rand(0.8, 1.2)); this.quake(s.rocket ? 17 : 24); this.flinch = f.t; }
    }
    this.shells = this.shells.filter((s) => s.k < 1);
    tank.kick = Math.max(0, tank.kick - dt * 2.5);
    const inside = this.phase === "fight" || (this.phase === "in" && t > 5), edge = inside ? 150 : -280, stop = this.side > 0 ? edge : W - edge;
    tank.rolls = Math.abs(stop - tank.x) > 2; tank.x += clamp(stop - tank.x, -230 * dt, 230 * dt);
  }

  grow(t, dt) {
    const f = this.flock, { prey, grain } = this;
    if (t < 1.6) { grain.y = -60 + (GROUND + 46) * clamp(t / 1.2, 0, 1) ** 2; prey.dir = Math.sign(grain.x - prey.x) || 1; return; }
    if (t < 2.4) { prey.tilt = Math.sin(clamp((t - 1.6) / 0.8, 0, 1) * Math.PI) * 0.95; if (!this.ate && t > 2) { this.ate = true; f.sound("gulp"); } return; }
    this.ate = true;
    const k = clamp((t - 3) / (GROWN - 3.8), 0, 1), jerk = Math.floor(k * 5), grown = Math.min(1, (jerk + ease(clamp(((k * 5) % 1) * 1.8, 0, 1))) / 5);
    if (jerk !== this.jerk) { this.jerk = jerk; f.sound(jerk ? "swell-short" : "burp"); this.quake(16 + k * 34); if (jerk) this.hit("stomp", 0.3 + k * 0.4, 1.3 - k * 0.3); }
    prey.size = Math.exp(Math.log(SIZE / f.scale) * grown); prey.x = this.from + (this.home - this.from) * ease(k);
    prey.walking = k > 0 && k < 1; prey.tilt = prey.walking ? Math.sin(t * 22) * 0.04 : 0; prey.step += prey.walking ? dt * 6 : 0;
    if (k > 0.4) prey.dir = this.dir;
    if (k > 0.45 && !this.alarm) { this.alarm = true; f.onNews({ kind: "zilla", name: prey.name }); f.sound("siren"); }
    if (t > GROWN) { prey.walking = false; this.roar(); this.next("fight"); }
  }

  roar() { this.roars = this.flock.t; this.quake(48); this.hit("roar", 1); }

  fight(dt, d) {
    const f = this.flock, { prey } = this;
    this.arm();
    if (d.boosts > this.boosts) { this.boosts = d.boosts; this.ion = f.t; this.hit("ion", 1); this.quake(40); }
    if (d.last && d.last.id !== this.seenLast) { this.seenLast = d.last.id; this.attack = { what: d.last.what, hit: d.last.hit, at: f.t, wave: null }; if (d.last.what === "laser") this.hit("zap", 0.95); else f.sound("jump"); }
    prey.hop = 0;
    if (this.attack) { this.strike(this.attack, f.t - this.attack.at); return; }
    if (d.end) { if (d.end !== "chat") { f.sound("battle-end"); this.hit("defeat", 0.95); } this.next(d.end === "chat" ? "won" : "lost"); this.roar(); return; }
    prey.walking = false;
    if (d.call) {   // it takes a run-up, the same way each time
      const k = 1 - clamp(d.call.left / d.call.long, 0, 1);
      if (this.calls !== d.call.id) { this.calls = d.call.id; this.countTo = f.t + d.call.left; this.hit("warn", 0.85); this.quake(26); }
      if (d.call.what === "laser") prey.tilt = -0.16 * k + Math.sin(f.t * 30) * 0.008 * k;
      else { prey.tilt = Math.sin(f.t * 9) * 0.05; prey.walking = true; prey.step += dt * 9; }
    } else prey.tilt = Math.sin(f.t * 1.7) * 0.04 - (f.t - (this.flinch ?? -9) < 0.2 ? 0.05 : 0);
  }

  /** The attack itself. The wave and the beam begin at the monster and run through the crowd. */
  strike(m, t) {
    const f = this.flock, { prey } = this;
    prey.walking = false;
    if (m.what === "laser") {
      prey.tilt = t < 0.45 ? -0.16 + (BEND + 0.16) * ease(t / 0.45) : t < 2.3 ? BEND : BEND * (1 - ease(clamp((t - 2.3) / 0.6, 0, 1)));
      m.beam = t > 0.5 && t < 2.3; m.reach = clamp((t - 0.5) / 0.35, 0, 1);
      if (m.beam) { this.quake(27); if (Math.random() < 0.5) this.boom(this.beak()[0] + this.dir * rand(60, 1100) * m.reach, GROUND - 4, 0.35); }
    } else {
      prey.hop = t < 0.7 ? (Math.sin((t / 0.7) * Math.PI) * 190) / f.scale : 0; prey.tilt = 0;
      if (t > 0.7 && !m.landed) { m.landed = true; this.quake(95); this.hit("stomp", 1); this.crack(W / 2 - this.side * rand(100, 400), H - this.full * rand(0.45, 0.7), 620); for (let i = -2; i <= 2; i++) this.boom(prey.x + i * 110, GROUND - 10, 0.8); }
      if (m.landed) m.wave = prey.x + this.dir * (t - 0.7) * WAVE;
    }
    for (const b of this.crowd) {
      const way = Math.abs(b.x - prey.x);
      if (!m.hit.includes(b.name) || this.down.has(b.name)) continue;
      if (m.what === "laser" ? m.beam && m.reach * 1300 > way - 500 : m.landed && (t - 0.7) * WAVE > way) {
        this.down.add(b.name); b.thrown = f.t; b.burnt = m.what === "laser"; f.sound("cluck");
        f.puff(b.x, GROUND - 40 * f.scale, 12, b.burnt ? ["#2b2b33", "#ff9b2e", b.color] : [b.color]);
      }
    }
    if (t > 2.9) { for (const name of m.hit) this.down.add(name); this.attack = null; }
  }

  beak() { return this.point(43, -59.5); }
  target() { return [this.prey.x + rand(-110, 150) * this.dir, this.floor - rand(150, 520)]; }

  /** Tank, jet and helicopter take turns. */
  arm() {
    const f = this.flock, t = this.t, { tank } = this, start = this.side > 0 ? -420 : W + 420;
    if (t < this.nextShot || this.data.end) return;
    const what = ["tank", "jet", "tank", "heli"][this.turn++ % 4];
    this.nextShot = t + { tank: 2.4, jet: 3.2, heli: 5.5 }[what];
    if (what === "jet") { this.jet = { x: start, shot: 0 }; this.hit("flyby", 0.6); }
    else if (what === "heli") this.heli = { x: start, at: t, shot: 0 };
    else if (!tank.rolls) {
      const s = f.scale * 1.25;
      tank.kick = 1; this.hit("shot", 0.8, 0.62); this.quake(13); this.shells.push({ from: [tank.x + tank.dir * 140 * s, GROUND - 145 * s], to: this.target(), k: 0, long: 0.45, size: 1.5, high: 120 });
    }
  }

  fly(dt) {
    const f = this.flock, t = this.t, { jet, heli } = this, fights = this.phase === "fight";
    if (jet) {
      jet.x += this.side * 1500 * dt;
      if (this.phase === "fight" && jet.shot < 4 && (jet.x - W / 2) * this.side > -620 + jet.shot * 150) { jet.shot++; this.shells.push({ from: [jet.x, H - this.full * 0.7], to: this.target(), k: 0, long: 0.5, size: 1.2, high: 0, rocket: true }); }
      if (jet.x < -450 || jet.x > W + 450) this.jet = null;
    }
    if (heli) {
      const k = t - heli.at, goal = fights && k < 4 ? W / 2 - this.side * 120 : W / 2 - this.side * 1600;
      heli.x += clamp(goal - heli.x, -560 * dt, 560 * dt); heli.fires = fights && k > 1.6 && k < 4;
      if (heli.fires && k > heli.shot) { if (!heli.shot) this.hit("gatling", 0.5); heli.shot = k + 0.14; this.boom(...this.target(), 0.4); this.quake(10); }
      if ((k > 4 || !fights) && (heli.x < -430 || heli.x > W + 430)) this.heli = null;
    }
    if (f.t - this.ion < 1.8 && Math.random() < 0.4) this.boom(...this.target());
  }

  /** What one of the small ones does. */
  act(b, dt, d) {
    const f = this.flock, m = this.attack, t = this.t;
    b.walking = false; b.ducks = false; b.hop = 0;
    if (b.inside) return;
    if (this.down.has(b.name)) {
      const k = (f.t - (b.thrown ?? -9)) / 0.8;
      if (this.phase === "won" && t > 4.4) Object.assign(b, { fallen: false, burnt: false, spin: 0, hop: Math.abs(Math.sin(f.t * 7 + b.lane)) * 30 });
      else if (k < 1) Object.assign(b, { hop: Math.sin(k * Math.PI) * 120, spin: 0.01 + k * 9, fallen: false });
      else Object.assign(b, { spin: 0, fallen: true });
      return;
    }
    if (this.phase === "won" && t > 2.6) { b.hop = Math.abs(Math.sin(f.t * 8 + b.lane * 2)) * 44; return; }
    if ((this.phase === "in" && t > 4.2) || this.phase === "fight") stepTo(b, b.seat, Math.max(160, Math.abs(b.seat - b.x)) * dt);
    if (!b.walking) b.dir = Math.sign(this.prey.x - b.x) || 1;
    if (m?.what === "laser") b.ducks = f.t - m.at < 2.4;
    else if (m) { const k = (f.t - m.at - 0.42 - Math.abs(b.x - this.prey.x) / WAVE) / 0.7; b.hop = k > 0 && k < 1 ? Math.sin(k * Math.PI) * 105 : 0; }   // over the wave
    else if (this.ready.has(b.name)) { if (d.call.what === "laser") b.ducks = true; else b.hop = Math.abs(Math.sin(f.t * 10)) * 12; }
    else if (d.call) b.hop = Math.abs(Math.sin(f.t * 17 + b.lane)) * 6;   // trembles
  }

  /** The chat has won: it topples over, shrinks and is an ordinary chicken again. True once everything is over. */
  fall(t) {
    const f = this.flock, { prey } = this;
    if (t < 2.6) {
      prey.hop = 0; prey.tilt = -1.5 * clamp((t - 0.6) / 2, 0, 1) ** 2.4;
      if (t > (this.burst || 0)) { this.burst = t + 0.17; this.boom(prey.x + rand(-230, 230), this.floor - rand(40, 560), 1.7); this.hit("blast", 0.6, rand(0.75, 1.25)); this.quake(38); }
      return false;
    }
    if (!this.lies) { this.lies = true; this.quake(120); f.sound("battle-end"); this.hit("nuke", 1); this.crack(W / 2, H - this.full * 0.5, 900); f.onNews({ kind: "zilla-down", name: this.data.best }); for (let i = -3; i <= 3; i++) this.boom(prey.x - this.dir * 200 + i * 120, GROUND - 20, 1.5); }
    const k = ease(clamp((t - 3.6) / 1.4, 0, 1));
    prey.size = Math.exp(Math.log(SIZE / f.scale) * (1 - k)); prey.tilt = -1.5 * (1 - k);
    if (t > 3.8 && !this.shrank) { this.shrank = true; this.hit("victory", 1); }
    if (t > 4.4 && t > (this.throws || 0)) { if (!this.throws) f.sound("cheer"); this.throws = t + 0.5; this.confetti(rand(200, W - 200), 16, 40); }
    if (t < 9.5) return false;
    f.onBig(null); this.end();
    return true;
  }

  /** It has won: it eats everybody, burps and shrinks. They come back on their own. True once everything is over. */
  feast(t) {
    const f = this.flock, { prey } = this, pause = Math.min(0.35, 3 / Math.max(1, this.crowd.length));
    if (t > 1 && !this.told) { this.told = true; f.onNews({ kind: "zilla-won", name: prey.name }); }
    prey.hop = 0; prey.tilt = t < 5.2 ? BEND * ease(clamp((t - 1) / 0.5, 0, 1)) + (t > 1.5 ? Math.sin(f.t * 16) * 0.05 : 0) : BEND * (1 - ease(clamp((t - 5.2) / 0.5, 0, 1)));
    const [x, y] = this.beak();
    this.crowd.forEach((b, i) => {
      const k = Math.min(1, (t - 1.6 - i * pause) / 0.5);
      if (b.inside || k < 0) return;
      if (b.gulp === undefined) { b.gulp = b.x; this.down.add(b.name); }
      b.x = b.gulp + (x - b.gulp) * k; b.lift = Math.max(0, (GROUND - 18 - y) / f.scale) * k + Math.sin(k * Math.PI) * 60;
      if (k === 1) { b.inside = true; this.quake(22); if (i % 2 === 0) f.sound("gulp"); }
    });
    if (t > 6 && !this.burped) { this.burped = true; this.roar(); f.sound("burp"); }
    prey.size = Math.exp(Math.log(SIZE / f.scale) * (1 - ease(clamp((t - 7.4) / 1.4, 0, 1))));
    if (t < 10) return false;
    const eaten = this.crowd.filter((b) => b.inside);
    f.onBig(null); this.end();
    for (const b of eaten) f.birds.delete(b.name);
    return true;
  }

  free(bird) { super.free(bird); Object.assign(bird, { ducks: false, fallen: false, burnt: false, tilt: 0, lift: 0, roar: undefined, gulp: undefined, thrown: undefined }); }

  end() { this.cover = false; this.silence(); super.end(); }

  back(ctx) { drawTank(this.flock, ctx, this.tank); }

  front(ctx) {
    const f = this.flock, t = this.t, s = f.scale, m = this.attack;
    if (this.phase === "in" && t < 1.9) {
      const { x, y } = this.grain, light = ctx.createRadialGradient(x, y, 2, x, y, 60);
      light.addColorStop(0, "rgba(160,255,60,0.85)"); light.addColorStop(1, "rgba(160,255,60,0)"); ctx.fillStyle = light; ctx.fillRect(x - 60, y - 60, 120, 120);
      f.emoji(ctx, "🌽", x, y, 34); f.emoji(ctx, "☢️", x + 24, y - 24, 20);
    }
    if (this.phase === "in" && t > 4.6 && t < 8.6) this.crowd.slice(0, 4).forEach((b, i) => f.write(ctx, ["LAUFT!", "Was ist DAS?!", "Mama!", "Der war doch mal klein!"][i], b.x, GROUND - 112 * s - i * 34, 30, "#ffe25f"));
    if (m?.beam) this.beam(ctx, m);
    if (m?.landed) for (let i = 0; i < 5; i++) {
      ctx.globalAlpha = 0.9 - i * 0.17; ctx.fillStyle = i % 2 ? "#c9b48a" : "#e9dcc0"; ctx.beginPath(); ctx.ellipse(m.wave - this.dir * i * 34, GROUND + 2, 34, 46 - i * 7, 0, Math.PI, 0); ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (const b of this.crowd) {
      if (b.inside) continue;
      if (b.fallen) f.emoji(ctx, "💀", b.x, GROUND - 92 * s, 24 * s);
      else if (this.ready.has(b.name)) f.emoji(ctx, "✅", b.x, GROUND - 118 * s, 26 * s);
    }
  }

  /** Along the ground, just above everybody who ducks. */
  beam(ctx, m) {
    const [x, y] = this.beak(), far = x + this.dir * 1500 * m.reach, high = 30 + Math.sin(this.flock.t * 50) * 4;
    ctx.save(); ctx.lineCap = "round";
    for (const [wide, color] of [[high * 2.1, "rgba(140,255,60,0.22)"], [high, "rgba(170,255,70,0.7)"], [high * 0.42, "#fbffe8"]]) { ctx.strokeStyle = color; ctx.lineWidth = wide; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(far, GROUND - 78 * this.flock.scale); ctx.stroke(); }
    ctx.restore();
  }

  text(ctx, text, x, y, size, color = "#fff") {
    ctx.font = `900 ${size}px Inter, system-ui, sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineJoin = "round";
    ctx.lineWidth = size * 0.2; ctx.strokeStyle = "#14060a"; ctx.strokeText(text, x, y); ctx.fillStyle = color; ctx.fillText(text, x, y);
  }

  /** The monster and everything that flies, behind the small ones. */
  whole(ctx, full) {
    const f = this.flock, t = this.t, { prey, data: d } = this, top = H - full, m = this.attack, s = this.size, calls = this.phase === "fight" && !m && d.call;
    this.full = full;
    const charge = m?.beam ? 1 : calls && calls.what === "laser" ? 1 - this.timeLeft(calls) : 0.15, loud = f.t - (this.roars ?? -9);
    this.drawMood(ctx, top, full, calls);
    ctx.save(); ctx.translate(W / 2 + this.jolt.x, H - full / 2 + this.jolt.y); ctx.rotate(this.jolt.turn); ctx.translate(-W / 2, full / 2 - H);
    if (this.jet) this.drawJet(ctx, this.jet.x, top + full * 0.3);
    if (this.ate && this.phase !== "won") {   // it glows from inside
      const [x, y] = this.point(-4, -36), r = 85 * s, light = ctx.createRadialGradient(x, y, r * 0.2, x, y, r);
      light.addColorStop(0, `rgba(150,255,60,${0.25 + charge * 0.3})`); light.addColorStop(1, "rgba(150,255,60,0)"); ctx.fillStyle = light; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    if (s > 1.6) this.drawSpikes(ctx, charge);
    prey.roar = m?.beam ? 0.9 : loud < 2 ? clamp(Math.sin((loud / 2) * Math.PI) * 1.3, 0, 1) : this.phase === "lost" && t > 1 && t < 5.2 ? Math.abs(Math.sin(f.t * 9)) : undefined;
    f.drawBird(ctx, prey, 0);
    if (s > 1.6) this.drawFace(ctx, charge);
    if (f.t - this.ion < 1.8) this.drawIon(ctx, top, full);
    for (const shell of this.shells) this.drawShell(ctx, shell);
    if (this.heli) drawHeli(ctx, this.heli.x, top + full * 0.27 + Math.sin(f.t * 2.6) * 9, f.t, { x: prey.x, y: this.floor - 330, fires: this.heli.fires, dir: this.side });
    for (const b of this.booms) this.drawBoom(ctx, b);
    if (m?.beam) this.beam(ctx, m);
    ctx.restore();
    this.drawDamage(ctx);
    ctx.save(); ctx.translate(this.jolt.x * 0.3, this.jolt.y * 0.3);   // can still be read
    if (this.phase === "fight" || (this.phase === "won" && t < 2.6)) this.drawBar(ctx, top + 46);
    if (calls) this.drawCall(ctx, calls, top + full * 0.36);
    ctx.restore();
  }

  /** Dark edges, and red ones while an attack is coming. Grows slowly, no flashing. */
  drawMood(ctx, top, full, calls) {
    const goal = this.phase === "fight" ? (calls ? 1 : 0.35) : 0;
    this.mood = (this.mood || 0) + clamp(goal - (this.mood || 0), -0.03, 0.03);
    if (this.mood < 0.01) return;
    const light = ctx.createRadialGradient(W / 2, H - full / 2, full * 0.45, W / 2, H - full / 2, W * 0.6);
    light.addColorStop(0, "rgba(90,0,10,0)"); light.addColorStop(1, `rgba(120,0,12,${0.6 * this.mood})`); ctx.fillStyle = light; ctx.fillRect(0, top, W, full);
  }

  drawDamage(ctx) {
    ctx.save(); ctx.lineJoin = "round"; ctx.strokeStyle = "#1d1a18"; ctx.lineWidth = 2;
    for (const r of this.rubble) {
      ctx.save(); ctx.translate(r.x, r.y); ctx.rotate(r.turn); ctx.fillStyle = "#6d655c"; ctx.beginPath();
      for (const [x, y] of [[-1, -0.5], [0.1, -1], [1, -0.2], [0.6, 0.8], [-0.6, 0.7]]) ctx.lineTo(x * r.size, y * r.size);
      ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
    }
    for (const c of this.cracks) {
      const t = this.flock.t - c.at, seen = Math.min(1, t * 9), path = (shift) => { ctx.beginPath(); for (const dots of c.arms) dots.slice(0, 1 + Math.ceil(seen * 6)).forEach(([x, y], i) => ctx[i ? "lineTo" : "moveTo"](c.x + x + shift, c.y + y + shift)); ctx.stroke(); };
      ctx.globalAlpha = clamp(2.6 - t, 0, 1); ctx.strokeStyle = "rgba(10,12,18,0.75)"; ctx.lineWidth = 7; path(3); ctx.strokeStyle = "#f2fbff"; ctx.lineWidth = 3; path(0);
    }
    ctx.restore();
  }

  /** 1 to 0. The news come once a second, the bar runs smoothly. */
  timeLeft(call) { return clamp(((this.countTo ?? 0) - this.flock.t) / call.long, 0, 1); }

  drawBar(ctx, y) {
    const w = 1080, x = (W - w) / 2, k = clamp(this.hp / 100, 0, 1), left = this.crowd.filter((b) => !this.down.has(b.name)).length;
    const box = (bx, by, bw, bh, color) => { ctx.fillStyle = color; ctx.fillRect(bx, by, bw, bh); };
    box(x - 8, y - 8, w + 16, 60, "#14060a"); box(x, y, w, 44, "#43131a"); box(x, y, w * k, 44, k > 0.5 ? "#e8382c" : k > 0.25 ? "#ff7a1f" : "#ffcf33"); box(x, y, w * k, 14, "rgba(255,255,255,0.28)");
    for (let i = 1; i < 10; i++) box(x + (w * i) / 10 - 2, y, 4, 44, "rgba(20,6,10,0.55)");
    this.text(ctx, `🦖 HUHNZILLA (${this.prey.name})`, W / 2, y + 22, 32);
    this.text(ctx, `Noch ${left} ${left === 1 ? "Huhn steht" : "Hühner stehen"}`, W / 2, y + 82, 30, "#ffe25f");
  }

  drawCall(ctx, call, y) {
    const word = String(call.word || (call.what === "laser" ? "ducken" : "springen")), color = COLORS[call.what], left = this.timeLeft(call), pop = 1 + Math.sin(this.flock.t * 8) * 0.035, x = W / 2 - this.side * 200;
    ctx.save(); ctx.translate(x, y); ctx.scale(pop, pop); this.text(ctx, `${word.toUpperCase()}!`, 0, 0, 160, color); ctx.restore();
    this.text(ctx, left > 0 ? `Schreib !${word}` : "Letzte Chance …", x, y + 122, 62, "#ffe25f");
    ctx.fillStyle = "#14060a"; ctx.fillRect(x - 368, y + 172, 736, 34); ctx.fillStyle = left < 0.35 ? "#ff4b3e" : "#fff"; ctx.fillRect(x - 360, y + 180, 720 * left, 18);
  }

  inBody(ctx) { const p = this.prey, s = this.size; ctx.translate(p.x, this.floor - (p.hop || 0) * this.flock.scale); ctx.scale(s * p.dir, s); ctx.rotate(p.tilt || 0); }

  drawSpikes(ctx, charge) {
    const back = [[10, -66, 9], [3, -56, 12], [-6, -47, 16], [-16, -42, 18], [-26, -46, 15], [-35, -52, 10]];
    ctx.save(); this.inBody(ctx); ctx.lineJoin = "round"; ctx.lineWidth = 1.6; ctx.strokeStyle = "rgba(20,40,10,0.9)";
    back.forEach(([x, y, r], i) => {   // light climbs up the back while it charges
      const lit = clamp(charge * back.length - (back.length - 1 - i), 0, 1);
      ctx.fillStyle = `rgb(${Math.round(70 + lit * 150)},${Math.round(130 + lit * 125)},${Math.round(50 + lit * 40)})`; ctx.save(); ctx.translate(x, y); ctx.rotate(-0.5);
      ctx.beginPath(); for (const [a, b] of [[-0.55, 0.5], [-0.5, -0.7], [-0.12, -0.55], [0, -1.35], [0.2, -0.5], [0.5, -0.5], [0.55, 0.5]]) ctx.lineTo(a * r, b * r);
      ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
    });
    ctx.restore();
  }

  drawFace(ctx, charge) {
    ctx.save(); this.inBody(ctx); ctx.lineCap = "round"; ctx.strokeStyle = "#1c1410"; ctx.lineWidth = 1;
    const dead = this.phase === "won";
    ctx.fillStyle = dead ? "#fff" : "#ffe14a"; ctx.beginPath(); ctx.ellipse(23, -62, 4.6, 3.6, 0, 0, 7); ctx.fill(); ctx.stroke();
    if (dead) { ctx.lineWidth = 1.4; ctx.beginPath(); for (const k of [-1, 1]) { ctx.moveTo(21, -62 - 2 * k); ctx.lineTo(25, -62 + 2 * k); } ctx.stroke(); }
    else { ctx.fillStyle = charge > 0.5 ? "#4fae10" : "#d8232f"; ctx.beginPath(); ctx.ellipse(24, -62, 1.3, 3, 0, 0, 7); ctx.fill(); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(17, -68); ctx.lineTo(28, -65); ctx.stroke(); }
    ctx.strokeStyle = "rgba(20,10,5,0.4)"; ctx.lineWidth = 1.2; ctx.beginPath();   // scales
    for (const [x, y] of [[-20, -28], [-8, -22], [6, -26], [14, -36]]) { ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 4, y + 4, x + 8, y); }
    ctx.stroke(); ctx.restore();
  }

  drawIon(ctx, top, full) {
    const { x } = this.prey, age = this.flock.t - this.ion, wide = (150 + Math.sin(this.flock.t * 40) * 12) * clamp((1.8 - age) * 3, 0, 1), light = ctx.createLinearGradient(x - wide, 0, x + wide, 0);
    for (const [at, color] of [[0, "rgba(70,170,255,0)"], [0.35, "rgba(90,190,255,0.75)"], [0.5, "#fff"], [0.65, "rgba(90,190,255,0.75)"], [1, "rgba(70,170,255,0)"]]) light.addColorStop(at, color);
    ctx.fillStyle = light; ctx.fillRect(x - wide, top, wide * 2, full);
  }

  drawShell(ctx, { from, to, k, high, rocket }) {
    const at = (q) => [from[0] + (to[0] - from[0]) * q, from[1] + (to[1] - from[1]) * q - Math.sin(q * Math.PI) * high], [x, y] = at(k), [px, py] = at(Math.max(0, k - 0.12));
    ctx.lineCap = "round"; ctx.strokeStyle = rocket ? "rgba(235,235,240,0.7)" : "rgba(255,200,90,0.6)"; ctx.lineWidth = 12; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(x, y); ctx.stroke();
    ctx.fillStyle = rocket ? "#e23b3b" : "#2b2b26"; ctx.beginPath(); ctx.arc(x, y, 11, 0, 7); ctx.fill();
  }

  drawBoom(ctx, { x, y, size, at }) {
    const t = this.flock.t - at, out = Math.min(1, t * 5);
    ctx.globalAlpha = clamp(1 - t, 0, 1) * 0.92;
    for (let i = 0; i < 10; i++) {
      const a = i * 2.4 + at, r = (18 + (i % 4) * 11) * size * out * (1 + t * 0.6);
      ctx.fillStyle = (t < 0.28 ? ["#fff3b0", "#ffb02e", "#ff5a1f"] : ["#4a4a50", "#2f2f35", "#6a6a70"])[i % 3];
      ctx.beginPath(); ctx.arc(x + Math.cos(a) * 62 * size * out, y + Math.sin(a) * 52 * size * out - t * 40, r, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  drawJet(ctx, x, y) {
    ctx.save(); ctx.translate(x, y); ctx.scale(this.side * 1.5, 1.5); ctx.lineJoin = "round"; ctx.strokeStyle = "#1d222c"; ctx.lineWidth = 3.5;
    const shape = (color, ...dots) => { ctx.fillStyle = color; ctx.beginPath(); for (let i = 0; i < dots.length; i += 2) ctx.lineTo(dots[i], dots[i + 1]); ctx.closePath(); ctx.fill(); ctx.stroke(); };
    const fire = ctx.createLinearGradient(-230, 0, -90, 0); fire.addColorStop(0, "rgba(255,140,30,0)"); fire.addColorStop(1, "#ffe9a0"); ctx.fillStyle = fire; ctx.beginPath(); ctx.moveTo(-90, -9); ctx.lineTo(-230, 2); ctx.lineTo(-90, 11); ctx.fill();
    shape("#6f7b8f", -92, -10, -116, -50, -88, -50, -50, -12); shape("#8f9bb0", -96, -12, 60, -15, 128, 2, 60, 13, -96, 12); shape("#bfe9ff", 30, -14, 48, -27, 74, -22, 86, -9); shape("#6f7b8f", 20, 2, -60, 40, -84, 40, -44, 2);
    ctx.restore();
  }
}
