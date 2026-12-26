// The pictures of the chaos on stream (backend/app/twitch_bot_chaos.py): chickens steal the facecam, a fake crash,
// the red button that nobody may press, and the end of the world. Every scene only depends on t, the seconds since it began.
export const W = 1920, H = 1080;
const FLOOR = 1066, TAU = Math.PI * 2;   // FLOOR and the height of the chickens as in twitch_bot_chaos.py
const FONT = "Inter, 'Segoe UI', system-ui, sans-serif";
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const soft = (x) => { const k = clamp(x); return k * k * (3 - 2 * k); };
const part = (t, from, to) => soft((t - from) / (to - from));
const mix = (a, b, k) => a + (b - a) * k;
const dice = (n) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };   // always the same "random" numbers

function text(c, words, x, y, size, { color = "#fff", edge = "#1b1729", weight = 900, align = "center", font = FONT, most = 0 } = {}) {
  c.font = `${weight} ${size}px ${font}`;
  const wide = c.measureText(words).width;
  c.save(); c.translate(x, y); if (most && wide > most) c.scale(most / wide, most / wide);
  c.textAlign = align; c.textBaseline = "middle"; c.lineJoin = "round";
  if (edge) { c.lineWidth = size * 0.2; c.strokeStyle = edge; c.strokeText(words, 0, 0); }
  c.fillStyle = color; c.fillText(words, 0, 0); c.restore();
}

/** below: the bubble hangs under the point instead, for chickens at the upper edge. */
function bubble(c, words, x, y, k = 1, below = false) {
  if (k <= 0) return;
  c.save(); c.translate(x, y); c.scale(k, k); c.font = `800 34px ${FONT}`;
  const w = c.measureText(words).width + 44;
  c.translate(clamp(x, w / 2 + 10, W - w / 2 - 10) - x, 0);
  c.fillStyle = "#fff"; c.strokeStyle = "#1b1729"; c.lineWidth = 5; c.lineJoin = "round";
  c.save(); if (below) c.scale(1, -1);
  c.beginPath(); c.moveTo(-12, -4); c.lineTo(0, 20); c.lineTo(16, -4); c.closePath(); c.stroke(); c.fill();
  c.beginPath(); c.roundRect ? c.roundRect(-w / 2, -58, w, 56, 20) : c.rect(-w / 2, -58, w, 56); c.stroke(); c.fill();
  c.fillStyle = "#fff"; c.fillRect(-9, -8, 20, 8); c.restore();
  c.fillStyle = "#1b1729"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(words, 0, below ? 29 : -29); c.restore();
}

/** The chicken of flock.js (drawBird), here on its own; its feet stand at (x, y). */
export function hen(c, x, y, { size = 1.5, dir = 1, color = "#fff6e5", step = null, flap = 0, tilt = 0, open = 0, look = 0, mask = false, helmet = false, sweat = 0 } = {}) {
  c.save(); c.translate(x, y); c.scale(size * dir, size); c.rotate(tilt);
  c.lineCap = c.lineJoin = "round"; c.lineWidth = 3.5; c.strokeStyle = "#e08a1e";
  const swing = step === null ? 0 : Math.sin(step);
  for (const side of [-1, 1]) { const foot = side * 6 + swing * side * 10; c.beginPath(); c.moveTo(side * 5, -16); c.lineTo(foot, 0); c.lineTo(foot + 8, 0); c.stroke(); }
  c.strokeStyle = "rgba(40,22,10,0.9)"; c.lineWidth = 2.5; c.fillStyle = color;
  c.beginPath(); c.moveTo(-18, -38); c.quadraticCurveTo(-42, -62, -38, -34); c.quadraticCurveTo(-34, -12, -4, -13); c.quadraticCurveTo(26, -13, 27, -38);
  c.lineTo(30, -60); c.arc(19, -60, 11, 0, Math.PI, true); c.quadraticCurveTo(6, -40, -18, -38); c.closePath(); c.fill(); c.stroke();
  c.save(); c.translate(-4, -32); c.rotate(flap ? -0.9 + Math.sin(flap) * 0.9 : 0.1);
  c.fillStyle = flap ? color : "rgba(0,0,0,0.15)"; c.beginPath(); c.ellipse(flap ? -14 : -3, 0, flap ? 26 : 15, 10, 0, 0, 7); c.fill(); if (flap) c.stroke(); c.restore();
  c.fillStyle = "#e23b3b";
  if (!helmet) { c.beginPath(); c.arc(13, -72, 4.5, 0, 7); c.arc(19, -74, 5, 0, 7); c.arc(25, -71, 4, 0, 7); c.fill(); }
  c.beginPath(); c.ellipse(30, -51, 3, 5, 0, 0, 7); c.fill();
  c.fillStyle = "#f5a623"; c.strokeStyle = "#8a5a00"; c.lineWidth = 1.2;
  for (const way of [-1, 1]) { c.save(); c.translate(28, -59.5); c.rotate(way * open * 0.6); c.beginPath(); c.moveTo(0, way * 5); c.lineTo(14, way * 0.4); c.lineTo(0, 0); c.closePath(); c.fill(); c.stroke(); c.restore(); }
  if (mask) { c.fillStyle = "#17171c"; c.beginPath(); c.ellipse(21, -62, 11, 5.5, 0, 0, 7); c.fill(); c.beginPath(); c.moveTo(11, -63); c.lineTo(-2, -70); c.lineTo(0, -60); c.closePath(); c.fill(); }
  c.fillStyle = "#fff"; c.beginPath(); c.arc(23, -62, 4.2, 0, 7); c.fill();
  c.fillStyle = "#1c1410"; c.beginPath(); c.arc(24 + look, -62, 2.4, 0, 7); c.fill();
  if (helmet) { c.fillStyle = "#ffc62e"; c.strokeStyle = "#8a5a00"; c.lineWidth = 2; c.beginPath(); c.arc(19, -69, 12, Math.PI, 0); c.lineTo(37, -69); c.lineTo(37, -66); c.lineTo(7, -66); c.closePath(); c.fill(); c.stroke(); }
  if (sweat) { c.fillStyle = "#7cc8ff"; for (let i = 0; i < 3; i += 1) { const k = (sweat + i / 3) % 1; c.globalAlpha = 1 - k; c.beginPath(); c.arc(8 - k * 22, -72 - i * 5 - k * 8, 3, 0, 7); c.fill(); } }
  c.restore();
}

function feathers(c, t, x, y, n = 14, seed = 1) {   // burst at t = 0
  if (t < 0 || t > 2.2) return;
  for (let i = 0; i < n; i += 1) {
    const a = dice(i + seed) * TAU, v = 90 + dice(i * 3 + seed) * 300, slow = 1 - Math.exp(-t * 3);
    c.save(); c.globalAlpha = clamp(2.2 - t); c.translate(x + Math.cos(a) * v * slow + Math.sin(t * 5 + i) * 14, y + Math.sin(a) * v * 0.7 * slow + t * t * 60); c.rotate(a + t * 3);
    c.fillStyle = ["#fff6e5", "#f2c14e", "#c9743a", "#ffffff"][i % 4]; c.beginPath(); c.ellipse(0, 0, 15, 5, 0, 0, 7); c.fill(); c.restore();
  }
}

// ---- Chickens steal the facecam. The camera itself is moved by the program, "way" is the same path. ----

const GANG = [{ color: "#fff6e5", from: -1 }, { color: "#c9743a", from: -1 }, { color: "#f2c14e", from: 1 }, { color: "#e8e8ee", from: 1 }];

export class Theft {
  constructor({ way, rate, home }) { this.way = way; this.rate = rate; this.home = home; }

  /** Middle, size and angle of the camera in pixels. */
  cam(t) {
    const n = clamp(t * this.rate, 0, this.way.length - 1), i = Math.min(Math.floor(n), this.way.length - 2), k = n - i, [a, b] = [this.way[i], this.way[i + 1]];
    return { x: mix(a[0], b[0], k) * W, y: mix(a[1], b[1], k) * H, a: (mix(a[2], b[2], k) * Math.PI) / 180, w: this.home[2] * W * mix(a[3], b[3], k), h: this.home[3] * H * mix(a[3], b[3], k) };
  }

  static cues = [[0.2, "cluck"], [0.9, "cluck"], [2, "creak"], [2.9, "creak"], [3.4, "pop"], [4.15, "splat"], [4.4, "cluck"], [5.5, "cluck"], [6.6, "cluck"], [7.9, "cluck"], [8.5, "boo"], [9.2, "cluck"], [9.8, "boo"],
    [10.8, "throw"], [11.2, "boom"], [11.25, "glass"], [12.2, "sad"], [13.8, "jump"], [16.8, "peck"], [17.4, "peck"], [18, "peck"], [18.2, "star"]];

  draw(c, t) {
    const m = this.cam(t), size = 1.5, spread = Math.max(m.w * 0.27, 74);
    const point = (x, y) => [m.x + x * Math.cos(m.a) - y * Math.sin(m.a), m.y + x * Math.sin(m.a) + y * Math.cos(m.a)];
    const corner = (i, how) => { const side = i < 2 ? -1 : 1, low = i % 2; const [x, y] = point(side * (m.w / 2 + 26), (low ? 1 : -1) * m.h * 0.3 + 46); return [clamp(x, 62, W - 62) + (how ? Math.sin(t * 30 + i) * 6 : 0), y + Math.sin(t * 11 + i * 2) * 5]; };
    const under = (i) => [m.x + (i - 1.5) * spread, FLOOR];
    GANG.forEach((one, i) => {
      let x, y, look = { dir: i < 2 ? 1 : -1, step: null, flap: 0, tilt: 0 };
      const wild = part(t, 7.8, 10.5);
      if (t < 2) {   // sneak in, then up to the camera
        const [cx, cy] = corner(i), k = part(t, 0.15 + i * 0.12, 1.9), up = soft((k - 0.25) / 0.75);
        x = mix(one.from < 0 ? -140 - i * 60 : W + 140 + (3 - i) * 60, cx, k); y = mix(FLOOR, cy, up);
        look.dir = Math.sign(cx - x) || look.dir; look.step = t * 22; if (up > 0.02) look.flap = t * 42;
      } else if (t < 3.4) { [x, y] = corner(i, true); look.flap = t * 55; look.tilt = -0.3; look.sweat = t; } else if (t < 4.2) {
        const k = part(t, 3.4, 4), [ax, ay] = corner(i), [bx, by] = under(i); x = mix(ax, bx, k); y = Math.max(mix(ay, by, k), Math.min(by, ay)); look.flap = t * 50;
      } else if (t < 10.8) {
        [x, y] = under(i); const go = this.cam(t + 0.05).x - this.cam(t - 0.05).x;
        look.step = t * 26 + i; look.sweat = t + i * 0.2;
        look.dir = wild > 0.1 ? (i < 2 ? -1 : 1) : Math.sign(go) || 1; look.tilt = wild * (i < 2 ? -0.18 : -0.18); look.open = wild * Math.abs(Math.sin(t * 9 + i * 2));
      } else if (t < 13.8) {   // jump aside, and then nobody did it
        const k = part(t, 10.8, 11.3), side = i < 2 ? -1 : 1, [ux] = under(i);
        x = mix(ux, m.x + side * (m.w / 2 + 110 + (i % 3 ? 0 : 130)), k); y = FLOOR - Math.sin(k * Math.PI) * 130;
        look.dir = t < 12.3 ? -side : side; look.look = t > 12.3 ? Math.sin(t * 6) * 1.8 : 0; if (k < 1) look.flap = t * 45;
      } else if (t < 16.2) {
        const k = part(t, 13.8, 14.3), [cx, cy] = corner(i); x = mix(m.x + (i < 2 ? -1 : 1) * (m.w / 2 + 110), cx, k); y = mix(FLOOR, cy, k); look.flap = t * 50; look.sweat = t;
      } else if (i === 3 && t < 18.7) {   // the one with an eye for it
        const [cx, cy] = corner(3), hit = [16.8, 17.4, 18].some((at) => t > at - 0.12 && t < at + 0.1); x = cx + (hit ? -6 : 34); y = cy; look.flap = t * 40; look.tilt = hit ? 0.35 : 0;
      } else {   // and away
        const from = i === 3 ? 18.7 : 16.2 + i * 0.08, k = clamp((t - from) / 1.4), side = i < 2 ? -1 : 1, [cx, cy] = corner(i);
        x = cx + side * k * k * 1500 * 1.3; y = cy - Math.sin(k * 3) * 60 + k * 160; look.flap = t * 48; look.dir = side;
      }
      if (x > -200 && x < W + 200) hen(c, x, y, { size, mask: true, color: one.color, ...look });
    });
    feathers(c, t - 3.4, m.x, m.y, 16, 3); feathers(c, t - 11.2, m.x, FLOOR - 60, 26, 9);
    if (t > 11.18 && t < 11.9) {   // dust
      const k = (t - 11.18) / 0.72; c.save(); c.globalAlpha = 0.5 * (1 - k); c.fillStyle = "#d8cbb0"; for (let i = 0; i < 12; i += 1) { c.beginPath(); c.arc(m.x + (i - 5.5) * (m.w / 11) * (1 + k * 0.6), FLOOR - 10 - dice(i) * 40 * k, 24 + 40 * k, 0, 7); c.fill(); } c.restore();
    }
    const say = (words, i, from, to) => {
      if (t < from || t > to) return;
      const k = Math.min(part(t, from, from + 0.18), 1 - part(t, to - 0.15, to));
      const [x, y] = t < 4 || t > 13.8 ? corner(i) : t > 10.8 ? [m.x + (i < 2 ? -1 : 1) * (m.w / 2 + 110 + (i % 3 ? 0 : 130)), FLOOR] : [under(i)[0], m.y - m.h / 2 + 70];
      const below = y < 230; bubble(c, words, x, below ? y + 30 : y - 150, k, below);
    };
    say("Psst!", 0, 0.9, 1.9); say("Hau … ruck!", 2, 2.2, 3.4); say("Schnell weg!", 1, 4.6, 6.2);
    say("Hier lang!", 0, 7.8, 8.8); say("Nein, DA lang!", 3, 8.5, 9.6); say("MEINS!", 0, 9.4, 10.2); say("NEIN, MEINS!", 3, 9.9, 10.8);
    say("Ups.", 1, 11.9, 13); say("Das war schon so.", 2, 12.7, 13.8); say("Hmm …", 3, 16.1, 16.75); say("Passt!", 3, 18.1, 19);
  }
}
Theft.prototype.length = 20;

// ---- A fake crash; a chicken lives behind it. ----

const HOLE = { x: 1390, y: 610 };
const PECKS = [6, 6.6, 7.1, 7.5, 7.85, 8.15, 8.4];
export class Crash {
  constructor() {
    this.sheet = null;
    this.shards = [];   // triangles between rings around the hole
    const rings = [0, 190, 430, 800, 1700], parts = 14, spot = (r, i) => { const n = i % parts, a = (n / parts) * TAU + (dice(n + r * 50) - 0.5) * 0.3, d = rings[r] * (0.85 + dice(n * 7 + r) * 0.3); return [HOLE.x + Math.cos(a) * d, HOLE.y + Math.sin(a) * d]; };
    for (let r = 1; r < rings.length - 1; r += 1) for (let i = 0; i < parts; i += 1) for (const three of [[spot(r, i), spot(r, i + 1), spot(r + 1, i)], [spot(r, i + 1), spot(r + 1, i + 1), spot(r + 1, i)]]) this.shards.push({ three, mid: [0, 1].map((k) => (three[0][k] + three[1][k] + three[2][k]) / 3), n: this.shards.length, ring: r });
  }

  static cues = [[0, "glitch"], [0.5, "honk"], [4.9, "peck"], [5.2, "peck"], ...PECKS.map((at) => [at, "peck"]), [8.4, "glass"], [9, "cluck"], [9.9, "cluck"], [11.2, "cluck"], [12, "glass"], [12.05, "boom"], [13, "star"]];

  screen(c, t) {
    c.fillStyle = "#0a5fc4"; c.fillRect(0, 0, W, H);
    const left = { align: "left", edge: null, weight: 400 };
    text(c, t < 9 ? ":(" : ":O", 190, 220, 210, left);
    text(c, "Marelle.exe funktioniert nicht mehr.", 190, 420, 62, { ...left, weight: 600 });
    text(c, "Der Stream hat ein Problem und braucht dringend Kaffee.", 190, 510, 38, left);
    text(c, "Wir sammeln noch schnell ein paar Körner, dann geht es weiter.", 190, 562, 38, left);
    const done = t < 4.6 ? Math.floor(mix(0, 87, part(t, 0.7, 4.4))) : t < 9 ? 87 : Math.min(100, 87 + Math.floor((t - 9) * 5));
    text(c, `${done} % gegackert`, 190, 670, 46, { ...left, weight: 600 });
    text(c, "Fehlercode:", 190, 800, 28, left);
    text(c, t < 4.8 ? "KAFFEE_LEVEL_ZU_NIEDRIG" : t < 8.4 ? "UNBEKANNTES_KLOPFEN" : "HUHN_IM_SYSTEM", 190, 842, 34, { ...left, weight: 700, font: "Consolas, 'Courier New', monospace" });
  }

  draw(c, t) {
    if (t < 0.5) {   // the picture tears first
      for (let i = 0; i < 26; i += 1) { const n = i + Math.floor(t * 10) * 31; c.fillStyle = ["#0a5fc4", "#000", "#ff2f6d", "#19e3ff"][Math.floor(dice(n) * 4)]; c.globalAlpha = 0.75; c.fillRect(dice(n + 1) * W - 200, dice(n + 2) * H, 200 + dice(n + 3) * 900, 6 + dice(n + 4) * 60); }
      c.globalAlpha = 1; return;
    }
    const hits = PECKS.filter((at) => t >= at).length, last = PECKS[hits - 1] ?? -9, shake = t - last < 0.12 ? 9 : 0, broken = t >= 8.4, falls = t - 12;
    if (!this.sheet) { this.sheet = document.createElement("canvas"); this.sheet.width = W; this.sheet.height = H; }
    const s = this.sheet.getContext("2d");
    s.setTransform(1, 0, 0, 1, 0, 0); s.globalCompositeOperation = "source-over"; this.screen(s, t);
    s.strokeStyle = "rgba(255,255,255,0.85)"; s.lineCap = "round";   // cracks
    const far = hits * 26 + part(t, 10.6, 12) * 1500;
    for (let i = 0; i < 14 && hits; i += 1) {
      const a = (i / 14) * TAU + (dice(i + 50) - 0.5) * 0.3; let x = HOLE.x, y = HOLE.y; s.lineWidth = i % 3 ? 3 : 5; s.beginPath(); s.moveTo(x, y);
      for (let d = 1; d <= 6; d += 1) { const b = a + (dice(i * 9 + d) - 0.5) * 0.5, l = (far * (0.6 + dice(i) * 0.7)) / 6; x += Math.cos(b) * l; y += Math.sin(b) * l; s.lineTo(x, y); } s.stroke();
    }
    const grown = broken ? 175 : hits ? 8 + hits * hits * 1.5 : 0;
    const edge = (g, k) => { g.beginPath(); for (let i = 0; i < 18; i += 1) { const a = (i / 18) * TAU, r = grown * k * (i % 2 ? 0.8 : 1.05 + dice(i) * 0.12); g.lineTo(HOLE.x + Math.cos(a) * r, HOLE.y + Math.sin(a) * r); } g.closePath(); };
    if (grown) { edge(s, 1.06); s.fillStyle = "#cfe6ff"; s.fill(); s.globalCompositeOperation = "destination-out"; edge(s, 1); s.fill(); s.globalCompositeOperation = "source-over"; }
    c.save(); if (shake) c.translate((dice(t * 90) - 0.5) * shake * 2, (dice(t * 70) - 0.5) * shake * 2);
    if (falls < 0) c.drawImage(this.sheet, 0, 0);
    else for (const p of this.shards) {   // it breaks from the hole outwards
      const k = falls - (Math.hypot(p.mid[0] - HOLE.x, p.mid[1] - HOLE.y) / 1700) * 0.7;
      const go = Math.max(0, k), y = 0.5 * 2600 * go * go; if (p.mid[1] + y > H + 700) continue;
      c.save(); c.translate(p.mid[0] + (dice(p.n) - 0.5) * 260 * go, p.mid[1] + y); c.rotate((dice(p.n + 9) - 0.5) * 5 * go); c.scale(1, Math.max(0.1, Math.cos(go * 5 * dice(p.n + 3)))); c.translate(-p.mid[0], -p.mid[1]);
      c.beginPath(); p.three.forEach(([x, z]) => c.lineTo(x, z)); c.closePath(); c.clip(); c.drawImage(this.sheet, 0, 0); c.strokeStyle = "rgba(255,255,255,0.8)"; c.lineWidth = 4; c.stroke(); c.restore();
    }
    c.restore();
    // the beak, then the whole head through the hole, then all of it
    if (!broken && hits && t - last < 0.16) { c.save(); c.translate(HOLE.x, HOLE.y); c.fillStyle = "#f5a623"; c.strokeStyle = "#8a5a00"; c.lineWidth = 4; const l = 40 + hits * 8; c.beginPath(); c.moveTo(-l / 2, -14); c.lineTo(l, 10); c.lineTo(-l / 2, 20); c.closePath(); c.fill(); c.stroke(); c.restore(); }
    if (broken) {
      const size = 3.6, out = part(t, 8.4, 8.9), bob = Math.sin(t * 7) * 5;
      if (falls < 0) {
        c.save(); edge(c, 1); c.rect(HOLE.x - 60, HOLE.y - 330, 420, 400); c.clip();   // it leans out over the edge, its feet stay behind
        hen(c, HOLE.x - 40, HOLE.y + 190 + (1 - out) * 180 + bob, { size, dir: t > 10 && t < 10.9 ? -1 : 1, helmet: true, look: Math.sin(t * 4) * 1.6, open: t % 1.1 < 0.25 ? 0.8 : 0 }); c.restore();
        if (t > 9) bubble(c, t < 10.6 ? "Gack? Ist da jemand?" : "Hab's repariert!", HOLE.x + 30, HOLE.y - 170, part(t, 9, 9.2));
      } else if (falls < 3.6) {   // the floor is gone: it notices, falls and runs off
        const drop = clamp((falls - 0.5) / 0.75), y = mix(HOLE.y + 190, FLOOR, drop * drop), run = Math.max(0, falls - 1.7);
        hen(c, HOLE.x - 40 + run * run * 420, y, { size: mix(size, 2.6, drop), helmet: true, flap: drop < 1 ? t * 60 : 0, step: run ? t * 30 : null, open: drop < 1 ? 1 : 0, look: falls < 0.5 ? 0 : 1.5 });
        feathers(c, falls - 1.25, HOLE.x - 40, FLOOR - 40, 22, 5);
        if (falls < 0.5) text(c, "!", HOLE.x + 40, HOLE.y - 140, 130, { color: "#ffe25f" });
        else if (falls > 1.3 && falls < 2.6) bubble(c, "Nix passiert!", HOLE.x + 20 + run * run * 420, FLOOR - 240);
      }
    }
  }
}
Crash.prototype.length = 16;

// ---- The red button. ----

/** down: how far it is pressed, 0 to 1. The middle of its foot stands at (x, y). */
function button(c, x, y, k, down, t) {
  c.save(); c.translate(x, y); c.scale(k, k);
  const glow = c.createRadialGradient(0, -90, 40, 0, -90, 420); glow.addColorStop(0, `rgba(255,40,40,${0.32 + 0.16 * Math.sin(t * 5)})`); glow.addColorStop(1, "rgba(255,40,40,0)"); c.fillStyle = glow; c.fillRect(-430, -510, 860, 840);
  c.save(); c.beginPath(); c.rect(-290, 0, 580, 96); c.fillStyle = "#ffc62e"; c.fill(); c.clip(); c.fillStyle = "#17171c"; for (let i = -7; i < 8; i += 1) { c.beginPath(); c.moveTo(i * 80, 96); c.lineTo(i * 80 + 40, 96); c.lineTo(i * 80 + 100, 0); c.lineTo(i * 80 + 60, 0); c.closePath(); c.fill(); } c.restore();
  c.strokeStyle = "#17171c"; c.lineWidth = 10; c.lineJoin = "round"; c.strokeRect(-290, 0, 580, 96);
  c.fillStyle = "#8b8f9c"; c.beginPath(); c.ellipse(0, 0, 250, 62, 0, 0, 7); c.fill(); c.stroke();
  const high = mix(100, 26, down);
  c.fillStyle = "#9c0d12"; c.beginPath(); c.moveTo(-200, -8); c.lineTo(-200, -high); c.lineTo(200, -high); c.lineTo(200, -8); c.ellipse(0, -8, 200, 48, 0, 0, Math.PI); c.closePath(); c.fill(); c.stroke();
  const top = c.createLinearGradient(-200, -high - 70, 200, -high + 50); top.addColorStop(0, "#ff7466"); top.addColorStop(0.45, "#ee1c24"); top.addColorStop(1, "#bb0f16");
  c.fillStyle = top; c.beginPath(); c.moveTo(-200, -high); c.bezierCurveTo(-200, -high - 120, 200, -high - 120, 200, -high); c.ellipse(0, -high, 200, 48, 0, 0, Math.PI); c.closePath(); c.fill(); c.stroke();
  c.fillStyle = "rgba(255,255,255,0.5)"; c.beginPath(); c.ellipse(-90, -high - 58, 52, 15, -0.35, 0, 7); c.fill();
  c.restore();
}

export class Button {
  static cues = [[0.1, "siren"], [0.55, "boom"]];

  draw(c, t, over = 0) {   // big in the middle first, then out of the way
    const come = t < 0.55 ? (t / 0.55) ** 2 : 1, away = part(t, 5.2, 6.2), k = mix(1.25, 0.46, away), x = mix(W / 2, W - 260, away), y = mix(700, 500, away) - (1 - come) * 900 - over;
    const jolt = t > 0.55 && t < 0.9 ? Math.sin(t * 90) * 12 * (0.9 - t) / 0.35 : 0;
    button(c, x + jolt, y, k, 0, t);
    const wave = 1 + Math.sin(t * 5) * 0.03;
    c.save(); c.translate(x, y); c.scale(k * wave, k * wave);
    text(c, "NICHT DRÜCKEN!", 0, -285, 104, { color: "#fff", edge: "#b30d14", most: 1000 });
    text(c, away < 0.5 ? "Schreibt auf gar keinen Fall !drücken in den Chat" : "!drücken", 0, 160, away < 0.5 ? 46 : 84, { color: "#ffe25f" });
    c.restore();
  }
}
Button.prototype.length = 60;

export class Brave extends Button {   // nobody pressed it
  static cues = [[0.2, "applause"], [2.6, "throw"]];

  draw(c, t) {
    super.draw(c, 99 + t, part(t, 2.6, 3.8) * 1000);
    if (t < 3) bubble(c, "Wow. Echt niemand? Brav!", W - 290, 270, part(t, 0.1, 0.3));
  }
}
Brave.prototype.length = 4;

export class Pressed {
  constructor({ name, text: fate }) { this.name = name; this.fate = fate; }

  static cues = [[0.45, "boom"], [0.5, "beep-long"], [1.1, "siren"], [3.2, "glass"], [3.25, "boom"]];

  draw(c, t) {
    const down = part(t, 0.35, 0.45), out = 1 - part(t, 5.6, 6), jolt = t > 0.45 && t < 1 ? (1 - t) * 34 : 0;
    c.save(); c.globalAlpha = out;
    c.fillStyle = `rgba(20,4,8,${0.72 * part(t, 0, 0.3)})`; c.fillRect(0, 0, W, H);
    if (t > 0.45) { const g = c.createRadialGradient(W / 2, H / 2, 300, W / 2, H / 2, 1150), a = 0.35 + 0.2 * Math.sin(t * 6); g.addColorStop(0, "rgba(255,0,0,0)"); g.addColorStop(1, `rgba(255,0,0,${a})`); c.fillStyle = g; c.fillRect(0, 0, W, H); }
    c.translate((dice(t * 60) - 0.5) * jolt, (dice(t * 50) - 0.5) * jolt);
    button(c, W / 2, 850, 1, down, t);
    const high = down < 1 ? (1 - (t / 0.4) ** 2) * 700 : Math.abs(Math.sin(clamp((t - 0.5) / 0.4) * Math.PI)) * 50;   // a chicken jumps onto it
    hen(c, W / 2 - 10, 850 - mix(158, 84, down) - Math.max(0, high), { size: 2.3, flap: t < 0.4 ? t * 60 : 0, open: t > 0.45 && t < 1.2 ? 0.8 : 0, look: 0 });
    if (t > 0.6) {
      const k = 1 + (1 - part(t, 0.6, 0.85)) * 1.6;
      c.save(); c.translate(W / 2, 250); c.scale(k, k); c.globalAlpha = out * part(t, 0.6, 0.75);
      text(c, this.name, 0, -60, 170, { color: "#ffe25f", edge: "#b30d14", most: 1700 }); text(c, "HAT GEDRÜCKT!", 0, 90, 108, { edge: "#b30d14" }); c.restore();
    }
    if (t > 1.6 && t < 3.2) text(c, `Was passiert jetzt${".".repeat(1 + (Math.floor((t - 1.6) / 0.4) % 3))}`, W / 2, 500, 64);
    if (t > 3.2) { const k = 1 + (1 - part(t, 3.2, 3.4)) * 1.2; c.save(); c.translate(W / 2, 500); c.rotate(-0.04); c.scale(k, k); text(c, this.fate, 0, 0, 120, { color: "#fff", edge: "#6a1fd0", most: 1600 }); c.restore(); }
    c.restore();
  }
}
Pressed.prototype.length = 6;

// ---- The end of the world, for a moment. ----

const HIT = 6.2;
export class End {
  static cues = [[0.1, "siren"], [2.6, "swell-short"], [3.6, "flame"], [5, "flame"], [HIT, "nuke"], [9.2, "peck"], [9.6, "peck"], [10.1, "cluck"], [10.5, "cheer"]];

  draw(c, t) {
    const dark = part(t, 0, 2.5), out = 1 - part(t, 12.2, 13), black = t > HIT;
    const cx = W * 0.5, gy = 1000;
    if (!black) {
      const near = clamp(t / HIT), shake = near ** 3 * 26;
      c.save(); c.translate((dice(t * 47) - 0.5) * shake, (dice(t * 53) - 0.5) * shake);
      const sky = c.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, `rgba(60,0,8,${0.88 * dark})`); sky.addColorStop(0.7, `rgba(200,50,0,${0.6 * dark})`); sky.addColorStop(1, `rgba(255,150,20,${0.7 * dark})`);
      c.fillStyle = sky; c.fillRect(-40, -40, W + 80, H + 80);
      for (let i = 0; i < 9; i += 1) {   // small ones first
        const at = 1.4 + i * 0.5, k = (t - at) / 0.9; if (k < 0 || k > 1) continue;
        const x = 200 + dice(i) * 1700 - k * 260, y = -60 + k * (H + 60); c.strokeStyle = "rgba(255,190,80,0.8)"; c.lineWidth = 14; c.lineCap = "round"; c.beginPath(); c.moveTo(x + 90, y - 330); c.lineTo(x, y); c.stroke(); c.fillStyle = "#3b1f16"; c.beginPath(); c.arc(x, y, 20, 0, 7); c.fill();
      }
      const k = clamp((t - 1.6) / (HIT - 1.6)) ** 2.4, r = mix(14, 560, k), x = mix(1660, cx, k), y = mix(90, gy - 260, k);
      if (t > 1.6) {
        for (let i = 9; i > 0; i -= 1) { c.globalAlpha = 0.16; c.fillStyle = i > 5 ? "#ff5a00" : "#ffd23e"; c.beginPath(); c.arc(x + i * r * 0.17, y - i * r * 0.2, r * (1.12 - i * 0.07) + Math.sin(t * 40 + i) * r * 0.05, 0, 7); c.fill(); } c.globalAlpha = 1;
        const rock = c.createRadialGradient(x - r * 0.3, y + r * 0.35, r * 0.1, x, y, r); rock.addColorStop(0, "#ffb347"); rock.addColorStop(0.35, "#a33b12"); rock.addColorStop(1, "#2a130c"); c.fillStyle = rock; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
        c.fillStyle = "rgba(20,8,4,0.55)"; for (let i = 0; i < 7; i += 1) { const a = dice(i + 20) * TAU, d = dice(i + 30) * r * 0.7; c.beginPath(); c.ellipse(x + Math.cos(a) * d, y + Math.sin(a) * d, r * 0.15, r * 0.11, a, 0, 7); c.fill(); }
      }
      GANG.forEach((one, i) => { const run = ((t * (260 + i * 60) + i * 500) % (W + 300)) - 150, way = i % 2 ? -1 : 1; hen(c, way > 0 ? run : W - run, FLOOR, { size: 1.5, dir: way, color: one.color, step: t * 30, flap: t * 50, open: Math.abs(Math.sin(t * 12 + i)) }); });
      if (t < 5.4) text(c, "WELTUNTERGANG", W / 2, 330, 150, { color: Math.floor(t * 4) % 2 ? "#fff" : "#ffe25f", edge: "#7a0a00" });
      bubble(c, "AAAAAH!", 420, 880, part(t, 2.2, 2.4) - part(t, 4, 4.2)); bubble(c, "Mein Nest!", 1420, 880, part(t, 3.4, 3.6) - part(t, 5.4, 5.6));
      c.restore(); return;
    }
    const s = t - HIT; c.save(); c.globalAlpha = out;
    c.fillStyle = "#000"; c.fillRect(0, 0, W, H);
    if (s < 1.6) { c.globalAlpha = 1 - soft((s - 0.5) / 1.1); c.fillStyle = "#fff6dd"; c.fillRect(0, 0, W, H); c.globalAlpha = out; }
    if (t > 7.9 && t < 10.2) text(c, "Das war's dann wohl.", W / 2, 430, 64, { weight: 500, edge: null, color: `rgba(255,255,255,${part(t, 7.9, 8.5)})` });
    if (t > 9.1) {
      const up = part(t, 9.9, 10.2), poke = [9.2, 9.6].some((at) => t > at && t < at + 0.15) ? 16 : 0;
      c.save(); c.beginPath(); c.rect(0, 0, W, 900); c.clip(); hen(c, W / 2 - 40, 1140 - poke - up * 250, { size: 3, helmet: true, open: t > 10.1 && t % 0.6 < 0.3 ? 0.8 : 0 }); c.restore();
      c.fillStyle = "#4a3426"; c.beginPath(); c.ellipse(W / 2, 915, 270, 44, 0, 0, 7); c.fill();
      if (t > 10.2) text(c, "Spaß! 🐔", W / 2, 400, 170, { color: "#ffe25f", edge: "#7a0a00" });
    }
    c.restore();
  }
}
End.prototype.length = 13;

export const SCENES = { theft: Theft, crash: Crash, button: Button, brave: Brave, pressed: Pressed, end: End };
