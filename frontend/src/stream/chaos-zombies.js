// The zombie attack: the stream becomes a shooter, the chat shoots by typing the words over the zombies. The rules are in
// backend/app/twitch_bot_zombies.py; "game" comes anew with every poll (update), everything in between is worked out here.
import { H, W, clamp, dice, mix, part, soft, text } from "./chaos-base.js";

const START = 4.5, STOP = 64.5, LENGTH = 76.5, CX = W / 2, SKY = 400, TAU = Math.PI * 2, CRITICAL = 35, HOLD = 4, MAGAZINE = 12;
const HUD = "Consolas, 'Courier New', monospace", INK = "#0d130c";
// from so many kills on: name, colour, light, sound
const GUNS = [[0, "LASERPISTOLE", "#ff3b3b", "#ffd0c0", "laser"], [7, "DOPPELLASER", "#2dff8a", "#e0ffee", "laser2"], [16, "PLASMAWERFER", "#c04dff", "#f6e0ff", "plasma"], [28, "BLITZKANONE", "#35c8ff", "#ffffff", "bolt"]];
const SKIN = ["#8fb573", "#7aa889", "#a5b36a", "#86a0a8"], SHIRT = ["#7b3f3f", "#40567d", "#6d6148", "#574470", "#3f6b5a", "#8a5b2c"];
const SIZE = { walker: 1, runner: 0.92, hen: 0.72, brute: 1.28, boss: 1.6, kit: 0.7 }, EDGE = { walker: "#fff", runner: "#ffd23e", hen: "#ffb0c8", brute: "#ff7a3d", boss: "#ff3b3b", kit: "#3dff7a" };

export class Zombies {
  constructor(show) {
    this.shots = new Map(); this.bitten = new Map(); this.missed = 0; this.effects = []; this.lastShot = -9; this.fired = 0; this.reload = -9; this.shake = 0; this.gun = 0; this.gunAt = -9; this.aim = [CX, 500]; this.kills = 0; this.combo = 0;
    this.sounds = []; this.beeps = 0; this.said = {}; this.game = { zombies: [], hits: [], misses: [], bites: [], hp: 100, over: null, best: 0 }; this.life = 100; this.heights = new Map(); this.bombed = new Set();
    this.update(show);
  }

  /** Two lines bring the game, the slower one must not turn it back. */
  update({ game }) { if (game && (game.t ?? 0) >= (this.game.t ?? 0)) this.game = game; }

  begin(audio, t, id) {
    this.audio = audio; const stop = audio.showMusic("zombies", { at: t, volume: 62 });
    let alive = true, seen = "";
    const listen = async () => {   // the server answers in the moment somebody shoots
      while (alive) {
        const asked = performance.now(), frames = this.frames || 0, ctrl = new AbortController(), late = setTimeout(() => ctrl.abort(), 4000);
        try {
          const answer = await fetch(`/api/stream-control/zombies?seen=${seen}&fps=${this.fps || 0}`, { cache: "no-store", signal: ctrl.signal }), data = answer.ok ? await answer.json() : null;
          if (alive && data?.id === id) { seen = data.seen; this.update(data); } else await new Promise((go) => { setTimeout(go, 500); });
        } catch { await new Promise((go) => { setTimeout(go, 500); }); }
        clearTimeout(late); const took = performance.now() - asked; if (took > 400) this.fps = Math.round(((this.frames || 0) - frames) / took * 1000);
      }
    };
    listen();
    return () => { alive = false; stop(); };
  }
  play(name) { this.audio?.fx(name); }

  // ---- What happened since the last picture ----

  hitsOf(n, t) { let k = 0; for (const [key, at] of this.shots) if (Number(key.split(":")[0]) === n && at <= t) k += 1; return k; }

  think(t) {
    const g = this.game, count = {};
    for (const [n, at, name, points, late] of g.hits) {
      count[n] = (count[n] || 0) + 1; const key = `${n}:${count[n]}`;
      if (this.shots.has(key)) continue;
      const z = g.zombies.find((one) => one.n === n), old = t - at > 3;   // the overlay was loaded in the middle
      const when = old ? at : Math.max(t, this.lastShot + 0.11); this.shots.set(key, when); this.lastShot = when;
      const dead = count[n] >= z.words.length;
      if (dead && z.kind !== "kit") this.kills += 1;
      this.combo = when - (this.comboAt ?? -9) < 3.5 ? this.combo + 1 : 1; this.comboAt = when;
      this.fired += 1; const level = GUNS.reduce((best, [from], i) => (this.kills > from || from === 0 ? i : best), 0);
      if (!old) this.effects.push({ what: "shot", at: when, z, dead, name, points, late, level: this.gun, combo: this.combo, seed: n * 7 + count[n] });
      if (level > this.gun) { this.gun = level; this.gunAt = old ? -9 : when + 0.35; }
      if (this.fired >= MAGAZINE) { this.fired = 0; this.reload = when + 0.25; }
    }
    for (const [n, at] of g.bites) if (!this.bitten.has(n)) { this.bitten.set(n, t - at > 3 ? at : t); if (t - at <= 3) this.effects.push({ what: "bite", at: t, seed: n, z: g.zombies.find((one) => one.n === n) }); }
    for (; this.missed < g.misses.length; this.missed += 1) { const [at, name, word] = g.misses[this.missed]; if (t - at < 3) this.effects.push({ what: "miss", at: t + (this.missed % 3) * 0.05, name, word, seed: this.missed }); }
    for (const e of this.effects) {   // sounds start with the picture
      if (e.on || t < e.at) continue;
      e.on = true;
      if (e.what === "shot") { this.play(e.z.kind === "kit" ? "heaven" : GUNS[e.level][4]); if (e.z.kind !== "kit") { this.play(e.dead ? "splat" : "peck"); this.shake = Math.max(this.shake, e.dead ? (e.z.kind === "boss" ? 34 : 8 + e.level * 3) : 10); if (e.dead && (e.level > 1 || e.z.kind === "brute")) this.play("boom"); } this.aim = this.place(e.z, t).chest; }
      if (e.what === "bite") { this.play("hurt"); this.shake = 30; }
      if (e.what === "miss") this.play("empty");
    }
    this.effects = this.effects.filter((e) => t < e.at + 1.6);
    const once = (name, when, sound) => { if (!this.said[name] && t >= when) { this.said[name] = true; if (t < when + 0.6) this.play(sound); } };
    once("cock", 1.7, "cock"); once("go", START, "boom");
    if (this.reload > 0) { once(`r${this.reload}`, this.reload, "reload"); }
    if (this.gunAt > 0) once(`g${this.gun}`, this.gunAt, "charge2");
    for (const z of g.zombies) if (z.n % 3 === 0 || z.kind === "boss") once(`z${z.n}`, z.at + 0.6, z.kind === "boss" ? "bossroar" : z.kind === "hen" ? "cluck" : "groan");
    if (g.over !== null) once("over", g.over + 0.1, g.won ? "airstrike" : "hurt");
    if (g.over !== null) once("result", g.over + 1.9, g.won ? "winmusic" : "losemusic");
    if (this.life <= CRITICAL && g.over === null && t > this.beeps) { this.beeps = t + 0.85; this.play("alarm"); }
    this.life += clamp(g.hp - this.life, -1.6, 0.8);
  }

  // ---- Where they are ----

  /** p: 0 far away, 1 at the glass. */
  place(z, t) {
    const end = this.game.over, p = clamp(((end === null ? t : Math.min(t, end)) - z.at) / z.walk), depth = 1 + 9 * (1 - p) ** 1.8, big = (760 / depth) * SIZE[z.kind];
    if (z.kind === "kit") { const y = mix(-200, 620, soft(p * 1.4)), x = CX + z.x * 480 + Math.sin(t * 1.6) * 70; return { x, y, big: 230, p, head: y - 210, chest: [x, y - 40] }; }
    const wild = z.kind === "runner" ? Math.sin(t * 2.4 + z.n) * 90 * (1 - p) : Math.sin(t * 0.9 + z.n) * 24;
    const x = CX + z.x * mix(790, 640, p) + wild, y = SKY + 60 + 700 / depth + (p > 0.9 ? (p - 0.9) * 1300 : 0) - (p >= 1 ? Math.abs(Math.sin(t * 9 + z.n)) * 26 : 0);
    return { x, y, big, p, head: y - big, chest: [x, y - big * 0.68] };
  }

  // ---- The world: the stream shines through ----

  world(c, t) {
    const on = part(t, 0, 1.4) * (1 - part(t, LENGTH - 1.4, LENGTH - 0.2)); c.save(); c.globalAlpha = on;
    const sky = c.createLinearGradient(0, 0, 0, SKY + 80); sky.addColorStop(0, "rgba(8,14,26,0.55)"); sky.addColorStop(1, "rgba(48,74,52,0.32)"); c.fillStyle = sky; c.fillRect(0, 0, W, SKY + 60);
    c.fillStyle = "rgba(226,240,200,0.5)"; c.beginPath(); c.arc(1330, 170, 62, 0, 7); c.fill(); c.fillStyle = "rgba(226,240,200,0.12)"; c.beginPath(); c.arc(1330, 170, 98, 0, 7); c.fill();
    c.fillStyle = "rgba(10,16,18,0.68)"; c.beginPath(); c.moveTo(0, SKY + 62);   // ruins
    for (let i = 0; i < 30; i += 1) { const x = i * 66, h = 40 + dice(i) * 130 * (0.4 + Math.abs(i - 14.5) / 18); c.lineTo(x, SKY + 60 - h); c.lineTo(x + 24, SKY + 60 - h - dice(i + 40) * 22); c.lineTo(x + 40, SKY + 60 - h + 10); c.lineTo(x + 58, SKY + 60 - h); c.lineTo(x + 58, SKY + 20); }
    c.lineTo(W, SKY + 62); c.closePath(); c.fill();
    c.fillStyle = "rgba(255,150,50,0.5)"; for (let i = 0; i < 16; i += 1) if (dice(i + Math.floor(t * 3 + i)) > 0.12) c.fillRect(20 + dice(i + 7) * 1860, SKY + 16 + dice(i + 90) * 26, 7, 10);
    const ground = c.createLinearGradient(0, SKY + 60, 0, H); ground.addColorStop(0, "rgba(38,52,36,0.55)"); ground.addColorStop(1, "rgba(14,18,16,0.6)"); c.fillStyle = ground; c.fillRect(0, SKY + 60, W, H);
    c.fillStyle = "rgba(20,22,26,0.45)"; c.beginPath(); c.moveTo(CX - 120, SKY + 60); c.lineTo(CX + 120, SKY + 60); c.lineTo(W + 260, H); c.lineTo(-260, H); c.closePath(); c.fill();
    c.fillStyle = "rgba(230,215,140,0.55)"; for (let i = 0; i < 7; i += 1) { const a = ((i + (t * 0.35) % 1) / 7) ** 2.6, b = a + 0.02 + a * 0.13, y = (k) => SKY + 60 + k * 620, w = (k) => 3 + k * 26; if (y(a) < H) { c.beginPath(); c.moveTo(CX - w(a), y(a)); c.lineTo(CX + w(a), y(a)); c.lineTo(CX + w(b), y(b)); c.lineTo(CX - w(b), y(b)); c.closePath(); c.fill(); } }
    for (let i = 0; i < 8; i += 1) {   // graves at the side
      const side = i % 2 ? 1 : -1, d = 1.6 + Math.floor(i / 2) * 1.7, x = CX + side * (330 + 1250 / d), y = SKY + 60 + 560 / d, s = 200 / d; c.fillStyle = "#59625c"; c.strokeStyle = INK; c.lineWidth = 6 / d + 1;
      c.beginPath(); c.moveTo(x - s * 0.4, y); c.lineTo(x - s * 0.4, y - s * 0.6); c.arc(x, y - s * 0.6, s * 0.4, Math.PI, 0); c.lineTo(x + s * 0.4, y); c.closePath(); c.fill(); c.stroke(); text(c, ["RIP", "AFK", "GG", "LAG"][i % 4], x, y - s * 0.55, s * 0.26, { edge: null, color: "#20261f" });
    }
    for (let i = 0; i < 6; i += 1) { const x = ((dice(i) * 2600 + t * (22 + i * 7)) % 2700) - 400, y = SKY + 70 + i * 22; const mist = c.createRadialGradient(x, y, 10, x, y, 360); mist.addColorStop(0, "rgba(170,210,160,0.24)"); mist.addColorStop(1, "rgba(170,210,160,0)"); c.fillStyle = mist; c.save(); c.translate(0, y * 0.72); c.scale(1, 0.28); c.fillRect(x - 360, y - 360, 720, 720); c.restore(); }
    c.restore();
  }

  // ---- The dead ----

  /** 100 high, the feet at (0, 0), walking towards us. */
  zombie(c, z, t, hurt) {
    const step = Math.sin(t * (z.kind === "runner" ? 11 : 5) + z.n * 2), skin = hurt ? "#ff9d8a" : z.kind === "boss" ? "#6f9a5c" : SKIN[z.n % 4], shirt = z.kind === "boss" ? "#2b2b33" : z.kind === "runner" ? "#c8452f" : SHIRT[(z.n * 5) % 6], wide = z.kind === "brute" || z.kind === "boss" ? 1.35 : 1;
    c.lineWidth = 1.7; c.strokeStyle = INK; c.lineJoin = c.lineCap = "round"; c.rotate(step * 0.045);
    const shape = (color, draw) => { c.fillStyle = color; c.beginPath(); draw(); c.closePath(); c.fill(); c.stroke(); };
    for (const s of [-1, 1]) { const up = Math.max(0, s * step) * 7; shape("#3a3f4e", () => { c.moveTo(s * 2, -36); c.lineTo(s * 13 * wide, -36); c.lineTo(s * 12 * wide, -4 - up); c.lineTo(s * 4, -4 - up); }); shape("#241c18", () => c.ellipse(s * 8.5 * wide, -2 - up, 7, 3.6, 0, 0, 7)); }
    shape(shirt, () => { c.moveTo(-17 * wide, -68); c.quadraticCurveTo(0, -74, 17 * wide, -68); c.lineTo(14 * wide, -34); c.lineTo(8, -31); c.lineTo(4, -35); c.lineTo(-2, -30); c.lineTo(-7, -35); c.lineTo(-14 * wide, -32); });
    c.fillStyle = "#7d1616"; c.beginPath(); c.ellipse(5, -50, 6, 4, 0.5, 0, 7); c.ellipse(-6, -42, 3, 2.4, 0, 0, 7); c.fill();
    c.strokeStyle = "#e8e2cc"; c.lineWidth = 1.5; for (let i = 0; i < 3; i += 1) { c.beginPath(); c.moveTo(-12 * wide, -58 + i * 5); c.lineTo(-5, -57 + i * 5); c.stroke(); }   // ribs
    c.strokeStyle = INK; c.lineWidth = 1.7; const roll = Math.sin(t * 2.3 + z.n) * 0.16; c.save(); c.translate(0, -70); c.rotate(roll);
    shape(skin, () => { c.moveTo(-11, -4); c.quadraticCurveTo(-16, -28, 0, -29); c.quadraticCurveTo(16, -28, 11, -4); c.quadraticCurveTo(7, 5, 0, 5); c.quadraticCurveTo(-7, 5, -11, -4); });
    shape("#f08ba0", () => { c.arc(3, -27, 4, 0, 7); c.arc(8, -24, 3.4, 0, 7); });   // brain
    c.strokeStyle = "#2c2a1e"; c.lineWidth = 1.6; for (let i = -2; i < 1; i += 1) { c.beginPath(); c.moveTo(i * 4, -28); c.lineTo(i * 5 - 2, -34); c.stroke(); }
    c.strokeStyle = INK; c.lineWidth = 1.3; shape("#fff7c9", () => c.arc(-5, -15, 4.6, 0, 7)); shape("#fff7c9", () => c.arc(5.5, -14, 3.2, 0, 7)); c.fillStyle = "#c01515"; c.beginPath(); c.arc(-5 + step, -14.5, 1.7, 0, 7); c.arc(5.5 - step, -13.5, 1.3, 0, 7); c.fill();
    const open = 2.5 + Math.abs(Math.sin(t * 3 + z.n)) * 4; shape("#3b0d0d", () => c.ellipse(0, -3, 6.5, open, 0, 0, 7)); c.fillStyle = "#efe8b8"; for (const x of [-4, -0.5, 3]) c.fillRect(x, -3 - open * 0.8, 2, 2.4); c.fillRect(-2, -3 + open * 0.3, 2, 2);
    if (z.kind === "boss") { c.lineWidth = 1.5; shape("#ffc62e", () => { c.moveTo(-12, -25); c.lineTo(-14, -38); c.lineTo(-6, -31); c.lineTo(0, -41); c.lineTo(6, -31); c.lineTo(14, -38); c.lineTo(12, -25); }); }
    if (z.kind === "runner") { c.fillStyle = "#ffd23e"; c.fillRect(-12.5, -23, 25, 3.4); }   // sweatband
    c.restore();
    for (const s of [-1, 1]) {   // arms, stretched out towards us
      const lift = Math.sin(t * 4 + s + z.n) * 3, hx = s * 15 * wide, hy = -57 + lift; c.strokeStyle = INK; c.lineWidth = 10.5; c.beginPath(); c.moveTo(s * 16 * wide, -64); c.quadraticCurveTo(s * 25 * wide, -58, hx, hy); c.stroke(); c.strokeStyle = skin; c.lineWidth = 7.4; c.stroke();
      c.strokeStyle = INK; c.lineWidth = 1.7; shape(skin, () => c.arc(hx, hy, 6.4, 0, 7)); for (let i = -1; i <= 1; i += 1) shape(skin, () => c.ellipse(hx + i * 4.6, hy + 6.5, 2.2, 5, i * -0.25, 0, 7));
    }
  }

  zombieHen(c, z, t, hurt) {
    const hop = Math.abs(Math.sin(t * 6 + z.n)) * 9; c.translate(0, -hop); c.rotate(Math.sin(t * 6 + z.n) * 0.1); c.lineWidth = 2.4; c.strokeStyle = INK; c.lineJoin = "round"; const shape = (color, draw) => { c.fillStyle = color; c.beginPath(); draw(); c.closePath(); c.fill(); c.stroke(); };
    for (const s of [-1, 1]) { c.strokeStyle = "#a8761f"; c.lineWidth = 4; c.beginPath(); c.moveTo(s * 10, -16); c.lineTo(s * 11, 0); c.lineTo(s * 18, 2); c.stroke(); } c.strokeStyle = INK; c.lineWidth = 2.4;
    shape(hurt ? "#ff9d8a" : "#b9c9a0", () => c.ellipse(0, -40, 31, 29, 0, 0, 7)); for (const s of [-1, 1]) shape("#9fb387", () => c.ellipse(s * 32, -44 - Math.sin(t * 14) * 5, 9, 19, s * -0.6, 0, 7));
    shape("#c43", () => { c.arc(-8, -97, 5, 0, 7); c.arc(0, -101, 6, 0, 7); c.arc(8, -97, 5, 0, 7); }); shape(hurt ? "#ff9d8a" : "#c6d4ae", () => c.ellipse(0, -78, 20, 20, 0, 0, 7));
    shape("#fff7c9", () => c.arc(-8, -82, 7, 0, 7)); shape("#fff7c9", () => c.arc(9, -81, 5, 0, 7)); c.fillStyle = "#c01515"; c.beginPath(); c.arc(-8, -82, 2.6, 0, 7); c.arc(9, -81, 2, 0, 7); c.fill();
    shape("#e89a1d", () => { c.moveTo(-8, -72); c.lineTo(8, -72); c.lineTo(0, -60 + Math.sin(t * 9) * 3); }); c.fillStyle = "#7d1616"; c.beginPath(); c.ellipse(9, -38, 8, 5, 0.4, 0, 7); c.fill();
  }

  kit(c, m, t) {
    c.save(); c.translate(m.x, m.y); c.rotate(Math.sin(t * 1.6) * 0.12); c.strokeStyle = "#d8dde6"; c.lineWidth = 3; for (const x of [-110, -40, 40, 110]) { c.beginPath(); c.moveTo(x, -150); c.lineTo(x * 0.35, -46); c.stroke(); }
    c.fillStyle = "#e8f6ea"; c.strokeStyle = INK; c.lineWidth = 6; c.beginPath(); c.arc(0, -140, 120, Math.PI, 0); c.quadraticCurveTo(60, -165, 0, -140); c.quadraticCurveTo(-60, -165, -120, -140); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = "#fff"; c.fillRect(-62, -50, 124, 92); c.strokeRect(-62, -50, 124, 92); c.fillStyle = "#17a34a"; c.fillRect(-13, -38, 26, 68); c.fillRect(-34, -17, 68, 26); c.restore();
  }

  everybody(c, t) {
    const g = this.game, labels = [], list = g.zombies.filter((z) => t >= z.at).map((z) => {
      const hits = this.hitsOf(z.n, t), killed = hits >= z.words.length, at = killed ? this.shots.get(`${z.n}:${z.words.length}`) : null;
      return { z, hits, at, bite: this.bitten.get(z.n), m: this.place(z, killed ? at : t) };
    }).filter((o) => o.at === null && (o.bite === undefined || t < o.bite + 0.5) && !(o.z.kind === "kit" && (o.m.p >= 1 || g.over !== null))).sort((a, b) => b.m.p * 10 + b.m.y / 1e4 < a.m.p * 10 + a.m.y / 1e4 ? 1 : -1);
    for (const o of list) {
      const { z, m } = o, last = this.shots.get(`${z.n}:${o.hits}`) ?? -9, hurt = t - last < 0.18, gone = g.won && g.over !== null ? t - g.over - 0.25 - dice(z.n) * 0.9 : -1;
      if (gone > 0) { if (!this.bombed.has(z.n) && gone < 0.3) { this.bombed.add(z.n); this.effects.push({ what: "shot", at: t, on: true, z, dead: true, level: 2, sky: true, seed: z.n}); } continue; }
      if (z.kind === "kit") this.kit(c, m, t); else {
        const s = m.big / 100, bite = o.bite === undefined ? 0 : t - o.bite; c.save(); c.globalAlpha = part(t, z.at, z.at + 0.9); c.fillStyle = "rgba(0,0,0,0.4)"; c.beginPath(); c.ellipse(m.x, m.y, 26 * s, 6 * s, 0, 0, 7); c.fill();
        c.translate(m.x, m.y + bite * 1500 * bite); c.scale(s * (1 + bite * 0.8), s * (1 + bite * 0.8)); if (hurt) c.translate(0, -3); (z.kind === "hen" ? this.zombieHen : this.zombie).call(this, c, z, t, hurt); c.restore();
      }
      if (o.bite === undefined && g.over === null) labels.push(o);
    }
    // the words last, so that nobody stands in front of them; the nearest one keeps its place, the others make room
    const taken = [];
    for (const { z, m, hits } of labels.reverse()) {
      const word = z.words[hits], size = Math.round(mix(36, 58, m.p) * (z.kind === "boss" ? 1.25 : 1)); c.font = `900 ${size}px ${HUD}`;
      const w = c.measureText(word).width + 36, h = size * 1.35, tall = z.kind === "boss" ? 70 : 0, x = clamp(m.x, w / 2 + 12, W - w / 2 - 12); let y = clamp(m.head - h * 0.75, tall ? 215 : 150, 800);
      for (let i = 0; i < 12; i += 1) { const hit = taken.find((o) => Math.abs(o.x - x) < (o.w + w) / 2 + 6 && Math.abs(o.y - y) < (o.h + h) / 2 + 6); if (!hit) break; y = hit.y - (hit.h + h) / 2 - 8; }
      if (y < 110) y = 110;
      taken.push({ x, y: y - tall / 2, w, h: h + tall }); const hot = m.p > 0.78 && z.kind !== "kit", held = z.kind === "kit" ? 0 : (t - z.at - z.walk) / HOLD;
      const before = this.heights.get(z.n); y = before === undefined ? y : before + (y - before) * 0.25; this.heights.set(z.n, y);
      c.save(); c.globalAlpha = part(t, z.at, z.at + 0.5); c.fillStyle = hot ? "rgba(120,8,8,0.92)" : "rgba(6,10,8,0.88)"; c.strokeStyle = hot ? "#ffdd55" : EDGE[z.kind]; c.lineWidth = 5; c.beginPath(); c.roundRect ? c.roundRect(x - w / 2, y - h / 2, w, h, 12) : c.rect(x - w / 2, y - h / 2, w, h); c.fill(); c.stroke();
      text(c, word, x, y + 2, size, { font: HUD, edge: null, color: z.kind === "kit" ? "#8dffb0" : "#fff" });
      if (held > 0) { c.fillStyle = "#2a0002"; c.fillRect(x - w / 2, y + h / 2 + 26, w, 16); c.fillStyle = "#ffdd55"; c.fillRect(x - w / 2, y + h / 2 + 26, w * clamp(1 - held), 16); }   // so long until it bites
      if (z.words.length > 1) { text(c, "BOSS KEVIN", x, y - h / 2 - 28, 34, { color: "#ff5a4d" }); for (let i = 0; i < z.words.length; i += 1) { c.fillStyle = i < hits ? "#444" : "#ff3b3b"; c.fillRect(x - z.words.length * 26 + i * 52 + 3, y + h / 2 + 8, 46, 12); } }
      c.restore();
    }
  }

  // ---- Fire ----

  angle() { return -Math.PI / 2 + (Math.atan2(this.aim[1] - 1080, this.aim[0] - 1370) + Math.PI / 2) * 0.62; }
  muzzle(t) { const a = this.angle(); return [1370 + Math.cos(a) * 330, 1080 + Math.sin(a) * 330 + this.dip(t), a]; }
  dip(t) { return (part(t, this.reload, this.reload + 0.3) - part(t, this.reload + 0.75, this.reload + 1.1)) * (t < this.reload + 1.2 && t > this.reload && t > this.lastShot + 0.2 ? 230 : 0); }

  line(c, from, to, color, light, wide) { c.lineCap = "round"; for (const [w, col, a] of [[wide * 4, color, 0.22], [wide * 2, color, 0.6], [wide * 0.8, light, 1]]) { c.globalAlpha = a * this.fade; c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(...from); c.lineTo(...to); c.stroke(); } }
  bolt(c, from, to, color, light, wide, seed) {
    const points = [from]; for (let i = 1; i < 11; i += 1) points.push([mix(from[0], to[0], i / 11) + (dice(seed + i) - 0.5) * 110, mix(from[1], to[1], i / 11) + (dice(seed + i * 3) - 0.5) * 110]); points.push(to); c.lineCap = c.lineJoin = "round";
    for (const [w, col, a] of [[wide * 4, color, 0.25], [wide * 1.6, color, 0.7], [wide * 0.6, light, 1]]) { c.globalAlpha = a * this.fade; c.strokeStyle = col; c.lineWidth = w; c.beginPath(); points.forEach((p) => c.lineTo(...p)); c.stroke(); }
  }

  fire(c, t) {
    for (const e of this.effects) {
      const age = t - e.at; if (age < 0) continue;
      if (e.what === "shot") {
        e.m = e.m || this.place(e.z, e.at); const { m } = e, [x, y] = m.chest, [, , color, light] = GUNS[e.level], s = Math.max(0.35, m.big / 420), from = e.sky ? [x + 260, -40] : (e.from = e.from || this.muzzle(t).slice(0, 2));
        c.save(); c.globalCompositeOperation = "lighter";
        if (age < 0.26) {
          this.fade = 1 - age / 0.26;
          if (e.level === 0) this.line(c, from, [x, y], color, light, 9);
          else if (e.level === 1) { this.line(c, [from[0] - 20, from[1]], [x - 10 * s, y], color, light, 8); this.line(c, [from[0] + 20, from[1] + 10], [x + 10 * s, y + 14], color, light, 8); }
          else if (e.level === 2) { this.line(c, from, [x, y], color, light, 20); for (let i = 0; i < 6; i += 1) { const k = i / 6; c.globalAlpha = this.fade * 0.8; c.strokeStyle = light; c.lineWidth = 4; c.beginPath(); c.ellipse(mix(from[0], x, k), mix(from[1], y, k), 34 * (1 - k * 0.6), 34 * (1 - k * 0.6), 0, 0, 7); c.stroke(); } }
          else for (let i = 0; i < 3; i += 1) this.bolt(c, from, [x, y], color, light, 9 - i * 2, e.seed + i * 20 + Math.floor(age * 30));
          c.globalAlpha = this.fade; const g = c.createRadialGradient(...from, 0, ...from, 130); g.addColorStop(0, light); g.addColorStop(0.3, color); g.addColorStop(1, "rgba(0,0,0,0)"); c.fillStyle = g; if (!e.sky) c.fillRect(from[0] - 130, from[1] - 130, 260, 260);
        }
        const burst = (e.dead ? 260 : 110) * s * (1 + e.level * 0.2);
        if (age < 0.5 && e.z.kind !== "kit") { const k = age / 0.5, r = burst * (0.4 + k); c.globalAlpha = (1 - k) * 0.9; const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, light); g.addColorStop(0.35, color); g.addColorStop(1, "rgba(0,0,0,0)"); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); c.strokeStyle = color; c.lineWidth = 12 * (1 - k); c.beginPath(); c.ellipse(x, y, r * 1.25, r * 0.9, 0, 0, 7); c.stroke(); }
        c.restore();
        if (e.dead && e.z.kind !== "kit" && age < 1.3) for (let i = 0; i < 26; i += 1) {   // goo and what is left of it
          const a = dice(e.seed + i) * TAU, v = (160 + dice(e.seed + i * 3) * 620) * s, px = x + Math.cos(a) * v * age, py = y + Math.sin(a) * v * age * 0.8 - 260 * s * age + 900 * s * age * age, r = (6 + dice(i + e.seed * 2) * 15) * s; c.save(); c.globalAlpha = 1 - part(age, 0.8, 1.3); c.translate(px, py); c.rotate(age * 9 * (dice(i) - 0.5));
          if (i < 3) { c.fillStyle = SKIN[e.z.n % 4]; c.strokeStyle = INK; c.lineWidth = 3 * s; c.beginPath(); c.roundRect ? c.roundRect(-9 * s, -34 * s, 18 * s, 68 * s, 8 * s) : c.rect(-9 * s, -34 * s, 18 * s, 68 * s); c.fill(); c.stroke(); } else if (i === 3) { c.fillStyle = "#fff7c9"; c.beginPath(); c.arc(0, 0, 14 * s, 0, 7); c.fill(); c.fillStyle = "#c01515"; c.beginPath(); c.arc(3 * s, 0, 5 * s, 0, 7); c.fill(); } else { c.fillStyle = i % 3 ? "#7fd13b" : "#4c8f22"; c.beginPath(); c.ellipse(0, 0, r * 1.4, r, 0, 0, 7); c.fill(); }
          c.restore();
        }
        if (e.name && age < 1.5) { const k = part(age, 0, 0.12); c.save(); c.globalAlpha = 1 - part(age, 1.1, 1.5); const heal = e.z.kind === "kit", tx = clamp(x, 220, W - 220), ty = clamp(y + Math.max(64, m.big * 0.3) - age * 22, 300, 800);   // below, so that no word is covered
          text(c, e.name, tx, ty, 46 * k, { color: heal ? "#8dffb0" : light }); text(c, heal ? "+30 LEBEN" : `${e.late ? "GERADE NOCH! " : ""}+${e.points}${e.combo > 2 ? `   ${e.combo}er-KOMBO!` : ""}`, tx, ty + 44, 34 * k, { color: "#ffe25f" }); c.restore(); }
      } else if (e.what === "miss" && age < 1.4) {
        const x = 560 + dice(e.seed) * 700, y = 640 + dice(e.seed + 5) * 110 - age * 40; c.save(); c.globalAlpha = 1 - part(age, 1, 1.4); text(c, `„${e.word}“`, x, y, 40, { color: "#c9ced8", most: 600 }); text(c, `${e.name}: knapp daneben!`, x, y + 42, 32, { color: "#ff9d5c", most: 700 }); c.restore();
      } else if (e.what === "bite" && age < 1) {   // claws over the picture
        c.save(); c.globalAlpha = (1 - age) * 0.95; c.strokeStyle = "#b30d14"; c.lineCap = "round"; const x = CX + e.z.x * 420, k = part(age, 0, 0.14); for (let i = 0; i < 4; i += 1) { c.lineWidth = 34 - Math.abs(i - 1.5) * 8; c.beginPath(); c.moveTo(x - 260 + i * 120, 220 + i * 20); c.quadraticCurveTo(x - 200 + i * 120, 520, mix(x - 260, x - 330, k) + i * 120, mix(220, 880, k)); c.stroke(); }
        text(c, e.z.kind === "hen" ? "PICK!" : e.z.kind === "boss" ? "KEVIN BEISST ZU!" : "AUA!", x, 420, 120, { color: "#fff", edge: "#7d0d10" }); c.restore();
      }
    }
  }

  /** The gun, held by the wings of a chicken. */
  weapon(c, t) {
    const up = part(t, 1.2, 2), g = this.game, down = g.over !== null && !g.won ? part(t, g.over, g.over + 0.9) : part(t, STOP + 3, STOP + 3.6), [, , color, light] = GUNS[this.gun], kick = Math.max(0, 1 - (t - this.lastShot) / 0.16) * (t >= this.lastShot ? 1 : 0);
    if (up <= 0 || down >= 1) return;
    const a = this.angle(), walk = Math.sin(t * 5) * 7;
    c.save(); c.translate(1370 + Math.cos(t * 2.5) * 10, 1080 + walk + (1 - up) * 420 + down * 480 + this.dip(t)); c.rotate(a + Math.PI / 2 + down * 0.7); c.translate(0, kick * 46); c.lineJoin = c.lineCap = "round"; c.strokeStyle = "#0b0d12"; c.lineWidth = 7;
    const shape = (fill, points) => { c.fillStyle = fill; c.beginPath(); points.forEach((p) => c.lineTo(...p)); c.closePath(); c.fill(); c.stroke(); };
    shape("#39404f", [[-74, 150], [-62, -60], [-40, -110], [40, -110], [62, -60], [74, 150]]); shape("#525c70", [[-46, 130], [-40, -80], [40, -80], [46, 130]]);
    shape("#262b36", [[-30, -100], [-22, -300], [22, -300], [30, -100]]); if (this.gun >= 1) for (const s of [-1, 1]) shape("#3b4252", [[s * 36, -90], [s * 30, -280], [s * 48, -280], [s * 60, -80]]);
    if (this.gun >= 2) for (let i = 0; i < 4; i += 1) { c.strokeStyle = color; c.lineWidth = 9; c.beginPath(); c.ellipse(0, -140 - i * 42, 42 - i * 3, 13, 0, 0, 7); c.stroke(); }
    if (this.gun >= 3) for (const s of [-1, 1]) { this.fade = 0.5 + 0.5 * Math.sin(t * 20 + s); c.save(); c.globalCompositeOperation = "lighter"; this.bolt(c, [s * 50, -280], [0, -340], color, light, 5, Math.floor(t * 14) + s * 9); c.restore(); }
    c.strokeStyle = "#0b0d12"; c.lineWidth = 6; const full = 1 - this.fired / MAGAZINE; c.fillStyle = "#0b0d12"; c.fillRect(-20, -60, 40, 160); c.fillStyle = color; c.globalAlpha = 0.65 + 0.35 * Math.sin(t * 7); c.fillRect(-14, 94 - 148 * full, 28, 148 * full); c.globalAlpha = 1;
    shape("#262b36", [[-26, -112], [-20, -142], [20, -142], [26, -112]]); c.fillStyle = color; c.beginPath(); c.arc(0, -127, 8, 0, 7); c.fill();
    for (const s of [-1, 1]) { c.fillStyle = "#fff6e5"; c.strokeStyle = "#28160a"; c.lineWidth = 7; c.save(); c.translate(s * 84, s < 0 ? 20 : 110); c.rotate(s * 0.35); c.beginPath(); c.moveTo(s * 40, 260); c.quadraticCurveTo(s * 86, 60, s * 10, -26); c.quadraticCurveTo(-s * 40, -20, -s * 26, 60); c.lineTo(-s * 30, 260); c.closePath(); c.fill(); c.stroke(); for (let i = 0; i < 3; i += 1) { c.beginPath(); c.ellipse(-s * 26, -6 + i * 30, 36, 15, s * 0.12, 0, 7); c.fill(); c.stroke(); } c.restore(); }
    c.restore();
  }

  // ---- Display ----

  hud(c, t) {
    const g = this.game, k = part(t, 1.6, 2.2) * (1 - part(t, g.over ?? STOP, (g.over ?? STOP) + 0.5)); if (k <= 0) return;
    const bad = this.life <= CRITICAL, color = bad ? "#ff3b3b" : this.life < 65 ? "#ffd23e" : "#3dff7a", panel = (x, y, w, h) => { c.fillStyle = "rgba(4,10,8,0.78)"; c.strokeStyle = color; c.lineWidth = 4; c.beginPath(); c.moveTo(x + 22, y); c.lineTo(x + w, y); c.lineTo(x + w, y + h - 22); c.lineTo(x + w - 22, y + h); c.lineTo(x, y + h); c.lineTo(x, y + 22); c.closePath(); c.fill(); c.stroke(); };
    const font = { font: HUD, edge: null }; c.save(); c.globalAlpha = k;
    panel(40, 916, 560, 126); text(c, "♥", 92, 980, 74 * (1 + Math.max(0, Math.sin(t * (bad ? 7.4 : 4))) * 0.12), { ...font, color }); text(c, "LEBEN", 146, 944, 24, { ...font, color, align: "left" }); text(c, String(Math.max(g.hp ? 1 : 0, Math.round(this.life))), 578, 950, 44, { ...font, color, align: "right" });
    for (let i = 0; i < 20; i += 1) { c.fillStyle = i < Math.ceil(this.life / 5) ? color : "rgba(255,255,255,0.12)"; c.fillRect(146 + i * 21.6, 980, 17, 40); }
    const left = MAGAZINE - this.fired, loading = t > this.reload && t < this.reload + 1.1 && t > this.lastShot + 0.2; panel(1560, 916, 320, 126); text(c, "MUNITION", 1584, 944, 24, { ...font, color, align: "left" }); text(c, loading ? "LÄDT …" : `${left}/∞`, 1584, 1000, loading ? 48 : 64, { ...font, align: "left" }); for (let i = 0; i < MAGAZINE; i += 1) { c.fillStyle = i < left && !loading ? GUNS[this.gun][2] : "rgba(255,255,255,0.14)"; c.fillRect(1772 + (i % 6) * 16, 968 + Math.floor(i / 6) * 32, 10, 26); }
    const rest = clamp(STOP - t, 0, STOP - START); panel(CX - 150, 22, 300, 84); text(c, `0:${String(Math.ceil(rest) % 60).padStart(2, "0")}`.replace("0:00", rest > 1 ? "1:00" : "0:00"), CX, 66, 62, { ...font, color: rest < 10 ? "#ffd23e" : "#fff" });
    panel(40, 22, 330, 84); text(c, `☠ ${this.kills}`, 66, 66, 56, { ...font, align: "left" }); text(c, `REKORD ${g.best}`, 350, 82, 20, { ...font, align: "right", color: "#c9ced8" }); text(c, GUNS[this.gun][1], 1870, 890, 26, { ...font, align: "right", color: GUNS[this.gun][2], edge: INK });
    const s = Math.max(0, 1 - (t - this.lastShot) / 0.2) * 14, [x, y] = this.aim; c.strokeStyle = GUNS[this.gun][2]; c.lineWidth = 4; c.globalAlpha = k * 0.8; c.beginPath(); c.arc(x, y, 26 + s, 0, 7); for (let i = 0; i < 4; i += 1) { const a = i * Math.PI / 2; c.moveTo(x + Math.cos(a) * (18 + s), y + Math.sin(a) * (18 + s)); c.lineTo(x + Math.cos(a) * (42 + s), y + Math.sin(a) * (42 + s)); } c.stroke(); c.restore();
  }

  alarm(c, t) {
    const g = this.game, dead = g.over !== null && !g.won, bite = this.effects.filter((e) => e.what === "bite").reduce((max, e) => Math.max(max, 1 - (t - e.at) / 0.6), 0);
    const pulse = this.life <= CRITICAL && (g.over === null || dead) ? (0.45 + 0.4 * Math.sin(t * TAU * 1.15)) * (dead ? 0.6 : 1) : 0, a = Math.max(pulse, bite * 0.8); if (a <= 0 || (dead && t > g.over + 10)) return;
    c.save(); c.globalAlpha = clamp(a); for (const [x0, y0, x1, y1] of [[0, 0, 330, 0], [W, 0, W - 330, 0], [0, 0, 0, 250], [0, H, 0, H - 250]]) { const red = c.createLinearGradient(x0, y0, x1, y1); red.addColorStop(0, "rgba(255,0,12,0.95)"); red.addColorStop(1, "rgba(255,0,12,0)"); c.fillStyle = red; c.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0) || W, Math.abs(y1 - y0) || H); }
    c.restore(); if (pulse && g.over === null) { c.save(); c.globalAlpha = 0.55 + pulse * 0.5; text(c, "⚠ LEBEN KRITISCH ⚠", 320, 880, 44, { color: "#ff4d4d", edge: "#2a0002" }); c.restore(); }
  }

  words(c, t) {
    const pop = (words, y, size, from, to, color = "#fff", edge = INK) => { if (t < from || t > to) return; const k = part(t, from, from + 0.15), out = part(t, to - 0.2, to); c.save(); c.globalAlpha = 1 - out; text(c, words, CX, y, size * (1.6 - 0.6 * k), { color, edge }); c.restore(); };
    pop("ZOMBIE-ALARM!", 330, 190, 0.3, 2.5, "#9dff5c", "#12300a"); pop("Schreib die Wörter in den Chat!", 500, 84, 1.1, 4.3, "#fff"); pop("Fehlerfrei, sonst geht der Schuss daneben.", 600, 52, 1.6, 4.3, "#ffe25f"); pop("FEUER!", 400, 240, START, START + 1.1, "#ffe25f", "#b30d14");
    if (this.gunAt > 0) { pop("NEUE WAFFE", 250, 54, this.gunAt, this.gunAt + 1.7, "#fff"); pop(`${GUNS[this.gun][1]}!`, 335, 110, this.gunAt, this.gunAt + 1.7, GUNS[this.gun][2]); }
    const boss = this.game.zombies.find((z) => z.kind === "boss"); if (boss && this.game.over === null) { pop("ACHTUNG, BOSS!", 300, 150, boss.at, boss.at + 2, "#ff3b3b", "#2a0002"); pop("Kevin braucht mehrere Wörter hintereinander", 410, 50, boss.at + 0.3, boss.at + 2.4, "#fff"); }
  }

  result(c, t) {
    const g = this.game; if (g.over === null) return;
    const from = g.over + 1.9, k = part(t, from, from + 0.4) * (1 - part(t, g.over + 11, g.over + 11.7)); if (t < g.over + 1.9 && g.won) { c.save(); c.globalAlpha = part(t, g.over, g.over + 0.2); text(c, "LUFTUNTERSTÜTZUNG!", CX, 260, 110, { color: "#ffe25f", edge: "#b30d14" }); c.restore(); }
    if (k <= 0) return;
    const best = {}; for (const [n, , name, points] of g.hits) { best[name] = best[name] || [0, 0]; best[name][0] += g.zombies.find((z) => z.n === n)?.kind === "kit" ? 0 : 1; best[name][1] += points; }
    const top = Object.entries(best).sort((a, b) => b[1][1] - a[1][1]).slice(0, 5), color = g.won ? "#3dff7a" : "#ff3b3b";
    c.save(); c.translate(CX, 540 + (1 - k) * 80); c.globalAlpha = k; c.fillStyle = "rgba(5,10,8,0.93)"; c.strokeStyle = color; c.lineWidth = 8; c.fillRect(-640, -400, 1280, 800); c.strokeRect(-640, -400, 1280, 800);
    text(c, g.won ? "ÜBERLEBT!" : "GEFRESSEN!", 0, -285, 125, { color, edge: INK }); text(c, g.won ? "Der Chat hat Marelle gerettet." : "Marelles Gehirn war lecker. Nachschlag, bitte!", 0, -205, 38, { edge: null, weight: 600, most: 1180 });
    text(c, `☠ ${this.kills} Zombies`, -300, -115, 58, { color: "#ffe25f", edge: null, font: HUD }); text(c, this.kills > g.best ? "NEUER REKORD!" : `Rekord: ${g.best}`, 300, -115, 50, { color: this.kills > g.best ? "#ffe25f" : "#c9ced8", edge: null, font: HUD });
    if (!top.length) text(c, "Niemand hat geschossen. Danke für nichts, Chat.", 0, 90, 44, { edge: null, most: 1180 });
    top.forEach(([name, [shots, points]], i) => { const y = -20 + i * 74, on = part(t, from + 0.5 + i * 0.25, from + 0.75 + i * 0.25); c.save(); c.globalAlpha = k * on; c.fillStyle = i ? "rgba(255,255,255,0.07)" : "rgba(255,226,95,0.2)"; c.fillRect(-580, y - 32, 1160, 64); text(c, `${["🥇", "🥈", "🥉", "4.", "5."][i]} ${name}`, -555, y + 2, 40, { align: "left", edge: null, most: 620 }); text(c, `${shots} Treffer · ${points}`, 555, y + 2, 34, { align: "right", edge: null, font: HUD, color: "#ffe25f" }); c.restore(); });
    if (g.misses.length) text(c, `${g.misses.length} Tippfehler ${g.misses.length > 1 ? "wurden" : "wurde"} zur Kenntnis genommen.`, 0, 362, 30, { edge: null, weight: 600, color: "#ff9d5c" });
    c.restore();
  }

  draw(c, t) {
    this.frames = (this.frames || 0) + 1; this.think(t); this.world(c, t);
    this.shake *= 0.88; c.save(); if (this.shake > 0.5) c.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
    this.everybody(c, t); this.fire(c, t); this.weapon(c, t); c.restore();
    this.alarm(c, t); this.hud(c, t); this.words(c, t); this.result(c, t);
  }
}
Zombies.prototype.length = LENGTH;
