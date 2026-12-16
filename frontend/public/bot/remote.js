"use strict";
// The Streamdeck on a tablet (tablet.html), the side on the PC: sends what is on the deck, waits at the server
// for presses and carries them out here. Answers from the network also arrive when the window is minimised,
// timers then hardly run, so nothing important waits for a timer. Server: backend/app/twitch_bot_tablet.py.
const remote = { key: localStorage.getItem("bot.tablet") || "", here: false, qr: null, running: false, heard: null, note: "", noted: 0, looked: 0 };

const remoteBoard = () => ({
  scenes: (deck.on && deck.scenes || []).map(({ id, name }) => ({ id, name: name.slice(0, 200), color: deck.colors[id] || "" })),
  active: deck.active, problem: deck.on ? deck.problem : "aus",
  note: remote.note.slice(0, 200), noted: remote.noted, faders: mixReady() ? faders() : [],
  buttons: [...(deck.buttons || []).map((b) => ({ id: b.id, name: b.name.slice(0, 200), kind: b.kind, color: deck.colors[b.id] || "", icon: b.icon?.length <= 12000 ? b.icon : "" })),
    ...botButtons().map((b) => ({ ...b, kind: "bot", color: deck.colors[b.id] || "" }))],
});

const pressed = ({ kind, id, value }) => {
  if (kind === "level") setLevel(id, value);
  if (kind === "mute") setMuted(id, Boolean(value));
  if (kind === "own" && deck.bot.some((b) => b.id === id)) return pressBot(id);
  if (kind === "scene" && deck.on) tellDeck({ deck: "switch", id });
  if (kind === "own" && deck.buttons?.some((b) => b.id === id)) tellDeck({ deck: "press", id });
  return null;
};

/** While the window is hidden nobody else asks what the bot is doing, but the tablet shows whether the party is on. */
async function lookAtBot() {
  if (!document.hidden || !remote.here || !deck.bot.length || Date.now() - remote.looked < 5000) return;
  remote.looked = Date.now();
  state = await call("GET", "state");
}

/** Waits for the next word of the program, so a changed scene is sent right away. */
const nextWord = () => new Promise((resolve) => { remote.heard = resolve; setTimeout(resolve, 1500); });

async function serveTablet() {
  const { key } = remote;
  let sent = "", round = 0;
  remote.running = true;
  while (remote.key === key && session) {
    try {
      await lookAtBot();
      const board = remoteBoard(), text = JSON.stringify(board);
      const answer = await call("POST", "tablet/pc", { key, ...(text !== sent && { board }) });
      sent = answer.need ? "" : text;
      if (remote.key !== key) break;
      if (answer.tablet !== remote.here) { remote.here = answer.tablet; if (answer.tablet) remote.qr = null; if (!deck.form) drawDeck(); }
      await Promise.all(answer.presses.map(pressed));
      if (deck.on || !deck.buttons) { const word = nextWord(); lookAtDeck(round++ % 5 === 0); await word; }
    } catch { sent = ""; await new Promise((resolve) => setTimeout(resolve, 3000)); }
  }
  remote.running = remote.here = false;
}
const startRemote = () => { if (remote.key && !remote.running && session && deckReady()) serveTablet(); };
setInterval(startRemote, 1000);

async function showQr() {
  if (!remote.key) {
    remote.key = [...crypto.getRandomValues(new Uint8Array(20))].map((b) => b.toString(16).padStart(2, "0")).join("");
    localStorage.setItem("bot.tablet", remote.key);
    if (!deck.on) connectDeck(true);
  }
  startRemote();
  try { remote.qr = await call("POST", "tablet/qr", { key: remote.key }); } catch (error) { toast(error.message); }
  if (page === "deck" && session) render();
}

function dropTablet() {
  if (!confirm("Das Tablet wirklich trennen? Der alte QR-Code gilt danach nicht mehr.")) return;
  call("POST", "tablet/off", { key: remote.key }).catch(() => {});
  Object.assign(remote, { key: "", here: false, qr: null });
  localStorage.removeItem("bot.tablet");
  render();
}

function qrPicture(rows) {
  const make = (tag, values) => { const node = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const [k, v] of Object.entries(values)) node.setAttribute(k, v); return node; };
  const size = rows.length + 8, svg = make("svg", { viewBox: `0 0 ${size} ${size}`, class: "qr", role: "img", "aria-label": "QR-Code für das Tablet", "shape-rendering": "crispEdges" });
  svg.append(make("rect", { width: size, height: size, fill: "#fff" }),
    make("path", { fill: "#000", d: rows.flatMap((row, y) => [...row].map((c, x) => (c === "1" ? `M${x + 4} ${y + 4}h1v1h-1z` : ""))).join("") }));
  return svg;
}

function tabletCard() {
  const button = (label, onclick, id, more = "") => el("button", { className: `btn ${more}`, id, onclick }, label);
  if (remote.qr) {
    return el("div", { className: "card tablet" }, qrPicture(remote.qr.rows), el("div", { className: "grow" }, el("h2", {}, "📱 So kommt es aufs Tablet"),
      el("ol", { className: "steps" }, el("li", {}, "Öffne die Kamera auf dem Tablet."), el("li", {}, "Halte sie auf den QR-Code und tippe auf den Link."), el("li", {}, "Fertig! Die Knöpfe erscheinen.")),
      el("p", { className: "soft" }, "Zeig den QR-Code nicht im Stream. Wer ihn hat, kann deine Knöpfe drücken."),
      el("div", { className: "row pickers" }, button("Fertig", () => { remote.qr = null; render(); }, "tablet-hide"))));
  }
  if (!remote.key) {
    return el("div", { className: "card row" }, el("div", { className: "grow" }, el("h2", { className: "flat" }, "📱 Streamdeck auf dem Tablet"),
      el("p", { className: "soft" }, "Hier am PC richtest du alles ein, auf dem Tablet drückst du die Knöpfe.")), button("Tablet verbinden", showQr, "tablet-connect", "main"));
  }
  return el("div", { className: "card row" }, el("div", { className: "grow" },
    el("p", { role: "status" }, el("span", { className: `dot${remote.here ? " on" : ""}` }), remote.here ? "Tablet ist verbunden" : "Tablet ist gerade nicht offen"),
    el("p", { className: "soft" }, "Lass dieses Programm am PC offen, sonst kommen die Tipper nicht an.")),
  button("QR-Code zeigen", showQr, "tablet-connect", "small"), button("Trennen", dropTablet, "tablet-off", "small"));
}
