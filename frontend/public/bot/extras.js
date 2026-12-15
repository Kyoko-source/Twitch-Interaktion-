"use strict";
// The "Extras" area of the bot program: one tile per feature, each with its own page.
// Uses el, act, draft, state, render ... from bot.js.
let sub = "", link = null;

const EXTRAS = {
  counters: ["💀", "Zähler", "Zählt Tode und mehr, live im Stream", () => state.counters.map((c) => `${c.label}: ${c.value}`).join(" · ") || "Noch keine"],
  quotes: ["💬", "Zitate", "Lustige Sprüche sammeln", () => `${state.quotes.length} gespeichert`],
  timers: ["⏰", "Auto-Nachrichten", "Schreibt alle paar Minuten, z. B. deinen Discord", () => { const n = state.timers.filter((t) => t.on).length; return n ? `${n} aktiv` : "Aus"; }],
  welcome: ["👋", "Begrüßung", "Neue begrüßen, Stammgäste mit Sound", () => `${state.welcome.on ? "An" : "Aus"}${state.entrances.length ? ` · Auftritte: ${state.entrances.length}` : ""}`],
  guard: ["🛡️", "Schutz", "Löscht fremde Links und Spam", () => [state.guard.links && "Links", state.guard.spam && "Spam"].filter(Boolean).join(" und ") || "Aus"],
  points: ["🎁", "Kanalpunkte", "Effekte und Sounds gegen Punkte", () => (state.points.connected ? `Belohnungen: ${state.rewards.length}` : "Nicht verbunden")],
};

const openExtra = (id) => { if (!leave()) return; sub = id; render(); app.querySelector("main").scrollTop = 0; };
const actionOf = (name) => all().find((x) => x.name === name) || { emoji: "❔", label: name };

// Form fields keep their text in `draft`, so a redraw never loses anything.
const value = (key, start = "") => draft?.[key] ?? start;
const put = (key, v) => { const first = !draft; draft = { ...draft, [key]: v, dirty: true }; if (first) render(); };   // shows "Abbrechen"
const field = (id, label, props = {}, start = "") => el("div", { className: props.small ? "" : "grow" }, el("label", { htmlFor: id }, label),
  el(props.area ? "textarea" : "input", { id, ...(!props.area && { type: props.type || "text" }), autocomplete: "off", maxLength: props.max || 400, placeholder: props.hint || "", value: value(id, start), oninput: (e) => put(id, e.target.value) }));
const actionField = (id, label, start = "", empty = "Auswählen …") => {
  const chosen = value(id, start);
  const group = (name, items) => el("optgroup", { label: name }, items.map((x) => el("option", { value: x.name, selected: x.name === chosen }, `${x.emoji} ${x.label}`)));
  return el("div", {}, el("label", { htmlFor: id }, label), el("select", { id, onchange: (e) => { put(id, e.target.value); e.target.blur(); } },
    el("option", { value: "", selected: !chosen }, empty), group("Effekte", state.effects), group("Sounds", state.sounds)));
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

function pageExtras() {
  if (sub) return [el("button", { className: "btn small back", onclick: () => openExtra("") }, "← Alle Extras"), el("h1", {}, `${EXTRAS[sub][0]} ${EXTRAS[sub][1]}`), ...SUBPAGES[sub]()];
  return [
    el("h1", {}, "Extras"), el("p", { className: "soft" }, "Klick an, was du einrichten möchtest."),
    rights("Für den Schutz und !so braucht der Bot einmal neue Rechte."),
    el("div", { className: "features" }, Object.entries(EXTRAS).map(([id, [icon, title, text, status]]) => el("button", { className: "feature", id: `extra-${id}`, onclick: () => openExtra(id) },
      el("span", { className: "emoji", "aria-hidden": "true" }, icon), el("b", {}, title), el("span", { className: "soft" }, text), el("span", { className: "status" }, status())))),
    el("div", { className: "card" }, el("h2", {}, "📣 Shoutout"), el("p", {}, "Mods schreiben ", el("code", {}, "!so NAME"), " in den Chat. Der Bot empfiehlt dann diesen Kanal.")),
  ];
}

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
      [["oben-links", "↖ Oben links"], ["oben-rechts", "↗ Oben rechts"], ["unten-links", "↙ Unten links"], ["unten-rechts", "↘ Unten rechts"]].map(([id, label]) =>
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
  points: () => [
    el("p", { className: "soft" }, "Zuschauer lösen Belohnungen ein und der Effekt läuft sofort. Ist der Bot aus, bekommen sie ihre Punkte zurück."),
    !state.points.connected && el("div", { className: "card warn" }, el("h2", {}, "Einmal verbinden"),
      el("p", {}, `Dafür muss sich ${state.channel} einmal bei Twitch anmelden und zustimmen.`), state.points.reason && el("p", { className: "soft" }, state.points.reason),
      el("div", { className: "row below" }, el("button", { className: "btn main", onclick: () => connect("channel") }, "Kanalpunkte verbinden"))),
    state.points.connected && el("div", { className: "card form" }, el("h2", {}, "Neue Belohnung"),
      el("div", { className: "row" }, field("title", "Name bei Twitch", { max: 45, hint: "Konfettiregen" }), field("cost", "Punkte", { type: "number", small: true }, "500")),
      actionField("reward", "Was soll passieren?"),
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
  if (!link.code) return [el("h1", {}, "Einen Moment …"), close];
  return [
    el("h1", {}, `${link.who[0].toUpperCase()}${link.who.slice(1)} verbinden`),
    el("div", { className: "card warn" }, "Wichtig: Im Browser muss ", el("b", {}, link.who), " bei Twitch angemeldet sein. Bist du dort mit einem anderen Konto angemeldet, kopiere den Link und öffne ihn in einem privaten Fenster."),
    el("div", { className: "card" }, el("p", {}, "Prüfe, ob bei Twitch dieser Code steht, und stimme zu:"), el("div", { className: "code" }, link.code),
      el("div", { className: "row" }, el("button", { className: "btn main", onclick: () => window.open(link.url, "_blank", "noopener") }, "Twitch öffnen"),
        el("button", { className: "btn", onclick: () => navigator.clipboard.writeText(link.url).then(() => toast("Link kopiert"), () => toast("Kopieren ging nicht. Öffne stattdessen Twitch.")) }, "Link kopieren"), close),
      el("p", { className: "soft below" }, "Danach geht es hier von allein weiter.")),
  ];
}
