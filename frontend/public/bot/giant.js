"use strict";
// Extras "Chaos" (twitch_bot_chaos.py): chickens steal the facecam, pinball, a fake crash, ...
// Extras "Riesen-Marelle": the facecam fills the picture and turns around twice. The program on the streaming PC moves the
// camera in Streamlabs (tools/bot-program/Giant.cs, server: twitch_bot_giant.py). Uses el, act, pick from bot.js and extras.js.
const cam = { state: "", cams: [], chosen: "" };   // what the program says about Streamlabs on this PC
const askCam = (more) => { if (deckReady(5)) tellDeck({ deck: "cam", ...more }); };

function hearCam(data) {
  const before = JSON.stringify(cam);
  cam.state = data.cam;
  if (data.cams) Object.assign(cam, { cams: data.cams, chosen: data.chosen });
  if (before !== JSON.stringify(cam) && camPage() && state) render();
}

const camPage = () => page === "extras" && (sub === "giant" || sub === "chaos" || sub === "marelle");
setInterval(() => { if (camPage() && !document.hidden && session) askCam(); }, 3000);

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
  return [
    el("p", { className: "soft" }, "Marelles Facecam wächst über das ganze Bild, dreht sich zweimal komplett und springt zurück an ihren Platz. Das dauert etwa 5 Sekunden."),
    el("div", { className: "card row" }, el("h2", { className: "grow flat" }, "Riesen-Marelle"),
      el("button", { className: "btn main", id: "giant-go", disabled: state.giant.busy, onclick: () => act("POST", "giant", undefined, "Gleich wird Marelle riesig") }, state.giant.busy ? "Läuft …" : "🌀 Los!")),
    ...camCards(5),
  ].filter(Boolean);
};

/** Is the camera ready, and which one is it? version: what the program has to be able to do. */
function camCards(version) {
  if (!deckReady(version)) return [newProgram("Auf dem Streaming-PC muss das neue Programm offen sein")];
  if (!cam.state) askCam();
  const [good, title, text] = CAM[cam.state] || [false, "Ich schaue nach Streamlabs …", "Einen Moment."];
  return [
    el("div", { className: `card${good || !CAM[cam.state] ? "" : " warn"}`, role: "status" }, el("h2", {}, el("span", { className: `dot${good ? " on" : ""}` }), title), el("p", { className: "soft" }, text)),
    cam.cams.length > 1 && pick("Welche Kamera?", cam.chosen, [["", "Automatisch"], ...cam.cams.map((c) => [c.id, c.name])], (choose) => askCam({ choose })),
  ];
}

EXTRAS.marelle = ["🔴", "!marelle", "Rüdiger Rührei erklärt, wer Marelle ist", () => (state.marelle.busy ? "Läuft" : state.marelle.on ? "An" : "Aus")];

SUBPAGES.marelle = () => {
  const m = state.marelle, save = (change) => submit("PUT", "marelle", { on: m.on, pause: m.pause, x: m.x, y: m.y, size: m.size, ...change });
  const face = el("div", { id: "face", role: "img", "aria-label": "Das Bild deiner Facecam. Klick dahin, wo Marelles Gesicht ist.", onclick: (e) => {
    const box = face.getBoundingClientRect(), at = (n) => Math.round(Math.max(5, Math.min(95, n * 100))); save({ x: at((e.clientX - box.left) / box.width), y: at((e.clientY - box.top) / box.height) });
  } }, el("i", {}));
  const circle = face.firstChild; Object.assign(circle.style, { left: `${m.x}%`, top: `${m.y}%`, height: `${m.size}%` });
  return [
    el("p", { className: "soft" }, "Schreibt jemand !marelle, füllt die Facecam das ganze Bild, und ein roter Kreis erscheint um Marelles Gesicht. Dann kommt Rüdiger Rührei, zeigt mit dem Zeigestock darauf und fragt, wer da so dumme Befehle tippt. Mit Namen. Das dauert 13 Sekunden."),
    el("div", { className: "card row" }, toggle(m.on, "!marelle", () => save({ on: !m.on })), el("h2", { className: "grow flat" }, "!marelle"),
      el("button", { className: "btn main", id: "marelle-go", disabled: m.busy, onclick: () => act("POST", "marelle/test", undefined, "Rüdiger ist unterwegs") }, m.busy ? "Läuft …" : "🔴 Testen")),
    el("div", { className: "card" }, el("h2", {}, "Wo ist Marelles Gesicht?"), el("p", { className: "soft" }, "Das ist die Facecam, wenn sie das ganze Bild füllt. Klick dahin, wo das Gesicht ist."), face),
    pick("Wie groß ist der Kreis?", m.size, [[35, "Klein"], [50, "Normal"], [70, "Groß"]], (size) => save({ size })),
    pick("Wie oft geht der Befehl?", m.pause, [[30, "Alle 30 Sekunden"], [120, "Alle 2 Minuten"], [300, "Alle 5 Minuten"], [900, "Alle 15 Minuten"]], (pause) => save({ pause })),
    el("p", { className: "soft" }, "Mods können ihn jederzeit benutzen. Während Raid-Show, Eskalation, Werbung und Clip-Kino passiert nichts. Mit !stopp ist es sofort vorbei."),
    state.chaos.problem && el("div", { className: "card warn" }, state.chaos.problem),
    ...camCards(6),
  ].filter(Boolean);
};

EXTRAS.of = ["🚔", "!of", "Das SEK holt, wer das eintippt", () => (state.of.busy ? "Läuft" : state.of.on ? "An" : "Aus")];

SUBPAGES.of = () => {
  const o = state.of, save = (change) => submit("PUT", "of", { on: o.on, pause: o.pause, timeout: o.timeout, ...change });
  return [
    el("p", { className: "soft" }, "Schreibt jemand !of, läuft ein kleiner Film mit seinem Namen: Er sucht auf KyokoSearch etwas Peinliches, das Internet stürzt ab, das SEK sprengt die Tür und nimmt ihn fest. Das dauert 36 Sekunden."),
    el("div", { className: "card row" }, toggle(o.on, "!of", () => save({ on: !o.on })), el("h2", { className: "grow flat" }, "!of"),
      el("button", { className: "btn main", id: "of-go", disabled: o.busy, onclick: () => act("POST", "of/test", undefined, "Das SEK rückt aus") }, o.busy ? "Läuft …" : "🚔 Testen")),
    pick("Was passiert am Ende?", o.timeout, [[true, "600 Sekunden Timeout"], [false, "Nur der Film"]], (timeout) => save({ timeout })),
    pick("Wie oft geht der Befehl?", o.pause, [[60, "Jede Minute"], [300, "Alle 5 Minuten"], [900, "Alle 15 Minuten"], [1800, "Alle 30 Minuten"]], (pause) => save({ pause })),
    el("p", { className: "soft" }, "Mods sehen nur den Film, Twitch erlaubt bei ihnen keinen Timeout. Mit !stopp ist der Film sofort vorbei, dann gibt es auch keinen Timeout. Beim Testen bekommt niemand einen."),
  ];
};

EXTRAS.chaos = ["🌪️", "Chaos", "Zombies, Pop-ups, Flipper, Erdbeben und mehr", () => (state.chaos.now ? "Läuft" : "Bereit")];

// [what, emoji, name, message, description]; also on the Streamdeck
const CHAOS = [
  ["button", "🔴", "Roter Knopf", "Der Knopf kommt. Bloß nicht drücken!", "Ein großer Knopf erscheint, auf dem NICHT DRÜCKEN steht. Wer zuerst !drücken schreibt, steht groß im Bild, und dann passiert etwas Zufälliges: von Konfetti bis Weltuntergang. Drückt eine Minute lang niemand, verschwindet er wieder."],
  ["crash", "💻", "Fake-Absturz", "Oh nein, Marelle.exe stürzt ab", "Ein blauer Bildschirm sagt: Marelle.exe funktioniert nicht mehr. Dann klopft es, und ein Huhn pickt sich von innen durch. Das dauert 15 Sekunden."],
  ["zombies", "🧟", "Zombie-Angriff", "Die Zombies kommen!", "Der Stream wird zum Shooter: Zombies kommen auf Marelle zu, und über jedem steht ein Wort. Wer es fehlerfrei in den Chat schreibt, schießt ihn ab. Wer zu nah kommt, beißt zu. Je mehr der Chat trifft, desto mehr kommen, und zum Schluss kommt ein Boss. Der Kampf dauert eine Minute, danach stehen die besten Schützen da."],
  ["popups", "🪟", "Werbe-Pop-ups", "Eine kurze Werbung", "Alte Internet-Fenster ploppen auf: „Heiße Hennen in deiner Nähe!“ Ein Huhn klickt sie genervt weg, aber für jedes kommen zwei neue, bis der Bildschirm voll ist und ihm der Kragen platzt. Das dauert 21 Sekunden."],
  ["pinball", "🎰", "Marelle-Flipper", "Marelle wird abgeschossen", "Die Facecam ist die Kugel. Sie knallt gegen Pilze aus Eiern und sammelt Punkte, unten schießen zwei Hühner sie wieder hoch. Am Ende steht der Highscore da. Das dauert 22 Sekunden."],
  ["quake", "🫨", "Erdbeben", "Festhalten!", "Die Facecam und das ganze Bild werden durchgeschüttelt, Putz bröckelt, und die Hühner fallen um. Das dauert 7 Sekunden. Ohne das Programm auf dem Streaming-PC wackelt alles außer der Kamera."],
  ["clean", "🧽", "Putzhuhn", "Das Putzhuhn kommt", "Ein Huhn putzt den Bildschirm von innen, haucht dagegen, malt ein Herz und rutscht quietschend ab. Das dauert 17 Sekunden."],
  ["theft", "🐔", "Hühner klauen Marelle", "Die Hühner schleichen sich an", "Vier Hühner tragen die Facecam quer über den Bildschirm, streiten sich und lassen sie fallen. Danach hängen sie Marelle wieder gerade hin. Das dauert 20 Sekunden."],
];

SUBPAGES.chaos = () => [
  ...CHAOS.map(([what, emoji, name, done, text]) => el("div", { className: "card" }, el("div", { className: "row" }, el("h2", { className: "grow flat" }, `${emoji} ${name}`),
    el("button", { className: "btn main", id: `chaos-${what}`, disabled: Boolean(state.chaos.now), "aria-label": `${name} starten`, onclick: () => act("POST", "chaos", { what }, done) }, state.chaos.now === what ? "Läuft …" : "Los!")),
    el("p", { className: "soft below" }, text, what === "pinball" && state.chaos.best > 0 && ` Highscore: ${state.chaos.best.toLocaleString("de-DE")} Punkte.`, what === "zombies" && state.chaos.zombies > 0 && ` Rekord: ${state.chaos.zombies} Zombies.`))),
  state.chaos.problem && el("div", { className: "card warn" }, state.chaos.problem),
  el("p", { className: "soft" }, "Mit !stopp im Chat ist alles sofort vorbei. Für Flipper und geklaute Facecam muss auf dem Streaming-PC dieses Programm offen sein, der Rest geht auch ohne."),
  ...camCards(6),
].filter(Boolean);
