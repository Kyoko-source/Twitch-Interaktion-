// The show of a new escalation stage (backend/app/twitch_bot_escalation.py), on one 1920x1080 canvas: who gave something, and what.
// 1 and 2 are a banner at the lower edge, 3 fills the middle, from 4 on it is a disco, and with every stage something is added
// (see the numbers in draw), up to 10 with its own course (PHASE). Everything depends only on t and moves on the beat of the music
// (tools/stream-sounds/escalation.py). No flashing of the whole picture (seizures): the force comes from shaking, zooming and slamming.
import { FLOOR, H, TAU, W, bubble, clamp, dice, hen, mix, part, text } from "./chaos-base.js";

export const BEAT = 0.4, BAR = 1.6;
export const BARS = { 1: 5, 2: 6, 3: 7, 4: 9, 5: 10, 6: 12, 7: 13, 8: 15, 9: 18, 10: 46 };   // as in escalation.py and twitch_bot_escalation.py
const INTRO = { 1: 1, 2: 1, 3: 1, 4: 2, 5: 2, 6: 2, 7: 2, 8: 2, 9: 3, 10: 6 };                // bars until the beat sets in
const PHASE = { names: 14, build: 18, second: 22, roll: 30, all: 32, quiet: 42 };             // stage 10, in bars
export const COLORS = ["#5b6472", "#37d67a", "#7be04a", "#c3e03c", "#ffd93b", "#ffb52e", "#ff8f2b", "#ff6a2a", "#ff4331", "#f01f3f", "#ff1030"];
const IMPACT = 'Impact, "Arial Black", "Segoe UI Black", sans-serif', EDGE = "#0b0812";
const PAPER = ["#ff3fd8", "#9146ff", "#ffd23f", "#3fe0ff", "#7dff6a", "#ff5a1f", "#ffffff"];
const FEATHERS = ["#fff6e5", "#c9743a", "#f2c14e", "#8d5a3b", "#ffffff", "#e8a0c8", "#9fc6f0"];
const THINGS = { bits: ["💎"], sub: ["⭐", "💜"], gift: ["🎁", "⭐"], euro: ["💶", "🪙"] };
const RAIN = [0, 8, 14, 20, 28, 38, 50, 62, 76, 92, 120], HENS = [0, 1, 2, 3, 5, 7, 9, 11, 13, 16, 20];

const angle = (n) => Math.PI * (1 + n / 10);   // of the speedometer: 0 left, 10 right
const back = (k) => { k = clamp(k) - 1; return 1 + k * k * (2.7 * k + 1.7); };   // shoots over the goal and comes back
const slam = (k) => mix(3.2, 1, clamp(k) ** 0.6);
const rainbow = (n, light = 62) => `hsl(${((n % 360) + 360) % 360},100%,${light}%)`;

export class EscalationScene {
  constructor(show) {
    Object.assign(this, show);
    this.level = clamp(Math.round(this.level) || 1, 1, 10); this.name = String(show.name || "Jemand"); this.what = String(show.what || "");
    this.givers = (show.givers || []).map(([name, what]) => ({ name: String(name), what: String(what) }));
    if (!this.givers.length) this.givers = [{ name: this.name, what: this.what }];
    const others = this.givers.filter((g) => g.name !== this.name); this.others = others.length ? others : this.givers;
    const all = new Set(); for (const [word, kind] of [["Bit", "bits"], ["Sub", "sub"], ["verschenkt", "gift"], ["€", "euro"]]) if (this.givers.some((g) => g.what.includes(word))) all.add(kind);
    this.things = [...(THINGS[show.kind] || THINGS.bits), ...(this.level >= 6 ? [...all].flatMap((k) => THINGS[k]) : [])];
    this.drop = INTRO[this.level] * BAR; this.length = BARS[this.level] * BAR; this.cache = new Map(); this.widths = new Map(); this.few = 1;   // below 1: fewer pieces, for a computer that cannot keep up
  }

  /** Words or an emoji as a finished picture: drawing it again costs almost nothing. sign: on a wooden board. */
  stamp(words, size, { color = "#fff", sign = false, font = IMPACT } = {}) {
    const key = `${words}|${size}|${color}|${sign}`;
    if (!this.cache.has(key)) {
      const el = document.createElement("canvas"), c = el.getContext("2d"); c.font = `400 ${size}px ${font}`;
      const w = c.measureText(words).width; el.width = Math.ceil(w + size * 0.8); el.height = Math.ceil(size * 1.6);
      if (sign) { c.fillStyle = "#fff"; c.strokeStyle = "#1b1729"; c.lineWidth = 5; c.beginPath(); if (c.roundRect) c.roundRect(3, 3, el.width - 6, el.height - 6, 12); else c.rect(3, 3, el.width - 6, el.height - 6); c.fill(); c.stroke(); }
      text(c, words, el.width / 2, el.height / 2 + size * 0.04, size, { font, weight: 400, color: sign ? "#1b1729" : color, edge: sign ? null : EDGE }); this.cache.set(key, el);
    }
    return this.cache.get(key);
  }

  put(c, picture, x, y, { turn = 0, size = 1, alpha = 1 } = {}) {
    if (alpha <= 0.01 || size <= 0.01) return;
    c.save(); c.globalAlpha *= alpha; c.translate(x, y); if (turn) c.rotate(turn); c.scale(size, size); c.drawImage(picture, -picture.width / 2, -picture.height / 2); c.restore();
  }

  // ---- The course ----

  /** How wild it is at t: 0 before the beat, 1 is what the stage is meant to be. Only stage 10 goes up and down and beyond. */
  power(t) {
    const b = t / BAR;
    if (t < this.drop || t >= this.length - BAR) return 0;
    if (this.level < 10) return 1;
    if (b >= PHASE.quiet) return 0;
    if (b >= PHASE.all) return 1.35;
    if (b >= PHASE.roll) return 0.5 + 0.7 * part(b, PHASE.roll, PHASE.all);
    if (b >= PHASE.second) return 1.1;
    if (b >= PHASE.names) return 0.3 + 0.35 * part(b, PHASE.build, PHASE.second);
    return 0.85;
  }

  draw(c, t) {
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.clearRect(0, 0, W, H);
    if (t < 0 || t >= this.length) return;
    const l = this.level, ten = l === 10, b = t / BAR, power = this.power(t), pulse = power * Math.exp(-(t % BEAT) * 9);
    if (ten && b >= PHASE.quiet) { this.thanks(c, t - PHASE.quiet * BAR); return; }
    const out = 1 - part(t, this.length - 0.9, this.length);
    c.save(); c.globalAlpha = out;
    if (l <= 2) { this.banner(c, t, pulse); c.restore(); return; }
    if (l >= 4) this.backdrop(c, t, power);
    if (t < this.drop) { if (l === 3) this.badge(c, t, 0); else this.gauge(c, t); c.restore(); return; }

    const on = t - this.drop, shake = l >= 5 ? (l - 4) * 2.4 * pulse + (l >= 8 ? (l - 7) * 1.6 * power : 0) : 0, hit = this.hits().reduce((n, at) => n + (t >= at ? Math.exp(-(t - at) * 5) : 0), 0);
    const all = shake + hit * (6 + l * 3), zoom = 1 + (l >= 4 ? 0.0045 * l * pulse : 0) + 0.02 * hit;
    c.save(); c.translate(W / 2 + Math.sin(t * 91) * all, H / 2 + Math.cos(t * 77) * all); c.scale(zoom, zoom);
    if (l >= 8) c.rotate(Math.sin(t * Math.PI / BAR) * 0.007 * (l - 7) * power);
    c.translate(-W / 2, -H / 2);
    if (l >= 4) this.rays(c, t, pulse);
    if (ten && b >= PHASE.second) this.giant(c, t, b);
    if (l >= 5) this.lasers(c, t, power);
    if (l >= 6) this.fireworks(c, t, power);
    if (l >= 4) this.ball(c, t, on);
    this.rain(c, t, on, power);
    if (l >= 5) this.speakers(c, t, on, pulse);
    if (l >= 8) this.flames(c, t, power);
    this.names(c, t, power);
    this.dancers(c, t, on, power);
    if (l >= 7) this.dj(c, t, on, pulse);
    if (ten) this.middle10(c, t, b, pulse); else this.middle(c, t, on, pulse);
    this.badge(c, t, on);
    this.paper(c, t, power);
    this.waves(c, t);
    if (l >= 8) this.ticker(c, t);
    c.restore();
    if (l >= 9) this.glitch(c, t, power);
    c.restore();
  }

  /** Where it bangs: at the beat, from 6 on once more in the middle, at 10 with every new part. */
  hits() {
    if (this.level === 10) return [this.drop, PHASE.second * BAR, PHASE.all * BAR, (PHASE.all + 4) * BAR, (PHASE.all + 8) * BAR];
    return this.level >= 6 ? [this.drop, (INTRO[this.level] + Math.floor((BARS[this.level] - INTRO[this.level] - 1) / 2)) * BAR] : [this.drop];
  }

  // ---- Words ----

  /** A name whose letters slam in one after the other and then jump on the beat. */
  letters(c, words, x, y, size, age, t, { colour = null, most = 1560, jump = 1 } = {}) {
    if (age < 0) return;
    const signs = Array.from(words.toUpperCase()), key = `${words}|${size}`; c.font = `400 ${size}px ${IMPACT}`;
    if (!this.widths.has(key)) this.widths.set(key, signs.map((s) => c.measureText(s).width + size * 0.03));
    const widths = this.widths.get(key), wide = widths.reduce((a, n) => a + n, 0), small = Math.min(1, most / wide), gap = Math.min(0.05, 0.5 / signs.length);
    c.save(); c.translate(x, y); c.scale(small, small);
    let at = -wide / 2;
    signs.forEach((s, i) => {
      const k = clamp((age - i * gap) / 0.16), middle = at + widths[i] / 2; at += widths[i];
      if (!k || s === " ") return;
      const up = jump * Math.max(0, Math.sin((t / BEAT - i * 0.13) * Math.PI)) * size * 0.09;
      c.save(); c.globalAlpha *= k; c.translate(middle, -up); c.scale(slam(k), slam(k)); if (this.level >= 5) c.rotate(Math.sin(t * Math.PI / BEAT + i) * 0.012 * this.level * jump * 0.5);
      text(c, s, 0, 0, size, { font: IMPACT, weight: 400, color: colour || (this.level >= 7 ? rainbow(i * 28 - t * 220) : "#fff"), edge: EDGE }); c.restore();
    });
    c.restore();
  }

  /** What was given; the first number counts up. */
  gift(c, what, x, y, size, age, pulse, counts = true) {
    if (age < 0) return;
    const icon = this.iconOf(what), k = back(age / 0.35), counted = !counts ? what : what.replace(/^\d+/, (n) => String(Math.round(Number(n) * (1 - (1 - clamp(age / 0.9)) ** 3))));
    c.save(); c.translate(x, y); c.scale(k * (1 + pulse * 0.05), k * (1 + pulse * 0.05)); text(c, `${icon} ${counted} ${icon}`, 0, 0, size, { font: IMPACT, weight: 400, color: "#ffe27a", edge: EDGE, most: 1500 }); c.restore();
  }

  iconOf(what) { return what.includes("€") ? "💶" : what.includes("verschenkt") ? "🎁" : what.includes("Sub") ? "⭐" : "💎"; }

  banner(c, t, pulse) {   // stages 1 and 2
    const l = this.level, on = t - this.drop, w = 1080 + l * 80, y = mix(H + 260, 890, back(t / 0.55)), x = W / 2;
    if (on > 0) this.rain(c, t, on, 1);
    for (let i = 0; i < l; i += 1) this.dance(c, t, i, x + (l === 1 ? 0 : i ? 330 : -330), y - 88, 1.9, on > 0 ? 1 : 0.3);
    c.save(); c.translate(x, y); c.scale(1 + pulse * 0.012, 1 + pulse * 0.012);
    c.fillStyle = "rgba(18,14,30,0.93)"; c.strokeStyle = COLORS[l]; c.lineWidth = 8; c.beginPath(); if (c.roundRect) c.roundRect(-w / 2, -92, w, 214, 34); else c.rect(-w / 2, -92, w, 214); c.fill(); c.stroke();
    c.fillStyle = COLORS[l]; c.beginPath(); c.arc(-w / 2 + 6, 14, 82 + pulse * 6, 0, 7); c.fill(); text(c, String(l), -w / 2 + 6, 20, 118, { font: IMPACT, weight: 400, edge: EDGE });
    text(c, `ESKALATIONSSTUFE ${l} · ${this.title || ""}`, 40, -58, 34, { font: IMPACT, weight: 400, color: COLORS[l], edge: null, most: w - 240 });
    this.letters(c, this.name, 40, 14, 92, on, t, { most: w - 260, jump: 0.7 }); this.gift(c, this.what, 40, 88, 46, on - 0.35, pulse);
    if (on < 0) text(c, "Da war jemand großzügig …", 40, 26, 48, { edge: null, color: "#cfc6e6" });
    c.restore(); if (l === 2) this.paper(c, t, 0);
  }

  /** The number of the stage: slams into the middle and then flies up into its place. */
  badge(c, t, on) {
    const l = this.level, k = l <= 3 ? 1 : part(on, 0.75, 1.15), y = l >= 8 ? 134 : 104, words = `STUFE ${l} · ${this.title || ""}`;
    if (l >= 4 && k < 1) {
      const size = mix(l === 10 ? 560 : 470, 90, k), big = slam(on / 0.14);
      c.save(); c.globalAlpha *= clamp(on / 0.1) * (1 - k * 0.6); c.translate(W / 2, mix(500, y, k)); c.scale(big, big); text(c, String(l), 0, 0, size, { font: IMPACT, weight: 400, color: COLORS[l], edge: EDGE }); c.restore();
    }
    const come = l <= 3 ? back(t / 0.5) : back((on - 1) / 0.4);
    if (come > 0 && (l <= 3 || on > 1)) { c.save(); c.translate(W / 2, mix(-90, y, come)); text(c, words, 0, 0, 62 + l * 2, { font: IMPACT, weight: 400, color: COLORS[l], edge: EDGE, most: 1500 }); c.restore(); }
  }

  middle(c, t, on, pulse) {   // stages 3 to 9: the name of who made it happen
    const l = this.level, start = l <= 3 ? 0 : 0.85, size = 110 + (l - 3) * 24, second = this.hits()[1], bars = Math.floor((t - this.drop) / BAR);
    if (second && t > second && this.others[0].name !== this.name && bars % 4 === 3) {   // the others get their bar as well
      const g = this.others[bars % this.others.length], age = (t - this.drop) % BAR; this.letters(c, g.name, W / 2, 420, size * 0.85, age, t); this.gift(c, g.what, W / 2, 420 + size * 0.85, 70 + l * 3, age - 0.2, pulse); return;
    }
    const again = second && t > second ? t - second - Math.floor((t - second) / (BAR * 4)) * BAR * 4 : on - start;
    this.letters(c, this.name, W / 2, 420, size, Math.min(on - start, second && t > second ? again : 9e9), t); this.gift(c, this.what, W / 2, 420 + size * 0.95, 64 + l * 5, on - start - 0.35, pulse);
  }

  middle10(c, t, b, pulse) {
    if (b < PHASE.names) { const on = t - this.drop - 0.85; this.letters(c, this.name, W / 2, 420, 290, on, t); this.gift(c, this.what, W / 2, 680, 120, on - 0.35, pulse); return; }
    if (b < PHASE.second) {   // quiet: everybody for themselves in the light
      const n = Math.min(8, this.givers.length), each = (PHASE.second - PHASE.names) / n, i = Math.min(n - 1, Math.floor((b - PHASE.names) / each)), age = (b - PHASE.names - i * each) * BAR, g = this.givers[i];
      this.spot(c, t); text(c, `DANKE ${i + 1}/${n}`, W / 2, 262, 54, { font: IMPACT, weight: 400, color: "#d9cff5", edge: EDGE });
      this.letters(c, g.name, W / 2, 440, 230, age, t, { colour: "#fff", jump: 0.5 }); this.gift(c, g.what, W / 2, 650, 100, age - 0.2, pulse); return;
    }
    if (b < PHASE.roll) {   // a wall of names
      const i = Math.floor(b - PHASE.second), age = (b - PHASE.second - i) * BAR, g = i % 2 ? this.others[(i >> 1) % this.others.length] : { name: this.name, what: this.what };
      this.letters(c, g.name, W / 2, 430, 280, age, t); this.gift(c, g.what, W / 2, 680, 115, age - 0.15, pulse); return;
    }
    if (b < PHASE.all) { const k = part(b, PHASE.roll, PHASE.all); c.save(); c.translate(W / 2 + Math.sin(t * 83) * k * 22, 470 + Math.cos(t * 71) * k * 22); const s = 0.7 + k * 0.75; c.scale(s, s); text(c, b < PHASE.roll + 1 ? "WAR DAS ALLES?" : "NEIN!!!", 0, 0, 230, { font: IMPACT, weight: 400, color: mixRed(k), edge: EDGE, most: 1250 }); c.restore(); return; }
    const i = Math.floor((b - PHASE.all) * 2), age = ((b - PHASE.all) * 2 - i) * BAR / 2, words = i % 4 === 0 ? "TOTALE ESKALATION" : i % 4 === 2 ? this.name : this.givers[(i >> 1) % this.givers.length].name;
    this.letters(c, words, W / 2, 440, 320, age * 1.6, t, { most: 1720, jump: 1.6 }); if (i % 4) this.gift(c, i % 4 === 2 ? this.what : this.givers[(i >> 1) % this.givers.length].what, W / 2, 710, 120, age * 1.6 - 0.1, pulse, false); else text(c, "🐔🔊🔥🪩🔥🔊🐔", W / 2, 710, 100, { edge: null });
  }

  // ---- Before the beat ----

  gauge(c, t) {
    const l = this.level, ten = l === 10, k = t / this.drop, b = t / BAR, x = W / 2, y = 760, r = 400, shake = k * k * l * 1.6;
    c.save(); c.translate(Math.sin(t * 91) * shake, Math.cos(t * 77) * shake);
    this.tape(c, mix(-90, 40, part(t, 0, 0.45)), t, 1); this.tape(c, mix(H + 20, H - 114, part(t, 0, 0.45)), t, -1);
    text(c, ten ? "ALARM! ALARM! ALARM!" : "ESKALATION", W / 2, 200, ten ? 130 + 8 * Math.sin(t * 9) : 118, { font: IMPACT, weight: 400, color: ten ? "#ffd93b" : "#fff", edge: EDGE });
    const n = mix(this.was || 0, l, clamp(k) ** 1.7) + Math.sin(t * 40) * 0.03 * l * k; c.lineCap = "butt"; c.save(); c.globalAlpha *= ten && b >= 3 ? 0.3 : 1;
    for (let i = 0; i < 10; i += 1) { c.strokeStyle = n >= i + 0.5 ? COLORS[i + 1] : "rgba(255,255,255,0.16)"; c.lineWidth = 80; c.beginPath(); c.arc(x, y, r, angle(i) + 0.02, angle(i + 1) - 0.02); c.stroke(); const a = angle(i + 0.5); text(c, String(i + 1), x + Math.cos(a) * (r + 74), y + Math.sin(a) * (r + 74), 44, { edge: EDGE }); }
    c.save(); c.translate(x, y); c.rotate(angle(clamp(n, 0, 10.3) - 0.5 * clamp(n))); c.fillStyle = "#fff"; c.strokeStyle = EDGE; c.lineWidth = 6; c.beginPath(); c.moveTo(0, -16); c.lineTo(r - 20, 0); c.lineTo(0, 16); c.closePath(); c.stroke(); c.fill(); c.beginPath(); c.arc(0, 0, 34, 0, 7); c.fill(); c.stroke(); c.restore(); c.restore();
    if (ten && b >= 3) { const i = Math.floor(b), age = (b - i) * BAR, big = slam(age / 0.16) * (1 - 0.12 * age); c.save(); c.globalAlpha *= clamp(age / 0.08) * (1 - part(age, 1.3, 1.6)); c.translate(W / 2, 590); c.scale(big, big); text(c, String(6 - i), 0, 0, 620, { font: IMPACT, weight: 400, color: COLORS[4 + i], edge: EDGE }); c.restore(); }
    else text(c, `${this.name} hat's getan …`, W / 2, 875, 60, { edge: EDGE, color: "#ffe27a", most: 1500 });
    c.restore();
  }

  tape(c, y, t, way) {
    c.save(); c.translate(0, y); c.fillStyle = "#14110c"; c.fillRect(-60, 0, W + 120, 74); c.beginPath(); c.rect(-60, 8, W + 120, 58); c.clip(); c.fillStyle = this.level >= 7 ? "#ff3b30" : "#ffc821"; const go = (((t * 160 * way) % 120) + 120) % 120;
    for (let x = -240; x < W + 240; x += 120) { c.beginPath(); c.moveTo(x + go, 74); c.lineTo(x + go + 60, 74); c.lineTo(x + go + 120, 0); c.lineTo(x + go + 60, 0); c.closePath(); c.fill(); }
    c.restore();
  }

  // ---- The disco ----

  backdrop(c, t, power) {
    const l = this.level, a = (0.34 + (l - 4) * 0.095) * part(t, 0, 0.5), hue = 265 + (l >= 6 ? Math.sin(t * 0.5) * 60 : 0) + (l >= 9 ? 50 : 0);
    const g = c.createRadialGradient(W / 2, 460, 150, W / 2, H / 2, 1250); g.addColorStop(0, `hsla(${hue},70%,${8 + l * power}%,${a * 0.85})`); g.addColorStop(1, `hsla(${hue + 40},80%,5%,${Math.min(0.96, a + 0.1)})`);
    c.fillStyle = g; c.fillRect(0, 0, W, H);
  }

  rays(c, t, pulse) {
    const l = this.level, n = 14; c.save(); c.translate(W / 2, 430); c.rotate(t * (0.06 + l * 0.02)); c.globalAlpha *= 0.07 + l * 0.012 + pulse * 0.05;
    for (let i = 0; i < n; i += 1) { c.fillStyle = l >= 6 ? rainbow(i * 360 / n + t * 40) : COLORS[l]; c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, 1400, (i / n) * TAU, ((i + 0.5) / n) * TAU); c.closePath(); c.fill(); }
    c.restore();
  }

  ball(c, t, on) {
    const l = this.level, r = 62 + l * 3, both = l >= 6 ? [330, W - 330] : [330], y = mix(-160, 190, back(on / 0.8));
    for (const x of both) {
      c.strokeStyle = "#c9c9d8"; c.lineWidth = 4; c.beginPath(); c.moveTo(x, -20); c.lineTo(x, y - r); c.stroke();
      const g = c.createRadialGradient(x - r * 0.35, y - r * 0.4, 4, x, y, r); g.addColorStop(0, "#fff"); g.addColorStop(0.5, "#a9b3d6"); g.addColorStop(1, "#4a4f78"); c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
      for (let row = -3; row <= 3; row += 1) for (let i = 0; i < 7; i += 1) {   // mirrors that turn around
        const lat = row * 0.42, lon = ((i / 7 + t * 0.16) % 1) * Math.PI - Math.PI / 2, px = x + Math.sin(lon) * Math.cos(lat) * r * 0.93, py = y + Math.sin(lat) * r * 0.93;
        c.fillStyle = rainbow(i * 51 + row * 70 + Math.floor(t * 2.5) * 40, 74); c.globalAlpha *= 0.8; c.fillRect(px - 7 * Math.cos(lon), py - 7, 14 * Math.cos(lon), 14); c.globalAlpha /= 0.8;
      }
    }
    c.save(); c.globalAlpha *= 0.3;   // its light wanders over everything
    for (let i = 0; i < 12 + l * 3; i += 1) { const a = dice(i) * TAU + t * 0.35, d = 260 + dice(i * 7) * 1000; c.fillStyle = rainbow(i * 47, 78); c.beginPath(); c.ellipse(W / 2 + Math.cos(a) * d, 480 + Math.sin(a) * d * 0.6, 17, 11, a, 0, 7); c.fill(); }
    c.restore();
  }

  lasers(c, t, power) {
    if (power < 0.4) return;
    const n = this.level - 2; c.save(); c.globalCompositeOperation = "lighter"; c.lineCap = "round";
    for (let i = 0; i < n * 2; i += 1) {
      const left = i % 2, x = left ? 40 : W - 40, a = Math.PI / 2 + (left ? -1 : 1) * (0.25 + 0.6 * (0.5 + 0.5 * Math.sin(t * (0.9 + dice(i) * 0.9) + i))), color = rainbow(i * 67 + t * 30, 55);
      for (const [wide, alpha] of [[16, 0.14], [5, 0.5]]) { c.strokeStyle = color; c.globalAlpha = alpha * Math.min(1, power); c.lineWidth = wide; c.beginPath(); c.moveTo(x, -10); c.lineTo(x + Math.cos(a) * 2300, Math.sin(a) * 2300); c.stroke(); }
    }
    c.restore();
  }

  fireworks(c, t, power) {
    if (power < 0.7) return;
    const l = this.level, every = l >= 9 ? BEAT : l >= 7 ? BEAT * 2 : BEAT * 4;
    for (let n = Math.floor(t / every); n > (t - 1.5) / every && n * every >= this.drop; n -= 1) {
      const age = t - n * every, k = 1 - (1 - clamp(age / 1.5)) ** 3, x = 160 + dice(n * 3) * 1600, y = 130 + dice(n * 5) * 360, r = 140 + dice(n * 7) * (120 + l * 14); if (age < 0) continue;
      c.save(); c.globalAlpha *= 1 - age / 1.5; c.strokeStyle = rainbow(n * 77, 66); c.lineWidth = 6; c.lineCap = "round"; c.beginPath();
      for (let i = 0; i < 20; i += 1) { const a = (i / 20) * TAU + n; c.moveTo(x + Math.cos(a) * r * k * 0.8, y + Math.sin(a) * r * k * 0.8 + age * age * 50); c.lineTo(x + Math.cos(a) * r * k, y + Math.sin(a) * r * k + age * age * 60); }
      c.stroke(); c.restore();
    }
  }

  /** What was given falls from the sky. */
  rain(c, t, on, power) {
    const l = this.level, n = Math.round(this.few * RAIN[l] * (l === 10 ? clamp(power, 0.25, 1.35) : 1)), end = this.length - BAR;
    for (let i = 0; i < n; i += 1) {
      const long = (3.2 - l * 0.17) * (0.8 + dice(i * 3) * 0.6), first = this.drop + dice(i * 11) * long, k = (t - first) / long; if (k < 0) continue;
      if (first + Math.floor(k) * long > end) continue;
      const y = (k % 1) * (H + 240) - 120, size = 50 + dice(i * 5) * (16 + l * 5), x = dice(i * 7 + Math.floor(k) * 13) * W;
      this.put(c, this.stamp(this.things[i % this.things.length], 72), x + Math.sin(t * 2 + i) * 26, y, { turn: Math.sin(t * 3 + i) * 0.5, size: size / 72, alpha: l <= 3 ? 0.95 : 0.85 });
    }
  }

  speakers(c, t, on, pulse) {
    const l = this.level, boxes = l >= 8 ? 3 : 2, s = 1 + pulse * 0.05, up = mix(560, 0, back(on / 0.6));
    for (const side of [0, 1]) {
      c.save(); c.translate(side ? W - 122 : 122, H + up); c.scale(s, s);
      for (let i = 0; i < boxes; i += 1) {
        const y = -196 * (i + 1); c.fillStyle = "#17141f"; c.strokeStyle = "#3b3550"; c.lineWidth = 6; c.fillRect(-104, y, 208, 190); c.strokeRect(-104, y, 208, 190);
        for (const [dy, r] of [[118, 58], [34, 22]]) { const big = r * (1 + pulse * 0.16); c.fillStyle = "#2b2638"; c.beginPath(); c.arc(0, y + dy, big + 8, 0, 7); c.fill(); c.fillStyle = "#4b4462"; c.beginPath(); c.arc(0, y + dy, big, 0, 7); c.fill(); c.fillStyle = COLORS[l]; c.beginPath(); c.arc(0, y + dy, big * 0.36, 0, 7); c.fill(); }
      }
      c.restore();
    }
  }

  flames(c, t, power) {
    if (power < 0.7) return;
    const l = this.level, every = l === 8 ? BAR : BAR / 2, age = (t - this.drop) % every, high = Math.sin(clamp(age / 0.62) * Math.PI) * (300 + (l - 8) * 80); if (high < 12) return;
    c.save(); c.globalCompositeOperation = "lighter";
    for (const x of l >= 10 ? [330, 560, 1360, 1590] : [330, 1590]) for (const [wide, tall, color] of [[78, 1, "255,60,10"], [52, 0.78, "255,150,20"], [26, 0.52, "255,240,150"]]) {
      const top = H - high * tall, sway = Math.sin(t * 19 + x) * 16, g = c.createLinearGradient(0, H, 0, top); g.addColorStop(0, `rgba(${color},0.75)`); g.addColorStop(1, `rgba(${color},0)`);
      c.fillStyle = g; c.beginPath(); c.moveTo(x - wide, H + 10); c.quadraticCurveTo(x - wide * 1.1, H - high * tall * 0.5, x + sway, top); c.quadraticCurveTo(x + wide * 1.1, H - high * tall * 0.5, x + wide, H + 10); c.fill();
    }
    c.restore();
  }

  /** The names of the others: they fly past behind the big one, from 8 on also out of the middle towards the viewer. */
  names(c, t, power) {
    const l = this.level, on = t - this.drop; if (power < 0.4) return;
    for (let i = 0; i < Math.round((l - 2) * 1.8 * this.few); i += 1) {
      const g = this.others[i % this.others.length], long = 5.4 - l * 0.32 + dice(i * 3) * 1.6, k = (on - 0.6 - dice(i * 5) * long) / long; if (k < 0) continue;
      const round = Math.floor(k), way = (i + round) % 2 ? 1 : -1, x = W / 2 + way * mix(-1400, 1400, k % 1), y = 235 + ((i * 0.37 + round * 0.21) % 1) * 560, size = 46 + dice(i * 7 + round) * (14 + l * 5);
      this.put(c, this.stamp(`${this.iconOf(g.what)} ${g.name}`, 80, { color: PAPER[i % PAPER.length] }), x, y + Math.sin(t * 4 + i) * 14, { size: size / 80, alpha: 0.8, turn: l >= 6 ? Math.sin(t * 2 + i) * 0.1 : 0 });
    }
    if (l >= 8) for (let i = 0; i < (l - 7) * 4; i += 1) {
      const long = 2.2, k = ((on + i * long / ((l - 7) * 4)) % long) / long, n = i + Math.floor((on + i * long / ((l - 7) * 4)) / long) * 7, g = this.givers[n % this.givers.length], a = dice(n) * TAU, d = k * k * 1250;
      this.put(c, this.stamp(g.name, 80, { color: PAPER[n % PAPER.length] }), W / 2 + Math.cos(a) * d, 440 + Math.sin(a) * d * 0.62, { size: 0.15 + k * k * 1.7, alpha: Math.min(1, k * 3) * (1 - part(k, 0.75, 1)) * 0.75, turn: Math.cos(a) * 0.25 });
    }
  }

  // ---- The chickens ----

  dance(c, t, i, x, y, size, power, sign = "") {
    const l = this.level, beat = t / BEAT + (i % 2) * 0.5, up = Math.abs(Math.sin(beat * Math.PI)) * (10 + l * 4) * power * size * 0.5, kind = i % 3, way = Math.floor(beat / (kind === 1 ? 2 : 4)) % 2 ? -1 : 1;
    const tilt = kind === 2 && l >= 6 && Math.floor(t / BAR + i * 0.3) % 4 === 3 ? ((t / BAR + i * 0.3) % 1) * TAU * way : Math.sin(beat * Math.PI) * (0.12 + l * 0.018) * power;   // now and then a somersault
    c.save(); if (Math.abs(tilt) > 0.6) c.translate(0, -90 * size * 0.55);
    hen(c, x + (kind === 0 ? Math.sin(beat * Math.PI / 2) * 16 * power : 0), y - up, { size, dir: way, color: FEATHERS[i % FEATHERS.length], step: beat * Math.PI, flap: power > 0.4 ? t * 19 + i : 0, tilt, open: Math.abs(Math.sin(beat * Math.PI)) * 0.7 * power, shades: l >= 6 && i % 2 === 0 });
    c.restore();
    if (sign) this.put(c, this.stamp(sign, 34, { sign: true }), x, y - 92 * size - 24 - up * 1.15, { turn: Math.sin(beat * Math.PI) * 0.09, size: Math.min(1, 235 / this.stamp(sign, 34, { sign: true }).width) });
  }

  dancers(c, t, on, power) {
    const l = this.level, n = HENS[l], come = back(on / 0.7), room = l >= 5 ? 250 : 200, front = l >= 7 ? 6 : Math.min(n, 7), rest = n - front, energy = Math.max(0.35, Math.min(1.3, power));
    for (let i = 0; i < rest; i += 1) this.dance(c, t, i + 3, room + 60 + (i + 0.5) * (W - 2 * room - 120) / rest, 985 + (i % 2) * 26 + mix(400, 0, come), 1.35, energy);
    for (let i = 0; i < front; i += 1) {
      let x = room + (i + 0.5) * (W - 2 * room) / front; if (l >= 7) x = i < 3 ? 320 + i * 185 : W - 320 - (5 - i) * 185;   // the middle belongs to the DJ
      this.dance(c, t, i, x, FLOOR + mix(420, 0, come), l >= 7 ? 1.85 : 2.1, energy, this.givers[i % this.givers.length].name);
    }
  }

  dj(c, t, on, pulse) {
    const y = mix(H + 420, 1072, back((on - 0.2) / 0.6)), x = W / 2; hen(c, x, y - 92 - pulse * 14, { size: 2.3, dir: Math.floor(t / BAR) % 2 ? -1 : 1, color: "#fff6e5", tilt: Math.sin(t * Math.PI / BEAT) * 0.12, open: pulse, flap: t * 14, shades: true });
    c.fillStyle = "#17141f"; c.strokeStyle = COLORS[this.level]; c.lineWidth = 6; c.fillRect(x - 210, y - 120, 420, 130); c.strokeRect(x - 210, y - 120, 420, 130);
    for (const side of [-1, 1]) { c.save(); c.translate(x + side * 142, y - 62); c.rotate(t * 4); c.fillStyle = "#322c44"; c.beginPath(); c.arc(0, 0, 44, 0, 7); c.fill(); c.fillStyle = COLORS[this.level]; c.beginPath(); c.arc(0, 0, 13, 0, 7); c.fill(); c.fillRect(20, -3, 22, 6); c.restore(); }
    for (let i = 0; i < 7; i += 1) { const h = 14 + 62 * Math.abs(Math.sin(t * (5 + i) + i)) * (0.4 + 0.6 * pulse); c.fillStyle = rainbow(i * 45); c.fillRect(x - 66 + i * 19, y - 24 - h, 14, h); }
  }

  giant(c, t, b) {   // stage 10: two chickens as big as the picture dance behind everything
    const come = back((b - PHASE.second) * BAR / 0.8), all = b >= PHASE.all, beat = t / BEAT; if (come <= 0) return;
    for (const side of [-1, 1]) hen(c, W / 2 + side * (530 + Math.sin(beat * Math.PI / 2) * 30), H + 40 + mix(1000, 0, come) - Math.abs(Math.sin(beat * Math.PI)) * 70, { size: all ? 11 : 9, dir: -side, color: all ? rainbow(t * 60 + side * 90, 72) : side < 0 ? "#fff6e5" : "#c9743a", tilt: Math.sin(beat * Math.PI) * 0.09, open: Math.abs(Math.sin(beat * Math.PI)), shades: true });
  }

  spot(c, t) {
    c.save(); for (const side of [-1, 1]) { const x = W / 2 + side * 700, g = c.createLinearGradient(x, -20, W / 2, 700); g.addColorStop(0, "rgba(255,244,200,0.42)"); g.addColorStop(1, "rgba(255,244,200,0.05)"); c.fillStyle = g; const sway = Math.sin(t * 1.3 + side) * 60; c.beginPath(); c.moveTo(x - 24, -20); c.lineTo(x + 24, -20); c.lineTo(W / 2 + 520 + sway, 780); c.lineTo(W / 2 - 520 + sway, 780); c.closePath(); c.fill(); } c.restore();
  }

  // ---- In front of everything ----

  paper(c, t, power) {   // confetti: shot from below when it bangs, from 6 on it also falls all the time
    const l = this.level, w = 13 + l * 0.6;
    for (const at of this.hits()) {
      const age = t - at; if (age < 0 || age > 3.2) continue;
      for (let i = 0; i < (24 + l * 13) * this.few; i += 1) {
        const side = i % 2 ? 1 : -1, v = 0.45 + dice(i * 3) * 0.75, x = W / 2 + side * (W / 2 + 20) - side * (1 - Math.exp(-age * 1.7)) * v * 1150, y = H - (1 - Math.exp(-age * 2)) * (500 + dice(i * 5) * 850) + age * age * 105;
        this.piece(c, x, y, age * (4 + dice(i) * 6) + i, w, i, 1 - part(age, 2.4, 3.2));
      }
    }
    if (l >= 6 && power > 0.7) for (let i = 0; i < (l - 4) * 11 * this.few; i += 1) { const v = 220 + dice(i * 3) * 260, y = ((dice(i * 7) * 1300 + (t - this.drop) * v) % 1300) - 110; this.piece(c, dice(i * 13) * W + Math.sin(t * 2 + i) * 40, y, t * 5 + i, w, i, part(t - this.drop, 0, 1)); }
  }

  piece(c, x, y, spin, w, i, alpha) { if (alpha <= 0) return; c.save(); c.globalAlpha *= alpha; c.translate(x, y); c.rotate(spin * 0.4); c.scale(1, Math.cos(spin)); c.fillStyle = PAPER[i % PAPER.length]; c.fillRect(-w / 2, -w * 0.8, w, w * 1.6); c.restore(); }

  waves(c, t) {
    for (const at of this.hits()) { const k = (t - at) / 0.75; if (k < 0 || k >= 1) continue; c.save(); c.globalAlpha *= 1 - k; c.strokeStyle = COLORS[this.level]; c.lineWidth = 44 * (1 - k); c.beginPath(); c.arc(W / 2, 470, 140 + k * 1200, 0, 7); c.stroke(); c.restore(); }
  }

  ticker(c, t) {
    const words = this.givers.map((g) => `${this.iconOf(g.what)} ${g.name}: ${g.what}`), parts = words.map((s) => this.stamp(s, 36)), long = parts.reduce((n, p) => n + p.width + 50, 0);
    c.fillStyle = "rgba(12,8,20,0.88)"; c.fillRect(-60, -40, W + 120, 104); c.fillStyle = COLORS[this.level]; c.fillRect(-60, 62, W + 120, 5);
    let x = -((t * 260) % long) - 80, i = 0; while (x < W + 60) { const p = parts[i % parts.length]; if (x + p.width > -60) c.drawImage(p, x, 3); x += p.width + 50; i += 1; }
  }

  glitch(c, t, power) {   // strips of the picture slip sideways, for a moment on the first beat of a bar
    const age = (t - this.drop) % (this.level === 10 && power > 1.2 ? BAR / 2 : BAR); if (power < 0.7 || age > 0.17) return;
    const n = Math.floor(t * 18); c.save(); c.setTransform(1, 0, 0, 1, 0, 0); for (let i = 0; i < 6; i += 1) { const y = Math.floor(dice(n + i * 7) * 1000), h = 24 + Math.floor(dice(n + i * 3) * 56); c.drawImage(c.canvas, 0, y, W, h, (dice(n + i * 5) - 0.5) * 170, y, W, h); } c.restore();
  }

  // ---- After stage 10 ----

  thanks(c, t) {   // the music is gone at once, 4 bars
    const end = (BARS[10] - PHASE.quiet) * BAR, out = 1 - part(t, end - 0.7, end), medals = ["🥇", "🥈", "🥉"]; c.save(); c.globalAlpha = out;
    c.fillStyle = "rgba(10,7,18,0.93)"; c.fillRect(0, 0, W, H);
    text(c, t < BEAT ? "…" : "PUH.", W / 2, 150, 150, { font: IMPACT, weight: 400, color: "#ffd93b", edge: EDGE });
    if (t > BEAT) text(c, "DANKE AN EUCH ALLE 💜", W / 2, 290, 76 * back((t - BEAT) / 0.4), { font: IMPACT, weight: 400, edge: EDGE });
    this.givers.slice(0, 3).forEach((g, i) => {
      const k = back((t - 0.9 - i * 0.3) / 0.4); if (t < 0.9 + i * 0.3) return; c.save(); c.translate(W / 2, 420 + i * 122); c.scale(k, k); c.fillStyle = ["#c79210", "#7f8894", "#96562a"][i]; c.beginPath(); if (c.roundRect) c.roundRect(-660, -50, 1320, 100, 26); else c.rect(-660, -50, 1320, 100); c.fill();
      text(c, medals[i], -600, 3, 54, { edge: null }); text(c, g.name, -545, 3, 54, { align: "left", edge: EDGE, most: 540 }); text(c, g.what, 630, 3, 42, { align: "right", edge: EDGE, most: 600 }); c.restore();
    });
    if (this.givers.length > 3 && t > 1.9) text(c, `und ${this.givers.slice(3, 11).map((g) => g.name).join(", ")}`, W / 2, 790, 40, { edge: EDGE, color: "#d9cff5", most: 1600 });
    for (let i = 0; i < 9; i += 1) hen(c, 200 + i * 190, FLOOR - (i % 3 === 1 ? 26 : 0), { size: 1.7, dir: i % 2 ? -1 : 1, color: FEATHERS[i % FEATHERS.length], tilt: i % 3 === 1 ? 1.45 : Math.sin(t * 2 + i) * 0.05, sweat: t + i * 0.3, open: Math.abs(Math.sin(t * 4 + i)) * 0.5, shades: i === 4 });
    bubble(c, "Ich kann nicht mehr.", 580, 900, clamp(part(t, 1.6, 1.8) - part(t, 3.8, 4))); bubble(c, "Nochmal!!", 1340, 900, clamp(part(t, 3.6, 3.8) - part(t, 5.9, 6.1))); c.restore();
  }
}

function mixRed(k) { return `hsl(${mix(50, 0, k)},100%,58%)`; }
