// !marelle (backend/app/twitch_bot_marelle.py): the facecam fills the picture, a red circle goes around the face, and Rüdiger Rührei,
// the reporter chicken of the series, points at it with a stick and has a question for whoever typed the command.
import { FLOOR, H, W, clamp, mix, part, text } from "./chaos-base.js";

const LENGTH = 13, CIRCLE = 1.2, WALK = 2.0, HERE = 3.3, POINT = 3.7;   // seconds; LENGTH as in twitch_bot_chaos.py
const FIRST = 4.0, TURN = 6.6, SECOND = 6.9, NAME = 9.05, OFF = 12.0;   // his sentences: marelle-das.mp3 (2.2 s), marelle-2.mp3 (2.1 s), then the name
const CELL = [520, 640], PITCH = 0.94, INK = "#24140c", IMPACT = 'Impact, "Arial Black", "Segoe UI Black", sans-serif';   // PITCH: his voice in the series
const slam = (k) => mix(2.6, 1, clamp(k) ** 0.6);

export class Marelle {
  static cues = [[0, "swell-short"], [0.85, "boom"], [CIRCLE + 0.05, "alarm"], [WALK + 0.1, "cluck"], [POINT + 0.1, "pop"], [NAME, "boom"], [OFF, "swell-short"]];

  constructor(show) {
    this.length = LENGTH; this.name = String(show.name || ""); this.voice = /^[0-9a-f]{32}$/.test(show.voice || "") ? show.voice : "";
    const [x, y, size] = show.face || [50, 45, 50]; this.x = x / 100 * W; this.y = y / 100 * H; this.r = size / 200 * H; this.side = x > 55 ? -1 : 1;   // he stands where more room is
    this.loud = [];   // [from, volume 60 times a second], moves the beak
    if (typeof Image === "function") { this.sheet = new Image(); this.sheet.src = "/stream-media/ruediger.png"; }
  }

  /** zero: when the show begins, on the clock of performance.now(); that may be later. */
  begin(audio, _t, _id, zero) {
    if (!audio.sfxOn || !audio.ensure()) return () => {};
    const c = audio.ctx, playing = []; let over = false;
    const say = async (from, load, rate) => {
      const buffer = await load().catch(() => null); if (!buffer || over) return;
      const data = buffer.getChannelData(0), step = Math.floor(buffer.sampleRate / 60 * rate), curve = [];
      for (let i = 0; i < data.length; i += step) { let n = 0; for (let k = i; k < Math.min(i + step, data.length); k += 1) n += data[k] ** 2; curve.push(Math.sqrt(n / step)); }
      const top = Math.max(0.001, ...curve), heard = curve.filter((v) => v > top * 0.1), usual = Math.sqrt(heard.reduce((a, v) => a + v * v, 0) / heard.length);
      const late = (performance.now() - zero) / 1000 - from, src = c.createBufferSource(), g = c.createGain(); if (late * rate >= buffer.duration) return;
      this.loud.push([from, curve.map((v) => v / top)]);
      src.buffer = buffer; src.playbackRate.value = rate; g.gain.value = Math.min(4, 0.3 / usual); src.connect(g).connect(audio.fightBus());
      src.start(c.currentTime + Math.max(0, -late), Math.max(0, late * rate)); src.onended = () => { src.disconnect(); g.disconnect(); }; playing.push(src);
    };
    say(FIRST, () => audio.loadLoud("marelle-das"), 1); say(SECOND, () => audio.loadLoud("marelle-2"), 1);
    if (this.voice) say(NAME, () => fetch(`/api/stream-control/tts/${this.voice}`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status))).then((b) => c.decodeAudioData(b)), PITCH);
    return () => { over = true; for (const src of playing) { try { src.stop(); } catch { /* over already */ } } };
  }

  mouth(t) {
    for (const [from, curve] of this.loud) { const v = curve[Math.floor((t - from) * 60)]; if (t >= from && v !== undefined) return v > 0.5 ? 2 : v > 0.16 ? 1 : 0; }
    const talks = (t > FIRST && t < FIRST + 0.4) || (t > FIRST + 1.1 && t < FIRST + 2.2) || (t > SECOND && t < SECOND + 2) || (this.name && t > NAME && t < NAME + 0.8);
    return !this.loud.length && talks ? Math.floor(t * 9) % 3 : 0;
  }

  draw(c, t) {
    const out = part(t, OFF, OFF + 0.6);
    c.save(); c.globalAlpha = 1 - out; this.circle(c, t); c.restore();
    this.reporter(c, t); c.globalAlpha = 1 - out;
    const y = 962, x = W / 2 - this.side * 270, most = 1180;
    if (t > FIRST && t < TURN) { text(c, t < FIRST + 0.95 ? "Das …" : "Das … Das ist Marelle.", x, y, 82, { most }); }
    else if (t > SECOND && t < OFF + 0.6) {
      const named = this.name && t > NAME; text(c, "Was tippst du so dumme Befehle in den Chat", x, named ? 868 : y, named ? 54 : 64, { most });
      if (named) { const k = (t - NAME) / 0.16, s = slam(k), w = 14 * Math.exp(-(t - NAME) * 4); c.save(); c.globalAlpha *= clamp(k); c.translate(x + Math.sin(t * 90) * w, 976 + Math.cos(t * 70) * w); c.scale(s, s); text(c, `${this.name}?!`, 0, 0, 132, { font: IMPACT, weight: 400, color: "#ff3b30", most }); c.restore(); }
    }
    c.globalAlpha = 1;
  }

  circle(c, t) {   // drawn like with a thick marker, a bit more than once around
    const k = part(t, CIRCLE, CIRCLE + 0.7); if (!k) return;
    const beat = 1 + 0.025 * Math.sin(t * 7) * part(t, CIRCLE + 0.7, CIRCLE + 1), turns = Math.PI * 2 * 1.12;
    c.lineCap = c.lineJoin = "round";
    for (const [wide, color] of [[44, "rgba(0,0,0,0.45)"], [32, "#ff1a1a"]]) {
      c.strokeStyle = color; c.lineWidth = wide; c.beginPath();
      for (let i = 0; i <= 80 * k; i += 1) { const a = -2.2 + i / 80 * turns, r = this.r * beat * (1 + 0.06 * (i / 80) + 0.018 * Math.sin(a * 3)); c.lineTo(this.x + Math.cos(a) * r * 1.03, this.y + Math.sin(a) * r); }
      c.stroke();
    }
  }

  reporter(c, t) {
    if (t < WALK) return;
    const side = this.side, spot = W / 2 + side * 690, away = W / 2 + side * 1330, leaving = t > OFF, going = t < HERE || leaving;
    const x = leaving ? mix(spot, away, part(t, OFF, LENGTH - 0.1)) : mix(away, spot, clamp((t - WALK) / (HERE - WALK))), y = FLOOR + 4, talks = this.mouth(t);
    const asks = t > TURN && !leaving, cell = going ? 8 + Math.floor(t * 9) % 4 : asks && t > NAME + 1.2 && !talks ? 7 : (t * 0.31) % 1 < 0.035 ? 6 : talks + (asks ? 0 : 3);
    const flip = leaving ? side : -side, size = 1.02, bob = talks * 3;   // on the picture he looks to the right
    const hand = [x + flip * 148 * size, y - (274 + bob) * size], pointing = part(t, HERE + 0.1, POINT) * (1 - part(t, OFF - 0.3, OFF)), tap = t > POINT && t < TURN ? Math.max(0, Math.sin((t - POINT) * 9)) * 16 : 0;
    const goal = [this.x + side * (this.r * 0.82 - tap), this.y + this.r * 0.35], rest = [hand[0] + flip * 90, hand[1] - 430];   // the stick rests upright
    const tip = [mix(rest[0], goal[0], pointing), mix(rest[1], goal[1], pointing)], a = Math.atan2(tip[1] - hand[1], tip[0] - hand[0]), grip = [hand[0] + Math.cos(a) * 128, hand[1] + Math.sin(a) * 128];
    c.save(); c.translate(x, y - bob); c.scale(flip * size, size);
    if (this.sheet?.complete && this.sheet.naturalWidth) c.drawImage(this.sheet, (cell % 6) * CELL[0], Math.floor(cell / 6) * CELL[1], CELL[0], CELL[1], -260, -620, CELL[0], CELL[1]);
    c.restore();
    c.save(); c.lineCap = "round"; for (const [wide, color] of [[24, INK], [12, "#d9a55b"]]) { c.strokeStyle = color; c.lineWidth = wide; c.beginPath(); c.moveTo(grip[0] - Math.cos(a) * 34, grip[1] - Math.sin(a) * 34); c.lineTo(...tip); c.stroke(); }
    c.fillStyle = "#ff3b30"; c.strokeStyle = INK; c.lineWidth = 6; c.beginPath(); c.arc(tip[0], tip[1], 15, 0, 7); c.fill(); c.stroke();
    c.translate(...hand); c.rotate(a - Math.PI / 2); c.scale(3.8, 3.8); c.lineJoin = "round"; c.fillStyle = "#a86c33"; c.lineWidth = 5; c.beginPath(); c.moveTo(-10, -8); c.quadraticCurveTo(14, -6, 13, 20); c.quadraticCurveTo(10, 42, -2, 41); c.quadraticCurveTo(-14, 20, -10, -8); c.closePath(); c.fill(); c.stroke(); c.restore();
  }
}
