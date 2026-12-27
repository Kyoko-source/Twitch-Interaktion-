"use strict";
// Things the bot can do as buttons on the Streamdeck: party, chicken scenes, effects, sounds, adverts ...
// Which ones are on the deck is kept on this PC, like the colours. Uses deck, paint, colorPick from deck.js and el, call, state from bot.js.
const MOST_BOT = 60;
try { deck.bot = JSON.parse(localStorage.getItem("bot.deck.bot")) || []; } catch { deck.bot = []; }
const keepBot = () => localStorage.setItem("bot.deck.bot", JSON.stringify(deck.bot));

/** [title, [{ id, emoji, label, on (only what can be ended again), run: [method, path, body, message] }, ...]] as it is right now */
function botActions() {
  const s = state, f = s.flock, { night, birds, canTimeout, problem, ...rules } = f;
  const plays = (x) => ({ id: `bot:fx:${x.name}`, emoji: x.emoji, label: x.label, run: ["POST", "fire", { name: x.name }, `${x.label} läuft im Stream`] });
  const flip = (id, emoji, label, on, path, start, stop) => ({ id: `bot:${id}`, emoji, label, on: Boolean(on), run: ["POST", path, ...(on ? stop : start)] });
  return [
    ["An und aus", [
      flip("party", "🪩", "Party", s.party.left > 0, "party", [{ on: true }, "PARTY! 🎉"], [{ on: false }, "Party vorbei"]),
      flip("night", "🌙", "Gute Nacht", night, "flock/night", [{ on: true }, "Gute Nacht!"], [{ on: false }, "Guten Morgen!"]),
      flip("cinema", "🍿", "Clip-Kino", s.cinema.run, "cinema", [{ do: "start" }, "Das Kino startet im Stream"], [{ do: "stop" }, "Kino beendet"]),
      flip("clock", "⏱️", "Timer", s.clock.run, "clock", [{ do: "start" }, "Der Timer läuft im Stream"], [{ do: "stop" }, "Timer beendet"]),
      { id: "bot:flock", emoji: "🐔", label: "Hühner", on: f.on, run: ["PUT", "flock", { ...rules, on: !f.on }, f.on ? "Die Hühner sind weg" : "Die Hühner sind da"] },
      { id: "bot:bot", emoji: "🤖", label: "Bot", on: s.on, run: ["PATCH", "settings", { on: !s.on }, s.on ? "Bot ist aus" : "Bot ist an"] }]],
    ["Praktisch", [
      { id: "bot:stop", emoji: "🛑", label: "Alles stoppen", run: ["POST", "fire", { name: "stopp" }, "Alles gestoppt"] },
      { id: "bot:credits", emoji: "🎞️", label: "Abspann", run: ["POST", "credits", { on: true }, "Der Abspann läuft im Stream"] },
      { id: "bot:credits-stop", emoji: "⏹️", label: "Abspann beenden", run: ["POST", "credits", { on: false }, "Abspann beendet"] },
      { id: "bot:cinema-next", emoji: "⏭️", label: "Nächster Clip", run: ["POST", "cinema", { do: "next" }, "Der nächste Clip kommt"] },
      { id: "bot:clock-pause", emoji: "⏯️", label: "Timer anhalten", run: s.clock.run?.zero === null ? ["POST", "clock", { do: "resume" }, "Der Timer läuft weiter"] : ["POST", "clock", { do: "pause" }, "Timer angehalten"] },
      { id: "bot:raffle-draw", emoji: "🎁", label: "Gewinner ziehen", run: ["POST", "raffle", { do: "draw" }, "Der Gewinner wird gezogen"] },
      ...s.counters.map((c) => ({ id: `bot:count:${c.name}`, emoji: c.emoji, label: `${c.label} +1`, run: ["PATCH", `counters/${c.name}`, { add: 1 }, `${c.label}: +1`] }))]],
    ["Hühner", SCENES.map(([what, emoji, label, done]) => ({ id: `bot:flock:${what}`, emoji, label, run: ["POST", "flock/test", { what }, done] }))],
    ["Chaos", [{ id: "bot:giant", emoji: "🌀", label: "Riesen-Marelle", run: ["POST", "giant", undefined, "Gleich wird Marelle riesig"] },
      { id: "bot:marelle", emoji: "🔴", label: "Das ist Marelle", run: ["POST", "marelle/test", undefined, "Rüdiger ist unterwegs"] },
      { id: "bot:of", emoji: "🚔", label: "SEK-Film", run: ["POST", "of/test", undefined, "Das SEK rückt aus"] },
      ...CHAOS.map(([what, emoji, label, done]) => ({ id: `bot:chaos:${what}`, emoji, label, run: ["POST", "chaos", { what }, done] }))]],
    ["Werbung", s.ads.map((ad) => flip(`ad:${ad.id}`, "📺", ad.label, s.ad?.label === ad.label, "ad", [{ video: ad.id }, `${ad.label} startet im Stream`], [{ video: "" }, "Werbung beendet"]))],
    ["Effekte", s.effects.map(plays)],
    ["Sounds", s.sounds.map(plays)],
  ];
}

const everyAction = () => botActions().flatMap(([title, list]) => list.map((x) => ({ ...x, tone: DECK_TONES[x.id] || DECK_TONES[title] })));
const botAction = (id) => everyAction().find((x) => x.id === id);

/** What is on the deck; a sound that was deleted simply disappears. */
function botButtons() {
  if (!state || !deck.bot.length) return [];
  const found = new Map(everyAction().map((x) => [x.id, x]));
  return deck.bot.filter((b) => found.has(b.id)).map((b) => { const x = found.get(b.id); return { id: b.id, name: b.name || x.label, emoji: x.emoji, on: x.on, color: deck.colors[b.id] || DECK_COLORS[x.tone] }; });
}

/** Also for presses on the tablet, which then shows the message too. */
function tellBoth(text) { toast(text); remote.note = text; remote.noted += 1; }

const botPressed = {};
async function pressBot(id) {
  if (Date.now() - (botPressed[id] || 0) < 700) return;   // a double click would start and end the party at once
  botPressed[id] = Date.now();
  try {
    if (botAction(id)?.on !== undefined) state = await call("GET", "state");   // may have ended by itself meanwhile
    const action = botAction(id);
    if (!action) throw new Error("Das gibt es nicht mehr.");
    const [method, path, body, done] = action.run, answer = await call(method, path, body);
    if (answer.me) state = answer;
    tellBoth(done);
  } catch (error) { tellBoth(error.message); }
  drawDeck();
}

function botTiles() {
  const open = (id) => { deck.form = { bot: id, name: deck.bot.find((x) => x.id === id).name }; render(); };
  return botButtons().map((b) => el("button", { id: `own-${b.id}`, className: `scene c-${b.color}${deck.edit ? " edit" : ""}`, ...(b.on !== undefined && { "aria-pressed": String(b.on) }), onclick: () => (deck.edit ? open(b.id) : pressBot(b.id)) },
    el("span", { className: "sign", "aria-hidden": "true" }, b.emoji), el("span", {}, b.name), deck.edit ? el("small", {}, "✏️ Ändern") : b.on && el("small", {}, "● Aktiv")));
}

/** The list of everything; one click puts it on the deck or takes it off again. */
function botPicker() {
  const { form } = deck, word = form.search.trim().toLowerCase(), has = (id) => deck.bot.some((b) => b.id === id);
  const choose = ({ id }) => {
    if (has(id)) { deck.bot = deck.bot.filter((b) => b.id !== id); paint(id, ""); }
    else if (botButtons().length >= MOST_BOT) { toast(`Mehr als ${MOST_BOT} Knöpfe gehen nicht.`); return; }
    else deck.bot.push({ id, name: "" });
    keepBot();
    render();
  };
  const groups = botActions().map(([title, list]) => [title, list.filter((x) => `${x.label} ${title}`.toLowerCase().includes(word))]).filter(([, list]) => list.length);
  return el("div", { className: "card" }, el("h2", {}, "Was soll aufs Deck?"), el("p", { className: "soft" }, "Klick alles an, was du als Knopf haben willst. Nochmal klicken nimmt es wieder weg."),
    el("input", { id: "deck-search", type: "search", value: form.search, placeholder: "Suchen, z. B. Party", "aria-label": "Suchen", autocomplete: "off", oninput: (e) => { form.search = e.target.value; render(); } }),
    groups.flatMap(([title, list]) => [el("h3", { className: `group tone${DECK_TONES[title]}` }, title),
      el("div", { className: "choices" }, list.map((x) => el("button", { className: "choice", "aria-pressed": String(has(x.id)), onclick: () => choose(x) }, `${has(x.id) ? "✓ " : ""}${x.emoji} ${x.label}`)))]),
    !groups.length && el("p", { className: "soft below" }, "Dazu finde ich nichts."),
    el("div", { className: "row stay" }, el("button", { className: "btn main", id: "deck-done", onclick: closeForm }, "Fertig")));
}

function botForm() {
  const { form } = deck, action = botAction(form.bot), at = deck.bot.findIndex((b) => b.id === form.bot);
  const move = (by) => { const [one] = deck.bot.splice(at, 1); deck.bot.splice(at + by, 0, one); keepBot(); render(); toast(by < 0 ? "Eins nach vorne" : "Eins nach hinten"); };
  const save = () => { deck.bot[at].name = form.name.trim(); keepBot(); closeForm(); };
  return el("div", { className: "card" }, el("h2", {}, action ? `${action.emoji} ${action.label}` : "Knopf"),
    el("label", { htmlFor: "deck-name" }, "Name auf dem Knopf"),
    el("input", { id: "deck-name", type: "text", value: form.name, maxLength: 40, placeholder: action?.label || "", autocomplete: "off", oninput: (e) => { form.name = e.target.value; }, onkeydown: (e) => { if (e.key === "Enter") save(); } }),
    colorPick(deck.colors[form.bot] || "", (color) => paint(form.bot, color)),
    el("div", { className: "row pickers" }, el("button", { className: "btn main", id: "deck-save", onclick: save }, "Speichern"), el("span", { className: "grow" }),
      el("button", { className: "btn", disabled: at < 1, onclick: () => move(-1) }, "◀ Nach vorne"), el("button", { className: "btn", disabled: at > deck.bot.length - 2, onclick: () => move(1) }, "Nach hinten ▶"),
      el("button", { className: "btn danger", onclick: () => { deck.bot.splice(at, 1); keepBot(); paint(form.bot, ""); closeForm(); } }, "Löschen")));
}
