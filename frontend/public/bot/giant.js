"use strict";
// Extras "Riesen-Marelle": the facecam fills the picture and turns around twice. The program on the streaming PC moves the
// camera in Streamlabs (tools/bot-program/Giant.cs, server: twitch_bot_giant.py). Uses el, act, pick from bot.js and extras.js.
const cam = { state: "", cams: [], chosen: "" };   // what the program says about Streamlabs on this PC
const askCam = (more) => { if (deckReady(5)) tellDeck({ deck: "cam", ...more }); };

function hearCam(data) {
  const before = JSON.stringify(cam);
  cam.state = data.cam;
  if (data.cams) Object.assign(cam, { cams: data.cams, chosen: data.chosen });
  if (before !== JSON.stringify(cam) && page === "extras" && sub === "giant" && state) render();
}

setInterval(() => { if (page === "extras" && sub === "giant" && !document.hidden && session) askCam(); }, 3000);

EXTRAS.giant = ["🌀", "Riesen-Marelle", "Die Facecam wird riesig und dreht sich zweimal", () => (state.giant.busy ? "Läuft" : "Bereit")];

const CAM = {
  ready: [true, "Bereit", "Die Facecam ist in der aktuellen Szene zu sehen."],
  hidden: [false, "Keine Facecam in dieser Szene", "Wechsle in Streamlabs zu einer Szene, in der die Kamera zu sehen ist."],
  none: [false, "Keine Kamera in Streamlabs", "Ich finde dort keine Quelle vom Typ „Videoaufnahmegerät“."],
  overlay: [false, "Das ist nicht der Streaming-PC", "In diesem Streamlabs fehlt das Overlay. Der Knopf wirkt nur auf dem PC, der streamt."],
  closed: [false, "Streamlabs ist nicht offen", "Der Knopf wirkt auf dem PC, der streamt. Dort müssen Streamlabs und dieses Programm offen sein."],
  admin: [false, "Streamlabs läuft als Administrator", "Starte es normal, sonst kann ich die Kamera nicht bewegen."],
};

SUBPAGES.giant = () => {
  if (!cam.state) askCam();
  const [good, title, text] = CAM[cam.state] || [false, "Ich schaue nach Streamlabs …", "Einen Moment."];
  return [
    el("p", { className: "soft" }, "Marelles Facecam wächst über das ganze Bild, dreht sich zweimal komplett und springt zurück an ihren Platz. Das dauert etwa 5 Sekunden."),
    el("div", { className: "card row" }, el("h2", { className: "grow flat" }, "Riesen-Marelle"),
      el("button", { className: "btn main", id: "giant-go", disabled: state.giant.busy, onclick: () => act("POST", "giant", undefined, "Gleich wird Marelle riesig") }, state.giant.busy ? "Läuft …" : "🌀 Los!")),
    deckReady(5) ? el("div", { className: `card${good || !CAM[cam.state] ? "" : " warn"}`, role: "status" }, el("h2", {}, el("span", { className: `dot${good ? " on" : ""}` }), title), el("p", { className: "soft" }, text))
      : newProgram("Auf dem Streaming-PC muss das neue Programm offen sein"),
    deckReady(5) && cam.cams.length > 1 && pick("Welche Kamera?", cam.chosen, [["", "Automatisch"], ...cam.cams.map((c) => [c.id, c.name])], (choose) => askCam({ choose })),
  ].filter(Boolean);
};
