"use strict";
// The "Extras" area of the bot program: the features in groups, each with its own page.
// Uses el, act, draft, state, render ... from bot.js.
let sub = "", link = null;

const EXTRAS = {
  counters: ["💀", "Zähler", "Zählt Tode und mehr, live im Stream", () => state.counters.map((c) => `${c.label}: ${c.value}`).join(" · ") || "Noch keine"],
  quotes: ["💬", "Zitate", "Lustige Sprüche sammeln", () => `${state.quotes.length} gespeichert`],
  timers: ["⏰", "Auto-Nachrichten", "Schreibt alle paar Minuten, z. B. deinen Discord", () => { const n = state.timers.filter((t) => t.on).length; return n ? `${n} aktiv` : "Aus"; }],
  welcome: ["👋", "Begrüßung", "Neue begrüßen, Stammgäste mit Sound", () => `${state.welcome.on ? "An" : "Aus"}${state.entrances.length ? ` · Auftritte: ${state.entrances.length}` : ""}`],
  guard: ["🛡️", "Schutz", "Löscht fremde Links und Spam", () => [state.guard.links && "Links", state.guard.spam && "Spam"].filter(Boolean).join(" und ") || "Aus"],
  songs: ["🎵", "Songwünsche", "Zuschauer wünschen Lieder auf Spotify", () => (!state.songs.connected ? "Nicht verbunden" : state.songs.on ? "An" : "Aus")],
  party: ["🪩", "Partymodus", "Disco, bunte Farben und laute Musik", () => (state.party.left ? `Läuft noch ${state.party.left} Sek.` : "!party")],
  flock: ["🐔", "Hühner", "Wer schreibt, bekommt ein Huhn im Stream", () => (state.flock.on ? `An · ${state.flock.birds} im Stream` : "Aus")],
  hats: ["🎩", "Hut-Laden", "Zuschauer sammeln Körner und kaufen Hüte", () => (!state.hats.on ? "Aus" : !state.flock.on ? "Hühner sind aus" : `An · ${state.hats.bought} Hüte vergeben`)],
  combo: ["🔥", "Kombo-Zähler", "Viele schicken dasselbe Emote", () => (state.combo.on ? `An${state.combo.best.n ? ` · Rekord: x${state.combo.best.n}` : ""}` : "Aus")],
  goal: ["🎯", "Gemeinsames Ziel", "Der Chat füllt zusammen einen Balken", () => (state.goal.on ? `${state.goal.n} von ${state.goal.target}` : "Aus")],
  raffle: ["🎟️", "Verlosung", "Mitmachen mit !los, der Bot zieht live", () => (state.raffle.open ? `Läuft: ${state.raffle.names.length} dabei` : state.raffle.winner ? `Gewonnen: ${state.raffle.winner}` : "Keine")],
  tts: ["🗣️", "Vorlesen", "Eine Stimme liest Texte aus dem Chat vor", () => (state.tts.on ? "An" : "Aus")],
  video: ["🎬", "Videos", "Zuschauer schicken YouTube-Links", () => (state.video.on ? "An" : "Aus")],
  points: ["🎁", "Kanalpunkte", "Effekte und Sounds gegen Punkte", () => (state.points.connected ? `Belohnungen: ${state.rewards.length}` : "Nicht verbunden")],
};

// breaks.js
Object.assign(EXTRAS, {
  clock: ["⏱️", "Timer", "Runter- oder hochzählen, live im Stream", () => (state.clock.run ? (state.clock.run.zero === null ? "Angehalten" : "Läuft") : "Aus")],
  cinema: ["🍿", "Clip-Kino", "Zeigt in der Pause Clips vom Kanal", () => (state.cinema.run ? "Läuft" : "Aus")],
  credits: ["🎞️", "Abspann", "Alle Namen vom Stream, wie im Kino", () => "!abspann"],
});

const openExtra = (id) => { if (!leave()) return; sub = id; if (id) wanted = ""; render(); app.querySelector("main").scrollTop = 0; };
const NEEDS_TEXT = { tts: { emoji: "🗣️", label: "Text vorlesen" }, video: { emoji: "🎬", label: "YouTube-Video zeigen" } };
const actionOf = (name) => all().find((x) => x.name === name) || NEEDS_TEXT[name] || { emoji: "❔", label: name };

// Form fields keep their text in `draft`, so a redraw never loses anything.
const value = (key, start = "") => draft?.[key] ?? start;
const put = (key, v) => { const first = !draft; draft = { ...draft, [key]: v, dirty: true }; if (first) render(); };   // shows "Abbrechen"
const field = (id, label, props = {}, start = "") => el("div", { className: props.small ? "" : "grow" }, el("label", { htmlFor: id }, label),
  el(props.area ? "textarea" : "input", { id, ...(!props.area && { type: props.type || "text" }), autocomplete: "off", maxLength: props.max || 400, placeholder: props.hint || "", value: value(id, start), oninput: (e) => put(id, e.target.value) }));
const actionField = (id, label, start = "", empty = "Auswählen …", more = []) => {
  const chosen = value(id, start);
  const group = (name, items) => el("optgroup", { label: name }, items.map((x) => el("option", { value: x.name, selected: x.name === chosen }, `${x.emoji} ${x.label}`)));
  return el("div", {}, el("label", { htmlFor: id }, label), el("select", { id, onchange: (e) => { put(id, e.target.value); e.target.blur(); } },
    el("option", { value: "", selected: !chosen }, empty), more.map((name) => el("option", { value: name, selected: name === chosen }, `${actionOf(name).emoji} ${actionOf(name).label}`)), group("Effekte", state.effects), group("Sounds", state.sounds)));
};

/** Saves a form: empties it on success, keeps the text if something was wrong. */
async function submit(method, path, body, done = "Gespeichert") {
  const before = draft;
  draft = null;
  if (await act(method, path, body, done)) return;
  if (session) { draft = before; render(); }
}

const remove = (path, what) => el("button", { className: "btn small danger", "aria-label": `${what} löschen`, onclick: () => { if (confirm(`${what} wirklich löschen?`)) act("DELETE", path, undefined, "Gelöscht"); } }, "Löschen");
const edit = (what, values) => el("button", { className: "btn small", "aria-label": `${what} ändern`, onclick: () => { if (!leave()) return; draft = values; render(); app.querySelector(".form").scrollIntoView({ block: "center" }); } }, "Ändern");
const saveRow = (label, onclick) => el("div", { className: "row below" }, el("button", { className: "btn main", onclick }, label), draft && el("button", { className: "btn", onclick: () => { draft = null; render(); } }, "Abbrechen"));
const rights = (text) => state.needsRights && el("div", { className: "card warn row" }, el("div", { className: "grow" }, text), el("button", { className: "btn main", onclick: () => connect("bot") }, "Bot neu verbinden"));

// Where each one is found; a test checks that none is missing. MORE: other words somebody might search for.
const GROUPS = [
  ["🎬 Shows", ["escalation", "chaos", "raid", "party", "giant", "marelle", "of"]],
  ["🐔 Hühner und Mitmachen", ["flock", "hats", "combo", "goal", "raffle", "birthdays"]],
  ["💬 Chat und Discord", ["welcome", "timers", "quiet", "recap", "quotes", "guard", "discord"], "Empfehlen: Mods schreiben !so NAME, dann stellt der Bot diesen Kanal vor."],
  ["🎁 Wünsche der Zuschauer", ["songs", "tts", "video", "points"]],
  ["⏱️ Pause und Anzeigen", ["clock", "cinema", "credits", "counters"]],
];
const MORE = { escalation: "spenden donation streamlabs", chaos: "crash knopf fahndung", raid: "musik", party: "tanzen", giant: "kamera", marelle: "facecam kamera gesicht", of: "timeout polizei film", flock: "huhnzilla fuchs sek hochzeit timeout", hats: "körner shop punkte",
  raffle: "gewinnspiel", birthdays: "torte", welcome: "hallo auftritt", timers: "nachricht werbung", quiet: "frage", recap: "verpasst zusammenfassung", guard: "links spam timeout", songs: "musik spotify", tts: "stimme", video: "youtube", points: "belohnung", clock: "countdown uhr", cinema: "pause", counters: "tode" };
let wanted = "";

function pageExtras() {
  if (sub) return [el("button", { className: "btn small back", onclick: () => openExtra("") }, "← Alle Extras"), el("h1", {}, `${EXTRAS[sub][0]} ${EXTRAS[sub][1]}`), ...SUBPAGES[sub]()];
  const words = wanted.toLowerCase().split(/\s+/).filter(Boolean);
  const found = GROUPS.map(([title, ids, more = ""], n) => {
    const fits = ids.filter((id) => { const text = [title, id, EXTRAS[id][1], EXTRAS[id][2], MORE[id] || ""].join(" ").toLowerCase(); return words.every((w) => text.includes(w)); });
    return fits.length > 0 && el("section", { className: `card group band tone${n + 1}` }, el("h2", {}, title), fits.map((id) => {
      const [icon, name, text, status] = EXTRAS[id], now = status();
      const quick = quickSwitch(id);
      return el("div", { className: "line" }, el("button", { className: `extra${/^(Aus|Nicht|Kanal fehlt|Hühner sind aus)/.test(now) ? " off" : ""}`, id: `extra-${id}`, title: text, onclick: () => openExtra(id) },
        el("span", { className: "emoji", "aria-hidden": "true" }, icon), el("span", { className: "grow" }, el("b", {}, name), el("span", { className: "status" }, now)), !quick && el("span", { className: "soft", "aria-hidden": "true" }, "›")), quick);
    }), more && !words.length && el("p", { className: "soft hint" }, more));
  }).filter(Boolean);
  return [
    el("h1", {}, "Extras"),
    rights("Für alle Funktionen braucht der Bot einmal neue Rechte."),
    el("input", { id: "extra-search", type: "search", className: "gap", autocomplete: "off", placeholder: "Suchen, z. B. Musik oder Timeout", "aria-label": "Extras durchsuchen", value: wanted, oninput: (e) => { wanted = e.target.value; render(); } }),
    found.length ? el("div", { className: "groups" }, found) : el("p", { className: "soft" }, "Dazu gibt es nichts. Probier ein anderes Wort."),
  ];
}

/** A card with a few buttons, one of them chosen. */
const pick = (title, chosen, options, save) => el("div", { className: "card" }, el("h2", {}, title), el("div", { className: "choices" },
  options.map(([id, label]) => el("button", { className: "choice", "aria-pressed": String(chosen === id), onclick: () => save(id) }, label))));

// Chicken scenes that can be started at once, also from the Streamdeck: [what, emoji, name, message]
const SCENES = [["wedding", "💒", "Hochzeit", "Die Hochzeit beginnt gleich"], ["affair", "💔", "Fremdgehen", "Gleich gibt es einen Skandal"], ["revenge", "💥", "Rache", "Der Panzer rollt an"], ["egg", "🥚", "Ei und Küken", "Gleich liegt da ein Ei"],
  ["karaoke", "🎤", "Karaoke", "Das Testhuhn singt gleich"], ["nuke", "☢️", "Nuklear", "Geh in Deckung!"], ["train", "🚂", "Betrunken", "Gleich kommt der Zug"], ["grill", "🔥", "Grillen", "Der Grill geht gleich an"], ["star", "⭐", "Sub-Feier", "Die Feier beginnt gleich"], ["bits", "💎", "Bits-Regen", "Gleich regnet es Futter"],
  ["funeral", "⚰️", "Beerdigung", "Die Sargträger kommen gleich"], ["ufo", "🛸", "UFO", "Das UFO kommt gleich"], ["bus", "🚌", "Raid-Bus", "Der Bus kommt gleich"], ["snipe", "🎯", "Jäger", "Der Jäger kommt gleich"], ["swat", "🚁", "SEK-Einsatz", "Das SEK ist unterwegs"], ["zilla", "🦖", "Huhnzilla", "Huhnzilla kommt gleich"],
  ["ion", "🛡️", "Mod-Schutz", "Gleich kommt der Ionenstrahl"], ["police", "🚓", "Polizei", "Die Polizei holt gleich ein Testhuhn"], ["fox", "🦊", "Fuchs losschicken", "Der Fuchs schleicht sich an"]];
const CORNERS = [["oben-links", "↖ Oben links"], ["oben-rechts", "↗ Oben rechts"], ["unten-links", "↙ Unten links"], ["unten-rechts", "↘ Unten rechts"]];
const PEOPLE = [["alle", "Alle"], ["follower", "Follower"], ["subs", "Subs, VIPs, Mods"], ["vips", "VIPs und Mods"], ["mods", "Nur Mods"]];

const SUBPAGES = {
  counters: () => [
    el("p", { className: "soft" }, "Mods schreiben zum Beispiel !tode in den Chat, dann zählt es eins hoch. Mit !tode - geht es zurück, mit !tode 5 auf eine feste Zahl."),
    el("ul", { className: "list gap" }, state.counters.map((c) => el("li", { className: "wrap" },
      el("span", { className: "emoji" }, c.emoji), el("div", { className: "grow" }, el("b", {}, c.label), el("div", {}, el("code", {}, `!${c.name}`))),
      el("button", { className: "play", "aria-label": `${c.label} minus 1`, onclick: () => act("PATCH", `counters/${c.name}`, { add: -1 }) }, "−"),
      el("b", { className: "number" }, String(c.value)),
      el("button", { className: "play", "aria-label": `${c.label} plus 1`, onclick: () => act("PATCH", `counters/${c.name}`, { add: 1 }) }, "+"),
      el("button", { className: "btn small", "aria-label": `${c.label} auf null`, onclick: () => { if (confirm(`${c.label} auf 0 setzen?`)) act("PATCH", `counters/${c.name}`, { value: 0 }); } }, "Auf 0"),
      el("span", { className: "row tight" }, el("span", { className: "soft" }, "Im Stream"), toggle(c.show, `${c.label} im Stream zeigen`, () => act("PATCH", `counters/${c.name}`, { show: !c.show }))),
      edit(c.label, { old: c.name, label: c.label, emoji: c.emoji }), remove(`counters/${c.name}`, c.label)))),
    el("div", { className: "card form" }, el("h2", {}, value("old") ? "Zähler ändern" : "Neuer Zähler"),
      el("div", { className: "row" }, field("label", "Name", { max: 30, hint: "Siege" }), field("emoji", "Emoji", { max: 8, hint: "🏆", small: true })),
      saveRow("Speichern", () => submit("POST", "counters", { label: value("label"), emoji: value("emoji"), old: value("old") }))),
    el("div", { className: "card" }, el("h2", {}, "Wo im Stream?"), el("div", { className: "choices" },
      CORNERS.map(([id, label]) =>
        el("button", { className: "choice", "aria-pressed": String(state.corner === id), onclick: () => act("PATCH", "settings", { corner: id }, "Gespeichert") }, label))),
    el("p", { className: "soft below" }, "Ein Zähler erscheint im Stream, sobald er über 0 steht.")),
  ],
  quotes: () => [
    el("p", { className: "soft" }, "!zitat zeigt ein zufälliges Zitat, !zitat 3 ein bestimmtes. Mods speichern im Chat mit !zitat neu TEXT."),
    el("div", { className: "card form" }, field("text", "Neues Zitat", { max: 400, hint: "Ich hab alles im Griff!" }), saveRow("Speichern", () => submit("POST", "quotes", { text: value("text") }))),
    el("ul", { className: "list" }, state.quotes.map((q) => el("li", {}, el("b", { className: "soft" }, String(q.n)), el("span", { className: "grow" }, q.text), remove(`quotes/${q.n}`, `Zitat ${q.n}`)))),
  ],
  timers: () => [
    el("p", { className: "soft" }, "Der Bot schreibt das von allein in den Chat. Er wartet aber, bis seit dem letzten Mal mindestens 5 Nachrichten von Zuschauern kamen, damit er nicht allein redet."),
    el("div", { className: "card form" }, el("h2", {}, value("id") ? "Nachricht ändern" : "Neue Nachricht"),
      field("text", "Was soll der Bot schreiben?", { area: true, max: 450, hint: "Komm auf unseren Discord: discord.gg/…" }),
      field("minutes", "Alle wie viele Minuten? (1 bis 240)", { type: "number", small: true }, "20"),
      saveRow("Speichern", () => {
        const minutes = Number(value("minutes", "20"));
        if (!Number.isInteger(minutes) || minutes < 1 || minutes > 240) return toast("Bitte 1 bis 240 Minuten eintragen.");
        return submit("POST", "timers", { id: value("id"), text: value("text"), minutes, on: value("on", true) });
      })),
    el("ul", { className: "list" }, state.timers.map((t) => el("li", {},
      toggle(t.on, `„${t.text}“ schreiben`, () => act("POST", "timers", { ...t, on: !t.on })),
      el("div", { className: "grow" }, t.text, el("div", { className: "soft" }, t.minutes === 1 ? "jede Minute" : `alle ${t.minutes} Minuten`)), edit("Nachricht", { ...t }), remove(`timers/${t.id}`, "Nachricht")))),
  ],
  welcome: () => {
    const save = (on) => submit("PUT", "welcome", { on, text: value("text", state.welcome.text) || state.welcome.text, action: value("action", state.welcome.action) });
    return [
      el("p", { className: "soft" }, "Wer zum ersten Mal schreibt, wird freundlich begrüßt."),
      el("div", { className: "card" },
        el("div", { className: "row" }, toggle(state.welcome.on, "Neue begrüßen", () => save(!state.welcome.on)), el("h2", { className: "flat" }, "Neue begrüßen")),
        field("text", "Was soll der Bot schreiben? {name} wird zum Namen.", { hint: "Willkommen, {name}!" }, state.welcome.text),
        actionField("action", "Dazu im Stream", state.welcome.action, "Nichts"),
        saveRow("Speichern", () => save(state.welcome.on)),
        el("p", { className: "soft below" }, "Der Bot merkt sich Zuschauer erst seit diesem Update. Am Anfang begrüßt er deshalb vielleicht auch Leute, die schon länger da sind. Subs, VIPs und Mods begrüßt er nie.")),
      el("div", { className: "card" }, el("h2", {}, "Eigener Auftritt für Stammgäste"),
        el("p", { className: "soft" }, "Läuft, wenn diese Person an einem Tag zum ersten Mal schreibt."),
        el("div", { className: "row end" }, field("login", "Twitch-Name", { max: 100, hint: "mia" }), actionField("entrance", "Effekt oder Sound"),
          el("button", { className: "btn main", onclick: () => submit("PUT", "entrances", { login: value("login"), action: value("entrance") }) }, "Hinzufügen")),
        el("ul", { className: "list below" }, state.entrances.map((e) => el("li", {}, el("b", { className: "grow" }, e.login), el("span", {}, `${actionOf(e.action).emoji} ${actionOf(e.action).label}`), remove(`entrances/${e.login}`, `Auftritt von ${e.login}`))))),
    ];
  },
  guard: () => {
    const save = (change) => submit("PUT", "guard", { ...state.guard, ...change });
    const add = () => { if (value("domain").trim()) save({ allowed: [...state.guard.allowed, value("domain")] }); };
    return [
      el("p", { className: "soft" }, "Für Mods und VIPs gilt der Schutz nicht."),
      rights("Damit der Bot Nachrichten löschen darf, braucht er einmal neue Rechte."),
      !state.needsRights && state.guardProblem && el("div", { className: "card warn" }, state.guardProblem),
      el("div", { className: "card" },
        el("div", { className: "row" }, toggle(state.guard.links, "Fremde Links löschen", () => save({ links: !state.guard.links })), el("h2", { className: "flat" }, "Fremde Links löschen")),
        el("p", { className: "soft below" }, "Mit !erlauben NAME darf jemand eine Minute lang Links schicken. Diese Seiten sind immer erlaubt:"),
        el("div", { className: "chips below" }, state.guard.allowed.map((d) => el("span", { className: "chip" }, d, el("button", { "aria-label": `${d} entfernen`, onclick: () => save({ allowed: state.guard.allowed.filter((x) => x !== d) }) }, "×")))),
        el("div", { className: "row end" }, field("domain", "Weitere Seite erlauben", { max: 200, hint: "youtube.com" }), el("button", { className: "btn", onclick: add }, "Erlauben"))),
      el("div", { className: "card" }, el("div", { className: "row" }, toggle(state.guard.spam, "Spam löschen", () => save({ spam: !state.guard.spam })), el("h2", { className: "flat" }, "Spam löschen")),
        el("p", { className: "soft below" }, "Immer wieder dieselbe Nachricht, lange Buchstabenreihen und langes GESCHREI.")),
    ];
  },
  songs: () => {
    const s = state.songs, save = (change) => submit("PUT", "songs", { on: s.on, who: s.who, pause: s.pause, ...change });
    const choice = (on, label, change) => el("button", { className: "choice", "aria-pressed": String(on), onclick: () => save(change) }, label);
    if (!s.connected) return [
      el("p", { className: "soft" }, "Einmal einrichten, das dauert etwa 5 Minuten. Nimm das Spotify-Konto, auf dem im Stream die Musik läuft. Es braucht Premium."),
      el("div", { className: "card" }, el("h2", {}, "1. Bei Spotify eine App anlegen"), el("p", {}, "Öffne diese Seite im Browser, melde dich an und klick auf „Create app“:"), copyRow("https://developer.spotify.com/dashboard")),
      el("div", { className: "card" }, el("h2", {}, "2. Das Formular ausfüllen"), el("p", {}, "Name und Beschreibung sind egal, zum Beispiel „Songbot“. Bei „Redirect URI“ kommt genau das hinein, danach auf „Add“ klicken:"), copyRow(s.redirect),
        el("p", { className: "below" }, "Darunter „Web API“ ankreuzen, den Regeln zustimmen und speichern.")),
      el("div", { className: "card form" }, el("h2", {}, "3. Verbinden"), field("clientId", "Client ID (steht danach bei Spotify in der App)", { max: 100 }, s.clientId),
        saveRow("Verbinden", () => connectSpotify(value("clientId", s.clientId)))),
    ];
    return [
      !s.seesQueue && el("div", { className: "card warn row" }, el("div", { className: "grow" }, "Damit !skip keine gewünschten Lieder mit überspringt, braucht der Bot bei Spotify einmal neue Rechte."), el("button", { className: "btn main", onclick: () => connectSpotify(s.clientId) }, "Spotify neu verbinden")),
      el("p", { className: "soft" }, "Zuschauer schreiben !song und den Titel, das Lied kommt in die Warteschlange. !song allein zeigt, was gerade läuft. Mods überspringen mit !skip."),
      el("div", { className: "card" }, el("div", { className: "row" }, toggle(s.on, "Songwünsche", () => save({ on: !s.on })), el("h2", { className: "flat" }, "Songwünsche erlauben")),
        el("p", { className: "soft below" }, "Spotify muss dafür gerade laufen. Lieder über 10 Minuten nimmt der Bot nicht an, und dasselbe Lied nur alle 30 Minuten.")),
      el("div", { className: "card" }, el("div", { className: "row" }, toggle(s.show, "Lied im Stream zeigen", () => save({ show: !s.show })), el("h2", { className: "flat" }, "Aktuelles Lied im Stream zeigen")),
        el("p", { className: "soft below" }, "Mit Cover und Titel. Bei Wunschliedern steht dabei, wer es sich gewünscht hat."),
        s.show && el("div", { className: "choices below" }, CORNERS.map(([id, label]) => choice(s.corner === id, label, { corner: id })))),
      el("div", { className: "card" }, el("h2", {}, "Wer darf wünschen?"), el("div", { className: "choices" }, PEOPLE.map(([id, label]) => choice(s.who === id, label, { who: id })))),
      el("div", { className: "card" }, el("h2", {}, "Wie oft pro Person?"), el("div", { className: "choices" }, [[0, "Ohne Pause"], [120, "Alle 2 Minuten"], [300, "Alle 5 Minuten"], [900, "Alle 15 Minuten"]].map(([n, label]) => choice(s.pause === n, label, { pause: n })))),
      el("div", { className: "card row" }, el("div", { className: "grow" }, el("h2", {}, "Spotify-Konto"), el("p", { className: "soft" }, `Verbunden mit ${s.account}. Spotify verlangt alle 6 Monate eine neue Anmeldung.`)),
        el("button", { className: "btn", onclick: () => connectSpotify(s.clientId) }, "Neu verbinden"),
        el("button", { className: "btn danger", onclick: () => { if (confirm("Spotify wirklich trennen?")) act("DELETE", "spotify", undefined, "Getrennt"); } }, "Trennen")),
    ];
  },
  party: () => {
    const PARTS = [["ball", "🪩 Discokugel"], ["beams", "🔦 Scheinwerfer"], ["blink", "🚨 Blinklichter"], ["laser", "⚡ Laser"], ["sparkles", "✨ Lichtpunkte"], ["fog", "🌫️ Nebel"], ["confetti", "🎊 Konfetti"], ["balloons", "🎈 Luftballons"], ["word", "🅿️ Schrift „PARTY!“"], ["chickens", "🐔 Hühner tanzen"], ["music", "🎵 Laute Musik"]];
    const LOOKS = [["🎉 Alles", PARTS.map(([id]) => id), "mittel"], ["🪩 Nur Discokugel", ["ball", "music"], "aus"], ["🚨 Nur Blinken", ["blink", "music"], "aus"], ["⚡ Laser-Show", ["laser", "fog", "chickens", "music"], "aus"], ["🕯️ Gemütlich", ["ball", "sparkles", "fog"], "leicht"], ["🐔 Nur Hühner", ["chickens", "music"], "aus"]];
    const same = (parts) => parts.length === state.party.parts.length && parts.every((id) => state.party.parts.includes(id));
    const p = state.party, save = (change) => submit("PUT", "party", { who: p.who, seconds: p.seconds, volume: p.volume, filter: p.filter, parts: p.parts, palette: p.palette, tempo: p.tempo, ...change });
    const choices = (title, key, options) => pick(title, p[key], options.some(([v]) => v === p[key]) ? options : [...options, [p[key], String(p[key])]], (v) => save({ [key]: v }));
    return [
      el("p", { className: "soft" }, "Disco im ganzen Bild, wechselnde Farben und laute Spotify-Musik. Danach ist die Musik wieder so laut wie vorher."),
      el("div", { className: "card row" }, el("div", { className: "grow" }, el("h2", { className: "flat" }, p.left ? `🪩 Party läuft, noch ${p.left} Sekunden` : "🪩 Party starten"),
        el("p", { className: "soft" }, p.problem || (state.songs.connected ? "Im Chat: !party, !party 90, !party 2m und !party stopp." : "Spotify ist nicht verbunden. Die Disco bringt dann ihre eigene Musik mit."))),
        p.left ? el("button", { className: "btn danger", onclick: () => act("POST", "party", { on: false }, "Party vorbei") }, "Beenden") : el("button", { className: "btn main", onclick: () => act("POST", "party", { on: true }, "PARTY! 🎉") }, "Party!")),
      el("div", { className: "card" }, el("h2", {}, "Fertige Looks"), el("div", { className: "choices" },
        LOOKS.map(([label, parts, filter]) => el("button", { className: "choice", "aria-pressed": String(same(parts) && p.filter === filter), onclick: () => save({ parts, filter }) }, label)))),
      el("div", { className: "card" }, el("h2", {}, "Was soll dabei sein?"), el("p", { className: "soft" }, "Tippe alles an, was du haben willst. Läuft die Party schon, siehst du es sofort im Stream."), el("div", { className: "choices" },
        PARTS.map(([id, label]) => el("button", { className: "choice", "aria-pressed": String(p.parts.includes(id)), onclick: () => save({ parts: p.parts.includes(id) ? p.parts.filter((x) => x !== id) : [...p.parts, id] }) }, label)))),
      choices("Welche Farben?", "palette", [["bunt", "🌈 Bunt"], ["pink", "💜 Pink und Lila"], ["blau", "💙 Blau"], ["gold", "💛 Gold"], ["neon", "💚 Neon"]]),
      choices("Wie schnell?", "tempo", [["ruhig", "🐢 Ruhig"], ["normal", "🚶 Normal"], ["wild", "🚀 Wild"]]),
      choices("Wie lange, wenn nichts dabeisteht?", "seconds", [[30, "30 Sekunden"], [60, "1 Minute"], [120, "2 Minuten"], [300, "5 Minuten"]]),
      choices("Wie laut wird Spotify?", "volume", [[60, "60 %"], [80, "80 %"], [100, "100 %, volle Lautstärke"]]),
      choices("Wie kräftig färbt sich das ganze Bild?", "filter", [["aus", "Gar nicht"], ["leicht", "Leicht"], ["mittel", "Mittel"], ["stark", "Stark"]]),
      pick("Wer darf !party schreiben?", p.who, PEOPLE, (who) => save({ who })),
      el("p", { className: "soft" }, "Für Zuschauer liegen 5 Minuten zwischen zwei Partys. Mods dürfen jederzeit."),
    ];
  },
  flock: () => {
    const f = state.flock, save = (change) => submit("PUT", "flock", { on: f.on, max: f.max, sleep: f.sleep, fox: f.fox, fox_minutes: f.fox_minutes, timeout: f.timeout, police: f.police, snipe_pause: f.snipe_pause, nuke: f.nuke, nuke_pause: f.nuke_pause, star: f.star, funeral: f.funeral, bits: f.bits, karaoke: f.karaoke, ufo: f.ufo, ufo_minutes: f.ufo_minutes, zilla: f.zilla, zilla_minutes: f.zilla_minutes, zilla_seconds: f.zilla_seconds, zilla_music: f.zilla_music, shield: f.shield, drink: f.drink, drink_pause: f.drink_pause, drink_fast: f.drink_fast, train_pause: f.train_pause, grill: f.grill, grill_pause: f.grill_pause, grill_fire: f.grill_fire, friends: f.friends, ...change });
    const choices = (title, key, options) => pick(title, f[key], options, (v) => save({ [key]: v }));
    const test = (what, label, done) => el("button", { className: "btn", disabled: !f.on, onclick: () => submit("POST", "flock/test", { what }, done) }, label);
    const commands = [["!tanz", "Das Huhn tanzt."], ["!spring", "Das Huhn springt."], ["!lurk", "Das Huhn schläft unter einer Decke, bis die Person wieder schreibt."], ["!duell @NAME", "Zwei Hühner kämpfen. Wer gewinnt, trägt den Pokal."], ["!snipe @NAME", "Ein Kopfgeldjäger schießt das Huhn ab. Mods haben einen Schild, da trifft es den Auftraggeber. Einmal von zehn versagt der Schild. Wer auf ein Küken zielt, bekommt es mit dem SEK zu tun."],
      ["!nuklear", "Ein zufälliges Huhn piept, wird riesengroß und explodiert."], ["!trinken", "Das Huhn trinkt einen Shot. Mit !trinken NAME stoßen zwei Hühner an."], ["!grillen", "Das Huhn stellt einen Grill auf. Mit !wurst holen sich die anderen eine Wurst."], ["!freunde", "Zeigt, mit wem man befreundet ist und wer einen nicht leiden kann."],
      ["!heirate @NAME", "Ein Antrag. Antwortet die Person mit !ja, gibt es eine Hochzeit, und beide laufen danach zusammen herum. !scheidung beendet die Ehe."],
      ["!liebe", "Zeigt, wie lange du schon mit wem verheiratet bist."],
      ["!ei", "Ein Ehepaar legt ein Ei. Nach 20 Nachrichten im Chat schlüpft ein Küken und läuft den beiden hinterher. Höchstens drei Küken pro Paar."],
      ["!fremdgehen @NAME", "Nur für Verheiratete: Das Huhn springt jemand anderem auf den Rücken. Der Partner hat 5 Minuten für !rache, dann kommt ein Panzer und die Ehe ist vorbei."]];
    return [
      el("p", { className: "soft" }, "Jeder, der schreibt, bekommt ein eigenes Huhn mit Namen. Es läuft unten durchs Bild."),
      f.on && f.timeout && !f.canTimeout && el("div", { className: "card warn row" }, el("div", { className: "grow" }, "Damit Fuchs und Jäger echte Timeouts geben können, braucht der Bot einmal ein neues Recht."), el("button", { className: "btn main", onclick: () => connect("bot") }, "Bot neu verbinden")),
      f.canTimeout && f.problem && el("div", { className: "card warn" }, f.problem),
      el("div", { className: "card" }, el("div", { className: "row" }, toggle(f.on, "Hühner im Stream", () => save({ on: !f.on })), el("h2", { className: "grow flat" }, "Hühner im Stream zeigen")),
        commands.map(([command, text]) => el("p", { className: "below" }, el("code", {}, command), ` ${text}`)),
        el("p", { className: "soft below" }, "Mods tragen eine Krone, VIPs einen Schal, Subs eine Sonnenbrille. Bei einem Raid bringt ein Bus neue Hühner.")),
      el("div", { className: "card row" }, el("div", { className: "grow" }, el("h2", {}, f.night ? "🌙 Die Hühner schlafen" : "🌙 Gute Nacht"),
        el("p", { className: "soft" }, f.night ? "Nach 15 Minuten kommen sie von allein zurück." : "Für das Ende vom Stream: Alle Hühner packen ihre Koffer, winken und fahren mit dem Bus weg. Mods können auch !gutenacht schreiben.")),
        el("button", { className: "btn main", disabled: !f.on, onclick: () => submit("POST", "flock/night", { on: !f.night }, f.night ? "Guten Morgen!" : "Gute Nacht!") }, f.night ? "Wieder wecken" : "Gute Nacht sagen")),
      el("div", { className: "card" }, el("h2", {}, "▶️ Ausprobieren"), el("div", { className: "row" },
        SCENES.map(([what, emoji, label, done]) => test(what, `${emoji} ${label}`, done))),
        el("p", { className: "soft below" }, "Das siehst du direkt im Stream. Fuchs, UFO und Huhnzilla nehmen ein echtes Huhn, alles andere zeigt Testhühner. Der Fuchs gibt auch einen echten Timeout.")),
      el("div", { className: "card" }, el("div", { className: "row" }, toggle(f.star, "Sub-Feier", () => save({ star: !f.star })), el("h2", { className: "flat" }, "⭐ Sub-Feier")),
        el("p", { className: "soft below" }, "Bei einem neuen Sub tragen die Hühner die Person wie einen Star durchs Bild. Auch wenn jemand verlängert oder Subs verschenkt.")),
      el("div", { className: "card" }, el("div", { className: "row" }, toggle(f.karaoke, "Karaoke", () => save({ karaoke: !f.karaoke })), el("h2", { className: "flat" }, "🎤 Karaoke")),
        el("p", { className: "soft below" }, "Läuft ein gewünschtes Lied, singt das Huhn von der Person auf einer kleinen Bühne mit.")),
      el("div", { className: "card" }, el("div", { className: "row" }, toggle(f.bits, "Bits-Regen", () => save({ bits: !f.bits })), el("h2", { className: "flat" }, "💎 Bits-Regen")),
        el("p", { className: "soft below" }, "Schickt jemand Bits, regnet es Futter, und alle Hühner stürzen sich drauf. Je mehr Bits, desto mehr Futter. Bis 100 Bits werden sie nur satt. Bei mehr als 100 Bits platzen sie danach und schweben am Fallschirm wieder herunter.")),
      el("div", { className: "card" }, el("div", { className: "row" }, toggle(f.funeral, "Beerdigung", () => save({ funeral: !f.funeral })), el("h2", { className: "flat" }, "⚰️ Beerdigung")),
        el("p", { className: "soft below" }, "Nach !snipe und !rache kommen Sargträger und tanzen mit dem Sarg durchs Bild. Am Ende klettert das Huhn wieder heraus.")),
      el("div", { className: "card" }, el("div", { className: "row" }, toggle(f.ufo, "Das UFO kommt", () => save({ ufo: !f.ufo })), el("h2", { className: "flat" }, "🛸 Das UFO kommt von allein")),
        el("p", { className: "soft below" }, "Es saugt ein Huhn ein und wirft es grün und mit Antennen wieder ab. Nach 10 Minuten sieht es wieder normal aus. Einen Timeout gibt es dafür nicht.")),
      el("div", { className: "card form" }, el("div", { className: "row" }, toggle(f.zilla, "Huhnzilla kommt", () => save({ zilla: !f.zilla })), el("h2", { className: "flat" }, "🦖 Huhnzilla kommt von allein")),
        el("p", { className: "soft below" }, "Ein Huhn aus dem Chat wird riesengroß und greift alle an. Im Bild steht, was alle schnell schreiben müssen: beim Laser !ducken, !runter oder !deckung, beim Stampfer !springen, !hüpfen oder !hoch. Das Wort wechselt, weil Twitch dieselbe Nachricht 30 Sekunden lang nicht noch einmal durchlässt. Wer zu langsam ist oder das Falsche schreibt, ist raus. Solange noch jemand steht, schießen Panzer, Hubschrauber und Jets auf Huhnzilla, bis sein Leben leer ist. Sind alle raus, gewinnt Huhnzilla. Wer am schnellsten war, bekommt den Huhnzilla-Hut. Einen Timeout gibt es dafür nicht."),
        el("p", { className: "soft" }, "Wessen Huhn Huhnzilla ist, sucht mit !laser und !stampfen den nächsten Angriff aus. Mods starten ihn mit !huhnzilla und beenden ihn mit !huhnzilla stopp."),
        field("zilla_seconds", "Wie viele Sekunden Zeit zum Ausweichen? Jede Runde wird es etwas kürzer.", { type: "number", small: true }, String(f.zilla_seconds)),
        field("zilla_minutes", "Ungefähr alle wie viele Minuten kommt er?", { type: "number", small: true }, String(f.zilla_minutes)),
        field("zilla_music", "Wie laut ist die Kampfmusik? 0 ist aus, 100 ist am lautesten.", { type: "number", small: true }, String(f.zilla_music)),
        saveRow("Speichern", () => save({ zilla_music: Math.min(100, Math.max(0, Math.round(Number(value("zilla_music", f.zilla_music))) || 0)), zilla_seconds: Math.min(20, Math.max(5, Math.round(Number(value("zilla_seconds", f.zilla_seconds)) || 9))), zilla_minutes: Math.min(600, Math.max(15, Math.round(Number(value("zilla_minutes", f.zilla_minutes)) || 90))) }))),
      el("div", { className: "card" }, el("div", { className: "row" }, toggle(f.fox, "Der Fuchs kommt", () => save({ fox: !f.fox })), el("h2", { className: "flat" }, "🦊 Der Fuchs kommt von allein")),
        el("p", { className: "soft below" }, "Von allein kommt er nur, wenn der Stream läuft und mindestens zwei Hühner wach sind. Unter „Ausprobieren“ schickst du ihn sofort los. Der Chat hat 25 Sekunden Zeit für !buh, sonst schnappt er sich ein Huhn."),
        ),
      el("div", { className: "card" }, el("div", { className: "row" }, toggle(f.shield, "Schutz für Kanalpunkte", () => save({ shield: !f.shield })), el("h2", { className: "flat" }, "🛡️ Schutz für 100 Kanalpunkte")),
        el("p", { className: "soft below" }, "Bei Twitch gibt es dann zwei Belohnungen: Fuchs-Schutz und UFO-Schutz. Jede schützt das eigene Huhn 20 Minuten lang, und neben dem Namen steht ein Schild. Der Bot legt die Belohnungen selbst an und nimmt sie weg, wenn du das hier ausschaltest."),
        !state.points.connected && el("p", { className: "below" }, "Dafür müssen unter Extras die Kanalpunkte verbunden sein.")),
      el("div", { className: "card" }, el("div", { className: "row" }, toggle(f.timeout, "Echter Timeout", () => save({ timeout: !f.timeout })), el("h2", { className: "flat" }, "⏳ Echter Timeout")),
        el("p", { className: "soft below" }, "Vom Fuchs geschnappt: 2 Minuten. Vom Jäger erschossen: 10 Sekunden. Mods bekommen keinen.")),
      el("div", { className: "card" }, el("div", { className: "row" }, toggle(f.police, "Die Hühner-Polizei", () => save({ police: !f.police })), el("h2", { className: "grow flat" }, "🚓 Die Hühner-Polizei")),
        el("p", { className: "soft below" }, "Bekommt jemand einen Timeout oder Bann, holt ein Polizeiauto das Huhn ab. Es kommt zurück, sobald die Person wieder schreiben darf und etwas schreibt.")),
      el("div", { className: "card form" }, el("h2", {}, "🎯 Der Kopfgeldjäger"), el("p", { className: "soft" }, "Mit !snipe @NAME kann ihn jeder losschicken. Die Pause gilt für alle zusammen. Solange er noch im Bild ist, geht kein neuer los. Der Schild von Mods und Streamer hält in 9 von 10 Fällen. Wer den Namen eines Kükens eingibt, den holt das SEK mit dem Hubschrauber."),
        field("snipe_pause", "Wie viele Sekunden Pause nach jedem !snipe?", { type: "number", small: true }, String(f.snipe_pause)),
        saveRow("Speichern", () => save({ snipe_pause: Math.min(3600, Math.max(0, Math.round(Number(value("snipe_pause", f.snipe_pause)) || 0))) }))),
      el("div", { className: "card form" }, el("div", { className: "row" }, toggle(f.nuke, "Nuklear", () => save({ nuke: !f.nuke })), el("h2", { className: "flat" }, "☢️ Nuklear")),
        el("p", { className: "soft below" }, "Mit !nuklear trifft es ein zufälliges Huhn. Es piept immer schneller, füllt den ganzen Bildschirm und explodiert. Einen Timeout gibt es dafür nicht. Die Pause gilt für alle zusammen, 0 heißt ohne Pause."),
        field("nuke_pause", "Wie viele Minuten Pause nach jedem !nuklear?", { type: "number", small: true }, String(f.nuke_pause)),
        saveRow("Speichern", () => save({ nuke_pause: Math.min(600, Math.max(0, Math.round(Number(value("nuke_pause", f.nuke_pause)) || 0))) }))),
      el("div", { className: "card form" }, el("div", { className: "row" }, toggle(f.drink, "Trinken", () => save({ drink: !f.drink })), el("h2", { className: "flat" }, "🥃 !trinken")),
        el("p", { className: "soft below" }, "Mit !trinken kippt das Huhn einen Shot, mit !trinken NAME stoßen zwei Hühner an. Wer 5 Shots hintereinander zu schnell trinkt, torkelt zum Rand, läuft die Wand hoch bis an die Decke, fällt herunter, überlebt und sagt „Puh, Glück gehabt!“. Dann rast ein riesiger Zug durch. Am Ende steht groß: Don't drink and drive."),
        field("drink_pause", "Wie viele Sekunden muss jeder zwischen zwei Shots warten?", { type: "number", small: true }, String(f.drink_pause)),
        field("drink_fast", "Ab wie vielen Sekunden Abstand ist ein Shot nicht mehr zu schnell?", { type: "number", small: true }, String(f.drink_fast)),
        field("train_pause", "Wie viele Minuten Pause nach jedem Zug, für alle zusammen?", { type: "number", small: true }, String(f.train_pause)),
        el("p", { className: "soft" }, "Kommt der fünfte Shot in der Zug-Pause, schläft das Huhn nur kurz im Stehen ein. 0 heißt ohne Pause."),
        saveRow("Speichern", () => save({ drink_pause: Math.min(600, Math.max(0, Math.round(Number(value("drink_pause", f.drink_pause)) || 0))), drink_fast: Math.min(600, Math.max(5, Math.round(Number(value("drink_fast", f.drink_fast)) || 30))), train_pause: Math.min(600, Math.max(0, Math.round(Number(value("train_pause", f.train_pause)) || 0))) }))),
      el("div", { className: "card form" }, el("div", { className: "row" }, toggle(f.grill, "Grillen", () => save({ grill: !f.grill })), el("h2", { className: "flat" }, "🔥 !grillen und !wurst")),
        el("p", { className: "soft below" }, "Mit !grillen stellt ein Huhn 90 Sekunden lang einen Grill auf. Die anderen schreiben !wurst und holen sich eine, das macht Freunde. Schreiben zu viele !grillen, brennt der Grill, und die Feuerwehr spritzt alles nass."),
        field("grill_fire", "Wie viele !grillen, bis der Grill brennt?", { type: "number", small: true }, String(f.grill_fire)),
        field("grill_pause", "Wie viele Minuten Pause nach jedem Grillen, für alle zusammen?", { type: "number", small: true }, String(f.grill_pause)),
        saveRow("Speichern", () => save({ grill_fire: Math.min(50, Math.max(2, Math.round(Number(value("grill_fire", f.grill_fire)) || 5))), grill_pause: Math.min(600, Math.max(0, Math.round(Number(value("grill_pause", f.grill_pause)) || 0))) }))),
      el("div", { className: "card" }, el("div", { className: "row" }, toggle(f.friends, "Freundschaften", () => save({ friends: !f.friends })), el("h2", { className: "flat" }, "🤝 Freundschaften")),
        el("p", { className: "soft below" }, "Was die Hühner miteinander machen, macht Freunde oder Feinde. Würste vom Grill, !trinken NAME und Hochzeiten bringen Leute zusammen. !snipe, !duell und Fremdgehen treiben sie auseinander. Erreichen zwei eine neue Stufe, sagt der Bot es im Chat. Mit !freunde sieht jeder seine Freunde, auf Discord mit /freunde und /freundschaften."),
        el("p", { className: "soft below" }, "Stufen: 😡 Erzfeinde · 😠 Feinde · 😒 Mögen sich nicht · 🙂 Kennen sich · 😊 Kumpels · 🤝 Freunde · 💛 Beste Freunde")),
      f.police && rights("Damit die Polizei von Timeouts erfährt, braucht der Bot einmal neue Rechte."),
      f.fox && choices("Wie oft kommt der Fuchs ungefähr?", "fox_minutes", [[10, "Alle 10 Minuten"], [20, "Alle 20 Minuten"], [40, "Alle 40 Minuten"]]),
      f.ufo && choices("Wie oft kommt das UFO ungefähr?", "ufo_minutes", [[15, "Alle 15 Minuten"], [30, "Alle 30 Minuten"], [60, "Jede Stunde"]]),
      choices("Ab wann beschäftigt sich ein stilles Huhn allein (Schaukel, Kaffee, Minecraft …)?", "sleep", [[3, "Nach 3 Minuten"], [5, "Nach 5 Minuten"], [10, "Nach 10 Minuten"]]),
      choices("Wie viele Hühner höchstens?", "max", [[10, "10"], [20, "20"], [40, "40"]]),
      el("p", { className: "soft" }, "Die Größe stellst du unter Einstellungen ein."),
    ];
  },
  combo: () => {
    const c = state.combo, save = (change) => submit("PUT", "combo", { on: c.on, start: c.start, ...change });
    return [
      el("p", { className: "soft" }, "Schicken mehrere Leute dasselbe Emote, wächst im Stream ein Zähler. Kommt 8 Sekunden lang keins mehr, endet die Kombo mit einem Bass-Drop."),
      el("div", { className: "card" }, el("div", { className: "row" }, toggle(c.on, "Kombo-Zähler", () => save({ on: !c.on })), el("h2", { className: "flat" }, "Kombo-Zähler im Stream zeigen")),
        el("p", { className: "soft below" }, "Es müssen mindestens zwei Leute mitmachen. Emotes von Twitch und normale Emojis zählen, Emotes von 7TV und BTTV nicht.")),
      pick("Ab wie vielen Nachrichten erscheint er?", c.start, [[3, "3"], [5, "5"], [10, "10"]], (start) => save({ start })),
      el("div", { className: "card row" }, el("div", { className: "grow" }, el("h2", {}, "Rekord"), el("p", {}, c.best.n ? `x${c.best.n} mit ${c.best.name}` : "Noch keiner")),
        Boolean(c.best.n) && el("button", { className: "btn", onclick: () => { if (confirm("Den Rekord wirklich löschen?")) act("POST", "combo/reset", undefined, "Gelöscht"); } }, "Löschen")),
    ];
  },
  goal: () => {
    const g = state.goal, save = (change, done) => submit("PUT", "goal", { on: g.on, target: g.target, label: g.label, action: g.action, place: g.place, ...change }, done);
    return [
      el("p", { className: "soft" }, "Jede Nachricht füllt den Balken im Stream. Ist er voll, feiert der Stream, und es geht von vorn los. Zu Beginn eines Streams steht er auf 0."),
      el("div", { className: "card" }, el("div", { className: "row" }, toggle(g.on, "Gemeinsames Ziel", () => save({ on: !g.on })), el("h2", { className: "grow flat" }, g.on ? `Läuft: ${g.n} von ${g.target} Nachrichten` : "Balken im Stream zeigen"),
        el("button", { className: "btn small", onclick: () => act("POST", "goal/reset", undefined, "Steht wieder auf 0") }, "Auf 0 setzen")),
        el("p", { className: "soft below" }, "Wer ganz schnell schreibt, zählt höchstens alle 3 Sekunden. Im Chat zeigt !ziel den Stand.")),
      el("div", { className: "card form" }, el("h2", {}, "Das Ziel"),
        field("label", "Was steht auf dem Balken?", { max: 40, hint: "Marelle tanzt" }, g.label),
        el("div", { className: "row end" }, field("target", "Wie viele Nachrichten?", { type: "number", small: true }, String(g.target)), actionField("action", "Was passiert, wenn er voll ist?", g.action)),
        saveRow("Speichern", () => save({ label: value("label", g.label), target: Math.min(100000, Math.max(10, Math.round(Number(value("target", g.target))) || 300)), action: value("action", g.action) }))),
      pick("Wo im Stream?", g.place, [["oben", "↑ Oben in der Mitte"], ["unten", "↓ Unten in der Mitte"]], (id) => save({ place: id })),
    ];
  },
  raffle: () => {
    const r = state.raffle, step = (body, done) => submit("POST", "raffle", body, done);
    const names = r.names.length > 0 && el("div", { className: "chips below" }, r.names.slice(0, 60).map((n) => el("span", { className: "chip plain" }, n)), r.names.length > 60 && el("span", { className: "soft" }, `und ${r.names.length - 60} mehr`));
    const end = el("button", { className: "btn danger", onclick: () => { if (r.winner || confirm("Verlosung wirklich abbrechen?")) step({ do: "stop" }, "Beendet"); } }, r.open ? "Abbrechen" : "Fertig");
    return [
      el("p", { className: "soft" }, "Zuschauer schreiben !los und sind dabei. Der Bot sagt im Chat Bescheid, und die Ziehung läuft groß im Stream."),
      !r.id && el("div", { className: "card form" }, el("h2", {}, "Neue Verlosung"), field("prize", "Was gibt es zu gewinnen? (darf leer bleiben)", { max: 80, hint: "Ein Steam-Key" }),
        saveRow("Verlosung starten", () => step({ do: "start", prize: value("prize") }, "Läuft! Der Bot sagt es gleich im Chat."))),
      r.open && el("div", { className: "card" }, el("h2", {}, `Läuft${r.prize ? `: ${r.prize}` : ""}`), el("p", {}, r.names.length ? `${r.names.length} ${r.names.length === 1 ? "Person ist" : "Leute sind"} dabei.` : "Noch macht niemand mit."), names,
        el("div", { className: "row below" }, el("button", { className: "btn main", disabled: !r.names.length, onclick: () => step({ do: "draw" }, "Die Ziehung läuft im Stream") }, "🎉 Gewinner ziehen"), end)),
      !r.open && r.winner && el("div", { className: "card" }, el("h2", {}, `🎉 Gewonnen hat ${r.winner}`), r.prize && el("p", {}, r.prize), el("p", { className: "soft" }, "Meldet sich niemand? Beim nochmal Ziehen ist diese Person nicht mehr im Topf."),
        el("div", { className: "row below" }, el("button", { className: "btn", onclick: () => step({ do: "draw" }, "Die Ziehung läuft im Stream") }, "Nochmal ziehen"), end)),
      pick("Wer darf mitmachen?", r.who, PEOPLE, (who) => submit("PUT", "raffle", { who })),
      el("p", { className: "soft" }, "Mods können das auch im Chat: !verlosung start PREIS, !verlosung ziehen, !verlosung stopp."),
    ];
  },
  tts: () => {
    const t = state.tts, save = (change) => submit("PUT", "tts", { ...t, ...change });
    const choices = (title, key, options) => pick(title, t[key], options, (id) => save({ [key]: id }));
    const add = () => { if (value("word").trim()) save({ blocked: [...t.blocked, value("word")] }); };
    return [
      el("p", { className: "soft" }, "Wer darf, schreibt !tts und den Text. Für Zuschauer mit Kanalpunkten: unter „Kanalpunkte“ eine Belohnung „Text vorlesen“ anlegen. !stopp bricht sofort ab."),
      el("div", { className: "card" }, el("div", { className: "row" }, toggle(t.on, "Vorlesen", () => save({ on: !t.on })), el("h2", { className: "flat" }, "Vorlesen erlauben")),
        el("div", { className: "row end" }, field("say", "Ausprobieren, läuft direkt im Stream", { max: 200, hint: "Hallo zusammen!" }),
          el("button", { className: "btn main", disabled: !t.on, onclick: () => submit("POST", "tts/say", { text: value("say") || "Hallo zusammen!" }, "Wird im Stream vorgelesen") }, "Vorlesen")),
        el("p", { className: "soft below" }, "Höchstens 200 Zeichen. Emojis werden mit Namen vorgelesen. Links und schlimme Schimpfwörter liest der Bot nie vor.")),
      choices("Wer darf !tts benutzen?", "who", [["mods", "Nur Mods"], ["vips", "VIPs und Mods"], ["subs", "Subs, VIPs, Mods"], ["follower", "Follower"], ["alle", "Alle"]]),
      choices("Stimme", "voice", [["thorsten", "Thorsten"], ["kerstin", "Kerstin"]]),
      choices("Lautstärke", "volume", [[40, "Leise"], [80, "Normal"], [100, "Laut"]]),
      el("div", { className: "card" }, el("h2", {}, "Eigene gesperrte Wörter"), el("p", { className: "soft" }, "Steht so ein Wort im Text, oder fängt ein Wort so an, wird er nicht vorgelesen."),
        el("div", { className: "chips below" }, t.blocked.map((w) => el("span", { className: "chip" }, w, el("button", { "aria-label": `${w} entfernen`, onclick: () => save({ blocked: t.blocked.filter((x) => x !== w) }) }, "×")))),
        el("div", { className: "row end" }, field("word", "Wort sperren", { max: 40 }), el("button", { className: "btn", onclick: add }, "Sperren"))),
    ];
  },
  video: () => {
    const v = state.video, save = (change) => submit("PUT", "video", { ...v, ...change });
    const choices = (title, key, options) => pick(title, v[key], options, (id) => save({ [key]: id }));
    return [
      el("p", { className: "soft" }, "Zuschauer lösen eine Belohnung ein und schicken dazu einen YouTube-Link. Die Belohnung „YouTube-Video zeigen“ legst du unter „Kanalpunkte“ an. !stopp bricht ein Video sofort ab."),
      el("div", { className: "card" }, el("div", { className: "row" }, toggle(v.on, "Videos", () => save({ on: !v.on })), el("h2", { className: "flat" }, "Videos erlauben")),
        el("div", { className: "row end" }, field("link", "Ausprobieren, läuft direkt im Stream", { max: 300, hint: "https://youtu.be/…" }),
          el("button", { className: "btn main", disabled: !v.on, onclick: () => submit("POST", "video/show", { text: value("link") }, "Das Video startet gleich im Stream") }, "Zeigen")),
        el("p", { className: "soft below" }, "Es geht nur YouTube. Ein Video startet an der Stelle, die im Link steht, sonst am Anfang.")),
      choices("Wie lange höchstens?", "seconds", [[15, "15 Sekunden"], [30, "30 Sekunden"], [60, "1 Minute"]]),
      choices("Lautstärke", "volume", [[25, "Leise"], [50, "Normal"], [100, "Laut"]]),
      choices("Größe im Stream", "small", [[false, "Groß in der Mitte"], [true, "Klein unten rechts"]]),
    ];
  },
  points: () => [
    el("p", { className: "soft" }, "Zuschauer lösen Belohnungen ein und der Effekt läuft sofort. Ist der Bot aus, bekommen sie ihre Punkte zurück."),
    !state.points.connected && el("div", { className: "card warn" }, el("h2", {}, "Einmal verbinden"),
      el("p", {}, `Dafür muss sich ${state.channel} einmal bei Twitch anmelden und zustimmen.`), state.points.reason && el("p", { className: "soft" }, state.points.reason),
      el("div", { className: "row below" }, el("button", { className: "btn main", onclick: () => connect("channel") }, "Kanalpunkte verbinden"))),
    state.points.connected && el("div", { className: "card form" }, el("h2", {}, "Neue Belohnung"),
      el("div", { className: "row" }, field("title", "Name bei Twitch", { max: 45, hint: "Konfettiregen" }), field("cost", "Punkte", { type: "number", small: true }, "500")),
      actionField("reward", "Was soll passieren?", "", undefined, ["tts", "video"]),
      saveRow("Anlegen", () => {
        const cost = Number(value("cost", "500"));
        if (!Number.isInteger(cost) || cost < 1 || cost > 1000000) return toast("Bitte 1 bis 1.000.000 Punkte eintragen.");
        if (!value("title").trim()) return toast("Bitte einen Namen eintragen.");
        return submit("POST", "rewards", { title: value("title"), cost, action: value("reward") }, "Angelegt, ab sofort bei Twitch");
      })),
    el("ul", { className: "list" }, state.rewards.map((r) => el("li", {}, el("span", { className: "emoji" }, actionOf(r.action).emoji),
      el("div", { className: "grow" }, el("b", {}, r.title), el("div", { className: "soft" }, `${r.cost.toLocaleString("de-DE")} Punkte · ${actionOf(r.action).label}`)), remove(`rewards/${r.id}`, r.title)))),
  ],
};

// ---- Connecting accounts ----

const copy = (text) => navigator.clipboard.writeText(text).then(() => toast("Kopiert"), () => toast("Kopieren ging nicht. Bitte von Hand markieren."));
const copyRow = (text) => el("div", { className: "row below" }, el("code", { className: "grow copy" }, text), el("button", { className: "btn", "aria-label": `${text} kopieren`, onclick: () => copy(text) }, "Kopieren"));

async function connectSpotify(clientId) {
  const before = state.songs.since, kept = draft;
  draft = null;
  try {
    const mine = { who: "Spotify", spotify: true, ...(await call("POST", "spotify/connect", { client_id: clientId })) };
    link = mine;
    render();
    while (link === mine) {
      await new Promise((resolve) => setTimeout(resolve, 2000));
      if (link !== mine) return;
      await refresh();
      if (link === mine && state && state.songs.since !== before) { link = null; toast("Spotify ist verbunden"); render(); }
    }
  } catch (error) { if (session) { draft = kept; render(); toast(error.message); } }
}

async function connect(purpose) {
  if (!leave()) return;
  const mine = link = { who: { bot: state.bot || "das Bot-Konto", "new-bot": "das neue Bot-Konto", channel: state.channel }[purpose] };
  render();
  try {
    Object.assign(mine, await call("POST", `connect/${purpose}`));
    if (link === mine) render();
    while (link === mine) {
      await new Promise((resolve) => setTimeout(resolve, mine.interval * 1000));
      if (link !== mine) return;
      const answer = await call("POST", `login/${mine.key}`);
      if (answer.connected && link === mine) { link = null; toast("Verbunden. Der Bot übernimmt es in wenigen Sekunden."); await refresh(); if (session) render(); }
    }
  } catch (error) { if (link === mine && session) { mine.error = error.message; render(); } }
}

function pageConnect() {
  const close = el("button", { className: "btn", onclick: () => { link = null; render(); } }, "Zurück");
  if (link.error) return [el("h1", {}, "Das hat nicht geklappt"), el("div", { className: "card" }, el("p", { className: "error", role: "alert" }, link.error)), close];
  if (!link.code && !link.spotify) return [el("h1", {}, "Einen Moment …"), close];
  if (link.spotify) return [
    el("h1", {}, "Spotify verbinden"),
    el("div", { className: "card" }, el("p", {}, "Kopiere diesen Link, öffne ihn im Browser und stimme zu. Dort muss das Spotify-Konto mit der Musik angemeldet sein."),
      el("div", { className: "row below" }, el("button", { className: "btn main", onclick: () => copy(link.url) }, "Link kopieren"), close),
      el("p", { className: "soft below" }, "Danach geht es hier von allein weiter.")),
  ];
  return [
    el("h1", {}, `${link.who[0].toUpperCase()}${link.who.slice(1)} verbinden`),
    el("div", { className: "card warn" }, "Wichtig: Im Browser muss ", el("b", {}, link.who), " bei Twitch angemeldet sein. Bist du dort mit einem anderen Konto angemeldet, kopiere den Link und öffne ihn in einem privaten Fenster."),
    el("div", { className: "card" }, el("p", {}, "Prüfe, ob bei Twitch dieser Code steht, und stimme zu:"), el("div", { className: "code" }, link.code),
      el("div", { className: "row" }, el("button", { className: "btn main", onclick: () => window.open(link.url, "_blank", "noopener") }, "Twitch öffnen"),
        el("button", { className: "btn", onclick: () => navigator.clipboard.writeText(link.url).then(() => toast("Link kopiert"), () => toast("Kopieren ging nicht. Öffne stattdessen Twitch.")) }, "Link kopieren"), close),
      el("p", { className: "soft below" }, "Danach geht es hier von allein weiter.")),
  ];
}
