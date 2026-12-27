"use strict";
// Extras "Eskalation" (backend/app/twitch_bot_escalation.py, _donations.py): bits, subs and donations drive a meter from 1 to 10.
// Uses el, act, submit, pick, field, value, saveRow, toggle, state from bot.js and extras.js.
EXTRAS.escalation = ["🌋", "Eskalation", "Bits, Subs und Spenden treiben den Pegel bis Stufe 10", () => (!state.escalation.on ? "Aus" : state.escalation.busy ? "Eskaliert" : `An · Stufe ${state.escalation.level}`)];

const STAGE = {   // what happens, for the streamer; the names on stream come from the server
  1: ["🐔", "Ein Banner unten mit Name und Betrag, obendrauf tanzt ein Huhn."], 2: ["🎉", "Größeres Banner, zwei Hühner und Konfetti."], 3: ["✨", "Der Name knallt groß in die Mitte, die Hühner halten Schilder mit den Namen der anderen hoch."],
  4: ["🪩", "Es wird dunkel: Tacho, Discokugel und Lichtstrahlen."], 5: ["🔊", "Boxentürme, Laser, und das Bild wackelt im Takt."], 6: ["🎆", "Feuerwerk, Dauerkonfetti, Hühner mit Sonnenbrille."], 7: ["🎧", "Ein DJ-Huhn legt auf, die Namen leuchten in Regenbogenfarben."],
  8: ["🔥", "Flammen, Laufschrift mit allen Namen, und die Namen fliegen aus dem Bild heraus."], 9: ["📺", "Alles noch schneller und lauter, das Bild bekommt Störungen."], 10: ["🌋", "Alarm und Countdown, dann volle Party mit fetten Beats. Jeder bekommt seinen Moment im Licht, danach eskaliert alles mit Riesenhuhn. Am Ende ein Danke mit den drei Größten."],
};

SUBPAGES.escalation = () => {
  const e = state.escalation, d = e.donations, points = (n) => n.toLocaleString("de-DE");
  const save = (change) => submit("PUT", "escalation", { on: e.on, full: e.full, sub: e.sub, cool: e.cool, side: e.side, always: e.always, volume: e.volume, ...change });
  return [
    el("p", { className: "soft" }, "Wer Bits schickt, einen Sub holt oder verschenkt oder spendet, treibt den Pegel im Stream hoch. Bei jeder neuen Stufe gibt es eine Show mit den Namen und dem, was sie gegeben haben, jedes Mal größer und lauter. Chatten zählt nicht. Nach Stufe 10 geht es wieder bei 0 los."),
    el("div", { className: "card" }, el("div", { className: "row" }, toggle(e.on, "Eskalation", () => save({ on: !e.on })), el("h2", { className: "grow flat" }, "Eskalation"),
      el("button", { className: "btn", id: "escalation-reset", disabled: !e.points, onclick: () => { if (confirm("Den Pegel wirklich auf 0 setzen?")) act("POST", "escalation/reset", undefined, "Der Pegel ist wieder bei 0"); } }, "Pegel auf 0")),
      e.on && el("p", { className: "below" }, el("b", {}, `Stufe ${e.level} von 10`), ` · ${points(e.points)} Punkte, noch ${points(e.missing)} bis Stufe ${e.level + 1}`),
      e.on && e.top.length > 0 && el("p", { className: "soft" }, `Am meisten: ${e.top.map(([name, what]) => `${name} (${what})`).join(", ")}`),
      el("p", { className: "soft below" }, "1 Bit ist 1 Punkt, 1 € Spende sind 100 Punkte. Mit !pegel sagt der Bot, wie hoch es steht. Mit !stopp ist sofort Ruhe.")),
    el("div", { className: `card form${d.problem ? " warn" : ""}` }, el("h2", {}, el("span", { className: `dot${d.connected ? " on" : ""}` }), d.connected ? "Spenden: Streamlabs ist verbunden" : d.saved ? "Spenden: verbinde mit Streamlabs …" : "Spenden von Streamlabs"),
      d.problem && el("p", {}, d.problem),
      d.saved ? el("div", { className: "row" }, el("p", { className: "soft grow flat" }, "Neue Spenden zählen von allein."), el("button", { className: "btn danger", onclick: () => { if (confirm("Streamlabs wirklich trennen?")) act("DELETE", "escalation/donations", undefined, "Getrennt"); } }, "Trennen"))
        : [el("p", { className: "soft" }, "Bits und Subs gehen sofort. Für Spenden einmal auf streamlabs.com anmelden, dann Einstellungen → API-Einstellungen → API-Token öffnen und dort den „Socket API Token“ kopieren. Er kann nur zuhören. Zeig ihn nie im Stream!"),
          field("sltoken", "Socket API Token", { type: "password", max: 2500 }), saveRow("Verbinden", () => submit("PUT", "escalation/donations", { token: value("sltoken") }, "Streamlabs ist verbunden"))]),
    e.on && el("div", { className: "card form" }, el("h2", {}, "Spende von woanders eintragen"), el("p", { className: "soft" }, "Zum Beispiel von PayPal. Sie zählt sofort, mit Namen im Stream."),
      el("div", { className: "row" }, field("giver", "Name", { max: 25, hint: "Mia" }), field("euros", "Euro", { max: 8, hint: "5,00", small: true })),
      saveRow("Eintragen", () => submit("POST", "escalation/give", { name: value("giver"), euros: Number(value("euros").replace(",", ".")) || 0 }, "Eingetragen"))),
    pick("Was kostet Stufe 10?", e.full, [[1000, "10 €"], [2500, "25 €"], [5000, "50 €"], [10000, "100 €"], [20000, "200 €"]], (full) => save({ full })),
    pick("Wie viel zählt ein Sub?", e.sub, [[100, "1 €"], [250, "2,50 €"], [500, "5 €"]], (sub) => save({ sub })),
    pick("Wann sinkt der Pegel um eine Stufe?", e.cool, [[5, "5 Minuten nichts"], [10, "10 Minuten nichts"], [20, "20 Minuten nichts"], [0, "Nie"]], (cool) => save({ cool })),
    pick("Wie laut ist die Musik?", e.volume, [[40, "Leise"], [80, "Normal"], [100, "Laut"]], (volume) => save({ volume })),
    pick("Wo im Stream?", e.side, [["links", "Links"], ["rechts", "Rechts"]], (side) => save({ side })),
    pick("Wann ist der Pegel zu sehen? Nach Stufe 10 verschwindet er, bis wieder jemand etwas gibt.", e.always, [[true, "Immer"], [false, "Erst wenn jemand etwas gibt"]], (always) => save({ always })),
    el("div", { className: "card" }, el("h2", {}, "Die 10 Stufen"), el("p", { className: "soft" }, "Zum Ausprobieren drücken. Das läuft wirklich im Stream, der Pegel bleibt aber stehen."),
      el("ul", { className: "list" }, e.stages.map((s) => el("li", {}, el("span", { className: "emoji", "aria-hidden": "true" }, STAGE[s.n][0]),
        el("div", { className: "grow" }, el("b", {}, `${s.n}. ${s.name}`), el("div", { className: "soft" }, `${STAGE[s.n][1]} Ab ${points(s.cost)} Punkten, ${s.seconds} Sekunden.`)),
        el("button", { className: "btn small", id: `stage-${s.n}`, disabled: e.busy, "aria-label": `Stufe ${s.n} testen`, onclick: () => act("POST", "escalation/test", { level: s.n }, `Stufe ${s.n} kommt!`) }, "Testen"))))),
  ].filter(Boolean);
};
