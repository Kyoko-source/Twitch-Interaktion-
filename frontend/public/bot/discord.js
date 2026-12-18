"use strict";
// Extras "Discord": announces the stream and brings chickens, grain and top lists there (backend/app/twitch_bot_discord.py),
// and lets the streamer start the vote, the roles and the weekly paper (_vote.py, _roles.py, _paper.py).
// Uses el, act, api state, submit, pick, field, toggle, copyRow ... from bot.js and extras.js.
let discordPlaces = null;   // servers with their channels and roles, loaded on request

EXTRAS.discord = ["💬", "Discord", "Stream-Ansage, Hühner und Bestenliste auf eurem Discord", () => (!state.discord.connected ? "Nicht verbunden" : !state.discord.channel ? "Kanal fehlt noch" : state.discord.announce ? "An" : "Ansage ist aus")];

// "Was spielen wir heute?": up to five games, and the ones played last to click on.
function gameVote(v) {
  const bar = (g) => el("li", {}, el("b", { className: "grow" }, `${v.won.includes(g.name) && !v.open ? "🏆 " : ""}${g.name}`), el("span", {}, g.n === 1 ? "1 Stimme" : `${g.n} Stimmen`));
  const keys = ["game1", "game2", "game3", "game4", "game5"], games = keys.map((k) => value(k).trim()).filter(Boolean);
  const shown = Math.max(value("fields", 2), keys.findLastIndex((k) => value(k).trim()) + 1);
  const suggest = (g) => { const free = keys.find((k) => !value(k).trim()); if (free) { put(free, g); render(); } };
  return el("div", { className: "card form" }, el("h2", {}, "🎮 Was spielen wir heute?"),
    el("p", { className: "soft" }, "Die Leute stimmen vor dem Stream auf Discord mit Knöpfen ab. Startet der Stream, ist die Abstimmung vorbei und das Ergebnis erscheint im Bild."),
    v.games.length > 0 && el("ul", { className: "list" }, v.games.map(bar)),
    v.open ? el("div", { className: "row below" }, el("button", { className: "btn", onclick: () => { if (confirm("Abstimmung jetzt beenden?")) act("DELETE", "discord/vote", undefined, "Abstimmung beendet"); } }, "Jetzt beenden"))
      : [v.won.length > 0 && el("div", { className: "row below" }, el("button", { className: "btn", onclick: () => act("POST", "discord/vote/show", undefined, "Das Ergebnis kommt ins Bild") }, "📺 Ergebnis im Stream zeigen")),
        ...keys.slice(0, shown).map((k, i) => field(k, `Spiel ${i + 1}`, { max: 60 })),
        shown < 5 && el("button", { className: "btn small", onclick: () => { put("fields", shown + 1); render(); } }, "+ Noch ein Spiel"),
        v.played.length > 0 && el("div", { className: "chips below" }, v.played.filter((g) => !games.includes(g)).map((g) => el("button", { className: "btn small", onclick: () => suggest(g) }, `+ ${g}`))),
        el("div", { className: "row below" }, toggle(value("ping", false), "Anpingen", () => { put("ping", !value("ping", false)); render(); }), el("span", { className: "grow" }, "Dabei dieselben Leute anpingen wie beim Streamstart")),
        saveRow("Abstimmung starten", () => submit("POST", "discord/vote", { games, ping: value("ping", false) }, "Die Abstimmung läuft auf Discord"))]);
}

async function loadPlaces() {
  const answer = await fetch("/api/bot/discord/places", { headers: { Authorization: `Bearer ${session}` }, cache: "no-store" }).catch(() => null), data = await answer?.json().catch(() => null);
  if (!answer?.ok) { toast(data?.detail || "Das hat nicht geklappt. Versuch es gleich nochmal."); return; }
  discordPlaces = data;
  if (!data.length) toast("Der Bot ist noch auf keinem Server. Lade ihn zuerst ein.");
  render();
}

SUBPAGES.discord = () => {
  const d = state.discord, save = (change, done) => submit("PUT", "discord", { announce: d.announce, report: d.report, guild: d.guild, channel: d.channel, place: d.place, ping: d.ping, trips: d.trips, cards: d.cards, roles: d.roles, paper: d.paper, friends: d.friends, crop: d.shots.crop, game: d.game, game_place: d.game_place, ...change }, done);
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
    d.channel && gameVote(d.vote),
    d.channel && el("div", { className: "card" }, el("div", { className: "row" }, toggle(d.trips, "Expeditionen", () => save({ trips: !d.trips })), el("h2", { className: "grow flat" }, "🎒 Hühner-Expedition"),
      el("button", { className: "btn", onclick: () => act("POST", "discord/trip", undefined, "Schau in den Stream") }, "Szene ausprobieren")),
      el("p", { className: "soft below" }, `Mit /expedition geht ein Huhn 2, 5 oder 10 Stunden auf Reisen und bringt Körner, seltene Funde und eine Geschichte mit. Die beliebtesten Geschichten laufen im nächsten Stream, die erste nach etwa 8 Minuten. Gerade unterwegs: ${d.trip.away}. Geschichten für den nächsten Stream: ${d.trip.waiting}.`)),
    d.channel && cardsCard(d, save),
    d.channel && d.cards && gameCard(d, save),
    d.channel && el("div", { className: "card" }, el("div", { className: "row" }, toggle(d.friends, "Freundschaften posten", () => save({ friends: !d.friends })), el("h2", { className: "grow flat" }, "🤝 Freundschaften")),
      el("p", { className: "soft below" }, `Werden zwei beste Freunde oder Erzfeinde, schreibt der Bot es in den Kanal. Mit /freunde sieht jeder seine Freunde und Feinde, mit /freundschaften alle zusammen. Bisher: ${d.friends_count?.friends ?? 0} Freundschaften, ${d.friends_count?.enemies ?? 0} Feindschaften.`)),
    d.channel && el("div", { className: "card" }, el("div", { className: "row" }, toggle(d.roles, "Rollen von selbst", () => save({ roles: !d.roles }, d.roles ? "Rollen sind aus" : "Die Rollen sind jetzt auf Discord")), el("h2", { className: "grow flat" }, "🏷️ Rollen von selbst")),
      el("p", { className: "soft below" }, "Der Bot legt drei Rollen an und vergibt sie an alle, die ihr Huhn verbunden haben."),
      el("ul", { className: "list" }, [["💜 Stammgast", "War in 5 der letzten 10 Streams im Chat", "regular"], ["🎩 Hut-Sammler", "Hat mindestens 5 Hüte", "hats"], ["⚔️ Duell-Sieger", "Hat diesen Monat die meisten Duelle gewonnen, mindestens 3", "duel"]].map(([name, text, key]) =>
        el("li", {}, el("div", { className: "grow" }, el("b", {}, name), el("div", { className: "soft" }, text)), d.roles && el("span", {}, d.role[key] === 1 ? "1 Person" : `${d.role[key]} Leute`)))),
      !d.roles && el("p", { className: "soft below" }, "Dafür braucht der Bot das Recht, Rollen zu verwalten. Hast du ihn schon früher eingeladen, öffne diesen Link noch einmal im Browser, wähle euren Server und bestätige:"), !d.roles && copyRow(d.invite)),
    d.channel && el("div", { className: "card" }, el("div", { className: "row" }, toggle(d.paper, "Hühnerbote", () => save({ paper: !d.paper })), el("h2", { className: "grow flat" }, "🗞️ Der Hühnerbote"),
      el("button", { className: "btn", onclick: () => act("POST", "discord/paper", undefined, "Die Zeitung ist auf Discord") }, "Jetzt eine schicken")),
      el("p", { className: "soft below" }, "Jeden Sonntag um 18 Uhr kommt die Zeitung: Huhn der Woche, Rekorde, Hochzeiten, Küken, Geburtstage und die beste Reise-Geschichte. War nichts los, fällt sie aus.")),
    d.channel && el("div", { className: "card" }, el("h2", {}, "🐔 Das kann man auf Discord schreiben"),
      el("ul", { className: "list" }, [["/verbinden", "Verbindet Discord mit dem Huhn auf Twitch"], ["/huhn", "Zeigt das eigene Huhn oder das von jemand anderem"], ["/füttern", "Einmal am Tag 25 Körner"], ["/hüte, /kaufen, /hut", "Hüte ansehen, kaufen und aufsetzen"], ["/expedition", "Schickt das Huhn auf Reisen"], ["/päckchen", "Jeden Tag vier Sammelkarten"], ["/karten, /tauschen", "Karten ansehen und tauschen"], ["/challenge, /accept", "Marelle Card Game: zwei kämpfen mit ihren Karten gegeneinander"], ["/top", "Die Bestenliste"], ["/live", "Läuft ein Stream, und was war los?"]].map(([command, text]) =>
        el("li", {}, el("code", {}, command), el("span", { className: "grow" }, text)))),
      el("p", { className: "soft below" }, `${d.people === 1 ? "Eine Person hat" : `${d.people} Leute haben`} ihr Huhn schon verbunden. Was die Leute auf Discord sonst schreiben, liest der Bot nicht.`)),
    el("div", { className: "card row" }, el("div", { className: "grow" }, el("h2", {}, "Verbindung"), el("p", { className: "soft" }, `Verbunden als ${d.name}.`)),
      el("button", { className: "btn danger", onclick: () => { if (confirm("Discord wirklich trennen?")) { discordPlaces = null; act("DELETE", "discord", undefined, "Getrennt"); } } }, "Trennen")),
  ];
};

// ---- Trading cards: pictures of the streamer from the stream ----

function gameCard(d, save) {
  const guild = discordPlaces?.find((g) => g.id === d.guild);
  return el("div", { className: "card" }, el("div", { className: "row" }, el("h2", { className: "grow flat" }, "⚔️ Marelle Card Game"),
      !guild && el("button", { className: "btn", onclick: loadPlaces }, "Kanal wählen")),
    el("p", { className: "soft below" }, `Mit /challenge fordert man jemanden heraus, mit /accept nimmt man an. Jeder nimmt bis zu 5 seiner Karten ins Deck, dann spielen beide gleichzeitig eine Karte. Der Bot lost einen Wert aus (LP, AGS, Charisma, Dummheit, Motivation oder Hotness), der höhere gewinnt die Runde, die andere Karte ist raus. Wer zuerst 3 Runden gewinnt oder als Letzter noch Karten hat, gewinnt. Im Album verliert dabei niemand etwas.`),
    el("p", { className: "below" }, d.game ? `Nur in: ${d.game_place || "einem Kanal"}` : "Geht gerade in jedem Kanal."),
    guild && el("div", { className: "choices below" },
      el("button", { className: "choice", "aria-pressed": String(!d.game), onclick: () => save({ game: "", game_place: "" }, "Das Kartenspiel geht jetzt überall") }, "Überall"),
      guild.channels.map((c) => el("button", { className: "choice", "aria-pressed": String(c.id === d.game), onclick: () => save({ game: c.id, game_place: `#${c.name}` }, `Das Kartenspiel geht jetzt nur in #${c.name}`) }, `#${c.name}`))));
}

let cardTest = null;   // what "Jetzt testen" brought back: the cut-out camera and a card made from it
const CROP = [["crop_x", "Von links (%)"], ["crop_y", "Von oben (%)"], ["crop_w", "Breite (%)"], ["crop_h", "Höhe (%)"]];
const RARE = { common: "Gewöhnlich", rare: "Selten", epic: "Episch", legendary: "Legendär" };

function cardsCard(d, save) {
  const crop = () => CROP.map(([id], i) => Math.min(100, Math.max(0, Number(String(value(id, d.shots.crop[i])).replace(",", ".")) || 0)));
  const test = async () => {
    try { cardTest = await call("POST", "discord/cards/test", { crop: crop() }); render(); } catch (error) { toast(error.message); }
  };
  return el("div", { className: "card form" }, el("div", { className: "row" }, toggle(d.cards, "Sammelkarten", () => save({ cards: !d.cards })), el("h2", { className: "grow flat" }, "🃏 Sammelkarten von Marelle")),
    el("p", { className: "soft below" }, `Während des Streams holt der Bot ab und zu ein Bild vom Stream und schneidet die Kamera aus. Nach dem Stream werden 8 davon zu Karten mit Titel und sechs Werten (LP, AGS, Charisma, Dummheit, Motivation, Hotness): 1 legendär, 1 episch, 2 selten, 4 gewöhnlich. Danach kann jeder auf Discord einmal /päckchen öffnen und bekommt 4 davon, bis der nächste Stream startet. Bilder in diesem Stream bisher: ${d.shots.taking}. Gesammelt: ${d.card.cards} Karten bei ${d.card.collectors} ${d.card.collectors === 1 ? "Person" : "Leuten"}.`),
    el("h2", { className: "below" }, "Wo ist die Kamera im Bild?"),
    el("p", { className: "soft" }, "In Prozent vom ganzen Bild. Mit „Jetzt testen“ siehst du sofort, was der Bot ausschneidet. Das geht nur, während der Stream läuft."),
    el("div", { className: "row below" }, CROP.map(([id, label], i) => field(id, label, { type: "number", small: true }, String(d.shots.crop[i])))),
    el("div", { className: "row below" }, el("button", { className: "btn", onclick: test }, "Jetzt testen"), el("button", { className: "btn main", onclick: () => save({ crop: crop() }, "Gespeichert") }, "Bereich speichern")),
    cardTest && el("div", { className: "row below cardTest" }, el("img", { src: cardTest.face, alt: "Ausgeschnittene Kamera", width: 300 }), el("img", { src: cardTest.card, alt: "So sieht eine Karte aus", width: 200 })),
    d.shots.cards.length > 0 && el("h2", { className: "below" }, "Die Karten vom letzten Stream"),
    d.shots.cards.length > 0 && el("p", { className: "soft" }, "Gefällt dir ein Titel nicht, schreib einen neuen hin. Wer die Karte schon hat, sieht danach auch den neuen."),
    el("div", { className: "cardGrid below" }, d.shots.cards.map((c) => el("div", { className: "cardShot" },
      el("img", { src: c.image, alt: c.title, loading: "lazy" }),
      el("p", { className: "soft" }, `${RARE[c.rarity]} · ${c.values}`),
      field(`title_${c.id}`, "Titel", { max: 40 }, c.title),
      el("button", { className: "btn", onclick: () => act("PUT", `discord/cards/${c.id}`, { title: String(value(`title_${c.id}`, c.title)) }, "Neuer Titel ist drauf") }, "Titel speichern")))));
}
