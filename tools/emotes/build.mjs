// The emotes for the Twitch channel: ten chickens, drawn as SVG, saved in the sizes Twitch wants (28, 56, 112) and large.
// and seven that move (GIF, at most 60 frames and 1 MB; needs ffmpeg).
//   node tools/emotes/build.mjs TARGET-FOLDER      (uses the browser of frontend/node_modules/playwright)
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const { chromium } = createRequire(new URL("../../frontend/package.json", import.meta.url))("@playwright/test");
const target = process.argv[2];
if (!target) throw new Error("Wohin? node tools/emotes/build.mjs ORDNER");

const INK = "#24140c";
const eye = (x, y = 47, look = [0, 1], r = 11) => `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r * 1.15}" fill="#fff"/><circle cx="${x + look[0] * 4}" cy="${y + look[1] * 4}" r="${r * 0.52}" fill="${INK}" stroke="none"/><circle cx="${x + look[0] * 4 - 2}" cy="${y + look[1] * 4 - 2.5}" r="${r * 0.2}" fill="#fff" stroke="none"/>`;
const line = (d, wide = 5, color = INK) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${wide}"/>`;
const comb = `<g fill="#e8332f"><circle cx="42" cy="23" r="9"/><circle cx="70" cy="23" r="9"/><circle cx="56" cy="16" r="11"/></g><path d="M36 30 Q56 18 76 30 L76 34 L36 34Z" fill="#e8332f" stroke="none"/>`;
const body = (color, belly = "rgba(255,255,255,.28)") => `<path d="M56 25 C82 25 93 44 95 67 C98 93 84 105 56 105 C28 105 14 93 17 67 C19 44 30 25 56 25Z" fill="${color}"/><ellipse cx="56" cy="92" rx="24" ry="11" fill="${belly}" stroke="none"/>`;
const wattle = `<path d="M50 72 Q44 86 52 87 Q57 86 56 76 Q55 86 60 87 Q68 86 62 72Z" fill="#e8332f" stroke-width="3.5"/>`;
const beak = `<path d="M41 62 Q56 50 71 62 Q56 80 41 62Z" fill="#ffab1f"/>${line("M43 62.5 Q56 67 69 62.5", 3.5)}`;
const open = (deep = 22) => `<path d="M39 60 Q56 ${62 + deep * 1.75} 73 60Z" fill="#7c1620"/><path d="M47 ${62 + deep * 0.48} Q56 ${58 + deep * 0.3} 65 ${62 + deep * 0.48} Q56 ${62 + deep * 0.95} 47 ${62 + deep * 0.48}Z" fill="#ff7b8d" stroke="none"/><path d="M36 61 Q56 44 76 61 Q56 67 36 61Z" fill="#ffab1f"/>`;
const cheeks = `<g fill="#ff6f7d" opacity=".65" stroke="none"><ellipse cx="26" cy="64" rx="7" ry="5"/><ellipse cx="86" cy="64" rx="7" ry="5"/></g>`;
const wing = (x, y, turn, color) => `<ellipse cx="${x}" cy="${y}" rx="9" ry="17" transform="rotate(${turn} ${x} ${y})" fill="${color}"/>`;
const heart = (x, y, s, color = "#ff2f55", more = "") => `<path transform="translate(${x} ${y}) scale(${s})" d="M0 9 C-16 -3 -9 -15 0 -6 C9 -15 16 -3 0 9Z" fill="${color}" ${more}/>`;

const EMOTES = {
  Hype: [wing(13, 46, -35, "#ffc93c") + wing(99, 46, 35, "#ffc93c") + comb + body("#ffd24d") + cheeks + eye(38, 45, [0.2, -0.4], 12) + eye(74, 45, [-0.2, -0.4], 12) + open(26)
    + line("M8 20 L14 27", 5, "#ffe95c") + line("M104 20 L98 27", 5, "#ffe95c"), "Vollgas, wenn etwas Krasses passiert"],
  Lach: [`<g transform="rotate(-9 56 60)">${comb + body("#ff9fc0") + line("M27 49 L38 42 L49 49", 6) + line("M63 49 L74 42 L85 49", 6) + open(27)}</g><g fill="#58c4ff" stroke-width="3.5"><path d="M17 50 Q4 62 12 68 Q22 68 17 50Z"/><path d="M94 44 Q108 55 101 62 Q91 63 94 44Z"/></g>`, "Lacht Tränen"],
  Love: [comb + body("#fff3e0") + cheeks + heart(36, 48, 1.35) + heart(76, 48, 1.35) + beak + wattle + heart(98, 18, 0.95) + heart(13, 26, 0.7), "Verliebt"],
  Heul: [comb + body("#8fc1f2") + `<g fill="#3fa9f5" stroke-width="3.5"><path d="M30 54 Q24 80 27 101 L42 104 Q40 78 45 54Z"/><path d="M67 54 Q72 78 70 104 L85 101 Q88 80 82 54Z"/></g>` + eye(38, 45, [0, -0.5], 12) + eye(74, 45, [0, -0.5], 12) + line("M23 33 L42 26", 5.5) + line("M89 33 L70 26", 5.5)
    + `<path d="M44 78 Q56 60 68 78 Q56 73 44 78Z" fill="#7c1620"/><path d="M42 64 Q56 52 70 64 Q56 71 42 64Z" fill="#ffab1f"/>`, "Heult wie ein Wasserfall"],
  Rip: [`<g stroke="#9aa0ad" stroke-width="6" fill="none"><path d="M38 12 q-9 -5 -1 -11"/><path d="M76 12 q9 -5 1 -11"/></g>` + comb.replaceAll("#e8332f", "#5d2a2a") + body("#3a3a44", "rgba(255,255,255,.1)") + ["M29 38 L47 56 M47 38 L29 56", "M65 38 L83 56 M83 38 L65 56"].map((d) => line(d, 11) + line(d, 6, "#fff")).join("")
    + beak + `<path d="M58 70 Q56 92 66 92 Q76 91 70 68Z" fill="#ff7b8d" stroke-width="4"/>`, "Verkohlt, vom Laser erwischt"],
  Lurk: [body("#c7a6ff") + line("M27 50 Q37 58 47 50", 5.5) + line("M65 50 Q75 58 85 50", 5.5) + beak + `<path d="M6 108 Q4 78 24 77 Q40 85 56 79 Q72 85 88 77 Q108 78 106 108Z" fill="#4f7fe0"/><path d="M14 82 Q40 93 56 86 Q72 93 98 82" fill="none" stroke="#fff" stroke-width="6"/><g fill="#ffe25f" stroke="none"><circle cx="26" cy="99" r="4.5"/><circle cx="56" cy="99" r="4.5"/><circle cx="86" cy="99" r="4.5"/></g>`
    + `<path d="M23 38 Q30 5 62 7 Q92 10 101 33 Q86 25 80 37Z" fill="#e8467c"/><rect x="18" y="31" width="68" height="12" rx="6" fill="#fff"/><circle cx="101" cy="37" r="8.5" fill="#fff"/>`, "Schaut still zu"],
  Kaffee: [comb + body("#c98650") + `<ellipse cx="38" cy="48" rx="12" ry="13" fill="#fff"/><ellipse cx="74" cy="48" rx="12" ry="13" fill="#fff"/><circle cx="38" cy="53" r="5" fill="${INK}" stroke="none"/><circle cx="74" cy="53" r="5" fill="${INK}" stroke="none"/><path d="M25 48 Q26 34 38 34 Q50 34 51 48Z" fill="#b06f3c"/><path d="M61 48 Q62 34 74 34 Q86 34 87 48Z" fill="#b06f3c"/>` + line("M28 66 Q38 71 47 65", 3, "#7a4522") + line("M65 65 Q74 71 84 66", 3, "#7a4522")
    + `<path d="M41 66 Q56 54 71 66 Q56 78 41 66Z" fill="#ffab1f"/><path d="M76 83 h14 q10 0 10 9 q0 9 -12 9" fill="none" stroke-width="13"/><path d="M76 83 h14 q10 0 10 9 q0 9 -12 9" fill="none" stroke="#fff" stroke-width="5"/><path d="M34 76 H82 L79 108 H37Z" fill="#fff"/><ellipse cx="58" cy="76" rx="24" ry="6" fill="#5b3415"/>${heart(58, 95, 0.75, "#e8332f", 'stroke="none"')}`, "Noch nicht wach"],
  Zock: [comb + body("#8ee07a") + eye(38, 50, [0.3, 0.8]) + eye(74, 50, [-0.3, 0.8]) + line("M25 34 L48 42", 6.5) + line("M87 34 L64 42", 6.5) + `<path d="M43 64 Q56 54 69 64 Q56 76 43 64Z" fill="#ffab1f"/>` + `<path d="M14 54 Q14 10 56 10 Q98 10 98 54" fill="none" stroke-width="13"/><path d="M14 54 Q14 10 56 10 Q98 10 98 54" fill="none" stroke="#8a4dff" stroke-width="5.5"/><rect x="5" y="44" width="16" height="27" rx="7" fill="#8a4dff"/><rect x="91" y="44" width="16" height="27" rx="7" fill="#8a4dff"/>`
    + `<path d="M30 82 Q56 76 82 82 Q96 88 93 104 Q86 112 76 99 H36 Q26 112 19 104 Q16 88 30 82Z" fill="#3b3f4d"/><path d="M36 86 v10 M31 91 h10" stroke="#fff" stroke-width="4.5"/><circle cx="72" cy="93" r="4" fill="#ff4b3e" stroke="none"/><circle cx="81" cy="88" r="4" fill="#ffd84a" stroke="none"/>`, "Voll konzentriert beim Zocken"],
  Zilla: [`<g transform="translate(-3 -4) scale(.9)"><g fill="#b9f52c">${[[16, 48, -48], [26, 26, -26], [56, 12, 0], [86, 26, 26], [96, 48, 48]].map(([x, y, turn]) => `<path transform="translate(${x} ${y}) rotate(${turn})" d="M-13 14 L-9 -5 L-4 -2 L0 -15 L4 -2 L9 -5 L13 14Z"/>`).join("")}</g>` + body("#f4ffe0") + `<ellipse cx="37" cy="47" rx="13" ry="11" fill="#ffe14a"/><ellipse cx="75" cy="47" rx="13" ry="11" fill="#ffe14a"/><ellipse cx="42" cy="49" rx="3.5" ry="8.5" fill="#d8232f" stroke="none"/><ellipse cx="80" cy="49" rx="3.5" ry="8.5" fill="#d8232f" stroke="none"/>` + line("M20 32 L49 43", 8) + line("M92 32 L63 43", 8)
    + `<path d="M38 64 Q44 94 62 90 Q78 84 76 64Z" fill="#2f7d12"/></g><path d="M46 70 Q43 57 57 58 L150 88 L150 150 L108 150Z" fill="#6fe81f"/><path d="M53 69 Q51 64 57 65 L150 104 L150 150 L126 150Z" fill="#faffe6" stroke="none"/><g transform="translate(-3 -4) scale(.9)"><path d="M33 66 Q58 42 83 65 Q71 64 63 68 Q50 64 33 66Z" fill="#ffab1f"/></g>`, "HUHNZILLA schießt den Laser"],
  Sus: [comb + body("#ff9a4d") + `<ellipse cx="38" cy="50" rx="13" ry="9" fill="#fff"/><circle cx="46" cy="50" r="5.5" fill="${INK}" stroke="none"/><ellipse cx="75" cy="47" rx="13" ry="14" fill="#fff"/><circle cx="83" cy="48" r="5.5" fill="${INK}" stroke="none"/><path d="M24 48 Q38 36 52 48Z" fill="#e57f31"/>` + line("M24 41 L51 42", 6) + line("M62 29 Q76 18 90 30", 6) + `<path d="M41 68 Q56 57 71 66 Q56 80 41 68Z" fill="#ffab1f"/>${line("M44 69 Q54 73 69 66", 3.5)}` + wing(47, 91, 68, "#e57f31"), "Das glaubt es dir nicht"],
};

const wave = (k, shift = 0) => Math.sin((k + shift) * Math.PI * 2), part = (k, from, to) => Math.min(1, Math.max(0, (k - from) / (to - from)));
/** Frames as a function of k, 0 to 1; the end fits the beginning. */
const MOVING = {
  Tanz: { frames: 24, pause: 4, draw: (k) => {
    const side = wave(k), down = Math.abs(side), up = (x) => 44 - 13 * x;
    const note = (shift, x) => { const q = (k + shift) % 1; return q < 0.85 ? `<g transform="translate(${x + wave(q) * 3} ${46 - q * 44}) scale(.8)" fill="#ff5fd2"><path d="M4 0 V-18 L14 -14" fill="none" stroke-width="10"/><path d="M4 0 V-18 L14 -14" fill="none" stroke="#ff5fd2" stroke-width="4.5"/><circle cx="0" cy="1" r="5.5"/></g>` : ""; };
    return note(0, 4) + note(0.5, 100) + `<g transform="translate(${56 + side * 6} 105) rotate(${side * 13}) scale(${0.86 + down * 0.03} ${0.9 - (1 - down) * 0.09}) translate(-56 -105)">${wing(13, up(side) + 8, -30 - side * 25, "#2fb8a3") + wing(99, up(-side) + 8, 30 - side * 25, "#2fb8a3") + comb + body("#45d6c0") + cheeks}`
      + `<path d="M22 40 H90 L87 55 Q75 63 63 54 L59 45 H53 L49 54 Q37 63 25 55Z" fill="#1d2030"/>${line("M31 46 L38 46", 4, "#fff") + line("M69 46 L76 46", 4, "#fff")}${open(14 + down * 8)}</g>`; } },
  Schuss: { frames: 40, pause: 5, draw: (k) => {   // an egg cannon against two others, one after the other
    const shots = [{ at: 0.14, x: 99, y: 30, color: "#ff9fc0" }, { at: 0.46, x: 99, y: 88, color: "#8fc1f2" }], from = [67, 76], flies = 0.1;
    const aim = k < 0.34 ? -24 * part(k, 0, 0.1) : -24 + 42 * part(k, 0.34, 0.42) - 18 * part(k, 0.85, 1), kick = Math.max(...shots.map((q) => (k >= q.at ? 1 - part(k, q.at, q.at + 0.1) : 0)));
    const joy = k > 0.66 && k < 0.86 ? Math.abs(wave(k * 5)) : 0, laughs = k > 0.66 && k < 0.86;
    const other = ({ at, x, y, color }) => {
      const hit = at + flies, gone = part(k, hit + 0.07, hit + 0.2), back = part(k, 0.88, 0.98), away = gone * (1 - back), hurt = k >= hit && back === 0, fear = !hurt && k > at - 0.12 ? wave(k * 20) * 1.5 : 0;
      const turns = back ? 0 : gone * 300, jolt = hurt ? (1 - part(k, hit, hit + 0.07)) * 5 : 0;
      return `<g transform="translate(${x + fear + jolt + away * 48} ${y - Math.sin(away * Math.PI) * 10}) rotate(${turns}) scale(.39) translate(-56 -62)" stroke-width="8">${comb + body(color)}`
        + (hurt ? line("M26 36 L46 56 M46 36 L26 56", 10) + line("M66 36 L86 56 M86 36 L66 56", 10) + `<path d="M34 66 Q56 50 78 66 Q56 92 34 66Z" fill="#ffab1f"/><path d="M14 22 Q34 2 54 16 Q80 4 90 28 Q108 46 84 54 Q78 76 62 54 Q40 70 34 48 Q4 48 14 22Z" fill="#fff" stroke-width="7"/><circle cx="54" cy="34" r="13" fill="#ffc21f" stroke-width="7"/>`
          : eye(36, 46, [-1, 0.2], 14) + eye(76, 46, [-1, 0.2], 14) + `<path d="M34 68 Q56 50 78 68 Q56 94 34 68Z" fill="#ffab1f"/>`) + `</g>`;
    };
    const egg = ({ at, x, y }) => { const q = part(k, at, at + flies); return q > 0 && q < 1 ? `<ellipse cx="${from[0] + (x - from[0]) * q}" cy="${from[1] + (y - from[1]) * q}" rx="7.5" ry="6" fill="#fff" stroke-width="4"/>` : ""; };
    const bang = ({ at, y }) => { const q = part(k, at, at + 0.07); return k >= at && q < 1 ? `<path transform="translate(${from[0] + 3} ${from[1] + (y - from[1]) * 0.16}) scale(${0.6 + q * 0.7})" d="M-2 -13 L3 -5 L13 -8 L7 0 L14 7 L4 6 L0 14 L-4 5 L-12 5 L-6 -1 L-11 -8 L-4 -6Z" fill="#ffd23c" stroke-width="3.5"/>` : ""; };
    return shots.map(other).join("") + `<g transform="translate(${-5 - kick * 5} ${27 - joy * 7}) rotate(${-kick * 6} 40 90) scale(.68)">${comb + body("#ffd24d")}<path d="M17 34 Q2 24 -4 34 Q4 34 6 40 Q-4 42 -5 52 Q8 50 18 42Z" fill="#e8332f"/><path d="M21 31 Q56 21 91 31 L94 43 Q56 33 18 43Z" fill="#e8332f"/>`
      + `${laughs ? line("M31 56 Q41 43 51 56", 6.5) + line("M67 56 Q77 43 87 56", 6.5) + `<g transform="translate(4 3)">${open(25)}</g>` : eye(43, 53, [1, 0.1], 11) + eye(77, 53, [1, 0.1], 11) + line("M29 43 L54 49", 6) + line("M91 43 L67 49", 6) + `<path d="M50 68 Q66 57 82 68 Q66 82 50 68Z" fill="#ffab1f"/>` + line("M53 69 Q66 73 79 69", 3.5)}</g>`
      + `<g transform="translate(${31 - kick * 8} ${88 - joy * 7}) rotate(${aim}) scale(.86)"><path d="M-16 -6 H16 V8 H2 L-2 19 H-12 L-9 8 H-16Z" fill="#555b6e"/><rect x="14" y="-9" width="30" height="16" rx="4" fill="#8a4dff"/><rect x="40" y="-12" width="9" height="22" rx="3.5" fill="#555b6e"/></g>` + wing(24 - kick * 8, 94 - joy * 7, 70, "#ffc93c") + shots.map(egg).join("") + shots.map(bang).join(""); } },
  Zensiert: { frames: 50, pause: 5, draw: (k) => {   // opens its coat of feathers, and there it stands, plucked
    const zip = part(k, 0.06, 0.2), off = part(k, 0.22, 0.36) * (1 - part(k, 0.9, 0.98)), bare = off > 0, shock = k > 0.34 && k < 0.92, slam = part(k, 0.44, 0.5), bar = k > 0.44 && k < 0.9, look = wave(k * 5) > 0 ? 1 : -1, shiver = shock ? wave(k * 24) * 1.1 : 0;
    const coat = (way) => `<g transform="translate(${way * off * 85} ${-Math.sin(off * Math.PI) * 14}) rotate(${way * off * 70} 56 70)"><clipPath id="half${way}"><rect x="${way < 0 ? -20 : 56}" y="-20" width="76" height="160"/></clipPath><g clip-path="url(#half${way})">${body("#c98650")}<path d="M28 84 q5 6 10 0 M42 94 q5 6 10 0 M62 94 q5 6 10 0 M75 84 q5 6 10 0" fill="none" stroke="#8a5429" stroke-width="3.5"/></g>${off ? line("M56 27 V104", 4.5) : ""}</g>`;
    const thin = `<path d="M56 27 C78 27 88 45 90 67 C92 91 80 103 56 103 C32 103 20 91 22 67 C24 45 34 27 56 27Z" fill="#ffc4ae"/><g fill="#e8957c" stroke="none">${[[33, 78], [44, 90], [58, 84], [70, 92], [80, 78], [34, 92], [78, 90], [56, 96]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2"/>`).join("")}</g>`;
    const face = shock ? eye(38, 46, [look, 0], 13) + eye(74, 46, [look, 0], 13) + `<g fill="#ff4d63" opacity=".8" stroke="none"><ellipse cx="27" cy="64" rx="8" ry="6"/><ellipse cx="85" cy="64" rx="8" ry="6"/></g><path d="M47 64 Q56 92 65 64Z" fill="#7c1620"/><path d="M40 64 Q56 50 72 64 Q56 70 40 64Z" fill="#ffab1f"/>` : line("M27 48 Q38 38 48 48", 6) + eye(74, 46, [-0.2, 0.3], 11) + line("M62 30 Q74 22 86 31", 5.5) + beak;
    return `<g transform="translate(${shiver} 0)">${bare ? wing(20, 78, shock ? -50 : 20, "#ffc4ae") + wing(92, 78, shock ? 50 : -20, "#ffc4ae") : ""}${comb}${bare ? thin : ""}${off < 1 ? coat(-1) + coat(1) : ""}${!off && zip ? line("M56 27 V104", 7) + `<path d="M56 ${74 + zip * 26} V104" fill="none" stroke="#ffe25f" stroke-width="4" stroke-dasharray="1 6"/><rect x="51" y="${72 + zip * 24}" width="10" height="13" rx="3" fill="#ffd23c" stroke-width="3.5"/>` : ""}${face}</g>`
      + (bar ? `<g transform="translate(56 86) rotate(-7) scale(${2.6 - slam * 1.6})"><rect x="-58" y="-15" width="116" height="30" rx="3" fill="#0b0b0d" stroke="#e8232f" stroke-width="5"/><text x="0" y="8" text-anchor="middle" textLength="103" lengthAdjust="spacingAndGlyphs" font-family="Arial Black, Arial" font-weight="900" font-size="22" fill="#fff" stroke="none">ZENSIERT</text></g>` : ""); } },
  Pups: { frames: 50, pause: 5, draw: (k) => {   // strains, blushes, and takes off like a rocket
    const push = part(k, 0.04, 0.4) * (k < 0.44 ? 1 : 0), start = k >= 0.44 && k < 0.8, fly = part(k, 0.44, 0.58), fall = part(k, 0.72, 0.82), land = k >= 0.82, flat = land ? 1 - part(k, 0.82, 0.92) : 0;
    const y = start ? -165 * (fly * fly) * (1 - fall) ** 0.6 : 0, shake = push * wave(k * 26) * 2.4, red = Math.round(push * 100) / 100;
    const tint = `rgb(${Math.round(255)},${Math.round(210 - red * 120)},${Math.round(77 - red * 5)})`, age = part(k, 0.44, 0.94), cloud = k >= 0.44 && k < 0.94;
    const puffs = cloud ? [[0, 98, 15], [-24, 101, 13], [24, 101, 13], [-42, 103, 9], [42, 103, 9], [-12, 86, 11], [13, 84, 11]].map(([x, h, size]) => { const grow = Math.min(1, age * 7) * (1 - age ** 3); return `<circle cx="${56 + x * Math.min(1.1, 0.4 + age * 1.6)}" cy="${h - age * 12}" r="${size * grow * 1.25}" fill="#b8e04a" stroke-width="${4 * Math.min(1, grow + 0.2)}"/>`; }).join("") : "";
    const jet = start && k < 0.62 ? `<path transform="translate(56 ${104 + y})" d="M-16 0 Q-12 34 0 58 Q12 34 16 0Z" fill="#d8f26a"/>` : "";
    const face = push > 0.05 ? line("M28 42 L46 50 L29 56", 6) + line("M84 42 L66 50 L83 56", 6) + `<path d="M42 68 Q56 58 70 68 Q56 76 42 68Z" fill="#ffab1f"/>` + (push > 0.5 ? `<g fill="#58c4ff" stroke-width="3.5"><path d="M17 34 Q6 44 14 49 Q22 47 17 34Z"/><path d="M95 34 Q106 44 98 49 Q90 47 95 34Z"/></g>` : "")
      : start ? eye(38, 45, [0, fall ? 0.6 : -0.6], 13) + eye(74, 45, [0, fall ? 0.6 : -0.6], 13) + open(27) : land ? cheeks + line("M27 47 Q38 57 48 47", 6) + line("M64 47 Q74 57 85 47", 6) + open(16) : eye(38, 47, [0.5, 0.6]) + eye(74, 47, [0.5, 0.6]) + beak;
    const hen = `<g transform="translate(${56 + shake} ${105 + y}) scale(${1 + push * 0.07 + flat * 0.12 - (start ? 0.08 : 0)} ${1 - push * 0.13 - flat * 0.2 + (start ? 0.1 : 0)}) translate(-56 -105)">${start ? wing(12, 52, -30, "#ffc93c") + wing(100, 52, 30, "#ffc93c") : ""}${comb + body(tint) + face}</g>`;
    return jet + (start ? hen + puffs : puffs + hen); } },
  Koenig: { frames: 60, pause: 5, colors: 96, large: 320, draw: (k) => {   // for tier 3: crown, diamond glasses, rays and a rain of gold
    const ends = part(k, 0.92, 0.99), crown = part(k, 0.06, 0.16) ** 2, glasses = part(k, 0.26, 0.35) ** 2, rich = part(k, 0.36, 0.44) * (1 - part(k, 0.9, 0.97)), hit = (at) => (k >= at ? Math.max(0, 1 - part(k, at, at + 0.08)) : 0);
    const beat = rich ? Math.abs(Math.sin((k - 0.4) * Math.PI * 12)) : 0, flat = hit(0.16) * 0.16 + hit(0.35) * 0.06 + beat * 0.05, sway = rich * Math.sin((k - 0.4) * Math.PI * 12) * 4;
    const rays = rich > 0.03 ? `<g transform="translate(56 53) rotate(${k * 120}) scale(${rich * (1 + beat * 0.04)})"><circle r="57" fill="#5b1fb8"/>${Array.from({ length: 9 }, (_, i) => `<path transform="rotate(${i * 40})" d="M0 0 L-10.5 -55.8 A57 57 0 0 1 10.5 -55.8Z" fill="#a24dff" stroke="none"/>`).join("")}<circle r="57" fill="none"/></g>` : "";
    const coins = Array.from({ length: 11 }, (_, i) => { const q = (k * 2.6 + i * 0.37) % 1, shown = k > 0.36 + q * 0.2 && k < 0.82 + q * 0.12, thin = Math.abs(Math.cos(k * 40 + i * 2)); return shown ? `<g transform="translate(${[6, 103, 24, 88, 52, 12, 98, 40, 72, 3, 108][i]} ${-16 + q * 140})"><ellipse rx="${4.2 + thin * 4.3}" ry="8.5" fill="#ffd21f" stroke-width="4"/>${thin > 0.45 ? `<ellipse rx="${thin * 3.4}" ry="4.6" fill="#fff3a8" stroke="none"/>` : ""}</g>` : ""; });
    const gem = (x, y, size, color) => `<path transform="translate(${x} ${y}) scale(${size})" d="M-6 -5 H6 L10 0 L0 11 L-10 0Z" fill="${color}" stroke-width="${3.6 / size}"/><path transform="translate(${x} ${y}) scale(${size})" d="M-5 -3 H1 L-2 1 H-7Z" fill="#fff" stroke="none"/>`;
    const crownAt = -105 * (1 - crown) - ends * 105, glassesAt = -125 * (1 - glasses) - ends * 125, shine = part(k, 0.5, 0.64), star = (x, y, at) => { const q = Math.sin(part(k, at, at + 0.14) * Math.PI); return q > 0.02 ? `<path transform="translate(${x} ${y}) rotate(${q * 45}) scale(${q * 1.1})" d="M0 -15 L3.5 -3.5 L15 0 L3.5 3.5 L0 15 L-3.5 3.5 L-15 0 L-3.5 -3.5Z" fill="#fff" stroke-width="3.5"/>` : ""; };
    const half = (x) => `<path transform="translate(${x} 47)" d="M-17 -9 H17 L15 5 L7 12 H-7 L-15 5Z" fill="#37c8ff"/><path transform="translate(${x} 47)" d="M-17 -9 H17 L9 -1 H-9Z M-9 -1 L-7 12 H-2 L0 -1Z" fill="#c9f3ff" stroke="none"/><path transform="translate(${x} 47)" d="M3 -1 H9 L7 12Z" fill="#1590d8" stroke="none"/>`;
    return `<defs><linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff08a"/><stop offset=".45" stop-color="#ffc91f"/><stop offset="1" stop-color="#e88f06"/></linearGradient><clipPath id="inside"><path d="M56 25 C82 25 93 44 95 67 C98 93 84 105 56 105 C28 105 14 93 17 67 C19 44 30 25 56 25Z"/></clipPath></defs>${rays}${coins.join("")}`
      + `<g transform="translate(${56 + sway} 106) rotate(${sway * 1.1}) scale(${0.84 + flat * 0.5} ${0.84 - flat}) translate(-56 -106)"><path d="M24 62 Q2 84 3 107 H109 Q110 84 88 62Z" fill="#d3163c"/>${crown < 1 || ends ? comb : ""}${body("url(#gold)", "rgba(255,255,255,.35)")}${shine > 0 && shine < 1 ? `<g clip-path="url(#inside)"><path d="M0 0 H13 L-13 110 H-26Z M20 0 H25 L-1 110 H-6Z" transform="translate(${-8 + shine * 130} 10)" fill="#fff" stroke="none" opacity=".85"/></g>` : ""}`
      + `<path d="M14 78 Q32 96 56 96 Q80 96 98 78 L103 92 Q82 109 56 109 Q30 109 9 92Z" fill="#fff"/><g fill="${INK}" stroke="none"><ellipse cx="23" cy="94" rx="2" ry="3.4"/><ellipse cx="38" cy="101" rx="2" ry="3.4"/><ellipse cx="74" cy="101" rx="2" ry="3.4"/><ellipse cx="89" cy="94" rx="2" ry="3.4"/></g>${gem(56, 98, 1.05, "#37c8ff")}`
      + `${glasses < 1 || ends ? eye(38, 47, [0, -0.6 + crown * 0.6], 12) + eye(74, 47, [0, -0.6 + crown * 0.6], 12) : ""}<path d="M40 64 Q56 52 72 64 Q58 ${72 + rich * 12} 40 64Z" fill="#ffab1f"/>${rich ? `<path d="M43 65.5 Q58 69 69 64.5 Q58 ${80} 43 65.5Z" fill="#fff" stroke-width="3.5"/>` : line("M43 65 Q56 69 69 65", 3.5)}`
      + `<g transform="translate(0 ${crownAt})"><path d="M26 33 L20 4 L38 16 L56 -5 L74 16 L92 4 L86 33 Q56 25 26 33Z" fill="url(#gold)"/><circle cx="20" cy="3" r="5" fill="#ff3d6e"/><circle cx="92" cy="3" r="5" fill="#ff3d6e"/><circle cx="56" cy="-6" r="6" fill="#37c8ff"/><path d="M26 33 Q56 25 86 33 L85 39 Q56 31 27 39Z" fill="#d3163c"/></g><g transform="translate(0 ${glassesAt})">${half(37) + half(75)}${line("M51 41 H61", 5)}</g></g>`
      + star(17, 33, 0.48) + star(94, 28, 0.6) + star(84, 50, 0.72); } },
  Zug: { frames: 56, pause: 5, draw: (k) => {   // one shot too many, on the rails
    const x = 132 - part(k, 0.28, 0.64) * 500, runs = k > 0.28 && k < 0.62, fear = k > 0.16 && k < 0.36, flat = k >= 0.36 && k < 0.8, hit = part(k, 0.33, 0.38), up = part(k, 0.8, 0.86), bounce = k > 0.86 ? Math.sin(part(k, 0.86, 0.96) * Math.PI * 2) * 0.08 * (1 - part(k, 0.86, 0.96)) : 0;
    const sway = k < 0.16 ? wave(k / 0.16) * 9 : fear ? wave(k * 24) * 1.5 : 0, high = flat ? 1 - hit * 0.78 : k >= 0.8 ? 0.22 + up * 0.78 + bounce : 1, wide = 1 + (1 - high) * 0.34, quake = runs ? wave(k * 26) * 1.3 : 0;
    const dizzy = (cx) => `<circle cx="${cx}" cy="46" r="12" fill="#fff"/><path transform="translate(${cx} 46) rotate(${k * 1440})" d="M0 0 Q4 -3 3 2 Q0 7 -5 3 Q-8 -4 -1 -7 Q8 -8 8 2" fill="none" stroke-width="3.2"/>`;
    const cross = (cx) => line(`M${cx - 9} 37 L${cx + 9} 55 M${cx + 9} 37 L${cx - 9} 55`, 7);
    const face = fear ? eye(38, 45, [0.9, 0], 14) + eye(75, 45, [0.9, 0], 14) + open(26) : flat || (k >= 0.8 && up < 1) ? cross(38) + cross(74) + beak + `<path d="M58 70 Q56 90 65 90 Q74 89 69 68Z" fill="#ff7b8d" stroke-width="4"/>` : dizzy(38) + dizzy(74) + cheeks + `<path d="M41 63 Q56 51 71 63 Q57 76 41 63Z" fill="#ffab1f"/>${line("M44 65 q4 4 8 0 q4 -4 8 0 q4 4 8 0", 3.5)}`;
    const hen = `<g transform="translate(${54 + sway * 0.5} 100) rotate(${sway}) scale(${0.8 * wide} ${0.8 * high}) translate(-56 -105)">${comb + body("#ffd24d") + face}</g>`;
    const hick = k < 0.15 || k > 0.95 ? [[94, 34, 5], [103, 21, 7]].map(([cx, cy, size]) => `<circle cx="${cx}" cy="${cy - (k < 0.5 ? k * 60 : 0)}" r="${size}" fill="#8fe0ff" stroke-width="3.5"/>`).join("") : "";
    const stars = flat && k > 0.6 ? [0, 1, 2].map((i) => { const a = k * 22 + i * 2.1; return `<path transform="translate(${54 + Math.cos(a) * 36} ${60 + Math.sin(a) * 9}) scale(.85)" d="M0 -14 L4 -5 L14 -4 L6 3 L9 13 L0 7 L-9 13 L-6 3 L-14 -4 L-4 -5Z" fill="#ffe14a" stroke-width="4.5"/>`; }).join("") : "";
    const wheel = (cx, size) => `<circle cx="${cx}" cy="${104 - size}" r="${size}" fill="#3a3f4d"/><path transform="translate(${cx} ${104 - size}) rotate(${-k * 2600})" d="M${-size + 3} 0 H${size - 3} M0 ${-size + 3} V${size - 3}" stroke="#c9ced6" stroke-width="3"/>`;
    const guest = (cx, cy, color, i) => `<g transform="translate(${cx} ${cy - Math.abs(wave(k * 8, i * 0.3)) * 6}) scale(.34) translate(-56 -60)" stroke-width="9">${comb + body(color) + eye(38, 46, [-0.7, 0], 14) + eye(74, 46, [-0.7, 0], 14) + open(26)}</g>`;
    const train = runs ? `<g transform="translate(${x} ${quake})">${[0, 1, 2, 3].map((i) => `<circle cx="${38 + i * 25 + wave(k * 6, i * 0.2) * 3}" cy="${6 - i * 3}" r="${9 + i * 2.5}" fill="#eef1f6"/>`).join("")}`
      + `<path d="M8 84 L-14 104 H24Z" fill="#ffc21f"/><path d="M28 34 L24 12 H48 L44 34Z" fill="#3a3f4d"/><rect x="4" y="34" width="72" height="50" rx="18" fill="#e8332f"/><path d="M30 35 V83 M52 35 V83" fill="none" stroke="#ffc21f" stroke-width="5"/><rect x="66" y="14" width="46" height="72" rx="5" fill="#c4201f"/><rect x="60" y="6" width="58" height="12" rx="5" fill="#ffc21f"/><rect x="75" y="26" width="28" height="27" rx="4" fill="#bfe9ff"/>${guest(89, 43, "#ff9fc0", 0)}<circle cx="6" cy="50" r="10" fill="#fff3a8"/>${wheel(28, 12) + wheel(56, 12) + wheel(92, 17)}`
      + `${line("M112 88 H130", 7)}<rect x="128" y="34" width="96" height="54" rx="7" fill="#8a4dff"/><rect x="122" y="24" width="108" height="13" rx="6" fill="#ffc21f"/><rect x="138" y="44" width="34" height="28" rx="4" fill="#bfe9ff"/><rect x="181" y="44" width="34" height="28" rx="4" fill="#bfe9ff"/>${guest(155, 62, "#8ee07a", 1) + guest(198, 62, "#8fc1f2", 2) + wheel(150, 12) + wheel(202, 12)}</g>` : "";
    const bang = k > 0.32 && k < 0.4 ? `<path transform="translate(62 52) scale(${0.8 + part(k, 0.32, 0.4) * 1.3})" d="M-4 -26 L6 -10 L26 -16 L14 0 L28 14 L8 12 L0 28 L-8 10 L-24 10 L-12 -2 L-22 -16 L-8 -12Z" fill="#ffd23c"/>` : "";
    const rails = `<path d="M8 109 h10 M30 109 h10 M52 109 h10 M74 109 h10 M96 109 h10" stroke="#8a5a34" stroke-width="7"/>${line("M-2 104 H114", 8) + line("M-2 104 H114", 3, "#c9ced6")}`;
    return rails + hen + hick + stars + train + bang; } },
  Laser: { frames: 40, pause: 5, draw: (k) => {
    const load = part(k, 0.02, 0.42) * (1 - part(k, 0.86, 0.96)), fires = k > 0.46 && k < 0.86, grow = part(k, 0.46, 0.54) * (1 - part(k, 0.79, 0.86)), shake = fires ? [wave(k * 10) * 2.2, wave(k * 13) * 1.8] : [0, 0], back = part(k, 0.3, 0.45) * (1 - part(k, 0.45, 0.5)) * 5;
    const spikes = [[16, 48, -48], [26, 26, -26], [56, 12, 0], [86, 26, 26], [96, 48, 48]].map(([x, y, turn], i) => { const lit = part(load * 3, Math.abs(i - 2) === 2 ? 0 : Math.abs(i - 2) === 1 ? 1 : 2, Math.abs(i - 2) === 2 ? 1 : Math.abs(i - 2) === 1 ? 2 : 3); return `<path transform="translate(${x} ${y}) rotate(${turn})" d="M-13 14 L-9 -5 L-4 -2 L0 -15 L4 -2 L9 -5 L13 14Z" fill="rgb(${Math.round(63 + lit * 150)},${Math.round(154 + lit * 101)},44)"/>`; }).join("");
    const iris = load > 0.8 ? "#3f9a2c" : "#d8232f", w = grow * (1 + wave(k * 12) * 0.08);
    return `<g transform="translate(${56 + shake[0]} ${60 - back + shake[1]}) scale(.94) translate(-56 -60)">${spikes + body(load > 0.8 ? "#eaffb8" : "#f4ffe0")}<ellipse cx="37" cy="49" rx="13" ry="11" fill="#ffe14a"/><ellipse cx="75" cy="49" rx="13" ry="11" fill="#ffe14a"/><ellipse cx="39" cy="50" rx="3.5" ry="9" fill="${iris}" stroke="none"/><ellipse cx="73" cy="50" rx="3.5" ry="9" fill="${iris}" stroke="none"/>${line("M20 34 L49 45", 8) + line("M92 34 L63 45", 8)}`
      + (load > 0.15 ? `<path d="M${42 - load * 5} 66 Q56 ${72 + load * 36} ${70 + load * 5} 66Z" fill="#5fdc1f"/><circle cx="56" cy="76" r="${load * 8}" fill="#f4ffd0" stroke="none"/>` : "")
      + (w > 0.02 ? `<path d="M${56 - 9 * w} 70 L${56 - 46 * w} 122 H${56 + 46 * w} L${56 + 9 * w} 70Z" fill="#7df02a"/><path d="M${56 - 5 * w} 70 L${56 - 27 * w} 122 H${56 + 27 * w} L${56 + 5 * w} 70Z" fill="#f6ffdc" stroke="none"/>` : "")
      + `<path d="M33 ${67 - load * 2} Q56 ${49 - load * 4} 79 ${67 - load * 2} L70 70 Q56 ${64 + (1 - load) * 14} 42 70Z" fill="#ffab1f"/></g>`; } },
};

EMOTES.Koenig = [MOVING.Koenig.draw(0.545), "Tier 3: der goldene König"];

const svg = (drawing) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-6 -9 124 124"><defs><filter id="edge" x="-10%" y="-10%" width="120%" height="120%"><feMorphology in="SourceAlpha" operator="dilate" radius="1.8" result="big"/><feFlood flood-color="#fff"/><feComposite in2="big" operator="in" result="rim"/><feMerge><feMergeNode in="rim"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs><g filter="url(#edge)" stroke="${INK}" stroke-width="4.8" stroke-linejoin="round" stroke-linecap="round">${drawing}</g></svg>`;

const browser = await chromium.launch({ channel: "msedge" });
const page = await browser.newPage();
const pictures = {};
for (const [name, [drawing]] of Object.entries(EMOTES)) {
  for (const size of [28, 56, 112, 1024]) {
    const folder = join(target, size === 1024 ? "Gross" : String(size));
    mkdirSync(folder, { recursive: true });
    await page.setViewportSize({ width: Math.max(size, 100), height: Math.max(size, 100) });
    await page.setContent(`<style>body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${svg(drawing)}`);
    const file = await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
    writeFileSync(join(folder, `${name}.png`), file);
    pictures[`${name}${size}`] = `data:image/png;base64,${file.toString("base64")}`;
  }
}
for (const [name, { frames, pause, draw, colors = 64, large = 448 }] of Object.entries(MOVING)) {
  const all = [];
  await page.setViewportSize({ width: 448, height: 448 });
  for (let i = 0; i < frames; i++) {
    await page.setContent(`<style>body{margin:0}svg{display:block;width:448px;height:448px}</style>${svg(draw(i / frames))}`);
    all.push(await page.screenshot({ omitBackground: true }));
  }
  mkdirSync(join(target, "Animiert"), { recursive: true });
  for (const size of [28, 56, 112, large]) {
    execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "image2pipe", "-c:v", "png", "-framerate", String(100 / pause), "-i", "-", "-filter_complex", `scale=${size}:${size}:flags=area,split[a][b];[a]palettegen=max_colors=${colors}:reserve_transparent=1[p];[b][p]paletteuse=dither=none:alpha_threshold=128`, "-loop", "0", join(target, "Animiert", `${name}-${size}.gif`)], { input: Buffer.concat(all) });
  }
  writeFileSync(join(target, "Animiert", `${name}-Bilder.png`), execFileSync("ffmpeg", ["-v", "error", "-f", "image2pipe", "-c:v", "png", "-i", "-", "-vf", `select='not(mod(n,${frames / 8}))',scale=150:150,tile=8x1:color=0x18181b`, "-frames:v", "1", "-f", "image2pipe", "-c:v", "png", "-"], { input: Buffer.concat(all), maxBuffer: 1e8 }));
}
const names = Object.keys(EMOTES), chat = (color, text) => `<div style="background:${color};color:${text};padding:16px 24px;font-size:19px">${names.map((n, i) => `${i === 5 ? "<br>" : ""}<b style="color:#a970ff">Chat:</b> Text <img src="${pictures[n + 28]}" style="vertical-align:middle"> &nbsp;`).join("")}</div>`;
await page.setViewportSize({ width: 1200, height: 800 });
await page.setContent(`<body style="margin:0;font-family:Inter,Segoe UI,sans-serif;background:#18181b;color:#efeff1"><div style="display:grid;grid-template-columns:repeat(5,1fr);gap:18px 8px;padding:24px;text-align:center">${names.map((n) => `<div><img src="${pictures[n + 1024]}" width="190"><div style="font-weight:800;font-size:23px">${n}</div><div style="font-size:14px;color:#adadb8">${EMOTES[n][1]}</div></div>`).join("")}</div>${chat("#0e0e10", "#efeff1")}${chat("#fff", "#0e0e10")}</body>`);
await page.screenshot({ path: join(target, "Uebersicht.png"), fullPage: true });
await browser.close();
console.log(`${names.length} Emotes in ${target}`);
