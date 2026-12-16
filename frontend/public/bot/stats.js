"use strict";
// The "Statistik" page of the bot program. Uses el, call, act, toggle, rights ... from the other files.
let numbers = null, numbersProblem = "", span = "stream", chosenStream = "", modFilter = "", allMods = false, asked = 0;

const SPANS = [["stream", "Ein Stream"], ["7", "7 Tage"], ["30", "30 Tage"], ["all", "Alles"]];
// key in the answer -> icon, label. The first row is always there, the rest only if it happened.
const NUMBERS = {
  messages: ["💬", "Nachrichten"], chatters: ["👥", "Leute im Chat"], new: ["🌱", "Zum ersten Mal da"], mods: ["🛡️", "Mod-Aktionen"],
  average: ["👀", "Zuschauer im Schnitt"], peak: ["📈", "Meiste Zuschauer"], effects: ["✨", "Effekte"], sounds: ["🔊", "Sounds"], rewards: ["🎁", "Belohnungen"], commands: ["⌨️", "Eigene Befehle"],
  songs: ["🎵", "Songwünsche"], tts: ["🗣️", "Vorgelesen"], videos: ["🎬", "Videos"], follows: ["💜", "Neue Follower"],
  subs: ["⭐", "Abos"], gifts: ["🎀", "Verschenkte Abos"], bits: ["💎", "Bits"], raids: ["🚀", "Raids"], streams: ["📺", "Streams"],
};
const ALWAYS = new Set(["messages", "chatters", "new", "mods", "effects", "sounds"]);
const TOPS = { effect: "Beliebteste Effekte", sound: "Beliebteste Sounds", song: "Meistgewünschte Lieder", reward: "Beliebteste Belohnungen", command: "Meistgenutzte Befehle", video: "Gezeigte Videos", raid: "Raids von" };

const count = (n) => n.toLocaleString("de-DE");
const clock = (at) => new Date(at * 1000).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
const date = (at, more = {}) => new Date(at * 1000).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", ...more });
const dayName = (day) => new Date(`${day}T12:00`).toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit" });
const lasted = (s) => { const m = Math.max(1, Math.round((s.end - s.start) / 60)); return m < 60 ? `${m} Min.` : `${Math.floor(m / 60)} Std. ${m % 60} Min.`; };

async function loadNumbers() {
  const mine = ++asked;
  let fresh = null, problem = "";
  try { fresh = await call("GET", `stats?span=${span}&stream=${encodeURIComponent(chosenStream)}`); }
  catch (error) { problem = error.message; }
  if (mine !== asked || page !== "stats" || !session) return;   // meanwhile something else was chosen
  const same = JSON.stringify({ ...numbers, now: 0 }) === JSON.stringify({ ...fresh, now: 0 }) && problem === numbersProblem;
  numbers = fresh || numbers; numbersProblem = problem;
  if (!same && document.activeElement?.tagName !== "SELECT") render();
}
setInterval(() => { if (page === "stats" && session && state && !document.hidden) loadNumbers(); }, 15000);

function choose(change) {
  change();
  modFilter = ""; allMods = false;
  app.querySelector(".numbers")?.classList.add("old");   // keeps the old view until the new one is there
  app.querySelectorAll(".spans button").forEach((b) => b.setAttribute("aria-pressed", String(b.id === `span-${span}`)));
  loadNumbers();
}

function pageStats() {
  const n = numbers;
  const head = [el("h1", {}, "Statistik"),
    el("p", { className: "soft" }, n?.since ? `Gezählt wird seit dem ${date(n.since, { year: "numeric" })}. Was jemand geschrieben hat, wird nicht gespeichert.` : "Was im Chat und im Stream passiert.")];
  if (!n) return [...head, el("div", { className: "card" }, el("p", { className: "soft" }, numbersProblem || "Einen Moment …"))];
  const stream = n.streams.find((s) => s.id === n.stream);
  return [...head,
    rights("Damit hier auch Banns, Timeouts, gelöschte Nachrichten und neue Follower stehen, braucht der Bot einmal neue Rechte."),
    !state.needsRights && n.problem && el("div", { className: "card warn" }, n.problem),
    el("div", { className: "row spans", role: "group", "aria-label": "Zeitraum" },
      SPANS.filter(([id]) => id !== "stream" || n.streams.length).map(([id, label]) => el("button", { className: "choice", id: `span-${id}`, "aria-pressed": String(id === n.range), onclick: () => choose(() => { span = id; }) }, label)),
      stream && el("select", { id: "stream", "aria-label": "Welcher Stream", onchange: (e) => { const id = e.target.value; e.target.blur(); choose(() => { chosenStream = id === n.streams[0].id ? "" : id; }); } },
        n.streams.map((s) => el("option", { value: s.id, selected: s.id === n.stream }, `${s.live ? "🔴 Läuft gerade" : date(s.start, { weekday: "short" })}, ${clock(s.start)} Uhr${s.game ? ` · ${s.game}` : ""}`)))),
    numbersProblem && el("div", { className: "card warn" }, numbersProblem),
    el("div", { className: "numbers" },
      stream && el("p", { className: "soft gap" }, [stream.title, `${stream.live ? "bisher " : ""}${lasted(stream)}`].filter(Boolean).join(" · ")),
      tilesOf(n), curves(n),
      el("div", { className: "pair" },
        listOf("Schreiben am meisten", n.writers.map((p) => ({ name: p.name, n: p.messages })), "Nachrichten"),
        listOf("Lösen am meisten aus", n.doers.map((p) => ({ name: p.name, n: p.actions })), "Mal"),
        Object.entries(TOPS).map(([kind, title]) => listOf(title, n.top[kind], "Mal"))),
      modCard(n)),
    el("div", { className: "card row" }, toggle(state.stats.summary, "Zusammenfassung am Ende", () => act("PUT", "stats", { summary: !state.stats.summary }, "Gespeichert")),
      el("div", { className: "grow" }, el("b", {}, "Zusammenfassung am Ende des Streams"), el("div", { className: "soft" }, "Der Bot schreibt kurz nach dem Stream ein paar Zahlen in den Chat."))),
    el("div", { className: "card" }, el("h2", {}, "Im Chat"), el("ul", { className: "list" },
      [["!stats", "eigene Zahlen ansehen"], ["!top", "wer diesen Monat am meisten geschrieben hat"], ["!vergissmich", "eigene Zahlen löschen und nicht mehr mitgezählt werden"], ["!zählmich", "wieder mitgezählt werden"]]
        .map(([name, text]) => el("li", {}, el("code", {}, name), el("span", { className: "grow soft" }, text))))),
  ];
}

function tilesOf(n) {
  const change = (key) => {
    if (!n.before) return null;
    const d = n.totals[key] - n.before[key];
    return d !== 0 && el("span", { className: "soft" }, `${d > 0 ? "▲" : "▼"} ${count(Math.abs(d))} ${d > 0 ? "mehr" : "weniger"}`);
  };
  return [
    el("div", { className: "figures" }, Object.entries(NUMBERS).filter(([key]) => ALWAYS.has(key) || (n.totals[key] && !(key === "streams" && n.range === "stream"))).map(([key, [icon, label]]) =>
      el("div", { className: "figure", id: `number-${key}` }, el("span", { className: "soft" }, el("span", { "aria-hidden": "true" }, `${icon} `), label), el("b", {}, count(n.totals[key])), change(key)))),
    n.before && el("p", { className: "soft gap" }, n.range === "stream" ? "Verglichen mit dem Stream davor." : `Verglichen mit den ${n.range} Tagen davor.`),
  ];
}

function listOf(title, items, unit) {
  if (!items.length) return null;
  const most = items[0].n;
  return el("div", { className: "card" }, el("h2", {}, title), el("ol", { className: "bars" }, items.map((x) => {
    const fill = el("span", { className: "fill" });
    fill.style.width = `${Math.max(2, (x.n / most) * 100)}%`;
    return el("li", { title: `${x.name}: ${count(x.n)} ${unit}` }, el("span", { className: "who" }, x.name), el("span", { className: "bar" }, fill), el("b", {}, count(x.n)));
  })));
}

function modCard(n) {
  const log = n.log.filter((x) => !modFilter || x.mod === modFilter), shown = allMods ? log : log.slice(0, 15);
  return el("div", { className: "card", id: "mods" },
    el("div", { className: "row head" }, el("h2", { className: "grow flat" }, "Mod-Aktionen"),
      n.mods.length > 0 && el("select", { id: "mod", "aria-label": "Nur von", onchange: (e) => { modFilter = e.target.value; allMods = false; e.target.blur(); render(); } },
        el("option", { value: "" }, "Alle Mods"), n.mods.map((m) => el("option", { value: m.name, selected: m.name === modFilter }, `${m.name} (${m.n})`)))),
    shown.length ? el("ul", { className: "list" }, shown.map((x) => el("li", {},
      el("span", { className: "soft when" }, `${date(x.at)} ${clock(x.at)}`),
      el("div", { className: "grow" }, el("b", {}, x.mod), ` · ${x.action}${x.target ? `: ${x.target}` : ""}`, x.detail && el("div", { className: "soft" }, x.detail)))))
      : el("p", { className: "soft" }, "Noch nichts in diesem Zeitraum."),
    log.length > shown.length && el("button", { className: "btn small below", id: "more-mods", onclick: () => { allMods = true; render(); } }, `Alle ${log.length} zeigen`));
}

// ---- Curves ----

function curves(n) {
  const day = n.range !== "stream", label = (p) => (day ? dayName(p.day) : `${clock(p.at)} Uhr`);
  const of = (key) => n.curve.map((p) => ({ label: label(p), n: p[key] }));
  if (n.curve.length < 2) return null;
  return [
    chart(day ? `Nachrichten pro Tag${n.range === "all" && n.curve.length >= 90 ? " (letzte 90 Tage)" : ""}` : "Nachrichten alle 5 Minuten", of("messages"), "Nachrichten", false),
    !day && n.curve.some((p) => p.viewers) && chart("Zuschauer", of("viewers"), "Zuschauer", true),
  ];
}

function svg(tag, props, ...children) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(props)) node.setAttribute(key, value);
  node.append(...children);
  return node;
}

/** Clean steps for the axis: 0, 5, 10 ... never more than five. */
function steps(most) {
  const raw = Math.max(most, 1) / 4, ten = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(1, [1, 2, 5, 10].map((x) => x * ten).find((x) => x >= raw));
  return Array.from({ length: Math.ceil(Math.max(most, 1) / step) + 1 }, (_, i) => i * step);
}

function chart(title, points, unit, line) {
  const W = 800, H = 190, left = 46, bottom = 24, top = 8, ticks = steps(Math.max(...points.map((p) => p.n || 0))), high = ticks[ticks.length - 1];
  const slot = (W - left) / points.length, x = (i) => left + slot * (i + 0.5), y = (v) => top + (H - top - bottom) * (1 - v / high), base = y(0);
  const picture = svg("svg", { viewBox: `0 0 ${W} ${H}`, class: "chart", role: "img", tabindex: "0", "aria-label": `${title}. Mit den Pfeiltasten durchgehen.` });
  for (const t of ticks) picture.append(svg("line", { x1: left, x2: W, y1: y(t), y2: y(t), class: "grid" }), svg("text", { x: left - 8, y: y(t) + 4, "text-anchor": "end" }, count(t)));
  const every = Math.ceil(points.length / Math.min(8, points.length));
  points.forEach((p, i) => { if (i % every === 0) picture.append(svg("text", { x: x(i), y: H - 6, "text-anchor": i === 0 && slot < 50 ? "start" : "middle" }, p.label.replace(" Uhr", ""))); });
  const marks = [];
  if (line) {
    // Gaps stay gaps: the bot was not there for a moment.
    const runs = [];
    points.forEach((p, i) => { if (p.n === null) return; if (i && points[i - 1].n !== null && runs.length) runs[runs.length - 1].push(i); else runs.push([i]); });
    for (const run of runs) {
      const path = run.map((i) => `${x(i)},${y(points[i].n)}`).join(" L");
      picture.append(svg("path", { d: `M${x(run[0])},${base} L${path} L${x(run[run.length - 1])},${base} Z`, class: "area" }), svg("path", { d: `M${path}`, class: "line" }));
    }
  } else {
    const w = Math.max(1, Math.min(24, slot - 2));
    points.forEach((p, i) => {
      const r = Math.min(4, w / 2, base - y(p.n)), from = x(i) - w / 2, up = y(p.n);
      marks[i] = svg("path", { class: "column", d: p.n ? `M${from},${base} V${up + r} Q${from},${up} ${from + r},${up} H${from + w - r} Q${from + w},${up} ${from + w},${up + r} V${base} Z` : "" });
      picture.append(marks[i]);
    });
  }
  const hair = svg("line", { y1: top, y2: base, class: "hair" }), dot = svg("circle", { r: 5, class: "dot5" });
  picture.append(hair, dot);
  const tip = el("div", { className: "tip", role: "status" }), holder = el("div", { className: "plot" }, picture, tip);
  let at = -1;
  const show = (i) => {
    marks[at]?.classList.remove("on");
    at = i;
    holder.classList.toggle("active", i >= 0);
    if (i < 0) return;
    marks[i]?.classList.add("on");
    hair.setAttribute("x1", x(i)); hair.setAttribute("x2", x(i));
    dot.setAttribute("cx", x(i)); dot.setAttribute("cy", y(points[i].n || 0));
    dot.classList.toggle("none", !line || points[i].n === null);
    tip.replaceChildren(el("b", {}, points[i].n === null ? "–" : count(points[i].n)), ` ${unit}`, el("div", { className: "soft" }, points[i].label));
    tip.style.left = `${Math.min(88, Math.max(12, (x(i) / W) * 100))}%`;
  };
  picture.addEventListener("pointermove", (e) => { const box = picture.getBoundingClientRect(); show(Math.max(0, Math.min(points.length - 1, Math.floor((((e.clientX - box.left) / box.width) * W - left) / slot)))); });
  picture.addEventListener("pointerleave", () => show(-1));
  picture.addEventListener("focus", () => { if (at < 0) show(points.length - 1); });
  picture.addEventListener("blur", () => show(-1));
  picture.addEventListener("keydown", (e) => { const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (step) { e.preventDefault(); show(Math.max(0, Math.min(points.length - 1, at + step))); } });
  return el("div", { className: "card" }, el("h2", {}, title), holder,
    el("details", {}, el("summary", {}, "Als Tabelle"), el("table", {}, el("tbody", {}, points.map((p) => el("tr", {}, el("td", {}, p.label), el("td", {}, p.n === null ? "–" : count(p.n))))))));
}
