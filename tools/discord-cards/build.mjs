// Draws all pictures for Discord: the chicken with every hat (frontend/public/bot/huhn), the trading cards (.../karten)
// and the places it can travel to (.../reise).
//   python tools/discord-cards/hats.py > hats.json      (once after a hat was changed)
//   node tools/discord-cards/build.mjs hats.json        (uses the Edge of this PC)
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const front = new URL("../../frontend/", import.meta.url), { chromium } = createRequire(new URL("package.json", front))("@playwright/test");
const { bird, SCENERY } = await import(new URL("src/stream/scenes.mjs", front));
const { hats, cards, trips } = JSON.parse(readFileSync(process.argv[2], "utf8"));
const page = await (await chromium.launch({ channel: "msedge" })).newPage();

async function draw(folder, width, height, view, all, markup) {
  const out = fileURLToPath(new URL(`public/bot/${folder}/`, front));
  await page.setViewportSize({ width, height });
  rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
  for (const one of all) {
    await page.setContent(`<body style="margin:0"><svg width="${width}" height="${height}" viewBox="${view}" style="display:block">${markup(one)}</svg>`);
    await page.screenshot({ path: `${out}${one.file}`, ...(one.file.endsWith(".jpg") && { quality: 86 }) });
  }
  console.log(`${all.length} Bilder in ${out}`);
}

const night = ({ svg }) => `<defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#2c2148"/><stop offset="1" stop-color="#6a4aa8"/></linearGradient></defs>
<rect x="-104" y="-117" width="208" height="130" fill="url(#sky)"/><g fill="#fff" opacity=".5"><circle cx="-80" cy="-95" r="1"/><circle cx="-55" cy="-70" r=".8"/><circle cx="70" cy="-98" r="1.1"/><circle cx="88" cy="-60" r=".8"/><circle cx="55" cy="-78" r=".7"/><circle cx="-35" cy="-104" r=".8"/></g>
<ellipse cx="0" cy="22" rx="150" ry="32" fill="#4f8f4a"/>${bird(svg)}`;

// A card: frame and rays in the colour of its rarity, the picture in the middle, and what it is below.
const LOOK = { common: ["#c3cbd8", "#7d8899", "#3d4757"], rare: ["#8cc6ff", "#2f7fe0", "#143a75"], epic: ["#dda6ff", "#9b3fd6", "#43176b"], legendary: ["#fff0a6", "#f0a91c", "#7a4300"] };
const EMOJI = { ufo: "🛸", bombe: "💥", herz: "💒", fuchs: "🦊", party: "🪩", torte: "🎂", bus: "🚌", stern: "⭐", hut: "🎩", spiel: "🎮", ziel: "🎯", geschenk: "🎁", notiz: "📌" };
const rays = Array.from({ length: 12 }, (_, i) => `<path d="M0 0-38-420H38Z" transform="translate(240 126) rotate(${i * 30 + 15})"/>`).join("");
const card = ({ what, name, rarity, title, label, svg }) => {
  const [light, middle, dark] = LOOK[rarity];
  const art = what === "hut" ? svg.replace("<svg ", '<svg x="163" y="22" ').replace(/width="\d+" height="\d+"/, 'width="154" height="200"')
    : what === "huhn" ? `<ellipse cx="240" cy="262" rx="260" ry="44" fill="#4f8f4a"/><g transform="translate(236 230) scale(1.8)">${bird(svg)}</g>` : `<text x="240" y="182" font-size="132" text-anchor="middle" font-family="Segoe UI Emoji">${EMOJI[name]}</text>`;
  return `<defs><radialGradient id="back" cy=".42" r=".75"><stop stop-color="${middle}"/><stop offset="1" stop-color="${dark}"/></radialGradient>
<linearGradient id="edge" x2="1" y2="1"><stop stop-color="${light}"/><stop offset=".5" stop-color="${middle}"/><stop offset="1" stop-color="${light}"/></linearGradient><clipPath id="in"><rect x="12" y="12" width="456" height="276" rx="16"/></clipPath></defs>
<rect width="480" height="300" fill="#17131f"/><g clip-path="url(#in)"><rect width="480" height="300" fill="url(#back)"/><g fill="${light}" opacity=".16">${rays}</g>${art}
<rect y="234" width="480" height="66" fill="#17131f" opacity=".88"/></g><rect x="10" y="10" width="460" height="280" rx="18" fill="none" stroke="url(#edge)" stroke-width="${rarity === "legendary" ? 10 : 6}"/>
<g font-family="Segoe UI, sans-serif" text-anchor="middle"><text x="240" y="261" fill="#fff" font-size="25" font-weight="800">${title}</text><text x="240" y="279" fill="${light}" font-size="13" font-weight="700" letter-spacing="2">${label.toUpperCase()}</text></g>`;
};

await draw("huhn", 640, 400, "-104 -117 208 130", hats, night);
await draw("karten", 480, 300, "0 0 480 300", cards, card);
await draw("reise", 800, 440, "0 0 400 220", trips, ({ place }) => `${SCENERY[place]}<g transform="translate(200 198) scale(1.05)">${bird("", true)}</g>`);
await page.context().browser().close();
