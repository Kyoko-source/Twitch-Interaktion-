"use strict";
// "Streamdeck": the scenes of Streamlabs on this PC and own links and programs as big buttons, with things of the
// bot (deckbot.js) and faders for the sound (deckmix.js). Only works inside the Windows
// program, which does the talking (tools/bot-program/Streamlabs.cs). Uses el, toast, render, page from bot.js.
const deck = { on: localStorage.getItem("bot.deck") === "1", scenes: null, active: "", problem: "", wanted: "", ticks: 0, buttons: null, form: null, edit: false, colors: {} };
try { deck.colors = JSON.parse(localStorage.getItem("bot.deck.colors")) || {}; } catch { /* broken: start without colours */ }
const COLORS = { "": "Standard", rot: "Rot", orange: "Orange", gelb: "Gelb", gruen: "Grün", tuerkis: "Türkis", blau: "Blau", lila: "Lila", pink: "Pink", grau: "Grau" };
const tint = (id) => (COLORS[deck.colors[id]] ? ` c-${deck.colors[id] || "keine"}` : "");

function paint(id, color) {
  if (color) deck.colors[id] = color; else delete deck.colors[id];
  localStorage.setItem("bot.deck.colors", JSON.stringify(deck.colors));
}

const colorPick = (now, choose) => [el("label", {}, "Farbe"), el("div", { className: "colors", role: "group", "aria-label": "Farbe" },
  Object.entries(COLORS).map(([id, label]) => el("button", { id: `color-${id}`, className: `color c-${id || "keine"}`, title: label, "aria-label": label, "aria-pressed": String(id === now), onclick: () => { choose(id); render(); } })))];
// 1: scenes, 2: also own buttons, 3: also mutes Streamlabs during an advert, 4: also volumes, 5: also the huge facecam, 6: also moves it along a way (giant.js)
const deckReady = (version = 1) => window.streamdeck >= version && Boolean(window.chrome?.webview);
const tellDeck = (message) => window.chrome.webview.postMessage(message);
const closeForm = () => { deck.form = null; render(); };
/** After news from outside: not while somebody holds a fader, the next news draws it. */
const drawDeck = () => { if (page === "deck" && state && !mix.drag) render(); };

/** Asks for the live scene; the whole list is bigger, so only now and then. */
function lookAtDeck(list = false) {
  if (!deck.buttons && deckReady(2)) tellDeck({ deck: "buttons" });
  if (deck.on && deckReady()) tellDeck({ deck: "look", list: list || !deck.scenes });
  lookAtSounds();
}

function connectDeck(on) {
  Object.assign(deck, { on, scenes: null, active: "", problem: "", wanted: "" });
  if (on) localStorage.setItem("bot.deck", "1"); else localStorage.removeItem("bot.deck");
  lookAtDeck(true);
  render();
}

function switchScene(scene) {
  deck.wanted = scene.id;
  tellDeck({ deck: "switch", id: scene.id });
  render();
}

window.chrome?.webview?.addEventListener("message", ({ data }) => {
  if (!data?.deck) return;
  queueMicrotask(() => remote.heard?.());   // after the lines below
  if ("mute" in data) { hearMute(data); return; }
  if ("cam" in data) { hearCam(data); return; }
  if ("sounds" in data || "leveled" in data) { hearSounds(data); return; }
  if ("buttons" in data || "picked" in data || "error" in data) { hearButtons(data); return; }
  if (!deck.on || !("active" in data || "problem" in data)) return;
  const before = JSON.stringify(deck);
  deck.problem = data.problem || "";
  if (deck.problem) {
    if (deck.wanted) toast("Die Szene ließ sich nicht wechseln.");
    if (deck.problem !== "busy") deck.scenes = null;   // closed: after the next start there may be other scenes
    deck.wanted = "";
  } else {
    deck.active = data.active || "";
    if (data.scenes) deck.scenes = data.scenes;
    if (deck.wanted === deck.active) deck.wanted = "";
  }
  if (before !== JSON.stringify(deck)) drawDeck();
  if (!deck.problem && !deck.scenes) lookAtDeck(true);
});

setInterval(() => {
  if (page !== "deck" || document.hidden || !session) return;
  deck.ticks += 1;
  deck.wanted = deck.ticks % 5 ? deck.wanted : "";   // never wait forever for a switch
  lookAtDeck(deck.ticks % 5 === 0);
}, 1000);

// ---- Own buttons: links, programs, files, folders. The program keeps them on this PC (DeckButtons.cs). ----

function hearButtons(data) {
  if (data.buttons) deck.buttons = data.buttons;
  if (data.saved) { if (typeof data.saved === "string" && deck.form) paint(data.saved, deck.form.color); deck.form = null; }
  if (data.picked && deck.form) Object.assign(deck.form, { target: data.picked, error: "", name: deck.form.name || data.picked.split("\\").filter(Boolean).pop().replace(/\.[a-z0-9]{1,5}$/i, "") });
  if (data.error) { if (deck.form) deck.form.error = data.error; else toast(data.error); }
  drawDeck();
}

function openForm(button) {
  deck.form = { id: button?.id || "", name: button?.name || "", target: button?.target || "", color: deck.colors[button?.id] || "", error: "", tab: button ? "" : "bot", search: "" };
  render();
  document.getElementById(button ? "deck-target" : "deck-search").focus();
}

function deckForm() {
  const form = deck.form, send = (what) => tellDeck({ deck: what, id: form.id, name: form.name, target: form.target });
  const field = (id, key, props) => el("input", { id, type: "text", value: form[key], autocomplete: "off", spellcheck: false, oninput: (e) => { form[key] = e.target.value; }, onkeydown: (e) => { if (e.key === "Enter") send("save"); }, ...props });
  return el("div", { className: "card" }, el("h2", {}, form.id ? "Knopf ändern" : "Neuer Knopf"),
    el("label", { htmlFor: "deck-target" }, "Was soll er öffnen?"), field("deck-target", "target", { placeholder: "Link oder Pfad, z. B. twitch.tv oder C:\\Spiele\\Spiel.exe", maxLength: 2000 }),
    el("div", { className: "row pickers" }, el("button", { className: "btn small", onclick: () => tellDeck({ deck: "file" }) }, "📄 Programm oder Datei suchen"), el("button", { className: "btn small", onclick: () => tellDeck({ deck: "folder" }) }, "📁 Ordner suchen")),
    el("label", { htmlFor: "deck-name" }, "Name auf dem Knopf"), field("deck-name", "name", { placeholder: "Darf leer bleiben", maxLength: 40 }),
    colorPick(form.color, (color) => { form.color = color; }),
    el("p", { className: "error", role: "alert" }, form.error),
    el("div", { className: "row pickers" }, el("button", { className: "btn main", id: "deck-save", onclick: () => send("save") }, "Speichern"), el("button", { className: "btn", onclick: closeForm }, "Abbrechen"),
      form.id && el("span", { className: "grow" }), form.id && el("button", { className: "btn", onclick: () => send("first") }, "Ganz nach vorne"), form.id && el("button", { className: "btn danger", onclick: () => { paint(form.id, ""); send("remove"); } }, "Löschen")));
}

/** A new button: something of the bot, or a link or program. */
function newButton() {
  const { form } = deck, tab = (id, label) => el("button", { className: "choice", "aria-pressed": String(form.tab === id), onclick: () => { form.tab = id; render(); } }, label);
  return [el("div", { className: "choices tabs" }, tab("bot", "🤖 Etwas vom Bot"), tab("link", "🔗 Link oder Programm")),
    form.tab === "bot" ? botPicker() : deckReady(2) ? deckForm() : newProgram("Eigene Links und Programme: dafür gibt es ein neues Programm")];
}

function openedForm() {
  const { form } = deck;
  return form.scene ? [sceneForm()] : form.fader !== undefined ? [faderForm()] : form.bot ? [botForm()] : form.tab ? newButton() : [deckForm()];
}

function ownButtons() {
  const sign = { link: "🔗", folder: "📁", file: "📄" };
  return [el("h2", {}, "Eigene Knöpfe"),
  el("div", { className: "deck" }, (deck.buttons || []).map((b) => el("button", { id: `own-${b.id}`, className: `scene${tint(b.id)}${deck.edit ? " edit" : ""}`, title: b.target, onclick: () => (deck.edit ? openForm(b) : tellDeck({ deck: "press", id: b.id })) },
    b.icon ? el("img", { src: b.icon, alt: "" }) : el("span", { className: "sign", "aria-hidden": "true" }, sign[b.kind]), el("span", {}, b.name), deck.edit && el("small", {}, "✏️ Ändern"))), botTiles(),
  el("button", { id: "deck-add", className: "scene add", onclick: () => openForm() }, el("span", { className: "sign", "aria-hidden": "true" }, "＋"), el("span", {}, "Knopf hinzufügen")))];
}

const newProgram = (title) => el("div", { className: "card" }, el("h2", {}, title),
  el("ol", { className: "steps" }, el("li", {}, "Lade es hier herunter."), el("li", {}, "Schließe dieses Fenster."), el("li", {}, "Öffne die neue Datei. Du bleibst angemeldet.")),
  el("a", { className: "btn main", href: "download/FyokosHandlanger.exe", download: "FyokosHandlanger.exe" }, "Neues Programm herunterladen"));

function pageDeck() {
  const any = deck.on && deck.scenes?.length || deck.buttons?.length || deck.bot.length || mixReady() && mix.slots.some(Boolean);
  return [el("div", { className: "row" }, el("h1", { className: "grow" }, "Streamdeck"),
    deckReady() && any && !deck.form && el("button", { className: "btn small", id: "deck-edit", onclick: () => { deck.edit = !deck.edit; render(); } }, deck.edit ? "Fertig" : "✏️ Bearbeiten")),
  el("p", { className: "soft" }, deck.edit && any ? "Klick auf die Kachel, die du ändern willst." : "Szenen, Party, Sounds, Links, Programme und Lautstärken, alles mit einem Klick."),
    ...(deckReady() ? deck.form ? openedForm() : [remote.qr && tabletCard(), ...sceneButtons(), ...faderCards(), ...ownButtons(), !remote.qr && !deck.edit && tabletCard()] : [newProgram("Dafür brauchst du das neue Programm")])].filter(Boolean);
}

function sceneForm() {
  const { id, name } = deck.form.scene;
  return el("div", { className: "card" }, el("h2", {}, name), colorPick(deck.colors[id] || "", (color) => paint(id, color)),
    el("div", { className: "row pickers" }, el("button", { className: "btn main", onclick: () => { deck.form = null; render(); } }, "Fertig")));
}

function sceneButtons() {
  if (!deck.on) {
    return [el("div", { className: "card row" }, el("div", { className: "grow" }, el("h2", { className: "flat" }, "Streamlabs verbinden"),
      el("p", { className: "soft" }, "Öffne Streamlabs auf diesem PC und klick auf Verbinden. Ein Passwort brauchst du nicht.")),
      el("button", { className: "btn main", id: "deck-connect", onclick: () => connectDeck(true) }, "Verbinden"))];
  }
  const status = deck.problem === "admin" ? "Streamlabs läuft als Administrator. Starte es normal, dann klappt es."
    : deck.problem === "closed" ? "Streamlabs ist nicht offen. Sobald du es startest, erscheinen hier deine Szenen."
      : deck.problem || !deck.scenes ? "Ich warte auf Streamlabs …" : "Verbunden mit Streamlabs";
  return [
    deck.scenes && el("div", { className: "deck" }, deck.scenes.map((scene) => {
      const live = scene.id === deck.active;
      return el("button", { id: `scene-${scene.id}`, className: `scene${tint(scene.id)}${deck.edit ? " edit" : ""}${scene.id === deck.wanted ? " soon" : ""}`, "aria-pressed": String(live), onclick: () => { if (deck.edit) { deck.form = { scene }; render(); } else switchScene(scene); } },
        el("span", {}, scene.name), el("small", {}, deck.edit ? "✏️ Ändern" : live ? "● Aktiv" : ""));
    })),
    el("div", { className: "card row" }, el("p", { className: "grow", role: "status" }, el("span", { className: `dot${deck.scenes && !deck.problem ? " on" : ""}` }), status),
      el("button", { className: "btn small", onclick: () => connectDeck(false) }, "Trennen"))];
}
