// The escalation level on stream (backend/app/twitch_bot_escalation.py), on one 1920x1080 canvas. Announcement: a speedometer jumps to the
// new stage and slams it into the picture. Stage 10: alarm and error windows around crash, Huhnzilla and zombies, then the names.
// Everything depends only on t. No flashing of the whole picture (seizures): the force comes from shaking and slamming.
import { FLOOR, H, TAU, W, bubble, clamp, dice, hen, mix, part, text } from "./chaos-base.js";

export const HELLO = 5.5, CARD = 11;   // as in twitch_bot_escalation.py
const IMPACT = 'Impact, "Arial Black", "Segoe UI Black", sans-serif';
export const COLORS = ["#5b6472", "#37d67a", "#7be04a", "#c3e03c", "#ffd93b", "#ffb52e", "#ff8f2b", "#ff6a2a", "#ff4331", "#f01f3f", "#ff1030"];
const SLAM = 2.1, WINDOWS = HELLO + 17;   // the zombies are there
const ERRORS = ["Zu viel Liebe im Chat", "Marelle.exe reagiert nicht mehr", "Körner fehlen", "Huhn frisst Kabel", "Panik.dll wurde gefunden", "Eskalation: kein Limit", "Bitte nicht noch mehr Bits", "Bildschirm ist zu klein"];

const angle = (n) => Math.PI * (1 + n / 10);   // 0 left, 10 right
const back = (k) => { k = clamp(k) - 1; return 1 + k * k * (2.7 * k + 1.7); };   // shoots over the goal and comes back

export class EscalationScene {
  constructor(show) { Object.assign(this, show); this.name = String(show.name || "Jemand"); this.huge = this.level >= 10; }

  /** [second, sound, options] */
  cues() {
    const l = this.level, f = (name, gain = 0.8, rate = 1) => ["fight", { name, gain, rate }];
    const list = [[0, "alarm"], [0.55, "alarm"], [0.8, "swell"], [SLAM, ...f("blast", 0.45 + l * 0.045)], [SLAM + 0.05, "boom"], [SLAM + 0.5, l >= 5 ? "star" : "cheer"]];
    if (l >= 7) list.push([1.1, "alarm"], [1.65, "alarm"], [SLAM + 0.15, "glass"]);
    if (this.huge) list.push([SLAM + 0.3, ...f("roar", 0.9, 0.85)], [3.2, "siren"], [4.6, ...f("stomp", 0.9)], [WINDOWS + 4, "honk"], [WINDOWS + 16, "honk"], [WINDOWS + 29, "honk"], [WINDOWS + 42, "honk"]);
    return list.sort((a, b) => a[0] - b[0]);
  }

  draw(c, t, card = null, monster = null) {
    c.clearRect(0, 0, W, H);
    if (card !== null) { this.end(c, card); return; }
    if (t < HELLO) this.hello(c, t);
    else if (this.huge) { this.alarm(c, t); if (monster && t > WINDOWS - 1) this.monster(c, t, monster); }
  }

  stripes(c, y, t, up) {   // warning tape
    c.save(); c.translate(0, y); c.fillStyle = "#14110c"; c.fillRect(-60, 0, W + 120, 74); c.beginPath(); c.rect(-60, 8, W + 120, 58); c.clip();
    c.fillStyle = this.level >= 7 ? "#ff3b30" : "#ffc821"; const go = (t * 130 * (up ? 1 : -1)) % 120;
    for (let x = -240; x < W + 240; x += 120) { c.beginPath(); c.moveTo(x + go, 74); c.lineTo(x + go + 60, 74); c.lineTo(x + go + 120, 0); c.lineTo(x + go + 60, 0); c.closePath(); c.fill(); }
    c.restore();
  }

  hello(c, t) {
    const l = this.level, color = COLORS[l], come = part(t, 0, 0.45), go = part(t, HELLO - 0.5, HELLO), alpha = come * (1 - go), hit = t - SLAM;
    const shake = (hit > 0 ? (14 + l * 3) * Math.exp(-hit * 3.2) + (this.huge ? 7 : l * 0.35) : (t / SLAM) * l * 0.7), dx = Math.sin(t * 91) * shake, dy = Math.cos(t * 77) * shake;
    c.save(); c.globalAlpha = alpha;
    const dark = c.createRadialGradient(W / 2, H / 2, 200, W / 2, H / 2, 1150); dark.addColorStop(0, "rgba(12,9,20,0.78)"); dark.addColorStop(1, l >= 7 ? "rgba(70,4,12,0.93)" : "rgba(12,9,20,0.9)");
    c.fillStyle = dark; c.fillRect(0, 0, W, H); c.translate(dx, dy);
    this.stripes(c, mix(-90, 46, come), t, true); this.stripes(c, mix(H + 20, H - 120, come), t, false);
    if (hit > 0) {   // rays behind the number
      c.save(); c.translate(W / 2, 560); c.rotate(t * 0.12); c.globalAlpha = alpha * 0.2 * part(hit, 0, 0.3); c.fillStyle = color;
      for (let i = 0; i < 16; i += 1) { c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, 1300, (i / 16) * TAU, ((i + 0.5) / 16) * TAU); c.closePath(); c.fill(); }
      c.restore();
    }
    text(c, "ESKALATIONSSTUFE", W / 2, 186, 104, { font: IMPACT, weight: 400, color: "#fff", edge: "#0b0812" });
    this.gauge(c, t, hit, alpha);
    if (hit > 0) {
      const k = clamp(hit / 0.16), size = mix(1500, this.huge ? 480 : 430, k);
      c.save(); c.globalAlpha = alpha * k; if (k === 1) { c.shadowColor = color; c.shadowBlur = 60; } text(c, String(l), W / 2, 600, size, { font: IMPACT, weight: 400, color, edge: "#0b0812" }); c.restore();
      const ring = clamp(hit / 0.7); if (ring < 1) { c.strokeStyle = color; c.globalAlpha = alpha * (1 - ring); c.lineWidth = 40 * (1 - ring); c.beginPath(); c.arc(W / 2, 600, 200 + ring * 1100, 0, 7); c.stroke(); }
      for (let i = 0; i < 26 + l * 4; i += 1) {   // sparks
        const a = dice(i) * TAU, v = 500 + dice(i * 3) * 1100, d = v * (1 - Math.exp(-hit * 2.2)) * 0.8, life = 1 - hit / (0.9 + dice(i * 5) * 1.4); if (life <= 0) continue;
        c.save(); c.globalAlpha = alpha * life; c.translate(W / 2 + Math.cos(a) * d, 600 + Math.sin(a) * d * 0.75 + hit * hit * 130); c.rotate(a + hit * 5); c.fillStyle = i % 3 ? color : "#fff3c4"; c.fillRect(-14, -4, 28, 8); c.restore();
      }
      c.globalAlpha = alpha;
      const wide = part(hit, 0.3, 0.6), big = this.huge ? 1 + 0.03 * Math.sin(t * 9) : 1;
      c.save(); c.translate(W / 2, 858); c.scale(mix(1.6, 1, wide) * big, mix(1.6, 1, wide) * big); c.globalAlpha = alpha * wide; text(c, String(this.title || ""), 0, 0, 92, { font: IMPACT, weight: 400, color: "#fff", edge: "#0b0812", most: 1500 }); c.restore();
      c.save(); c.globalAlpha = alpha * part(hit, 0.6, 0.9); text(c, `💜 ${this.name} · ${this.what}`, W / 2, 928, 44, { color: "#ffe27a", edge: "#0b0812", most: 1500 }); c.restore();
    }
    c.restore();
  }

  gauge(c, t, hit, alpha) {
    const x = W / 2, y = 742, r = 380, fade = alpha * (hit > 0 ? 1 - 0.72 * part(hit, 0, 0.3) : 1);
    const n = mix(this.was || 0, this.level, back((t - 0.7) / 1.3)) + Math.sin(t * 40) * 0.05 * this.level * part(t, 0.7, 2);
    c.save(); c.globalAlpha = fade; c.lineCap = "butt";
    for (let i = 0; i < 10; i += 1) { c.strokeStyle = n >= i + 0.5 ? COLORS[i + 1] : "rgba(255,255,255,0.16)"; c.lineWidth = 74; c.beginPath(); c.arc(x, y, r, angle(i) + 0.02, angle(i + 1) - 0.02); c.stroke(); const a = angle(i + 0.5); text(c, String(i + 1), x + Math.cos(a) * (r + 68), y + Math.sin(a) * (r + 68), 42, { color: "#fff", edge: "#0b0812" }); }
    if (this.huge && hit > 0) { c.translate(x + hit * 500, y - hit * 900 + hit * hit * 900); c.rotate(hit * 9); } else { c.translate(x, y); c.rotate(angle(clamp(n, 0, 10.4) - 0.5 * clamp(n))); }   // at stage 10 the needle breaks off
    c.fillStyle = "#fff"; c.strokeStyle = "#0b0812"; c.lineWidth = 6; c.beginPath(); c.moveTo(0, -16); c.lineTo(r - 20, 0); c.lineTo(0, 16); c.closePath(); c.stroke(); c.fill(); c.beginPath(); c.arc(0, 0, 32, 0, 7); c.fill(); c.stroke();
    c.restore();
  }

  /** Around the fight: a breathing red edge, and error windows that leave a trail like on an old computer. The middle stays free. */
  alarm(c, t) {
    const k = part(t, WINDOWS - 2, WINDOWS); if (!k) return;
    const glow = 0.3 + 0.14 * Math.sin(t * 2.4), edge = c.createRadialGradient(W / 2, H / 2, 760, W / 2, H / 2, 1130);
    edge.addColorStop(0, "rgba(255,16,48,0)"); edge.addColorStop(1, `rgba(255,16,48,${glow * k})`); c.fillStyle = edge; c.fillRect(0, 0, W, H);
    for (let i = 0; i < 4; i += 1) {   // four windows, one after the other, each with its trail
      const f = t - WINDOWS - 4 - i * 12.6; if (f < 0 || f > 9) continue;
      const left = i % 2 === 0, steps = Math.min(22, Math.floor(f * 9)), out = 1 - part(f, 7.6, 9);
      c.save(); c.globalAlpha = out;
      for (let n = 0; n <= steps; n += 1) this.window(c, (left ? 14 : W - 236) + Math.sin(n * 0.42 + i) * 9, 190 + n * 21, ERRORS[(i * 2 + (f > 4 ? 1 : 0)) % ERRORS.length], n === steps);
      c.restore();
    }
  }

  window(c, x, y, words, top) {
    c.fillStyle = "#ece9d8"; c.strokeStyle = "#0a3fae"; c.lineWidth = 4; c.fillRect(x, y, 222, 118); c.strokeRect(x, y, 222, 118); c.fillStyle = "#1458d6"; c.fillRect(x, y, 222, 28);
    c.fillStyle = "#e0432a"; c.fillRect(x + 195, y + 3, 24, 22);
    if (!top) return;
    text(c, "FEHLER", x + 10, y + 15, 17, { align: "left", edge: null }); text(c, "×", x + 207, y + 13, 24, { edge: null });
    c.fillStyle = "#e0232e"; c.beginPath(); c.arc(x + 28, y + 72, 17, 0, 7); c.fill(); text(c, "×", x + 28, y + 70, 30, { edge: null });
    text(c, words, x + 54, y + 72, 19, { align: "left", edge: null, color: "#111", weight: 600, most: 160 });
  }

  /** Huhnzilla stands behind the zombies, so its life and what has to be written are shown here again. monster: { hp, what, until, long }, until on the clock of performance.now(). */
  monster(c, t, monster) {
    const left = monster.what ? clamp((monster.until - performance.now()) / 1000 / (monster.long || 1)) : 0, calls = left > 0, x = 630, w = 900, y = calls ? 926 : 990, h = calls ? 128 : 64;
    c.save(); if (calls) c.translate(Math.sin(t * 38) * 3, Math.sin(t * 31) * 3);
    c.fillStyle = calls ? "rgba(120,6,22,0.94)" : "rgba(12,9,20,0.86)"; c.strokeStyle = calls ? "#ffd93b" : "#ff4331"; c.lineWidth = 5; c.beginPath(); if (c.roundRect) c.roundRect(x, y, w, h, 18); else c.rect(x, y, w, h); c.fill(); c.stroke();
    if (calls) {
      text(c, monster.what === "laser" ? "🔥 HUHNZILLA-LASER! Schreib !ducken" : "🦶 HUHNZILLA STAMPFT! Schreib !springen", x + w / 2, y + 52, 46, { most: w - 50 });
      c.fillStyle = "rgba(0,0,0,0.5)"; c.fillRect(x + 28, y + 94, w - 56, 14); c.fillStyle = "#ffd93b"; c.fillRect(x + 28, y + 94, (w - 56) * left, 14);
    } else {
      text(c, "🦖 HUHNZILLA", x + 26, y + 33, 32, { align: "left" }); c.fillStyle = "rgba(255,255,255,0.16)"; c.fillRect(x + 320, y + 20, w - 350, 24); c.fillStyle = "#ff4331"; c.fillRect(x + 320, y + 20, (w - 350) * clamp(monster.hp / 100), 24);
    }
    c.restore();
  }

  end(c, t) {
    const alpha = part(t, 0, 0.6) * (1 - part(t, CARD - 0.8, CARD)); c.save(); c.globalAlpha = alpha;
    const dark = c.createLinearGradient(0, 0, 0, H); dark.addColorStop(0, "rgba(12,9,20,0.93)"); dark.addColorStop(0.72, "rgba(12,9,20,0.82)"); dark.addColorStop(1, "rgba(12,9,20,0.35)"); c.fillStyle = dark; c.fillRect(0, 0, W, H);
    text(c, "ESKALATION ÜBERLEBT", W / 2, 170, mix(190, 128, back(t / 0.5)), { font: IMPACT, weight: 400, color: "#ffd93b", edge: "#0b0812", most: 1700 });
    text(c, "Schuld daran sind:", W / 2, 292, 46, { edge: "#0b0812" });
    (this.top || []).forEach(([name, points], i) => {
      const k = back((t - 1 - i * 0.45) / 0.5); if (t < 1 + i * 0.45) return;
      c.save(); c.translate(W / 2, 400 + i * 118); c.scale(k, k); c.fillStyle = ["#c79210", "#7f8894", "#96562a"][i]; c.beginPath(); if (c.roundRect) c.roundRect(-560, -48, 1120, 96, 26); else c.rect(-560, -48, 1120, 96); c.fill();
      text(c, ["🥇", "🥈", "🥉"][i], -500, 2, 54, { edge: null }); text(c, String(name), -440, 2, 54, { align: "left", edge: "#0b0812", most: 640 }); text(c, `${Number(points).toLocaleString("de-DE")} Punkte`, 525, 2, 40, { align: "right", edge: "#0b0812", most: 330 }); c.restore();
    });
    c.globalAlpha = alpha * part(t, 2.6, 3); text(c, "Der Pegel fängt von vorne an. Oder?", W / 2, 770, 40, { edge: "#0b0812", color: "#d9cff5" });
    c.globalAlpha = alpha;
    [560, 960, 1360].forEach((x, i) => hen(c, x, FLOOR, { size: 1.7, dir: i === 2 ? -1 : 1, color: ["#fff6e5", "#c9743a", "#f2c14e"][i], tilt: Math.sin(t * 2 + i) * 0.05, sweat: t, look: Math.sin(t * 1.4 + i) * 1.6, open: Math.abs(Math.sin(t * 3 + i)) * 0.35 }));
    bubble(c, "Nie wieder.", 560, 860, clamp(part(t, 3.4, 3.6) - part(t, 6, 6.2))); bubble(c, "Nochmal!", 1360, 860, clamp(part(t, 6.2, 6.4) - part(t, 9.6, 9.8)));
    c.restore();
  }
}
