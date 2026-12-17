// Drawings used twice: by the overlay (Trip.jsx) and for the pictures on Discord (tools/discord-cards/build.mjs).
// All of it is fixed text of our own; the only thing that comes in is the drawing of a hat from twitch_bot_hat_art.py.

const pack = `<g stroke="#28160a" stroke-width="2"><rect x="-39" y="-58" width="20" height="27" rx="7" fill="#d9413b"/><rect x="-36" y="-45" width="14" height="11" rx="3" fill="#ffb13d"/><rect x="-40" y="-65" width="22" height="9" rx="4.5" fill="#3f7fd9"/></g>
<path d="M-20-55Q-2-52-6-32" fill="none" stroke="#8f1d24" stroke-width="4"/>`;

// The same chicken as in flock.js (drawBird): its feet stand at (0, 0), it is about 110 high, and a hat lies at (-6, -109) with the size 50 x 65.
export const bird = (hat = "", travels = false) => `<g stroke-linecap="round" stroke-linejoin="round"><ellipse cx="0" cy="1" rx="30" ry="5" fill="#000" opacity=".25"/>
<path class="legs" d="M-5-16-6 0H2M5-16 6 0H14" fill="none" stroke="#e08a1e" stroke-width="3.5"/>
<path d="M-18-38Q-42-62-38-34Q-34-12-4-13Q26-13 27-38L30-60A11 11 0 0 0 8-60Q6-40-18-38Z" fill="#fff6e0" stroke="#28160a" stroke-width="2.5"/>
<ellipse cx="-7" cy="-28" rx="15" ry="9" fill="#000" opacity=".13" transform="rotate(6 -7 -28)"/>${travels ? pack : ""}
${hat ? "" : '<g fill="#e23b3b"><circle cx="13" cy="-72" r="4.5"/><circle cx="19" cy="-74" r="5"/><circle cx="25" cy="-71" r="4"/></g>'}
<ellipse cx="30" cy="-51" rx="3" ry="5" fill="#e23b3b"/><path d="M29-64 41-59 29-55Z" fill="#f5a623"/><circle cx="23" cy="-62" r="2.6" fill="#1c1410"/></g>
${hat ? hat.replace("<svg ", '<svg x="-6" y="-109" ').replace(/width="\d+" height="\d+"/, 'width="50" height="65"') : ""}`;

const cloud = (x, y, k) => `<path transform="translate(${x} ${y}) scale(${k})" d="M0 0a12 12 0 0 1 4-23a18 18 0 0 1 33-5a14 14 0 0 1 17 28z" fill="#fff" opacity=".9"/>`;
const pine = (x, y, k, color) => `<g transform="translate(${x} ${y}) scale(${k})"><path d="M-4 0h8v-14h-8z" fill="#5b3a22"/><path d="M0-92 18-62H9L25-38H12L31-12H-31L-12-38H-25L-9-62H-18Z" fill="${color}"/></g>`;
const flower = (x, y, color) => `<g transform="translate(${x} ${y})"><path d="M0 0v12" stroke="#2f7d32" stroke-width="2"/>${[0, 72, 144, 216, 288].map((a) => `<ellipse cx="0" cy="-5" rx="2.6" ry="4.4" fill="${color}" transform="rotate(${a})"/>`).join("")}<circle r="2.4" fill="#ffd23f"/></g>`;
const peak = (x, y, w, h, color) => `<path d="M${x} ${y} ${x + w / 2} ${y - h} ${x + w} ${y}Z" fill="${color}"/><path d="M${x + w / 2} ${y - h}l${w * 0.15} ${h * 0.3}-${w * 0.07}-${h * 0.06}-${w * 0.07} ${h * 0.1}-${w * 0.07}-${h * 0.1}-${w * 0.08} ${h * 0.07}Z" fill="#fff"/>`;
const sky = (id, top, low) => `<defs><linearGradient id="sky-${id}" x2="0" y2="1"><stop stop-color="${top}"/><stop offset="1" stop-color="${low}"/></linearGradient></defs><rect width="400" height="220" fill="url(#sky-${id})"/>`;

// 400 wide and 220 high; the chicken stands at about y = 196.
export const SCENERY = {
  wiese: `${sky("wiese", "#58bdf5", "#d8f3ff")}<circle cx="338" cy="44" r="23" fill="#ffe25f"/><circle cx="338" cy="44" r="33" fill="#ffe25f" opacity=".3"/>${cloud(40, 62, 1)}${cloud(186, 44, 0.75)}
<path d="M0 138Q80 96 180 132T400 112V220H0Z" fill="#8fd16a"/><path d="M0 164Q110 128 230 158T400 146V220H0Z" fill="#6bbb4c"/>
<g fill="#d8a565" stroke="#8a5a2b" stroke-width="1.5">${[14, 44, 74, 104, 134].map((x) => `<path d="M${x} 168v-28l5-6 5 6v28z"/>`).join("")}<path d="M8 146h144v5H8zM8 157h144v5H8z"/></g>
<path d="M0 186Q150 168 400 182V220H0Z" fill="#54a53b"/>${[[30, 196, "#fff"], [72, 206, "#ff7ab8"], [262, 200, "#fff"], [306, 190, "#b25fe0"], [352, 203, "#ff7ab8"], [384, 192, "#fff"], [128, 196, "#b25fe0"]].map((f) => flower(...f)).join("")}`,
  wald: `${sky("wald", "#17324f", "#4d8f86")}<circle cx="76" cy="42" r="19" fill="#fff6cf"/><circle cx="84" cy="37" r="16" fill="#1d3b58"/><g fill="#fff">${[[130, 26], [196, 50], [250, 20], [318, 36], [372, 18], [28, 76]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.4"/>`).join("")}</g>
${[[10, 160, 1.05], [62, 154, 0.9], [112, 160, 1.1], [170, 152, 0.85], [222, 158, 1], [280, 152, 0.9], [332, 160, 1.12], [388, 154, 0.95]].map(([x, y, k]) => pine(x, y, k, "#1f5a4b")).join("")}
<path d="M0 158Q200 138 400 158V220H0Z" fill="#2b6b3f"/>${pine(34, 186, 1.35, "#2f7d4c")}${pine(368, 188, 1.45, "#2f7d4c")}${pine(318, 178, 0.95, "#38905a")}<path d="M0 186Q190 172 400 186V220H0Z" fill="#3c8a45"/>
<g transform="translate(92 200)"><path d="M-5 0v-11h10V0z" fill="#fff3d9"/><path d="M-13-10a13 11 0 0 1 26 0z" fill="#d9413b"/><g fill="#fff"><circle cx="-5" cy="-14" r="2"/><circle cx="4" cy="-16" r="2.2"/></g></g><g transform="translate(286 206) scale(.7)"><path d="M-5 0v-11h10V0z" fill="#fff3d9"/><path d="M-13-10a13 11 0 0 1 26 0z" fill="#d9413b"/><g fill="#fff"><circle cx="-5" cy="-14" r="2"/><circle cx="4" cy="-16" r="2.2"/></g></g>
<g fill="#ffe25f" opacity=".85"><circle cx="142" cy="146" r="2"/><circle cx="246" cy="132" r="1.8"/><circle cx="206" cy="164" r="1.6"/></g>`,
  berg: `${sky("berg", "#6f7fe0", "#ffd9c2")}<circle cx="60" cy="52" r="20" fill="#fff1c4"/>${cloud(280, 58, 0.8)}${cloud(120, 36, 0.6)}${peak(-60, 190, 220, 120, "#8c93c4")}${peak(230, 190, 230, 130, "#8c93c4")}${peak(70, 196, 250, 168, "#6f76ad")}
<path d="M195 28v-18" stroke="#3a2a20" stroke-width="2.500"/><path d="M196 10h20l-5 5 5 5h-20z" fill="#e23b3b"/><path d="M0 172Q100 150 210 170T400 162V220H0Z" fill="#dfe8f7"/><path d="M0 190Q160 174 400 188V220H0Z" fill="#fff"/>
<path d="M20 204q30-7 60 0M250 206q40-8 84 0" fill="none" stroke="#c7d5ee" stroke-width="3"/><g transform="translate(352 190)"><path d="M-2 0v-34h4V0z" fill="#7a5233"/><path d="M-20-34h34l8 7-8 7h-34z" fill="#b5793f" stroke="#7a5233" stroke-width="1.500"/></g>
<g fill="#fff">${[[40, 90], [110, 120], [168, 76], [236, 104], [300, 88], [372, 120], [330, 30], [20, 140]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.8"/>`).join("")}</g>`,
};
