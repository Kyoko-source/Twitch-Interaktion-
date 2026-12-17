"use strict";
// Extras "Discord": announces the stream and brings chickens, grain and top lists there (backend/app/twitch_bot_discord.py).
// Uses el, act, api state, submit, pick, field, toggle, copyRow ... from bot.js and extras.js.
let discordPlaces = null;   // servers with their channels and roles, loaded on request

EXTRAS.discord = ["💬", "Discord", "Stream-Ansage, Hühner und Bestenliste auf eurem Discord", () => (!state.discord.connected ? "Nicht verbunden" : !state.discord.channel ? "Kanal fehlt noch" : state.discord.announce ? "An" : "Ansage ist aus")];

async function loadPlaces() {
  const answer = await fetch("/api/bot/discord/places", { headers: { Authorization: `Bearer ${session}` }, cache: "no-store" }).catch(() => null), data = await answer?.json().catch(() => null);
  if (!answer?.ok) { toast(data?.detail || "Das hat nicht geklappt. Versuch es gleich nochmal."); return; }
  discordPlaces = data;
  if (!data.length) toast("Der Bot ist noch auf keinem Server. Lade ihn zuerst ein.");
  render();
}

SUBPAGES.discord = () => {
  const d = state.discord, save = (change, done) => submit("PUT", "discord", { announce: d.announce, report: d.report, guild: d.guild, channel: d.channel, place: d.place, ping: d.ping, ...change }, done);
  const step = (n, ...text) => el("p", { className: "below" }, el("b", {}, `${n}. `), ...text);
  if (!d.connected) return [
    el("p", { className: "soft" }, "Der Bot sagt auf eurem Discord Bescheid, wenn der Stream startet. Dazu kann dort jeder sein Huhn ansehen, es füttern und Hüte kaufen. Einrichten musst du das einmal."),
    el("div", { className: "card form" }, el("h2", {}, "Mit Discord verbinden"),
      step(1, "Öffne diese Seite im Browser, klick oben rechts auf „New Application“ und gib einen Namen ein, zum Beispiel Fyokos Handlanger:"), copyRow("https://discord.com/developers/applications"),
      step(2, "Klick links auf „Bot“ und dann auf „Reset Token“. Kopier den langen Text, der dann erscheint."),
      step(3, "Füge ihn hier ein. Zeig ihn niemandem, auch nicht im Stream: Wer ihn hat, kann den Bot steuern."),
      field("token", "Token", { type: "password", max: 200 }), saveRow("Verbinden", () => submit("PUT", "discord/token", { token: value("token") }, "Discord ist verbunden"))),
  ];
  const guild = discordPlaces?.find((g) => g.id === d.guild);
  const pings = [["", "Niemanden"], ["here", "Alle, die online sind"], ["everyone", "Alle"], ...(guild?.roles || []).slice(0, 12).map((r) => [r.id, `@${r.name}`])];
  if (!pings.some(([id]) => id === d.ping)) pings.push([d.ping, "Eine Rolle"]);
  return [
    d.problem && el("div", { className: "card warn" }, d.problem),
    !d.channel && el("div", { className: "card" }, el("h2", {}, "1. Den Bot einladen"), el("p", { className: "soft" }, "Öffne diesen Link im Browser und wähle euren Server aus. Dafür musst du dort den Server verwalten dürfen."), copyRow(d.invite)),
    el("div", { className: "card" }, el("div", { className: "row" }, el("h2", { className: "grow flat" }, d.channel ? "Kanal für die Ansagen" : "2. Einen Kanal aussuchen"),
      el("button", { className: "btn", onclick: loadPlaces }, discordPlaces ? "Neu laden" : d.channel ? "Ändern" : "Kanäle anzeigen")),
      d.place && el("p", { className: "below" }, `Gerade: ${d.place}`),
      ...(discordPlaces || []).map((g) => el("div", { className: "below" }, el("p", { className: "soft" }, g.name), el("div", { className: "choices" }, g.channels.map((c) =>
        el("button", { className: "choice", "aria-pressed": String(c.id === d.channel), onclick: () => save({ guild: g.id, channel: c.id, place: `#${c.name} auf ${g.name}`.slice(0, 220), ...(g.id !== d.guild && { ping: "" }) }) }, `#${c.name}`)))))),
    d.channel && el("div", { className: "card" },
      el("div", { className: "row" }, toggle(d.announce, "Stream ansagen", () => save({ announce: !d.announce })), el("h2", { className: "grow flat" }, "Bescheid sagen, wenn der Stream startet"),
        el("button", { className: "btn", onclick: () => act("POST", "discord/test", undefined, "Schau mal auf Discord") }, "Testnachricht")),
      el("p", { className: "soft below" }, "Mit Titel, Spiel und Bild vom Stream. Danach steht in derselben Nachricht, dass der Stream vorbei ist."),
      el("div", { className: "row below" }, toggle(d.report, "Rückblick", () => save({ report: !d.report })), el("h2", { className: "grow flat" }, "Danach zeigen, was los war"))),
    d.channel && pick("Wen soll die Ansage anpingen?", d.ping, pings, (ping) => save({ ping })),
    d.channel && !guild && el("p", { className: "soft" }, "Du willst eine Rolle anpingen? Klick oben beim Kanal auf „Ändern“, dann erscheinen hier eure Rollen."),
    d.channel && el("div", { className: "card" }, el("h2", {}, "🐔 Das kann man auf Discord schreiben"),
      el("ul", { className: "list" }, [["/verbinden", "Verbindet Discord mit dem Huhn auf Twitch"], ["/huhn", "Zeigt das eigene Huhn oder das von jemand anderem"], ["/füttern", "Einmal am Tag 25 Körner"], ["/hüte, /kaufen, /hut", "Hüte ansehen, kaufen und aufsetzen"], ["/top", "Die Bestenliste"], ["/live", "Läuft ein Stream, und was war los?"]].map(([command, text]) =>
        el("li", {}, el("code", {}, command), el("span", { className: "grow" }, text)))),
      el("p", { className: "soft below" }, `${d.people === 1 ? "Eine Person hat" : `${d.people} Leute haben`} ihr Huhn schon verbunden. Was die Leute auf Discord sonst schreiben, liest der Bot nicht. Er sieht dort offline aus, das ist normal.`)),
    el("div", { className: "card row" }, el("div", { className: "grow" }, el("h2", {}, "Verbindung"), el("p", { className: "soft" }, `Verbunden als ${d.name}.`)),
      el("button", { className: "btn danger", onclick: () => { if (confirm("Discord wirklich trennen?")) { discordPlaces = null; act("DELETE", "discord", undefined, "Getrennt"); } } }, "Trennen")),
  ];
};
