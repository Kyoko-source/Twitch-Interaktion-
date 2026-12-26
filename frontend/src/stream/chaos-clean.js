// The cleaning chicken: it stands behind the screen, wipes it from the inside, breathes on it, draws a heart, and slips off.
import { H, W, bubble, clamp, dice, mix, part, soft, text } from "./chaos-base.js";

const CX = W / 2, FOG = [CX, 430];
const BRUSH = 105;
/** The sponge: in bows from left to right over the whole picture. */
const wipe = (k) => [mix(170, W - 170, k), H * 0.47 + Math.sin(k * Math.PI * 9) * H * 0.4];
const heart = (k) => { const a = k * Math.PI * 2, s = 13.5; return [FOG[0] + 16 * s * Math.sin(a) ** 3, FOG[1] - 10 - s * (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a))]; };

export class Clean {
  static cues = [[0.3, "cluck"], [1.4, "peck"], [1.65, "peck"], ...Array.from({ length: 9 }, (_, i) => [2.3 + i * 0.42, "wipe"]), [6.4, "squeak"], [8.4, "star"], [9, "breath"], ...[10.4, 10.9, 11.4, 11.9].map((at) => [at, "wipe"]), [13.4, "splat"], [13.8, "squeak"], [15.6, "boom"], [16.1, "cluck"]];

  layer(name) { const el = (this[name] = this[name] || document.createElement("canvas")); if (el.width !== W) { el.width = W; el.height = H; } const g = el.getContext("2d"); g.globalCompositeOperation = "source-over"; g.globalAlpha = 1; g.clearRect(0, 0, W, H); return g; }

  /** From the front; (x, y): the middle of its head. left, right: where its wings touch the glass. */
  hen(c, x, y, { left = null, right = null, size = 1, flat = 0, open = 0, look = [0, 0], blink = false, tilt = 0 }) {
    const wing = (side, to) => {
      const sx = x + side * 165 * size, sy = y + 250 * size, [ex, ey] = to || [x + side * 225 * size, y + 430 * size];
      c.strokeStyle = "#28160a"; c.lineCap = "round"; c.lineWidth = 92 * size; const bend = [(sx + ex) / 2 + side * 90 * size, (sy + ey) / 2 + 60 * size];
      c.beginPath(); c.moveTo(sx, sy); c.quadraticCurveTo(...bend, ex, ey); c.stroke(); c.strokeStyle = "#f2e4cb"; c.lineWidth = 78 * size; c.stroke();
      if (to) for (let i = -1; i <= 1; i += 1) { c.save(); c.translate(ex, ey); c.rotate(Math.atan2(ey - bend[1], ex - bend[0]) + i * 0.45); c.fillStyle = "#f2e4cb"; c.strokeStyle = "#28160a"; c.lineWidth = 6; c.beginPath(); c.ellipse(38 * size, 0, 40 * size, 17 * size, 0, 0, 7); c.fill(); c.stroke(); c.restore(); }
    };
    c.save(); c.lineJoin = "round";
    c.fillStyle = "#fff6e5"; c.strokeStyle = "#28160a"; c.lineWidth = 8;
    c.beginPath(); c.moveTo(x - 96 * size, y + 60 * size); c.bezierCurveTo(x - 260 * size, y + 260 * size, x - 260 * size, y + 640 * size, x, y + 660 * size); c.bezierCurveTo(x + 260 * size, y + 640 * size, x + 260 * size, y + 260 * size, x + 96 * size, y + 60 * size); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = "#4aa3e0"; c.beginPath(); c.moveTo(x - 120 * size, y + 250 * size); c.lineTo(x + 120 * size, y + 250 * size); c.lineTo(x + 170 * size, y + 640 * size); c.lineTo(x - 170 * size, y + 640 * size); c.closePath(); c.fill(); c.stroke();   // apron
    text(c, "PUTZTEAM", x, y + 330 * size, 38 * size, { edge: null });
    c.translate(x, y); c.rotate(tilt); c.scale(size * (1 + flat * 0.16), size * (1 - flat * 0.06));
    c.fillStyle = "#e23b3b"; for (const [dx, dy, r] of [[-34, -112, 26], [2, -128, 31], [38, -110, 25]]) { c.beginPath(); c.arc(dx, dy, r, 0, 7); c.fill(); c.stroke(); }
    c.fillStyle = "#fff6e5"; c.beginPath(); c.ellipse(0, 0, 112, 112, 0, 0, 7); c.fill(); c.stroke();
    c.fillStyle = "#ff5a8a"; c.beginPath(); c.moveTo(-108, -34); c.quadraticCurveTo(0, -108, 108, -34); c.lineTo(103, -62); c.quadraticCurveTo(0, -140, -103, -62); c.closePath(); c.fill(); c.stroke();   // headscarf
    c.fillStyle = "#fff"; for (let i = -2; i <= 2; i += 1) { c.beginPath(); c.arc(i * 38, -86 + Math.abs(i) * 12, 6, 0, 7); c.fill(); }
    for (const s of [-1, 1]) {
      if (blink) { c.lineWidth = 8; c.beginPath(); c.arc(s * 46, -6, 20, 0.2, Math.PI - 0.2); c.stroke(); continue; }
      c.fillStyle = "#fff"; c.beginPath(); c.ellipse(s * 46, -10, 28 + flat * 8, 32 + flat * 8, 0, 0, 7); c.fill(); c.lineWidth = 6; c.stroke(); c.fillStyle = "#1c1410"; c.beginPath(); c.arc(s * 46 + look[0] * 12, -10 + look[1] * 14, 13 - flat * 5, 0, 7); c.fill();
    }
    c.lineWidth = 6; c.fillStyle = "#e23b3b"; for (const s of [-1, 1]) { c.beginPath(); c.ellipse(s * 15, 82 + open * 16, 14, 24, 0, 0, 7); c.fill(); c.stroke(); }
    if (open) { c.fillStyle = "#7c1d1d"; c.beginPath(); c.ellipse(0, 42, 30, 12 + open * 26, 0, 0, 7); c.fill(); c.stroke(); }
    c.fillStyle = "#f5a623"; const wide = 34 + flat * 26;
    c.beginPath(); c.moveTo(-wide, 32); c.quadraticCurveTo(0, 0, wide, 32); c.quadraticCurveTo(0, 60 - open * 22 + flat * 10, -wide, 32); c.closePath(); c.fill(); c.stroke();
    if (open) { c.beginPath(); c.moveTo(-26, 48 + open * 22); c.quadraticCurveTo(0, 78 + open * 24, 26, 48 + open * 22); c.closePath(); c.fill(); c.stroke(); }
    if (flat) { c.fillStyle = "rgba(255,120,120,0.55)"; for (const s of [-1, 1]) { c.beginPath(); c.ellipse(s * 82, 30, 24, 17, 0, 0, 7); c.fill(); } }
    c.restore(); wing(-1, left); wing(1, right);
  }

  /** Foam where the sponge has been, until the rubber takes it off again. */
  foam(c, t) {
    if (t < 2.2 || t > 8.4) return;
    const g = this.layer("suds"), k = part2(t, 2.2, 6), n = Math.floor(k * 240);
    g.strokeStyle = "rgba(235,248,255,0.62)"; g.lineWidth = BRUSH * 2; g.lineCap = g.lineJoin = "round"; g.beginPath(); for (let i = 0; i <= n; i += 1) g.lineTo(...wipe(i / 240)); g.stroke();
    for (let i = 0; i < n; i += 1) { const [x, y] = wipe(i / 240), bx = x + (dice(i) - 0.5) * 190, by = y + (dice(i + 500) - 0.5) * 190 + clamp(t - 2.2 - (i / 240) * 3.8, 0, 4) * 14, r = 9 + dice(i + 900) * 24; g.fillStyle = "rgba(255,255,255,0.75)"; g.beginPath(); g.arc(bx, by, r, 0, 7); g.fill(); g.strokeStyle = "rgba(140,205,255,0.8)"; g.lineWidth = 2.5; g.stroke(); }
    if (t > 6.4) { g.clearRect(0, 0, W, mix(-30, H + 40, part(t, 6.4, 8.2))); }
    c.drawImage(this.suds, 0, 0);
  }

  draw(c, t) {
    const come = part(t, 0, 1), home = 470;
    let x = CX, y = mix(H + 260, home, come), how = { look: [0, 0.2], blink: t % 2.3 < 0.12 }, sponge = null, rubber = null;
    if (t > 1.2 && t < 2.1) { const k = [1.4, 1.65].some((at) => t > at - 0.05 && t < at + 0.08); how.right = [CX + 260, 420 - (k ? 14 : 0)]; how.look = [0, 0]; }
    if (t >= 2.1 && t < 6.1) { const k = part2(t, 2.2, 6); sponge = wipe(k); x = mix(CX, clamp(sponge[0], 420, W - 420), part(t, 2.1, 2.6) * (1 - part(t, 5.7, 6.1))); y = home + 60; how.right = sponge; how.look = [(sponge[0] - x) / 500, (sponge[1] - y) / 400]; how.blink = false; }
    if (t >= 6.1 && t < 8.4) { const top = mix(-30, H + 40, part(t, 6.4, 8.2)); rubber = top; how.left = [CX - 260, top + 20]; how.right = [CX + 260, top + 20]; how.look = [0, (top - home) / 500]; y = home + 60 * (1 - part(t, 8, 8.4)); }
    if (t >= 8.8 && t < 10.1) { how.open = Math.sin(part2(t, 8.8, 10.1) * Math.PI); how.size = 1 + how.open * 0.12; how.blink = false; how.look = [0, 0]; }
    if (t >= 10.2 && t < 12.6) { const p = heart(part(t, 10.3, 12.3)); how.right = [p[0] + 8, p[1] + 46]; x = CX + 120 * part(t, 10.2, 10.5); y = home + 150 * part(t, 10.2, 10.6); how.look = [(p[0] - x) / 260, (p[1] - y) / 260]; how.blink = false; }
    if (t >= 12.6 && t < 13.4) { x = mix(CX + 120, CX, part(t, 12.6, 12.9)); y = mix(home + 150, home + 40, part(t, 12.6, 13)); how.tilt = 0.12 * Math.sin(t * 8); how.blink = true; }
    if (t >= 13.4) {   // leans against it, holds for a moment, slips
      const slip = clamp((t - 13.8) / 1.8); how.flat = part(t, 13.35, 13.5); how.blink = false; how.look = [Math.sin(t * 3) * 0.3, -0.8 + slip]; y = home + 40 + (slip ** 1.5 + Math.sin(slip * 40) * 0.008 * (1 - slip)) * 900; how.tilt = -0.1 - slip * 0.35; x = CX + slip * 40;
      how.left = [x - 330, y - 120]; how.right = [x + 330, y - 150]; how.size = 1.12;
    }
    c.fillStyle = `rgba(190,225,255,${0.1 * come * (1 - part(t, 16, 17))})`; c.fillRect(0, 0, W, H);   // you can see that there is glass
    if (t < 15.8) this.hen(c, x, y, how);
    this.foam(c, t);
    if (sponge) { c.save(); c.translate(...sponge); c.rotate(Math.sin(t * 9) * 0.3); c.fillStyle = "#ffd23e"; c.strokeStyle = "#8a5a00"; c.lineWidth = 7; c.fillRect(-85, -52, 170, 104); c.strokeRect(-85, -52, 170, 104); c.fillStyle = "#e0a81c"; for (let i = 0; i < 9; i += 1) { c.beginPath(); c.arc(-64 + dice(i) * 128, -34 + dice(i + 40) * 68, 6 + dice(i + 80) * 7, 0, 7); c.fill(); } c.restore(); }
    if (rubber !== null && t > 6.3 && t < 8.3) { c.fillStyle = "#c9ced8"; c.strokeStyle = "#3b404d"; c.lineWidth = 6; c.fillRect(30, rubber - 14, W - 60, 34); c.strokeRect(30, rubber - 14, W - 60, 34); c.fillStyle = "#17171c"; c.fillRect(30, rubber + 20, W - 60, 12); }
    if (t > 7.6 && t < 9.2) for (let i = 0; i < 12; i += 1) { const a = clamp(Math.sin((t - 7.6 - dice(i) * 0.7) * 4)), s = 34 * a, px = 140 + dice(i + 5) * 1640, py = 110 + dice(i + 25) * 820; c.fillStyle = "#fff"; c.beginPath(); c.moveTo(px, py - s); c.quadraticCurveTo(px, py, px + s, py); c.quadraticCurveTo(px, py, px, py + s); c.quadraticCurveTo(px, py, px - s, py); c.quadraticCurveTo(px, py, px, py - s); c.fill(); }
    this.mist(c, t, x, y);
    if (t > 0.9 && t < 2.1) bubble(c, "Ihh, wie sieht's hier denn aus!", CX - 60, 300, part(t, 0.9, 1.1));
    if (t > 8.2 && t < 8.9) bubble(c, "Blitzblank!", CX, 300, part(t, 8.2, 8.35));
    if (t > 12.6 && t < 13.4) bubble(c, "Für Marelle!", x + 270, 500, part(t, 12.6, 12.8));
    if (t > 16) bubble(c, "Nix passiert …", CX, H - 40, part(t, 16, 16.2) - part(t, 16.8, 17));
  }

  /** The breath on the glass, the heart in it, and the trace of its face. */
  mist(c, t, x, y) {
    if (t < 9) return;
    const g = this.layer("fog"), k = part(t, 9, 10.1), size = 520 * k;
    const cloud = g.createRadialGradient(...FOG, 10, ...FOG, Math.max(size, 11)); cloud.addColorStop(0, "rgba(238,247,252,0.86)"); cloud.addColorStop(0.65, "rgba(238,247,252,0.74)"); cloud.addColorStop(1, "rgba(238,247,252,0)");
    g.fillStyle = cloud; g.fillRect(0, 0, W, H); g.globalCompositeOperation = "destination-out"; g.lineCap = g.lineJoin = "round";
    if (t > 10.3) { const n = Math.floor(part(t, 10.3, 12.3) * 80); g.lineWidth = 40; g.beginPath(); for (let i = 0; i <= n; i += 1) g.lineTo(...heart(i / 80)); g.stroke(); }
    if (t > 13.8) { g.globalAlpha = 0.85; g.lineWidth = 170; g.beginPath(); g.moveTo(CX, 520); g.lineTo(x, Math.max(y, 521)); g.stroke(); g.lineWidth = 60; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(CX + s * 330, 370); g.lineTo(x + s * 330, Math.max(371, y - 130)); g.stroke(); } }
    c.save(); c.globalAlpha = 1 - soft((t - 15.6) / 1.2); c.drawImage(this.fog, 0, 0); c.restore();
  }
}
const part2 = (t, from, to) => clamp((t - from) / (to - from));   // even speed
Clean.prototype.length = 17;
