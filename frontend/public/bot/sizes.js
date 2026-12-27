"use strict";
// "Größen im Stream" in the settings: sliders with a real preview (the overlay itself with examples).
// Uses el, call, toast, state from bot.js. The limits are the same as in backend/app/twitch_bot_api.py.
const SIZES = [
  ["counters", "💀 Zähler", 250], ["song", "🎵 Aktuelles Lied", 200], ["goal", "🎯 Gemeinsames Ziel", 200], ["raffle", "🎟️ Verlosung: Aufruf", 200],
  ["draw", "🎉 Verlosung: Ziehung", 150], ["video", "🎬 Videos", 150], ["words", "🏆 Große Wörter (GG, HYPE …)", 120], ["effects", "💖 Effekte (Herzen, Konfetti …)", 250],
  ["flock", "🐔 Hühner", 200], ["combo", "🔥 Kombo-Zähler", 150], ["clock", "⏱️ Timer", 250], ["escalation", "🌋 Eskalationspegel", 160],
];

function sizeCard() {
  const preview = el("iframe", { className: "preview", title: "Vorschau vom Stream", src: "/stream/control?sample=1", tabIndex: -1 });
  const now = { ...state.sizes };
  const tell = (part, done = false) => preview.contentWindow?.postMessage({ sizes: { ...now }, part, done }, location.origin);
  const save = async () => {
    try { state = await call("PUT", "sizes", now); toast("Gespeichert"); }   // no redraw: the preview keeps running
    catch (error) { toast(error.message); }
  };
  const rows = SIZES.map(([id, label, max]) => {
    const number = el("output", { htmlFor: `size-${id}` }, `${now[id]} %`);
    const slider = el("input", { id: `size-${id}`, type: "range", min: 50, max, step: 5, value: now[id],
      oninput: () => { now[id] = Number(slider.value); number.textContent = `${now[id]} %`; tell(id); },
      onchange: () => { tell(id, true); save(); } });
    return { id, slider, number, row: el("div", { className: "size" }, el("label", { htmlFor: `size-${id}` }, label), slider, number) };
  });
  const reset = () => {
    for (const r of rows) { now[r.id] = 100; r.slider.value = 100; r.number.textContent = "100 %"; }
    tell(""); save();
  };
  return el("div", { className: "card" }, el("div", { className: "row head" }, el("h2", { className: "grow flat" }, "Größen im Stream"), el("button", { className: "btn small", id: "size-reset", onclick: reset }, "Alle auf 100 %")),
    el("p", { className: "soft gap" }, "Zieh an einem Regler, die Vorschau zeigt sofort, wie es aussieht. Beim Loslassen gilt es auch im Stream."),
    preview, rows.map((r) => r.row));
}
