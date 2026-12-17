"use strict";
// Extras "Hut-Laden": grain, the shop below the stream and the secret hats (backend/app/twitch_bot_hats.py).
// Uses el, act, submit, pick, field, toggle, state ... from bot.js and extras.js.
SUBPAGES.hats = () => {
  const h = state.hats, ready = h.on && state.flock.on;
  const save = (change) => submit("PUT", "hats", { on: h.on, message: h.message, bits: h.bits, sub: h.sub, secret: h.secret, minutes: h.minutes, ...change });
  const number = (key, low, high) => Math.min(high, Math.max(low, Math.round(Number(value(`hat-${key}`, h[key])) || 0)));
  const step = (n, ...text) => el("p", { className: "below" }, el("b", {}, `${n}. `), ...text);
  return [
    el("p", { className: "soft" }, "Wer schreibt, sammelt Körner. Damit kaufen die Zuschauer Hüte, und ihr Huhn trägt sie im Stream."),
    h.on && !state.flock.on && el("div", { className: "card warn" }, "Die Hühner sind aus. Schalte sie unter Extras → Hühner ein, sonst sieht man keine Hüte."),
    el("div", { className: "card" }, el("div", { className: "row" }, toggle(h.on, "Hut-Laden", () => save({ on: !h.on })), el("h2", { className: "grow flat" }, "Hut-Laden öffnen")),
      el("p", { className: "below" }, "15 Hüte zu kaufen: 8 gewöhnliche für 150 Körner, 4 seltene für 750, 2 epische für 2000 und ein legendärer für 6000."),
      el("p", { className: "soft below" }, `Bisher sammeln ${h.people} Leute, ${h.bought} Hüte sind vergeben. Im Chat geht es auch: !körner, !hüte, !kaufen NAME und !hut NAME.`)),
    el("div", { className: "card form" }, el("h2", {}, "🌾 Wie viele Körner gibt es?"), el("p", { className: "soft" }, "Nachrichten zählen höchstens alle 30 Sekunden, damit niemand den Chat vollschreibt. Verschenkte Subs zählen für die Person, die sie bezahlt."),
      el("div", { className: "row" }, field("hat-message", "Für eine Nachricht", { type: "number", small: true }, String(h.message)), field("hat-bits", "Für 100 Bits", { type: "number", small: true }, String(h.bits)), field("hat-sub", "Für einen Sub", { type: "number", small: true }, String(h.sub))),
      saveRow("Speichern", () => save({ message: number("message", 1, 100), bits: number("bits", 0, 1000), sub: number("sub", 0, 5000) }))),
    el("div", { className: "card" }, el("div", { className: "row" }, toggle(h.secret, "Geheime Hüte", () => save({ secret: !h.secret })), el("h2", { className: "grow flat" }, "❓ Geheime Hüte"),
      el("button", { className: "btn", id: "hat-fly", disabled: !ready || h.flying, onclick: () => act("POST", "hats/fly", undefined, "Ein Hut fliegt los") }, h.flying ? "Fliegt gerade …" : "🎩 Jetzt einen losschicken")),
      el("p", { className: "soft below" }, "Fünf Hüte kann man nicht kaufen. Ab und zu fliegt einer als schwarzer Schatten durchs Bild, und der Chat hat 30 Sekunden für !claim. Schreibt das nur einer, gehört der Hut ihm. Sonst erscheint im Stream ein Satz: Wer ihn zuerst fehlerfrei in den Chat schreibt, gewinnt."),
      el("p", { className: "soft below" }, "Von allein kommt ein Hut nur, wenn der Stream läuft und mindestens zwei Hühner wach sind. Wer ihn gewinnt, behält ihn, auch wenn du ihn selbst losschickst.")),
    h.secret && pick("Wie oft fliegt ungefähr einer vorbei?", h.minutes, [[45, "Alle 45 Minuten"], [90, "Alle 90 Minuten"], [180, "Alle 3 Stunden"]], (minutes) => save({ minutes })),
    el("div", { className: "card form" }, el("h2", {}, h.panel ? "✅ Der Laden unter dem Stream" : "🛒 Den Laden unter den Stream bringen"),
      el("p", { className: "soft" }, h.panel ? "Das Secret ist gespeichert. Hast du bei Twitch ein neues erzeugt, trag es hier ein." : "Das machst du einmal. Bis dahin können alle schon im Chat kaufen."),
      step(1, "Öffne die Twitch-Konsole und lege eine Extension an. Als Typ nimmst du „Panel“. Den Link im Browser öffnen:"),
      copyRow("https://dev.twitch.tv/console/extensions"),
      step(2, "Trag unter „Asset Hosting“ als Panel Viewer Path ein: ", el("code", {}, "panel.html"), ", Höhe 500. Schalte unter „Capabilities“ den Identity Link ein und erlaube bei den URL Fetching Domains: ", el("code", {}, "https://my-aviary.de")),
      step(3, "Lade unter „Files“ diese Datei hoch. Auch den Link im Browser öffnen:"),
      copyRow("https://my-aviary.de/bot/download/hut-laden.zip"),
      step(4, "Kopiere unter „Extension Settings“ das Extension Secret (nicht das Client Secret) und füge es hier ein."),
      field("hat-secret", "Extension Secret", { type: "password", max: 200 }),
      saveRow("Verbinden", () => submit("PUT", "hats/panel", { secret: value("hat-secret") }, "Der Hut-Laden ist verbunden"))),
  ];
};
