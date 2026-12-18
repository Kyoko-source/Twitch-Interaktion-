// "!snipe" with the name of a chick: nobody does that. A police helicopter crosses the whole picture and fires, everybody
// ducks, whoever aimed at the chick dies, and then forty SEK officers storm in from both sides and take the body away.
import { Chicken, GROUND, H, W, clamp, rand, stepTo } from "./flock-base.js";
import { Show } from "./flock-shows.js";

const AIM = 3;        // seconds it aims at the chick
const DUCK = 2.2;     // seconds until the others hear the helicopter
const FLY = 5;        // seconds the helicopter takes from left to right (the sound in tools/stream-sounds/make.py fits to it)
const COPS = 40;
const RUN = 1.9;      // seconds until they are all there
const FAR = 430;      // so far outside the helicopter starts and ends
const ORDERS = ["AUF DEN BODEN! POLIZEI!", "POLIZEI! AUF DEN BODEN!", "FLÜGEL HOCH!", "KEINE BEWEGUNG!"];

/** The rifle of the officers, also for whoever aims at the chick; in the coordinates of the chicken. */
export function drawRifle(ctx) {
  ctx.save(); ctx.translate(14, -31); ctx.rotate(0.04); ctx.lineJoin = "round"; ctx.fillStyle = "#23262e"; ctx.strokeStyle = "#07080b"; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(-18, -2); ctx.lineTo(-18, 8); ctx.lineTo(-4, 4); ctx.lineTo(2, 4); ctx.lineTo(0, 14); ctx.lineTo(7, 14); ctx.lineTo(9, 4); ctx.lineTo(26, 4); ctx.lineTo(26, 1.5); ctx.lineTo(44, 1.5); ctx.lineTo(44, -2); ctx.lineTo(26, -2); ctx.lineTo(24, -5); ctx.lineTo(-4, -5); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillRect(4, -10, 12, 4); ctx.restore();
}

/** Helmet with visor, vest and rifle. */
export function drawGear(ctx, bird) {
  ctx.save(); ctx.lineJoin = "round"; ctx.strokeStyle = "#05070b"; ctx.lineWidth = 2;
  ctx.fillStyle = "#151a24"; ctx.beginPath(); ctx.moveTo(5, -47); ctx.lineTo(30, -47); ctx.lineTo(28, -24); ctx.quadraticCurveTo(8, -9, -24, -17); ctx.quadraticCurveTo(-25, -37, 5, -41); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#1d2430"; ctx.beginPath(); ctx.moveTo(3, -52); ctx.quadraticCurveTo(-2, -84, 18, -85); ctx.quadraticCurveTo(36, -84, 36, -67); ctx.lineTo(14, -67); ctx.lineTo(12, -52); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "rgba(120,190,235,0.62)"; ctx.beginPath(); ctx.moveTo(15, -69); ctx.lineTo(37, -69); ctx.quadraticCurveTo(39, -60, 33, -57); ctx.lineTo(17, -57); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = "rgba(255,255,255,0.8)"; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(21, -66); ctx.lineTo(25, -60); ctx.stroke();
  ctx.save(); ctx.translate(17, -76); ctx.scale(bird.dir < 0 ? -1 : 1, 1); ctx.fillStyle = "#fff"; ctx.font = "900 12px Inter, system-ui, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("SEK", 0, 0); ctx.restore();   // never mirrored
  ctx.restore();
  drawRifle(ctx);
}

/** target: {x, y, fires, dir}: where the gun points, whether it shoots, and which way the helicopter looks (1: right). */
export function drawHeli(ctx, x, y, t, target) {
  const dir = target.dir || 1, gunX = x + 38 * dir, gunY = y + 88, toX = target.x - gunX, toY = target.y - gunY;
  ctx.save(); ctx.lineCap = ctx.lineJoin = "round";
  if (target.fires) {
    for (let i = 0; i < 5; i++) {   // tracers
      const k = (t * 3.1 + i / 5) % 1, end = Math.min(1, k + 0.13), off = Math.sin(i * 9 + Math.floor(t * 18)) * 24;
      ctx.strokeStyle = "rgba(255,170,50,0.45)"; ctx.lineWidth = 11; ctx.beginPath(); ctx.moveTo(gunX + (toX + off) * k, gunY + toY * k); ctx.lineTo(gunX + (toX + off) * end, gunY + toY * end); ctx.stroke();
      ctx.strokeStyle = "#fff3b0"; ctx.lineWidth = 4; ctx.stroke();
    }
    ctx.fillStyle = "#ffd75a"; ctx.beginPath();   // always lit, it only changes its shape: no flashing
    const a0 = Math.atan2(toY, toX), tipX = gunX + Math.cos(a0) * 64, tipY = gunY + Math.sin(a0) * 64;
    for (let i = 0; i < 12; i++) { const r = i % 2 ? 11 : rand(28, 46), a = (i / 12) * Math.PI * 2; ctx.lineTo(tipX + Math.cos(a) * r, tipY + Math.sin(a) * r); }
    ctx.fill();
  }
  ctx.save(); ctx.translate(gunX, gunY); ctx.rotate(Math.atan2(toY, toX)); ctx.fillStyle = "#1a1d24"; ctx.strokeStyle = "#05070b"; ctx.lineWidth = 3; ctx.beginPath(); ctx.rect(-16, -9, 34, 18); ctx.rect(18, -5, 46, 10); ctx.fill(); ctx.stroke(); ctx.restore();
  ctx.translate(x, y); ctx.scale(1.25 * dir, 1.25); ctx.rotate(0.07); ctx.strokeStyle = "#070b16"; ctx.lineWidth = 4;
  const word = (text, at, high) => { ctx.save(); ctx.translate(at, high); ctx.scale(dir, 1); ctx.fillText(text, 0, 0); ctx.restore(); };   // never mirrored
  const shape = (color, draw) => { ctx.fillStyle = color; ctx.beginPath(); draw(); ctx.closePath(); ctx.fill(); ctx.stroke(); };
  shape("#1c3f96", () => { ctx.moveTo(-60, -26); ctx.lineTo(-236, -34); ctx.lineTo(-262, -84); ctx.lineTo(-284, -84); ctx.lineTo(-272, -18); ctx.lineTo(-60, 22); });   // tail
  ctx.save(); ctx.translate(-268, -50); ctx.rotate(t * 31); ctx.strokeStyle = "rgba(20,24,34,0.75)"; ctx.lineWidth = 6; for (let i = 0; i < 2; i++) { ctx.rotate(Math.PI / 2); ctx.beginPath(); ctx.moveTo(-30, 0); ctx.lineTo(30, 0); ctx.stroke(); } ctx.restore();
  ctx.strokeStyle = "#11141c"; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(-34, 48); ctx.lineTo(-44, 76); ctx.moveTo(52, 48); ctx.lineTo(60, 76); ctx.moveTo(-80, 76); ctx.lineTo(96, 76); ctx.quadraticCurveTo(112, 76, 116, 64); ctx.stroke();   // skids
  ctx.strokeStyle = "#070b16"; ctx.lineWidth = 4;
  shape("#2350bd", () => { ctx.moveTo(-84, -18); ctx.quadraticCurveTo(-70, -54, -10, -56); ctx.lineTo(44, -54); ctx.quadraticCurveTo(116, -44, 132, 12); ctx.quadraticCurveTo(130, 48, 70, 50); ctx.lineTo(-44, 50); ctx.quadraticCurveTo(-84, 40, -84, -18); });
  shape("#bfe9ff", () => { ctx.moveTo(58, -44); ctx.quadraticCurveTo(106, -34, 122, 8); ctx.lineTo(62, 8); });
  shape("#10131b", () => ctx.rect(-14, -36, 56, 66));   // open door, and who sits in it
  ctx.fillStyle = "#3b4759"; ctx.beginPath(); ctx.arc(16, -8, 15, 0, 7); ctx.fill(); ctx.fillRect(2, 2, 28, 26);
  ctx.fillStyle = "#1d2430"; ctx.beginPath(); ctx.arc(16, -12, 17, Math.PI, 0); ctx.fill(); ctx.fillStyle = "#8ccbef"; ctx.fillRect(16, -13, 17, 8); ctx.fillStyle = "#f5a623"; ctx.beginPath(); ctx.moveTo(30, -4); ctx.lineTo(42, 1); ctx.lineTo(29, 5); ctx.fill();
  ctx.fillStyle = "#fff"; ctx.fillRect(-82, 32, 206, 6); ctx.font = "900 25px Inter, system-ui, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; word("SEK", -50, 2); ctx.font = "900 19px Inter, system-ui, sans-serif"; word("POLIZEI", -134, -9);
  shape("#39435a", () => { ctx.moveTo(-30, -55); ctx.lineTo(-18, -74); ctx.lineTo(30, -74); ctx.lineTo(40, -55); });   // engine
  ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(6, -74); ctx.lineTo(6, -90); ctx.stroke();
  ctx.fillStyle = "rgba(30,36,50,0.2)"; ctx.beginPath(); ctx.ellipse(6, -92, 240, 13, 0, 0, 7); ctx.fill();
  const blade = Math.cos(t * 23) * 238; ctx.strokeStyle = "rgba(16,20,30,0.85)"; ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(6 - blade, -92); ctx.lineTo(6 + blade, -92); ctx.stroke();
  ctx.restore();
}

export class Swat extends Show {
  constructor(flock, prey, { kid, kid_id }) {
    super(flock, [prey]);
    this.prey = prey; this.kidName = kid; this.kid = flock.families.kids.get(kid_id) || null;
    this.spot = clamp(prey.x, 640, W - 640);   // room for twenty officers on each side, and a bit away from the chick
    if (this.kid && Math.abs(this.kid.x - this.spot) < 270) this.spot = this.kid.x + (this.kid.x > W / 2 ? -270 : 270);
    this.heli = null; this.dust = []; this.shells = []; this.cops = []; this.shot = 0; this.hitAt = 0; this.speed = 0; this.cover = true;   // the chicks stay where they are from the start
    this.gather(99, prey.x);
    for (const guest of flock.guests) if (!guest.leaves) { this.crowd.push(guest); this.hold(guest); }
    flock.onBig("swat"); flock.onNews({ kind: "swat", a: prey.name, b: kid }); flock.sound("sek-ready");
  }

  /** Where the bullets hit the ground. */
  get aim() { return this.heli.x + 150; }

  move(dt) {
    const f = this.flock, t = this.t, { prey } = this;
    const low = this.phase === "in" ? t > DUCK : this.phase !== "away";
    this.cover = this.phase !== "away";
    for (const b of this.crowd) {
      b.ducks = low; b.hop = this.phase === "away" && t > 0.6 ? Math.max(0, Math.sin((t - 0.6) * 6 + b.lane)) * 22 : 0;
      if (low || this.phase !== "in") { b.walking = false; continue; }
      const side = Math.sign(b.x - this.spot) || 1;   // nobody wants to stand next to it
      if (Math.abs(b.x - this.spot) >= 200 || stepTo(b, this.spot + side * (205 + b.lane * 22), 170 * dt)) { b.walking = false; b.dir = -side; }
    }
    if (this.phase === "in") {   // sneaks to its spot and aims
      if (stepTo(prey, this.spot, 260 * dt)) { prey.dir = this.kid ? Math.sign(this.kid.x - prey.x) || 1 : 1; prey.rifle = true; }
      if (t > DUCK && !this.called) { this.called = true; f.sound("siren"); }
      if (t > AIM) { this.next("fly"); this.heli = { x: -FAR }; f.sound("sek-heli"); prey.rifle = false; prey.walking = false; prey.jumpAt = f.t; prey.dir = -1; }
    } else if (this.phase === "fly") {
      this.heli.x += ((W + FAR * 2) / FLY) * dt;
      if (!this.hitAt) prey.hop = Math.abs(Math.sin(f.t * 18)) * 8;   // trembles
      this.fire(t);
      if (!this.hitAt && this.aim > prey.x) this.hit();
      if (this.heli.x > W + FAR) { this.heli = null; this.storm(); }
    } else if (this.phase === "storm") {
      let there = true;
      for (const c of this.cops) there = stepTo(c, c.goal, c.pace * dt) && there;
      for (const c of this.cops) if (!c.walking) c.dir = -c.side;
      if (there && t > RUN + 1.5) { this.next("cuffs"); f.onBig(null); }
    } else if (this.phase === "cuffs") {
      for (const c of this.cops.slice(0, 2)) if (stepTo(c, this.spot + c.side * 52 * f.scale, 130 * dt)) c.dir = -c.side;
      if (t > 0.8 && !this.busted) { this.busted = true; f.sound("cock"); f.onNews({ kind: "busted", name: prey.name }); }
      if (t > 2) { this.next("away"); this.out = this.spot < W / 2 ? -1 : 1; f.sound("siren"); }
    } else {   // all of them leave on the same side, with the body in the middle
      this.speed = Math.min(440, this.speed + 400 * dt);
      for (const c of this.cops) { c.walking = true; c.dir = this.out; c.x += this.out * this.speed * dt; }
      prey.x += this.out * this.speed * dt; prey.hop = 12 + Math.abs(Math.sin(f.t * 10)) * 7;
      if (this.cops.every((c) => c.x < -70 || c.x > W + 70)) { this.end(); f.birds.delete(prey.name); return; }
    }
    if (this.hitAt) this.fall(dt);
    for (const d of this.dust) { d.vy += 900 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.life -= dt; }
    for (const c of this.shells) { c.vy += 1500 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.r += 14 * dt; }
    this.dust = this.dust.filter((d) => d.life > 0); this.shells = this.shells.filter((c) => c.y < GROUND);
  }

  fire(t) {
    if (t < this.shot || this.aim < -40 || this.aim > W + 60) return;
    this.shot = t + 0.055;
    const x = this.aim + rand(-34, 34);
    for (let i = 0; i < 5; i++) this.dust.push({ x, y: GROUND, vx: rand(-120, 120), vy: rand(-520, -120), r: rand(3, 9), life: rand(0.25, 0.6), color: ["#d9c7a0", "#b5a27c", "#ffe27a"][i % 3] });
    this.shells.push({ x: this.heli.x - 10, y: null, vx: rand(-160, -40), vy: rand(-260, -60), r: 0 });
  }

  hit() {
    const f = this.flock, { prey } = this;
    this.hitAt = f.t; this.drops = 0; this.lies = false; prey.hop = 0;
    f.sound("splat"); f.sound("cluck"); f.bleed(prey.x, GROUND - 48 * f.scale, 190, 1); f.puff(prey.x, GROUND - 45 * f.scale, 26, [prey.color]);
  }

  /** One high arc, then it stays on its back. */
  fall() {
    const f = this.flock, { prey } = this, k = (f.t - this.hitAt) / 1.1;
    if (this.lies) return;
    if (k < 1) {
      prey.hop = 4 * 190 * k * (1 - k); prey.spin = 0.01 + k * Math.PI * 3; prey.walking = false;
      if (f.t > this.drops) { this.drops = f.t + 0.06; f.bleed(prey.x, GROUND - (prey.hop + 40) * f.scale, 8, 0); }
      return;
    }
    this.lies = true; Object.assign(prey, { hop: 0, spin: 0, fallen: true });
    f.sound("splat"); f.bleed(prey.x, GROUND - 20 * f.scale, 50, 0); f.pools.push({ x: prey.x, size: 0, most: 105 * f.scale, life: 8 });
  }

  /** Twenty from the left and twenty from the right, in two rows, and all of them arrive at once. */
  storm() {
    const f = this.flock, s = f.scale, near = 104 * s, gap = Math.min(46 * s, (Math.min(this.spot, W - this.spot) - near - 30) / 10);
    this.next("storm"); f.sound("sek-shout");
    for (let i = 0; i < COPS; i++) {
      const side = i % 2 ? 1 : -1, n = Math.floor(i / 2), place = (Math.floor(n / 2) + (n % 2) / 2) * gap, goal = this.spot + side * (near + place), x = side < 0 ? -60 - place : W + 60 + place;
      const cop = Object.assign(new Chicken(`sek${i}`, x, n % 2 ? 0 : 3), { guest: true, until: Infinity, color: "#3b4759", hats: ["sek"], speed: 170, side, goal, pace: Math.abs(goal - x) / RUN });
      this.cops.push(cop); this.hold(cop); f.guests.push(cop);
    }
  }

  free(bird) { super.free(bird); Object.assign(bird, { ducks: false, rifle: false, fallen: false }); }

  end() { const cops = new Set(this.cops); this.flock.guests = this.flock.guests.filter((g) => !cops.has(g)); this.cops = []; this.cover = false; super.end(); }

  back() {}

  front(ctx) {
    const f = this.flock, t = this.t, s = f.scale, { prey, kid } = this;
    if (this.phase === "in" && kid && prey.rifle) {   // a laser and a crosshair on the chick
      const x = kid.x + Math.sin(f.t * 5) * 5, y = GROUND - 28 * s + Math.cos(f.t * 4) * 5, r = 34 * s;
      ctx.strokeStyle = "rgba(255,40,40,0.55)"; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(prey.x + prey.dir * 58 * s, GROUND - 44 * s); ctx.lineTo(x, y); ctx.stroke();
      ctx.strokeStyle = "#ff2a2a"; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(x, y, r, 0, 7);
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { ctx.moveTo(x + a * r * 0.6, y + b * r * 0.6); ctx.lineTo(x + a * r * 1.4, y + b * r * 1.4); }
      ctx.stroke(); f.write(ctx, "Piep?!", x, GROUND - 112 * s, 32, "#1b1729", "#fff");
    }
    if (this.phase === "fly" && !this.hitAt) f.write(ctx, t < 1 ? "Ups …" : "Mama!", prey.x, GROUND - 118 * s, 38, "#1b1729", "#fff");
    if ((this.phase === "in" && t > DUCK) || this.phase === "fly") this.crowd.filter((b) => Math.abs(b.x - prey.x) > 190 && b.x > 60 && b.x < W - 60).slice(0, 4).forEach((b, i) => f.write(ctx, ["DECKUNG!", "RUNTER!", "Aaaah!", "Kopf runter!"][i], b.x, GROUND - 96 * s - (i % 2) * 34, 28, "#ffe25f"));
    for (const d of this.dust) { ctx.globalAlpha = clamp(d.life * 4, 0, 1); ctx.fillStyle = d.color; ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, 7); ctx.fill(); }
    ctx.globalAlpha = 1;
    if (this.phase === "storm" && t > 0.35) for (const side of [-1, 1]) {   // both sides shout, never the same
      const n = Math.floor((t - 0.35) / 1.1) * 2 + (side > 0 ? 1 : 0), middle = side < 0 ? Math.max(350, this.spot - 330) : Math.min(W - 350, this.spot + 330);
      f.write(ctx, ORDERS[n % ORDERS.length], middle + rand(-3, 3), GROUND - 122 * s - (side > 0 ? 62 : 0) + rand(-2, 2), 46, "#fff", "rgba(190,20,20,0.95)");
    }
    if (this.busted && this.phase !== "in") f.emoji(ctx, "⛓️", prey.x, GROUND - (34 + (prey.hop || 0)) * s, 44 * s);
  }

  /** The helicopter high above, and its bullets down to the chickens. */
  whole(ctx, full) {
    if (!this.heli) return;
    const { x } = this.heli, t = this.flock.t, y = H - full + full * 0.16 + Math.sin(t * 2.6) * 9;
    for (const c of this.shells) { if (c.y === null) c.y = y + 88; ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.r); ctx.fillStyle = "#e3b23c"; ctx.fillRect(-7, -2.5, 14, 5); ctx.restore(); }
    drawHeli(ctx, x, y, t, { x: this.aim, y: GROUND, fires: this.aim > -40 && this.aim < W + 60 });
  }
}
