// !of (backend/app/twitch_bot_of.py): a little film about whoever typed it. Seen from behind at the PC, the search on KyokoSearch, the
// page that loads until the internet breaks down, then through the webcam: pimples, greasy hair, the SEK in the door, a blanket
// over the camera, and the last words. The person is made up and always looks the same.
import { FONT, H, TAU, W, bubble, clamp, dice, hen, mix, part, soft, text } from "./chaos-base.js";

const LENGTH = 36, OUT = 32.6;                                  // seconds, as in twitch_bot_chaos.py and twitch_bot_of.py
const BROWSER = 3.2, OPEN = 4.0, TYPE = 5.4, ENTER = 10.5, PAGE = 10.9, STUCK = 14.4, CRASH = 15.6, CAM = 18.6;
const BANG = 23.0, IN = 23.4, HANDS = 24.6, GRAB = 26.2, GONE = 27.8, CLOSE = 28.2, BLANKET = 29.4, WORDS = 30.4, BYE = 31.7;
const QUERY = "Marelle OF Hot Pics Free Download", LAST = ["Free Robux", "How to get Girlfriend", "Wie lange holt Papa noch Milch", "Liebt Mama mich wirklich", "Darknet free money buy"];
const INK = "#1b1729", SKIN = "#e9c9a4", HAIR = "#4a3a22", IMPACT = 'Impact, "Arial Black", "Segoe UI Black", sans-serif', STEP = (ENTER - 0.7 - TYPE) / QUERY.length;
const LOGO = ["#ff4fa3", "#9146ff", "#2f8cff", "#ffb52e", "#37c46a"], plain = { align: "left", edge: null, color: "#2b2a33", weight: 500 };

const box = (c, x, y, w, h, r, fill, edge = null, wide = 5) => { c.beginPath(); if (c.roundRect) c.roundRect(x, y, w, h, r); else c.rect(x, y, w, h); if (fill) { c.fillStyle = fill; c.fill(); } if (edge) { c.strokeStyle = edge; c.lineWidth = wide; c.stroke(); } };
const oval = (c, x, y, rx, ry, fill, edge = INK, wide = 6) => { c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, 7); c.fillStyle = fill; c.fill(); if (edge) { c.strokeStyle = edge; c.lineWidth = wide; c.stroke(); } };
const shape = (c, points, fill, edge = INK, wide = 6) => { c.beginPath(); points.forEach((p, i) => (i === 0 ? c.moveTo(...p) : p.length === 4 ? c.quadraticCurveTo(...p) : c.lineTo(...p))); c.closePath(); c.fillStyle = fill; c.fill(); if (edge) { c.strokeStyle = edge; c.lineWidth = wide; c.lineJoin = "round"; c.stroke(); } };

export class Of {
  static cues = [[0, "sek-ready"], [0.2, "breath"], [3.0, "swell-short"], [OPEN, "pop"], ...Array.from(QUERY, (s, i) => [TYPE + i * STEP, s === " " ? "" : "key"]).filter((x) => x[1]),
    [ENTER, "key"], [ENTER + 0.02, "boing"], [12.2, "ding"], [CRASH - 0.45, "glitch"], [CRASH, "honk"], [CRASH + 1.2, "sad"], [CAM + 0.4, "breath"], [21.4, "siren"],
    [BANG, "cannon"], [BANG, "boom"], [BANG + 0.08, "glass"], [BANG + 0.3, "creak"], [IN + 0.15, "sek-shout"], [GRAB, "boom"], [GRAB + 0.3, "reload"], [BLANKET, "throw"], [WORDS, "boom"], [BYE, "boom"], [OUT, "honk"]];

  constructor(show) { this.length = LENGTH; this.name = `@${show.name || "Jemand"}`; this.out = this.seen = Boolean(show.out); }

  update(show) { this.seen = this.seen || Boolean(show.out); this.out = this.seen; }   // after the timeout the server forgets whom it was for

  draw(c, t) {
    c.save(); c.globalAlpha = part(t, 0, 0.5) * (1 - part(t, LENGTH - 0.7, LENGTH)); c.lineCap = c.lineJoin = "round";
    if (t < BROWSER) this.room(c, t); else if (t < CAM) this.browser(c, t); else this.webcam(c, t);
    c.restore();
  }

  // ---- From behind ----

  room(c, t) {
    const k = part(t, 2.2, BROWSER) ** 2, zoom = mix(1, 3.4, k); c.save(); c.translate(W / 2, mix(H / 2, 455, k)); c.scale(zoom, zoom); c.translate(-W / 2, -mix(H / 2, 455, k));
    const wall = c.createRadialGradient(W / 2, 460, 120, W / 2, 460, 1100); wall.addColorStop(0, "#3a4a78"); wall.addColorStop(0.5, "#1c2140"); wall.addColorStop(1, "#0a0b18"); c.fillStyle = wall; c.fillRect(0, 0, W, H);
    box(c, 250, 170, 250, 330, 8, "#2a2f55", "#11132a"); text(c, "KEIN", 375, 270, 54, { font: IMPACT, weight: 400, color: "#6d78b5", edge: null }); text(c, "ZUTRITT", 375, 340, 54, { font: IMPACT, weight: 400, color: "#6d78b5", edge: null, most: 220 }); text(c, "(auch nicht Mama)", 375, 430, 24, { color: "#6d78b5", edge: null });
    c.fillStyle = "#15172c"; c.fillRect(0, 760, W, 320); box(c, 330, 720, 1260, 46, 10, "#3b2c26", "#120d10");
    box(c, 630, 220, 660, 440, 18, "#15151f", "#07070d"); c.fillStyle = "#15151f"; c.fillRect(920, 660, 80, 62);
    c.fillStyle = "#f7f7fb"; c.fillRect(650, 240, 620, 385); c.fillStyle = "#d9dbe6"; c.fillRect(650, 240, 620, 42); this.logo(c, W / 2, 380, 62); box(c, 760, 440, 400, 46, 23, "#fff", "#c9ccda", 3);
    for (const [x, color] of [[430, "#37c46a"], [500, "#ff4f4f"], [1450, "#37c46a"]]) { box(c, x, 622, 52, 98, 8, color, "#0c0c18"); text(c, "MÖ", x + 26, 670, 24, { font: IMPACT, weight: 400, edge: null }); }
    shape(c, [[1330, 716], [1420, 690], [1420, 716]], "#d9a55b"); box(c, 1290, 700, 90, 18, 4, "#b98a50", "#0c0c18");
    const sway = Math.sin(t * 2.4) * 5;   // him: a dark back in front of the light
    shape(c, [[560, 1100], [590, 830, 780, 790], [1140, 790], [1330, 830, 1360, 1100]], "#10111f", "#05050c"); box(c, 700, 880, 520, 260, 40, "#23253d", "#05050c");
    shape(c, [[810 + sway, 800], [770 + sway, 560, 960 + sway, 545], [1150 + sway, 560, 1110 + sway, 800], [1080 + sway, 850], [1045 + sway, 800], [1000 + sway, 860], [960 + sway, 805], [915 + sway, 865], [875 + sway, 800], [840 + sway, 850]], "#191422", "#05050c");
    this.flies(c, t, 960, 600, 190, 5); c.restore();
    c.save(); c.globalAlpha *= 1 - k; const pop = 1 + 0.6 * (1 - part(t, 0.3, 0.55)); c.translate(W / 2, 92); c.scale(pop, pop); if (t > 0.3) text(c, this.name, 0, 0, 110, { font: IMPACT, weight: 400, color: "#ffd93b", most: 1500 }); c.restore();
    if (t > 0.9 && t < 2.6) text(c, "ganz allein zu Hause …", W / 2, 1000, 54);
  }

  logo(c, x, y, size) {
    c.font = `900 ${size}px ${FONT}`; const word = "KyokoSearch", wide = c.measureText(word).width; let at = x - wide / 2;
    Array.from(word).forEach((s, i) => { text(c, s, at, y, size, { align: "left", edge: null, color: LOGO[i % LOGO.length] }); c.font = `900 ${size}px ${FONT}`; at += c.measureText(s).width; }); text(c, "✨", x + wide / 2 + size * 0.45, y - size * 0.4, size * 0.6, { edge: null });
  }

  // ---- In the browser ----

  browser(c, t) {
    const page = t >= PAGE, dead = t >= CRASH, shake = t > CRASH - 0.45 && t < CRASH + 0.15; c.save(); if (shake) c.translate((dice(Math.floor(t * 30)) - 0.5) * 46, (dice(Math.floor(t * 30) + 9) - 0.5) * 26);
    c.fillStyle = dead ? "#f1f1f4" : "#fff"; c.fillRect(-40, -40, W + 80, H + 80); c.fillStyle = "#d5d8e6"; c.fillRect(-40, -40, W + 80, 104); box(c, 30, 14, 470, 70, 16, "#f3f4fa"); text(c, page ? (dead ? "Seite nicht da" : QUERY) : "KyokoSearch", 62, 42, 27, { ...plain, most: 380 }); text(c, "×", 470, 40, 34, { edge: null, color: "#555" });
    c.fillStyle = "#f3f4fa"; c.fillRect(-40, 64, W + 80, 78); text(c, "←  →  ⟳", 40, 103, 34, plain); box(c, 210, 76, 1380, 54, 27, "#fff", "#c5c9da", 3); text(c, page ? "www.marelle-of-hot-pics-free-download.kyoko" : "www.kyokosearch.de", 244, 104, 28, plain);
    box(c, 1620, 76, 270, 54, 27, "#9146ff"); text(c, this.name, 1755, 104, 26, { edge: null, most: 230 });
    if (!page) this.search(c, t); else if (!dead) this.loading(c, t - PAGE); else this.offline(c, t - CRASH);
    if (shake) for (let i = 0; i < 16; i += 1) { const n = i + Math.floor(t * 14) * 31; c.globalAlpha = 0.8; c.fillStyle = ["#111", "#ff2f6d", "#19e3ff", "#d5d8e6"][Math.floor(dice(n) * 4)]; c.fillRect(dice(n + 5) * W - 200, dice(n + 9) * H, 200 + dice(n + 3) * 700, 12 + dice(n + 7) * 46); }
    c.restore();
  }

  search(c, t) {
    this.logo(c, W / 2, 300, 150);
    const open = soft((t - OPEN) / 0.25), typed = QUERY.slice(0, Math.max(0, Math.floor((t - TYPE) / STEP) + 1)), x = 390, y = 420, w = 1140; c.save(); c.shadowColor = "rgba(30,30,70,0.28)"; c.shadowBlur = 26; box(c, x, y, w, 96 + 468 * open, 46, "#fff"); c.restore(); box(c, x, y, w, 96 + 468 * open, 46, null, "#c5c9da", 3);
    text(c, "🔍", x + 56, y + 50, 40, { edge: null }); if (typed) text(c, typed, x + 104, y + 51, 48, { ...plain, color: "#15141c", weight: 600 }); else text(c, "Suche im KyokoNetz", x + 104, y + 51, 44, { ...plain, color: "#9a9bab" });
    if (t > OPEN && Math.floor(t * 2.4) % 2 === 0) { c.font = `600 48px ${FONT}`; c.fillStyle = "#15141c"; c.fillRect(x + 108 + c.measureText(typed).width, y + 22, 4, 56); }
    if (open > 0.9) {
      text(c, "Letzte Suchanfragen", x + 50, y + 132, 30, { ...plain, color: "#8486a0", weight: 700 }); c.fillStyle = "#e3e5ef"; c.fillRect(x + 40, y + 100, w - 80, 3);
      LAST.forEach((words, i) => { const k = part(t, OPEN + 0.25 + i * 0.09, OPEN + 0.45 + i * 0.09); c.save(); c.globalAlpha *= k; text(c, "🕘", x + 72, y + 196 + i * 72, 34, { edge: null }); text(c, words, x + 118, y + 198 + i * 72, 42, plain); text(c, "×", x + w - 60, y + 194 + i * 72, 40, { edge: null, color: "#a5a7ba" }); c.restore(); });
    }
    if (t > ENTER - 0.25) { const press = t > ENTER ? 10 : 0, k = part(t, ENTER - 0.25, ENTER - 0.1); c.save(); c.globalAlpha *= k; box(c, 1290, 742, 330, 160, 26, "#22212b"); box(c, 1290, 726 + press, 330, 156, 26, "#3a3948", "#15141c"); text(c, "ENTER ⏎", 1455, 804 + press, 60, { font: IMPACT, weight: 400, edge: null, color: t > ENTER ? "#ffd93b" : "#fff" }); c.restore(); }
  }

  loading(c, t) {   // nothing ever appears here
    const done = Math.min(99, Math.floor(mix(1, 99, part(t, 0.3, STUCK - PAGE) ** 0.8))); const g = c.createLinearGradient(0, 142, 0, H); g.addColorStop(0, "#ffe1ef"); g.addColorStop(1, "#ffc2dd"); c.fillStyle = g; c.fillRect(-40, 142, W + 80, H);
    text(c, QUERY.toUpperCase(), W / 2, 226, 92, { font: IMPACT, weight: 400, color: "#ff2f7d", edge: "#fff", most: 1760 }); text(c, "100 % echt! Kein Virus! Ehrenwort!", W / 2, 318, 40, { edge: null, color: "#8a2a55" });
    for (let i = 0; i < 4; i += 1) { const x = 130 + i * 425; box(c, x, 380, 385, 410, 22, "#e6d3dd", "#c9a9b9", 4); for (let n = 0; n < 10; n += 1) { const a = (n / 10) * TAU + Math.floor(t * 10) * TAU / 10; c.globalAlpha *= 0.15 + n / 12; oval(c, x + 192 + Math.cos(a) * 46, 560 + Math.sin(a) * 46, 9, 9, "#8a2a55", null); c.globalAlpha /= 0.15 + n / 12; } text(c, "Bild lädt …", x + 192, 690, 32, { edge: null, color: "#8a5a70", weight: 600 }); }
    box(c, 360, 850, 1200, 66, 33, "#fff", "#c9a9b9", 4); box(c, 366, 856, Math.max(56, 1188 * done / 100), 54, 27, "#ff2f7d"); text(c, `${done} %`, W / 2, 885, 38, { edge: null, color: done > 52 ? "#fff" : "#8a2a55" }); text(c, done < 99 ? "Bitte nicht den Raum verlassen" : "Gleich … gleich …", W / 2, 980, 40, { edge: null, color: "#8a2a55" });
  }

  offline(c, t) {
    hen(c, 330, 560, { size: 3.6, tilt: Math.sin(t * 2) * 0.05, look: Math.sin(t * 1.5) * 2, sweat: t }); c.fillStyle = "#8d8f9d"; c.fillRect(150, 562, 420, 6);
    text(c, "Das Internet ist abgestürzt.", 640, 400, 84, { ...plain, weight: 800, most: 1200 }); text(c, "Das war sogar dem Internet zu peinlich.", 640, 500, 48, { ...plain, color: "#5b5d6c" });
    text(c, "Versuch mal:", 640, 610, 38, { ...plain, weight: 700 }); ["Duschen gehen", "Mal lüften", "Dich schämen"].forEach((words, i) => { if (t > 0.6 + i * 0.35) text(c, `•  ${words}`, 670, 672 + i * 58, 40, plain); }); text(c, "ERR_ZU_PEINLICH", 640, 880, 34, { ...plain, color: "#8d8f9d", font: "Consolas, 'Courier New', monospace" });
  }

  // ---- Through the webcam ----

  webcam(c, t) {
    const hit = t - BANG, shake = hit > 0 ? 34 * Math.exp(-hit * 2.6) : 0, light = hit > 0 ? 1 : 0; c.save(); c.translate(Math.sin(t * 88) * shake, Math.cos(t * 73) * shake);
    c.fillStyle = light ? "#2b2a3d" : "#11111f"; c.fillRect(-60, -60, W + 120, H + 120); c.fillStyle = light ? "#201f2f" : "#0b0b16"; c.fillRect(-60, 830, W + 120, 320);
    box(c, 170, 170, 260, 350, 6, light ? "#4a4870" : "#1d1d35", "#07070f"); text(c, "MATHE", 300, 300, 50, { font: IMPACT, weight: 400, edge: null, color: "#77789f" }); text(c, "Note: 6", 300, 380, 40, { edge: null, color: "#a04a5a" });
    shape(c, [[120, 840], [150, 700, 260, 740], [360, 660, 450, 780], [560, 760, 580, 840]], light ? "#5a5068" : "#232038", "#07070f"); text(c, "🧦", 250, 742, 60, { edge: null }); text(c, "🍕", 440, 770, 60, { edge: null });
    this.door(c, t);
    const team = [[-1, 470, 0], [1, 1450, 0.25], [0, 1190, 0.55]], leave = part(t, GONE, GONE + 0.9);
    team.forEach(([side, x, late], i) => { if (i === 2) return; const k = part(t, IN + late, IN + late + 0.8); if (k && leave < 1) { const grab = part(t, GRAB - 0.3, GRAB); this.officer(c, mix(mix(1490, x, k), side < 0 ? 700 : 1230, grab) + leave * 1300, mix(880, 1130, k), mix(0.55, 1.35, k), t + i, grab ? 0 : 1); } });
    if (hit > 0 && hit < 4.5) for (let i = 0; i < 16; i += 1) { const r = (90 + dice(i) * 170) * (0.5 + part(hit, 0, 1.4)), x = 1490 + (dice(i * 3) - 0.6) * 1100 * part(hit, 0, 2.4), y = 760 - dice(i * 5) * 420 * part(hit, 0, 3) + 100; c.save(); c.globalAlpha *= 0.4 * (1 - hit / 4.5); oval(c, x, y, r, r * 0.8, "#c9c6cf", null); c.restore(); }
    if (t < GONE + 0.9) this.person(c, t, leave);
    if (t > IN + 0.55) { const k = part(t, IN + 0.55, IN + 1.4), near = part(t, CLOSE, CLOSE + 0.9); this.officer(c, mix(mix(1490, 1650, k), 960, near), mix(mix(880, 1010, k), 1500, near), mix(mix(0.55, 0.95, k), 2.7, near), t + 5, near > 0.1 ? 0 : 0.6, near); }
    if (hit > 0 && hit < 1.6) for (let i = 0; i < 26; i += 1) { const a = dice(i) * TAU, d = hit * (500 + dice(i * 3) * 1300); c.save(); c.translate(1490 + Math.cos(a) * d, 560 + Math.sin(a) * d * 0.7 + hit * hit * 500); c.rotate(hit * 9 + i); c.fillStyle = i % 3 ? "#6b4a30" : "#d9a55b"; c.fillRect(-26, -7, 52, 14); c.restore(); }
    c.restore();
    c.save(); c.globalAlpha *= 1 - part(t, BLANKET, BLANKET + 0.4); if (Math.floor(t * 1.6) % 2) oval(c, 66, 62, 16, 16, "#ff3b30", null); text(c, "WEBCAM", 100, 64, 40, { align: "left" }); text(c, this.name, W - 50, 64, 46, { align: "right", color: "#ffd93b", most: 700 }); c.restore();
    const say = (words, x, y, from, to, size = 1.7) => bubble(c, words, x, y, size * clamp(part(t, from, from + 0.15) - part(t, to - 0.12, to)));
    say("Hä? Internet weg?!", 960, 300, CAM + 0.5, CAM + 2.1); say("MAMAAA! DAS WLAN GEHT NICHT!", 960, 300, CAM + 2.3, BANG - 0.1);
    say("SEK! HÄNDE HOCH!", 1390, 330, IN + 0.2, HANDS + 0.4, 2); say("Das war mein Bruder!", 960, 250, HANDS + 0.5, GRAB + 0.1, 1.8); say("Mitkommen, Freundchen!", 960, 250, GRAB + 0.2, GONE + 0.5, 1.8);
    if (t > BLANKET) this.blanket(c, t);
  }

  door(c, t) {
    const hit = t - BANG; box(c, 1350, 240, 290, 610, 4, hit > 0 ? "#fff3cf" : "#0b0b16", "#07070f", 14);
    if (hit > 0) { c.save(); c.globalAlpha *= 0.5 * (1 - part(t, CLOSE, BLANKET) * 0.5); const g = c.createRadialGradient(1495, 540, 60, 1495, 540, 950); g.addColorStop(0, "rgba(255,240,190,0.95)"); g.addColorStop(1, "rgba(255,240,190,0)"); c.fillStyle = g; c.fillRect(0, 0, W, H); c.restore(); }
    const wood = (x, y, turn, s) => { c.save(); c.translate(x, y); c.rotate(turn); c.scale(s, s); box(c, -138, -298, 276, 596, 4, "#4a3426", "#120c08"); box(c, -96, -250, 192, 210, 4, "#3d2a1e", "#120c08", 4); box(c, -96, 20, 192, 220, 4, "#3d2a1e", "#120c08", 4); oval(c, 104, 10, 13, 13, "#c9a24a"); c.restore(); };
    if (hit <= 0) { const knock = t > BANG - 0.9 ? Math.max(0, Math.sin((t - BANG) * 22)) * 7 : 0; wood(1495 - knock, 545, 0, 1); } else if (hit < 1.1) wood(1495 - hit * 1500, 545 - hit * 700 + hit * hit * 900, -hit * 7, 1 + hit * 1.6);
  }

  flies(c, t, x, y, r, n) { for (let i = 0; i < n; i += 1) { const a = t * (2.2 + dice(i) * 2) + i * 2, fx = x + Math.cos(a) * r * (0.9 + dice(i * 3) * 0.5), fy = y + Math.sin(a * 1.7) * r * 0.7; c.fillStyle = "#0b0b12"; c.beginPath(); c.arc(fx, fy, 6, 0, 7); c.fill(); c.fillStyle = "rgba(230,235,255,0.7)"; const w = Math.sin(t * 60 + i) * 4; c.beginPath(); c.ellipse(fx - 5, fy - 6 + w, 6, 3, 0.6, 0, 7); c.ellipse(fx + 5, fy - 6 - w, 6, 3, -0.6, 0, 7); c.fill(); } }

  person(c, t, leave) {
    const scared = t > BANG, hands = part(t, HANDS, HANDS + 0.3), grab = part(t, GRAB, GRAB + 0.25), x = 960 + leave * 1300 + Math.sin(t * 1.4) * 6 + (scared ? Math.sin(t * 46) * 4 : 0), y = 600 + grab * 90 + leave * 40, talks = (t > CAM + 0.5 && t < CAM + 2) || (t > CAM + 2.3 && t < BANG) || (t > HANDS + 0.35 && t < GRAB);
    c.save(); c.translate(x, y); c.rotate(grab * 0.16);
    const arm = (side) => { const up = hands * (1 - grab); c.strokeStyle = INK; c.lineWidth = 92; c.beginPath(); c.moveTo(side * 250, 400); c.quadraticCurveTo(side * mix(330, 420, up), mix(560, 250, up), side * mix(250, 380, up), mix(640, 20, up)); c.stroke(); c.strokeStyle = SKIN; c.lineWidth = 78; c.stroke(); if (up > 0.5) { oval(c, side * 380, 0, 58, 62, SKIN); for (let i = 0; i < 4; i += 1) { c.strokeStyle = INK; c.lineWidth = 30; c.beginPath(); c.moveTo(side * 380 - 42 + i * 28, -30); c.lineTo(side * 380 - 54 + i * 36, -96); c.stroke(); c.strokeStyle = SKIN; c.lineWidth = 19; c.stroke(); } } };
    arm(-1); arm(1);
    shape(c, [[-330, 620], [-320, 330, -120, 290], [120, 290], [320, 330, 330, 620]], "#c9c4a8"); for (const [sx, sy, r, color] of [[-90, 400, 34, "#c4542a"], [70, 450, 26, "#a8892a"], [130, 370, 17, "#c4542a"]]) oval(c, sx, sy, r, r * 0.7, color, null);   // it was white once
    text(c, "GAMER", 0, 372, 60, { font: IMPACT, weight: 400, edge: null, color: "#6b6a58" }); c.fillStyle = "#d8b48c"; c.fillRect(-72, 200, 144, 110);
    shape(c, [[-262, 210], [-300, -80, -190, -210], [0, -340, 190, -210], [300, -80, 262, 210], [215, 260], [195, 120], [-195, 120], [-215, 260]], HAIR);   // long and greasy
    oval(c, -212, 20, 34, 50, SKIN); oval(c, 212, 20, 34, 50, SKIN); shape(c, [[-205, -60], [-215, 130, -120, 220], [0, 290, 120, 220], [215, 130, 205, -60], [180, -200, 0, -205], [-180, -200, -205, -60]], SKIN);
    if (!scared) { c.save(); c.globalAlpha *= 0.2 + 0.05 * Math.sin(t * 9); oval(c, 0, 20, 205, 225, "#5b8cff", null); c.restore(); }   // the light of the screen
    for (let i = 0; i < 62; i += 1) {   // pimples, not on the eyes and the mouth
      const px = (dice(i * 3 + 1) - 0.5) * 350, py = -95 + dice(i * 7 + 2) * 300; if ((Math.abs(py + 5) < 62 && Math.abs(Math.abs(px) - 88) < 74) || (Math.abs(py - 132) < 44 && Math.abs(px) < 92) || Math.hypot(px / 190, (py - 20) / 225) > 0.93) continue;
      const r = 9 + dice(i * 5) * 9; oval(c, px, py, r, r, "#d9503f", "#a83a30", 2); if (i % 2) oval(c, px - 1, py - 2, r * 0.45, r * 0.45, "#fff0a0", null);
    }
    const wide = scared ? 1.35 : 1, look = scared && t < HANDS ? 16 : Math.sin(t * 1.3) * 6;
    for (const side of [-1, 1]) { oval(c, side * 88, -5, 46 * wide, 40 * wide, "#fff6ec"); c.strokeStyle = "#e0685a"; c.lineWidth = 3; for (let i = 0; i < 3; i += 1) { c.beginPath(); c.moveTo(side * 88 - side * 40 * wide, -14 + i * 9); c.lineTo(side * 88 - side * 20, -12 + i * 8); c.stroke(); } oval(c, side * 88 + look, -3, scared ? 11 : 17, scared ? 11 : 17, "#2b2018", null); if (!scared) { c.fillStyle = "#cfa67c"; c.beginPath(); c.ellipse(side * 88, -5, 47, 41, 0, Math.PI, 0); c.fill(); c.strokeStyle = INK; c.lineWidth = 6; c.beginPath(); c.moveTo(side * 88 - 47, -5); c.lineTo(side * 88 + 47, -5); c.stroke(); } }
    c.strokeStyle = HAIR; c.lineWidth = 22; c.beginPath(); c.moveTo(-140, scared ? -92 : -62); c.quadraticCurveTo(0, scared ? -60 : -50, 140, scared ? -92 : -62); c.stroke();   // one brow is enough
    c.strokeStyle = INK; c.lineWidth = 6; c.beginPath(); c.moveTo(-6, 20); c.quadraticCurveTo(44, 74, -8, 78); c.stroke(); c.strokeStyle = "#a7c75a"; c.lineWidth = 9; c.beginPath(); c.moveTo(10, 80); c.lineTo(11, 98 + Math.sin(t * 2) * 7); c.stroke();
    c.strokeStyle = HAIR; c.lineWidth = 3; for (let i = 0; i < 9; i += 1) { const mx = -56 + i * 14; c.beginPath(); c.moveTo(mx, 100); c.lineTo(mx - 3 + dice(i) * 6, 113); c.stroke(); }
    const open = talks ? 12 + Math.abs(Math.sin(t * 15)) * 34 : scared ? 34 : 9; oval(c, 0, 142, 62, open, "#5a1a20"); for (const tx of [-24, 6]) box(c, tx, 142 - open + 3, 22, Math.min(24, open + 6), 3, "#e8d98a", INK, 3);
    for (let i = 0; i < 9; i += 1) { const hx = -170 + i * 42, long = 60 + dice(i * 3) * 74, sway = Math.sin(t * 1.6 + i) * 4; shape(c, [[hx - 25, -212 + Math.abs(i - 4) * 17], [hx + 25, -212 + Math.abs(i - 4) * 17], [hx + 8 + sway, -150 + long * 0.6 + Math.abs(i - 4) * 14]], i % 2 ? "#5b482b" : HAIR, INK, 4); }
    c.strokeStyle = "rgba(255,250,200,0.55)"; c.lineWidth = 9; for (const hx of [-150, -60, 90, 175]) { c.beginPath(); c.moveTo(hx, -225 + Math.abs(hx) * 0.22); c.lineTo(hx - 8, -180 + Math.abs(hx) * 0.22); c.stroke(); }   // it shines
    const drip = (t * 0.7) % 1; oval(c, 214, 262 + drip * drip * 200, 7, 12, "#d8cf7a", null); c.restore();
    this.flies(c, t, x, y - 160, 250, 7);
  }

  /** SEK. (x, y): the ground between the feet. aim: how far the torch is raised. */
  officer(c, x, y, s, t, aim, brings = 0) {
    c.save(); c.translate(x, y - Math.abs(Math.sin(t * 5)) * 6 * s); c.scale(s, s);
    if (aim > 0.3) { const way = x > 960 ? -1 : 1, g = c.createLinearGradient(way * 70, -300, way * 620, -330); g.addColorStop(0, "rgba(255,250,210,0.5)"); g.addColorStop(1, "rgba(255,250,210,0)"); c.fillStyle = g; c.beginPath(); c.moveTo(way * 105, -300); c.lineTo(way * 640, -470); c.lineTo(way * 640, -170); c.closePath(); c.fill(); }
    shape(c, [[-84, 0], [-74, -190], [74, -190], [84, 0], [16, 0], [0, -130], [-16, 0]], "#1c2029"); shape(c, [[-130, -160], [-140, -350, -70, -370], [70, -370], [140, -350, 130, -160]], "#232936"); box(c, -92, -340, 184, 170, 18, "#11141b", "#05060a"); text(c, "SEK", 0, -264, 72, { font: IMPACT, weight: 400, edge: null });
    for (const side of [-1, 1]) { c.strokeStyle = "#05060a"; c.lineWidth = 56; c.beginPath(); c.moveTo(side * 116, -320); c.lineTo(side * 142, -230); c.lineTo(side * (aim > 0.3 ? 92 : 122), aim > 0.3 || brings ? -290 : -150); c.stroke(); c.strokeStyle = "#2b3242"; c.lineWidth = 44; c.stroke(); }
    if (aim > 0.3) { const way = x > 960 ? -1 : 1; box(c, way > 0 ? 80 : -120, -314, 40, 28, 6, "#3a3f4c", "#05060a", 4); }
    if (brings) { c.save(); c.globalAlpha *= brings; box(c, -112, -318, 224, 92, 16, "#7a2f3a", "#05060a"); c.fillStyle = "rgba(255,214,150,0.25)"; for (let i = 0; i < 4; i += 1) c.fillRect(-92 + i * 52, -314, 22, 84); c.fillStyle = "rgba(20,30,60,0.35)"; c.fillRect(-108, -286, 216, 20); for (const side of [-1, 1]) oval(c, side * 96, -262, 26, 24, "#11141b", "#05060a"); c.restore(); }
    oval(c, 0, -440, 78, 84, "#161a22", "#05060a"); box(c, -58, -468, 116, 42, 18, SKIN, "#05060a", 4); for (const side of [-1, 1]) { oval(c, side * 27, -446, 13, 12, "#fff", null); oval(c, side * 27 + (aim ? (x > 960 ? -4 : 4) : 0), -445, 6, 6, INK, null); c.strokeStyle = INK; c.lineWidth = 7; c.beginPath(); c.moveTo(side * 44, -470); c.lineTo(side * 14, -460); c.stroke(); }
    c.beginPath(); c.arc(0, -470, 94, Math.PI, 0); c.lineTo(98, -458); c.lineTo(-98, -458); c.closePath(); c.fillStyle = "#2b3242"; c.fill(); c.strokeStyle = "#05060a"; c.lineWidth = 7; c.stroke(); box(c, -62, -548, 124, 44, 16, "#4d6a8c", "#05060a", 5); c.restore();
  }

  blanket(c, t) {   // grandma's, thrown over the camera
    const k = part(t, BLANKET, BLANKET + 0.55), y = mix(-H - 260, 0, k), dark = part(t, BLANKET + 0.5, WORDS + 0.2), edge = H + 60; c.save(); c.translate(0, y);
    c.beginPath(); c.moveTo(-20, -300); c.lineTo(W + 20, -300); c.lineTo(W + 20, edge); for (let i = 12; i >= 0; i -= 1) c.quadraticCurveTo((i + 0.5) * W / 12, edge + 110 + Math.sin(i * 2 + t * 5) * 24, i * W / 12 - 10, edge); c.closePath(); c.fillStyle = "#7a2f3a"; c.fill(); c.save(); c.clip();
    for (let i = -2; i < 15; i += 1) { c.fillStyle = "rgba(255,214,150,0.16)"; c.fillRect(i * 160 + Math.sin(i + t) * 6, -300, 62, H + 700); c.fillStyle = "rgba(20,30,60,0.25)"; c.fillRect(-20, i * 130 - 120, W + 40, 48); }
    for (let i = 0; i < 9; i += 1) { const x = i * 240 + 60 + Math.sin(t * 1.3 + i) * 14, g = c.createLinearGradient(x - 70, 0, x + 70, 0); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(0.5, "rgba(0,0,0,0.38)"); g.addColorStop(1, "rgba(0,0,0,0)"); c.fillStyle = g; c.fillRect(x - 70, -300, 140, H + 700); } c.restore();
    c.restore(); if (dark > 0) { c.fillStyle = `rgba(5,4,10,${0.8 * dark})`; c.fillRect(0, 0, W, H); }
    const come = (from, draw) => { const n = part(t, from, from + 0.35); if (!n) return; c.save(); c.globalAlpha *= n; draw(1 + (1 - n) * 0.25); c.restore(); };
    come(WORDS, (s) => { text(c, "So einen Abschaum", W / 2, 370, 150 * s, { font: IMPACT, weight: 400, most: 1700 }); text(c, "brauchen wir hier nicht.", W / 2, 535, 150 * s, { font: IMPACT, weight: 400, most: 1700 }); });
    come(BYE, (s) => text(c, "Guten Tag.", W / 2, 725, 130 * s, { font: IMPACT, weight: 400, color: "#ffd93b" }));
    if (this.out) come(OUT, () => text(c, `🚔 ${this.name}: 600 Sekunden Timeout`, W / 2, 900, 54, { color: "#ff8d80", most: 1600 }));
  }
}
