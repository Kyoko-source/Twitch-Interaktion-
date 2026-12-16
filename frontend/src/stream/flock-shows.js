// The scenes that run one after the other: a wedding, the party for a new sub, and the UFO.
// Each one has `main` (the chickens it cannot do without), `crowd` (they may be called away at any time),
// move(dt), back(ctx) behind the chickens and front(ctx) before them. flock.js ends it once `over` is set.
import { Chicken, GROUND, H, W, clamp, rand, stepTo } from "./flock-base.js";

const CONFETTI = ["#ff5fd2", "#5fe3ff", "#ffe25f", "#8dff6a", "#ffffff"];
const smooth = (k) => k * k * (3 - 2 * k);

export class Show {
  constructor(flock, main) {
    this.flock = flock; this.main = main; this.crowd = []; this.at = flock.t; this.phase = "in"; this.hearts = []; this.over = false;
    for (const bird of main) this.hold(bird);
  }

  get t() { return this.flock.t - this.at; }
  next(phase) { this.phase = phase; this.at = this.flock.t; }
  hold(bird) { Object.assign(bird, { held: true, leaves: false, sleeps: false, danceUntil: 0, fallen: false, walking: false, hop: 0 }); }

  /** Up to n others who are free, the nearest first. */
  gather(n, x) {
    this.crowd = [...this.flock.birds.values()].filter((b) => !this.flock.taken(b) && !b.leaves && !b.lurks).sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x)).slice(0, n);
    this.crowd.forEach((b) => this.hold(b));
  }

  /** Guests from outside, so that there is a crowd even in a quiet chat. */
  invite(n, side) {
    for (let i = 0; i < n; i++) {
      const guest = Object.assign(new Chicken(`gast${Math.random()}`, side < 0 ? -50 - i * 45 : W + 50 + i * 45, i % 4), { guest: true, until: Infinity });
      this.flock.guests.push(guest); this.crowd.push(guest); this.hold(guest);
    }
  }

  /** Something else needs this chicken. */
  drop(bird) {
    if (!this.crowd.includes(bird)) return;
    this.crowd = this.crowd.filter((b) => b !== bird);
    this.free(bird);
  }

  free(bird) {
    Object.assign(bird, { held: false, hop: 0, walking: false, quiet: false, dress: "", spin: 0, size: 1, inside: false, rest: this.flock.t + rand(0.5, 2) });
    if (bird.guest) bird.until = this.flock.t + rand(4, 14);
  }

  end() { this.over = true; for (const bird of [...this.main, ...this.crowd]) this.free(bird); }

  love(x, y, n) { for (let i = 0; i < n; i++) this.hearts.push({ x: x + rand(-40, 40), y, vx: rand(-60, 60), vy: rand(-170, -70), size: rand(22, 50), at: this.flock.t + rand(0, 0.5) }); }

  drawHearts(ctx) {
    this.hearts = this.hearts.filter((h) => this.flock.t - h.at < 2.4);
    for (const h of this.hearts) {
      const k = this.flock.t - h.at;
      if (k < 0) continue;
      ctx.globalAlpha = clamp(2.4 - k, 0, 1); this.flock.emoji(ctx, "❤️", h.x + h.vx * k + Math.sin(k * 5) * 10, h.y + h.vy * k, h.size);
    }
    ctx.globalAlpha = 1;
  }

  confetti(x, n, y = 60) { this.flock.puff(x, y, n, CONFETTI); }
}

export class Wedding extends Show {
  constructor(flock, a, b) {
    super(flock, [a, b]);
    this.news = { kind: "wedding", a: a.name, b: b.name };
    this.x = clamp((a.x + b.x) / 2, 560, W - 560);
    this.left = a.x <= b.x ? a : b; this.right = this.left === a ? b : a;
    a.dress = "zylinder"; b.dress = "schleier";
    this.priest = Object.assign(new Chicken("pfarrer", this.x, 0), { guest: true, color: "#f4efe6", dress: "pfarrer", lift: 62 });
    this.gather(10, this.x);
    if (this.crowd.length < 4) { this.invite(2, -1); this.invite(2, 1); }
    const s = flock.scale, all = [...this.crowd].sort((p, q) => p.x - q.x), half = Math.ceil(all.length / 2);
    all.forEach((bird, i) => { bird.seat = clamp(this.x + (i < half ? -(265 + (half - 1 - i) * 80) : 265 + (i - half) * 80) * s, 60, W - 60); });
  }

  move(dt) {
    const f = this.flock, s = f.scale, { left, right, priest } = this, t = this.t;
    priest.dir = Math.sin(f.t * 1.5) > 0 ? 1 : -1;
    for (const bird of this.crowd) {
      if (stepTo(bird, bird.seat, Math.max(220, Math.abs(bird.seat - bird.x)) * dt)) bird.dir = Math.sign(this.x - bird.x) || 1;
      bird.hop = this.phase === "kiss" ? Math.abs(Math.sin(f.t * 8 + bird.step)) * 34 : 0;
    }
    if (this.phase === "in") {
      const there = [[left, -1], [right, 1]].map(([bird, side]) => {
        const ready = stepTo(bird, this.x + side * 175 * s, Math.max(220, Math.abs(this.x - bird.x) * 0.9) * dt);
        if (ready) bird.dir = -side;
        return ready;
      });
      if ((there[0] && there[1] && t > 1) || t > 5) { this.next("march"); f.sound("wedding"); }
    } else if (this.phase === "march") {
      const gap = (175 - 121 * clamp(t / 3.4, 0, 1)) * s;
      Object.assign(left, { x: this.x - gap, dir: 1, walking: t < 3.4 }); Object.assign(right, { x: this.x + gap, dir: -1, walking: t < 3.4 });
      if (t > 7.4) { this.next("kiss"); this.puffs = 0; f.sound("bells"); f.onNews(this.news); this.love(this.x, GROUND - 90 * s, 16); }
    } else {
      const near = (54 - 14 * clamp(t * 4, 0, 1)) * s;
      left.x = this.x - near; right.x = this.x + near; left.walking = right.walking = false;
      if (t > this.puffs && t < 4) { this.puffs = t + 0.35; this.confetti(this.x + rand(-420, 420) * s, 9); this.love(this.x, GROUND - 90 * s, 2); }
      if (t > 1.6) left.hop = right.hop = Math.abs(Math.sin(f.t * 6)) * 20;
      if (t > 5) this.end();
    }
  }

  back(ctx) {
    const s = this.flock.scale, k = this.phase === "in" ? clamp(this.t * 1.6, 0, 1) : this.phase === "kiss" ? clamp((5 - this.t) * 2, 0, 1) : 1;
    ctx.save(); ctx.translate(this.x, GROUND + 4); ctx.scale(s * 1.15, s * 1.15 * k);
    ctx.fillStyle = "#b3223f"; ctx.beginPath(); ctx.ellipse(0, 0, 240, 9, 0, 0, 7); ctx.fill();   // carpet
    ctx.lineCap = "round";
    const arch = (color, width) => { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath(); ctx.moveTo(-98, 0); ctx.lineTo(-98, -130); ctx.arc(0, -130, 98, Math.PI, 0); ctx.lineTo(98, 0); ctx.stroke(); };
    arch("#8b8f9c", 15); arch("#ffffff", 10);
    for (let i = 0; i <= 24; i++) {   // flowers along the arch: up, around, down
      const p = i / 24, a = Math.PI * clamp((p - 0.25) / 0.5, 0, 1), x = -Math.cos(a) * 98, y = p < 0.25 ? -130 * (p / 0.25) : p > 0.75 ? -130 * ((1 - p) / 0.25) : -130 - Math.sin(a) * 98;
      ctx.fillStyle = "#4d9a4a"; ctx.beginPath(); ctx.arc(x + 5, y + 5, 9, 0, 7); ctx.fill();
      ctx.fillStyle = ["#ff7aa8", "#ffffff", "#ffb3cf"][i % 3];
      for (let j = 0; j < 5; j++) { ctx.beginPath(); ctx.arc(x + Math.cos(j * 1.257) * 6.5, y + Math.sin(j * 1.257) * 6.5, 5.5, 0, 7); ctx.fill(); }
      ctx.fillStyle = "#ffd23f"; ctx.beginPath(); ctx.arc(x, y, 4, 0, 7); ctx.fill();
    }
    ctx.fillStyle = "#7a5230"; ctx.strokeStyle = "#3c2614"; ctx.lineWidth = 3; ctx.beginPath(); ctx.rect(-40, -66, 80, 66); ctx.fill(); ctx.stroke();   // the priest stands on it
    ctx.restore();
    if (k === 1) this.flock.drawBird(ctx, this.priest, 0);
  }

  front(ctx) {
    const f = this.flock, s = f.scale, t = this.t;
    if (this.phase === "march") {
      const says = t < 0.3 ? "" : t < 2.6 ? "Liebe Hühner, wir sind heute hier …" : t < 4 ? "Wollt ihr euch heiraten?" : t < 5.5 ? "" : "Ihr dürft euch jetzt küssen!";
      if (says) f.write(ctx, says, this.x, GROUND - 272 * s, 36, "#1b1729", "#fff");
      if (t > 4 && t < 5.5) for (const [bird, side] of [[this.left, -1], [this.right, 1]]) f.write(ctx, "JA!", bird.x + side * 60 * s, GROUND - 122 * s, 46, "#ffe25f");
    }
    this.drawHearts(ctx);
  }
}

export class Star extends Show {
  constructor(flock, star, { text }) {
    super(flock, [star]);
    this.star = star; this.text = text; this.board = this.beat = this.puffs = 0;
    this.dir = star.x < W / 2 ? 1 : -1; this.x = this.dir > 0 ? 330 : W - 330;
    star.dress = "star";
    this.gather(8, this.x);
    this.invite(Math.max(0, 6 - this.crowd.length), -this.dir);
    this.crowd.forEach((b) => { b.quiet = true; });
  }

  move(dt) {
    const f = this.flock, s = f.scale, { star, crowd, dir } = this, t = this.t;
    const gap = Math.min(52 * s, 420 / Math.max(1, crowd.length)), seat = (i) => this.x + (i - (crowd.length - 1) / 2) * gap;
    this.width = Math.max(150 * s, gap * crowd.length);
    if (this.phase === "in") {
      const walk = (bird, x) => stepTo(bird, x, Math.max(260, Math.abs(x - bird.x) * 1.1) * dt);
      const there = [walk(star, this.x), ...crowd.map((b, i) => walk(b, seat(i)))].every(Boolean);
      if (there || t > 4.5) { this.next("up"); f.sound("star"); }
      return;
    }
    const top = 80;   // how high the board is
    this.beat = Math.abs(Math.sin(f.t * 7)) * 9;
    if (this.phase === "carry") this.x += dir * ((W - 660) / 7.6) * dt;
    crowd.forEach((b, i) => Object.assign(b, { x: seat(i), dir, walking: this.phase === "carry", hop: this.phase === "throw" ? Math.abs(Math.sin(f.t * 9 + i)) * 16 : Math.min(7, this.beat) }));
    Object.assign(star, { x: this.x, dir, walking: false, hop: top + this.beat });
    if (this.phase === "up") {
      this.board = clamp(t / 0.6, 0, 1);
      star.hop = star.hop * this.board + Math.sin(this.board * Math.PI) * 70;
      if (t > 0.7) { this.next("carry"); f.onNews({ kind: "star", name: star.name, text: this.text }); }
    } else if (this.phase === "carry") {
      if (t > this.puffs) { this.puffs = t + 0.3; this.confetti(this.x + rand(-330, 330), 7, rand(20, 90)); }
      if (t > 7.6) { this.next("throw"); f.sound("cheer"); }
    } else {   // thrown into the air twice, then down again
      const high = clamp(H / s - top - 120, 20, 150), k = (t / 1.1) % 1;
      if (t < 2.2) { star.hop = top + Math.sin(k * Math.PI) * high; star.spin = k * Math.PI * 2; }
      else { this.board = clamp(1 - (t - 2.2) / 0.4, 0, 1); star.spin = 0; star.hop = top * this.board; }
      if (t > 2.7) { this.confetti(this.x, 40, GROUND - 120 * s); this.end(); }
    }
  }

  back(ctx) {
    if (!this.board) return;
    const wide = 190 * this.flock.scale, light = ctx.createLinearGradient(0, 0, 0, GROUND);   // follow spot
    light.addColorStop(0, `rgba(255,236,150,0)`); light.addColorStop(1, `rgba(255,236,150,${0.5 * this.board})`);
    ctx.fillStyle = light; ctx.beginPath(); ctx.moveTo(this.x - 40, 0); ctx.lineTo(this.x + 40, 0); ctx.lineTo(this.x + wide, GROUND + 4); ctx.lineTo(this.x - wide, GROUND + 4); ctx.fill();
  }

  front(ctx) {
    if (!this.board) return;
    const f = this.flock, s = f.scale, w = this.width * this.board, y = GROUND - (76 + (this.phase === "throw" ? 0 : this.beat)) * s;
    ctx.fillStyle = "#ffd23f"; ctx.strokeStyle = "#8a5a00"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.rect(this.x - w / 2, y - 8 * s, w, 14 * s); ctx.fill(); ctx.stroke();
    for (let i = 0; i < 7; i++) {
      const a = f.t * 1.6 + i * 0.9;
      ctx.globalAlpha = (Math.sin(f.t * 6 + i * 2) + 1) / 2;
      f.emoji(ctx, "✨", this.star.x + Math.cos(a) * 90 * s, GROUND - (this.star.hop + 45) * s + Math.sin(a) * 45 * s, 30);
    }
    ctx.globalAlpha = 1;
  }
}

export class Ufo extends Show {
  constructor(flock, prey) {
    super(flock, [prey]);
    this.prey = prey; prey.x = clamp(prey.x, 220, W - 220);
    this.side = prey.x > W / 2 ? -1 : 1;   // where it flies on to
    this.x = this.from = this.side > 0 ? -260 : W + 260; this.y = 92; this.ray = this.speed = 0;
    this.away = clamp(prey.x + this.side * rand(380, 620), 260, W - 260);
    flock.sound("ufo");
  }

  move(dt) {
    const f = this.flock, s = f.scale, p = this.prey, t = this.t, high = (GROUND - this.y - 30) / s;
    if (this.phase === "in") {
      this.x = this.from + (p.x - this.from) * smooth(clamp(t / 2.6, 0, 1));
      p.dir = Math.sign(this.x - p.x) || 1;
      if (t > 2.8) { this.next("lift"); f.sound("beam"); }
    } else if (this.phase === "lift") {
      const k = clamp((t - 0.7) / 2.6, 0, 1);
      this.ray = clamp(t * 3, 0, 1);
      p.hop = k ? 6 + smooth(k) * high : Math.abs(Math.sin(f.t * 17)) * 6; p.spin = k * 7; p.size = 1 - 0.68 * smooth(k);
      if (k >= 1) { p.inside = true; this.next("shake"); f.sound("pop"); f.sound("alien"); }
    } else if (this.phase === "shake") {
      this.ray = clamp(1 - t * 4, 0, 1); this.shake = Math.sin(f.t * 55) * 8;
      if (t > 2.4) { this.next("fly"); this.shake = 0; this.from = this.x; }
    } else if (this.phase === "fly") {
      this.x = p.x = this.from + (this.away - this.from) * smooth(clamp(t / 1.3, 0, 1));
      if (t > 1.5) { this.next("drop"); Object.assign(p, { alien: true, inside: false, size: 0.32, hop: high }); this.v = 120; f.sound("throw"); f.puff(this.x, this.y + 40, 14, ["#7ddc4a", "#c9ff9b"]); }
    } else {
      p.size = Math.min(1, p.size + dt * 2.2);
      if (!this.landed) {
        this.v -= 900 * dt; p.hop += (this.v * dt) / s; p.spin += dt * 9;
        if (p.hop <= 0 && this.v < -300) { p.hop = 1; this.v *= -0.42; f.sound("boing"); f.puff(p.x, GROUND - 20 * s, 12, ["#7ddc4a"]); }
        else if (p.hop <= 0) { Object.assign(p, { hop: 0, spin: 0 }); this.landed = t; }
      }
      if (t > 1.2) { this.speed = Math.min(1500, this.speed + 1300 * dt); this.x += this.side * this.speed * dt; this.y -= dt * 35; }
      if (this.landed && t > this.landed + 2.6 && (this.x < -260 || this.x > W + 260)) this.end();
    }
  }

  back(ctx) {
    if (!this.ray) return;
    const f = this.flock, wide = 105 * f.scale * this.ray, x = this.x, y = this.y + 34, light = ctx.createLinearGradient(0, y, 0, GROUND);
    light.addColorStop(0, "rgba(150,255,120,0.85)"); light.addColorStop(1, "rgba(150,255,120,0.28)");
    ctx.fillStyle = light; ctx.beginPath(); ctx.moveTo(x - 34, y); ctx.lineTo(x + 34, y); ctx.lineTo(x + wide, GROUND + 4); ctx.lineTo(x - wide, GROUND + 4); ctx.fill();
    ctx.strokeStyle = "rgba(230,255,215,0.9)"; ctx.lineWidth = 4;
    for (let i = 0; i < 5; i++) {   // rings on their way up
      const k = 1 - ((f.t * 0.6 + i / 5) % 1), r = 34 + (wide - 34) * k;
      ctx.globalAlpha = this.ray * Math.sin(k * Math.PI); ctx.beginPath(); ctx.ellipse(x, y + (GROUND - y) * k, Math.max(1, r), Math.max(1, r * 0.14), 0, 0, 7); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  front(ctx) {
    const f = this.flock, t = this.t, p = this.prey, s = f.scale, busy = this.phase === "shake", inside = p.inside;
    const round = (color, x, y, rx, ry = rx, turn = 0, line = false) => { ctx.fillStyle = color; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, turn, 0, 7); ctx.fill(); if (line) ctx.stroke(); };
    ctx.save(); ctx.translate(this.x + (this.shake || 0), this.y + Math.sin(f.t * 2.2) * 7); ctx.rotate(this.phase === "in" || this.speed ? this.side * 0.07 : 0); ctx.scale(1.25, 1.25);
    ctx.lineJoin = ctx.lineCap = "round"; ctx.strokeStyle = "#1b2436"; ctx.lineWidth = 4;
    ctx.fillStyle = "rgba(170,240,255,0.75)"; ctx.beginPath(); ctx.moveTo(-50, 0); ctx.bezierCurveTo(-50, -68, 50, -68, 50, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
    const at = inside ? -20 : 0, nod = Math.sin(f.t * 8) * 2;   // the one who drives
    round("#7ddc4a", at, -18 + nod, 15, 18); round("#10141c", at - 6, -21 + nod, 4, 6.5, 0.4); round("#10141c", at + 6, -21 + nod, 4, 6.5, -0.4);
    if (inside) {
      round(this.phase === "fly" || (busy && Math.sin(f.t * 14) > 0) ? "#7ddc4a" : p.color, 20, -14 - nod, 13, 15); round("#f5a623", 35, -14 - nod, 6, 4);
      round("#fff", 24, -19 - nod, 5); round("#10141c", 25, -19 - nod, 2); round("#e23b3b", 20, -31 - nod, 5);
    }
    round("#aab4c8", 0, 8, 118, 27, 0, true); round("rgba(255,255,255,0.45)", -20, -3, 74, 8); round("#6d7890", 0, 25, 46, 11, 0, true);
    for (let i = 0; i < 7; i++) round((Math.floor(f.t * (busy ? 9 : 5)) + i) % 3 === 0 ? ["#ffe25f", "#ff5fd2", "#8dff6a"][i % 3] : "#4a5368", -90 + i * 30, 10 + Math.cos((i - 3) * 0.5) * 6, 6.5);
    ctx.restore();
    if (this.phase === "lift" && t < 1.6) f.write(ctx, "Hä?!", p.x + 80 * s, GROUND - (100 + p.hop) * s, 44, "#ffe25f");
    if (busy) f.write(ctx, ["BZZZT!", "BRRRZ!", "BLUBB!"][Math.floor(t * 2.5) % 3], this.x, this.y + 130 + Math.sin(f.t * 20) * 5, 50, "#8dff6a");
    if (this.landed && t < this.landed + 2.5) f.write(ctx, "Blip … blop? 👽", p.x, GROUND - 124 * s, 36, "#1b1729", "#c9ff9b");
  }
}
