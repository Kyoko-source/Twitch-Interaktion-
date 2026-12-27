// The earthquake (escalation level 1, backend/app/twitch_bot_chaos.py): the facecam is shaken by the program, here the rest of the
// picture goes along: dust and plaster fall, the edge cracks, and some chickens lose their feet. The overlay itself shakes in CSS.
import { FLOOR, H, TAU, W, bubble, clamp, dice, hen, part, soft } from "./chaos-base.js";

const LENGTH = 7;
const force = (t) => soft(t / 3) * (1 - soft((t - 4.6) / 2.2));

export class Quake {
  static cues = [[0, "thunder-far"], [0.9, "swell-short"], [1.6, "creak"], [2.2, "boom"], [2.5, "cluck"], [2.9, "glass"], [3.2, "boom"], [3.7, "cluck"], [4.1, "boom"], [4.4, "creak"], [5.6, "cluck"], [6.2, "pop"]];

  draw(c, t) {
    const k = force(t), out = 1 - part(t, 6.4, LENGTH), dx = (Math.sin(t * 43) + Math.sin(t * 61)) * 9 * k, dy = (Math.sin(t * 53 + 1) + Math.sin(t * 71)) * 8 * k;
    c.save(); c.translate(dx, dy);
    c.globalAlpha = out; c.lineCap = c.lineJoin = "round";
    for (let i = 0; i < 9; i += 1) {   // cracks from the edge
      const grow = part(t, 1.6 + i * 0.22, 3.4 + i * 0.22), top = i % 3 !== 2; if (!grow) continue;
      let x = 120 + dice(i) * (W - 240), y = top ? -10 : H + 10; const steps = 7, way = top ? 1 : -1, points = [[x, y]];
      for (let n = 1; n <= steps * grow; n += 1) { x += (dice(i * 9 + n) - 0.5) * 95; y += way * (20 + dice(i * 5 + n) * 34); points.push([x, y]); }
      for (const [wide, color] of [[11, "rgba(0,0,0,0.75)"], [3, "rgba(255,255,255,0.8)"]]) { c.lineWidth = wide; c.strokeStyle = color; c.beginPath(); points.forEach(([px, py], n) => (n ? c.lineTo(px, py) : c.moveTo(px, py))); c.stroke(); }
    }
    for (let i = 0; i < 46; i += 1) {   // plaster
      const at = 1.2 + dice(i + 3) * 3.6, f = t - at; if (f < 0 || f > 1.7) continue;
      const size = 8 + dice(i * 3) * 26; c.save(); c.translate(dice(i * 7) * W + f * (dice(i) - 0.5) * 90, -30 + f * f * 520); c.rotate(f * (dice(i + 9) - 0.5) * 9);
      c.fillStyle = ["#d9d2c3", "#b9b0a0", "#8f8779"][i % 3]; c.strokeStyle = "rgba(0,0,0,0.5)"; c.lineWidth = 2; c.beginPath();
      for (let n = 0; n < 6; n += 1) { const a = (n / 6) * TAU, r = size * (0.7 + dice(i * 11 + n) * 0.5); c.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
      c.closePath(); c.fill(); c.stroke(); c.restore();
    }
    for (let i = 0; i < 18; i += 1) {   // dust along the floor
      const p = (t * 0.35 + dice(i)) % 1, x = dice(i * 5) * W, y = H - p * 130, r = 90 + p * 170, cloud = c.createRadialGradient(x, y, 0, x, y, r);
      cloud.addColorStop(0, "rgba(207,196,174,0.75)"); cloud.addColorStop(1, "rgba(207,196,174,0)"); c.globalAlpha = k * Math.sin(p * Math.PI); c.fillStyle = cloud; c.fillRect(x - r, y - r, r * 2, r * 2);
    }
    c.globalAlpha = out;
    [330, 760, 1240, 1620].forEach((x, i) => {   // they stand, wobble, and one after the other falls over
      const falls = part(t, 2.4 + i * 0.35, 2.8 + i * 0.35), up = part(t, 5.6 + i * 0.12, 6), side = i % 2 ? 1 : -1, come = part(t, 0, 0.5);
      const lies = falls * (1 - up);
      hen(c, x + Math.sin(t * 31 + i) * 9 * k, FLOOR + (1 - come) * 170 - Math.abs(Math.sin(t * 19 + i)) * 26 * k * (1 - lies) - lies * 48, { size: 1.5, dir: side, color: ["#fff6e5", "#c9743a", "#f2c14e", "#e8e8ee"][i], tilt: Math.sin(t * 15 + i) * 0.2 * k + lies * 1.45, flap: k > 0.2 ? t * 45 + i : 0, open: k * Math.abs(Math.sin(t * 9 + i)), look: Math.sin(t * 12 + i) * 1.6 * k, sweat: k > 0.4 ? t : 0 });
    });
    c.restore();
    c.save(); c.globalAlpha = out; bubble(c, "WAAAH!", 760, 850, clamp(part(t, 1.7, 1.9) - part(t, 3.1, 3.3))); bubble(c, "Wer hat hier so viel Geld?!", 1240, 850, clamp(part(t, 3.5, 3.7) - part(t, 5.4, 5.6))); bubble(c, "… geht's weiter?", 760, 850, clamp(part(t, 5.9, 6.1) - part(t, 6.7, 6.9))); c.restore();
  }
}
Quake.prototype.length = LENGTH;
