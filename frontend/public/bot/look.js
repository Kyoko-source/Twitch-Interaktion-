"use strict";
// The looks of the whole program: colour themes, one colour per group, Rüdiger, the start page and the quick search (Strg+K).
// Uses el, act, state, page, go, leave, render, toggle, toast, ago from bot.js, EXTRAS, GROUPS, openExtra from extras.js, botActions, pressBot from deckbot.js.

// ---- Themes and group colours ----

const THEMES = { lila: ["💜", "Lila"], pink: ["🌸", "Marelle-Pink"], hof: ["🐔", "Hühnerhof"], halloween: ["🎃", "Halloween"] };
let theme = localStorage.getItem("bot.theme");
function wear(id) {
  theme = THEMES[id] ? id : "lila";
  document.documentElement.dataset.theme = theme;
  localStorage.setItem("bot.theme", theme);
}
wear(theme);
const themeCard = () => el("div", { className: "card" }, el("h2", {}, "Farben"), el("div", { className: "choices" }, Object.entries(THEMES).map(([id, [icon, label]]) =>
  el("button", { className: "choice", id: `theme-${id}`, "aria-pressed": String(theme === id), onclick: () => { wear(id); render(); } }, `${icon} ${label}`, el("span", { className: "swatch", "data-theme": id }, el("i"), el("i"), el("i"))))),
  el("p", { className: "soft below" }, "Das gilt nur für das Programm auf diesem PC, nicht für den Stream."));

/** 1 shows, 2 chickens, 3 chat, 4 wishes, 5 breaks: the same colour wherever it turns up. */
const toneOf = (extra) => GROUPS.findIndex(([, ids]) => ids.includes(extra)) + 1;
const DECK_TONES = { "Hühner": 2, "Chaos": 1, "Effekte": 1, "Sounds": 4, "An und aus": 5, "Praktisch": 5, "Werbung": 5, "bot:party": 1, "bot:flock": 2, "bot:night": 2 };
const DECK_COLORS = ["", "orange", "gelb", "blau", "pink", "gruen"];   // the same five among the colours of the deck
const HELP_TONES = [["Effekte", 1], ["Musik", 4], ["Hühner", 2], ["Hüte", 2], ["Mitmachen", 2], ["Eigene", 3], ["Pause", 5], ["Für Mods", 3], ["Sounds", 4]];
const helpTone = (title) => HELP_TONES.find(([word]) => title.includes(word))?.[1] || 3;

// ---- Switches right in the list of extras ----

const only = (from, ...keys) => Object.fromEntries(keys.map((key) => [key, from[key]]));
const SWITCHES = {
  escalation: (e) => only(e, "full", "sub", "cool", "side", "always", "volume"), raid: (r) => only(r, "volume"), marelle: (m) => only(m, "pause", "x", "y", "size"), of: (o) => only(o, "pause", "timeout"),
  flock: ({ night, birds, canTimeout, problem, ...rules }) => rules, hats: (h) => only(h, "message", "bits", "sub", "secret", "minutes"), combo: (c) => only(c, "start"), goal: (g) => only(g, "target", "label", "action", "place"),
  birthdays: () => ({}), welcome: (w) => only(w, "text", "action"), quiet: (q) => only(q, "minutes", "polls", "builtin"), recap: () => ({}), songs: (s) => only(s, "who", "pause"), tts: (t) => ({ ...t }), video: (v) => ({ ...v }),
};
function quickSwitch(id) {
  if (!SWITCHES[id] || (id === "songs" && !state.songs.connected)) return null;
  const now = state[id], name = EXTRAS[id][1];
  return toggle(now.on, `${name} an oder aus`, () => act("PUT", id, { ...SWITCHES[id](state[id]), on: !now.on }, `${name}: ${now.on ? "aus" : "an"}`));
}

// ---- Rüdiger ----

const showNow = () => (state.giant.busy ? ["giant", "🌀", "Riesen-Marelle"] : state.marelle.busy ? ["marelle", "🔴", "Das ist Marelle"] : state.of.busy ? ["of", "🚔", "Der SEK-Film"] : state.raid.busy ? ["raid", "🚨", "Raid-Show"]
  : state.escalation.busy ? ["escalation", "🌋", `Eskalation Stufe ${state.escalation.level}`] : state.chaos.now ? ["chaos", ...(CHAOS.find(([what]) => what === state.chaos.now)?.slice(1, 3) || ["🌪️", "Chaos"])] : null);

function mood() {
  if (!state || offline || !state.connected) return ["sleeps", "Zzz … ich habe keine Verbindung."];
  if (!state.on) return ["sleeps", "Zzz … weck mich, wenn es losgeht."];
  if (state.escalation.on && state.escalation.level >= 10) return ["panics", "STUFE 10! WIR WERDEN ALLE GERUPFT!"];
  if (state.party.left > 0) return ["dances", "Paaarty! Schau dir diese Füße an!"];
  const show = showNow();
  if (show) return ["stares", `Uiuiui, gerade läuft: ${show[2]}!`];
  if (state.flock.night) return ["sleeps", "Die Hühner sind im Bett. Ich auch gleich."];
  return ["awake", state.recent.length && state.now - state.recent[0].at < 60 ? `${state.recent[0].name} hat gerade was gedrückt.` : "Alles ruhig im Stall. Der Bot ist an."];
}
/** The page is drawn again all the time: his moves go on where they were. */
const rudi = (how) => el("span", { className: `rudi ${how}`, "aria-hidden": "true", style: `--since: -${(performance.now() / 1000 % 60).toFixed(2)}s` });
const brand = () => { const [how, words] = mood(); return el("button", { className: "brand", id: "rudi", title: "Rüdiger Rührei", onclick: () => toast(`Rüdiger: ${words}`) }, rudi(how), el("span", {}, "Fyokos Handlanger")); };

// ---- Start page ----

const MOST_FAVORITES = 8;
let favorites = ["bot:party", "bot:chaos:button", "bot:giant", "bot:flock:zilla", "bot:chaos:zombies", "bot:cinema", "bot:credits", "bot:flock:bus"], sorting = false;
try { const saved = JSON.parse(localStorage.getItem("bot.favorites")); if (Array.isArray(saved)) favorites = saved; } catch { /* broken: the usual ones */ }
const keepFavorites = (list) => { favorites = list; localStorage.setItem("bot.favorites", JSON.stringify(list)); render(); };

function liveTiles() {
  const s = state, e = s.escalation, show = showNow(), tile = (id, icon, name, text, on, part) => el("button", { className: `live tone${toneOf(id) || 5}${on ? " on" : ""}`, onclick: () => { go(id === "ads" ? "ads" : "extras"); if (page === "extras") openExtra(id); } },
    el("span", { className: "emoji", "aria-hidden": "true" }, icon), el("span", { className: "grow" }, el("span", { className: "soft" }, name), el("b", {}, text), part !== undefined && el("span", { className: "bar" }, el("i", { style: `width: ${Math.round(Math.min(1, Math.max(0, part)) * 100)}%` }))));
  return [
    show ? tile(show[0], show[1], "Show", show[2], true) : tile("chaos", "🎬", "Show", "Gerade keine", false),
    tile("escalation", "🌋", "Eskalation", !e.on ? "Aus" : `Stufe ${e.level} von 10`, e.on, e.on ? (e.level >= 10 ? 1 : e.part) : undefined),
    tile("flock", "🐔", "Hühner", !s.flock.on ? "Aus" : s.flock.night ? "Schlafen" : `${s.flock.birds || 0} im Stream`, s.flock.on),
    s.party.left > 0 && tile("party", "🪩", "Party", `Noch ${s.party.left} Sekunden`, true),
    s.goal.on && tile("goal", "🎯", "Gemeinsames Ziel", `${s.goal.n} von ${s.goal.target}`, true, s.goal.n / s.goal.target),
    s.raffle.open && tile("raffle", "🎟️", "Verlosung", `${s.raffle.names.length} machen mit`, true),
    s.clock.run && tile("clock", "⏱️", "Timer", s.clock.run.zero === null ? "Angehalten" : "Läuft", true),
    s.cinema.run && tile("cinema", "🍿", "Clip-Kino", "Läuft", true),
    s.ad && tile("ads", "📺", "Werbung", s.ad.label, true),
  ];
}

function quickButtons() {
  const found = new Map(everyAction().map((x) => [x.id, x])), mine = favorites.filter((id) => found.has(id));
  const add = () => openFinder((x) => { if (!mine.includes(x.id)) keepFavorites([...mine, x.id]); });
  return el("div", { className: "card" }, el("div", { className: "row head" }, el("h2", { className: "grow flat" }, "Schnellstart"), el("button", { className: "btn small", id: "fav-edit", onclick: () => { sorting = !sorting; render(); } }, sorting ? "Fertig" : "✏️ Ändern")),
    sorting && el("p", { className: "soft gap" }, `Klick auf einen Knopf nimmt ihn weg. Höchstens ${MOST_FAVORITES}.`),
    el("div", { className: "quick" }, mine.map((id) => { const x = found.get(id); return el("button", { className: `fav tone${x.tone}${x.on ? " on" : ""}`, id: `fav-${id}`, ...(x.on !== undefined && !sorting && { "aria-pressed": String(x.on) }), "aria-label": sorting ? `${x.label} wegnehmen` : x.label,
      onclick: async () => { if (sorting) keepFavorites(mine.filter((one) => one !== id)); else { await pressBot(id); if (session) render(); } } },
      el("span", { className: "emoji", "aria-hidden": "true" }, sorting ? "✕" : x.emoji), el("b", {}, x.label), x.on && !sorting && el("small", {}, "● Läuft")); }),
    (sorting || !mine.length) && mine.length < MOST_FAVORITES && el("button", { className: "fav add", id: "fav-add", onclick: add }, el("span", { className: "emoji", "aria-hidden": "true" }, "＋"), el("b", {}, "Knopf dazu"))));
}

function pageStart() {
  const ok = state.connected && !offline, [how, words] = mood();
  return [
    el("h1", {}, `Hallo ${state.me}!`),
    el("p", { className: "soft" }, `Der Bot arbeitet im Chat von ${state.channel}.`),
    el("div", { className: "card hero" }, rudi(`${how} large`),
      el("div", { className: "grow" }, el("div", { className: "says" }, words),
        el("div", { className: "row" }, toggle(state.on, "Bot an oder aus", () => act("PATCH", "settings", { on: !state.on }, state.on ? "Bot ist aus" : "Bot ist an")),
          el("div", { className: "grow" }, el("div", { className: "big" }, !ok ? "Der Bot ist nicht verbunden" : state.on ? "Der Bot ist an" : "Der Bot ist aus"),
            el("p", { className: "soft" }, !ok ? `${state.reason} Er versucht es von allein weiter.` : state.on ? "Zuschauer können Effekte und Sounds auslösen." : "Befehle von Zuschauern werden übergangen.")))),
      el("button", { className: "stopall", onclick: () => act("POST", "fire", { name: "stopp" }, "Alles gestoppt") }, el("span", { "aria-hidden": "true" }, "⏹"), " Alles stoppen")),
    el("div", { className: "board" },
      el("div", {}, el("div", { className: "card" }, el("h2", {}, "Gerade im Stream"), el("div", { className: "lives" }, liveTiles().filter(Boolean))), quickButtons()),
      el("div", { className: "card" }, el("h2", {}, "Zuletzt im Chat ausgelöst"),
        state.recent.length
          ? el("ul", { className: "list" }, state.recent.slice(0, 10).map((r) => el("li", {}, el("code", {}, r.text), el("span", { className: "grow" }, r.name), el("span", { className: "soft" }, ago(r.at)))))
          : el("p", { className: "soft" }, "Noch nichts. Schreib zum Testen !konfetti in den Chat."))),
  ];
}

// ---- Quick search: Strg+K, from every page ----

const finder = { box: null, at: 0, list: [], pick: null, back: "" };

/** Everything there is: [{ icon, label, hint, tone, starts, words, run }] */
function everything() {
  const visit = (then) => () => { if (leave()) then(); };
  return [
    ...Object.entries(PAGES).map(([id, [icon, label]]) => ({ icon, label, hint: "Seite", run: visit(() => go(id)) })),
    ...GROUPS.flatMap(([title, ids], n) => ids.map((id) => ({ icon: EXTRAS[id][0], label: EXTRAS[id][1], hint: `Einstellen · ${title.replace(/^\S+ /, "")}`, tone: n + 1, words: `${EXTRAS[id][2]} ${MORE[id] || ""}`, run: visit(() => { go("extras"); openExtra(id); }) }))),
    ...actions(),
    ...commandList().flatMap(([title, rows]) => rows.map(([command, text]) => ({ icon: "💬", label: command, hint: "Befehl nachlesen", tone: helpTone(title), words: text, run: visit(() => { go("help"); search = command; render(); }) }))),
    ...Object.entries(THEMES).map(([id, [icon, label]]) => ({ icon, label: `Farben: ${label}`, hint: "Aussehen", words: "design thema theme", run: () => { wear(id); render(); } })),
  ];
}
const actions = () => everyAction().map((x) => ({ id: x.id, icon: x.emoji, label: x.on ? `${x.label} beenden` : x.label, hint: x.on ? "■ Beendet es" : "▶ Startet sofort", tone: x.tone, starts: true, words: "starten stream", run: async () => { await pressBot(x.id); if (session) render(); } }));

function drawFinder() {
  const words = finder.box.querySelector("input").value.trim().toLowerCase().split(/\s+/).filter(Boolean), first = words.join(" ");
  const rank = (x) => { const label = x.label.toLowerCase().replace(/^!/, ""), all = `${label} ${x.hint} ${x.words || ""}`.toLowerCase(); return !words.every((w) => all.includes(w.replace(/^!/, "") || w)) ? 9 : label === first ? 0 : label.startsWith(first) ? 1 : words.every((w) => label.includes(w)) ? 2 : 3; };
  finder.list = (finder.pick ? actions() : everything()).map((x) => [rank(x), x]).filter(([n]) => n < 9).sort((a, b) => a[0] - b[0]).slice(0, 50).map(([, x]) => x);
  finder.at = Math.max(0, Math.min(finder.at, finder.list.length - 1));
  finder.box.querySelector("ul").replaceChildren(...(finder.list.length ? finder.list.map((x, i) => el("li", { id: `found-${i}`, role: "option", "aria-selected": String(i === finder.at), className: `tone${x.tone || 0}`, onclick: () => pickFound(i), onpointermove: () => { if (finder.at !== i) { finder.at = i; markFound(); } } },
    el("span", { className: "emoji", "aria-hidden": "true" }, x.icon), el("b", { className: "grow" }, x.label), el("span", { className: `hint${x.starts && !finder.pick ? " starts" : ""}` }, finder.pick ? "Dazunehmen" : x.hint))) : [el("li", { className: "soft" }, "Dazu gibt es nichts. Probier ein anderes Wort.")]));
  markFound();
}
function markFound() {
  finder.box.querySelectorAll("[role=option]").forEach((li, i) => { li.setAttribute("aria-selected", String(i === finder.at)); if (i === finder.at) li.scrollIntoView({ block: "nearest" }); });
  finder.box.querySelector("input").setAttribute("aria-activedescendant", finder.list.length ? `found-${finder.at}` : "");
}
function pickFound(i) { const x = finder.list[i], { pick } = finder; if (!x) return; closeFinder(); if (pick) pick(x); else x.run(); }
function closeFinder() { finder.box?.remove(); finder.box = null; document.getElementById(finder.back)?.focus({ preventScroll: true }); }

/** pick: gets the chosen button for the start page instead of running it. */
function openFinder(pick = null) {
  if (finder.box || !state || !session || link) return;
  Object.assign(finder, { at: 0, pick, back: document.activeElement?.id || "" });
  const typed = (e) => {
    if (e.key === "Escape") closeFinder();
    else if (e.key === "Enter") { if (e.repeat || e.isComposing) return; pickFound(finder.at); }
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") { const n = finder.list.length || 1; finder.at = (finder.at + (e.key === "ArrowDown" ? 1 : n - 1)) % n; markFound(); }
    else if (e.key !== "Tab") return;
    e.preventDefault();
  };
  finder.box = el("div", { className: "finder", onclick: (e) => { if (e.target === finder.box) closeFinder(); } }, el("div", { role: "dialog", "aria-modal": "true", "aria-label": "Schnellsuche" },
    el("input", { type: "search", id: "finder", role: "combobox", "aria-expanded": "true", "aria-controls": "found", "aria-label": "Schnellsuche", autocomplete: "off", placeholder: pick ? "Welcher Knopf soll dazu?" : "Befehl, Show, Sound oder Einstellung …", oninput: () => { finder.at = 0; drawFinder(); }, onkeydown: typed }),
    el("ul", { id: "found", role: "listbox", "aria-label": "Gefunden" }), el("p", { className: "soft" }, "↑ ↓ auswählen · Enter öffnet oder startet · Esc schließt")));
  document.body.append(finder.box);
  drawFinder();
  finder.box.querySelector("input").focus();
}
document.addEventListener("keydown", (e) => { if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") { e.preventDefault(); if (finder.box) closeFinder(); else openFinder(); } });
