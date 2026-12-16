"use strict";
// Extras "Timer", "Clip-Kino" and "Abspann". Uses el, act, pick, field, toggle, state ... from bot.js and extras.js.
const clockText = (seconds) => { const s = Math.max(0, Math.floor(seconds)), two = (n) => String(n).padStart(2, "0"); return s < 3600 ? `${Math.floor(s / 60)}:${two(s % 60)}` : `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`; };

// state.now is the server's time; the clock of this PC only counts on from there.
let stateSeen = null, stateAt = 0;
const serverNow = () => { if (stateSeen !== state) { stateSeen = state; stateAt = performance.now(); } return state.now + (performance.now() - stateAt) / 1000; };
function clockNow() {
  const run = state.clock.run, now = serverNow();
  if (!run) return "";
  return run.zero === null ? clockText(run.mode === "down" ? Math.ceil(run.value) : run.value) : run.mode === "down" ? clockText(Math.ceil(run.zero - now)) : clockText(now - run.zero);
}
setInterval(() => {
  const text = state && page === "extras" && document.getElementById("clock-now");
  if (text) text.textContent = clockNow();
}, 250);

/** "10" -> 600, "5:30" -> 330, "1:00:00" -> 3600; 0 if it is something else. */
function secondsOf(text) {
  const parts = text.trim().split(":");
  if (parts.length > 3 || parts.some((p) => !/^\d{1,4}$/.test(p))) return 0;
  return parts.length === 1 ? parts[0] * 60 : parts.reduce((sum, p) => sum * 60 + Number(p), 0);
}

SUBPAGES.clock = () => {
  const c = state.clock, run = c.run, now = { mode: c.mode, seconds: c.seconds, label: c.label, place: c.place, action: c.action };
  const save = (change, done) => submit("PUT", "clock", { ...now, ...change }, done);
  const lead = (what, label, seconds = 0, kind = "btn") => el("button", { className: kind, onclick: () => act("POST", "clock", { do: what, seconds }) }, label);
  const down = c.mode === "down", label = () => value("label", c.label);   // read when clicked, the page is not redrawn while typing
  const start = async () => {
    const seconds = down ? secondsOf(value("length", clockText(c.seconds))) : c.seconds;
    if (!seconds || seconds > 86400) { toast("Schreib die Zeit so: 10 für 10 Minuten, oder 5:30"); return; }
    const before = draft, text = label();
    draft = null;   // saved first, so the same timer is ready next time
    if (!await act("PUT", "clock", { ...now, seconds, label: text })) { draft = before; render(); return; }
    act("POST", "clock", { do: "start" }, "Der Timer läuft im Stream");
  };
  return [
    el("p", { className: "soft" }, "Zeigt eine Uhr im Stream: zum Beispiel für die Pause, ein Zeitlimit oder wie lange du schon für einen Boss brauchst."),
    run && el("div", { className: "card" }, el("div", { className: "row" }, el("div", { className: "grow" }, el("div", { className: "soft" }, run.label || (run.mode === "down" ? "Zählt runter" : "Zählt hoch")), el("div", { className: "code", id: "clock-now" }, clockNow())),
      run.zero === null ? lead("resume", "▶ Weiter", 0, "btn main") : lead("pause", "⏸ Anhalten"), lead("stop", "Beenden", 0, "btn danger")),
    el("div", { className: "row below" }, lead("add", "− 1 Minute", -60, "btn small"), lead("add", "+ 1 Minute", 60, "btn small"), lead("add", "+ 5 Minuten", 300, "btn small"))),
    pick("Was soll er machen?", c.mode, [["down", "⏳ Runterzählen"], ["up", "⏱️ Hochzählen"]], (mode) => save({ mode, label: label() })),
    el("div", { className: "card form" }, el("h2", {}, down ? "Wie lange?" : "Hochzählen ab 0:00"),
      down && el("div", { className: "row pickers" }, [1, 5, 10, 15, 30, 60].map((m) => el("button", { className: "btn small", onclick: () => put("length", clockText(m * 60)) }, `${m} Min.`))),
      el("div", { className: "row" }, down && field("length", "Zeit (Minuten, oder 5:30)", { max: 8 }, clockText(c.seconds)), field("label", "Text darüber", { max: 40, hint: "Darf leer bleiben, z. B. Pause" }, c.label)),
      el("div", { className: "row below" }, el("button", { className: "btn main", id: "clock-start", onclick: start }, run ? "Neu starten" : "▶ Im Stream starten"))),
    pick("Wo im Stream?", c.place, [...CORNERS, ["mitte", "⬤ Groß in der Mitte"]], (place) => save({ place })),
    down && el("div", { className: "card" }, el("h2", {}, "Was passiert, wenn die Zeit um ist?"), el("select", { id: "clock-action", "aria-label": "Effekt am Ende", onchange: (e) => { const action = e.target.value; e.target.blur(); save({ action }); } },
      el("option", { value: "", selected: !c.action }, "Nichts"), all().map((x) => el("option", { value: x.name, selected: x.name === c.action }, `${x.emoji} ${x.label}`)))),
    el("p", { className: "soft" }, "Für Mods im Chat: !timer 10, !timer 5:30 Pause, !timer hoch, !timer +2, !timer pause, !timer weiter und !timer stopp. Die Größe stellst du unter Einstellungen ein."),
  ];
};

SUBPAGES.cinema = () => {
  const c = state.cinema, run = c.run, save = (change) => submit("PUT", "cinema", { minutes: c.minutes, mute: c.mute, ...change });
  const lead = (what, label, kind = "btn", done = "") => el("button", { className: kind, onclick: () => act("POST", "cinema", { do: what }, done) }, label);
  return [
    el("p", { className: "soft" }, "Für die Pause: Zufällige Clips vom Kanal laufen im Vollbild, mit dem Namen von dem, der sie gemacht hat. Kein Clip kommt doppelt, bis alle dran waren."),
    !run && c.problem && el("div", { className: "card warn" }, c.problem),
    el("div", { className: "card" }, el("div", { className: "row" }, el("div", { className: "grow" }, el("h2", { className: "flat" }, run ? "🍿 Das Kino läuft" : "🍿 Clip-Kino starten"),
      el("p", { className: "soft" }, run ? (run.clip ? `Jetzt: ${run.clip.title}` : "Der nächste Clip kommt gleich …") : "Im Chat: !kino, !kino 10 und !kino stopp.")),
    run ? lead("stop", "Beenden", "btn danger", "Kino beendet") : lead("start", "▶ Starten", "btn main", "Das Kino startet im Stream")),
    run && el("div", { className: "row below" }, lead("next", "⏭ Nächster Clip"), run.clip && lead("hide", "🚫 Diesen Clip nie mehr zeigen", "btn", "Der kommt nicht mehr"))),
    pick("Wie lange?", c.minutes, [[5, "5 Minuten"], [10, "10 Minuten"], [15, "15 Minuten"], [30, "30 Minuten"], [0, "Bis ich beende"]], (minutes) => save({ minutes })),
    el("div", { className: "card row" }, toggle(c.mute, "Alles andere stumm", () => save({ mute: !c.mute })), el("div", { className: "grow" }, el("b", {}, "Mikrofon, Spiel und Musik so lange stumm"),
      el("div", { className: "soft" }, "Wie bei der Werbung: Dafür muss dieses Programm auf dem Streaming-PC offen sein. Wenn das Kino endet, ist dein Mikrofon sofort wieder an."))),
    !deckReady(3) && c.mute && newProgram("Zum Stummschalten brauchst du das neue Programm"),
    c.hidden.length > 0 && el("div", { className: "card" }, el("h2", {}, "Werden nicht gezeigt"), el("ul", { className: "list" }, c.hidden.map((x) => el("li", {}, el("span", { className: "grow" }, x.title || x.id),
      el("button", { className: "btn small", "aria-label": `${x.title} wieder zeigen`, onclick: () => act("DELETE", `cinema/hidden/${encodeURIComponent(x.id)}`, undefined, "Wird wieder gezeigt") }, "Wieder zeigen"))))),
  ];
};

SUBPAGES.credits = () => {
  const c = state.credits, save = (change) => submit("PUT", "credits", { ending: c.ending, speed: c.speed, ...change });
  return [
    el("p", { className: "soft" }, "Zum Abschied laufen die Namen von allen durchs Bild: neue Follower, Subs, Raids, die Fleißigsten im Chat, Sieger der Hühner-Duelle und alle, die geschrieben haben."),
    el("div", { className: "card row" }, el("div", { className: "grow" }, el("h2", { className: "flat" }, "🎞️ Abspann starten"), el("p", { className: "soft" }, "Im Chat: !abspann und !abspann stopp. Wenn kein Stream läuft, siehst du die Namen vom letzten.")),
      el("button", { className: "btn", onclick: () => act("POST", "credits", { on: false }, "Abspann beendet") }, "Beenden"), el("button", { className: "btn main", id: "credits-start", onclick: () => act("POST", "credits", { on: true }, "Der Abspann läuft im Stream") }, "▶ Starten")),
    pick("Wie schnell?", c.speed, [["langsam", "Langsam"], ["normal", "Normal"], ["schnell", "Schnell"]], (speed) => save({ speed })),
    el("div", { className: "card form" }, field("ending", "Was steht ganz am Ende?", { max: 120 }, c.ending), saveRow("Speichern", () => save({ ending: value("ending", c.ending) }))),
    el("p", { className: "soft" }, "Deine Musik läuft einfach weiter. Wer !vergissmich geschrieben hat oder gebannt wurde, taucht nicht auf. Follower und Subs stehen ab jetzt mit Namen drin, frühere hat der Bot nur gezählt."),
  ];
};
