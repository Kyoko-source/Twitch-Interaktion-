"use strict";
// The Streamdeck on the tablet: shows what the program on the PC has sent and tells it what was pressed.
// The key comes with the QR code and stays in the address, so it also works from the home screen.
const app = document.getElementById("app");
let key = /^#([0-9a-f]{40})$/.exec(location.hash)?.[1] || "";
try { if (key) localStorage.setItem("tablet.key", key); else key = localStorage.getItem("tablet.key") || ""; } catch { /* private window: the address is enough */ }
let hold = "", held = {}, sending = false, noted = null;   // hold: the fader under the finger, held: positions the PC may not know yet
let board = null, version = "", pc = false, offline = false, wanted = "", wantedAt = 0, shown = "", toastTimer = 0;

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (name.startsWith("on")) node.addEventListener(name.slice(2), value);
    else if (name in node) node[name] = value;
    else node.setAttribute(name, value);
  }
  node.append(...children.flat().filter(Boolean));
  return node;
}

function toast(text) {
  const box = document.getElementById("toast");
  box.textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.textContent = ""; }, 3000);
}

async function call(path, body) {
  const response = await fetch(`/api/bot/tablet${path}`, { method: body ? "POST" : "GET", cache: "no-store", body: body && JSON.stringify(body),
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout?.(8000) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(typeof data.detail === "string" ? data.detail : "Das hat nicht geklappt."), { known: true });
  return data;
}

async function press(kind, id, tile) {
  navigator.vibrate?.(15);
  stayAwake();
  if (kind === "scene") { wanted = id; wantedAt = Date.now(); draw(); }
  else { tile.classList.add("hit"); setTimeout(() => tile.classList.remove("hit"), 350); }
  try { await call("/press", { kind, id }); }
  catch (error) { wanted = ""; draw(); toast(error.known ? error.message : "Keine Verbindung. Ist das WLAN an?"); }
}

/** Sends the newest position, one after the other. */
async function sendLevels() {
  if (sending) return;
  sending = true;
  for (let id; (id = Object.keys(held).find((x) => !held[x].sent));) {
    held[id].sent = true;
    try { await call("/press", { kind: "level", id, value: held[id].level }); }
    catch (error) { delete held[id]; toast(error.known ? error.message : "Keine Verbindung. Ist das WLAN an?"); }
  }
  sending = false;
}

async function mute(f) {
  navigator.vibrate?.(15);
  f.muted = !f.muted;   // shown at once, the PC confirms it
  shown = "";
  draw();
  try { await call("/press", { kind: "mute", id: f.id, value: f.muted ? 1 : 0 }); }
  catch (error) { f.muted = !f.muted; shown = ""; draw(); toast(error.known ? error.message : "Keine Verbindung. Ist das WLAN an?"); }
}

async function look() {
  try {
    const answer = await call(`?seen=${version}`);
    offline = false; pc = answer.pc;
    if (answer.board) { board = answer.board; version = answer.version; if (noted !== null && board.noted > noted) toast(board.note); noted = board.noted; }
    for (const id of Object.keys(held)) if (id !== hold && held[id].sent && Date.now() - held[id].at > 3000) delete held[id];
    if (wanted && (board?.active === wanted || Date.now() - wantedAt > 5000)) {
      if (board?.active !== wanted) toast("Die Szene ließ sich nicht wechseln.");
      wanted = "";
    }
  } catch { offline = true; }
  draw();
}

const big = (icon, title, text) => el("div", { className: "center" }, el("div", { className: "card" }, el("div", { className: "logo" }, icon), el("h1", {}, title), el("p", { className: "soft" }, text)));
const fullscreen = () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => {}); };

function fader(f, live) {
  const level = held[f.id]?.level ?? f.level, off = !live || !f.ready, letGo = () => { hold = ""; };
  const text = el("span", {}, f.muted ? "Stumm" : `${level} %`);
  const input = el("input", { id: f.id, type: "range", min: 0, max: 100, step: 1, value: String(level), disabled: off, "aria-label": `Lautstärke ${f.name}`,
    oninput: () => { hold = f.id; held[f.id] = { level: Number(input.value), at: Date.now(), sent: false }; input.style.setProperty("--at", `${input.value}%`); if (!f.muted) text.textContent = `${input.value} %`; sendLevels(); },
    onchange: letGo, onpointerup: letGo, onpointercancel: letGo });
  input.style.setProperty("--at", `${level}%`);
  return el("div", { className: `fader${f.color ? ` c-${f.color}` : ""}${f.muted ? " muted" : ""}` },
    el("div", { className: "row" }, el("b", { className: "grow" }, f.name), text, el("button", { className: "btn", disabled: off, "aria-pressed": String(f.muted), "aria-label": `${f.name} stumm`, onclick: () => mute(f) }, f.muted ? "🔇" : "🔊")), input);
}

function draw() {
  if (hold) return;   // a finger is on a fader
  const now = JSON.stringify([version, pc, offline, wanted, Object.keys(held)]);   // nothing new: leave the page alone, a finger may be on it
  if (now === shown) return;
  shown = now;
  const scroll = document.querySelector("main")?.scrollTop || 0;
  if (!key) return app.replaceChildren(big("📱", "Streamdeck", "Scanne den QR-Code aus Fyokos Handlanger: am PC auf Streamdeck klicken, dann auf „Tablet verbinden“."));
  if (!board) {
    return app.replaceChildren(offline ? big("🔌", "Keine Verbindung", "Ist das WLAN an? Ich versuche es weiter.")
      : big("💻", "Ich warte auf den PC", "Öffne dort Fyokos Handlanger. Klappt es nicht, scanne den QR-Code neu."));
  }
  const live = pc && !offline, sign = { link: "🔗", folder: "📁", file: "📄" };
  const tile = (x, kind, ...inside) => el("button", { id: `${kind}-${x.id}`, className: `scene${x.color ? ` c-${x.color}` : ""}${kind === "scene" && x.id === wanted ? " soon" : ""}`, disabled: !live,
    ...(kind === "scene" ? { "aria-pressed": String(x.id === board.active) } : x.on && { "aria-pressed": "true" }), onclick: (e) => press(kind, x.id, e.currentTarget) }, inside);
  const status = offline ? "Keine Verbindung" : !pc ? "Der PC antwortet nicht. Ist Fyokos Handlanger offen?" : board.problem === "closed" ? "Streamlabs ist am PC nicht offen" : board.problem === "admin" ? "Streamlabs läuft als Administrator" : "Verbunden";
  app.replaceChildren(el("main", {},
    el("div", { className: "row top" }, el("p", { className: "grow", role: "status" }, el("span", { className: `dot${status === "Verbunden" ? " on" : ""}` }), status),
      document.fullscreenEnabled && el("button", { className: "btn", onclick: fullscreen }, "⛶ Vollbild")),
    board.scenes.length > 0 && el("h2", {}, "Szenen"),
    el("div", { className: "deck" }, board.scenes.map((s) => tile(s, "scene", el("span", {}, s.name), el("small", {}, s.id === board.active ? "● Aktiv" : "")))),
    ...(board.faders?.length ? [el("h2", {}, "Regler"), el("div", { className: "mixer" }, board.faders.map((f) => fader(f, live)))] : []),
    board.buttons.length > 0 && el("h2", {}, "Knöpfe"),
    el("div", { className: "deck" }, board.buttons.map((b) => tile(b, "own", b.icon ? el("img", { src: b.icon, alt: "" }) : el("span", { className: "sign", "aria-hidden": "true" }, b.emoji || sign[b.kind]), el("span", {}, b.name), b.on && el("small", {}, "● Aktiv")))),
    !board.scenes.length && !board.buttons.length && !board.faders?.length && el("p", { className: "soft" }, "Noch keine Knöpfe. Richte sie am PC unter Streamdeck ein.")));
  document.querySelector("main").scrollTop = scroll;
}

// The screen stays on while the deck is open. Browsers only allow it after a touch.
let awake = null;
async function stayAwake() {
  if (awake && !awake.released) return;
  try { awake = await navigator.wakeLock?.request("screen"); } catch { /* battery saver */ }
}
document.addEventListener("pointerdown", stayAwake);
document.addEventListener("visibilitychange", () => { if (!document.hidden) { stayAwake(); if (key) look(); } });
window.addEventListener("hashchange", () => location.reload());   // a new QR code

draw();
(async () => {
  while (key) {
    if (!document.hidden) await look();
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
})();

let loaded = "";
async function checkVersion() {
  try {
    const now = (await Promise.all(["tablet.js", "bot.css"].map(async (file) => { const r = await fetch(file, { cache: "no-store" }); if (!r.ok) throw new Error("offline"); return r.text(); }))).join();
    if (!loaded) loaded = now; else if (now !== loaded) location.reload();
  } catch { /* server restarting */ }
}
checkVersion();
setInterval(checkVersion, 300000);
