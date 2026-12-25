"use strict";
// Extras "Raid-Show", "Geburtstage", "Stille-Retter" and "Was war los?" (backend/app/twitch_bot_raid.py, _birthday.py, _quiet.py, _recap.py).
// Uses el, act, submit, pick, field, toggle, state ... from bot.js and extras.js.
Object.assign(EXTRAS, {
  raid: ["🚨", "Raid-Show", "40 Sekunden Eskalation mit dem Namen, wer euch raidet", () => (state.raid.on ? "An" : "Aus")],
  birthdays: ["🎂", "Geburtstage", "Torte im Stream für Geburtstagskinder", () => (state.birthdays.on ? `An · ${state.birthdays.people} eingetragen` : "Aus")],
  quiet: ["🤫", "Stille-Retter", "Ist der Chat ruhig, stellt der Bot eine Frage", () => (state.quiet.on ? `An · nach ${state.quiet.minutes} Min.` : "Aus")],
  recap: ["⏪", "Was war los?", "!verpasst hilft allen, die später kommen", () => (state.recap.on ? `An${state.recap.items.length ? ` · ${state.recap.items.length} gemerkt` : ""}` : "Aus")],
});

SUBPAGES.raid = () => {
  const r = state.raid, save = (change) => submit("PUT", "raid", { on: r.on, volume: r.volume, ...change });
  return [
    el("p", { className: "soft" }, "Raidet euch jemand, gehört der Stream 40 Sekunden lang dem Raider: Alarm, Countdown, dann knallt der Name rein, mit Profilbild, Hühnern, Feuerwerk und eigener Musik, und es eskaliert bis Stufe 9000. Am Ende sagt sie ruhig Willkommen."),
    el("div", { className: "card" }, el("div", { className: "row" }, toggle(r.on, "Raid-Show", () => save({ on: !r.on })), el("h2", { className: "grow flat" }, "Raid-Show"),
      el("button", { className: "btn", disabled: r.busy, onclick: () => act("POST", "raid/test", undefined, "Die Raid-Show kommt gleich") }, r.busy ? "Läuft …" : "🚨 Ausprobieren")),
      el("p", { className: "soft below" }, "Zum Ausprobieren kommt dein eigener Kanalname mit 42 Zuschauern. Sind die Hühner an, kommt nach der Show der Raid-Bus. Stoppen geht wie bei allen Effekten mit !stopp.")),
    pick("Wie laut ist die Musik?", r.volume, [[40, "Leise"], [80, "Normal"], [100, "Laut"]], (volume) => save({ volume })),
  ];
};

SUBPAGES.birthdays = () => {
  const b = state.birthdays;
  return [
    el("p", { className: "soft" }, "Zuschauer schreiben einmal !geburtstag 14.3. in den Chat. Schreiben sie an dem Tag etwas im Stream, gibt es eine Torte, Konfetti und Musik, und die Hühner tanzen."),
    el("div", { className: "card" }, el("div", { className: "row" }, toggle(b.on, "Geburtstage", () => submit("PUT", "birthdays", { on: !b.on })), el("h2", { className: "grow flat" }, "Geburtstage feiern"),
      el("button", { className: "btn", disabled: b.cake, onclick: () => act("POST", "birthdays/test", undefined, "Die Torte kommt") }, b.cake ? "Torte läuft …" : "🎂 Torte ausprobieren")),
      el("p", { className: "soft below" }, "Jeder bekommt höchstens eine Torte im Jahr. Gespeichert werden nur Tag und Monat. Löschen geht mit !geburtstag weg.")),
    el("div", { className: "card" }, el("h2", {}, "Als Nächstes"), b.next.length ? el("ul", { className: "list" }, b.next.map((n) => el("li", {}, el("b", { className: "grow" }, n.name), el("span", {}, n.today ? "heute! 🎉" : n.day)))) : el("p", { className: "soft" }, "Noch hat sich niemand eingetragen.")),
  ];
};

SUBPAGES.quiet = () => {
  const q = state.quiet, save = (change) => submit("PUT", "quiet", { on: q.on, minutes: q.minutes, polls: q.polls, builtin: q.builtin, ...change });
  return [
    el("p", { className: "soft" }, "Schreibt eine Weile niemand, stellt der Bot eine Frage oder startet eine kleine Abstimmung. Beides sieht man auch im Stream. Abgestimmt wird mit 1 oder 2 im Chat."),
    el("div", { className: "card" }, el("div", { className: "row" }, toggle(q.on, "Stille-Retter", () => save({ on: !q.on })), el("h2", { className: "grow flat" }, "Stille-Retter"),
      el("button", { className: "btn", disabled: q.asking, onclick: () => act("POST", "quiet/ask", undefined, "Die Frage kommt gleich") }, q.asking ? "Frage läuft …" : "💬 Jetzt etwas fragen")),
      el("p", { className: "soft below" }, "Von allein fragt er nur, wenn der Stream läuft. Antwortet niemand, wartet er jedes Mal länger. Bei Werbung, Clip-Kino, Party und Verlosung bleibt er still.")),
    pick("Nach wie vielen ruhigen Minuten?", q.minutes, [[3, "3 Minuten"], [5, "5 Minuten"], [10, "10 Minuten"], [15, "15 Minuten"]], (minutes) => save({ minutes })),
    el("div", { className: "card" }, el("div", { className: "row" }, toggle(q.polls, "Abstimmungen", () => save({ polls: !q.polls })), el("h2", { className: "grow flat" }, "Auch Abstimmungen")),
      el("div", { className: "row below" }, toggle(q.builtin, "Fertige Fragen", () => save({ builtin: !q.builtin })), el("h2", { className: "grow flat" }, "Die 48 fertigen Fragen benutzen")),
      el("p", { className: "soft below" }, "Ausgeschaltet nimmt der Bot nur deine eigenen Fragen, sobald du welche hast.")),
    el("div", { className: "card form" }, el("h2", {}, "Eigene Frage"), field("question", "Was soll der Bot fragen?", { max: 120, hint: "Welche Marelle-Panne war die beste?" }),
      el("div", { className: "row" }, field("one", "Antwort 1 (nur für eine Abstimmung)", { max: 30 }), field("two", "Antwort 2", { max: 30 })),
      saveRow("Hinzufügen", () => submit("POST", "quiet/questions", { text: value("question"), one: value("one"), two: value("two") }))),
    el("ul", { className: "list" }, q.own.map((x) => el("li", {}, el("div", { className: "grow" }, x.text, x.options.length > 0 && el("div", { className: "soft" }, x.options.join(" oder "))), remove(`quiet/questions/${x.id}`, "Frage")))),
  ];
};

SUBPAGES.recap = () => {
  const r = state.recap, time = (at) => new Date(at * 1000).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  return [
    el("p", { className: "soft" }, "Wer später kommt, schreibt !verpasst. Der Bot sagt dann, wie lange der Stream läuft, welches Spiel dran ist und was bisher los war."),
    el("div", { className: "card" }, el("div", { className: "row" }, toggle(r.on, "!verpasst", () => submit("PUT", "recap", { on: !r.on })), el("h2", { className: "grow flat" }, "!verpasst erlauben")),
      el("p", { className: "soft below" }, "Raids, Subs, Hochzeiten, Partys, Gewinner und neue Spiele merkt sich der Bot selbst. Was im Spiel passiert, kann er nicht sehen. Das schreiben Mods mit !notiz dazu, zum Beispiel: !notiz Marelle hat den Keller gefunden")),
    el("div", { className: "card form" }, el("h2", {}, "📌 Notiz dazuschreiben"), r.live ? field("note", "Was ist gerade passiert?", { max: 160, hint: "Der erste Boss ist besiegt" }) : el("p", { className: "soft" }, "Das geht, sobald der Stream läuft."),
      r.live && saveRow("Merken", () => submit("POST", "recap/notes", { text: value("note") }, "Gemerkt"))),
    r.items.length > 0 && el("div", { className: "card" }, el("h2", {}, "Bisher in diesem Stream"), el("ul", { className: "list" }, r.items.map((i) => el("li", {}, el("span", { className: "soft" }, time(i.at)), el("span", { className: "grow" }, `${i.note ? "📌 " : ""}${i.text}`), remove(`recap/notes/${i.id}`, "Eintrag"))))),
  ];
};
