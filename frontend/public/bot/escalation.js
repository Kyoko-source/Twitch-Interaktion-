"use strict";
// Extras "Eskalation" (backend/app/twitch_bot_escalation.py, _donations.py): bits, subs and donations drive a meter from 1 to 10.
// Uses el, act, submit, pick, field, value, saveRow, toggle, state from bot.js and extras.js.
EXTRAS.escalation = ["🌋", "Eskalation", "Bits, Subs und Spenden treiben den Pegel bis Stufe 10", () => (!state.escalation.on ? "Aus" : state.escalation.busy ? "Eskaliert" : `An · Stufe ${state.escalation.level}`)];

const STAGE = {   // what happens, for the streamer; the names on stream come from the server
  1: ["🫨", "Die Facecam und das ganze Bild werden durchgeschüttelt."], 2: ["🐔", "Eine Hühnerherde rennt durchs Bild."], 3: ["🪩", "Discokugel und Konfetti."], 4: ["🧽", "Das Putzhuhn putzt von innen."],
  5: ["🪟", "Alte Werbefenster überall."], 6: ["🎥", "Die Hühner schleppen die Facecam weg."], 7: ["💻", "Der falsche Absturz mit blauem Bildschirm."], 8: ["🦖", "Der Chat kämpft gegen Huhnzilla. Sind die Hühner aus, geht die Welt unter."],
  9: ["🧟", "Der Chat kämpft eine Minute gegen Zombies."], 10: ["🌋", "Absturz, Huhnzilla und Zombies auf einmal, etwa anderthalb Minuten lang. Danach stehen die drei größten Übeltäter groß im Bild."],
};

SUBPAGES.escalation = () => {
  const e = state.escalation, d = e.donations, points = (n) => n.toLocaleString("de-DE");
  const save = (change) => submit("PUT", "escalation", { on: e.on, full: e.full, sub: e.sub, cool: e.cool, side: e.side, always: e.always, ...change });
  return [
    el("p", { className: "soft" }, "Wer Bits schickt, einen Sub holt oder verschenkt oder spendet, treibt den Pegel im Stream hoch. Jede Stufe ist schlimmer als die davor. Chatten zählt nicht. Nach Stufe 10 geht es wieder bei 0 los."),
    el("div", { className: "card" }, el("div", { className: "row" }, toggle(e.on, "Eskalation", () => save({ on: !e.on })), el("h2", { className: "grow flat" }, "Eskalation"),
      el("button", { className: "btn", id: "escalation-reset", disabled: !e.points, onclick: () => { if (confirm("Den Pegel wirklich auf 0 setzen?")) act("POST", "escalation/reset", undefined, "Der Pegel ist wieder bei 0"); } }, "Pegel auf 0")),
      e.on && el("p", { className: "below" }, el("b", {}, `Stufe ${e.level} von 10`), ` · ${points(e.points)} Punkte, noch ${points(e.missing)} bis Stufe ${e.level + 1}`),
      e.on && e.top.length > 0 && el("p", { className: "soft" }, `Am meisten: ${e.top.map(([name, n]) => `${name} (${points(n)})`).join(", ")}`),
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
    pick("Wo im Stream?", e.side, [["links", "Links"], ["rechts", "Rechts"]], (side) => save({ side })),
    pick("Wann ist der Pegel zu sehen?", e.always, [[true, "Immer"], [false, "Erst wenn jemand etwas gibt"]], (always) => save({ always })),
    el("div", { className: "card" }, el("h2", {}, "Die 10 Stufen"), el("p", { className: "soft" }, "Zum Ausprobieren drücken. Das läuft wirklich im Stream, der Pegel bleibt aber stehen."),
      el("ul", { className: "list" }, e.stages.map((s) => el("li", {}, el("span", { className: "emoji", "aria-hidden": "true" }, STAGE[s.n][0]),
        el("div", { className: "grow" }, el("b", {}, `${s.n}. ${s.name}`), el("div", { className: "soft" }, `${STAGE[s.n][1]} Ab ${points(s.cost)} Punkten.`)),
        el("button", { className: "btn small", id: `stage-${s.n}`, disabled: e.busy, "aria-label": `Stufe ${s.n} testen`, onclick: () => act("POST", "escalation/test", { level: s.n }, `Stufe ${s.n} kommt!`) }, "Testen"))))),
  ].filter(Boolean);
};
