"use strict";
// "Alle Befehle": every chat command and who may use it, always as it is set right now (backend/app/twitch_bot.py decides).
// A test checks that no command of the bot is missing here. Uses el, all, parse, state, render from bot.js.
const RANKS = ["alle", "follower", "subs", "vips", "mods"];
const WHO_MAY = { alle: "Alle", follower: "Follower", subs: "Subs", vips: "VIPs", mods: "Nur Mods" };
let seeAs = "";   // "" shows everything, otherwise only what this group may use

/** [title, [[command, what it does, who, why it does not work right now], ...]] */
function commandList() {
  const s = state, effects = s.fx.chat ? s.who : "mods";
  const songs = !s.songs.connected ? "Spotify ist nicht verbunden" : !s.songs.on && "Songwünsche sind aus", chickens = !s.flock.on && "Hühner sind aus", hats = chickens || (!s.hats.on && "Der Hut-Laden ist aus");
  return [
    ["✨ Effekte und Sounds", [
      ["!effekte", "Zeigt die Namen aller Effekte.", effects === "mods" ? "mods" : "alle"], ["!sounds", "Zeigt die Namen aller Sounds.", effects === "mods" ? "mods" : "alle"],
      ["!sound NAME", "Spielt einen Sound. Der Anfang vom Namen reicht.", effects],
      ["!party", "Startet die Party. Auch mit Länge: !party 90 oder !party 2m", s.party.who],
      ["!drücken", "Drückt den roten Knopf, wenn er im Stream erscheint. Was dann passiert, weiß niemand.", "alle"],
      ["!marelle", "Rüdiger Rührei erklärt, wer Marelle ist, und fragt, was das soll.", "alle", !s.marelle.on && "!marelle ist aus"],
      ["!of", `Lieber nicht. Das SEK kommt${s.of.timeout ? ", und danach gibt es 600 Sekunden Timeout" : ""}.`, "alle", !s.of.on && "!of ist aus"],
      ["!pegel", "Sagt, wie hoch die Eskalation steht und was bis zur nächsten Stufe fehlt.", "alle", !s.escalation.on && "Die Eskalation ist aus"]]],
    ["🎵 Musik und Vorlesen", [
      ["!song", "Sagt, welches Lied gerade läuft.", "alle", songs], ["!song TITEL", "Wünscht ein Lied.", s.songs.who, songs],
      ["!tts TEXT", "Eine Stimme liest den Text im Stream vor.", s.tts.who, !s.tts.on && "Vorlesen ist aus"]]],
    ["🐔 Hühner", [
      ["!tanz", "Dein Huhn tanzt.", "alle", chickens], ["!spring", "Dein Huhn springt.", "alle", chickens],
      ["!lurk", "Dein Huhn schläft unter einer Decke, bis du wieder schreibst.", "alle", chickens],
      ["!duell @NAME", "Dein Huhn kämpft gegen ein anderes.", "alle", chickens], ["!snipe @NAME", "Ein Jäger schießt das Huhn ab, dazu gibt es 10 Sekunden Timeout. Vorsicht bei Mods, und niemals auf Küken!", "alle", chickens], ["!nuklear", "Ein zufälliges Huhn wird riesengroß und explodiert.", "alle", chickens || (!s.flock.nuke && "Nuklear ist aus")], ["!grillen", "Dein Huhn grillt. Die anderen holen sich mit !wurst eine Wurst. Zu viele !grillen, und es brennt.", "alle", chickens || (!s.flock.grill && "Grillen ist aus")], ["!wurst", "Holt dir eine Wurst vom Grill. Das macht Freunde.", "alle", chickens || (!s.flock.grill && "Grillen ist aus")], ["!freunde", "Zeigt deine Freunde und Feinde.", "alle", chickens || (!s.flock.friends && "Freundschaften sind aus")], ["!trinken", "Dein Huhn trinkt einen Shot. Mit !trinken NAME stoßt ihr zusammen an. Fünf zu schnell hintereinander, und es kommt der Zug.", "alle", chickens || (!s.flock.drink && "Trinken ist aus")], ["!heirate @NAME", "Macht einen Heiratsantrag.", "alle", chickens], ["!ja", "Nimmt einen Antrag an.", "alle", chickens],
      ["!nein", "Lehnt einen Antrag ab.", "alle", chickens], ["!scheidung", "Beendet deine Ehe.", "alle", chickens],
      ["!liebe", "Zeigt, wie lange du schon mit wem verheiratet bist. Auch für andere: !liebe NAME", "alle", chickens],
      ["!ei", "Ihr legt ein Ei. Schreibt der Chat genug, schlüpft ein Küken. Nur für Verheiratete.", "alle", chickens],
      ["!fremdgehen @NAME", "Dein Huhn geht fremd. Nur für Verheiratete.", "alle", chickens], ["!rache", "Wurdest du betrogen, kommt ein Panzer. Danach ist die Ehe vorbei.", "alle", chickens], ["!ducken", "Dein Huhn weicht dem Laser von Huhnzilla aus. !runter und !deckung gehen auch.", "alle", chickens], ["!springen", "Dein Huhn springt, wenn Huhnzilla aufstampft. !hüpfen und !hoch gehen auch.", "alle", chickens], ["!laser", "Dein Huhn ist Huhnzilla? Dann greift es als Nächstes mit dem Laser an.", "alle", chickens], ["!stampfen", "Dein Huhn ist Huhnzilla? Dann stampft es als Nächstes auf.", "alle", chickens], ["!buh", "Verjagt den Fuchs.", "alle", chickens || (!s.flock.fox && "Der Fuchs kommt nicht")]]],
    ["🎩 Hüte", [
      ["!körner", "Zeigt deine Körner und deine Hüte.", "alle", hats], ["!hüte", "Zeigt alle Hüte und was sie kosten.", "alle", hats], ["!kaufen NAME", "Kauft einen Hut und setzt ihn deinem Huhn auf.", "alle", hats],
      ["!hut NAME", "Setzt einen von deinen Hüten auf. Abnehmen: !hut ab", "alle", hats], ["!claim", "Schnappt dir den geheimen Hut, der gerade durchs Bild fliegt.", "alle", hats || (!s.hats.secret && "Geheime Hüte sind aus")]]],
    ["🎉 Mitmachen", [
      ["!los", "Macht bei der Verlosung mit.", s.raffle.who, !s.raffle.open && "Gerade läuft keine Verlosung"], ["!ziel", "Zeigt, wie weit das gemeinsame Ziel ist.", "alle", !s.goal.on && "Das Ziel ist aus"],
      ["!zitat", "Zeigt ein Zitat. Mit Nummer ein bestimmtes: !zitat 3", "alle", !s.quotes.length && "Noch keine Zitate"],
      ["!verpasst", "Sagt, was bisher im Stream los war.", "alle", !s.recap.on && "!verpasst ist aus"], ["!geburtstag 14.3.", "Trägt deinen Geburtstag ein. An dem Tag gibt es eine Torte im Stream. Löschen: !geburtstag weg", "alle", !s.birthdays.on && "Geburtstage sind aus"],
      ["!verbinden CODE", "Verbindet dein Huhn mit Discord. Den Code bekommst du dort mit /verbinden. Auf Discord gehen dann /huhn, /füttern, /expedition, /päckchen, /karten, /tauschen, /kaufen und mehr.", "alle", !s.discord.connected && "Discord ist nicht verbunden"],
      ["!stats", "Zeigt deine eigenen Zahlen.", "alle"], ["!top", "Zeigt, wer diesen Monat am meisten geschrieben hat.", "alle"],
      ["!vergissmich", "Löscht deine Zahlen, Hüte, Karten und deinen Geburtstag und zählt dich nicht mehr.", "alle"], ["!zählmich", "Zählt dich wieder mit.", "alle"], ["!hilfe", "Erklärt kurz, was der Bot kann.", "alle"]]],
    ["💬 Eigene Befehle und Zähler", [
      ...s.commands.map((c) => { const { actions, text } = parse(c.text); return [`!${c.name}`, [...actions.map((a) => { const x = all().find((y) => y.name === a); return `${x.emoji} ${x.label}`; }), text].filter(Boolean).join(" · "), actions.length ? s.who : "alle"]; }),
      ...s.counters.flatMap((c) => [[`!${c.name}`, `Zeigt, wie oft: ${c.emoji} ${c.label}. Bei Mods zählt es dabei eins hoch.`, "alle"], [`!${c.name} -`, `Zählt ${c.label} eins runter. Mit !${c.name} 5 stellst du die Zahl ein.`, "mods"]])]],
    ["⏸️ Pause und Ende", [
      ["!timer 10", "Zählt 10 Minuten runter. Auch mit Text: !timer 5:30 Pause", "mods"], ["!timer hoch", "Zählt ab 0 hoch.", "mods"],
      ["!timer +2", "Gibt 2 Minuten dazu, mit !timer -2 weniger.", "mods"], ["!timer pause", "Hält den Timer an, mit !timer weiter läuft er wieder.", "mods"], ["!timer stopp", "Nimmt den Timer weg.", "mods"],
      ["!kino", "Startet das Clip-Kino. Mit Minuten: !kino 10", "mods"], ["!kino weiter", "Nächster Clip.", "mods"], ["!kino stopp", "Beendet das Clip-Kino.", "mods"],
      ["!huhnzilla", "Ein Huhn wird zum Riesenmonster, und alle kämpfen dagegen. Beenden: !huhnzilla stopp", "mods", chickens],
      ["!gutenacht", "Alle Hühner packen und fahren mit dem Bus weg. Zurückholen: !gutenacht stopp", "mods", chickens],
      ["!abspann", "Alle Namen laufen durchs Bild. Beenden: !abspann stopp", "mods"],
      ["!werbung doku", "Spielt die Tierdoku über die Hühner.", "mods"], ["!werbung news", "Spielt die Nachrichten von Gacker TV.", "mods"],
      ["!werbung trailer", "Spielt den Kanaltrailer. Auch: !werbung marelle und !werbung afterplay", "mods"], ["!werbung stopp", "Beendet die Werbung.", "mods"]]],
    ["🛡️ Für Mods", [
      ["!stopp", "Stoppt sofort alles im Stream.", "mods"], ["!party stopp", "Beendet die Party.", "mods"], ["!skip", "Überspringt das Lied.", "mods", !s.songs.connected && "Spotify ist nicht verbunden"],
      ["!so NAME", "Empfiehlt einen anderen Kanal.", "mods"], ["!erlauben NAME", "Die Person darf eine Minute lang Links schicken.", "mods"],
      ["!verlosung start PREIS", "Startet eine Verlosung.", "mods"], ["!verlosung ziehen", "Zieht, wer gewinnt.", "mods"], ["!verlosung stopp", "Beendet die Verlosung.", "mods"],
      ["!zitat neu TEXT", "Speichert ein Zitat. Löschen: !zitat weg NUMMER", "mods"],
      ["!notiz TEXT", "Merkt sich für !verpasst, was gerade passiert ist. Letzte löschen: !notiz weg", "mods", !s.recap.on && "!verpasst ist aus"],
      ["!befehl neu NAME TEXT", "Macht einen eigenen Befehl. Löschen: !befehl weg NAME", "mods"],
      ["!bot an", "Schaltet den Bot an, mit !bot aus wieder aus.", "mods"], ["!bot subs", "Wer Effekte auslösen darf: alle, follower, subs, vips oder mods.", "mods"], ["!bot pause 60", "So viele Sekunden muss jeder zwischen zwei Effekten warten.", "mods"]]],
  ];
}

function pageHelp() {
  const query = search.trim().toLowerCase().replace(/^!/, ""), may = (who) => !seeAs || RANKS.indexOf(who) <= RANKS.indexOf(seeAs);
  const badge = (who) => el("span", { className: `who w-${who}` }, WHO_MAY[who]);
  const effects = state.fx.chat ? state.who : "mods";
  const names = (title, items) => {
    const found = may(effects) ? items.filter((x) => !state.off.includes(x.name) && `${x.name} ${x.label}`.toLowerCase().includes(query)) : [];
    return found.length > 0 && el("div", { className: "card" }, el("div", { className: "row head" }, el("h2", { className: "grow flat" }, title), badge(effects)),
      el("div", { className: "chips" }, found.map((x) => el("span", { className: "chip", title: x.label }, `${x.emoji} !${x.name}`))));
  };
  const cards = [...commandList().map(([title, rows]) => {
    const found = rows.filter(([command, text, who]) => may(who) && `${command} ${text}`.toLowerCase().includes(query));
    return found.length > 0 && el("div", { className: `card band tone${helpTone(title)}` }, el("h2", {}, title), el("ul", { className: "list" }, found.map(([command, text, who, problem]) =>
      el("li", { className: problem ? "idle" : "" }, el("div", { className: "grow" }, el("code", {}, command), el("div", { className: "soft" }, text), problem && el("div", { className: "why" }, `Geht gerade nicht: ${problem}`)), badge(who)))));
  }), names("Alle Effekte", state.effects), names("Alle Sounds", state.sounds)].filter(Boolean);
  return [
    el("h1", {}, "Alle Befehle"),
    el("p", { className: "soft" }, "Das kann man in den Chat schreiben. Rechts steht, wer es darf. „Subs“ heißt: Subs, VIPs und Mods. Mods dürfen immer alles."),
    !state.on && el("div", { className: "card warn" }, "Der Bot ist aus. Gerade gehen nur die Befehle für Mods."),
    !state.fx.chat && el("div", { className: "card" }, "Effekte und Sounds lösen Zuschauer gerade über Kanalpunkte aus, nicht im Chat. Nur Mods dürfen dafür Befehle schreiben."),
    el("div", { className: "card" }, el("h2", {}, "Was darf …"), el("div", { className: "chips" }, [["", "Alles zeigen"], ["alle", "jeder Zuschauer"], ["follower", "ein Follower"], ["subs", "ein Sub"], ["vips", "ein VIP"], ["mods", "ein Mod"]].map(([id, label]) =>
      el("button", { id: `see-${id || "all"}`, className: "btn small", "aria-pressed": String(seeAs === id), onclick: () => { seeAs = id; render(); } }, label)))),
    el("input", { id: "search", type: "search", value: search, placeholder: "Befehl suchen …", "aria-label": "Befehl suchen", oninput: (e) => { search = e.target.value; render(); } }),
    el("p", {}, el("br")),
    ...(cards.length ? cards : [el("p", { className: "soft" }, "Nichts gefunden.")]),
  ].filter(Boolean);
}
