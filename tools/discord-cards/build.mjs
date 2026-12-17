// Draws the chicken with every hat for the Discord cards: frontend/public/bot/huhn/*.png
//   python tools/discord-cards/hats.py > hats.json      (once after a hat was changed)
//   node tools/discord-cards/build.mjs hats.json        (uses the Edge of this PC)
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const front = new URL("../../frontend/", import.meta.url), { chromium } = createRequire(new URL("package.json", front))("@playwright/test");
const out = fileURLToPath(new URL("public/bot/huhn/", front)), hats = JSON.parse(readFileSync(process.argv[2], "utf8"));
// The same chicken as in frontend/src/stream/flock.js (drawBird), where a hat lies at (-6, -109) with the size 50 x 65.
const bird = (hat) => `<g stroke-linecap="round" stroke-linejoin="round"><ellipse cx="0" cy="1" rx="30" ry="5" fill="#000" opacity=".25"/>
<path d="M-5-16-6 0H2M5-16 6 0H14" fill="none" stroke="#e08a1e" stroke-width="3.5"/>
<path d="M-18-38Q-42-62-38-34Q-34-12-4-13Q26-13 27-38L30-60A11 11 0 0 0 8-60Q6-40-18-38Z" fill="#fff6e0" stroke="#28160a" stroke-width="2.5"/>
<ellipse cx="-7" cy="-28" rx="15" ry="9" fill="#000" opacity=".13" transform="rotate(6 -7 -28)"/>
${hat ? "" : '<g fill="#e23b3b"><circle cx="13" cy="-72" r="4.5"/><circle cx="19" cy="-74" r="5"/><circle cx="25" cy="-71" r="4"/></g>'}
<ellipse cx="30" cy="-51" rx="3" ry="5" fill="#e23b3b"/><path d="M29-64 41-59 29-55Z" fill="#f5a623"/><circle cx="23" cy="-62" r="2.6" fill="#1c1410"/></g>
${hat ? hat.replace("<svg ", '<svg x="-6" y="-109" ').replace(/width="\d+" height="\d+"/, 'width="50" height="65"') : ""}`;
const page = await (await chromium.launch({ channel: "msedge" })).newPage({ viewport: { width: 640, height: 400 } });
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
for (const { file, svg } of hats) {
  await page.setContent(`<body style="margin:0"><svg width="640" height="400" viewBox="-104 -117 208 130" style="display:block">
<defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#2c2148"/><stop offset="1" stop-color="#6a4aa8"/></linearGradient></defs>
<rect x="-104" y="-117" width="208" height="130" fill="url(#sky)"/><g fill="#fff" opacity=".5"><circle cx="-80" cy="-95" r="1"/><circle cx="-55" cy="-70" r=".8"/><circle cx="70" cy="-98" r="1.1"/><circle cx="88" cy="-60" r=".8"/><circle cx="55" cy="-78" r=".7"/><circle cx="-35" cy="-104" r=".8"/></g>
<ellipse cx="0" cy="22" rx="150" ry="32" fill="#4f8f4a"/>${bird(svg)}</svg>`);
  await page.screenshot({ path: `${out}${file}` });
}
await page.context().browser().close();
console.log(`${hats.length} Bilder in ${out}`);
