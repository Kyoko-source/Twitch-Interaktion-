"use strict";
// Control program of the Twitch bot. Shown inside the Windows program (tools/bot-program), so it
// is always up to date. Everything from outside goes into the page as text, never as HTML.
const app = document.getElementById("app");
let session = localStorage.getItem("bot.session") || "";
let state = null, page = "start", draft = null, search = "", offline = false;

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (key in node && key !== "list") node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

let toastTimer = 0;
function toast(text) {
  const box = document.getElementById("toast");
  box.textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.textContent = ""; }, 3500);
}

async function call(method, path, body) {
  let response;
  try {
    response = await fetch(`/api/bot/${path}`, {
      method, cache: "no-store", body: body && JSON.stringify(body),
      headers: { "Content-Type": "application/json", ...(session && { Authorization: `Bearer ${session}` }) },
    });
  } catch { throw new Error("Keine Verbindung zum Server. Ist das Internet an?"); }
  const data = await response.json().catch(() => ({}));
  if (response.ok) return data;
  if (response.status === 401 && session) { forget(); throw new Error("Bitte melde dich neu an."); }
  throw new Error(typeof data.detail === "string" ? data.detail : "Das hat nicht geklappt. Bitte nochmal versuchen.");
}

function forget() {
  session = ""; state = null; numbers = null; draft = null; link = null; sub = "";
  localStorage.removeItem("bot.session");
  showLogin();
}

/** Runs an action, takes over the new state and shows problems as a message. */
async function act(method, path, body, done) {
  try {
    const answer = await call(method, path, body);
    if (answer.me) state = answer;
    if (done) toast(done);
    if (session) render();
    return true;
  } catch (error) { toast(error.message); return false; }
}

// ---- Sign-in ----

let attempt = 0;
function showLogin(message = "") {
  attempt += 1;
  app.replaceChildren(el("div", { className: "center" }, el("div", { className: "card" },
    el("div", { className: "logo" }, "🤖"), el("h1", {}, "Fyokos Handlanger"),
    el("p", { className: "soft" }, "Melde dich mit deinem Twitch-Konto an, um den Bot zu steuern."),
    el("p", { className: "error", role: "alert" }, message),
    el("p", {}, el("br")),
    el("button", { className: "btn main", onclick: startLogin }, "Mit Twitch anmelden"))));
}

async function startLogin(event) {
  event.target.disabled = true;
  const mine = attempt;
  try {
    const login = await call("POST", "login");
    if (mine !== attempt) return;
    app.replaceChildren(el("div", { className: "center" }, el("div", { className: "card" },
      el("h1", {}, "Fast geschafft"),
      el("p", { className: "soft" }, "Im Browser öffnet sich Twitch. Prüfe, ob dort dieser Code steht, und bestätige."),
      el("div", { className: "code" }, login.code),
      el("p", { className: "soft" }, "Danach geht es hier von allein weiter."), el("p", {}, el("br")),
      el("div", { className: "row" },
        el("button", { className: "btn grow", onclick: () => window.open(login.url, "_blank", "noopener") }, "Twitch nochmal öffnen"),
        el("button", { className: "btn", onclick: () => showLogin() }, "Abbrechen")))));
    window.open(login.url, "_blank", "noopener");
    while (mine === attempt) {
      await new Promise((resolve) => setTimeout(resolve, login.interval * 1000));
      if (mine !== attempt) return;
      const answer = await call("POST", `login/${login.key}`);
      if (answer.token && mine === attempt) {
        session = answer.token;
        localStorage.setItem("bot.session", session);
        attempt += 1; page = "start";
        await refresh();
      }
    }
  } catch (error) { if (mine === attempt) showLogin(error.message); }
}

// ---- Pages ----

const PAGES = { start: ["🏠", "Start"], stats: ["📊", "Statistik"], help: ["📖", "Alle Befehle"], commands: ["💬", "Eigene Befehle"], effects: ["✨", "Effekte & Sounds"], ads: ["📺", "Werbung"], deck: ["🎛️", "Streamdeck"], extras: ["🧩", "Extras"], settings: ["⚙️", "Einstellungen"] };
const all = () => [...state.effects, ...state.sounds];
const ago = (at) => { const s = state.now - at; return s < 60 ? "gerade eben" : s < 3600 ? `vor ${Math.floor(s / 60)} Min.` : s < 86400 ? `vor ${Math.floor(s / 3600)} Std.` : `vor ${Math.floor(s / 86400)} T.`; };
const toggle = (on, label, onclick) => el("button", { className: "switch", role: "switch", "aria-checked": String(on), "aria-label": label, onclick });
const fire = (name, label) => act("POST", "fire", { name }, `${label} läuft im Stream`);

function render() {
  if (!state) return;
  const active = document.activeElement, focus = active?.id, scroll = app.querySelector("main")?.scrollTop || 0;
  const caret = active?.selectionStart;
  const status = offline ? "Keine Verbindung" : state.connected ? (state.on ? "Bot läuft" : "Bot ist aus") : "Bot nicht verbunden";
  const main = el("main", {}, (link ? pageConnect : { start: pageStart, stats: pageStats, help: pageHelp, commands: pageCommands, effects: pageEffects, ads: pageAds, deck: pageDeck, extras: pageExtras, settings: pageSettings }[page])());
  app.replaceChildren(el("div", { className: "shell" },
    el("nav", { "aria-label": "Bereiche" },
      el("div", { className: "brand" }, el("span", {}, "🤖"), "Fyokos Handlanger"),
      Object.entries(PAGES).map(([id, [icon, label]]) => el("button", { id: `nav-${id}`, ...(id === page && { "aria-current": "page" }), onclick: () => go(id) }, el("span", { "aria-hidden": "true" }, icon), label)),
      el("div", { className: "state" }, el("span", { className: `dot${!offline && state.connected && state.on ? " on" : ""}` }), status)),
    main));
  main.scrollTop = scroll;
  if (focus) {
    const again = document.getElementById(focus);
    again?.focus({ preventScroll: true });
    if (typeof caret === "number" && again?.setSelectionRange) again.setSelectionRange(caret, caret);
  }
}

/** Asks before something unsaved is lost. */
function leave() {
  if (draft && draft.dirty && !confirm("Das ist noch nicht gespeichert. Trotzdem weggehen?")) return false;
  draft = null;
  return true;
}

function go(id) {
  if (!leave()) return;
  page = id; search = ""; sub = ""; link = null; deck.form = null; deck.edit = false;
  if (id === "stats") loadNumbers();
  if (id === "deck") lookAtDeck(true);
  if (id === "ads") lookAtMute();
  render();
  app.querySelector("main").scrollTop = 0;
}

function pageStart() {
  const ok = state.connected && !offline;
  return [
    el("h1", {}, `Hallo ${state.me}!`),
    el("p", { className: "soft" }, `Der Bot arbeitet im Chat von ${state.channel}.`),
    el("div", { className: "card hero" },
      toggle(state.on, "Bot an oder aus", () => act("PATCH", "settings", { on: !state.on }, state.on ? "Bot ist aus" : "Bot ist an")),
      el("div", { className: "grow" },
        el("div", { className: "big" }, !ok ? "Der Bot ist nicht verbunden" : state.on ? "Der Bot ist an" : "Der Bot ist aus"),
        el("p", { className: "soft" }, !ok ? `${state.reason} Er versucht es von allein weiter.` : state.on ? "Zuschauer können Effekte und Sounds auslösen." : "Befehle von Zuschauern werden übergangen.")),
      el("button", { className: "btn danger", onclick: () => act("POST", "fire", { name: "stopp" }, "Alles gestoppt") }, "⏹ Alles stoppen")),
    el("div", { className: "card" }, el("h2", {}, "Zuletzt im Chat ausgelöst"),
      state.recent.length
        ? el("ul", { className: "list" }, state.recent.slice(0, 10).map((r) => el("li", {}, el("code", {}, r.text), el("span", { className: "grow" }, r.name), el("span", { className: "soft" }, ago(r.at)))))
        : el("p", { className: "soft" }, "Noch nichts. Schreib zum Testen !konfetti in den Chat.")),
  ];
}

/** "!konfetti !tuturu GG {name}" -> actions and text, the same way the bot reads it. */
function parse(text) {
  const words = text.split(/\s+/).filter(Boolean), actions = [];
  const plain = (w) => w.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").replace(/[^a-z0-9]/g, "");
  while (words.length && words[0].startsWith("!") && actions.length < 3) {
    const found = all().find((x) => x.name === plain(words[0]));
    if (!found) break;
    actions.push(found.name); words.shift();
  }
  return { actions, text: words.join(" ") };
}

function pageCommands() {
  if (draft) return pageEditor();
  return [
    el("div", { className: "row" }, el("h1", { className: "grow" }, "Eigene Befehle"),
      el("button", { className: "btn main", id: "new", onclick: () => { draft = { old: "", name: "", actions: [], text: "", error: "" }; render(); document.getElementById("name").focus(); } }, "+ Neuer Befehl")),
    el("p", { className: "soft" }, "Ein Befehl kann Effekte starten, Sounds spielen, etwas schreiben, oder alles zusammen."),
    state.commands.length
      ? el("ul", { className: "list" }, state.commands.map((c) => {
        const { actions, text } = parse(c.text);
        return el("li", {},
          el("div", { className: "grow" }, el("code", {}, `!${c.name}`), el("div", { className: "soft" }, [actions.map((a) => all().find((x) => x.name === a).emoji).join(" "), text].filter(Boolean).join(" · "))),
          el("button", { className: "btn small", "aria-label": `!${c.name} ändern`, onclick: () => { draft = { old: c.name, name: c.name, actions, text, error: "" }; render(); } }, "Ändern"),
          el("button", { className: "btn small danger", "aria-label": `!${c.name} löschen`, onclick: () => { if (confirm(`!${c.name} wirklich löschen?`)) act("DELETE", `commands/${c.name}`, undefined, "Gelöscht"); } }, "Löschen"));
      }))
      : el("div", { className: "card" }, el("p", {}, "Noch keine eigenen Befehle. Klick oben auf „Neuer Befehl“.")),
  ];
}

function pageEditor() {
  const d = draft;
  const set = (change, event) => { Object.assign(d, change, { dirty: true, error: "" }); if (!event?.isComposing) render(); };
  const adder = (id, label, items) => el("select", { id, "aria-label": label, disabled: d.actions.length >= 3, onchange: (e) => set({ actions: [...d.actions, e.target.value] }) },
    el("option", { value: "" }, `+ ${label}`), items.map((x) => el("option", { value: x.name }, `${x.emoji} ${x.label}`)));
  const save = async () => {
    const text = [...d.actions.map((a) => `!${a}`), d.text.trim()].filter(Boolean).join(" ");
    try {
      state = await call("POST", "commands", { name: d.name, text, old: d.old });
      draft = null; toast("Gespeichert, gilt ab sofort im Chat"); render();
    } catch (error) { if (draft) { d.error = error.message; render(); } }
  };
  const bot = state.bot || "Bot";
  return [
    el("h1", {}, d.old ? `!${d.old} ändern` : "Neuer Befehl"),
    el("div", { className: "card" },
      el("label", { htmlFor: "name" }, "1. Wie heißt der Befehl?"),
      el("div", { className: "name" }, el("b", {}, "!"), el("input", { id: "name", type: "text", maxLength: 30, value: d.name, placeholder: "sieg", autocomplete: "off", oninput: (e) => set({ name: e.target.value.replace(/^!+|\s/g, "") }, e) })),
      el("label", {}, "2. Was soll im Stream passieren? (höchstens 3)"),
      el("div", { className: "chips" },
        d.actions.map((a, i) => { const x = all().find((y) => y.name === a); return el("span", { className: "chip" }, `${x.emoji} ${x.label}`, el("button", { "aria-label": `${x.label} entfernen`, onclick: () => set({ actions: d.actions.filter((_, n) => n !== i) }) }, "×")); }),
        adder("add-effect", "Effekt", state.effects), adder("add-sound", "Sound", state.sounds)),
      el("label", { htmlFor: "text" }, "3. Was soll der Bot schreiben?"),
      el("textarea", { id: "text", maxLength: 400, value: d.text, placeholder: "GG {name}!", oninput: (e) => set({ text: e.target.value }, e) }),
      el("div", { className: "row" }, el("button", { className: "btn small", onclick: () => set({ text: `${d.text}${d.text && !d.text.endsWith(" ") ? " " : ""}{name}` }) }, "Name des Zuschauers einfügen")),
      el("div", { className: "chat", "aria-label": "Vorschau im Chat" },
        el("div", {}, el("b", {}, "Mia: "), `!${d.name || "…"}`),
        d.actions.length > 0 && el("div", { className: "soft" }, `Im Stream: ${d.actions.map((a) => { const x = all().find((y) => y.name === a); return `${x.emoji} ${x.label}`; }).join(", ")}`),
        d.text.trim() && el("div", {}, el("b", { className: "bot" }, `${bot}: `), d.text.replaceAll("{name}", "Mia"))),
      el("p", { className: "error", role: "alert" }, d.error)),
    el("div", { className: "row" },
      el("button", { className: "btn main", id: "save", onclick: save, disabled: !d.name || !(d.actions.length || d.text.trim()) }, "Speichern"),
      el("button", { className: "btn", onclick: () => { draft = null; render(); } }, "Abbrechen")),
  ];
}

const PAUSES = [[0, "keine"], [60, "1 Minute"], [120, "2 Minuten"], [300, "5 Minuten"], [600, "10 Minuten"], [1800, "30 Minuten"]];

function effectWays() {
  const { chat, points, problem, shown } = state.fx, on = all().filter((x) => !state.off.includes(x.name)).length;
  const save = (change) => act("PUT", "fx", { chat, points, ...change }, "Gespeichert");
  const info = !points ? "Für jeden eingeschalteten Effekt und Sound erscheint bei Twitch eine eigene Belohnung."
    : !state.points.connected ? "Die Kanalpunkte sind nicht verbunden. Das geht unter Extras → Kanalpunkte."
      : problem || (shown === on ? `${on === 1 ? "1 Belohnung ist" : `${on} Belohnungen sind`} bei Twitch sichtbar.` : `Twitch wird gerade angepasst: ${shown} von ${on} …`);
  return el("div", { className: `card${points && (problem || !state.points.connected) ? " warn" : ""}` }, el("h2", {}, "Wie lösen Zuschauer das aus?"),
    el("div", { className: "row" }, toggle(points, "Mit Kanalpunkten", () => save({ points: !points })), el("div", { className: "grow" }, el("b", {}, "Mit Kanalpunkten, je 1 Punkt"), el("div", { className: "soft" }, info))),
    el("div", { className: "row below" }, toggle(chat, "Mit Befehl im Chat", () => save({ chat: !chat })), el("div", { className: "grow" }, el("b", {}, "Mit Befehl im Chat"), el("div", { className: "soft" }, "Zum Beispiel !konfetti. Mods dürfen das immer."))));
}

function pageEffects() {
  const head = (title, kind) => el("div", { className: "row head" }, el("h2", { className: "grow flat" }, title),
    el("button", { className: "btn small", "aria-label": `${title}: alle an`, onclick: () => act("POST", "switch-all", { kind, on: true }) }, "Alle an"),
    el("button", { className: "btn small", "aria-label": `${title}: alle aus`, onclick: () => act("POST", "switch-all", { kind, on: false }) }, "Alle aus"));
  const query = search.trim().toLowerCase();
  const tiles = (items) => {
    const found = items.filter((x) => x.label.toLowerCase().includes(query) || x.name.includes(query));
    return found.length ? el("div", { className: "tiles" }, found.map((x) => {
      const on = !state.off.includes(x.name);
      const pause = state.fx.cooldowns[x.name] ?? 60;
      return el("div", { className: `tile${on ? "" : " off"}` }, el("span", { className: "emoji" }, x.emoji), el("span", { className: "grow" }, state.fx.chat ? `!${x.name}` : x.label),
        el("button", { className: "play", title: "Jetzt im Stream abspielen", "aria-label": `${x.label} jetzt im Stream abspielen`, onclick: () => fire(x.name, x.label) }, "▶"),
        toggle(on, `${x.label} im Chat erlauben`, () => act("POST", "switch", { name: x.name, on: !on })),
        on && state.fx.points && el("label", { className: "pause" }, "⏱ Pause", el("select", { id: `pause-${x.name}`, "aria-label": `Pause für ${x.label}`, onchange: (e) => { const seconds = Number(e.target.value); e.target.blur(); act("POST", "cooldown", { name: x.name, seconds }, "Gespeichert"); } },
          PAUSES.map(([seconds, label]) => el("option", { value: seconds, selected: seconds === pause }, label)))));
    })) : el("p", { className: "soft" }, "Nichts gefunden.");
  };
  return [
    el("h1", {}, "Effekte & Sounds"),
    el("p", { className: "soft" }, "Der Schalter bestimmt, was Zuschauer auslösen dürfen. ▶ spielt es sofort im Stream ab."),
    effectWays(),
    el("input", { id: "search", type: "search", value: search, placeholder: "Suchen …", "aria-label": "Suchen", oninput: (e) => { search = e.target.value; render(); } }),
    el("p", {}, el("br")),
    el("div", { className: "card" }, head("Effekte", "effects"), tiles(state.effects)),
    el("div", { className: "card" }, head("Sounds", "sounds"), tiles(state.sounds)),
  ];
}

function pageSettings() {
  const choice = (on, label, hint, body) => el("button", { className: "choice", "aria-pressed": String(on), onclick: () => act("PATCH", "settings", body, "Gespeichert") }, label, el("small", {}, hint));
  const times = [[0, "Keine", "sofort wieder"], [30, "30 Sek.", "viel los"], [60, "1 Minute", "empfohlen"], [300, "5 Minuten", "ruhig"], [900, "15 Minuten", "selten"]];
  if (!times.some(([s]) => s === state.pause)) times.push([state.pause, `${state.pause} Sek.`, "eigener Wert"]);
  return [
    el("h1", {}, "Einstellungen"),
    el("p", { className: "soft" }, "Gilt sofort, ohne Neustart."),
    el("div", { className: "card" }, el("h2", {}, "Wer darf Effekte und Sounds auslösen?"), el("div", { className: "choices" },
      choice(state.who === "alle", "Alle", "jeder im Chat", { who: "alle" }), choice(state.who === "follower", "Follower", "dazu Subs, VIPs, Mods", { who: "follower" }), choice(state.who === "subs", "Subs", "dazu VIPs und Mods", { who: "subs" }),
      choice(state.who === "vips", "VIPs", "dazu Mods", { who: "vips" }), choice(state.who === "mods", "Mods", "nur Mods", { who: "mods" }))),
    el("div", { className: "card" }, el("h2", {}, "Wie lange muss jeder danach warten?"), el("div", { className: "choices" },
      times.map(([seconds, label, hint]) => choice(state.pause === seconds, label, hint, { pause: seconds }))),
    el("p", {}, el("br")), el("p", { className: "soft" }, "Zwischen zwei Effekten liegen immer mindestens 10 Sekunden. Für Mods gilt keine Wartezeit.")),
    sizeCard(),
    el("div", { className: "card row" }, el("div", { className: "grow" }, el("h2", {}, "Bot-Konto"), el("p", { className: "soft" }, `${state.bot || "Noch keins"} schreibt im Chat. Der Name im Chat ist immer der Name dieses Twitch-Kontos.`)),
      el("button", { className: "btn", onclick: () => connect("bot") }, "Neu verbinden"),
      el("button", { className: "btn", onclick: () => connect("new-bot") }, "Anderes Konto nehmen")),
    el("div", { className: "card row" }, el("div", { className: "grow" }, el("h2", {}, "Anmeldung"), el("p", { className: "soft" }, `Angemeldet als ${state.me}`)),
      el("button", { className: "btn", onclick: async () => { try { await call("POST", "logout"); } catch { /* signed out here anyway */ } if (session) forget(); } }, "Abmelden")),
  ];
}

// ---- Keeping up to date ----

async function refresh() {
  if (!session) return;
  // On the settings page only what is shown there counts, or a busy chat would reload the preview all the time.
  const shown = () => JSON.stringify([{ ...state, now: 0, ...((page === "settings" || page === "help") && { recent: 0, goal: 0, raffle: 0, party: 0, counters: 0, quotes: 0 }) }, offline]);
  const before = shown();
  try { state = await call("GET", "state"); offline = false; }
  catch (error) {
    if (!session) { showLogin(error.message); return; }
    if (!state) {
      app.replaceChildren(el("div", { className: "center" }, el("div", { className: "card" }, el("div", { className: "logo" }, "🔌"), el("h1", {}, "Keine Verbindung"), el("p", { className: "soft" }, `${error.message} Ich versuche es gleich nochmal.`))));
      return;
    }
    offline = true;
  }
  // Never pull an open dropdown or a half-typed command away.
  if (draft || document.activeElement?.tagName === "SELECT" || document.activeElement?.type === "range") return;
  if (!app.querySelector(".shell") || page === "start" || before !== shown()) render();
}

if (session) refresh(); else showLogin();
setInterval(() => { if (!document.hidden) refresh(); }, 5000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });

// The program may stay open for days: load a new version by itself, but never while someone is busy.
const FILES = ["bot.js", "extras.js", "stats.js", "sizes.js", "deck.js", "deckbot.js", "deckmix.js", "remote.js", "ads.js", "breaks.js", "discord.js", "help.js", "bot.css"];
let loaded = "";
async function checkVersion() {
  try {
    const now = (await Promise.all(FILES.map(async (file) => {
      const response = await fetch(file, { cache: "no-store" });
      if (!response.ok) throw new Error("offline");
      return response.text();
    }))).join();
    if (!loaded) loaded = now;
    else if (now !== loaded && session && !draft && !link && !["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement?.tagName)) location.reload();
  } catch { /* server restarting */ }
}
checkVersion();
setInterval(checkVersion, 120000);
