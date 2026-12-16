"use strict";
// Four faders on the Streamdeck, each for one sound source of Streamlabs on this PC (tools/bot-program/Streamlabs.cs).
// Uses deck, paint, colorPick, deckReady, tellDeck from deck.js and el, render, state from bot.js.
const SLOTS = 4;
const mix = { slots: [], sounds: null, drag: "", held: {}, next: {}, waiting: 0 };   // held: levels just set here, next: not sent yet
try { mix.slots = JSON.parse(localStorage.getItem("bot.deck.faders")) || []; } catch { /* broken: start empty */ }
const mixReady = () => deck.on && deckReady(4);

/** By id; a source that was deleted and made anew has another id, but mostly the same name. */
const soundOf = (slot) => slot && mix.sounds && (mix.sounds.find((s) => s.id === slot.source) || mix.sounds.find((s) => s.name === slot.known));
const soundAt = (id) => soundOf(mix.slots[Number(id.slice(5))]);

/** What the page and the tablet show: [{ id, name, color, level, muted, ready }] */
const faders = () => [0, 1, 2, 3].filter((i) => mix.slots[i]).map((i) => {
  const id = `fader${i}`, slot = mix.slots[i], sound = soundOf(slot), held = sound && mix.held[sound.id];
  return { id, name: slot.name || slot.known, color: deck.colors[id] || "", level: held && Date.now() - held.at < 2000 ? held.level : sound?.level || 0, muted: Boolean(sound?.muted), ready: Boolean(sound) && !deck.problem };
});

const lookAtSounds = () => { if (mixReady() && (mix.slots.some(Boolean) || deck.form?.fader !== undefined)) tellDeck({ deck: "sounds" }); };

function hearSounds(data) {
  if ("leveled" in data) { mix.waiting = 0; sendLevel(); return; }
  const looks = () => JSON.stringify([mix.sounds?.map((s) => [s.id, s.name, s.muted]), faders().map((f) => f.ready)]);
  const before = looks();
  mix.sounds = data.sounds;
  if (looks() !== before) drawDeck(); else showLevels();
}

/** Only the newest position counts, and the next one waits for the answer. */
function sendLevel() {
  const id = Object.keys(mix.next)[0];
  if (!id || Date.now() - mix.waiting < 3000) return;
  const level = mix.next[id];
  delete mix.next[id];
  mix.waiting = Date.now();
  tellDeck({ deck: "level", id, level });
}

function setLevel(id, level) {
  const sound = soundAt(id);
  if (!sound || !mixReady()) return;
  mix.held[sound.id] = { level, at: Date.now() };
  mix.next[sound.id] = level;
  sendLevel();
  showLevels();
}

function setMuted(id, muted) {
  const sound = soundAt(id);
  if (!sound || !mixReady()) return;
  sound.muted = muted;
  tellDeck({ deck: "silence", id: sound.id, on: muted });
  drawDeck();
}

/** Moves the faders without drawing the page anew, a hand may be on one. */
function showLevels() {
  if (page !== "deck") return;
  for (const f of faders()) {
    const input = document.getElementById(f.id);
    if (!input) continue;
    if (mix.drag !== f.id) { input.value = f.level; input.style.setProperty("--at", `${f.level}%`); }
    document.getElementById(`${f.id}-text`).textContent = f.muted ? "Stumm" : `${f.level} %`;
  }
}

function openFader(i) {
  const slot = mix.slots[i];
  deck.form = { fader: i, source: slot?.source || "", known: slot?.known || "", name: slot?.name || "" };
  lookAtSounds();
  render();
}

function faderForm() {
  const { form } = deck, id = `fader${form.fader}`;
  const keep = (slot) => {
    mix.slots = [0, 1, 2, 3].map((i) => (i === form.fader ? slot : mix.slots[i] || null));
    localStorage.setItem("bot.deck.faders", JSON.stringify(mix.slots));
    closeForm();
  };
  const save = () => {
    if (!form.source) { toast("Wähle erst eine Tonquelle aus."); return; }
    keep({ source: form.source, known: form.known, name: form.name.trim() });
  };
  return el("div", { className: "card" }, el("h2", {}, `🎚️ Regler ${form.fader + 1}`), el("p", { className: "soft" }, "Welchen Ton aus Streamlabs soll er regeln?"),
    mix.sounds?.length ? el("div", { className: "choices" }, mix.sounds.map((s) => el("button", { className: "choice", "aria-pressed": String(s.id === form.source), onclick: () => { form.source = s.id; form.known = s.name; render(); } }, s.name)))
      : el("p", { role: "status" }, mix.sounds ? "Streamlabs hat gerade keine Tonquellen." : "Ich warte auf Streamlabs …"),
    el("p", { className: "soft below" }, "Spotify oder dein Spiel fehlt? Füge es in Streamlabs als eigene Tonquelle hinzu („Anwendungsaudio erfassen“), dann steht es hier. Sonst steckt es im Desktop-Ton."),
    el("label", { htmlFor: "deck-name" }, "Name auf dem Regler"),
    el("input", { id: "deck-name", type: "text", value: form.name, maxLength: 40, placeholder: form.known || "Darf leer bleiben", autocomplete: "off", oninput: (e) => { form.name = e.target.value; }, onkeydown: (e) => { if (e.key === "Enter") save(); } }),
    colorPick(deck.colors[id] || "", (color) => paint(id, color)),
    el("div", { className: "row pickers" }, el("button", { className: "btn main", id: "deck-save", onclick: save }, "Speichern"), el("button", { className: "btn", onclick: closeForm }, "Abbrechen"),
      el("span", { className: "grow" }), mix.slots[form.fader] && el("button", { className: "btn danger", onclick: () => { paint(id, ""); keep(null); } }, "Regler leeren")));
}

function faderCards() {
  if (!deck.on) return [];
  if (!deckReady(4)) return [newProgram("Vier Lautstärke-Regler: dafür gibt es ein neues Programm")];
  const shown = new Map(faders().map((f) => [f.id, f]));
  return [el("h2", {}, "Regler"), el("div", { className: "mixer" }, Array.from({ length: SLOTS }, (_, i) => {
    const f = shown.get(`fader${i}`), letGo = () => { mix.drag = ""; };
    if (!f) return el("button", { id: `fader-add-${i}`, className: "fader add", onclick: () => openFader(i) }, "🎚️ Regler belegen");
    const input = el("input", { id: f.id, type: "range", min: 0, max: 100, step: 1, value: String(f.level), disabled: !f.ready || deck.edit, "aria-label": `Lautstärke ${f.name}`,
      oninput: (e) => { mix.drag = f.id; e.target.style.setProperty("--at", `${e.target.value}%`); setLevel(f.id, Number(e.target.value)); },
      onchange: letGo, onpointercancel: letGo, onpointerup: (e) => e.target.blur() });   // a focused slider would stop the page from refreshing
    input.style.setProperty("--at", `${f.level}%`);
    return el("div", { className: `fader${f.color ? ` c-${f.color}` : ""}${f.muted ? " muted" : ""}${deck.edit ? " edit" : ""}` },
      el("div", { className: "row" }, el("b", { className: "grow" }, f.name), el("span", { id: `${f.id}-text` }, f.muted ? "Stumm" : `${f.level} %`),
        deck.edit ? el("button", { className: "btn small", "aria-label": `${f.name} ändern`, onclick: () => openFader(i) }, "✏️ Ändern")
          : el("button", { className: "btn small", disabled: !f.ready, "aria-pressed": String(f.muted), "aria-label": `${f.name} stumm`, onclick: () => setMuted(f.id, !f.muted) }, f.muted ? "🔇" : "🔊")),
      input, !f.ready && mix.sounds && !deck.problem && el("small", {}, "Diese Tonquelle gibt es in Streamlabs nicht mehr."));
  }))];
}
