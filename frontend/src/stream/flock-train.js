// "!trinken" five times too fast: the chicken staggers to the edge of the picture, walks up the wall to the
// ceiling, falls down, survives, says "Puh, Glück gehabt!" … and then a huge train comes. Drawn on the big canvas, see whole().
import { GROUND, H, W, clamp, rand } from "./flock-base.js";
import { Show } from "./flock-shows.js";

const STAGGER = 5, CLIMB = 2.6, CEILING = 1.3, LIE = 1.6, UP = 2.6, TEXT = 5;
const SPEED = 3400;           // the train, pixels per second
const CARS = [980, 860, 860];  // the engine and two cars
const GAP = 26;
const ease = (k) => k * k * (3 - 2 * k);

export class Train extends Show {
  constructor(flock, prey) {
    super(flock, [prey]);
    this.prey = prey; this.from = prey.x; this.side = prey.x < W / 2 ? -1 : 1; this.wall = this.side < 0 ? 6 : W - 6;
    this.bits = []; this.head = W + 200; this.dark = 0; this.shake = 0; this.y = 0; this.vy = 0; this.full = 1080;
    prey.quiet = true;
    flock.onBig("train"); flock.sound("burp");
  }

  get floor() { return GROUND - 18 + this.prey.lane * 6; }

  /** Puts the chicken's feet at (x, y) on the big canvas. */
  feet(x, y) { const p = this.prey; p.x = x; p.hop = (this.floor - y) / this.flock.scale; }

  move(dt) {
    const f = this.flock, t = this.t, p = this.prey, top = H - this.full, floor = this.floor;
    p.inside = Boolean(f.big);
    this.shake = Math.max(0, this.shake - dt * 30);
    if (this.phase === "in") {   // home, the long way round
      const k = clamp(t / STAGGER, 0, 1), x = this.from + (this.wall - this.from) * ease(k) + Math.sin(t * 2.7) * 90 * Math.sin(k * Math.PI);
      p.dir = Math.sign(x - p.x) || p.dir; p.walking = true; p.tilt = Math.sin(t * 5.5) * 0.3; this.feet(x, floor);
      if (k === 1) { this.next("climb"); f.sound("boing"); }
    } else if (this.phase === "climb") {   // feet on the wall, up to the ceiling
      const turn = clamp(t / 0.4, 0, 1), k = clamp((t - 0.3) / (CLIMB - 0.3), 0, 1);
      p.dir = this.side; p.tilt = -Math.PI / 2 * turn + Math.sin(t * 9) * 0.08; p.walking = true;
      this.feet(this.wall, floor - 10 * turn - (floor - 10 - (top + 46)) * ease(k));
      if (t > CLIMB) this.next("ceiling");
    } else if (this.phase === "ceiling") {   // upside down, very proud of itself
      const turn = clamp(t / 0.35, 0, 1);
      p.tilt = -Math.PI / 2 - Math.PI / 2 * turn; p.walking = true;
      this.feet(this.wall - this.side * (46 * turn + t * 70), top + 46 - 40 * turn);
      if (t > CEILING) { this.next("fall"); this.y = top + 6; this.vy = 0; f.sound("throw"); }
    } else if (this.phase === "fall") {
      this.vy += 2300 * dt; this.y = Math.min(floor, this.y + this.vy * dt);
      p.walking = false; p.tilt = -Math.PI - t * 9;
      this.feet(clamp(p.x - this.side * 230 * dt, 140, W - 140), this.y);
      if (this.y >= floor) {
        this.next("lie"); this.shake = 14; f.sound("splat"); f.sound("boing");
        Object.assign(p, { tilt: 0, fallen: true }); this.feet(p.x, floor);
        f.puff(p.x, floor - 10, 14, ["#d8cbb0", "#b9ab90", "#efe6d4"]);
      }
    } else if (this.phase === "lie") {
      if (t > LIE) { this.next("up"); p.fallen = false; p.jumpAt = f.t; p.dir = this.side; f.sound("cluck"); }
    } else if (this.phase === "up") {   // shakes it off; meanwhile, far to the right …
      p.tilt = t < 0.8 ? Math.sin(t * 30) * 0.12 : 0; p.hop = 0;
      if (t > UP - 1.4 && !this.horn) { this.horn = true; f.sound("horn"); }
      if (t > UP) { this.next("train"); f.sound("train"); p.dir = 1; }
    } else if (this.phase === "train") {
      this.head -= SPEED * dt; this.shake = Math.max(this.shake, 6);
      if (!this.hit && this.head < p.x + 40) this.tear();
      if (this.head + CARS.reduce((a, b) => a + b + GAP, 0) < -100) this.next("text");
    } else {
      this.dark = Math.min(0.72, this.dark + dt * 1.5);
      if (t > TEXT) { f.onBig(null); this.end(); f.birds.delete(p.name); return; }
    }
    for (const b of this.bits) { b.vy += (b.drop ? 1600 : 340) * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.vx *= 1 - dt * 0.9; b.r += b.vr * dt; }
    this.bits = this.bits.filter((b) => b.y < H + 40 && b.x > -60);
  }

  /** The train takes it along: feathers and the rest of it everywhere. */
  tear() {
    const f = this.flock, p = this.prey, y = this.floor - 40 * f.scale;
    this.hit = true; this.shake = 22; f.sound("splat"); f.sound("burst");
    for (let i = 0; i < 70; i++) this.bits.push({ x: p.x + rand(-30, 30), y: y + rand(-40, 30), vx: -rand(300, 2200), vy: rand(-700, 80), r: rand(0, 6), vr: rand(-12, 12), size: rand(9, 22), color: i % 5 ? p.color : "#fff", drop: false });
    for (let i = 0; i < 34; i++) this.bits.push({ x: p.x, y: y + rand(-20, 20), vx: -rand(200, 1800), vy: rand(-500, 100), r: 0, vr: 0, size: rand(4, 11), color: i % 3 ? "#b00a05" : "#7d0603", drop: true });
    for (let i = 0; i < 4; i++) f.pools.push({ x: p.x - 120 - i * rand(140, 260), size: 40, most: rand(70, 130), life: rand(8, 12) });
  }

  free(bird) { super.free(bird); Object.assign(bird, { tilt: 0, fallen: false }); }

  back() {}
  front() {}

  say(ctx, text, x, y, size = 40, color = "#fff") {
    const c = this.flock.label(text, size, color, "#1b1729"), w = c.width / this.flock.px, h = c.height / this.flock.px;
    ctx.drawImage(c, clamp(x - w / 2, 6, W - w - 6), y - h, w, h);
  }

  whole(ctx, full) {
    const f = this.flock, s = f.scale, p = this.prey, t = this.t, top = H - full, floor = this.floor;
    this.full = full;
    ctx.save(); if (this.shake) ctx.translate(rand(-this.shake, this.shake), rand(-this.shake, this.shake));
    if (this.phase === "up" && t > UP - 1.4) {   // the light of the train, from the right
      const k = clamp((t - UP + 1.4) / 1.4, 0, 1), light = ctx.createRadialGradient(W, floor - 200, 10, W, floor - 200, 300 + 600 * k);
      light.addColorStop(0, `rgba(255,250,210,${0.85 * k})`); light.addColorStop(1, "rgba(255,250,210,0)"); ctx.fillStyle = light; ctx.fillRect(0, top, W, full);
    }
    if (!this.hit) {
      f.drawBird(ctx, p, 1 / 31);
      const head = this.phase === "fall" || this.phase === "climb" || this.phase === "ceiling" ? null : floor - 120 * s;
      if (this.phase === "in") this.say(ctx, (t % 2.2) < 0.9 ? "*hicks* 🥴" : p.name, p.x, head, 32, (t % 2.2) < 0.9 ? "#ffe25f" : "#fff");
      if (this.phase === "ceiling") this.say(ctx, "Wuhuuu! 🥴", p.x - this.side * 60, top + 190, 36, "#ffe25f");
      if (this.phase === "lie") for (let i = 0; i < 3; i++) { const a = f.t * 4 + (i * Math.PI * 2) / 3; f.emoji(ctx, "💫", p.x + Math.cos(a) * 40 * s, floor - 30 * s + Math.sin(a) * 12 * s, 22 * s); }
      if (this.phase === "up" && t > 0.6) this.say(ctx, "Puh, Glück gehabt!", p.x, head, 44);
    }
    if (this.phase === "train") this.drawTrain(ctx, floor);
    for (const b of this.bits) {
      ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.r); ctx.fillStyle = b.color;
      ctx.beginPath(); if (b.drop) ctx.arc(0, 0, b.size, 0, 7); else ctx.ellipse(0, 0, b.size, b.size * 0.38, 0, 0, 7); ctx.fill(); ctx.restore();
    }
    ctx.restore();
    if (this.phase === "text") {
      ctx.fillStyle = `rgba(0,0,0,${this.dark})`; ctx.fillRect(0, top, W, full);
      const k = clamp(t / 0.45, 0, 1), grow = 0.6 + 0.4 * ease(k) + Math.sin(clamp(t / 0.45, 0, 1) * Math.PI) * 0.12, middle = top + full / 2;
      ctx.save(); ctx.translate(W / 2, middle); ctx.scale(grow, grow); ctx.globalAlpha = k;
      ctx.font = "900 168px Inter, system-ui, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineJoin = "round";
      for (const [line, y, color] of [["DON'T DRINK", -100, "#fff"], ["AND DRIVE", 100, "#ff3b3b"]]) {
        ctx.lineWidth = 26; ctx.strokeStyle = "#000"; ctx.strokeText(line, 0, y); ctx.fillStyle = color; ctx.fillText(line, 0, y);
      }
      ctx.restore(); ctx.globalAlpha = 1;
      if (t > 1.2) { const k2 = clamp((t - 1.2) / 3.5, 0, 1); ctx.globalAlpha = 1 - k2; f.emoji(ctx, "👻", p.x + Math.sin(k2 * 10) * 24, floor - 60 - k2 * 420, 70); ctx.globalAlpha = 1; }
    }
  }

  /** A long white express train, the nose to the left; 520 high, so it fills half the picture. */
  drawTrain(ctx, floor) {
    const high = 520, base = floor + 14, rail = base + 4;
    ctx.fillStyle = "#3a3a40"; ctx.fillRect(0, rail, W, 10);
    let x = this.head;
    CARS.forEach((long, i) => {
      const nose = i === 0, y = base - high;
      ctx.lineWidth = 6; ctx.strokeStyle = "#16151c"; ctx.fillStyle = "#f4f4f6";
      ctx.beginPath();
      if (nose) { ctx.moveTo(x + 330, y); ctx.lineTo(x + long, y); ctx.lineTo(x + long, base - 40); ctx.lineTo(x + 30, base - 40); ctx.quadraticCurveTo(x - 30, base - 60, x + 10, base - 190); ctx.quadraticCurveTo(x + 120, y + 30, x + 330, y); }
      else { ctx.moveTo(x + 20, y); ctx.lineTo(x + long - 20, y); ctx.quadraticCurveTo(x + long, y, x + long, y + 20); ctx.lineTo(x + long, base - 40); ctx.lineTo(x, base - 40); ctx.lineTo(x, y + 20); ctx.quadraticCurveTo(x, y, x + 20, y); }
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#e3141e"; ctx.fillRect(x + (nose ? 70 : 0), base - 150, long - (nose ? 70 : 0), 34);   // the red stripe
      ctx.fillStyle = "#1f2a3a";
      if (nose) { ctx.beginPath(); ctx.moveTo(x + 120, y + 70); ctx.quadraticCurveTo(x + 210, y + 20, x + 340, y + 26); ctx.lineTo(x + 340, y + 170); ctx.lineTo(x + 60, y + 190); ctx.closePath(); ctx.fill(); }
      for (let w = x + (nose ? 420 : 60); w < x + long - 120; w += 150) { ctx.fillRect(w, y + 70, 110, 120); }
      if (nose) { ctx.fillStyle = "#fff8c8"; ctx.beginPath(); ctx.ellipse(x + 40, base - 110, 26, 14, -0.3, 0, 7); ctx.fill(); }
      ctx.fillStyle = "#26252c"; ctx.fillRect(x + 40, base - 44, long - 80, 22);
      for (const at of [x + 130, x + 250, x + long - 250, x + long - 130]) { ctx.fillStyle = "#26252c"; ctx.beginPath(); ctx.arc(at, base - 14, 34, 0, 7); ctx.fill(); ctx.fillStyle = "#8d8c96"; ctx.beginPath(); ctx.arc(at, base - 14, 12, 0, 7); ctx.fill(); }
      x += long + GAP;
    });
    ctx.strokeStyle = "rgba(255,255,255,0.55)"; ctx.lineWidth = 5;   // it is fast
    for (let i = 0; i < 9; i++) { const y = base - 60 - i * 52, from = x + 40 + ((i * 97) % 160); ctx.beginPath(); ctx.moveTo(from, y); ctx.lineTo(from + 260 + (i % 3) * 120, y); ctx.stroke(); }
  }
}
