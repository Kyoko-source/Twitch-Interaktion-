// The two scenes that fill the whole picture: "!nuklear" (a chicken grows until there is nothing else left,
// and explodes) and "Gute Nacht" (all of them pack and leave by bus). They draw on a second canvas, see whole().
import { GROUND, H, W, clamp, rand, stepTo } from "./flock-base.js";
import { Show } from "./flock-shows.js";

const COUNT = 15;        // seconds from the first beep to the last
const HUGE = 74;         // so many times its size: nothing but chicken on the screen
const FLASH = 0.36;      // the light never blinks faster than this, even if the beeps do: fast flashing can trigger seizures
const odd = (n) => Math.abs(Math.sin(n * 127.1) * 43758.5453) % 1;

export class Nuke extends Show {
  constructor(flock, prey) {
    super(flock, [prey]);
    this.prey = prey; this.from = prey.x; this.beep = 0; this.lit = -9; this.glow = 0;
    prey.quiet = true; prey.dir = prey.x < W / 2 ? 1 : -1;
    this.gather(40, prey.x);
    const sides = [0, 0], room = Math.min(85, 1200 / Math.max(1, this.crowd.length));
    this.crowd.forEach((b, i) => { const left = b.x < prey.x, n = sides[Number(left)]++; b.far = left ? 45 + n * room : W - 45 - n * room; b.late = 1.5 + (i % 7) * 0.25; });
    flock.onBig("nuke"); flock.onNews({ kind: "nuke", name: prey.name });
  }

  move(dt) {
    const f = this.flock, t = this.t, { prey } = this;
    prey.inside = Boolean(f.big) || prey.size * f.scale > 5 || !["in", "hold"].includes(this.phase);   // from now on it is drawn on the big canvas
    if (this.phase === "in") {
      const u = clamp(t / COUNT, 0, 1), pause = 1.15 * 0.07 ** u;
      prey.size = Math.exp(Math.log(HUGE / f.scale) * u ** 1.45);
      if (t >= this.beep) { this.beep = t + pause; f.sound("beep"); if (t - this.lit >= FLASH) this.lit = t; }
      this.glow = Math.max(clamp(1 - (t - this.lit) / Math.min(0.5, pause * 0.6 + 0.1), 0, 1), clamp((FLASH - pause) / 0.2, 0, 1));
      if (u === 1) { this.next("hold"); f.sound("beep-long"); this.glow = 1; }
    } else if (this.phase === "hold") {
      prey.size = (HUGE / f.scale) * (1 + t * 0.05);
      if (t > 1.9) {
        this.next("red"); f.sound("nuke"); f.pools = [];
        for (let x = 40; x < W; x += 85) f.pools.push({ x: x + rand(-30, 30), size: 60, most: rand(90, 170), life: rand(9, 13) });
      }
    } else if (this.phase === "red") {
      if (t > 1.2) { this.next("run"); f.onNews({ kind: "nuked", name: prey.name }); }
    } else if (this.phase === "run") {
      if (t > 3) { this.next("after"); f.onBig(null); }
    } else if (t > 2.6) { this.end(); f.birds.delete(prey.name); return; }
    prey.blinks = this.glow;
    const boom = ["red", "run", "after"].includes(this.phase), up = this.phase === "after" && this.t > 0.6;
    for (const b of this.crowd) {
      b.fallen = boom && !up; b.walking = false; b.hop = 0;
      if (boom) { if (up) b.hop = Math.max(0, Math.sin((this.t - 0.6) * 5)) * 14; continue; }
      if (this.phase === "in" && t < b.late) { b.dir = Math.sign(prey.x - b.x) || 1; continue; }
      if (stepTo(b, b.far, 340 * dt)) { b.dir = Math.sign(prey.x - b.x) || 1; b.hop = Math.abs(Math.sin(f.t * 17 + b.step)) * 8; }   // trembles
    }
  }

  free(bird) { super.free(bird); Object.assign(bird, { fallen: false, blinks: 0 }); }

  back() {}

  front(ctx) {
    if (this.phase !== "in" || this.t > 11) return;
    this.crowd.slice(0, 5).forEach((b, i) => { if (this.t > b.late + 0.6) this.flock.write(ctx, ["LAUFT!", "Weg hier!", "Oh nein …", "Mama!", "Deckung!"][i], b.x, GROUND - 112 * this.flock.scale - (i % 2) * 34, 32, "#ffe25f"); });
  }

  /** The whole picture; y is 0 where the strip begins, so the top is at H - full. */
  whole(ctx, full) {
    const f = this.flock, t = this.t, { prey } = this, top = H - full;
    if (this.phase === "in" || this.phase === "hold") {
      const u = this.phase === "hold" ? 1 : clamp(t / COUNT, 0, 1), s = prey.size * f.scale, floor = GROUND - 18 + prey.lane * 6, k = u ** 3, shake = this.phase === "hold" ? 9 : u ** 4 * 8;
      ctx.fillStyle = `rgba(60,0,0,${0.35 * u})`; ctx.fillRect(0, top, W, full);
      // stands on the ground until it is too big for that; then its belly moves to the middle
      const belly = Math.max(floor - 26 * s, top + full / 2), x = this.from + (W / 2 - this.from) * k;
      if (u < 0.98) {
        const r = Math.min(62 * s, W), light = ctx.createRadialGradient(x, belly, r * 0.2, x, belly, r);
        light.addColorStop(0, `rgba(255,40,20,${0.55 * this.glow})`); light.addColorStop(1, "rgba(255,40,20,0)"); ctx.fillStyle = light; ctx.fillRect(x - r, belly - r, r * 2, r * 2);
      }
      Object.assign(prey, { x, hop: (floor - (belly + 26 * s)) / f.scale });
      ctx.save(); ctx.translate(rand(-shake, shake), rand(-shake, shake)); f.drawBird(ctx, prey, 0); ctx.restore();
      if (s < 5) { const c = f.label(`☢️ ${prey.name} ☢️`, 30, "#ffe25f"), w = c.width / f.px, h = c.height / f.px; ctx.drawImage(c, clamp(x - w / 2, 4, W - w - 4), belly - 74 * s - h, w, h); }
      return;
    }
    if (this.phase === "red") { ctx.fillStyle = "#b00a05"; ctx.fillRect(0, top, W, full); return; }
    if (this.phase !== "run") return;
    ctx.fillStyle = "#b00a05"; ctx.beginPath(); ctx.moveTo(0, H + 5);   // it runs down the glass, here faster, there slower
    const n = 22, edge = (i) => top - 40 + (full + 120) * clamp(t / (1.5 + odd(i + 3) * 1.4), 0, 1) ** 1.7;
    ctx.lineTo(0, edge(0));
    for (let i = 0; i < n; i++) { const a = (i / n) * W, b = ((i + 1) / n) * W, m = (a + b) / 2; ctx.bezierCurveTo(m, edge(i), m, edge(i + 1), b, edge(i + 1)); }
    ctx.lineTo(W, H + 5); ctx.closePath(); ctx.fill();
    ctx.globalAlpha = clamp(3 - t, 0, 1); ctx.fillStyle = "#8f0703";
    for (let i = 0; i < 46; i++) {
      const x = odd(i) * W, y = top + odd(i + 70) * full * 0.95, r = 8 + odd(i + 9) * 42, run = t * (15 + odd(i + 33) * 90);
      ctx.beginPath(); ctx.ellipse(x, y, r, r * (0.8 + odd(i + 5) * 0.4), 0, 0, 7); ctx.fill(); ctx.fillRect(x - r * 0.13, y, r * 0.26, r + run);
      ctx.beginPath(); ctx.arc(x, y + r + run, r * 0.2, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

const BYE = ["Gute Nacht!", "Schlaft schön!", "*gähn*", "Bis bald!", "Tschüss!", "Träumt süß!"];

export class Night extends Show {
  constructor(flock) {
    super(flock, []);
    this.crowd = [...flock.birds.values()].filter((b) => !flock.taken(b) && !b.leaves);
    for (const [i, b] of this.crowd.entries()) { this.hold(b); Object.assign(b, { dress: "schlafmütze", bag: true, turn: i, dir: i % 2 ? 1 : -1 }); }
    this.bus = { x: -560, left: 0, phase: "in", label: "🌙 Gute Nacht! 🌙" }; this.stop = 620; this.door = undefined; this.speed = 0; this.dark = 0;
    flock.onBig("night"); flock.onNews({ kind: "night" }); flock.sound("lullaby");
  }

  move(dt) {
    const f = this.flock, t = this.t, { bus } = this;
    this.dark = this.phase === "dark" ? clamp(1 - t / 2.2, 0, 1) : Math.min(1, this.dark + dt / 2);
    for (const b of this.crowd) { b.walking = false; b.hop = this.phase === "in" ? Math.max(0, Math.sin(f.t * 3.4 + b.turn * 1.7)) * 16 : 0; }
    if (this.phase === "in") {
      if (t > 3) { if (bus.x === -560) f.sound("honk"); bus.x += Math.min(Math.max(70, (this.stop - bus.x) * 1.5) * dt, this.stop - bus.x); }
      if (bus.x >= this.stop - 1) { this.next("board"); bus.phase = "out"; this.door = bus.x + 168; }
    } else if (this.phase === "board") {
      const n = this.crowd.length, pause = Math.min(0.35, 4 / Math.max(1, n));
      let there = t > 1;
      for (const b of this.crowd) {
        if (b.inside) continue;
        there = false;
        if (t > b.turn * pause && stepTo(b, this.door, Math.max(260, Math.abs(this.door - b.x) * 0.9) * dt)) { b.inside = true; bus.left = Math.min(24, bus.left + Math.ceil(24 / n)); f.sound("pop"); }
      }
      if ((there && !f.families.waiting()) || t > 11) { this.next("away"); bus.phase = "away"; f.sound("honk"); }
    } else if (this.phase === "away") {
      this.speed = Math.min(900, this.speed + 330 * dt); bus.x += this.speed * dt;
      if (bus.x > W + 560) this.next("dark");
    } else if (t > 2.4) { f.onBig(null); const all = this.crowd; this.end(); for (const b of all) f.birds.delete(b.name); }
  }

  free(bird) { super.free(bird); bird.bag = false; }

  back(ctx) { if (this.phase !== "dark") this.flock.drawBus(ctx, this.bus); }

  front(ctx) {
    const f = this.flock, s = f.scale;
    if (this.phase === "in") this.crowd.filter((b) => b.x > 90 && b.x < W - 90).slice(0, 6).forEach((b, i) => { if (this.t > 1 + i * 0.45 && this.t < 3.6 + i * 0.45) f.write(ctx, BYE[i], b.x, GROUND - 122 * s - (i % 3) * 32, 30, "#cfe4ff"); });
    if (this.phase === "away") for (let i = 0; i < 4; i++) { const k = (f.t * 0.5 + i / 4) % 1; ctx.globalAlpha = Math.sin(k * Math.PI); f.write(ctx, "Z", this.bus.x - 240 - k * 130, GROUND - 190 - k * 120, 34 + i * 6, "#cfe4ff"); ctx.globalAlpha = 1; }
  }

  /** The sky behind them. */
  whole(ctx, full) {
    const t = this.flock.t, top = H - full, a = this.dark, sky = ctx.createLinearGradient(0, top, 0, H);
    sky.addColorStop(0, `rgba(7,9,38,${0.86 * a})`); sky.addColorStop(0.65, `rgba(18,16,66,${0.6 * a})`); sky.addColorStop(1, `rgba(18,16,66,${0.3 * a})`);
    ctx.fillStyle = sky; ctx.fillRect(0, top, W, full); ctx.fillStyle = "#fff";
    for (let i = 0; i < 80; i++) { ctx.globalAlpha = a * (0.45 + 0.4 * Math.sin(t * (0.8 + odd(i)) + i)); ctx.beginPath(); ctx.arc(odd(i + 11) * W, top + odd(i + 200) ** 1.3 * full * 0.62, 1.3 + odd(i + 50) * 2.6, 0, 7); ctx.fill(); }
    const k = (t % 6) / 0.9;   // a shooting star now and then
    if (k < 1) {
      const x = 300 + odd(Math.floor(t / 6)) * 900 + k * 420, y = top + 90 + k * 170, tail = ctx.createLinearGradient(x, y, x - 150, y - 60);
      tail.addColorStop(0, "#fff"); tail.addColorStop(1, "rgba(255,255,255,0)"); ctx.globalAlpha = a * Math.sin(k * Math.PI); ctx.strokeStyle = tail; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 150, y - 60); ctx.stroke();
    }
    ctx.globalAlpha = a;
    const x = W - 300, y = top + 60 + a * 130, halo = ctx.createRadialGradient(x, y, 60, x, y, 240);
    halo.addColorStop(0, "rgba(255,244,190,0.5)"); halo.addColorStop(1, "rgba(255,244,190,0)"); ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(x, y, 240, 0, 7); ctx.fill();
    ctx.fillStyle = "#fff1b8"; ctx.beginPath(); ctx.arc(x, y, 96, 0, 7); ctx.fill();
    ctx.fillStyle = "rgba(214,186,110,0.4)"; for (const [dx, dy, r] of [[-44, -46, 15], [52, 44, 19], [38, -56, 10], [-60, 34, 12]]) { ctx.beginPath(); ctx.arc(x + dx, y + dy, r, 0, 7); ctx.fill(); }
    ctx.strokeStyle = "#8a6a2a"; ctx.lineWidth = 6; ctx.lineCap = "round";   // sleeps with a smile
    for (const [dx, dy, r, from] of [[-32, -8, 14, 0.25], [32, -8, 14, 0.25], [0, 24, 17, 0.35]]) { ctx.beginPath(); ctx.arc(x + dx, y + dy, r, from, Math.PI - from); ctx.stroke(); }
    ctx.globalAlpha = 1;
  }
}
