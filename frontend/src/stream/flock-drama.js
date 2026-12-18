// What happens in a bad marriage: one of the two cheats (Affair), and the other one comes with a tank (Revenge).
import { GROUND, W, clamp, rand, stepTo } from "./flock-base.js";
import { Show } from "./flock-shows.js";

export const BACK = 46;   // how high it sits when it is carried on somebody's back

/** up: how much higher the barrel points than usual. */
export function drawTank(f, ctx, { x: at, dir, rolls, kick: push, lift, up = 0, heart = true }) {
  const s = 1.25 * f.scale, shake = rolls ? Math.sin(f.t * 34) * 1.6 : 0, kick = push * 26, turn = (f.t * (rolls ? 130 : 0)) % 22;
  ctx.save(); ctx.translate(at - dir * kick * 0.6, GROUND + 4 + shake); ctx.scale(dir * s, s); ctx.lineJoin = ctx.lineCap = "round"; ctx.strokeStyle = "#1c2113"; ctx.lineWidth = 4;
  const shape = (color, draw) => { ctx.fillStyle = color; ctx.beginPath(); draw(); ctx.closePath(); ctx.fill(); ctx.stroke(); };
  const round = (color, x, y, r, line = true) => { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); if (line) ctx.stroke(); };
  ctx.save(); ctx.translate(34, -96); ctx.rotate(-0.12 + lift * 0.14 - up);   // barrel
  shape("#566038", () => ctx.rect(-10 - kick, -7, 118, 14)); shape("#434b2b", () => ctx.rect(100 - kick, -11, 24, 22)); ctx.restore();
  shape("#68733f", () => { ctx.moveTo(-72, -76); ctx.lineTo(-58, -118); ctx.lineTo(32, -118); ctx.lineTo(60, -92); ctx.lineTo(52, -76); });   // turret
  shape("#434b2b", () => ctx.rect(-46, -126, 56, 9));   // hatch
  shape("#68733f", () => { ctx.moveTo(-140, -44); ctx.lineTo(-130, -78); ctx.lineTo(104, -78); ctx.lineTo(146, -52); ctx.lineTo(140, -40); });   // hull
  ctx.fillStyle = "rgba(40,48,22,0.55)"; for (const [x, y, w, h] of [[-96, -66, 34, 12], [14, -70, 42, 10], [-34, -104, 26, 9], [84, -58, 26, 8]]) { ctx.beginPath(); ctx.ellipse(x, y, w / 2, h / 2, 0.2, 0, 7); ctx.fill(); }
  if (heart) { ctx.lineWidth = 2; shape("#e23b5a", () => { ctx.moveTo(-8, -84); ctx.bezierCurveTo(-30, -100, -14, -114, -8, -102); ctx.bezierCurveTo(-2, -114, 14, -100, -8, -84); });   // a heart, broken
  ctx.strokeStyle = "#fff"; ctx.beginPath(); ctx.moveTo(-8, -104); ctx.lineTo(-12, -98); ctx.lineTo(-5, -94); ctx.lineTo(-9, -86); ctx.stroke(); ctx.strokeStyle = "#1c2113"; ctx.lineWidth = 4; }
  shape("#2c2f27", () => { ctx.moveTo(-128, -50); ctx.lineTo(128, -50); ctx.quadraticCurveTo(160, -44, 146, -22); ctx.quadraticCurveTo(136, 0, 112, 0); ctx.lineTo(-112, 0); ctx.quadraticCurveTo(-136, 0, -146, -22); ctx.quadraticCurveTo(-160, -44, -128, -50); });   // tracks
  ctx.strokeStyle = "#5c6152"; ctx.lineWidth = 3; ctx.beginPath(); for (let x = -124 + turn; x < 124; x += 22) { ctx.moveTo(x, -4); ctx.lineTo(x + 7, -4); ctx.moveTo(-x, -47); ctx.lineTo(-x - 7, -47); } ctx.stroke();
  ctx.strokeStyle = "#1c2113"; for (let i = 0; i < 6; i++) { round("#68733f", -100 + i * 40, -24, 17); round("#2c2f27", -100 + i * 40 + Math.cos(turn / 3.5 + i) * 8, -24 + Math.sin(turn / 3.5 + i) * 8, 3, false); }
  ctx.restore();
}

export class Affair extends Show {
  constructor(flock, cheat, mate, lover) {
    super(flock, [cheat, mate, lover]);
    Object.assign(this, { cheat, mate, lover });
    for (const bird of [cheat, mate]) bird.mate = "";
    this.spot = clamp(lover.x, 260, W - 260);
  }

  move(dt) {
    const f = this.flock, s = f.scale, { cheat, mate, lover } = this, t = this.t, look = (a, b) => { a.dir = Math.sign(b.x - a.x) || a.dir; };
    if (this.phase === "in") {
      const ready = stepTo(lover, this.spot, 260 * dt);
      look(mate, cheat); if (ready) look(lover, cheat);
      cheat.dir = t < 1 ? Math.sign(mate.x - cheat.x) || 1 : Math.sign(this.spot - cheat.x) || 1;
      if (t > 2.2 && ready) { this.next("go"); this.love(lover.x, GROUND - 90 * s, 3); }
    } else if (this.phase === "go") {
      const side = Math.sign(cheat.x - lover.x) || 1;
      look(mate, cheat);
      if (stepTo(cheat, lover.x + side * 62 * s, Math.max(230, Math.abs(cheat.x - lover.x) * 0.8) * dt) || t > 5) { this.next("jump"); this.from = cheat.x; f.sound("pop"); look(lover, cheat); }
    } else if (this.phase === "jump") {
      const k = clamp(t / 0.55, 0, 1);
      Object.assign(cheat, { walking: false, dir: lover.dir, x: this.from + (lover.x - this.from) * k, hop: BACK * k + Math.sin(k * Math.PI) * 70 });
      if (k < 1) return;
      this.next("ride"); this.puffs = 0; this.way = lover.x > W / 2 ? -1 : 1; f.sound("affair"); this.love(lover.x, GROUND - 130 * s, 12);
      f.onNews({ kind: "affair", a: cheat.name, b: mate.name, c: lover.name });
    } else {
      if (t < 5.5) { lover.dir = this.way; lover.x = clamp(lover.x + this.way * 95 * dt, 120, W - 120); lover.walking = true; } else lover.walking = false;
      Object.assign(cheat, { x: lover.x, dir: lover.dir, walking: false, hop: BACK + Math.abs(Math.sin(f.t * 8)) * 7 });
      look(mate, cheat); mate.hop = t > 1 && t < 4 ? Math.abs(Math.sin(f.t * 15)) * 12 : 0;   // furious
      if (t > this.puffs) { this.puffs = t + 0.6; this.love(lover.x, GROUND - 130 * s, 2); }
      if (t > 6) { this.end(); cheat.rides = lover.name; mate.sad = true; }
    }
  }

  back() { /* nothing behind them */ }

  front(ctx) {
    const f = this.flock, s = f.scale, t = this.t, { cheat, mate } = this;
    const say = (text, bird, color = "#fff") => f.write(ctx, text, bird.x, GROUND - 118 * s, 34, "#1b1729", color);
    if (this.phase === "in" && t > 0.2) say(t < 1.2 ? "Ich geh mal kurz Zigaretten holen." : "Na du … 😏", cheat);
    if (this.phase === "ride" && t > 0.4 && t < 4) say(t < 1.8 ? "WAS?!" : "Das gibt Rache! 😡", mate, "#ffd0c9");
    if (this.phase === "ride") f.emoji(ctx, "💔", mate.x + 44 * s, GROUND - 92 * s, (34 + Math.sin(f.t * 6) * 5) * s);
    this.drawHearts(ctx);
  }
}

const PARTS = ["head", "wing", "wing", "leg", "leg", "body", "rump"];

export class Revenge extends Show {
  constructor(flock, cheat, mate, lover) {
    super(flock, [cheat, mate, lover].filter(Boolean));
    Object.assign(this, { cheat, mate, lover, parts: [], spits: [], lift: 0 });
    if (lover && cheat.rides === lover.name) cheat.hop = BACK; else this.down = true;
    cheat.rides = cheat.mate = mate.mate = ""; mate.sad = false; mate.dress = "stahlhelm";
    this.dir = cheat.x > W / 2 ? 1 : -1;   // where the tank drives: there is more room on the other side
    this.spot = clamp(cheat.x, 330, W - 330);
    this.x = this.dir > 0 ? -380 : W + 380; this.stop = this.spot - this.dir * 760;
    if ((this.stop - 150) * this.dir < (this.dir > 0 ? 0 : -W)) this.stop = this.dir > 0 ? 170 : W - 170;
    flock.sound("tank");
  }

  hatch() { return this.x - this.dir * 22; }

  move(dt) {
    const f = this.flock, s = f.scale, { cheat, mate, lover, dir } = this, t = this.t;
    if (!this.down) { cheat.hop = Math.max(0, cheat.hop - 160 * dt); this.down = !cheat.hop; }
    if (lover) {   // has nothing to do with it, honestly
      const far = clamp(this.spot + dir * 520, 90, W - 90), safe = Math.abs(far - this.spot) > 300 ? far : this.spot + dir * 240;
      if (stepTo(lover, safe, 330 * dt)) lover.dir = -dir;
      lover.hop = lover.walking ? 0 : Math.abs(Math.sin(f.t * 15)) * 6;
    }
    if (["in", "board", "aim"].includes(this.phase)) {
      const there = stepTo(cheat, this.spot, 200 * dt);
      if (there) cheat.dir = -dir;
      if (this.down && there && this.phase !== "in") cheat.hop = Math.abs(Math.sin(f.t * 17)) * 8;   // trembles
    }
    if (this.phase !== "in") for (const bird of [...f.birds.values(), ...f.guests]) {   // everybody else takes cover
      const way = Math.sign(bird.x - this.spot) || 1;
      if (f.taken(bird) || Math.abs(bird.x - this.spot) > 250 * s) continue;
      bird.x = clamp(bird.x + way * 260 * dt, 60, W - 60); bird.target = clamp(this.spot + way * 330 * s, 60, W - 60); bird.rest = 0;
    }
    if (this.phase === "in") {
      this.x += dir * Math.min(Math.abs(this.stop - this.x), Math.max(90, Math.abs(this.stop - this.x) * 1.5) * dt);
      this.rolls = true;
      const door = this.stop + dir * 215 * s, near = stepTo(mate, clamp(door, 60, W - 60), Math.max(260, Math.abs(door - mate.x) * 0.9) * dt);
      if ((near && Math.abs(this.stop - this.x) < 1) || t > 7) { this.x = this.stop; this.rolls = false; this.next("board"); this.from = mate.x; f.sound("pop"); }
    } else if (this.phase === "board") {   // climbs into the hatch
      const k = clamp(t / 0.8, 0, 1);
      Object.assign(mate, { walking: false, dir, x: this.from + (this.hatch() - this.from) * k, hop: 118 * k + Math.sin(k * Math.PI) * 80 });
      if (k >= 1) { this.next("aim"); f.sound("cock"); }
    } else if (this.phase === "aim") {
      this.lift = clamp(t / 1, 0, 1);
      if (t > 2.3) this.fire();
    } else if (this.phase === "boom") {
      this.kick = Math.max(0, 1 - t * 2.2);
      this.fly(dt);
      if (t > 2.6) { this.next("down"); this.from = mate.x; this.goal = this.spot - dir * 74 * s; f.sound("pop"); }
    } else if (this.phase === "down") {
      const k = clamp(t / 0.8, 0, 1), land = this.x + dir * 215 * s;
      mate.dress = ""; this.lift = 1 - k;
      Object.assign(mate, { x: this.from + (land - this.from) * k, hop: 118 * (1 - k) + Math.sin(k * Math.PI) * 60 });
      if (k >= 1) this.next("walk");
    } else if (this.phase === "walk") {
      mate.hop = 0;
      if (stepTo(mate, this.goal, 260 * dt) || t > 4) { mate.walking = false; mate.dir = dir; this.next("spit"); f.sound("hock"); this.spat = 0; }
    } else if (this.phase === "spit") {
      for (const at of [0.9, 2]) if (t > at && this.spat < at) { this.spat = at; this.spit(); }
      if (t > 3.4 && !this.told) { this.told = true; f.onNews({ kind: "over", a: mate.name, b: cheat.name }); f.sound("sad"); }
      if (t > 2.6) { this.rolls = true; this.speed = Math.min(600, (this.speed || 0) + 260 * dt); this.x -= dir * this.speed * dt; }
      if (t > 6.4) { f.birds.delete(cheat.name); this.end(); }
    }
    for (const p of this.spits) { p.vy += 900 * dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.y > GROUND - 6) { p.y = GROUND - 2; p.vx = p.vy = 0; p.flat = true; } }
  }

  fire() {
    const f = this.flock, s = f.scale, { cheat, dir } = this, x = cheat.x, y = GROUND - 42 * s;
    this.next("boom"); this.spot = x; this.kick = 1; f.sound("cannon-shot"); f.sound("splat");
    cheat.inside = true;
    for (const way of [-1, 1, dir]) f.bleed(x, y, 120, way);
    f.puff(x, y, 45, [cheat.color]);
    f.pools.push({ x, size: 0, most: 120 * s, life: 20 });
    this.parts = PARTS.map((kind, i) => ({ kind, x, y, vx: rand(-330, 330) + dir * 60, vy: rand(-820, -380), a: rand(0, 6), va: rand(-11, 11), lies: rand(-25, 25) + (i - 3) * 48 }));
  }

  /** The pieces land around the place where it stood and stay there. */
  fly(dt) {
    const f = this.flock, s = f.scale;
    for (const p of this.parts) {
      if (p.rests) continue;
      p.vy += 1300 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.a += p.va * dt;
      const goal = clamp(this.spot + p.lies * s, 40, W - 40);
      if (p.vy > 0) p.x += (goal - p.x) * Math.min(1, dt * 5);
      if (Math.random() < 0.4) f.bleed(p.x, p.y, 1, 0);
      if (p.y >= GROUND - 8 * s) {
        p.y = GROUND - 8 * s; f.bleed(p.x, p.y, 8, 0); f.sound("splat");
        if (p.vy > 420) { p.vy *= -0.3; p.vx *= 0.4; } else { p.rests = true; f.pools.push({ x: p.x, size: 0, most: rand(22, 46) * s, life: 18 }); }
      }
    }
  }

  spit() {
    const s = this.flock.scale, { mate, dir } = this;
    this.flock.sound("spit");
    for (let i = 0; i < 12; i++) this.spits.push({ x: mate.x + dir * 40 * s, y: GROUND - 58 * s, vx: dir * rand(60, 190), vy: rand(-190, 20), r: rand(2.5, 7) * s });
  }

  back(ctx) {
    this.drawTank(ctx);
    if (this.phase === "in" && !this.down) return;
    const s = this.flock.scale;
    for (const p of this.parts) this.drawPart(ctx, p, s);
  }

  drawPart(ctx, p, s) {
    const color = this.cheat.alien ? "#7ddc4a" : this.cheat.color, fill = (c, draw) => { ctx.fillStyle = c; ctx.beginPath(); draw(); ctx.fill(); ctx.stroke(); };
    ctx.save(); ctx.globalAlpha = this.phase === "spit" ? clamp(6.4 - this.t, 0, 1) : 1;
    ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.scale(s * 1.45, s * 1.45); ctx.lineJoin = ctx.lineCap = "round"; ctx.strokeStyle = "rgba(40,22,10,0.9)"; ctx.lineWidth = 2.5;
    const raw = (x, y, r) => { fill("#b3140e", () => ctx.ellipse(x, y, r, r * 0.8, 0, 0, 7)); fill("#f3ead8", () => ctx.arc(x, y, r * 0.35, 0, 7)); };   // where it came off
    if (p.kind === "head") {
      raw(-3, 14, 9); fill(color, () => ctx.arc(0, 0, 13, 0, 7)); fill("#f5a623", () => { ctx.moveTo(11, -4); ctx.lineTo(25, 1); ctx.lineTo(11, 6); ctx.closePath(); });
      ctx.fillStyle = "#e23b3b"; ctx.beginPath(); ctx.arc(-5, -14, 5, 0, 7); ctx.arc(2, -16, 5, 0, 7); ctx.fill();
      ctx.lineWidth = 2; ctx.beginPath(); for (const k of [-1, 1]) { ctx.moveTo(2, -4 * k); ctx.lineTo(8, 4 * k); } ctx.stroke();   // dead eye
    } else if (p.kind === "wing") { raw(-14, 0, 6); fill(color, () => { ctx.moveTo(-14, -6); ctx.quadraticCurveTo(6, -14, 20, -2); ctx.lineTo(12, 3); ctx.lineTo(14, 8); ctx.lineTo(3, 6); ctx.quadraticCurveTo(-6, 10, -14, 6); ctx.closePath(); }); }
    else if (p.kind === "leg") { raw(-12, 0, 6); ctx.strokeStyle = "#e08a1e"; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(12, 0); ctx.lineTo(18, -7); ctx.moveTo(12, 0); ctx.lineTo(21, 1); ctx.moveTo(12, 0); ctx.lineTo(17, 7); ctx.stroke(); }
    else { fill(color, () => ctx.ellipse(0, 0, p.kind === "body" ? 21 : 16, p.kind === "body" ? 14 : 11, 0, 0, 7)); raw(p.kind === "body" ? 17 : -13, 1, p.kind === "body" ? 11 : 9); }
    ctx.restore();
  }

  drawTank(ctx) { drawTank(this.flock, ctx, { x: this.x, dir: this.dir, rolls: this.rolls, kick: this.kick || 0, lift: this.lift }); }

  front(ctx) {
    const f = this.flock, s = f.scale, t = this.t, { cheat, mate, dir } = this, say = (text, bird, color = "#fff", y = 118) => f.write(ctx, text, bird.x, GROUND - (y + bird.hop) * s, 34, "#1b1729", color);
    if (this.phase === "in" && t > 0.3 && t < 2.6) say("RACHE!!! 😡", mate, "#ffd0c9");
    if (this.phase === "aim") { say(t < 1.5 ? "Schatz, ich kann das erklären!" : "Äh … Schatz?", cheat); }
    const muzzle = this.x + dir * 160 * 1.25 * s, level = GROUND - 92 * 1.25 * s;
    if (this.phase === "boom") {
      if (t < 0.16) {
        ctx.fillStyle = "#ffe36e"; ctx.beginPath(); for (let i = 0; i < 18; i++) { const r = (i % 2 ? 34 : 110) * s, a = (i / 18) * Math.PI * 2; ctx.lineTo(muzzle + Math.cos(a) * r, level + Math.sin(a) * r); } ctx.fill();
        ctx.strokeStyle = "rgba(255,240,180,0.9)"; ctx.lineWidth = 9; ctx.beginPath(); ctx.moveTo(muzzle, level); ctx.lineTo(this.spot, GROUND - 42 * s); ctx.stroke();
      }
      if (t < 1.8) for (let i = 0; i < 16; i++) {   // fireball, then smoke
        const a = i * 2.4, out = Math.min(1, t * 3.2), r = (26 + (i % 4) * 14) * s * out * (1 + t * 0.35), x = this.spot + Math.cos(a) * 95 * s * out, y = GROUND - 60 * s - Math.abs(Math.sin(a)) * 90 * s * out - t * 45;
        ctx.globalAlpha = clamp(1.8 - t, 0, 1) * 0.9; ctx.fillStyle = t < 0.35 ? ["#fff3b0", "#ffb02e", "#ff5a1f"][i % 3] : ["#4a4a50", "#2f2f35", "#6a6a70"][i % 3]; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
      }
      for (let i = 0; i < 6 && t < 2.2; i++) { ctx.globalAlpha = 0.45 * (1 - t / 2.2); ctx.fillStyle = "#dcdcdf"; ctx.beginPath(); ctx.arc(muzzle + dir * t * 40 + Math.sin(i * 2 + t * 2) * 22, level - t * (30 + i * 12), (14 + i * 4 + t * 16) * s, 0, 7); ctx.fill(); }
      ctx.globalAlpha = 1;
      if (t > 1) { const k = (t - 1) / 1.6; ctx.globalAlpha = clamp(1 - k, 0, 1); f.emoji(ctx, "👻", this.spot + Math.sin(k * 10) * 20, GROUND - 70 - k * 270, 64 * s); ctx.globalAlpha = 1; }
    }
    if (this.phase === "spit") {
      if (t < 0.85) say("Hrrrrk …", mate);
      else if ((t < 1.6) || (t > 2 && t < 2.8)) f.write(ctx, "PTUI!", mate.x + dir * 70 * s, GROUND - 104 * s, 44, "#b9f7ff");
      else if (t > 3) say("Das war's mit uns!", mate);
    }
    ctx.globalAlpha = this.phase === "spit" ? clamp(6.4 - t, 0, 1) : 1;
    for (const p of this.spits) { ctx.fillStyle = "#c9f4ff"; ctx.strokeStyle = "#6bb7cc"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(p.x, p.y, p.r * (p.flat ? 2 : 1), p.r * (p.flat ? 0.5 : 1), 0, 0, 7); ctx.fill(); ctx.stroke(); }
    ctx.globalAlpha = 1;
  }
}
