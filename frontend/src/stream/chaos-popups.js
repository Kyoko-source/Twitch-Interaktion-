// Advert windows like in the internet of 1999. A chicken closes them, but two new ones come for each, until it has had enough.
import { FLOOR, H, W, bubble, clamp, dice, hen, mix, part, text } from "./chaos-base.js";

const UI = "Tahoma, 'Segoe UI', sans-serif", FUN = "'Comic Sans MS', 'Segoe UI', sans-serif";
const FLOOD = 8.6, ENOUGH = 11.8, ASK = 13, YES = 14.7, NEWS = 17.3, LENGTH = 21;
const BEAK = [76, -107];   // from the feet of the chicken (size 1.8) to the tip of its beak

/** Windows of old: raised or pressed edge. */
function box(c, x, y, w, h, color = "#c3c3c3", down = false) {
  c.fillStyle = color; c.fillRect(x, y, w, h);
  c.fillStyle = down ? "#6d6d6d" : "#fff"; c.fillRect(x, y, w, 3); c.fillRect(x, y, 3, h);
  c.fillStyle = down ? "#fff" : "#4b4b4b"; c.fillRect(x, y + h - 3, w, 3); c.fillRect(x + w - 3, y, 3, h);
}
function press(c, words, x, y, w = 190, down = false) { box(c, x - w / 2, y - 24, w, 48, "#c3c3c3", down); text(c, words, x, y + 1, 24, { color: "#000", edge: null, font: UI, weight: 700, most: w - 16 }); }
const say = (c, words, x, y, size, color, more) => text(c, words, x, y, size, { color, edge: null, font: FUN, weight: 700, ...more });

// [title, width, height, background, picture(c, w, h, on)]; (0, 0): the corner under the title bar, on: for what blinks
const ADS = [
  ["Heiße Hennen!!!", 560, 380, "#ffd1e3", (c, w, h, on) => {
    hen(c, 120, h - 30, { size: 2.2, sweat: on ? 0.2 : 0.6, open: 0.5 }); c.strokeStyle = "#ff5a2e"; c.lineWidth = 7; c.lineCap = "round";
    for (const x of [70, 130, 190]) { c.beginPath(); c.moveTo(x, 78); c.quadraticCurveTo(x + (on ? 16 : -16), 58, x, 40); c.quadraticCurveTo(x + (on ? -16 : 16), 24, x, 8); c.stroke(); }
    say(c, "Heiße Hennen", 385, 60, 42, "#d3004c", { most: 320 }); say(c, "in deiner Nähe!", 385, 112, 38, "#d3004c", { most: 320 }); say(c, "(41,5 °C. Bitte Tierarzt rufen.)", 392, 165, 21, "#5a2036", { most: 290 }); press(c, "Lüften", 385, 250); }],
  ["Glückwunsch!", 600, 330, "#fff34d", (c, w, h, on) => { say(c, "Sie sind der", w / 2, 45, 34, "#0b2fd0"); say(c, "1.000.000.", w / 2, 108, 76, on ? "#e5001a" : "#0b2fd0"); say(c, "Zuschauer!", w / 2, 170, 44, "#0b2fd0"); say(c, "Ihr Gewinn: 1 Ei (gebraucht)", w / 2, 214, 24, "#000"); press(c, "ABHOLEN", w / 2, 262, 230); }],
  ["Virenscanner 2003", 540, 320, "#fff", (c, w, h, on) => { say(c, "⚠", 80, 90, 110, on ? "#e5001a" : "#ff9d00", { font: UI }); say(c, "17 Hühner gefunden!", 330, 60, 34, "#e5001a", { most: 370 }); say(c, "Ihr PC gackert.", 330, 108, 28, "#000"); box(c, 40, 165, w - 80, 34, "#fff", true); c.fillStyle = "#0a26a8"; for (let i = 0; i < 15; i += 1) c.fillRect(48 + i * 26, 171, 20, 22); press(c, "Einfangen", w / 2, 238); }],
  ["Gratis-Download", 560, 300, "#d8ffd6", (c) => { say(c, "Mehr Skill herunterladen", 280, 50, 38, "#0a6b19", { most: 520 }); say(c, "Datei: skill_echt_kein_virus.exe", 280, 98, 24, "#000"); box(c, 60, 130, 440, 34, "#fff", true); c.fillStyle = "#1fa22e"; c.fillRect(66, 136, 9, 22); say(c, "1 %  (noch 4.812 Jahre)", 280, 190, 24, "#000"); press(c, "Abbrechen", 280, 234); }],
  ["Ärzte hassen sie", 540, 320, "#fff", (c, w, h, on) => { hen(c, 120, h - 60, { size: 2, helmet: true }); say(c, "Diese Henne legt", 350, 50, 34, "#000", { most: 340 }); say(c, "9 Eier am Tag!", 350, 98, 40, "#e5001a", { most: 340 }); say(c, "Mit nur EINEM Trick", 350, 146, 27, "#000", { most: 340 }); press(c, on ? "▶ Trick zeigen" : "Trick zeigen", 350, 220, 230); }],
  ["Einsame Eier", 500, 330, "#e3d4ff", (c, w) => { for (const [x, s] of [[150, 1], [250, 1.15], [350, 1]]) { c.save(); c.translate(x, 105); c.scale(s, s); c.fillStyle = "#fff8ec"; c.strokeStyle = "#5a3b1a"; c.lineWidth = 4; c.beginPath(); c.ellipse(0, 0, 34, 46, 0, 0, 7); c.fill(); c.stroke(); c.fillStyle = "#2b140c"; c.beginPath(); c.arc(-12, -4, 4, 0, 7); c.arc(12, -4, 4, 0, 7); c.fill(); c.lineWidth = 3; c.beginPath(); c.arc(0, 22, 9, Math.PI + 0.3, -0.3); c.stroke(); c.restore(); } say(c, "Einsame Eier warten auf dich", w / 2, 195, 30, "#4a1c96", { most: 460 }); press(c, "Ausbrüten", w / 2, 252); }],
  ["Ihr Erbe", 560, 310, "#f4efdc", (c, w) => { say(c, "Prinz Gockel von Eierland", w / 2, 45, 34, "#000", { most: 520 }); say(c, "vererbt Ihnen 4.000.000 Körner.", w / 2, 92, 28, "#000", { most: 520 }); say(c, "Senden Sie dafür nur Ihr WLAN-Passwort", w / 2, 136, 24, "#000", { most: 520 }); say(c, "und ein Foto von Ihrem Toast.", w / 2, 168, 24, "#000", { most: 520 }); press(c, "Klingt seriös", w / 2, 226, 220); }],
  ["Umfrage", 500, 300, "#fff", (c, w) => { say(c, "Wie finden Sie Pop-ups?", w / 2, 45, 32, "#000", { most: 460 }); ["Super", "Sehr super", "Ich möchte mehr davon"].forEach((one, i) => { c.fillStyle = "#fff"; c.strokeStyle = "#555"; c.lineWidth = 3; c.beginPath(); c.arc(90, 96 + i * 40, 12, 0, 7); c.fill(); c.stroke(); if (i === 2) { c.fillStyle = "#000"; c.beginPath(); c.arc(90, 176, 6, 0, 7); c.fill(); } say(c, one, 116, 97 + i * 40, 25, "#000", { align: "left", font: UI }); }); press(c, "Absenden", w / 2, 226); }],
  ["Toolbar", 620, 250, "#c3c3c3", (c, w, h, on) => { say(c, "9 neue Toolbars installiert!", w / 2, 38, 32, "#0a26a8", { font: UI }); ["GackerSearch", "EiBar Pro", "KörnerFinder"].forEach((one, i) => { box(c, 30, 66 + i * 34, w - 60, 32, "#ddd"); say(c, `${on && i === 1 ? "🐣" : "🐔"} ${one}`, 44, 83 + i * 34, 20, "#000", { align: "left", font: UI }); say(c, "nicht entfernbar", w - 46, 83 + i * 34, 17, "#777", { align: "right", font: UI }); }); }],
  ["Fehler", 520, 230, "#c3c3c3", (c, w) => { c.fillStyle = "#e5001a"; c.beginPath(); c.arc(75, 70, 34, 0, 7); c.fill(); text(c, "✕", 75, 72, 40, { edge: null, font: UI }); say(c, "Es ist kein Fehler", 130, 52, 27, "#000", { align: "left", font: UI }); say(c, "aufgetreten.", 130, 88, 27, "#000", { align: "left", font: UI }); press(c, "Schade", w / 2, 152); }],
  ["Schnell reich werden", 560, 320, "#c9f5ff", (c, w, h, on) => { say(c, "Reich in 3 Tagen", w / 2, 45, 42, "#005b8a"); say(c, "mit KÖRNER-COIN", w / 2, 95, 38, on ? "#e07b00" : "#005b8a"); c.strokeStyle = "#e5001a"; c.lineWidth = 7; c.lineJoin = "round"; c.beginPath(); [[90, 135], [190, 150], [260, 138], [330, 190], [400, 180], [470, 212]].forEach((p) => c.lineTo(...p)); c.stroke(); press(c, "Alles rein!", w / 2, 248); }],
  ["Cookies", 540, 290, "#fff6e5", (c, w) => { say(c, "🍪", 80, 90, 84, "#000"); say(c, "Wir haben Ihre Cookies", 335, 60, 31, "#000", { most: 370 }); say(c, "gegessen.", 335, 102, 31, "#000"); press(c, "Alle akzeptieren", 165, 208, 220); press(c, "Auch akzeptieren", 395, 208, 220); }],
];
const BAR = 42;

/** The window as a picture, once for each state of the blinking. */
function paint([title, w, h, color, picture], on) {
  const el = document.createElement("canvas"); el.width = w; el.height = h; const c = el.getContext("2d");
  box(c, 0, 0, w, h); c.fillStyle = color; c.fillRect(6, BAR + 6, w - 12, h - BAR - 12);
  const blue = c.createLinearGradient(0, 0, w, 0); blue.addColorStop(0, "#0a1f8f"); blue.addColorStop(1, "#1f86d8"); c.fillStyle = blue; c.fillRect(6, 6, w - 12, BAR - 6);
  text(c, title, 18, 25, 23, { align: "left", edge: null, font: UI, weight: 700 }); box(c, w - 42, 9, 32, 30); text(c, "✕", w - 26, 25, 22, { color: "#000", edge: null, font: UI });
  c.save(); c.beginPath(); c.rect(6, BAR + 6, w - 12, h - BAR - 12); c.clip(); c.translate(0, BAR + 4); picture(c, w, h - BAR, on); c.restore();
  return el;
}

const QUESTION = ["Alle Fenster schließen?", 760, 330, "#c3c3c3", (c, w, h, on) => { say(c, "Möchten Sie wirklich ALLE", w / 2, 55, 38, "#000", { font: UI }); say(c, "Fenster schließen?", w / 2, 105, 38, "#000", { font: UI }); press(c, "Ja", 240, 205, 200, on); press(c, "Auch ja", 520, 205, 200); }];
const LETTER = ["Nur noch ganz kurz …", 520, 270, "#fff", (c, w) => { say(c, "Möchten Sie unseren", w / 2, 45, 34, "#000"); say(c, "Newsletter?", w / 2, 92, 42, "#0a26a8"); press(c, "Ja", 150, 175, 170); press(c, "Ja, täglich", 365, 175, 200); }];

export class Popups {
  constructor({ id = "" }) {
    this.seed = [...String(id)].reduce((sum, one) => (sum * 31 + one.charCodeAt(0)) % 9973, 7);   // another order each time
    const deck = ADS.map((_, i) => i).sort((a, b) => dice(a + this.seed) - dice(b + this.seed)), first = deck.indexOf(0);
    [deck[0], deck[first]] = [deck[first], deck[0]];   // the hot hens always open the show, the lucky visitor comes second
    const second = deck.indexOf(1); [deck[1], deck[second]] = [deck[second], deck[1]];
    this.wins = [];
    const open = (at, x, y) => {
      const n = this.wins.length, ad = deck[n % deck.length], [, w, h] = ADS[ad];
      this.wins.push({ n, ad, at, w, h, gone: 99, x: x ?? 30 + dice(n * 7 + this.seed) * (W - w - 60), y: y ?? 170 + dice(n * 13 + this.seed) * (H - h - 230) });
    };
    open(0.3, 250, 230); open(1, 1060, 420); open(1.6, 620, 560);
    this.shut = [];
    for (let t = 3, gap = 1; t < FLOOD; t += gap, gap = Math.max(0.36, gap * 0.84)) {   // one closed, two new ones
      const old = this.wins.find((one) => one.gone === 99 && one.at < t - 0.5);
      old.gone = t; this.shut.push(old); open(t + 0.12); open(t + 0.26);
    }
    for (let i = 0; i < 26; i += 1) open(FLOOD + 0.1 + i * 0.055);
    for (let i = 0; i < 15; i += 1) { open(10.2 + i * 0.09, 90 + i * 84, 60 + i * 42); this.wins[this.wins.length - 1].ad = ADS.findIndex(([title]) => title === "Fehler"); Object.assign(this.wins[this.wins.length - 1], { w: 520, h: 230 }); }   // the famous staircase
    const many = this.wins.filter((one) => one.at < ENOUGH);
    this.cues = [...many.filter((one, i) => one.at < FLOOD || i % 2).map((one) => [one.at, one.at > 10.15 ? "ding" : "pop"]), ...this.shut.map((one) => [one.gone, "peck"]), [2.1, "cluck"], [6.1, "cluck"], [ENOUGH, "cock"], [ASK, "ding"], [YES, "peck"], [YES + 0.15, "glass"], [YES + 0.7, "boom"], [16.2, "star"], [NEWS, "ding"], [18.4, "sad"], [19.55, "splat"]].sort((a, b) => a[0] - b[0]);
    this.pictures = new Map();
  }

  window(c, ad, x, y, on, scale = 1, turn = 0) {
    const key = `${ad[0]}${on}`; if (!this.pictures.has(key)) this.pictures.set(key, paint(ad, on));
    const el = this.pictures.get(key); c.save(); c.translate(x + ad[1] / 2, y + ad[2] / 2); c.rotate(turn); c.scale(scale, scale);
    c.fillStyle = "rgba(0,0,0,0.3)"; c.fillRect(-ad[1] / 2 + 9, -ad[2] / 2 + 9, ad[1], ad[2]); c.drawImage(el, -ad[1] / 2, -ad[2] / 2); c.restore();
  }

  /** Where the feet of the chicken are, so that its beak hits the ✕ in time. */
  feet(t) {
    const goal = (one) => [one.x + one.w - 26 - BEAK[0], one.y + 25 - BEAK[1]], home = [W / 2 - 40, FLOOR];
    let from = [-160, FLOOR], since = 1.7;
    if (t < 2.4) { const k = part(t, 1.7, 2.3); return [mix(from[0], 420, k), FLOOR]; }
    from = [420, FLOOR]; since = 2.5;
    for (const one of this.shut) {
      const to = goal(one);
      if (t < one.gone) { const k = part(t, since, one.gone - 0.06); return [mix(from[0], to[0], k), mix(from[1], to[1], k) - Math.sin(k * Math.PI) * 40]; }
      from = to; since = one.gone + 0.06;
    }
    const k = part(t, FLOOD, FLOOD + 0.8), yes = [600 + 240 - BEAK[0], 375 + BAR + 209 - BEAK[1]], q = part(t, ASK + 0.6, YES - 0.05), back = part(t, YES + 0.5, 16);
    const at = [mix(from[0], home[0], k), mix(from[1], home[1], k)];
    return [mix(mix(at[0], yes[0], q), home[0], back), mix(mix(at[1], yes[1], q), home[1], back)];
  }

  draw(c, t) {
    const on = Math.floor(t * 2) % 2 === 0, target = this.shut.find((one) => t < one.gone);
    const show = this.wins.filter((one) => t >= one.at && t < one.gone + 0.15 && t < 17);
    if (target && t >= target.at) show.push(show.splice(show.indexOf(target), 1)[0]);   // the next one lies on top
    for (const one of show) {
      const k = part(t, one.at, one.at + 0.12), shut = clamp((t - one.gone) / 0.15), fall = t - YES - 0.15 - dice(one.n + 3) * 0.55;
      let { x, y } = one, turn = 0;
      if (fall > 0) { x += (dice(one.n) - 0.5) * 500 * fall; y += -260 * fall + 1900 * fall * fall; turn = (dice(one.n + 9) - 0.5) * 3 * fall; }
      if (t > ENOUGH && t < ENOUGH + 0.8) x += Math.sin(t * 70 + one.n) * 8;   // its cry shakes them
      if (y < H + 300) this.window(c, ADS[one.ad], x, y, on, (0.6 + 0.4 * k) * (1 - shut), turn);
    }
    if (t > ASK && t < YES + 0.3) this.window(c, QUESTION, 600, 375, t > YES - 0.05, 0.7 + 0.3 * part(t, ASK, ASK + 0.12) - part(t, YES + 0.12, YES + 0.3));
    if (t > NEWS) this.window(c, LETTER, 1130, 330, on, 0.7 + 0.3 * part(t, NEWS, NEWS + 0.12) - part(t, 20.4, 20.6));
    this.chicken(c, t);
  }

  chicken(c, t) {
    if (t < 1.7) return;
    const [x, y] = this.feet(t), air = y < FLOOR - 4, pick = [...this.shut.map((one) => one.gone), YES].some((at) => t > at - 0.1 && t < at + 0.08), mad = t > ENOUGH && t < ENOUGH + 1.1;
    const how = { size: 1.8, flap: air || mad ? t * 48 : 0, tilt: pick ? 0.2 : 0, open: mad ? 1 : 0, sweat: t > 5 && t < 16 ? t : 0, step: t < 2.3 ? t * 20 : null };
    if (t > NEWS + 0.3 && t < 19.2) how.look = 1.6;
    if (t > 19.2) how.tilt = -part(t, 19.2, 19.6) * Math.PI / 2;   // falls over backwards
    const out = part(t, 20.3, 20.9);
    if (mad) { c.save(); c.translate(x, FLOOR); c.scale(1.5, 1.5); c.translate(-x, -FLOOR); }
    hen(c, x, y + (t > 19.2 ? -64 * part(t, 19.2, 19.6) : 0) + out * 260, how);
    if (mad) c.restore();
    const talk = (words, from, to, up = 175) => { if (t > from && t < to) bubble(c, words, x + 30, y - up, Math.min(part(t, from, from + 0.15), 1 - part(t, to - 0.12, to))); };
    talk("Boah, Werbung!", 2, 2.95); talk("Weg damit!", 3.95, 4.8); talk("Wo kommen die alle her?!", 5.9, 7.5); talk("NICHT NOCH MEHR!", 8.8, 11);
    if (mad) text(c, "ES REICHT!!!", W / 2, 470, 210 * (part(t, ENOUGH, ENOUGH + 0.15) + Math.sin(t * 60) * 0.015), { color: "#ffe25f", edge: "#b30d14" });
    talk("JA!!!", ASK + 0.5, YES + 0.4); talk("Endlich Ruhe.", 16.1, NEWS); talk("…", 18, 19.1);
  }
}
Popups.prototype.length = LENGTH;
