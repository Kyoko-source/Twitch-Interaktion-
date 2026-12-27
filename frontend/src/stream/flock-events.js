// Two more scenes: dancing pallbearers for a chicken that was shot (Funeral), and grain from the sky for bits (Feast).
import { GROUND, W, clamp, hash, rand, stepTo } from "./flock-base.js";
import { Show } from "./flock-shows.js";

const BEAT = 0.476;   // seconds, the same as in audio.js

export class Funeral extends Show {
  constructor(flock, dead) {
    super(flock, [dead]);
    this.dead = dead; dead.inside = true; dead.hop = 0;
    this.dir = Math.random() < 0.5 ? 1 : -1; this.x = this.dir > 0 ? -330 : W + 330; this.lid = this.tilt = this.up = 0;
    this.gather(7, this.x);
    const mourners = this.crowd;
    this.crowd = [];
    this.invite(6, -this.dir);
    this.bearers = this.crowd;
    this.bearers.forEach((b, i) => Object.assign(b, { dress: "anzug", color: "#8a5a3b", lane: i % 2 ? 3 : 0 }));
    this.mourners = mourners;
    this.crowd = [...this.bearers, ...mourners];
    flock.sound("funeral");
  }

  seat(i) { return this.x + (Math.floor(i / 2) - 1) * 88 * this.flock.scale + (i % 2 ? 14 : -14); }

  move(dt) {
    const f = this.flock, s = f.scale, { dir, dead } = this, t = this.t, mid = W / 2;
    const mourners = this.mourners.filter((b) => this.crowd.includes(b)), half = Math.ceil(mourners.length / 2);
    mourners.forEach((b, i) => {   // they stand on both sides and bow their heads
      const there = stepTo(b, clamp(mid + (i < half ? -1 : 1) * (330 + (i < half ? i : i - half) * 85) * s, 60, W - 60), 230 * dt);
      if (there) b.dir = Math.sign(this.x - b.x) || 1;
      b.tilt = there && this.phase === "in" ? 0.22 : 0;
      b.hop = this.phase === "dance" ? Math.abs(Math.sin(((this.t + i * 0.05) / BEAT) * Math.PI)) * 22 : this.phase === "out" && t < 2 ? Math.abs(Math.sin(f.t * 9 + i)) * 40 : 0;
    });
    let bob = 0;
    if (this.phase === "in") {
      const k = clamp(t / 5.4, 0, 1), from = dir > 0 ? -330 : W + 330;
      this.x = from + (mid - from) * k; bob = Math.abs(Math.sin(t * 4.2)) * 4; this.tilt = Math.sin(t * 4.2) * 0.015;
      if (t > 5.6) this.next("dance");
    } else if (this.phase === "dance") {
      const beat = t / BEAT, bar = Math.floor(beat / 4);
      bob = Math.abs(Math.sin(beat * Math.PI)) * (bar % 2 ? 30 : 16);
      this.x = mid + Math.sin((beat * Math.PI) / 4) * 120 * s; this.tilt = Math.sin((beat * Math.PI) / 2) * 0.13;
      if (t > BEAT * 10) { this.next("out"); f.sound("creak"); this.lid = 0; }
    } else {
      this.x += (mid - this.x) * Math.min(1, dt * 6); this.tilt *= 1 - Math.min(1, dt * 8);
      this.lid = clamp(t / 0.45, 0, 1);
      if (t > 0.4 && !this.risen) {
        this.risen = true; Object.assign(dead, { inside: false, x: this.x, dir }); f.sound("boing"); f.puff(this.x, GROUND - 130 * s, 24, [dead.color, "#ffffff"]);
      }
      if (this.risen && t < 2.6) { dead.x = this.x; dead.hop = 88 + Math.abs(Math.sin((t - 0.4) * 5)) * 46 * clamp(2.4 - t, 0, 1); dead.dir = Math.sin(t * 5) > 0 ? 1 : -1; }
      if (t >= 2.6) {   // jumps down, the coffin breaks
        if (!this.broken) { this.broken = true; f.sound("splat"); f.puff(this.x, GROUND - 90 * s, 40, ["#6b4426", "#4a2d17", "#8a5a33"]); }
        dead.hop = Math.max(0, dead.hop - 330 * dt);
      }
      if (t > 3.6) { this.end(); for (const b of this.bearers) b.dress = "anzug"; return; }
    }
    this.up = bob;
    this.bearers.forEach((b, i) => {
      if (!this.crowd.includes(b)) return;
      b.walking = this.phase === "in" || this.phase === "dance";
      b.x = this.seat(i); b.dir = this.phase === "dance" && Math.floor(t / (BEAT * 4)) % 2 ? -dir : dir; b.hop = this.phase === "out" ? (t < 2 ? Math.abs(Math.sin(f.t * 16 + i)) * 10 : 0) : bob;
    });
  }

  free(bird) { super.free(bird); bird.tilt = 0; }

  back() { /* nothing behind them */ }

  front(ctx) {
    const f = this.flock, s = f.scale, t = this.t;
    if (!this.broken) {
      const w = 150, name = this.dead.name;
      ctx.save(); ctx.translate(this.x, GROUND - (84 + this.up) * s); ctx.scale(s, s); ctx.rotate(this.tilt); ctx.lineJoin = "round"; ctx.strokeStyle = "#2a180a"; ctx.lineWidth = 3.5;
      const board = (color, y, h, inset) => { ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(-w + inset, y); ctx.lineTo(w - inset, y); ctx.lineTo(w, y + h); ctx.lineTo(-w, y + h); ctx.closePath(); ctx.fill(); ctx.stroke(); };
      board("#6b4426", -44, 44, 0);
      ctx.fillStyle = "#e0b23a"; for (const x of [-96, 0, 96]) ctx.fillRect(x - 18, -12, 36, 5);   // handles
      ctx.save(); ctx.translate(-w, -44); ctx.rotate(-this.lid * 1.15);   // the lid opens at one end
      ctx.fillStyle = "#7d5230"; ctx.beginPath(); ctx.moveTo(-4, 0); ctx.lineTo(14, -20); ctx.lineTo(w * 2 - 14, -20); ctx.lineTo(w * 2 + 4, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#f3ead8"; ctx.fillRect(w - 3, -17, 6, 14); ctx.fillRect(w - 8, -13, 16, 5); ctx.restore();
      ctx.restore();
      if (this.x > 130 && this.x < W - 130) f.write(ctx, `R.I.P. ${name}`, this.x, GROUND - (90 + this.up) * s + 3, 26 * s, "#f7e3a6");
      if (this.phase === "in") for (const side of [-1, 1]) f.emoji(ctx, "💐", this.x + side * 100 * s, GROUND - (84 + 78 + this.up) * s, 36 * s);
    }
    if (this.phase === "in") for (const [i, b] of this.mourners.entries()) if (!b.walking && b.held) f.emoji(ctx, "💧", b.x + b.dir * 30 * s, GROUND - (54 - ((t * 0.9 + i * 0.37) % 1) * 46) * s, 20 * s);
    if (this.phase === "dance") for (let i = 0; i < 6; i++) f.write(ctx, i % 2 ? "♪" : "♫", this.x + Math.sin(f.t * 2 + i * 2) * 290 * s, GROUND - (190 + ((f.t * 60 + i * 40) % 130)) * s, 46, ["#ff5fd2", "#5fe3ff", "#ffe25f"][i % 3]);
    if (this.risen && t > 0.6 && t < 3.4) f.write(ctx, t < 2 ? "Ey! Ich leb noch!" : "Tolle Party übrigens.", this.dead.x, GROUND - (100 + this.dead.hop) * s, 38, "#1b1729", "#fff");
  }
}

const SMALL_MEAL = 100;   // bits: up to here everybody survives the meal, as in twitch_bot_flock.py

export class Feast extends Show {
  constructor(flock, { name, bits }) {
    super(flock, []);
    this.name = name; this.bits = bits; this.many = Math.round(clamp(30 + bits * 0.25, 30, 260)); this.fallen = 0; this.grains = []; this.eaten = 0;
    this.gather(40, W / 2);
    const missing = Math.max(0, 6 - this.crowd.length);
    this.invite(Math.ceil(missing / 2), -1); this.invite(Math.floor(missing / 2), 1);
    for (const b of this.crowd) b.eaten = 0;
    flock.sound("feast"); flock.onNews({ kind: "bits", name, text: `${bits.toLocaleString("de-DE")} Bits – Futter für alle!` });
  }

  move(dt) {
    const f = this.flock, s = f.scale, t = this.t, big = this.bits >= 1000;
    if (this.phase === "in") {
      const due = Math.min(this.many, Math.floor((clamp(t - 0.6, 0, 6) / 6) * this.many));
      for (; this.fallen < due; this.fallen++) this.grains.push({ x: rand(70, W - 70), y: -20, vy: rand(60, 220), vx: rand(-25, 25), a: rand(0, 6), gem: Math.random() < 0.2, r: rand(8, 12) * (big ? 1.25 : 1) });
    }
    for (const g of this.grains) {
      if (g.rests) continue;
      g.vy += 700 * dt; g.y += g.vy * dt; g.x += g.vx * dt; g.a += dt * 5;
      const floor = GROUND - 6 + (hash(`${g.r}`) % 12);
      if (g.y >= floor) { g.y = floor; if (g.vy > 160) g.vy *= -0.32; else g.rests = true; }
    }
    const hungry = this.phase === "in" && t < 13.8;
    if (["in", "full"].includes(this.phase)) for (const b of this.crowd) {
      b.size = Math.min(b.plump || 1, b.size + dt * 0.6); b.hop = 0;
      if (b.pecks > f.t) { b.tilt = 0.55 + Math.sin(f.t * 26) * 0.3; b.walking = false; continue; }
      b.tilt = 0;
      if (b.prey && b.prey.gone) b.prey = null;
      if (hungry && !b.prey) {   // the nearest one that nobody else is running for
        let best = 1e9;
        for (const g of this.grains) if (!g.wanted && !g.gone && g.y > 120 && Math.abs(g.x - b.x) < best) { best = Math.abs(g.x - b.x); b.prey = g; }
        if (b.prey) b.prey.wanted = true;
      }
      if (!b.prey) { b.walking = false; continue; }
      const side = Math.sign(b.prey.x - b.x) || 1;
      if (stepTo(b, b.prey.x - side * 26 * s, (t > 8 ? 680 : 400) * dt) && b.prey.rests) {
        b.dir = side;
        for (const g of this.grains) if (g.rests && Math.abs(g.x - b.prey.x) < 26 * s) g.gone = true;   // a beak full
        b.prey.gone = true; b.prey = null; b.pecks = f.t + 0.2; this.eaten += 1; b.eaten += 1; b.plump = Math.min(1.55, 1 + b.eaten * 0.05); f.sound("peck");
      }
    }
    this.grains = this.grains.filter((g) => !g.gone);
    if (this.phase === "in" && (t > 14 || (t > 7.6 && !this.grains.length))) { this.next("full"); f.sound("burp"); }
    if (this.phase === "full") {
      for (const b of this.crowd) { b.walking = false; b.prey = null; b.hop = t < 0.35 ? Math.sin((t / 0.35) * Math.PI) * 14 : 0; }
      if (!this.spread) {   // nobody wants to stand too close now
        this.spread = true;
        const row = [...this.crowd].sort((a, b) => a.x - b.x), n = row.length, room = Math.min(190 * s, (W - 220) / Math.max(1, n - 1));
        let edge = 110;
        row.forEach((b, i) => { b.seat = clamp(b.x, edge, W - 110 - (n - 1 - i) * room); edge = b.seat + room; });
      }
      for (const b of this.crowd) stepTo(b, b.seat, Math.max(330, Math.abs(b.seat - b.x) * 2) * dt);
      if (this.bits <= SMALL_MEAL) {   // happy, and slim again
        for (const b of this.crowd) { b.size = Math.max(b.guest ? 0.9 : 1, b.size - dt * 0.45); if (t > 0.6) b.hop = Math.abs(Math.sin((t - 0.6) * 7 + b.step)) * 16; }
        if (t > 2.8) this.end();
      } else if (t > 1.5) {
        this.next("swell"); f.sound("swell");
        const all = [...this.crowd].sort(() => Math.random() - 0.5), pause = Math.min(0.16, 1.6 / Math.max(1, all.length));
        all.forEach((b, i) => { b.bursts = 1.7 + i * pause; b.comes = i * pause * 1.5; });
        this.drops = clamp(Math.round(1500 / Math.max(1, all.length)), 70, 190);
      }
    } else if (this.phase === "swell") {
      for (const b of this.crowd) {
        if (b.inside) continue;
        stepTo(b, b.seat, 420 * dt); b.walking = false;
        b.size += dt * 0.42; b.tilt = Math.sin(f.t * 42 + b.step) * 0.07 * clamp(t, 0, 1); b.hop = Math.abs(Math.sin(f.t * 21 + b.step)) * 5 * clamp(t, 0, 1);
        if (t < b.bursts) continue;
        const y = GROUND - 45 * s * b.size;
        f.bleed(b.x, y, this.drops, rand(-1, 1)); f.puff(b.x, y, 9, [b.color]); f.pools.push({ x: b.x, size: 0, most: rand(80, 125) * s, life: rand(7, 9) });
        f.sound("burst"); b.inside = true; b.lands = b.x;
      }
      if (this.crowd.every((b) => b.inside)) this.next("gone");
    } else if (this.phase === "gone") {
      if (t > 1.9) { this.next("glide"); f.sound("heaven"); }
    } else if (this.phase === "glide") {   // back from heaven, each with a parachute
      let there = true;
      for (const b of this.crowd) {
        const k = clamp((t - b.comes) / 4, 0, 1);
        if (k <= 0) { there = false; continue; }
        if (b.inside) Object.assign(b, { inside: false, size: b.guest ? 0.9 : 1, quiet: true, chute: 1 });
        b.hop = ((1 - k) * 370) / s; b.fade = clamp(k * 5, 0, 1);
        b.tilt = Math.sin(f.t * 2.2 + b.step) * 0.2 * Math.min(1, (1 - k) * 4); b.x = clamp(b.lands + Math.sin(f.t * 1.5 + b.step) * 34 * (1 - k), 40, W - 40);
        if (k === 1) { if (b.chute === 1) { f.puff(b.x, GROUND - 8, 4, ["#fff", b.color]); f.sound("peck"); } b.quiet = false; b.chute = Math.max(0, b.chute - dt * 2); }
        if (b.chute > 0) there = false;
      }
      if (there) this.end();
    }
  }

  free(bird) { super.free(bird); Object.assign(bird, { tilt: 0, plump: 0, prey: null, pecks: 0, fade: 1, chute: 0 }); }

  back(ctx) {
    for (const g of this.grains) {
      ctx.globalAlpha = this.phase === "full" ? clamp(1.4 - this.t, 0, 1) : this.phase === "in" ? 1 : 0;
      if (g.gem) { this.flock.emoji(ctx, "💎", g.x, g.y - 8, g.r * 2.2); continue; }
      ctx.save(); ctx.translate(g.x, g.y - 4); ctx.rotate(g.a); ctx.fillStyle = "#ffc928"; ctx.strokeStyle = "#8a5a00"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-g.r * 0.5, g.r * 0.7); ctx.quadraticCurveTo(-g.r, -g.r * 0.9, 0, -g.r); ctx.quadraticCurveTo(g.r, -g.r * 0.9, g.r * 0.5, g.r * 0.7); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  front(ctx) {
    if (this.phase === "glide") { for (const b of this.crowd) if (!b.inside && b.chute > 0) this.drawChute(ctx, b); return; }
    if (this.phase === "swell" && this.t < 1.7) this.crowd.slice(0, 5).forEach((b, i) => { if (this.t > 0.3 + i * 0.15) this.flock.write(ctx, ["Oh oh …", "Zu viel!", "Mir ist schlecht …", "Hilfe!", "Uiuiui …"][i], b.x, GROUND - 112 * this.flock.scale * b.size, 34, "#ff9c8a"); });
    if (this.phase !== "full") return;
    const fat = [...this.crowd].sort((a, b) => b.eaten - a.eaten).slice(0, 5), s = this.flock.scale;
    fat.forEach((b, i) => { if (this.t > i * 0.12) this.flock.write(ctx, ["RÜLPS!", "Uff …", "Burp!", "Satt!", "Mampf."][i], b.x, GROUND - 112 * s * b.size, 38 - i * 3, "#ffe25f"); });
  }

  /** Parachute and halo. */
  drawChute(ctx, b) {
    const f = this.flock, s = f.scale, colors = [["#e2445c", "#fff"], ["#3f86e8", "#fff"], ["#ffc928", "#e2445c"], ["#37a86b", "#fff"]][hash(b.name) % 4];
    ctx.save(); ctx.globalAlpha = b.fade * Math.min(1, b.chute); ctx.translate(b.x, GROUND - 18 + b.lane * 6 - b.hop * s); ctx.scale(s, s); ctx.rotate(b.tilt * 0.6); ctx.lineJoin = ctx.lineCap = "round";
    ctx.strokeStyle = "#ffe25f"; ctx.lineWidth = 4.5; ctx.beginPath(); ctx.ellipse(b.dir * 19, -86, 15, 4.5, 0, 0, 7); ctx.stroke();
    const flat = b.chute, top = -112 - 58 * flat, edge = -118;
    ctx.strokeStyle = "rgba(30,24,40,0.8)"; ctx.lineWidth = 1.8; ctx.beginPath(); for (const x of [-50, -18, 18, 50]) { ctx.moveTo(x, edge); ctx.lineTo(b.dir * -4, -38); } ctx.stroke();
    ctx.lineWidth = 3; ctx.strokeStyle = "rgba(30,24,40,0.9)";
    for (let i = 0; i < 5; i++) {
      const x = (j) => -55 + j * 22;
      ctx.fillStyle = colors[i % 2]; ctx.beginPath(); ctx.moveTo(x(i), edge); ctx.bezierCurveTo(x(i) * 0.95, top + 14, x(i) * 0.5, top, 0, top); ctx.bezierCurveTo(x(i + 1) * 0.5, top, x(i + 1) * 0.95, top + 14, x(i + 1), edge); ctx.quadraticCurveTo((x(i) + x(i + 1)) / 2, edge - 9, x(i), edge); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }
}
