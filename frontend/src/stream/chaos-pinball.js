// Marelle pinball: the table around the facecam, which is the ball. The game itself (way, hits, score) was worked out by
// backend/app/twitch_bot_pinball.py; everything here only shows it.
import { H, W, bubble, clamp, dice, hen, mix, part, text } from "./chaos-base.js";

const BUMPERS = [[960, 270, "#e5262e"], [540, 450, "#8a3ff0"], [1380, 450, "#8a3ff0"], [960, 660, "#ff8a1e"]];   // as in twitch_bot_pinball.py
const LAUNCH = 3, OVER = 16, ROUND = 78, FLIPPER = 1000;
const LED = "Consolas, 'Courier New', monospace";
const points = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ".");

export class Pinball {
  constructor({ way = [], rate = 30, hits = [], score = 0, best = 0 }) {
    Object.assign(this, { way, rate, hits, score, best });
    const sounds = hits.filter(([, who, won]) => who >= 0 && won >= 5000).map(([at]) => [at, "star"]);
    this.cues = [[0.3, "pop"], [0.5, "pop"], [0.7, "pop"], [0.9, "pop"], [1.4, "cluck"], [2.5, "creak"], [LAUNCH, "throw"], ...hits.map(([at, who]) => [at, who < 0 ? "flipper" : "bumper"]), ...sounds,
      [OVER, "sad"], [18.2, score > best ? "cheer" : "applause"]].sort((a, b) => a[0] - b[0]);
  }

  place(t) {
    const n = clamp(t * this.rate, 0, this.way.length - 1), i = Math.min(Math.floor(n), this.way.length - 2), a = this.way[i], b = this.way[i + 1];
    return a && b ? { x: mix(a[0], b[0], n - i) * W, y: mix(a[1], b[1], n - i) * H } : { x: W / 2, y: H / 2 };
  }

  /** An egg with the cap of a mushroom; hit: seconds since the last hit. */
  bumper(c, i, t, hit) {
    const [x, y, color] = BUMPERS[i], k = part(t, 0.25 + i * 0.2, 0.55 + i * 0.2), bang = hit < 0.35 ? 1 - hit / 0.35 : 0;
    const pop = k * (1 + Math.sin(k * Math.PI) * 0.25) * (1 - part(t, OVER + 0.3 + i * 0.1, OVER + 0.7 + i * 0.1));
    if (pop <= 0) return;
    c.save(); c.translate(x, y); c.scale(pop * (1 + bang * 0.22), pop * (1 - bang * 0.12)); c.lineWidth = 6; c.lineJoin = "round"; c.strokeStyle = "#2b140c";
    if (bang) { c.globalAlpha = bang * 0.8; const g = c.createRadialGradient(0, 0, 30, 0, 0, 190); g.addColorStop(0, "#fff7b0"); g.addColorStop(1, "rgba(255,220,60,0)"); c.fillStyle = g; c.fillRect(-190, -190, 380, 380); c.globalAlpha = 1; }
    c.fillStyle = "#fff8ec"; c.beginPath(); c.ellipse(0, 30, 48, 58, 0, 0, 7); c.fill(); c.stroke();   // egg
    c.fillStyle = "#2b140c";   // face
    if (bang) { c.lineWidth = 6; for (const s of [-1, 1]) { c.beginPath(); c.moveTo(s * 24, 26); c.lineTo(s * 11, 34); c.lineTo(s * 24, 42); c.stroke(); } c.beginPath(); c.ellipse(0, 60, 9, 11, 0, 0, 7); c.fill(); }
    else { for (const s of [-1, 1]) { c.beginPath(); c.arc(s * 17, 34, 6, 0, 7); c.fill(); } c.lineWidth = 5; c.beginPath(); c.arc(0, 48, 11, 0.2, Math.PI - 0.2); c.stroke(); }
    c.lineWidth = 6; c.fillStyle = bang ? "#ffe25f" : color;   // cap
    c.beginPath(); c.moveTo(-ROUND, 8); c.bezierCurveTo(-ROUND, -100, ROUND, -100, ROUND, 8); c.quadraticCurveTo(0, 32, -ROUND, 8); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = "#fff"; for (const [dx, dy, r] of [[-38, -22, 13], [4, -46, 15], [42, -18, 12], [6, -4, 9]]) { c.beginPath(); c.ellipse(dx, dy, r, r * 0.85, 0, 0, 7); c.fill(); }
    c.restore();
  }

  flipper(c, side, t, hit) {   // side -1: left
    const up = hit < 0.22 ? Math.sin((hit / 0.22) * Math.PI) : 0, k = part(t, 0.8, 1.2) * (1 - part(t, OVER + 0.5, OVER + 0.9)), x = W / 2 + side * 340, y = FLIPPER + 20 + (1 - k) * 200;
    hen(c, x + side * 90, 1066 + (1 - k) * 200, { size: 1.6, dir: -side, helmet: true, flap: up ? t * 60 : 0, open: up });
    c.save(); c.translate(x, y); c.scale(-side, 1); c.rotate(0.22 - up * 0.75); c.lineWidth = 6; c.strokeStyle = "#2b140c"; c.lineJoin = "round";
    c.fillStyle = "#ffc62e"; c.beginPath(); c.arc(0, 0, 24, Math.PI / 2, Math.PI * 1.5); c.lineTo(236, -13); c.arc(236, 0, 13, -Math.PI / 2, Math.PI / 2); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = "#e5262e"; c.beginPath(); c.arc(0, 0, 11, 0, 7); c.fill(); c.stroke(); c.restore();
  }

  board(c, t, now, count) {
    const k = part(t, 0.2, 0.6) * (1 - part(t, OVER + 0.2, OVER + 0.6));
    if (k <= 0) return;
    const x = 40, y = 40 - (1 - k) * 220;
    c.save(); c.fillStyle = "rgba(16,8,8,0.92)"; c.strokeStyle = "#ffc62e"; c.lineWidth = 6; c.fillRect(x, y, 430, 150); c.strokeRect(x, y, 430, 150);
    const led = { align: "left", edge: null, font: LED, weight: 700 };
    text(c, "MARELLE-FLIPPER", x + 24, y + 34, 28, { ...led, color: "#ff8a1e" }); text(c, points(now), x + 24, y + 84, 62, { ...led, color: "#ffb52e" });
    text(c, `HIGHSCORE ${points(this.best)}`, x + 24, y + 128, 24, { ...led, color: "#ff8a1e" }); c.restore();
    if (count >= 5 && t < OVER) text(c, `×${1 + Math.floor(count / 5)}`, x + 380, y + 84, 58, { color: "#ffe25f" });
  }

  draw(c, t) {
    const done = this.hits.filter(([at]) => at <= t), last = (who) => t - (done.filter((h) => h[1] === who).pop()?.[0] ?? -9);
    const on = part(t, 0, 0.6) * (1 - part(t, OVER + 0.3, OVER + 1));
    c.save(); c.globalAlpha = on; c.lineWidth = 14; c.lineJoin = "round";   // glowing frame
    for (const [w, a] of [[30, 0.2], [12, 1]]) { c.lineWidth = w; c.globalAlpha = on * a; c.strokeStyle = `hsl(${(t * 90) % 360} 95% 62%)`; c.beginPath(); c.moveTo(12, H); c.lineTo(12, 80); c.quadraticCurveTo(12, 12, 80, 12); c.lineTo(W - 80, 12); c.quadraticCurveTo(W - 12, 12, W - 12, 80); c.lineTo(W - 12, H); c.stroke(); }
    c.restore();
    for (let i = 0; i < BUMPERS.length; i += 1) this.bumper(c, i, t, last(i));
    this.flipper(c, -1, t, last(-1)); this.flipper(c, 1, t, last(-2));
    if (t > 2.4 && t < LAUNCH + 0.25) {   // the spring under the ball
      const m = this.place(t), top = t < LAUNCH ? m.y + 95 : 960; c.save(); c.strokeStyle = "#c9ced8"; c.lineWidth = 9; c.beginPath(); for (let i = 0; i <= 10; i += 1) c.lineTo(m.x + (i % 2 ? 34 : -34), mix(top, H, i / 10)); c.stroke(); c.restore();
      if (t < LAUNCH) text(c, "UND … LOS!", W / 2, 560, 110, { color: "#ffe25f" });
    }
    let now = 0, count = 0;
    for (const [at, who, won, x, y] of done) {
      if (who < 0) continue;
      now += won; count += 1;
      const age = t - at; if (age > 1) continue;
      c.save(); c.strokeStyle = "#ffe25f"; c.lineWidth = 6; c.lineCap = "round"; c.globalAlpha = 1 - age;   // sparks and points
      if (age < 0.4) for (let i = 0; i < 12; i += 1) { const a = (i / 12) * Math.PI * 2 + dice(at + i), d = 30 + age * 420; c.beginPath(); c.moveTo(x + Math.cos(a) * d, y + Math.sin(a) * d); c.lineTo(x + Math.cos(a) * (d + 26), y + Math.sin(a) * (d + 26)); c.stroke(); }
      text(c, `+${points(won)}`, clamp(x, 160, W - 160), y - 40 - age * 90, won >= 1000 ? 74 : 52, { color: "#ffe25f" }); c.restore();
      if (won >= 5000) text(c, "JACKPOT!", W / 2, 470, 190 * (1 + Math.sin(age * 20) * 0.05), { color: "#ffe25f", edge: "#b30d14" });
    }
    this.board(c, t, now, count);
    if (t > OVER) this.end(c, t);
  }

  end(c, t) {
    const k = part(t, OVER + 0.2, OVER + 0.5) * (1 - part(t, 21.3, 21.9)), record = this.score > this.best;
    if (k <= 0) return;
    c.save(); c.translate(W / 2, 560); c.scale(k, k);
    c.fillStyle = "rgba(16,8,8,0.94)"; c.strokeStyle = "#ffc62e"; c.lineWidth = 10; c.fillRect(-520, -290, 1040, 580); c.strokeRect(-520, -290, 1040, 580);
    for (let i = 0; i < 26; i += 1) { c.fillStyle = (i + Math.floor(t * 4)) % 2 ? "#ffe25f" : "#8a4a12"; for (const y of [-290, 290]) { c.beginPath(); c.arc(-500 + i * 40, y, 9, 0, 7); c.fill(); } }
    text(c, "GAME OVER", 0, -205, 96, { color: "#e5262e", edge: "#fff" });
    const up = part(t, OVER + 0.7, 18.2);
    text(c, points(this.score * up), 0, -55, 150, { color: "#ffb52e", edge: null, font: LED });
    if (t > 18.2) {
      if (record) text(c, "NEUER HIGHSCORE!", 0, 85, 92 * (1 + Math.sin(t * 9) * 0.03), { color: "#ffe25f", edge: "#b30d14" });
      else text(c, `HIGHSCORE  ${points(this.best)}`, 0, 85, 64, { color: "#ff8a1e", edge: null, font: LED });
      text(c, record && this.best ? `Bisher: ${points(this.best)}` : record ? "Der allererste!" : `Es fehlen nur ${points(this.best - this.score || 1)} Punkte`, 0, 180, 42, { edge: null, weight: 600 });
    }
    c.restore();
    if (t > 18.6 && t < 21.4) { hen(c, W / 2 + 640, 1066, { size: 2.2, dir: -1, helmet: true, flap: record ? t * 40 : 0, open: t % 0.9 < 0.3 ? 0.8 : 0 }); bubble(c, record ? "REKORD!!!" : "Noch mal! Noch mal!", W / 2 + 610, 860, part(t, 18.7, 18.9)); }
  }
}
Pinball.prototype.length = 22;
