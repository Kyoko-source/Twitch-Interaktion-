"use strict";
// "Werbung": plays our own videos full screen on stream. Everything else is silent meanwhile: the overlay sees to its own
// sounds, the Windows program to Streamlabs (tools/bot-program/AdMute.cs). Uses el, act, render, page from bot.js.
let mute = "";   // what the program says about Streamlabs on this PC
const lookAtMute = () => { if (deckReady(3)) tellDeck({ deck: "mute" }); };

function hearMute(data) {
  if (mute === data.mute) return;
  mute = data.mute;
  if (page === "ads" && state) render();
}

setInterval(() => { if (page === "ads" && !document.hidden && session) lookAtMute(); }, 5000);

const MUTE = {
  ready: [true, "Bereit", "Während der Werbung sind Mikrofon, Spiel, Musik und alles andere in Streamlabs stumm. Danach kommt der Ton von allein zurück."],
  closed: [false, "Streamlabs ist nicht offen", "Öffne Streamlabs auf diesem PC, dann schalte ich dort während der Werbung alles stumm."],
  admin: [false, "Streamlabs läuft als Administrator", "Starte es normal, sonst kann ich dort nichts stumm schalten."],
  overlay: [false, "Das Overlay fehlt in Streamlabs", "Ich finde auf diesem PC keine Browser-Quelle mit /stream/control. Nur dort läuft die Werbung."],
  silent: [false, "Das Overlay ist stumm geschaltet", "Schalte die Overlay-Quelle im Audiomixer von Streamlabs an, sonst hat die Werbung keinen Ton."],
  desktop: [false, "Fast bereit", "Öffne in Streamlabs die Einstellungen der Overlay-Quelle und schalte „Audio über OBS steuern“ ein. Sonst bleibt der Desktop-Ton während der Werbung an."],
};

function muteCard() {
  if (!deckReady(3)) return newProgram("Für stummes Mikrofon und Spiel brauchst du das neue Programm");
  const [good, title, text] = MUTE[mute] || [false, "Ich schaue nach Streamlabs …", "Einen Moment."];
  return el("div", { className: `card${good || !MUTE[mute] ? "" : " warn"}`, role: "status" },
    el("h2", {}, el("span", { className: `dot${good ? " on" : ""}` }), title), el("p", { className: "soft" }, text),
    good && el("p", { className: "soft" }, "Lass dieses Programm dafür auf dem Streaming-PC offen."));
}

function pageAds() {
  const now = state.ad, long = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")} Min.`;
  return [
    el("h1", {}, "Werbung"),
    el("p", { className: "soft" }, "Spielt ein Video im Vollbild im Stream. Alle anderen Töne sind so lange stumm."),
    now && el("div", { className: "card row" }, el("p", { className: "grow", role: "status" }, el("span", { className: "dot on" }), "Läuft gerade: ", el("b", {}, now.label)),
      el("button", { className: "btn danger", id: "ad-stop", onclick: () => act("POST", "ad", { video: "" }, "Werbung beendet") }, "⏹ Beenden")),
    el("div", { className: "card" }, el("ul", { className: "list" }, state.ads.map((ad) => el("li", {},
      el("span", { className: "grow" }, el("b", {}, ad.label), el("div", { className: "soft" }, long(ad.seconds))),
      el("button", { className: "btn main", id: `ad-${ad.id}`, disabled: Boolean(now), "aria-label": `${ad.label} abspielen`, onclick: () => act("POST", "ad", { video: ad.id }, `${ad.label} startet im Stream`) }, "▶ Abspielen")))),
      el("p", { className: "soft" }, "Mods können auch im Chat starten: !werbung trailer, doku, news, marelle oder afterplay, und mit !werbung stopp beenden.")),
    muteCard(),
  ];
}
