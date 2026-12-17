"use strict";
// The hat shop below the stream. Twitch tells who is looking (a signed note), the bot's server checks that
// note and does the rest (backend/app/twitch_bot_hats.py). Nothing here decides about grain or hats.
const API = "https://my-aviary.de/api/bot/panel";
const ext = window.Twitch.ext, app = document.getElementById("app");
const GROUPS = [["common", "Gewöhnlich"], ["rare", "Selten"], ["epic", "Episch"], ["legendary", "Legendär"]];
let token = "", shop = null, picked = "", busy = false, problem = "";

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

/** The drawing of a hat, with or without the chicken's head below it. */
function draw(svg, head = false) {
  const chicken = `<g stroke="#281609" stroke-width="4" stroke-linejoin="round"><path d="M28 98C28 128 14 134 4 140H92C76 134 72 124 72 98Z" fill="#fff6e5"/><circle cx="50" cy="98" r="22" fill="#fff6e5"/>
    ${svg ? "" : '<g fill="#e23b3b" stroke="none"><circle cx="38" cy="75" r="9"/><circle cx="50" cy="71" r="10"/><circle cx="62" cy="75" r="8"/></g>'}
    <path d="M70 90 94 100 70 108Z" fill="#f5a623"/><ellipse cx="72" cy="117" rx="5" ry="8" fill="#e23b3b" stroke="none"/><circle cx="58" cy="94" r="5" fill="#1c1410" stroke="none"/></g>`;
  const parse = (text) => document.importNode(new DOMParser().parseFromString(text, "image/svg+xml").documentElement, true);
  const picture = parse(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${head ? "0 0 100 136" : "0 0 100 104"}" aria-hidden="true">${head ? chicken : ""}</svg>`);
  if (svg) picture.append(...parse(svg).childNodes);
  return picture;
}

async function ask(action = {}) {
  if (!token || busy) return;
  busy = true;
  try {
    // as plain text, so the browser needs no extra question to the server first
    const response = await fetch(API, { method: "POST", headers: { "Content-Type": "text/plain" }, credentials: "omit", body: JSON.stringify({ token, ...action }) });
    const answer = await response.json();
    if (answer.error) { shop = null; closed(answer.error); } else { shop = answer; problem = answer.problem || ""; render(); }
  } catch {
    if (!shop) closed("Der Laden ist gerade nicht erreichbar.");
    else if (action.do) { problem = "Das hat nicht geklappt. Bitte nochmal versuchen."; render(); }
  }
  busy = false;
}

function closed(text) {
  app.replaceChildren(el("p", { className: "wait" }, `🎩 ${text}`, el("button", { className: "btn quiet", onclick: () => ask() }, "Nochmal versuchen")));
}

const all = () => [...shop.hats, ...shop.found];

function tile(hat) {
  return el("button", { className: `hat ${hat.own ? "own" : ""} ${hat.id === picked ? "picked" : ""}`, ariaPressed: String(hat.id === picked), onclick: () => { picked = picked === hat.id ? "" : hat.id; problem = ""; render(); } },
    draw(hat.svg), hat.name, el("b", {}, hat.own ? (hat.id === shop.worn ? "Trägst du" : "Gehört dir") : `${hat.price} 🌾`));
}

function deal() {
  const hat = all().find((h) => h.id === picked);
  if (!hat) return null;
  const missing = hat.price - shop.grain, button = (label, action, quiet) => el("button", { className: `btn ${quiet ? "quiet" : ""}`, onclick: () => ask(action) }, label);
  const bar = () => { const fill = el("i"); fill.style.width = `${Math.min(100, (shop.grain / hat.price) * 100)}%`; return el("div", { className: "bar" }, fill, el("span", {}, `Dir fehlen noch ${missing} Körner`)); };
  return el("section", { className: `deal ${hat.rarity === "secret" ? "geheim" : hat.rarity}` }, el("p", {}, el("b", {}, hat.name), el("span", {}, hat.label)),
    problem && el("p", { className: "problem", role: "alert" }, problem),
    !shop.known ? button2() : hat.own ? (shop.worn === hat.id ? button("Abnehmen", { do: "wear", hat: "" }, true) : button("Aufsetzen", { do: "wear", hat: hat.id }))
      : missing > 0 ? bar() : button(`Kaufen für ${hat.price} Körner`, { do: "buy", hat: hat.id }));
}

const button2 = () => el("button", { className: "btn", onclick: () => ext.actions.requestIdShare() }, "Mit Twitch verbinden");

function render() {
  const before = app.querySelector(".shelf")?.scrollTop || 0, earn = shop.earn;
  const shown = all().find((h) => h.id === (picked || shop.worn));
  const groups = GROUPS.map(([id, label]) => el("section", { className: id }, el("h2", {}, label), el("div", { className: "grid" }, shop.hats.filter((h) => h.rarity === id).map(tile))));
  const secret = el("section", { className: "geheim" }, el("h2", {}, `Geheim · ${shop.found.length} von ${shop.found.length + shop.hidden} gefunden`),
    el("div", { className: "grid" }, shop.found.map(tile), Array.from({ length: shop.hidden }, () => el("div", { className: "hat secret" }, el("span", {}, "?"), "???"))),
    el("p", { className: "hint" }, "Die gibt es nicht zu kaufen. Manchmal fliegt einer durch den Stream. Dann schnell !claim schreiben!"));
  app.replaceChildren(...[
    el("header", { className: "top" }, el("div", { className: "mirror" }, draw(shown?.svg || "", true)), el("div", {}, el("h1", {}, shop.name ? `Hallo ${shop.name}!` : "Hut-Laden"),
      shop.known ? el("p", { className: "grain" }, `${shop.grain} 🌾 `, el("small", {}, "Körner")) : el("div", { className: "hint" }, "Damit dein Huhn einen Hut bekommt:", button2()),
      shop.known && el("p", { className: "hint" }, `Schreib im Chat, dann gibt es Körner.${earn.bits || earn.sub ? " Für Bits und Subs gibt es mehr." : ""}`))),
    el("div", { className: "shelf" }, groups, secret), deal()].filter(Boolean));
  app.querySelector(".shelf").scrollTop = before;
}

ext.onAuthorized((auth) => { token = auth.token; ask(); });   // comes again with a fresh note before the old one runs out
setInterval(() => { if (!document.hidden && shop) ask(); }, 30000);
