// "!grillen": a chicken puts up a grill and turns sausages, "!wurst" brings the others for one. Too many "!grillen",
// and it burns: the firefighter comes with helmet and hose and gets everybody wet. The server says who grills,
// who has eaten and when it burns; this draws it. Like the karaoke stage, it lives next to the scenes, not in the queue.
import { Chicken, GROUND, W, clamp, rand, stepTo } from "./flock-base.js";

const FIREMAN = 2.2;     // seconds after the fire until the firefighter appears
const SPRAY = [4.6, 11]; // from when to when there is water
const GONE = 15;         // seconds after the fire until he has left

export class Grill {
  constructor(flock) { this.flock = flock; this.want = null; this.clear(); }

  clear() { this.on = null; this.cook = null; this.guest = null; this.eaters = new Map(); this.fireman = null; this.drops = []; this.wet = new Map(); this.k = 0; }

  update(grill) { this.want = grill || null; }

  alive() { return Boolean(this.on); }

  /** Lets go of everybody. */
  release() {
    for (const bird of [this.cook, ...this.eaters.keys()]) if (bird) Object.assign(bird, { busyGrill: false, sausage: 0 });
    if (this.guest) this.guest.until = this.flock.t;
    if (this.fireman) Object.assign(this.fireman, { held: false, leaves: true });
  }

  move(dt) {
    const f = this.flock, want = this.want;
    if (want && (!this.on || this.on.id !== want.id)) {
      if (this.on) this.release();
      this.clear();
      let cook = f.birds.get(want.name);
      if (!cook || cook.leaves || f.taken(cook)) {   // a test, or the chicken is busy: somebody stands in
        cook = this.guest = Object.assign(new Chicken(`grill${Math.random()}`, Math.random() < 0.5 ? -60 : W + 60), { guest: true, until: Infinity });
        f.guests.push(cook);
      }
      this.cook = cook;
      this.on = { id: want.id, x: clamp(cook.x < 0 || cook.x > W ? rand(500, W - 500) : cook.x, 300, W - 300), at: f.t - want.age, fire: null };
      f.sound("sizzle");
    }
    if (!this.on) return;
    const on = this.on, over = !want || want.id !== on.id;
    this.k = clamp(this.k + (over ? -dt : dt) / 0.6, 0, 1);
    if (!over) {
      if (want.fire !== null && on.fire === null) { on.fire = f.t - want.fire; on.heat = want.heat; f.sound("flame"); }
      on.heat = want.heat; on.need = want.need;
      for (const name of want.eaters) {
        const bird = f.birds.get(name);
        if (bird && ![...this.eaters.keys()].includes(bird)) this.eaters.set(bird, { at: f.t, side: this.eaters.size % 2 ? -1 : 1, n: this.eaters.size });   // the cook stands left of the grill
      }
    }
    if (on.fire !== null) this.moveFire(dt, f.t - on.fire);
    this.drops = this.drops.filter((d) => d.life > 0);
    for (const d of this.drops) { d.vy += 900 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.life -= dt; if (d.y > GROUND - 4) d.life = 0; }
    if (over && !this.k) { this.release(); this.clear(); }
  }

  moveFire(dt, t) {
    const f = this.flock, on = this.on;
    if (t > FIREMAN && !this.fireman && t < GONE) {
      const side = on.x < W / 2 ? -1 : 1;
      this.fireman = Object.assign(new Chicken(`feuerwehr${Math.random()}`, side < 0 ? -80 : W + 80), { guest: true, until: Infinity, held: true, speed: 0, side });
      f.guests.push(this.fireman); f.sound("siren");
    }
    const man = this.fireman;
    if (man) {
      const spot = clamp(on.x + man.side * 260 * f.scale, 70, W - 70);
      if (t < GONE) { if (stepTo(man, spot, 520 * dt)) man.dir = -man.side; }
      else { man.walking = true; man.dir = man.side; man.x += man.side * 380 * dt; if (man.x < -90 || man.x > W + 90) { Object.assign(man, { until: f.t, leaves: true, held: false }); this.fireman = null; } }
      if (t > SPRAY[0] && t < SPRAY[1]) {
        if (!this.splashing) { this.splashing = true; f.sound("water"); }
        const nozzle = man.x - man.side * 54 * f.scale, high = GROUND - 62 * f.scale, aim = Math.sin(f.t * 2.2) * 160;
        for (let i = 0; i < 4; i++) this.drops.push({ x: nozzle, y: high, vx: -man.side * rand(520, 760) + aim * 0.4, vy: rand(-420, -260), life: 1.4, size: rand(4, 8) });
        for (const bird of [this.cook, ...this.eaters.keys()]) if (bird && Math.abs(bird.x - on.x) < 320) this.wet.set(bird, f.t + 12);
      }
    }
  }

  /** Where the cook and the hungry ones go; true if this chicken has something to do here. */
  walk(bird, dt) {
    const f = this.flock, on = this.on, s = f.scale;
    if (!on || this.k < 0.05) return false;
    const fire = on.fire !== null ? f.t - on.fire : -1, burning = fire >= 0 && fire < SPRAY[1] - 1;
    if (bird === this.cook) {
      bird.sleeps = false; bird.danceUntil = 0;
      if (burning) { bird.dir = Math.sin(f.t * 6) > 0 ? 1 : -1; bird.hop = Math.abs(Math.sin(f.t * 13)) * 30; stepTo(bird, on.x - 150 * s, 200 * dt); return true; }   // panic
      if (stepTo(bird, on.x - 92 * s, Math.max(180, Math.abs(on.x - bird.x)) * dt)) { bird.dir = 1; bird.hop = Math.max(0, Math.sin(f.t * 4)) * 6; }
      return true;
    }
    const seat = this.eaters.get(bird);
    if (!seat || bird.sleeps || bird.lurks || bird.leaves || f.taken(bird)) return false;
    const age = f.t - seat.at;
    if (burning) { bird.dir = Math.sign(bird.x - on.x) || 1; bird.hop = Math.abs(Math.sin(f.t * 11 + seat.n)) * 22; return true; }
    if (age > 18) return false;
    const spot = on.x + seat.side * ((seat.side < 0 ? 190 : 105) + Math.floor(seat.n / 2) * 72) * s;
    if (stepTo(bird, spot, Math.max(200, Math.abs(spot - bird.x) * 0.9) * dt)) {
      bird.dir = -seat.side;
      if (!seat.got) { seat.got = f.t; bird.jumpAt = f.t; f.sound("pop"); }
      bird.hop = Math.max(0, Math.sin(f.t * 7 + seat.n)) * 5;
    }
    return true;
  }

  /** The grill itself, behind the chickens. */
  back(ctx) {
    if (!this.on) return;
    const f = this.flock, s = f.scale, on = this.on, x = on.x, base = GROUND - 6, t = f.t, k = this.k;
    const fire = on.fire !== null ? t - on.fire : -1, flames = fire < 0 ? 0 : fire < SPRAY[0] + 0.5 ? 1 : clamp(1 - (fire - SPRAY[0] - 0.5) / 3, 0, 1);
    ctx.save(); ctx.globalAlpha = k; ctx.translate(x, base); ctx.scale(s, s);
    ctx.strokeStyle = "#1c1a22"; ctx.lineWidth = 5; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(-30, -52); ctx.lineTo(-46, 0); ctx.moveTo(30, -52); ctx.lineTo(46, 0); ctx.moveTo(0, -50); ctx.lineTo(0, -2); ctx.stroke();   // legs
    const black = fire >= 0 ? "#2a2421" : "#25232b";
    ctx.fillStyle = black; ctx.beginPath(); ctx.moveTo(-62, -80); ctx.quadraticCurveTo(-58, -40, 0, -38); ctx.quadraticCurveTo(58, -40, 62, -80); ctx.closePath(); ctx.fill(); ctx.stroke();   // bowl
    const glow = fire >= 0 ? 1 : 0.35 + (on.heat || 0) / Math.max(1, on.need || 5) * 0.65;
    ctx.fillStyle = `rgba(255,${Math.round(120 - glow * 60)},30,${0.5 + glow * 0.5})`; ctx.fillRect(-56, -86, 112, 8);   // embers
    ctx.strokeStyle = "#8d8c96"; ctx.lineWidth = 2.5; ctx.beginPath(); for (let i = -52; i <= 52; i += 13) { ctx.moveTo(i, -88); ctx.lineTo(i, -84); } ctx.moveTo(-60, -86); ctx.lineTo(60, -86); ctx.stroke();
    if (fire < 0) for (let i = 0; i < 4; i++) {   // the sausages, turning
      const turn = Math.sin(t * 2 + i * 1.7) * 0.12;
      ctx.save(); ctx.translate(-38 + i * 25, -93); ctx.rotate(turn); ctx.fillStyle = i % 2 ? "#b8552e" : "#c4623a"; ctx.strokeStyle = "#5e2a17"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(0, 0, 11, 5.5, 0, 0, 7); ctx.fill(); ctx.stroke(); ctx.strokeStyle = "#4a1f10"; ctx.beginPath(); ctx.moveTo(-5, -2); ctx.lineTo(-2, 2); ctx.moveTo(3, -2); ctx.lineTo(6, 2); ctx.stroke(); ctx.restore();
    }
    ctx.globalAlpha = k * 0.5;   // smoke, more of it the hotter it is
    for (let i = 0; i < 5 + (on.heat || 0) * 2; i++) {
      const p = (t * 0.45 + i / 7) % 1; ctx.fillStyle = fire >= 0 ? "#3d3a40" : "#d9d6dc";
      ctx.beginPath(); ctx.arc(Math.sin(p * 6 + i) * 18 + p * 30, -100 - p * (fire >= 0 ? 260 : 150), 8 + p * (fire >= 0 ? 38 : 18), 0, 7); ctx.fill();
    }
    ctx.globalAlpha = k;
    if (flames > 0) for (let i = 0; i < 9; i++) {   // fire
      const flick = Math.sin(t * 17 + i * 2.1) * 0.25 + 0.85, high = (60 + (i % 3) * 38) * flicker(i, t) * flames * flick, x0 = -54 + i * 13.5;
      for (const [color, w] of [["#ff5a1f", 1], ["#ffb02e", 0.62], ["#fff3b0", 0.3]]) {
        ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(x0 - 10 * w, -86); ctx.quadraticCurveTo(x0 - 12 * w, -86 - high * 0.5 * w, x0 + Math.sin(t * 9 + i) * 6, -86 - high * w); ctx.quadraticCurveTo(x0 + 12 * w, -86 - high * 0.5 * w, x0 + 10 * w, -86); ctx.fill();
      }
    }
    ctx.restore();
  }

  front(ctx) {
    if (!this.on) return;
    const f = this.flock, s = f.scale, on = this.on, t = f.t, fire = on.fire !== null ? t - on.fire : -1, start = t - on.at;
    const head = (bird) => GROUND - (bird.hop || 0) * s - 118 * s;
    if (this.cook && this.k > 0.5) {
      if (fire < 0 && start < 3.5) f.write(ctx, "Wer will 'ne Wurst? 🌭", this.cook.x, head(this.cook), 30, "#ffe25f");
      if (fire >= 0 && fire < 3.5) f.write(ctx, "FEUER!!! 🔥", this.cook.x, head(this.cook), 36, "#ff8a65");
      if (fire > SPRAY[1] && fire < SPRAY[1] + 3.5) f.write(ctx, "Danke … 💧", this.cook.x, head(this.cook), 30, "#cfe4ff");
    }
    for (const [bird, seat] of this.eaters) {   // a sausage on a fork
      if (!seat.got || t - seat.got > 14 || (fire >= 0 && fire < SPRAY[1])) continue;
      f.emoji(ctx, "🌭", bird.x + bird.dir * 30 * s, GROUND - (bird.hop || 0) * s - 46 * s, 22 * s);
      if (t - seat.got < 1.8) f.write(ctx, ["Lecker!", "Danke!", "Mjam!", "Hmm!"][seat.n % 4], bird.x, head(bird), 26, "#fff");
    }
    const man = this.fireman;
    if (man) {   // the helmet, and the hose
      const hx = man.x + man.dir * 18 * s, hy = GROUND - 18 + man.lane * 6 - 74 * s;
      ctx.fillStyle = "#d8231f"; ctx.strokeStyle = "#1c1a22"; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.ellipse(hx, hy, 24 * s, 17 * s, 0, Math.PI, 0); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(hx - man.dir * 4 * s, hy, 34 * s, 5 * s, 0, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#ffd23f"; ctx.beginPath(); ctx.arc(hx + man.dir * 10 * s, hy - 9 * s, 5 * s, 0, 7); ctx.fill();
      ctx.strokeStyle = "#6b6a73"; ctx.lineWidth = 7 * s; ctx.beginPath(); ctx.moveTo(man.x - man.side * 90 * s, GROUND - 4); ctx.quadraticCurveTo(man.x, GROUND - 6, man.x - man.side * 54 * s, GROUND - 62 * s); ctx.stroke();
      if (fire > FIREMAN + 1.5 && fire < SPRAY[0] + 0.6) f.write(ctx, "Wasser marsch! 🚒", man.x, head(man), 32, "#fff");
    }
    for (const d of this.drops) { ctx.fillStyle = "rgba(120,190,255,0.85)"; ctx.beginPath(); ctx.ellipse(d.x, d.y, d.size * 0.6, d.size, Math.atan2(d.vy, d.vx) + Math.PI / 2, 0, 7); ctx.fill(); }
    for (const [bird, until] of this.wet) {   // dripping wet for a while
      if (t > until) { this.wet.delete(bird); continue; }
      for (let i = 0; i < 3; i++) { const p = (t * 1.3 + i / 3) % 1; ctx.fillStyle = "rgba(140,200,255,0.9)"; ctx.beginPath(); ctx.ellipse(bird.x + (i - 1) * 16 * s, GROUND - 70 * s + p * 60 * s, 3 * s, 5 * s, 0, 0, 7); ctx.fill(); }
    }
  }
}

const flicker = (i, t) => 0.75 + Math.abs(Math.sin(t * (5 + i) + i * 3)) * 0.5;
