// The raid show, drawn on one 1920x1080 canvas (RaidShow.jsx). Everything depends only on the time t, so the picture can be
// drawn for any second (a reloaded overlay joins in the middle, tests draw single moments). Music: tools/stream-sounds/raid.py,
// whose times are the PARTS below. No bright flashing of the whole picture (seizures): the force comes from shaking,
// zooming, slamming letters and the music.
export const W = 1920, H = 1080, BEAT = 0.4;
export const PARTS = { alarm: 0, build: 3.2, gap: 9.2, drop: 9.6, herd: 16.0, up1: 22.4, up2: 28.8, implode: 33.0, cut: 33.6, calm: 34.4, end: 40.0 };
export const RAID_LENGTH = PARTS.end;
const P = PARTS;
const COUNT = [[3, 4.8], [2, 6.4], [1, 8.0]];
const HITS = [3.2, 4.8, 6.4, 8.0, 9.6, 16.0, 22.4, 28.8];
const BLASTS = [9.6, 16.0, 22.4, 28.8];   // confetti and shock waves
const LEVELS = [[9.6, "1"], [11.2, "2"], [12.8, "3"], [14.4, "4"], [16.0, "5"], [17.6, "6"], [19.2, "8"], [20.8, "9"], [22.4, "10"], [24.0, "11?!"], [25.6, "50"], [27.2, "100"], [28.8, "9000"], [31.2, "∞"], [32.4, "FEHLER"]];
const SHOUTS = [[22.4, "ESKALATIONSSTUFE 10"], [24.0, "STUFE 11?!"], [25.6, "STUFE 50!!"], [27.2, "STUFE 100!!!"], [28.8, "STUFE 9000"], [31.2, "STUFE ∞"], [32.4, "SYSTEM ÜBERLASTET"]];
const CONFETTI = ["#ff3fd8", "#9146ff", "#ffd23f", "#3fe0ff", "#7dff6a", "#ff5a1f", "#ffffff"];
const EMOTES = ["hype", "lach", "love", "koenig", "zock", "zilla", "sus", "kaffee"];
const IMPACT = (size) => `${size}px Impact, "Arial Black", "Segoe UI Black", sans-serif`;
const SOFT = (size, weight = 800) => `${weight} ${size}px Inter, "Segoe UI", system-ui, sans-serif`;

const odd = (n) => Math.abs(Math.sin(n * 127.1 + 311.7) * 43758.5453) % 1;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const out3 = (k) => 1 - (1 - clamp(k)) ** 3;
const ease = (k) => { k = clamp(k); return k * k * (3 - 2 * k); };
const within = (t, a, b) => t >= a && t < b;

export class RaidScene {
  /** raid: { name, people, picture }. Pictures load by themselves and appear once they are there. */
  constructor(raid, base = "/stream-media/raid/") {
    this.name = String(raid.name || "Jemand"); this.big = this.name.toUpperCase(); this.people = Math.max(1, raid.people | 0);
    this.img = {};
    if (typeof Image === "function") {
      for (const e of EMOTES.concat(["heul"])) { const i = new Image(); i.src = `${base}${e}.png`; this.img[e] = i; }
      if (raid.picture) { const i = new Image(); i.src = raid.picture; this.photo = i; }
    }
    this.sizes = new Map();
  }

  ready(img) { return img && img.complete && img.naturalWidth > 0; }

  /** Font size at which text fits into width. */
  fit(ctx, text, font, size, width) {
    const key = `${font(1)}|${text}|${size}|${width}`;
    if (!this.sizes.has(key)) { ctx.font = font(size); const w = ctx.measureText(text).width; this.sizes.set(key, w > width ? size * width / w : size); }
    return this.sizes.get(key);
  }

  text(ctx, s, x, y, size, { font = IMPACT, fill = "#fff", stroke = "#000", line = 0.1, glow = "", blur = 0.35, alpha = 1, align = "center" } = {}) {
    if (alpha <= 0.01) return;
    ctx.save(); ctx.globalAlpha *= alpha; ctx.font = font(size); ctx.textAlign = align; ctx.textBaseline = "middle"; ctx.lineJoin = "round";
    if (stroke) { ctx.lineWidth = size * line; ctx.strokeStyle = stroke; ctx.strokeText(s, x, y); }
    if (glow) { ctx.shadowColor = glow; ctx.shadowBlur = size * blur; }
    ctx.fillStyle = fill; ctx.fillText(s, x, y); ctx.restore();
  }

  beat(t) { return within(t, P.drop, P.cut) ? Math.exp(-((t - P.drop) % BEAT) * 9) : 0; }

  shake(t) {
    let a = 0;
    if (t < P.build) a = 2; else if (t < P.gap) a = 2 + 6 * (t - P.build) / (P.gap - P.build);
    else if (within(t, P.drop, P.up1)) a = 5 + 8 * this.beat(t); else if (within(t, P.up1, P.up2)) a = 9 + 10 * this.beat(t); else if (within(t, P.up2, P.cut)) a = 13 + 15 * this.beat(t);
    for (const h of HITS) if (within(t, h, h + 1)) a += 26 * Math.exp(-(t - h) * 6);
    return a;
  }

  draw(ctx, t) {
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H);
    this.background(ctx, t);
    if (t >= P.end || within(t, P.gap, P.drop) || within(t, P.cut, P.calm)) { ctx.restore(); return; }
    if (t >= P.calm) { this.calm(ctx, t); ctx.restore(); return; }
    const a = this.shake(t), n = Math.floor(t * 50);
    let zoom = 1 + (t >= P.up2 ? 0.06 : 0.035) * this.beat(t), turn = 0;
    if (within(t, P.up1, P.cut)) turn = Math.sin((t - P.up1) * Math.PI / 1.6) * (t >= P.up2 ? 0.05 : 0.03);
    if (t >= P.implode) { const k = (t - P.implode) / (P.cut - P.implode); zoom *= 1 - k * k; turn += k * k * 4; }   // everything is sucked into the middle
    ctx.translate(W / 2 + (odd(n) - 0.5) * 2 * a, H / 2 + (odd(n + 99) - 0.5) * 2 * a); ctx.rotate(turn); ctx.scale(zoom, zoom); ctx.translate(-W / 2, -H / 2);
    if (t < P.gap) this.alarm(ctx, t); else this.party(ctx, t);
    ctx.restore();
  }

  background(ctx, t) {
    let alpha = 0.88, color = "#12000a";
    if (t < 1) alpha = 0.88 * t;
    else if (within(t, P.gap, P.drop) || within(t, P.cut, P.calm)) { alpha = 1; color = "#000"; }
    else if (within(t, P.drop, P.up1)) color = "#0d0018";
    else if (within(t, P.up1, P.up2)) color = "#1a0600";
    else if (within(t, P.up2, P.cut)) color = `hsl(${(t * 60) % 360}, 70%, 7%)`;
    else if (t >= P.calm) { color = "#120a24"; alpha = 0.88 * ease((t - P.calm) / 0.6) * (1 - ease((t - 38.8) / 1.2)); }
    ctx.globalAlpha = alpha; ctx.fillStyle = color; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1;
  }

  // ---------- 0 - 9.2: alarm and countdown ----------
  alarm(ctx, t) {
    ctx.save(); ctx.globalCompositeOperation = "lighter";   // two turning warning lights from the top corners
    for (const [x, s] of [[90, 0], [W - 90, Math.PI]]) {
      const a = t * 3.2 + s, g = ctx.createRadialGradient(x, 40, 10, x, 40, 2100);
      g.addColorStop(0, "rgba(255,40,30,0.55)"); g.addColorStop(1, "rgba(255,40,30,0)");
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x, 40); ctx.arc(x, 40, 2100, a - 0.2, a + 0.2); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    const red = 0.18 + 0.14 * (0.5 - 0.5 * Math.cos(t * Math.PI * 2 / 1.6)), edge = ctx.createRadialGradient(W / 2, H / 2, 300, W / 2, H / 2, 1150);   // slow, like the siren
    edge.addColorStop(0, "rgba(255,0,0,0)"); edge.addColorStop(1, `rgba(255,0,0,${red})`); ctx.fillStyle = edge; ctx.fillRect(0, 0, W, H);
    this.tape(ctx, t, "⚠  RAID-ALARM  ⚠");
    const count = COUNT.find(([, at]) => within(t, at, at + 1.6));
    this.radar(ctx, t, count ? 0.35 : 1);
    const jump = odd(Math.floor(t * 10)) > 0.75 ? (odd(Math.floor(t * 10) + 5) - 0.5) * 30 : 0;   // glitchy title
    for (const [dx, c, al] of [[-7, "#00e5ff", 0.55], [7, "#ff00c8", 0.55], [0, "#ff2a2a", 1]]) this.text(ctx, "RAID-ALARM", W / 2 + dx + jump, 215, 170, { fill: c, stroke: al === 1 ? "#000" : "", alpha: al * clamp(t / 0.3), glow: al === 1 ? "#ff0000" : "" });
    if (t < P.build) this.text(ctx, `UNBEKANNTE SIGNATUR ERKANNT${Math.floor(t * 2) % 2 ? "_" : " "}`, W / 2, 330, 40, { font: (s) => `700 ${s}px "Courier New", monospace`, fill: "#7dff9a", stroke: "", alpha: clamp((t - 0.6) * 3) });
    else {
      const line = `${this.people} ZUSCHAUER IM ANFLUG`, n = Math.floor(line.length * clamp((t - P.build) / 1.2));
      this.text(ctx, line.slice(0, n), W / 2, 935, 64, { font: (s) => `700 ${s}px "Courier New", monospace`, fill: "#7dff9a", glow: "#3f6", blur: 0.3 });
    }
    if (count) {
      const [d, at] = count, k = t - at;
      this.text(ctx, String(d), W / 2, 600, 560 * (1 + 1.3 * Math.exp(-k * 12)), { fill: "#fff", glow: "#ff2020", blur: 0.15, line: 0.05, alpha: 1 - clamp((k - 1.15) / 0.4) });
    }
  }

  tape(ctx, t, words, y0 = 0) {
    for (const y of [y0, H - 74 - y0]) {
      ctx.save(); ctx.beginPath(); ctx.rect(0, y, W, 74); ctx.clip();
      ctx.fillStyle = "#ffd200"; ctx.fillRect(0, y, W, 74); ctx.fillStyle = "#111";
      const off = (t * 240) % 120;
      for (let x = -200 + off; x < W + 200; x += 120) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 60, y); ctx.lineTo(x - 14, y + 74); ctx.lineTo(x - 74, y + 74); ctx.closePath(); ctx.fill(); }
      ctx.restore();
      ctx.font = IMPACT(44); const w = ctx.measureText(words).width + 60;
      ctx.fillStyle = "#111"; ctx.fillRect(W / 2 - w / 2, y + 8, w, 58);
      this.text(ctx, words, W / 2, y + 38, 44, { fill: "#ffd200", stroke: "" });
    }
  }

  radar(ctx, t, alpha) {
    const cx = W / 2, cy = 600, r = 250 + 50 * clamp((t - P.build) / 6), sweep = t * 4;
    ctx.save(); ctx.globalAlpha = alpha;
    ctx.fillStyle = "rgba(0,35,10,0.75)"; ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fill();
    ctx.strokeStyle = "rgba(80,255,130,0.55)"; ctx.lineWidth = 3;
    for (const k of [0.33, 0.66, 1]) { ctx.beginPath(); ctx.arc(cx, cy, r * k, 0, 7); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(cx - r, cy); ctx.lineTo(cx + r, cy); ctx.moveTo(cx, cy - r); ctx.lineTo(cx, cy + r); ctx.stroke();
    for (let i = 0; i < 14; i++) {   // the fading trail of the sweep
      ctx.fillStyle = `rgba(80,255,130,${0.28 * (1 - i / 14)})`; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, r, sweep - (i + 1) * 0.06, sweep - i * 0.06); ctx.closePath(); ctx.fill();
    }
    const n = Math.min(40, this.people + 2);
    for (let i = 0; i < n; i++) {   // the raiders come closer
      const ang = odd(i) * Math.PI * 2, come = clamp((t - 0.5 - odd(i + 7) * 1.5) / (P.gap - 2)), d = r * (0.95 - 0.85 * come);
      const since = (((sweep - ang) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2), lit = 0.25 + 0.75 * Math.exp(-since * 1.5);
      ctx.fillStyle = `rgba(150,255,170,${lit})`; ctx.beginPath(); ctx.arc(cx + Math.cos(ang) * d, cy + Math.sin(ang) * d, 7, 0, 7); ctx.fill();
    }
    ctx.restore();
  }

  // ---------- 9.6 - 33.6: the name, and it escalates ----------
  party(ctx, t) {
    const b = this.beat(t);
    this.rays(ctx, t, b);
    if (t >= P.up2) this.giant(ctx, t);
    if (t >= P.up1) this.storm(ctx, t);
    if (t >= P.herd) this.fireworks(ctx, t);
    this.waves(ctx, t);
    if (within(t, 24, P.cut)) this.rockets(ctx, t);
    this.face(ctx, t, b);
    this.title(ctx, t, b);
    this.confetti(ctx, t);
    if (t >= 11.2) this.fountain(ctx, t);
    if (t >= P.herd) this.herd(ctx, t);
    this.meter(ctx, t);
    this.shout(ctx, t);
    if (t >= P.up2) { this.glitch(ctx, t); this.tape(ctx, t, "⚠  SYSTEM ÜBERLASTET  ⚠"); }
  }

  rays(ctx, t, b) {
    const speed = t >= P.up2 ? 1.0 : t >= P.up1 ? 0.5 : 0.25, n = 28, cx = W / 2, cy = 420;
    let colors = ["#9146ff", "#ff3fd8"];
    if (t >= P.up2) colors = [`hsl(${(t * 60) % 360},100%,55%)`, `hsl(${(t * 60 + 180) % 360},100%,55%)`]; else if (t >= P.up1) colors = ["#ff5a1f", "#ffd23f"];
    ctx.save(); ctx.globalAlpha = (0.22 + 0.12 * b) * clamp((t - P.drop) / 0.2);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + (t - P.drop) * speed;
      ctx.fillStyle = colors[i % 2]; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, 2600, a, a + Math.PI / n); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  waves(ctx, t) {
    for (const h of BLASTS) {
      const k = (t - h) / 1.2;
      if (k < 0 || k >= 1) continue;
      ctx.save(); ctx.globalAlpha = 1 - k; ctx.strokeStyle = h >= P.up1 ? "#ffd23f" : "#e9d6ff"; ctx.lineWidth = 46 * (1 - k);
      ctx.beginPath(); ctx.arc(W / 2, 360, 80 + k * 1900, 0, 7); ctx.stroke(); ctx.restore();
    }
  }

  face(ctx, t, b) {
    const k = (t - P.drop) / 0.3, s = (k < 1 ? 3 - 2 * out3(k) : 1 + 0.05 * b), r = 150, x = W / 2, y = 300;
    ctx.save(); ctx.globalAlpha = clamp(k * 3); ctx.translate(x, y); ctx.scale(s, s);
    if (t >= P.up2) ctx.rotate((t - P.up2) ** 2 * 0.8);   // at the maximum even the picture spins
    ctx.save(); ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.clip();
    ctx.fillStyle = "#3a1a6b"; ctx.fillRect(-r, -r, r * 2, r * 2);
    const pic = this.ready(this.photo) ? this.photo : this.img.hype;
    if (this.ready(pic)) ctx.drawImage(pic, -r, -r, r * 2, r * 2);
    ctx.restore();
    ctx.shadowColor = "#c084ff"; ctx.shadowBlur = 40; ctx.lineWidth = 16;
    for (let i = 0; i < 6; i++) {   // a ring of turning colours
      const a = t * 3 + (i / 6) * Math.PI * 2;
      ctx.strokeStyle = ["#9146ff", "#ff3fd8", "#ffd23f", "#9146ff", "#3fe0ff", "#ff3fd8"][i]; ctx.beginPath(); ctx.arc(0, 0, r + 8, a, a + Math.PI / 3 + 0.02); ctx.stroke();
    }
    ctx.restore();
  }

  title(ctx, t, b) {
    const s0 = t - P.drop;
    this.text(ctx, "RAID VON", W / 2 + (1 - out3((s0 - 0.15) / 0.3)) * -400, 512, 62, { fill: "#ffd23f", alpha: clamp((s0 - 0.15) * 5) });
    const letters = [...this.big], size = this.fit(ctx, this.big, IMPACT, 210, 1400);
    ctx.font = IMPACT(size);
    const total = ctx.measureText(this.big).width, done = s0 > 0.2 + letters.length * 0.06 + 0.2, pulse = done ? 1 + 0.06 * b : 1;
    let x = W / 2 - total / 2;
    ctx.save(); ctx.translate(W / 2, 650); ctx.scale(pulse, pulse); ctx.translate(-W / 2, -650);
    letters.forEach((ch, i) => {
      ctx.font = IMPACT(size); const w = ctx.measureText(ch).width, k = (s0 - 0.2 - i * 0.06) / 0.18;
      if (k > 0) {
        const grow = 1 + 1.6 * (1 - out3(k)), wave = t >= P.up2 ? Math.sin(t * 10 + i) * 14 : 0;
        const fill = t >= P.up2 ? `hsl(${(t * 120 + i * 30) % 360},100%,65%)` : t >= P.up1 ? "#ffd23f" : "#ffffff";
        ctx.save(); ctx.translate(x + w / 2, 650 + wave); ctx.scale(grow, grow);
        this.text(ctx, ch, 0, 0, size, { fill, glow: t >= P.up1 ? "#ff5a1f" : "#b57bff", blur: 0.25, alpha: clamp(k * 2), line: 0.12 });
        ctx.restore();
      }
      x += w;
    });
    ctx.restore();
    const n = Math.round(this.people * out3((s0 - 0.6) / 2.4));
    if (s0 > 0.6) this.text(ctx, `+${n} ZUSCHAUER${t >= P.up1 ? "!!!" : ""}`, W / 2, 800, 74 * (n === this.people ? 1 + 0.05 * b : 1), { fill: "#7dff6a", glow: "#2bd94a", blur: 0.25 });
  }

  confetti(ctx, t) {
    for (const h of BLASTS) {   // a burst at every big moment
      const age = t - h;
      if (age < 0 || age > 3.2) continue;
      for (let i = 0; i < 130; i++) {
        const seed = h * 1000 + i, ang = odd(seed) * Math.PI * 2, v = 500 + odd(seed + 1) * 1100;
        const x = W / 2 + Math.cos(ang) * v * age, y = 380 + (Math.sin(ang) * v - 500) * age + 0.5 * 1100 * age * age;
        if (y > H + 30) continue;
        this.piece(ctx, x, y, age * (4 + odd(seed + 2) * 8), CONFETTI[i % CONFETTI.length], 1 - clamp((age - 2.6) / 0.6));
      }
    }
    if (t < 11.2) return;
    const step = 0.03, first = Math.max(0, Math.floor((t - 11.2 - 5) / step)), last = Math.floor((t - 11.2) / step);
    for (let k = first; k <= last; k++) {   // and it never stops raining
      const age = t - (11.2 + k * step), y = -20 + age * (240 + odd(k + 1) * 260);
      if (y > H + 20) continue;
      this.piece(ctx, odd(k) * W + Math.sin(age * 3 + k) * 40, y, age * (3 + odd(k + 2) * 6), CONFETTI[k % CONFETTI.length], 1);
    }
  }

  piece(ctx, x, y, spin, color, alpha) {
    ctx.save(); ctx.globalAlpha = alpha; ctx.translate(x, y); ctx.rotate(spin); ctx.scale(1, Math.cos(spin * 1.7));
    ctx.fillStyle = color; ctx.fillRect(-8, -5, 16, 10); ctx.restore();
  }

  emote(ctx, name, x, y, size, turn = 0, flip = 1, alpha = 1) {
    const img = this.img[name];
    if (!this.ready(img)) return;
    ctx.save(); ctx.globalAlpha *= alpha; ctx.translate(x, y); ctx.rotate(turn); ctx.scale(flip, 1); ctx.drawImage(img, -size / 2, -size / 2, size, size); ctx.restore();
  }

  fountain(ctx, t) {
    const step = BEAT / 2, first = Math.max(0, Math.floor((t - 11.2 - 2.6) / step)), last = Math.floor((t - 11.2) / step);
    for (let k = first; k <= last; k++) {   // chickens shot up from the bottom corners
      const age = t - (11.2 + k * step), side = k % 2 ? -1 : 1, x0 = side > 0 ? -60 : W + 60;
      const x = x0 + side * (450 + odd(k) * 550) * age, y = H + 60 - (1350 + odd(k + 2) * 450) * age + 0.5 * 1500 * age * age;
      if (y > H + 150) continue;
      this.emote(ctx, EMOTES[k % EMOTES.length], x, y, 130 + odd(k + 4) * 80, age * (odd(k + 5) - 0.5) * 12, side);
    }
  }

  herd(ctx, t) {
    const step = 0.12, first = Math.max(0, Math.floor((t - P.herd - 4) / step)), last = Math.floor((t - P.herd) / step);
    const words = [`${this.big}!!!`, "HYPE!!!", "AAAAH!", "RAAAID!", "LETS GOOO!", "WILLKOMMEN!", "GACK GACK!", "ESKALATION!"];
    for (let k = first; k <= last; k++) {   // a stampede along the bottom, later from both sides
      const age = t - (P.herd + k * step), dir = P.herd + k * step >= P.up1 && k % 2 ? -1 : 1, speed = 650 + odd(k) * 450;
      const x = dir > 0 ? -120 + age * speed : W + 120 - age * speed, y = 990 - Math.abs(Math.sin(age * 12 + k)) * 46 - (k % 3) * 18;
      if (x < -200 || x > W + 200) continue;
      this.emote(ctx, EMOTES[(k * 3) % EMOTES.length], x, y, 135, Math.sin(age * 12 + k) * 0.15, dir);
      if (k % 5 === 0 && age > 0.3) this.bubble(ctx, words[(k / 5) % words.length], x, y - 115);
    }
  }

  bubble(ctx, s, x, y) {
    ctx.font = SOFT(30, 900); const w = ctx.measureText(s).width + 30;
    ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.roundRect(x - w / 2, y - 24, w, 48, 18); ctx.fill();
    ctx.beginPath(); ctx.moveTo(x - 10, y + 22); ctx.lineTo(x + 6, y + 40); ctx.lineTo(x + 12, y + 22); ctx.fill();
    this.text(ctx, s, x, y + 1, 30, { font: (z) => SOFT(z, 900), fill: "#14101e", stroke: "" });
  }

  fireworks(ctx, t) {
    ctx.save(); ctx.globalCompositeOperation = "lighter";
    const first = Math.max(0, Math.floor((t - P.herd - 2.4) / 0.8)), last = Math.floor((t - P.herd) / 0.8);
    for (let j = first; j <= last; j++) {
      const age = t - (P.herd + j * 0.8), x = 200 + odd(j) * 1520, top = 130 + odd(j + 1) * 260, hue = Math.floor(odd(j + 2) * 360);
      if (age < 0.7) {   // goes up
        const y = H - (H - top) * out3(age / 0.7);
        ctx.strokeStyle = `hsla(${hue},100%,70%,0.9)`; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 90); ctx.stroke(); continue;
      }
      const a = age - 0.7, fade = 1 - clamp(a / 1.6);
      for (let i = 0; i < 44; i++) {
        const ang = (i / 44) * Math.PI * 2, v = 280 + odd(j * 50 + i) * 260;
        ctx.fillStyle = `hsla(${hue + (i % 3) * 25},100%,65%,${fade})`; ctx.beginPath(); ctx.arc(x + Math.cos(ang) * v * a, top + Math.sin(ang) * v * a + 160 * a * a, 5, 0, 7); ctx.fill();
      }
    }
    ctx.restore();
  }

  storm(ctx, t) {
    const step = BEAT / 3, first = Math.max(0, Math.floor((t - P.up1 - 2.2) / step)), last = Math.floor((t - P.up1) / step);
    for (let i = first; i <= last; i++) {   // the name flies in from everywhere
      const age = t - (P.up1 + i * step), from = odd(i) * Math.PI * 2, k = out3(age / 0.5);
      const tx = W / 2 + (odd(i + 3) - 0.5) * 1700, ty = 540 + (odd(i + 5) - 0.5) * 900;
      const x = tx + Math.cos(from) * 1400 * (1 - k), y = ty + Math.sin(from) * 1400 * (1 - k), spin = (odd(i + 9) - 0.5) * (3 - 2.4 * k);
      ctx.save(); ctx.translate(x, y); ctx.rotate(spin);
      this.text(ctx, this.big, 0, 0, 50 + odd(i + 13) * 100, { fill: `hsl(${Math.floor(odd(i + 11) * 360)},100%,62%)`, line: 0.08, alpha: 0.5 * (1 - clamp((age - 1.8) / 0.4)) });
      ctx.restore();
    }
  }

  rockets(ctx, t) {
    for (let j = 0; j < 6; j++) {   // rockets pulling a banner with the name
      const age = t - (24 + j * 1.6);
      if (age < 0 || age > 2.4) continue;
      const left = j % 2 === 0, k = age / 2.4, x = left ? -500 + k * (W + 1000) : W + 500 - k * (W + 1000), y = 900 - k * 650 - (j % 3) * 60, dir = left ? 1 : -1;
      ctx.save(); ctx.translate(x, y); ctx.rotate(-0.28 * dir); ctx.scale(dir, 1);
      ctx.font = IMPACT(46); const w = ctx.measureText(this.big).width + 50;
      ctx.fillStyle = "#fff"; ctx.beginPath();   // the banner waves behind
      for (let i = 0; i <= 10; i++) ctx.lineTo(-90 - (i / 10) * w, -34 + Math.sin(age * 10 + i) * 8);
      for (let i = 10; i >= 0; i--) ctx.lineTo(-90 - (i / 10) * w, 34 + Math.sin(age * 10 + i) * 8);
      ctx.closePath(); ctx.fill();
      ctx.save(); ctx.scale(dir, 1); this.text(ctx, this.big, dir * (-90 - w / 2), 0, 46, { fill: "#e0244a", stroke: "" }); ctx.restore();
      ctx.strokeStyle = "#ddd"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-20, 0); ctx.lineTo(-90, 0); ctx.stroke();
      ctx.fillStyle = "#e9e9f0"; ctx.beginPath(); ctx.ellipse(20, 0, 70, 24, 0, 0, 7); ctx.fill();
      ctx.fillStyle = "#e0244a"; ctx.beginPath(); ctx.moveTo(80, 0); ctx.lineTo(55, -20); ctx.lineTo(55, 20); ctx.fill();
      ctx.fillStyle = `rgba(255,${150 + Math.floor(odd(Math.floor(t * 30) + j) * 100)},40,0.9)`; ctx.beginPath(); ctx.moveTo(-48, -14); ctx.lineTo(-48 - 60 - odd(Math.floor(t * 30)) * 30, 0); ctx.lineTo(-48, 14); ctx.fill();
      ctx.restore();
    }
  }

  giant(ctx, t) {   // a chicken grows behind everything until it fills the picture
    const k = (t - P.up2) / (P.cut - P.up2);
    this.emote(ctx, "hype", W / 2, 540, 600 + 2600 * k * k, (t - P.up2) * 0.6, 1, 0.32);
  }

  meter(ctx, t) {
    const x = 1790, top = 190, h = 700, w = 56, f = clamp((t - P.drop) / (P.up1 - P.drop)), over = t >= P.up1;
    ctx.save(); ctx.globalAlpha = clamp((t - P.drop - 0.4) * 3);
    ctx.fillStyle = "rgba(0,0,0,0.55)"; ctx.fillRect(x - w / 2, top, w, h);
    const g = ctx.createLinearGradient(0, top + h, 0, top); g.addColorStop(0, "#3dff6a"); g.addColorStop(0.55, "#ffd23f"); g.addColorStop(1, "#ff2a2a");
    ctx.fillStyle = over ? "#ff2a2a" : g; ctx.fillRect(x - w / 2, top + h * (1 - f), w, h * f);
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 5; ctx.strokeRect(x - w / 2, top, w, h);
    if (t >= P.up2) {   // it breaks
      ctx.strokeStyle = "#111"; ctx.lineWidth = 4; ctx.beginPath();
      for (const [a, b2, c, d] of [[-20, 260, 18, 330], [18, 330, -8, 420], [-8, 420, 22, 520], [10, 120, -24, 200]]) { ctx.moveTo(x + a, top + b2); ctx.lineTo(x + c, top + d); }
      ctx.stroke();
    }
    if (over) for (let i = 0; i < 16; i++) {   // sparks fly out of the top
      const age = ((t * 1.4 + odd(i)) % 1), ang = -Math.PI / 2 + (odd(i + 3) - 0.5) * 1.8, v = 300 + odd(i + 5) * 300;
      ctx.fillStyle = `rgba(255,${180 + Math.floor(odd(i + 7) * 70)},60,${1 - age})`; ctx.beginPath(); ctx.arc(x + Math.cos(ang) * v * age, top + Math.sin(ang) * v * age + 300 * age * age, 5, 0, 7); ctx.fill();
    }
    ctx.save(); ctx.translate(x - 66, top + h / 2); ctx.rotate(-Math.PI / 2); this.text(ctx, "ESKALATION", 0, 0, 46, { fill: "#fff" }); ctx.restore();
    const level = [...LEVELS].reverse().find(([at]) => t >= at), pop = level ? 1 + 0.6 * Math.exp(-(t - level[0]) * 10) : 1;
    if (level) { const s = this.fit(ctx, level[1], IMPACT, 76, 210); this.text(ctx, level[1], x - 20, top - 62, s * pop, { fill: over ? "#ff3b3b" : "#fff", glow: over ? "#ff0000" : "", blur: 0.3 }); }
    ctx.restore();
  }

  shout(ctx, t) {
    const now = [...SHOUTS].reverse().find(([at]) => t >= at);
    if (!now) return;
    const k = t - now[0], size = this.fit(ctx, now[1], IMPACT, 96, 1300);
    this.text(ctx, now[1], W / 2, t >= P.up2 ? 150 : 120, size * (1 + 1.4 * Math.exp(-k * 12)), { fill: t >= P.up2 ? "#ff3b3b" : "#ffd23f", glow: "#ff2a00", blur: 0.3, alpha: clamp(k * 6) });
  }

  glitch(ctx, t) {
    const n = Math.floor(t * 6);   // changes six times a second, thin and see-through: no flashing
    ctx.save(); ctx.globalAlpha = 0.22;
    for (let i = 0; i < 6; i++) { ctx.fillStyle = ["#00e5ff", "#ff00c8", "#ffd23f"][i % 3]; ctx.fillRect(0, odd(n * 7 + i) * H, W, 8 + odd(n * 3 + i) * 34); }
    ctx.restore();
  }

  // ---------- 34.4 - 40: welcome ----------
  calm(ctx, t) {
    const k = t - P.calm, out = 1 - ease((t - 38.8) / 1.2), a = ease(k / 0.6) * out;
    const glow = ctx.createRadialGradient(W / 2, 470, 50, W / 2, 470, 800);
    glow.addColorStop(0, `rgba(145,70,255,${0.35 * a})`); glow.addColorStop(1, "rgba(145,70,255,0)"); ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 16; i++) {   // hearts float up slowly
      const age = (k + odd(i) * 6) % 6, x = 140 + odd(i + 4) * 1640 + Math.sin(age * 1.5 + i) * 30, y = H + 40 - age * 220, s = 18 + odd(i + 8) * 22;
      ctx.save(); ctx.globalAlpha = 0.55 * a * clamp(age); ctx.fillStyle = i % 2 ? "#ff6fae" : "#b57bff"; ctx.translate(x, y); ctx.scale(s / 20, s / 20);
      ctx.beginPath(); ctx.moveTo(0, 6); ctx.bezierCurveTo(-26, -12, -10, -30, 0, -14); ctx.bezierCurveTo(10, -30, 26, -12, 0, 6); ctx.fill(); ctx.restore();
    }
    const r = 110, y = 360 - 20 * (1 - out3(k / 0.8));
    ctx.save(); ctx.globalAlpha = a; ctx.beginPath(); ctx.arc(W / 2, y, r, 0, 7); ctx.save(); ctx.clip(); ctx.fillStyle = "#3a1a6b"; ctx.fillRect(W / 2 - r, y - r, r * 2, r * 2);
    const pic = this.ready(this.photo) ? this.photo : this.img.love;
    if (this.ready(pic)) ctx.drawImage(pic, W / 2 - r, y - r, r * 2, r * 2);
    ctx.restore(); ctx.strokeStyle = "#c9a2ff"; ctx.lineWidth = 8; ctx.shadowColor = "#b57bff"; ctx.shadowBlur = 30; ctx.stroke(); ctx.restore();
    const line = `Willkommen, ${this.name}! 💜`, size = this.fit(ctx, line, (z) => SOFT(z, 900), 96, 1600);
    this.text(ctx, line, W / 2, 590 - 16 * (1 - out3((k - 0.2) / 0.8)), size, { font: (z) => SOFT(z, 900), fill: "#fff", stroke: "", glow: "#b57bff", blur: 0.4, alpha: ease((k - 0.2) / 0.6) * out });
    const second = this.people > 1 ? `und hallo an alle ${this.people} Raider!` : "und hallo an alle, die mitgekommen sind!";
    this.text(ctx, second, W / 2, 690, 48, { font: (z) => SOFT(z, 700), fill: "#dccbff", stroke: "", alpha: ease((k - 0.9) / 0.6) * out });
  }
}
