"use strict";
// "Streamdeck": the scenes of Streamlabs on this PC as big buttons. Only works inside the Windows
// program, which does the talking (tools/bot-program/Streamlabs.cs). Uses el, toast, render, page from bot.js.
const deck = { on: localStorage.getItem("bot.deck") === "1", scenes: null, active: "", problem: "", wanted: "", ticks: 0 };
const deckReady = () => Boolean(window.streamdeck && window.chrome?.webview);

/** Asks for the live scene; the whole list is bigger, so only now and then. */
function lookAtDeck(list = false) {
  if (deck.on && deckReady()) window.chrome.webview.postMessage({ deck: "look", list: list || !deck.scenes });
}

function connectDeck(on) {
  Object.assign(deck, { on, scenes: null, active: "", problem: "", wanted: "" });
  if (on) localStorage.setItem("bot.deck", "1"); else localStorage.removeItem("bot.deck");
  lookAtDeck(true);
  render();
}

function switchScene(scene) {
  deck.wanted = scene.id;
  window.chrome.webview.postMessage({ deck: "switch", id: scene.id });
  render();
}

window.chrome?.webview?.addEventListener("message", ({ data }) => {
  if (!data?.deck || !deck.on) return;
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
  if (page === "deck" && state && before !== JSON.stringify(deck)) render();
  if (!deck.problem && !deck.scenes) lookAtDeck(true);
});

setInterval(() => {
  if (page !== "deck" || document.hidden || !session) return;
  deck.ticks += 1;
  deck.wanted = deck.ticks % 5 ? deck.wanted : "";   // never wait forever for a switch
  lookAtDeck(deck.ticks % 5 === 0);
}, 1000);

function pageDeck() {
  const head = [el("h1", {}, "Streamdeck"), el("p", { className: "soft" }, "Wechsle deine Streamlabs-Szenen mit einem Klick.")];
  if (!deckReady()) {
    return [...head, el("div", { className: "card" }, el("h2", {}, "Dafür brauchst du das neue Programm"),
      el("ol", { className: "steps" }, el("li", {}, "Lade es hier herunter."), el("li", {}, "Schließe dieses Fenster."), el("li", {}, "Öffne die neue Datei. Du bleibst angemeldet.")),
      el("a", { className: "btn main", href: "download/FyokosHandlanger.exe", download: "FyokosHandlanger.exe" }, "Neues Programm herunterladen"))];
  }
  if (!deck.on) {
    return [...head, el("div", { className: "card row" }, el("div", { className: "grow" }, el("h2", { className: "flat" }, "Streamlabs verbinden"),
      el("p", { className: "soft" }, "Öffne Streamlabs auf diesem PC und klick auf Verbinden. Ein Passwort brauchst du nicht.")),
      el("button", { className: "btn main", id: "deck-connect", onclick: () => connectDeck(true) }, "Verbinden"))];
  }
  const status = deck.problem === "admin" ? "Streamlabs läuft als Administrator. Starte es normal, dann klappt es."
    : deck.problem === "closed" ? "Streamlabs ist nicht offen. Sobald du es startest, erscheinen hier deine Szenen."
      : deck.problem || !deck.scenes ? "Ich warte auf Streamlabs …" : "Verbunden mit Streamlabs";
  return [...head,
    deck.scenes && el("div", { className: "deck" }, deck.scenes.map((scene) => {
      const live = scene.id === deck.active;
      return el("button", { id: `scene-${scene.id}`, className: `scene${scene.id === deck.wanted ? " soon" : ""}`, "aria-pressed": String(live), onclick: () => switchScene(scene) },
        el("span", {}, scene.name), el("small", {}, live ? "● Aktiv" : ""));
    })),
    el("div", { className: "card row" }, el("p", { className: "grow", role: "status" }, el("span", { className: `dot${deck.scenes && !deck.problem ? " on" : ""}` }), status),
      el("button", { className: "btn small", onclick: () => connectDeck(false) }, "Trennen"))].filter(Boolean);
}
