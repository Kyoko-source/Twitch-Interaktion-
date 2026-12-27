import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";

const SHOTS = process.env.BOT_SHOTS;

const START = new Date("2026-12-15T18:00:00").getTime() / 1000;
function numbers(query) {
  const span = query.get("span"), stream = query.get("stream") || "s2", first = stream === "s1";
  const totals = { messages: first ? 900 : 1284, chatters: 41, new: 6, mods: 18, average: 23, peak: 37, effects: 64, sounds: 31, rewards: 22, commands: 9, songs: 12, tts: 14, videos: 3, follows: 5, subs: 2, gifts: 0, bits: 300, raids: 1, streams: 1 };
  const writers = ["Mia<b>", "Ben", "Kyoko", "EinSehrLangerTwitchNameDerNichtPasst"].map((name, n) => ({ name, messages: 240 - n * 55, actions: 20 - n * 3 }));
  return {
    now: START + 99999, since: START - 9 * 86400, range: span, stream: span === "stream" ? stream : "", problem: "",
    streams: [{ id: "s2", start: START, end: START + 4 * 3600, title: "Horror mit <i>Marelle</i>", game: "After Play", live: false }, { id: "s1", start: START - 86400, end: START - 80000, title: "", game: "", live: false }],
    totals, before: span === "stream" && !first ? { ...totals, messages: 1000, peak: 40, new: 6 } : null,
    curve: span === "stream" ? Array.from({ length: 48 }, (_, i) => ({ at: START + i * 300, messages: Math.round(30 + 24 * Math.sin(i / 5) + (i % 3) * 6), viewers: i === 20 ? null : Math.round(12 + i / 2) }))
      : Array.from({ length: 7 }, (_, i) => ({ day: `2026-12-${10 + i}`, messages: [0, 120, 0, 900, 0, 1284, 12][i] })),
    top: { effect: [{ name: "🍕 Pizza", n: 21 }, { name: "🎉 Konfetti", n: 14 }, { name: "🐔 Hühner", n: 3 }], sound: [{ name: "Tuturu", n: 17 }], song: [{ name: "Rammstein – Sonne", n: 2 }], reward: [], command: [], video: [], raid: [] },
    writers, doers: writers,
    mods: [{ name: "Moni", n: 20 }, { name: "Bot", n: 1 }],
    log: [...Array.from({ length: 20 }, (_, i) => ({ id: 50 - i, at: START + 9000 - i * 60, mod: "Moni", action: i % 2 ? "Timeout" : "Befehl", target: i % 2 ? "Troll" : "", detail: i % 2 ? "10 Minuten, nervt" : "!bot pause 30" })), { id: 1, at: START, mod: "Bot", action: "Nachricht gelöscht", target: "Spammer", detail: "Link" }],
  };
}

async function server(page) {
  const calls = [];
  const state = {
    me: "einsmarello", channel: "einsmarello", bot: "magical_kyoko_", connected: true, reason: "", on: true, who: "alle", pause: 60, off: [],
    commands: [{ name: "discord", text: "Komm vorbei: https://example.org" }],
    effects: [{ name: "konfetti", label: "konfetti", emoji: "🎉" }, { name: "huehner", label: "hühner", emoji: "🐔" }, { name: "pizza", label: "pizza", emoji: "🍕" }],
    sounds: [{ name: "tuturu", label: "Tuturu", emoji: "🎀", dur: 1 }, { name: "kgf", label: "KGF", emoji: "😈", dur: 21 }],
    counters: [{ name: "tode", label: "Tode", emoji: "💀", value: 3, show: true }], corner: "oben-links", quotes: [{ n: 1, text: "Das war <i>Absicht</i>", at: 1 }], timers: [],
    welcome: { on: false, text: "Willkommen, {name}!", action: "" }, entrances: [], guard: { links: false, spam: false, allowed: ["twitch.tv"] }, guardProblem: "", needsRights: true,
    songs: { on: true, who: "alle", pause: 120, connected: false, account: "", since: 0, clientId: "", redirect: "https://my-aviary.de/api/bot/spotify/callback" },
    party: { who: "mods", seconds: 60, volume: 80, filter: "mittel", parts: ["ball", "beams", "sparkles", "word", "chickens", "music"], palette: "bunt", tempo: "normal", left: 0, problem: "" },
    sizes: { counters: 100, song: 100, goal: 100, raffle: 100, draw: 100, video: 100, words: 100, effects: 100, combo: 100, flock: 100 },
    combo: { on: false, start: 5, best: { n: 23, name: "KEKW<b>" } },
    flock: { on: false, max: 20, sleep: 5, fox: true, fox_minutes: 20, timeout: true, police: true, snipe_pause: 60, nuke: true, nuke_pause: 10, drink: true, drink_pause: 5, drink_fast: 30, train_pause: 10, grill: true, grill_pause: 10, grill_fire: 5, friends: true, night: false, star: true, funeral: true, bits: true, karaoke: true, ufo: true, ufo_minutes: 30, zilla: true, zilla_minutes: 90, zilla_seconds: 9, zilla_music: 60, shield: true, birds: 0, canTimeout: false, problem: "" },
    hats: { on: false, message: 5, bits: 100, sub: 250, secret: true, minutes: 90, people: 3, bought: 2, panel: false, flying: false },
    raid: { on: true, volume: 80, busy: false }, giant: { busy: false }, chaos: { now: "", problem: "", best: 12500, zombies: 31 },
    of: { on: true, pause: 300, timeout: true, busy: false },
    marelle: { on: true, pause: 120, x: 50, y: 45, size: 50, busy: false },
    escalation: { on: false, full: 2500, sub: 250, cool: 10, side: "links", always: true, volume: 80, level: 3, part: 0.4, missing: 122, points: 510, top: [["Mia<b>", "500 Bits", 500]], rounds: 0, busy: false, donations: { saved: false, connected: false, problem: "" }, stages: Array.from({ length: 10 }, (_, i) => ({ n: i + 1, name: `STUFE<b>${i}`, cost: (i + 1) * 100, seconds: 9 })) },
    birthdays: { on: true, people: 2, next: [{ name: "Mia<b>", day: "17. Dezember", today: true }, { name: "Ben", day: "14. März", today: false }], cake: false },
    recap: { on: true, live: true, items: [{ id: "n", at: 900, text: "Der <i>Keller</i> ist offen", note: true }, { id: "r", at: 800, text: "🚌 Raid von Kollegin mit 12 Leuten", note: false }] },
    quiet: { on: false, minutes: 5, polls: true, builtin: true, own: [], asking: false },
    discord: { trips: true, cards: true, roles: false, paper: false, friends: true, friends_count: { pairs: 3, friends: 2, enemies: 1 }, shots: { taking: 2, crop: [0, 0, 18.3, 22.2], cards: [{ id: "s1", title: "Die <b>Unbesiegbare", rarity: "legendary", lp: 180, ags: 95, image: "/bot/huhn/x.png" }] }, vote: { open: false, games: [], won: [], played: ["After Play", "Phasmophobia"] }, trip: { away: 2, waiting: 3 }, card: { collectors: 4, cards: 61 }, role: { regular: 3, hats: 1, duel: 1 }, announce: false, report: true, guild: "", channel: "", place: "", ping: "", connected: false, name: "", people: 0, problem: "", invite: "" },
    stats: { summary: true }, goal: { on: false, target: 300, label: "Gemeinsames Ziel", action: "konfetti", place: "oben", n: 42 },
    raffle: { who: "alle", id: "", open: false, prize: "", names: [], winner: "" },
    tts: { on: true, who: "mods", voice: "kerstin", volume: 80, blocked: [] },
    video: { on: true, seconds: 30, volume: 50, small: false },
    fx: { chat: true, points: false, cooldowns: { pizza: 300 }, problem: "", shown: 0 },
    ad: null, ads: [{ id: "kanaltrailer", label: "Kanaltrailer", seconds: 137 }, { id: "after-play", label: "After Play Trailer", seconds: 103 }],
    cinema: { minutes: 10, mute: true, hidden: [], run: null, problem: "" }, credits: { ending: "Danke!", speed: "normal" },
    clock: { mode: "down", seconds: 600, label: "", place: "oben-rechts", action: "konfetti", run: null },
    rewards: [], points: { connected: false, reason: "" },
    recent: [{ at: 990, name: "Mia<b>", text: "!pizza" }], now: 1000,
  };
  let polls = 0;
  await page.route("**/api/bot/**", (route) => {
    const request = route.request(), path = new URL(request.url()).pathname.replace("/api/bot/", ""), body = request.postDataJSON();
    if (path === "login") return route.fulfill({ json: { key: "k", url: "https://www.twitch.tv/activate?device-code=ABCD", code: "ABCD", interval: 0.2 } });
    if (path === "login/k") { polls += 1; return route.fulfill({ json: polls < 2 ? { waiting: true } : { token: "geheim", name: "einsmarello" } }); }
    if (request.headers().authorization !== "Bearer geheim") return route.fulfill({ status: 401, json: { detail: "Bitte neu anmelden." } });
    if (path !== "state") calls.push([request.method(), path, body]);
    if (path.startsWith("connect/")) return route.fulfill({ json: { key: "c", url: "https://www.twitch.tv/activate?device-code=WXYZ", code: "WXYZ", interval: 1 } });
    if (path === "login/c") { state.points.connected = true; return route.fulfill({ json: { connected: "x" } }); }
    if (path === "spotify/connect") {
      if (body.client_id !== "abc") return route.fulfill({ status: 400, json: { detail: "Das ist keine Client ID." } });
      Object.assign(state.songs, { connected: true, account: "Marelle", since: 5 });
      return route.fulfill({ json: { url: "https://accounts.spotify.com/authorize?x=1" } });
    }
    if (path === "stats" && request.method() === "GET") return route.fulfill({ json: numbers(new URL(request.url()).searchParams) });
    if (path === "stats") state.stats = body;
    if (path === "party") Object.assign(state.party, "on" in body ? { left: body.on ? 60 : 0 } : body);
    if (path === "ad") state.ad = body.video ? { id: 1, label: "Kanaltrailer", left: 160 } : null;
    if (path === "clock" && !body.do) Object.assign(state.clock, body);
    if (path === "clock" && body.do === "start") state.clock.run = { id: "a", mode: state.clock.mode, label: state.clock.label, zero: state.now + state.clock.seconds, value: null };
    if (path === "clock" && body.do === "pause") Object.assign(state.clock.run, { zero: null, value: 100 });
    if (path === "clock" && body.do === "stop") state.clock.run = null;
    if (path === "cinema" && !body.do) Object.assign(state.cinema, body);
    if (path === "cinema" && body.do) state.cinema.run = body.do === "stop" ? null : { id: "c", until: 0, clip: { key: "k", id: "Slug", title: "Das <i>war</i> knapp", by: "Mia", seconds: 30 } };
    if (path === "cinema" && body.do === "hide") state.cinema.hidden = [{ id: "Slug", title: "Das <i>war</i> knapp" }];
    if (path === "credits" && "ending" in body) state.credits = body;
    if (path === "sizes") state.sizes = body;
    if (path === "hats/panel") state.hats.panel = true;
    if (path === "flock" || path === "combo" || path === "hats") Object.assign(state[path], body);
    if (path === "discord/places") return route.fulfill({ json: [{ id: "100000000000000001", name: "Marelles <b>Stall", channels: [{ id: "100000000000000002", name: "stream-info" }, { id: "100000000000000003", name: "chat" }], roles: [{ id: "100000000000000004", name: "Stream-Ping" }] }] });
    if (path === "discord/token") {
      if (body.token === "falsch") return route.fulfill({ status: 400, json: { detail: "Das ist kein Bot-Token." } });
      Object.assign(state.discord, { connected: true, name: "Fyoko", invite: "https://discord.com/oauth2/authorize?client_id=5&scope=bot" });
    }
    if (path === "discord" && request.method() === "PUT") {
      if (body.roles && !state.discord.roles && !state.mayRoles) { state.mayRoles = true; return route.fulfill({ status: 400, json: { detail: "Der Bot darf noch keine Rollen vergeben." } }); }
      Object.assign(state.discord, body);
    }
    if (path === "discord/vote") state.discord.vote = request.method() === "DELETE" ? { ...state.discord.vote, open: false, won: [state.discord.vote.games[0].name] } : { ...state.discord.vote, open: true, won: [], games: body.games.map((name, i) => ({ name, n: 3 - i })) };
    if (path === "birthdays" || path === "recap" || path === "quiet") Object.assign(state[path], body);
    if (path === "quiet/questions") state.quiet.own = [{ id: "q", text: body.text, options: [body.one, body.two] }];
    if (path === "quiet/ask") state.quiet.asking = true;
    if (path === "birthdays/test") state.birthdays.cake = true;
    if (path === "raid") Object.assign(state.raid, body);
    if (path === "of") Object.assign(state.of, body);
    if (path === "of/test") state.of.busy = true;
    if (path === "marelle") Object.assign(state.marelle, body);
    if (path === "marelle/test") state.marelle.busy = true;
    if (path === "escalation") Object.assign(state.escalation, body);
    if (path === "escalation/test") state.escalation.busy = true;
    if (path === "escalation/donations" && request.method() === "PUT") {
      if (body.token === "falsch") return route.fulfill({ status: 400, json: { detail: "Das ist kein Socket API Token." } });
      state.escalation.donations = { saved: true, connected: true, problem: "" };
    }
    if (path === "giant") state.giant.busy = true;
    if (path === "chaos") state.chaos.now = body.what;
    if (path === "raid/test") state.raid.busy = true;
    if (path === "recap/notes") state.recap.items.unshift({ id: "x", at: 950, text: body.text, note: true });
    if (path === "combo/reset") state.combo.best = {};
    if (path === "goal") Object.assign(state.goal, body);
    if (path === "raffle" && body.do === "start") Object.assign(state.raffle, { id: "r", open: true, prize: body.prize, names: ["Mia<b>", "Ben"] });
    if (path === "raffle" && body.do === "draw") Object.assign(state.raffle, { open: false, winner: "Ben" });
    if (path === "raffle" && body.do === "stop") Object.assign(state.raffle, { id: "", open: false, names: [], winner: "" });
    if (path === "raffle" && body.who) state.raffle.who = body.who;
    if (path === "tts" || path === "video") state[path] = body;
    if (path === "fx") Object.assign(state.fx, body);
    if (path === "cooldown") state.fx.cooldowns[body.name] = body.seconds;
    if (path === "switch-all") state.off = body.on ? [] : state[body.kind].map((x) => x.name);
    if (path === "songs") Object.assign(state.songs, body);
    if (path === "counters/tode") state.counters[0].value += body.add || 0;
    if (path === "timers") state.timers = [{ ...body, id: "a" }];
    if (path === "quotes") return route.fulfill({ status: 400, json: { detail: "Zu lang." } });
    if (path === "welcome" || path === "guard") state[path] = body;
    if (path === "entrances") state.entrances = [body];
    if (path === "rewards") state.rewards = [{ id: "r", ...body }];
    if (path === "settings") Object.assign(state, body);
    if (path === "switch") state.off = body.on ? state.off.filter((n) => n !== body.name) : [...state.off, body.name];
    if (path === "commands") {
      if (body.name === "pizza") return route.fulfill({ status: 400, json: { detail: "!pizza ist schon vergeben." } });
      state.commands = [...state.commands.filter((c) => c.name !== body.old), { name: body.name, text: body.text }];
    }
    if (path.startsWith("commands/")) state.commands = state.commands.filter((c) => c.name !== path.slice(9));
    return route.fulfill({ json: path === "fire" || path === "tts/say" || path === "video/show" || path === "logout" ? { ok: true } : state });
  });
  return { calls, state };
}

test.use({ viewport: { width: 1080, height: 760 } });

test("bot program: sign in, own commands, effects and settings", async ({ page, context }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) => d.accept());
  await context.route("https://www.twitch.tv/**", (route) => route.fulfill({ body: "Twitch" }));
  const { calls, state } = await server(page);
  const shot = async (name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
  await page.goto("/bot/index.html");
  await shot("1-login");
  const popup = page.waitForEvent("popup");
  await page.getByRole("button", { name: "Mit Twitch anmelden" }).click();
  expect((await popup).url()).toContain("twitch.tv/activate");
  context.on("page", (p) => p.close());   // a window in front would slow the program down
  await (await popup).close();
  await expect(page.getByRole("heading", { name: "Hallo einsmarello!" })).toBeVisible();
  await expect(page.getByText("Mia<b>", { exact: true })).toBeVisible();
  await shot("2-start");
  await page.getByRole("switch", { name: "Bot an oder aus" }).click();
  await expect(page.getByText("Der Bot ist aus", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Alles stoppen" }).click();

  await page.getByRole("button", { name: "Eigene Befehle" }).click();
  await page.getByRole("button", { name: "Neuer Befehl" }).click();
  await page.locator("#name").pressSequentially("!pizza");
  await page.locator("#add-effect").selectOption("konfetti");
  await page.locator("#add-sound").selectOption("tuturu");
  await page.locator("#text").pressSequentially("GG");
  await page.getByRole("button", { name: "Name des Zuschauers" }).click();
  await expect(page.locator(".chat")).toContainText("magical_kyoko_: GG Mia");
  await page.locator("#save").click();
  await expect(page.getByRole("alert")).toHaveText("!pizza ist schon vergeben.");
  await page.locator("#name").fill("sieg");
  await shot("3-editor");
  await page.locator("#save").click();
  await expect(page.locator(".list li")).toHaveCount(2);
  await shot("4-befehle");
  await page.getByRole("button", { name: "!sieg ändern" }).click();
  await expect(page.locator(".chip")).toHaveCount(2);
  await expect(page.locator("#text")).toHaveValue("GG {name}");
  await page.getByRole("button", { name: "Abbrechen" }).click();
  await page.getByRole("button", { name: "!discord löschen" }).click();
  await expect(page.locator(".list li")).toHaveCount(1);

  await page.getByRole("button", { name: "Effekte & Sounds" }).click();
  await page.getByRole("switch", { name: "KGF im Chat erlauben" }).click();
  await expect(page.getByRole("switch", { name: "KGF im Chat erlauben" })).toHaveAttribute("aria-checked", "false");
  await shot("5-effekte");
  await page.getByLabel("Suchen").pressSequentially("hühn");
  await expect(page.locator(".tile")).toHaveCount(1);
  await page.getByRole("button", { name: "hühner jetzt im Stream" }).click();

  await page.getByRole("button", { name: "Einstellungen" }).click();
  await expect(page.getByRole("button", { name: /^Follower/ })).toBeVisible();
  await page.getByRole("button", { name: /^Subs/ }).click();
  await page.getByRole("button", { name: /^5 Minuten/ }).click();
  await expect(page.getByRole("button", { name: /^5 Minuten/ })).toHaveAttribute("aria-pressed", "true");
  await shot("6-einstellungen");
  await page.getByRole("button", { name: "Anderes Konto nehmen" }).click();
  await expect(page.getByRole("heading", { name: "Das neue Bot-Konto verbinden" })).toBeVisible();
  await page.getByRole("button", { name: "Zurück" }).click();
  expect(calls.pop()[1]).toBe("connect/new-bot");
  expect(calls).toEqual([
    ["PATCH", "settings", { on: false }], ["POST", "fire", { name: "stopp" }],
    ["POST", "commands", { name: "pizza", text: "!konfetti !tuturu GG {name}", old: "" }],
    ["POST", "commands", { name: "sieg", text: "!konfetti !tuturu GG {name}", old: "" }], ["DELETE", "commands/discord", null],
    ["POST", "switch", { name: "kgf", on: false }], ["POST", "fire", { name: "huehner" }],
    ["PATCH", "settings", { who: "subs" }], ["PATCH", "settings", { pause: 300 }],
  ]);
  expect(state.pause).toBe(300);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Hallo einsmarello!" })).toBeVisible();   // stays signed in
  await page.getByRole("button", { name: "Einstellungen" }).click();
  await page.getByRole("button", { name: "Abmelden" }).click();
  await expect(page.getByRole("button", { name: "Mit Twitch anmelden" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("bot program: every extra has its own simple page", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) => d.accept());
  const { calls } = await server(page);
  const shot = async (name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
  const button = (name) => page.getByRole("button", { name, exact: true });
  await page.addInitScript(() => localStorage.setItem("bot.session", "geheim"));
  await page.goto("/bot/index.html");
  await button("Extras").click();
  await shot("7-extras");
  await page.locator("#extra-counters").click();
  await button("Tode plus 1").click();
  await expect(page.locator(".number")).toHaveText("4");
  await page.locator("#label").pressSequentially("Siege");
  await button("Tode plus 1").click();   // a redraw keeps the typed text
  await expect(page.locator(".number")).toHaveText("5");
  await expect(page.locator("#label")).toHaveValue("Siege");
  await shot("8-zaehler");
  await button("Speichern").click();
  await expect(page.locator("#label")).toHaveValue("");
  await button("← Alle Extras").click();
  await page.locator("#extra-quotes").click();
  await expect(page.getByText("Das war <i>Absicht</i>")).toBeVisible();
  await page.locator("#text").fill("Neu");
  await button("Speichern").click();
  await expect(page.locator("#toast")).toHaveText("Zu lang.");
  await expect(page.locator("#text")).toHaveValue("Neu");
  await button("← Alle Extras").click();
  await page.locator("#extra-timers").click();
  await page.locator("#text").fill("Discord!");
  await page.locator("#minutes").fill("0");
  await button("Speichern").click();
  await expect(page.locator("#toast")).toHaveText("Bitte 1 bis 240 Minuten eintragen.");
  await page.locator("#minutes").fill("7");
  await button("Speichern").click();
  await expect(page.locator(".list li")).toContainText("alle 7 Minuten");
  await shot("9-nachrichten");
  await page.getByRole("switch").click();
  await expect(page.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  await button("← Alle Extras").click();
  await page.locator("#extra-welcome").click();
  await page.locator("#action").selectOption("konfetti");
  await page.getByRole("switch", { name: "Neue begrüßen" }).click();
  await expect(page.getByRole("switch", { name: "Neue begrüßen" })).toHaveAttribute("aria-checked", "true");
  await expect(page.locator("#action")).toHaveValue("konfetti");
  await page.locator("#login").fill("mia");
  await page.locator("#entrance").selectOption("tuturu");
  await button("Hinzufügen").click();
  await expect(page.locator(".list li")).toContainText("Tuturu");
  await shot("10-begruessung");
  await button("← Alle Extras").click();
  await page.locator("#extra-guard").click();
  await page.locator("#domain").fill("youtube.com");
  await button("Erlauben").click();
  await expect(page.locator(".chip")).toHaveCount(2);
  await page.getByRole("switch", { name: "Fremde Links löschen" }).click();
  await expect(page.getByRole("switch", { name: "Fremde Links löschen" })).toHaveAttribute("aria-checked", "true");
  await shot("11-schutz");
  await button("← Alle Extras").click();
  await page.locator("#extra-points").click();
  await button("Kanalpunkte verbinden").click();
  await expect(page.locator(".code")).toHaveText("WXYZ");
  await shot("12-verbinden");
  await page.locator("#title").fill("Pizza!");
  await page.locator("#reward").selectOption("pizza");
  await button("Anlegen").click();
  await expect(page.locator(".list li")).toContainText("500 Punkte · pizza");
  await shot("13-kanalpunkte");
  const plus = ["PATCH", "counters/tode", { add: 1 }];
  expect(calls).toEqual([
    plus, plus, ["POST", "counters", { label: "Siege", emoji: "", old: "" }], ["POST", "quotes", { text: "Neu" }],
    ["POST", "timers", { id: "", text: "Discord!", minutes: 7, on: true }], ["POST", "timers", { id: "a", text: "Discord!", minutes: 7, on: false }],
    ["PUT", "welcome", { on: true, text: "Willkommen, {name}!", action: "konfetti" }], ["PUT", "entrances", { login: "mia", action: "tuturu" }],
    ["PUT", "guard", { links: false, spam: false, allowed: ["twitch.tv", "youtube.com"] }], ["PUT", "guard", { links: true, spam: false, allowed: ["twitch.tv", "youtube.com"] }],
    ["POST", "connect/channel", null], ["POST", "login/c", null], ["POST", "rewards", { title: "Pizza!", cost: 500, action: "pizza" }],
  ]);
  expect(errors).toEqual([]);
});

test("bot program: loads a new version by itself, but not while typing", async ({ page }) => {
  await server(page);
  await page.clock.install();
  await page.addInitScript(() => localStorage.setItem("bot.session", "geheim"));
  let css = "/* 1 */";
  const first = page.waitForResponse("**/bot/extras.js");
  await page.route("**/bot/bot.css", (route) => route.fulfill({ contentType: "text/css", body: css }));
  await page.goto("/bot/index.html");
  await first;
  await page.locator("#nav-extras").click();
  await page.locator("#extra-quotes").click();
  await page.waitForTimeout(500);
  await page.locator("#text").fill("Halb fertig");
  css = "/* 2 */";
  await page.evaluate(() => { window.old = true; });
  await page.clock.runFor(125000);
  await page.waitForTimeout(500);
  await expect(page.locator("#text")).toHaveValue("Halb fertig");
  await page.getByRole("button", { name: "Abbrechen" }).click();
  await page.clock.runFor(125000);
  await page.waitForFunction(() => !window.old, null, { polling: 100 });
});

test("bot program: song requests with Spotify", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const { calls } = await server(page);
  const shot = async (name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
  await page.addInitScript(() => localStorage.setItem("bot.session", "geheim"));
  await page.goto("/bot/index.html");
  await page.locator("#nav-extras").click();
  await page.locator("#extra-songs").click();
  await page.getByRole("button", { name: "callback kopieren" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("https://my-aviary.de/api/bot/spotify/callback");
  await shot("14-spotify");
  await page.locator("#clientId").fill("falsch");
  await page.getByRole("button", { name: "Verbinden", exact: true }).click();
  await expect(page.locator("#toast")).toHaveText("Das ist keine Client ID.");
  await page.locator("#clientId").fill("abc");
  await page.getByRole("button", { name: "Verbinden", exact: true }).click();
  await page.getByRole("button", { name: "Link kopieren" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("https://accounts.spotify.com/authorize?x=1");
  await expect(page.getByText("Verbunden mit Marelle")).toBeVisible();
  await page.getByRole("button", { name: "Alle 5 Minuten" }).click();
  await expect(page.getByRole("button", { name: "Alle 5 Minuten" })).toHaveAttribute("aria-pressed", "true");
  await shot("15-songs");
  expect(calls.at(-1)).toEqual(["PUT", "songs", { on: true, who: "alle", pause: 300 }]);
});

test("bot program: reading aloud", async ({ page }) => {
  const { calls } = await server(page);
  await page.addInitScript(() => localStorage.setItem("bot.session", "geheim"));
  await page.goto("/bot/index.html");
  await page.locator("#nav-extras").click();
  await page.locator("#extra-tts").click();
  await page.locator("#say").fill("Hallo Marelle");
  await page.getByRole("button", { name: "Vorlesen", exact: true }).click();
  await expect(page.locator("#toast")).toHaveText("Wird im Stream vorgelesen");
  await expect(page.locator("#say")).toHaveValue("");
  await page.getByRole("button", { name: "Thorsten" }).click();
  await page.locator("#word").fill("käse");
  await page.getByRole("button", { name: "Sperren", exact: true }).click();
  await expect(page.locator(".chip")).toHaveCount(1);
  if (SHOTS) { await page.setViewportSize({ width: 1080, height: 1250 }); await page.screenshot({ path: `${SHOTS}/16-tts.png` }); }
  const tts = { on: true, who: "mods", voice: "thorsten", volume: 80 };
  expect(calls).toEqual([["POST", "tts/say", { text: "Hallo Marelle" }], ["PUT", "tts", { ...tts, blocked: [] }], ["PUT", "tts", { ...tts, blocked: ["käse"] }]]);
});

test("bot program: shared videos", async ({ page }) => {
  const { calls } = await server(page);
  await page.addInitScript(() => localStorage.setItem("bot.session", "geheim"));
  await page.goto("/bot/index.html");
  await page.locator("#nav-extras").click();
  await page.locator("#extra-video").click();
  await page.locator("#link").fill("https://youtu.be/jNQXAC9IVRw");
  await page.getByRole("button", { name: "Zeigen", exact: true }).click();
  await expect(page.locator("#toast")).toHaveText("Das Video startet gleich im Stream");
  await page.getByRole("button", { name: "Klein unten rechts" }).click();
  await expect(page.getByRole("button", { name: "Klein unten rechts" })).toHaveAttribute("aria-pressed", "true");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/17-video.png` });
  expect(calls).toEqual([["POST", "video/show", { text: "https://youtu.be/jNQXAC9IVRw" }], ["PUT", "video", { on: true, seconds: 30, volume: 50, small: true }]]);
});

test("bot program: effects by channel points with their own pause", async ({ page }) => {
  const { calls, state } = await server(page);
  Object.assign(state.points, { connected: true });
  await page.addInitScript(() => localStorage.setItem("bot.session", "geheim"));
  await page.goto("/bot/index.html");
  await page.locator("#nav-effects").click();
  await expect(page.locator(".pause")).toHaveCount(0);
  await page.getByRole("button", { name: "Effekte: alle aus" }).click();
  await page.getByRole("switch", { name: "pizza im Chat erlauben" }).click();
  await page.getByRole("switch", { name: "Mit Kanalpunkten" }).click();
  await expect(page.getByText("Twitch wird gerade angepasst: 0 von 3")).toBeVisible();
  await expect(page.locator("#pause-pizza")).toHaveValue("300");
  await expect(page.locator("#pause-konfetti")).toHaveCount(0);
  await page.locator("#pause-tuturu").selectOption("600");
  await expect(page.locator("#pause-tuturu")).toHaveValue("600");
  state.fx.shown = 3;
  await page.getByRole("switch", { name: "Mit Befehl im Chat" }).click();
  await expect(page.getByText("3 Belohnungen sind bei Twitch sichtbar.")).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/18-effekte-punkte.png` });
  expect(calls).toEqual([
    ["POST", "switch-all", { kind: "effects", on: false }], ["POST", "switch", { name: "pizza", on: true }], ["PUT", "fx", { chat: true, points: true }],
    ["POST", "cooldown", { name: "tuturu", seconds: 600 }], ["PUT", "fx", { chat: false, points: true }]]);
});

test("statistics: numbers, curves and everything the mods did", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => localStorage.setItem("bot.session", "geheim"));
  const { state } = await server(page);
  await page.goto("/bot/index.html");
  await page.getByRole("button", { name: "Statistik" }).click();
  await expect(page.locator("#number-messages")).toContainText("1.284");
  await expect(page.locator("#number-messages")).toContainText("284 mehr");
  await expect(page.locator("#number-peak")).toContainText("3 weniger");
  await expect(page.locator("#number-gifts")).toHaveCount(0);
  await expect(page.getByText("Horror mit <i>Marelle</i>")).toBeVisible();
  await expect(page.locator(".chart")).toHaveCount(2);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/stats-1.png` });
  await page.locator(".chart").first().hover();
  await expect(page.locator(".tip").first()).toContainText("Nachrichten");
  if (SHOTS) {
    await page.locator("main").evaluate((m) => { m.style.overflow = "visible"; document.querySelector(".shell").style.height = "auto"; });
    await page.screenshot({ path: `${SHOTS}/stats-2.png`, fullPage: true });
  }
  await page.locator(".chart").last().focus();
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator(".tip").last()).toContainText("35 Zuschauer");

  await expect(page.locator("#mods li")).toHaveCount(15);
  await page.locator("#more-mods").click();
  await expect(page.locator("#mods li")).toHaveCount(21);
  await page.locator("#mod").selectOption("Bot");
  await expect(page.locator("#mods li")).toHaveCount(1);
  await expect(page.locator("#mods")).toContainText("Nachricht gelöscht: Spammer");

  await page.locator("#stream").selectOption("s1");
  await expect(page.locator("#number-messages")).toContainText("900");
  await page.getByRole("button", { name: "7 Tage" }).click();
  await expect(page.getByText("Nachrichten pro Tag")).toBeVisible();
  await expect(page.locator("#stream")).toHaveCount(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/stats-3.png` });
  await page.getByRole("switch", { name: "Zusammenfassung am Ende" }).click();
  await expect.poll(() => state.stats.summary).toBe(false);
  expect(errors).toEqual([]);
});

test("common goal, raffle and the current song on stream", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) => d.accept());
  await page.addInitScript(() => localStorage.setItem("bot.session", "geheim"));
  const { state } = await server(page);
  Object.assign(state.songs, { connected: true, account: "Marelle", seesQueue: true, show: false, corner: "unten-links" });
  const shot = async (name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
  await page.goto("/bot/index.html");
  await page.getByRole("button", { name: "Extras" }).click();
  await shot("show-0");
  await page.locator("#extra-goal").click();
  await page.getByRole("switch", { name: "Gemeinsames Ziel" }).click();
  await expect(page.getByText("Läuft: 42 von 300 Nachrichten")).toBeVisible();
  await page.locator("#label").fill("Marelle tanzt");
  await page.locator("#target").fill("5");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect.poll(() => [state.goal.label, state.goal.target, state.goal.on]).toEqual(["Marelle tanzt", 10, true]);
  await page.getByRole("button", { name: /Unten in der Mitte/ }).click();
  await expect.poll(() => state.goal.place).toBe("unten");
  await shot("show-1");

  await page.getByRole("button", { name: "← Alle Extras" }).click();
  await page.locator("#extra-raffle").click();
  await page.locator("#prize").fill("Steam-Key");
  await page.getByRole("button", { name: "Verlosung starten" }).click();
  await expect(page.getByText("2 Leute sind dabei.")).toBeVisible();
  await expect(page.getByText("Mia<b>")).toBeVisible();
  await shot("show-2");
  await page.getByRole("button", { name: "Gewinner ziehen" }).click();
  await expect(page.getByRole("heading", { name: "Gewonnen hat Ben" })).toBeVisible();
  await page.getByRole("button", { name: "Fertig" }).click();
  await expect(page.locator("#prize")).toBeVisible();
  await page.getByRole("button", { name: "Follower" }).click();
  await expect.poll(() => state.raffle.who).toBe("follower");

  await page.getByRole("button", { name: "← Alle Extras" }).click();
  await page.locator("#extra-songs").click();
  await page.getByRole("switch", { name: "Lied im Stream zeigen" }).click();
  await page.getByRole("button", { name: /Oben rechts/ }).click();
  await expect.poll(() => [state.songs.show, state.songs.corner]).toEqual([true, "oben-rechts"]);
  await shot("show-3");
  expect(errors).toEqual([]);
});

test("sizes: the sliders move the real overlay in the preview and stay on the screen at the maximum", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => localStorage.setItem("bot.session", "geheim"));
  const { state } = await server(page);
  await page.route("**/api/stream-control", (route) => route.fulfill({ json: { server_time: 0, last_id: 0, events: [], counters: [], sizes: state.sizes, clip: { small: false } } }));
  await page.goto("/bot/index.html");
  await page.getByRole("button", { name: "Einstellungen" }).click();
  const inside = page.frameLocator("iframe.preview"), set = (id, v) => page.locator(`#size-${id}`).fill(String(v));
  const look = (selector) => inside.locator(selector).evaluate((n) => { const r = n.getBoundingClientRect(); return { l: r.left, r: innerWidth - r.right, t: r.top, b: innerHeight - r.bottom, w: r.width, W: innerWidth }; });
  await page.locator("iframe.preview").scrollIntoViewIfNeeded();
  await expect(inside.locator(".scSong")).toBeVisible();
  await page.waitForTimeout(900);
  const parts = { counters: [".scBoard", 250], song: [".scSong", 200], goal: [".scGoal", 200], raffle: [".scRaffle", 200] };
  for (const [id, [selector, max]] of Object.entries(parts)) {
    const before = await look(selector);
    await set(id, max);
    await expect.poll(async () => Math.round(((await look(selector)).w / before.w) * 100)).toBeGreaterThan(max - 8);
  }
  for (const [selector] of Object.values(parts)) { const at = await look(selector); for (const side of "lrtb") expect(at[side], `${selector} ${side}`).toBeGreaterThanOrEqual(0); }
  await page.locator("iframe.preview").scrollIntoViewIfNeeded();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/sizes-max.png` });
  expect(state.sizes).toMatchObject({ counters: 250, song: 200, goal: 200, raffle: 200, video: 100 });
  await page.locator("#size-reset").click();
  await expect.poll(() => state.sizes.song).toBe(100);
  for (const [id, selector, max] of [["video", ".scClip", 150], ["draw", ".scDraw", 150], ["words", ".scText b", 120]]) {
    await set(id, 100);
    await page.waitForTimeout(id === "words" ? 1200 : 500);
    const before = await look(selector);
    await set(id, max);
    await page.waitForTimeout(1200);
    const at = await look(selector);
    expect(at.w / before.w, id).toBeGreaterThan(max / 100 - 0.08);
    for (const side of "lrtb") expect(at[side], `${id} ${side}`).toBeGreaterThanOrEqual(0);
    expect(Math.abs(at.l - at.r), `${id} is centred`).toBeLessThan(at.W * 0.03);
    if (SHOTS) await page.locator("iframe.preview").screenshot({ path: `${SHOTS}/sizes-${id}.png` });
  }
  await set("effects", 250);
  await expect(inside.locator('.scEffect[data-effect="hearts"]')).toHaveCount(1);
  await page.waitForTimeout(2500);
  if (SHOTS) await page.locator("iframe.preview").screenshot({ path: `${SHOTS}/sizes-effects.png` });
  expect(errors).toEqual([]);
});

test("party mode in the program", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("bot.session", "geheim"));
  const { state } = await server(page);
  await page.goto("/bot/index.html");
  await page.getByRole("button", { name: "Extras" }).click();
  await page.locator("#extra-party").click();
  await page.getByRole("button", { name: "Party!", exact: true }).click();
  await expect(page.getByText("Party läuft, noch 60 Sekunden")).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/party.png` });
  await page.getByRole("button", { name: "Beenden" }).click();
  await page.getByRole("button", { name: /100 %/ }).click();
  await page.getByRole("button", { name: "Stark" }).click();
  await page.getByRole("button", { name: "2 Minuten" }).click();
  await expect.poll(() => state.party).toMatchObject({ volume: 100, filter: "stark", seconds: 120, left: 0 });
  await page.getByRole("button", { name: "Nur Discokugel" }).click();
  await expect.poll(() => state.party).toMatchObject({ parts: ["ball", "music"], filter: "aus" });
  await page.getByRole("button", { name: "Blinklichter" }).click();
  await page.getByRole("button", { name: "Laute Musik" }).click();
  await page.getByRole("button", { name: "Neon" }).click();
  await page.getByRole("button", { name: "Wild" }).click();
  await expect.poll(() => state.party).toMatchObject({ parts: ["ball", "blink"], palette: "neon", tempo: "wild" });
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/party-set.png`, fullPage: true });
});

test("streamdeck: scenes of Streamlabs with one click", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("bot.session", "geheim"));
  await server(page);
  await page.goto("/bot/index.html");
  await page.getByRole("button", { name: "Streamdeck" }).click();
  await expect(page.getByRole("link", { name: "Neues Programm herunterladen" })).toHaveAttribute("href", "download/FyokosHandlanger.exe");   // old program or browser
  await page.addInitScript(() => {   // what the Windows program does
    const heard = [], fake = window.fake = { open: false, active: "s1", asked: [], scenes: [{ id: "s1", name: "Stream startet" }, { id: "s2", name: "Live <b>mit</b> Chat" }, { id: "s3", name: "Werbung" }] };
    window.streamdeck = 1;
    Object.defineProperty(window, "chrome", { value: { webview: { addEventListener: (_, f) => heard.push(f), postMessage: (ask) => setTimeout(() => {
      fake.asked.push(ask.deck);
      if (fake.open && ask.deck === "switch") fake.active = ask.id;
      const data = fake.open ? { deck: true, active: fake.active, ...(ask.list && { scenes: fake.scenes }) } : { deck: true, problem: "closed" };
      heard.forEach((f) => f({ data }));
    }, 20) } } });
  });
  await page.reload();
  await page.getByRole("button", { name: "Streamdeck" }).click();
  await page.waitForTimeout(1200);
  expect(await page.evaluate(() => window.fake.asked)).toEqual([]);   // nothing before "Verbinden"
  await page.locator("#deck-connect").click();
  await expect(page.getByText("Streamlabs ist nicht offen")).toBeVisible();
  await page.evaluate(() => { window.fake.open = true; });
  await expect(page.locator(".scene")).toHaveCount(4);
  await page.getByRole("button", { name: "Live <b>mit</b> Chat" }).click();
  await expect(page.locator("#scene-s2")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#scene-s1")).toHaveAttribute("aria-pressed", "false");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/deck.png` });
  await page.getByRole("button", { name: "Bearbeiten" }).click();
  await page.locator("#scene-s3").click();
  await page.getByRole("button", { name: "Pink" }).click();
  await page.getByRole("button", { name: "Fertig" }).click();
  await page.getByRole("button", { name: "Fertig" }).click();
  expect(await page.evaluate(() => window.fake.active)).toBe("s2");   // editing does not switch
  await expect(page.locator("#scene-s3")).toHaveClass(/c-pink/);
  await page.evaluate(() => { window.fake.active = "s3"; });   // switched in Streamlabs itself
  await expect(page.locator("#scene-s3")).toHaveAttribute("aria-pressed", "true");
  await page.reload();   // stays connected
  await page.getByRole("button", { name: "Streamdeck" }).click();
  await expect(page.getByText("Streamlabs ist nicht offen")).toBeVisible();
  await page.getByRole("button", { name: "Trennen" }).click();
  await expect(page.locator("#deck-connect")).toBeVisible();
  await page.locator("#deck-add").click();
  await page.getByRole("button", { name: "Link oder Programm" }).click();
  await expect(page.getByText("dafür gibt es ein neues Programm")).toBeVisible();   // version 1 has no own buttons
});

test("all commands and who may use them", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("bot.session", "geheim"));
  const { state } = await server(page);
  Object.assign(state, { who: "subs", off: ["pizza"], commands: [...state.commands, { name: "sieg", text: "!konfetti GG <b>{name}</b>" }] });
  await page.goto("/bot/index.html");
  await page.getByRole("button", { name: "Alle Befehle" }).click();
  const row = (command) => page.locator(".list li").filter({ has: page.locator("code", { hasText: new RegExp(`^${command.replace("+", "\\+")}$`) }) });
  await expect(row("!discord").locator(".who")).toHaveText("Alle");
  await expect(row("!sieg").locator(".who")).toHaveText("Subs");         // fires an effect
  await expect(row("!sieg")).toContainText("🎉 konfetti · GG <b>{name}</b>");
  await expect(row("!timer 10").locator(".who")).toHaveText("Nur Mods");
  await expect(row("!tanz")).toContainText("Geht gerade nicht: Hühner sind aus");
  await expect(page.locator(".chip", { hasText: "!konfetti" })).toBeVisible();
  await expect(page.locator(".chip", { hasText: "!pizza" })).toHaveCount(0);   // switched off
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/help.png` });
  // Nothing that the bot understands may be missing.
  const words = readFileSync(new URL("../../backend/app/twitch_bot.py", import.meta.url), "utf8").match(/RESERVED = \{([\s\S]*?)\}/)[1].match(/[a-z]+/g);
  const shown = new Set([...await page.locator(".list code").allTextContents(), ...(await page.locator(".list").allTextContents()).join(" ").match(/![a-zäöü]+/g)].map((t) => t.slice(1).split(" ")[0].replace("ä", "ae").replace("ö", "oe").replace("ü", "ue")));
  expect(words.filter((w) => w !== "stop" && !shown.has(w))).toEqual([]);
  await page.locator("#see-alle").click();
  await expect(row("!discord")).toBeVisible();
  await expect(row("!sieg")).toHaveCount(0);
  await expect(page.locator(".who:not(.w-alle)")).toHaveCount(0);
  await page.locator("#see-all").click();
  await page.locator("#search").pressSequentially("!timer");
  await expect(row("!timer hoch")).toBeVisible();
  await expect(row("!discord")).toHaveCount(0);
  await page.locator("#search").fill("");
  state.fx.chat = false;
  await expect(page.getByText("über Kanalpunkte aus")).toBeVisible({ timeout: 7000 });
  await expect(row("!sound NAME").locator(".who")).toHaveText("Nur Mods");
});

test("timer, clip cinema and credits", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("bot.session", "geheim"));
  const { state, calls } = await server(page);
  await page.goto("/bot/index.html");
  await page.getByRole("button", { name: "Extras" }).click();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/extras-new.png`, fullPage: true });
  await page.locator("#extra-clock").click();
  await page.locator("#length").fill("bald");
  await page.locator("#clock-start").click();
  await expect(page.getByText("Schreib die Zeit so")).toBeVisible();
  await page.locator("#length").fill("5:30");
  await page.locator("#label").fill("Pause");
  await page.locator("#clock-start").click();
  await expect(page.locator("#clock-now")).toHaveText(/5:(30|2\d)/);
  await page.waitForTimeout(1500);
  await expect(page.locator("#clock-now")).toHaveText(/5:2\d/);
  expect(state.clock).toMatchObject({ seconds: 330, label: "Pause" });
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/clock-page.png` });
  await page.getByRole("button", { name: "Anhalten" }).click();
  await expect(page.locator("#clock-now")).toHaveText("1:40");
  await page.getByRole("button", { name: "Beenden" }).click();
  await page.getByRole("button", { name: "Hochzählen" }).click();
  await expect(page.locator("#length")).toHaveCount(0);
  await page.getByRole("button", { name: "Groß in der Mitte" }).click();
  await expect.poll(() => state.clock).toMatchObject({ mode: "up", place: "mitte", label: "Pause" });

  await page.getByRole("button", { name: "Alle Extras" }).click();
  await page.locator("#extra-cinema").click();
  await page.getByRole("button", { name: "Bis ich beende" }).click();
  await page.getByRole("button", { name: "▶ Starten" }).click();
  await expect(page.getByText("Jetzt: Das <i>war</i> knapp")).toBeVisible();
  await page.getByRole("button", { name: "nie mehr zeigen" }).click();
  await expect(page.getByRole("button", { name: "wieder zeigen" })).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/cinema-page.png` });
  expect(state.cinema.minutes).toBe(0);

  await page.getByRole("button", { name: "Alle Extras" }).click();
  await page.locator("#extra-credits").click();
  await page.locator("#ending").fill("Bis morgen!");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect.poll(() => state.credits).toEqual({ ending: "Bis morgen!", speed: "normal" });
  await page.locator("#credits-start").click();
  await expect.poll(() => calls.filter(([, path]) => path === "credits").pop()).toEqual(["POST", "credits", { on: true }]);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/credits-page.png` });
});

test("adverts: start, end, and whether Streamlabs can be muted", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("bot.session", "geheim"));
  const { calls } = await server(page);
  await page.goto("/bot/index.html");
  await page.getByRole("button", { name: "Werbung" }).click();
  await expect(page.getByRole("link", { name: "Neues Programm herunterladen" })).toBeVisible();   // old program
  await page.addInitScript(() => {
    const heard = []; window.answer = "closed"; window.streamdeck = 3;
    Object.defineProperty(window, "chrome", { value: { webview: { addEventListener: (_, f) => heard.push(f), postMessage: (ask) => setTimeout(() => {
      if (ask.deck === "mute") heard.forEach((f) => f({ data: { deck: true, mute: window.answer } }));
    }, 20) } } });
  });
  await page.reload();
  await page.getByRole("button", { name: "Werbung" }).click();
  await expect(page.getByText("Streamlabs ist nicht offen")).toBeVisible();
  await page.evaluate(() => { window.answer = "ready"; });
  await expect(page.getByRole("heading", { name: "Bereit" })).toBeVisible({ timeout: 7000 });
  await page.getByRole("button", { name: "Kanaltrailer abspielen" }).click();
  await expect(page.getByText("Läuft gerade: Kanaltrailer")).toBeVisible();
  await expect(page.getByRole("button", { name: "After Play Trailer abspielen" })).toBeDisabled();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/ads.png` });
  await page.getByRole("button", { name: "Beenden" }).click();
  await expect(page.getByText("Läuft gerade")).toHaveCount(0);
  expect(calls.filter(([, path]) => path === "ad").map(([, , body]) => body.video)).toEqual(["kanaltrailer", ""]);
});

test("streamdeck: own buttons for links and programs", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("bot.session", "geheim"));
  await page.addInitScript(() => {   // what the Windows program does
    const heard = [], fake = window.fake = { asked: [], buttons: [] };
    window.streamdeck = 2;
    Object.defineProperty(window, "chrome", { value: { webview: { addEventListener: (_, f) => heard.push(f), postMessage: (ask) => setTimeout(() => {
      fake.asked.push(ask);
      const data = { deck: true, buttons: fake.buttons };
      if (ask.deck === "press") return;
      if (ask.deck === "file") { delete data.buttons; data.picked = "C:\\Spiele\\Mein Spiel.lnk"; }
      if (ask.deck === "save" && !ask.target) { delete data.buttons; data.error = "Trag einen Link oder einen Pfad ein."; }
      else if (ask.deck === "save") { data.saved = ask.id || `b${fake.buttons.length}`; fake.buttons = data.buttons = [...fake.buttons.filter((b) => b.id !== ask.id), { id: ask.id || `b${fake.buttons.length}`, name: ask.name, target: ask.target, kind: ask.target[1] === ":" ? "file" : "link" }]; }
      if (ask.deck === "remove") { data.saved = true; fake.buttons = data.buttons = fake.buttons.filter((b) => b.id !== ask.id); }
      heard.forEach((f) => f({ data: structuredClone(data) }));
    }, 20) } } });
  });
  await server(page);
  await page.goto("/bot/index.html");
  await page.getByRole("button", { name: "Streamdeck" }).click();
  await page.locator("#deck-add").click();
  await page.getByRole("button", { name: "Link oder Programm" }).click();
  await page.locator("#deck-save").click();
  await expect(page.getByText("Trag einen Link oder einen Pfad ein.")).toBeVisible();
  await page.locator("#deck-target").fill("twitch.tv/einsmarello");
  await page.locator("#deck-name").fill("Mein <b>Kanal</b>");
  await page.waitForTimeout(5500);   // the regular refresh must not eat what was typed
  await expect(page.locator("#deck-name")).toHaveValue("Mein <b>Kanal</b>");
  await page.keyboard.press("Enter");
  await page.locator("#deck-add").click();
  await page.getByRole("button", { name: "Link oder Programm" }).click();
  await page.getByRole("button", { name: "Programm oder Datei suchen" }).click();
  await expect(page.locator("#deck-name")).toHaveValue("Mein Spiel");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/deck-form.png` });
  await page.getByRole("button", { name: "Blau" }).click();
  await expect(page.locator("#deck-name")).toHaveValue("Mein Spiel");
  await page.locator("#deck-save").click();
  await page.getByRole("button", { name: "Mein Spiel" }).click();
  await expect.poll(() => page.evaluate(() => window.fake.asked.at(-1))).toEqual({ deck: "press", id: "b1" });
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/deck-own.png` });
  await page.getByRole("button", { name: "Bearbeiten" }).click();
  await page.getByRole("button", { name: "Mein <b>Kanal</b>" }).click();
  await page.getByRole("button", { name: "Löschen" }).click();
  await expect(page.locator(".scene.c-blau")).toHaveCount(1);
  await expect(page.locator(".scene.edit")).toHaveCount(1);
  await page.getByRole("button", { name: "Fertig" }).click();
  await expect(page.locator(".scene.edit")).toHaveCount(0);
});

test("streamdeck: things of the bot and four faders, on the PC and the tablet", async ({ page, context }) => {
  const errors = [], relay = { board: null, version: 0, presses: [], tablet: 0 };
  await context.addInitScript(() => {
    localStorage.setItem("bot.session", "geheim"); localStorage.setItem("bot.deck", "1");
    window.streamdeck = 4;
    if (location.pathname.includes("tablet")) return;
    const heard = [], fake = window.fake = { levels: [], sounds: [{ id: "g", name: "Spielsound", level: 80, muted: false }, { id: "s", name: "Spotify <b>", level: 50, muted: false }, { id: "m", name: "Mikrofon", level: 100, muted: false }] };
    Object.defineProperty(window, "chrome", { value: { webview: { addEventListener: (_, f) => heard.push(f), postMessage: (ask) => setTimeout(() => {
      const one = fake.sounds.find((s) => s.id === ask.id);
      if (ask.deck === "level") { one.level = ask.level; fake.levels.push([ask.id, ask.level]); }
      if (ask.deck === "silence") one.muted = ask.on;
      const data = { buttons: { buttons: [] }, look: { active: "s1", ...(ask.list && { scenes: [{ id: "s1", name: "Live" }] }) }, sounds: { sounds: fake.sounds }, silence: { sounds: fake.sounds }, level: { leveled: true } }[ask.deck];
      if (data) heard.forEach((f) => f({ data: structuredClone({ deck: true, ...data }) }));
    }, 15) } } });
  });
  page.on("pageerror", (e) => errors.push(e.message));
  const { calls, state } = await server(page);
  const serve = async (route) => {
    const path = new URL(route.request().url()).pathname.split("/tablet")[1], body = route.request().postDataJSON();
    if (path === "/qr") return route.fulfill({ json: { url: "x", rows: ["1"] } });
    if (path === "/press") { relay.presses.push(body); return route.fulfill({ json: { ok: true } }); }
    if (path === "/pc") {
      if (body.board) { relay.board = body.board; relay.version += 1; }
      for (let i = 0; i < 10 && !relay.presses.length; i++) await new Promise((r) => setTimeout(r, 100));
      return route.fulfill({ json: { presses: relay.presses.splice(0), need: !relay.board, tablet: Date.now() - relay.tablet < 3000 } }).catch(() => {});
    }
    relay.tablet = Date.now();
    return route.fulfill({ json: { pc: Boolean(relay.board), version: String(relay.version), ...(relay.board && { board: relay.board }) } });
  };
  await page.route("**/api/bot/tablet**", serve);
  await page.goto("/bot/index.html");
  await page.locator("#nav-deck").click();

  await page.locator("#deck-add").click();                        // put things on the deck
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/deck-bot.png` });
  await page.getByRole("button", { name: "🪩 Party" }).click();
  await page.getByRole("button", { name: "Clip-Kino" }).click();
  await page.locator("#deck-search").pressSequentially("pizz");
  await expect(page.locator("#deck-search")).toBeFocused();
  await expect(page.locator(".card .choice")).toHaveCount(1);
  await page.getByRole("button", { name: "pizza" }).click();
  await page.locator("#deck-search").fill("xyz");
  await expect(page.getByText("Dazu finde ich nichts.")).toBeVisible();
  await page.locator("#deck-search").fill("nukl");
  await page.getByRole("button", { name: "Nuklear" }).click();
  await page.locator("#deck-done").click();
  await expect(page.locator(".scene")).toHaveCount(6);            // a scene, four of the bot, "add"
  const party = page.locator('[id="own-bot:party"]');
  await party.dblclick();                                          // a double click is only one press
  await expect(party).toHaveAttribute("aria-pressed", "true");
  await page.waitForTimeout(800);
  await party.click();
  await expect(party).toHaveAttribute("aria-pressed", "false");
  await page.locator('[id="own-bot:fx:pizza"]').click();
  await page.locator('[id="own-bot:flock:nuke"]').click();
  await expect.poll(() => calls.filter(([, path]) => !path.startsWith("tablet"))).toEqual([["POST", "party", { on: true }], ["POST", "party", { on: false }], ["POST", "fire", { name: "pizza" }], ["POST", "flock/test", { what: "nuke" }]]);

  await page.locator("#deck-edit").click();                        // own name, colour and place
  await party.click();
  await page.locator("#deck-name").fill("Abriss <i>!</i>");
  await page.getByRole("button", { name: "Pink" }).click();
  await page.getByRole("button", { name: "Nach hinten" }).click();
  await page.locator("#deck-save").click();
  await page.locator("#deck-edit").click();
  await expect(party).toHaveClass(/c-pink/);
  await expect(page.locator(".scene").nth(2)).toHaveText(/Abriss <i>!<\/i>/);

  for (const [i, name] of [[0, "Spielsound"], [1, "Spotify <b>"], [2, "Mikrofon"]]) {
    await page.locator(`#fader-add-${i}`).click();
    await page.getByRole("button", { name, exact: true }).click();
    if (i === 1) { await page.locator("#deck-name").fill("Musik"); await page.getByRole("button", { name: "Grün" }).click(); if (SHOTS) await page.screenshot({ path: `${SHOTS}/deck-fader-form.png` }); }
    await page.locator("#deck-save").click();
  }
  await expect(page.locator("#fader-add-3")).toBeVisible();
  await expect(page.locator("#fader0")).toHaveValue("80");
  const track = await page.locator("#fader0").boundingBox(), y = track.y + track.height / 2;
  await page.mouse.move(track.x + track.width * 0.79, y); await page.mouse.down();
  await page.mouse.move(track.x + track.width * 0.3, y, { steps: 25 });
  await page.waitForTimeout(1500);                                 // news from outside must not tear it out of the hand
  await page.mouse.move(track.x + 2, y, { steps: 5 }); await page.mouse.up();
  await expect.poll(() => page.evaluate(() => window.fake.sounds[0].level)).toBe(0);
  expect(await page.evaluate(() => window.fake.levels.every(([id]) => id === "g"))).toBe(true);
  await page.evaluate(() => { window.fake.sounds[0].level = 66; });   // moved in Streamlabs itself
  await expect(page.locator("#fader0")).toHaveValue("66");
  await page.getByRole("button", { name: "Mikrofon stumm" }).click();
  await expect(page.locator("#fader2-text")).toHaveText("Stumm");
  await expect.poll(() => page.evaluate(() => window.fake.sounds[2].muted)).toBe(true);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/deck-full.png`, fullPage: true });

  await page.locator("#tablet-connect").click();
  const key = await page.evaluate(() => localStorage.getItem("bot.tablet")), tablet = await context.newPage();
  await tablet.route("**/api/bot/tablet**", serve);
  tablet.on("pageerror", (e) => errors.push(e.message));
  await tablet.setViewportSize({ width: 1180, height: 820 });
  await tablet.goto(`/bot/tablet.html#${key}`);
  await expect(tablet.locator(".fader")).toHaveCount(3);
  await expect(tablet.locator("#fader1")).toHaveValue("50");
  await expect(tablet.locator(".scene")).toHaveCount(5);
  await tablet.locator('[id="own-bot:party"]').click();
  await expect(tablet.locator('[id="own-bot:party"]')).toHaveAttribute("aria-pressed", "true");
  await expect(tablet.locator("#toast")).toHaveText("PARTY! 🎉");
  expect(state.party.left).toBe(60);
  const slide = await tablet.locator("#fader1").boundingBox(), at = slide.y + slide.height / 2;
  await tablet.mouse.move(slide.x + slide.width / 2, at); await tablet.mouse.down();
  await tablet.mouse.move(slide.x + slide.width - 2, at, { steps: 20 });
  await tablet.waitForTimeout(1500);
  await tablet.mouse.up();
  await expect.poll(() => page.evaluate(() => window.fake.sounds[1].level)).toBe(100);
  await tablet.waitForTimeout(4500);
  await expect(tablet.locator("#fader1")).toHaveValue("100");
  await tablet.getByRole("button", { name: "Mikrofon stumm" }).click();
  await expect.poll(() => page.evaluate(() => window.fake.sounds[2].muted)).toBe(false);
  if (SHOTS) { await tablet.screenshot({ path: `${SHOTS}/tablet-full.png` }); await tablet.setViewportSize({ width: 390, height: 800 }); await tablet.screenshot({ path: `${SHOTS}/tablet-full-phone.png` }); }
  await page.reload();                                             // everything is still there
  await page.locator("#nav-deck").click();
  await expect(page.locator(".fader input")).toHaveCount(3);
  await expect(page.locator(".scene")).toHaveCount(6);
  expect(errors).toEqual([]);
});

test("bot program: chickens, fox and combo", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) => d.accept());
  await page.addInitScript(() => localStorage.setItem("bot.session", "geheim"));
  const { calls, state } = await server(page);
  await page.goto("/bot/index.html");
  await page.locator("#nav-extras").click();
  await page.locator("#extra-flock").click();
  await expect(page.getByRole("button", { name: "Fuchs losschicken" })).toBeDisabled();
  await page.getByRole("switch", { name: "Hühner im Stream" }).click();
  await expect(page.getByText("echte Timeouts geben können")).toBeVisible();
  if (SHOTS) { await page.setViewportSize({ width: 1080, height: 1200 }); await page.screenshot({ path: `${SHOTS}/p-flock.png` }); }
  await page.getByRole("button", { name: "Raid-Bus" }).click();
  await page.getByRole("button", { name: "Alle 40 Minuten" }).click();
  await page.getByRole("switch", { name: "Echter Timeout" }).click();
  await expect(page.getByText("echte Timeouts geben können")).toHaveCount(0);
  await page.locator("#snipe_pause").fill("90");
  await page.locator(".card", { has: page.locator("#snipe_pause") }).getByRole("button", { name: "Speichern" }).first().click();
  await expect.poll(() => state.flock.snipe_pause).toBe(90);
  await page.waitForTimeout(400);   // the page is drawn anew after saving, typing into the old field would be lost
  await page.locator("#nuke_pause").fill("25");
  await page.locator(".card", { has: page.locator("#nuke_pause") }).getByRole("button", { name: "Speichern" }).click();
  await expect.poll(() => state.flock.nuke_pause).toBe(25);
  await page.waitForTimeout(400);
  await page.locator("#train_pause").fill("30");
  await page.locator(".card", { has: page.locator("#train_pause") }).getByRole("button", { name: "Speichern" }).click();
  await expect.poll(() => state.flock.train_pause).toBe(30);
  await page.getByRole("button", { name: "← Alle Extras" }).click();
  await page.locator("#extra-combo").click();
  await expect(page.getByText("x23 mit KEKW<b>")).toBeVisible();
  await page.getByRole("switch", { name: "Kombo-Zähler" }).click();
  await page.getByRole("button", { name: "3", exact: true }).click();
  await expect.poll(() => state.combo.start).toBe(3);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/p-combo.png` });
  await page.getByRole("button", { name: "Löschen" }).click();
  await expect(page.getByText("Noch keiner")).toBeVisible();
  const rules = { on: true, max: 20, sleep: 5, fox: true, fox_minutes: 20, timeout: true, police: true, snipe_pause: 60, nuke: true, nuke_pause: 10, star: true, funeral: true, bits: true, karaoke: true, ufo: true, ufo_minutes: 30, zilla: true, zilla_minutes: 90, zilla_seconds: 9, zilla_music: 60, shield: true, drink: true, drink_pause: 5, drink_fast: 30, train_pause: 10, grill: true, grill_pause: 10, grill_fire: 5, friends: true };
  expect(calls).toEqual([["PUT", "flock", rules], ["POST", "flock/test", { what: "bus" }], ["PUT", "flock", { ...rules, fox_minutes: 40 }], ["PUT", "flock", { ...rules, fox_minutes: 40, timeout: false }], ["PUT", "flock", { ...rules, fox_minutes: 40, timeout: false, snipe_pause: 90 }], ["PUT", "flock", { ...rules, fox_minutes: 40, timeout: false, snipe_pause: 90, nuke_pause: 25 }], ["PUT", "flock", { ...rules, fox_minutes: 40, timeout: false, snipe_pause: 90, nuke_pause: 25, train_pause: 30 }],
    ["PUT", "combo", { on: true, start: 5 }], ["PUT", "combo", { on: true, start: 3 }], ["POST", "combo/reset", null]]);
  expect(errors).toEqual([]);
});

test("streamdeck on the tablet: QR code, scenes and own buttons", async ({ page, context }) => {
  const errors = [], relay = { board: null, version: 0, presses: [], tablet: 0 };
  await context.addInitScript(() => {
    localStorage.setItem("bot.session", "geheim");
    const heard = [], fake = window.fake = { open: true, active: "s1", pressed: [], scenes: [{ id: "s1", name: "Stream startet" }, { id: "s2", name: "Live <b>mit</b> Chat" }, { id: "s3", name: "Pause" }] };
    window.streamdeck = 3;
    localStorage.setItem("bot.deck.colors", JSON.stringify({ s3: "pink", b1: "blau" }));
    if (!location.pathname.includes("tablet")) Object.defineProperty(window, "chrome", { value: { webview: { addEventListener: (_, f) => heard.push(f), postMessage: (ask) => setTimeout(() => {
      if (ask.deck === "press") fake.pressed.push(ask.id);
      if (ask.deck === "switch") fake.active = ask.id;
      const data = ask.deck === "buttons" ? { deck: true, buttons: [{ id: "b1", name: "Mein Spiel", target: "C:\\Geheim\\spiel.exe", kind: "file", icon: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==" }, { id: "b2", name: "Twitch", target: "https://twitch.tv", kind: "link" }] }
        : ["look", "switch"].includes(ask.deck) ? { deck: true, active: fake.active, ...(ask.list && { scenes: fake.scenes }) } : null;
      if (data) heard.forEach((f) => f({ data }));
    }, 20) } } });
  });
  await server(page);
  const serve = async (route) => {   // what twitch_bot_tablet.py does
    const path = new URL(route.request().url()).pathname.split("/tablet")[1], body = route.request().postDataJSON(), here = () => Date.now() - relay.tablet < 3000;
    if (path === "/qr") return route.fulfill({ json: { url: `https://my-aviary.de/bot/tablet.html#${body.key}`, rows: Array.from({ length: 33 }, (_, y) => Array.from({ length: 33 }, (_, x) => ((x * y + x) % 3 ? "1" : "0")).join("")) } });
    if (path === "/off") { relay.board = null; return route.fulfill({ json: { ok: true } }); }
    if (path === "/press") { relay.presses.push(body); return route.fulfill({ json: { ok: true } }); }
    if (path === "/pc") {
      if (body.board) { relay.board = body.board; relay.version += 1; }
      for (let i = 0; i < 10 && !relay.presses.length; i++) await new Promise((r) => setTimeout(r, 100));
      return route.fulfill({ json: { presses: relay.presses.splice(0), need: !relay.board, tablet: here() } }).catch(() => {});
    }
    relay.tablet = Date.now();
    return route.fulfill({ json: { pc: Boolean(relay.board), version: String(relay.version), ...(relay.board && { board: relay.board }) } });
  };
  await page.route("**/api/bot/tablet**", serve);
  await page.goto("/bot/index.html");
  await page.getByRole("button", { name: "Streamdeck" }).click();
  await page.locator("#tablet-connect").click();
  await expect(page.locator("svg.qr")).toBeVisible();
  await expect(page.locator(".scene")).toHaveCount(6);   // Streamlabs is connected along the way
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/tablet-qr.png`, fullPage: true });
  const key = await page.evaluate(() => localStorage.getItem("bot.tablet"));
  expect(key).toMatch(/^[0-9a-f]{40}$/);

  const tablet = await context.newPage();
  await tablet.route("**/api/bot/tablet**", serve);
  tablet.on("pageerror", (e) => errors.push(e.message)); page.on("pageerror", (e) => errors.push(e.message));
  await tablet.setViewportSize({ width: 1180, height: 820 });
  await tablet.goto(`/bot/tablet.html#${key}`);
  await expect(tablet.locator(".scene")).toHaveCount(5);
  await expect(tablet.getByText("Verbunden", { exact: true })).toBeVisible();
  await expect(tablet.locator("#scene-s3")).toHaveClass(/c-pink/);
  expect(JSON.stringify(relay.board)).not.toContain("Geheim");   // paths stay on the PC
  await tablet.getByRole("button", { name: "Live <b>mit</b> Chat" }).click();
  await expect(tablet.locator("#scene-s2")).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate(() => window.fake.active)).toBe("s2");
  if (SHOTS) { await tablet.screenshot({ path: `${SHOTS}/tablet.png` }); await tablet.setViewportSize({ width: 390, height: 800 }); await tablet.screenshot({ path: `${SHOTS}/tablet-phone.png` }); }
  await tablet.getByRole("button", { name: "Mein Spiel" }).click();
  await expect.poll(() => page.evaluate(() => window.fake.pressed)).toEqual(["b1"]);
  await page.evaluate(() => { window.fake.active = "s1"; });   // switched on the PC
  await expect(tablet.locator("#scene-s1")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("svg.qr")).toHaveCount(0);
  await expect(page.getByText("Tablet ist verbunden")).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/tablet-pc.png`, fullPage: true });
  page.on("dialog", (d) => d.accept());
  await page.locator("#tablet-off").click();
  await expect(tablet.getByText("Der PC antwortet nicht")).toBeVisible();
  await expect(tablet.locator("#scene-s2")).toBeDisabled();
  expect(await page.evaluate(() => localStorage.getItem("bot.tablet"))).toBe(null);
  expect(errors).toEqual([]);
});

test("hat shop: open it, change the grain, send a secret hat, connect the panel", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const { calls, state } = await server(page);
  state.flock.on = true;
  await page.addInitScript(() => localStorage.setItem("bot.session", "geheim"));
  await page.goto("/bot/");
  await page.getByRole("button", { name: /Extras/ }).first().click();
  await page.locator("#extra-hats").click();
  await expect(page.locator("#hat-fly")).toBeDisabled();
  await page.getByRole("switch", { name: "Hut-Laden" }).click();
  await expect(page.locator("#hat-fly")).toBeEnabled();
  await page.locator("#hat-sub").fill("400");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect.poll(() => state.hats.sub).toBe(400);
  await page.locator("#hat-fly").click();
  await page.locator("#hat-secret").fill("c2VjcmV0");
  await page.getByRole("button", { name: "Verbinden", exact: true }).click();
  await expect(page.getByText("✅ Der Laden unter dem Stream")).toBeVisible();
  const rules = { on: true, message: 5, bits: 100, sub: 250, secret: true, minutes: 90 };
  expect(calls).toEqual([["PUT", "hats", rules], ["PUT", "hats", { ...rules, sub: 400 }], ["POST", "hats/fly", null], ["PUT", "hats/panel", { secret: "c2VjcmV0" }]]);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/p-hats.png`, fullPage: true });
  expect(errors).toEqual([]);
});

test("bot program: birthdays, quiet chat and recap", async ({ page }) => {
  const errors = []; page.on("pageerror", (e) => errors.push(e.message)); page.on("dialog", (d) => d.accept());
  const { calls } = await server(page);
  const shot = async (name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true }); };
  const button = (name) => page.getByRole("button", { name, exact: true });
  await page.addInitScript(() => localStorage.setItem("bot.session", "geheim"));
  await page.goto("/bot/index.html");
  await page.locator("#nav-extras").click(); await page.locator("#extra-birthdays").click();
  await expect(page.locator(".list li").first()).toHaveText("Mia<b>heute! 🎉");
  await button("🎂 Torte ausprobieren").click(); await expect(button("Torte läuft …")).toBeDisabled();
  await shot("together-birthdays");
  await button("← Alle Extras").click(); await page.locator("#extra-quiet").click();
  await page.getByRole("switch", { name: "Stille-Retter" }).click();
  await button("10 Minuten").click(); await expect(button("10 Minuten")).toHaveAttribute("aria-pressed", "true");
  await page.locator("#question").fill("Keller oder Dachboden?"); await page.locator("#one").fill("Keller"); await page.locator("#two").fill("Dachboden");
  await button("Hinzufügen").click(); await expect(page.locator(".list li")).toContainText("Keller oder Dachboden");
  await button("💬 Jetzt etwas fragen").click(); await expect(button("Frage läuft …")).toBeDisabled();
  await shot("together-quiet");
  await button("← Alle Extras").click(); await page.locator("#extra-recap").click();
  await page.locator("#note").fill("Boss besiegt"); await button("Merken").click();
  await expect(page.locator(".list li").first()).toContainText("📌 Boss besiegt"); await expect(page.getByText("Der <i>Keller</i> ist offen")).toBeVisible();
  await shot("together-recap");
  const rules = { on: true, minutes: 5, polls: true, builtin: true };
  expect(calls).toEqual([["POST", "birthdays/test", null], ["PUT", "quiet", rules], ["PUT", "quiet", { ...rules, minutes: 10 }],
    ["POST", "quiet/questions", { text: "Keller oder Dachboden?", one: "Keller", two: "Dachboden" }], ["POST", "quiet/ask", null], ["POST", "recap/notes", { text: "Boss besiegt" }]]);
  expect(errors).toEqual([]);
});

test("bot program: raid show", async ({ page }) => {
  const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  const { calls } = await server(page);
  const button = (name) => page.getByRole("button", { name, exact: true });
  await page.addInitScript(() => localStorage.setItem("bot.session", "geheim"));
  await page.goto("/bot/index.html");
  await page.locator("#nav-extras").click();
  await expect(page.locator("#extra-raid")).toContainText("An");
  await page.locator("#extra-raid").click();
  await button("Laut").click(); await expect(button("Laut")).toHaveAttribute("aria-pressed", "true");
  await button("🚨 Ausprobieren").click(); await expect(button("Läuft …")).toBeDisabled();
  await page.getByRole("switch", { name: "Raid-Show" }).click();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/raid-show.png`, fullPage: true });
  expect(calls).toEqual([["PUT", "raid", { on: true, volume: 100 }], ["POST", "raid/test", null], ["PUT", "raid", { on: false, volume: 100 }]]);
  expect(errors).toEqual([]);
});

test("bot program: huge facecam", async ({ page }) => {
  const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  const { calls } = await server(page);
  const button = (name) => page.getByRole("button", { name, exact: true });
  await page.addInitScript(() => {
    localStorage.setItem("bot.session", "geheim");
    if (location.search === "?alt") return;
    const heard = []; let chosen = ""; window.streamdeck = 6; window.asked = [];
    Object.defineProperty(window, "chrome", { value: { webview: { addEventListener: (_, f) => heard.push(f), postMessage: (ask) => setTimeout(() => {
      if (ask.deck !== "cam") return;
      if ("choose" in ask) { chosen = ask.choose; window.asked.push(chosen); }
      heard.forEach((f) => f({ data: { deck: true, cam: "ready", chosen, cams: [{ id: "a", name: "Facecam <b>" }, { id: "b", name: "Capture Card" }] } }));
    }, 10) } } });
  });
  await page.goto("/bot/index.html");
  await page.locator("#nav-extras").click();
  await page.locator("#extra-giant").click();
  await expect(page.getByRole("status").filter({ hasText: "Bereit" })).toBeVisible();
  await expect(button("Automatisch")).toHaveAttribute("aria-pressed", "true");
  await button("Facecam <b>").click(); await expect(button("Facecam <b>")).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate(() => window.asked)).toEqual(["a"]);
  await page.locator("#giant-go").click(); await expect(page.locator("#giant-go")).toBeDisabled();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/giant.png`, fullPage: true });
  expect(calls).toEqual([["POST", "giant", null]]);
  await page.getByRole("button", { name: "← Alle Extras" }).click(); await page.locator("#extra-chaos").click();
  await expect(page.getByRole("status").filter({ hasText: "Bereit" })).toBeVisible();
  await expect(page.locator(".card", { hasText: "Marelle-Flipper" })).toContainText("Highscore: 12.500 Punkte.");
  await expect(page.locator(".card", { hasText: "Zombie-Angriff" })).toContainText("Rekord: 31 Zombies.");
  await page.locator("#chaos-button").click();
  await expect(page.locator("#chaos-button")).toHaveText("Läuft …"); await expect(page.locator("#chaos-theft")).toBeDisabled();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/chaos.png`, fullPage: true });
  expect(calls.at(-1)).toEqual(["POST", "chaos", { what: "button" }]);
  await page.goto("/bot/index.html?alt");   // old program or browser: the button works, and it says what the streaming PC needs
  await page.locator("#nav-extras").click(); await page.locator("#extra-giant").click();
  await expect(page.locator("#giant-go")).toBeVisible();
  await expect(page.getByRole("link", { name: "Neues Programm herunterladen" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("bot program: extras in groups, none missing, and the search", async ({ page }) => {
  const errors = []; page.on("pageerror", (e) => errors.push(e.message)); await server(page); await page.addInitScript(() => localStorage.setItem("bot.session", "geheim"));
  await page.setViewportSize({ width: 1888, height: 1043 }); await page.goto("/bot/index.html"); await page.locator("#nav-extras").click();
  const [ids, listed] = await page.evaluate("[Object.keys(EXTRAS), GROUPS.flatMap((g) => g[1])]"); expect([...listed].sort()).toEqual([...ids].sort()); await expect(page.locator(".extra")).toHaveCount(ids.length);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/extras-gross.png` });
  expect(await page.evaluate(() => { const m = document.querySelector("main"); return m.scrollHeight - m.clientHeight; })).toBeLessThanOrEqual(0);   // all of it at a glance
  await page.locator("#extra-search").pressSequentially("musik sp"); await expect(page.locator("#extra-search")).toBeFocused(); await expect(page.locator(".extra")).toHaveCount(1); await expect(page.locator("#extra-songs")).toBeVisible();
  await page.locator("#extra-search").fill("xyz"); await expect(page.getByText("Dazu gibt es nichts.")).toBeVisible();
  await page.locator("#extra-search").fill("timeout"); await page.locator("#extra-of").click(); await page.getByRole("button", { name: "← Alle Extras" }).click(); await expect(page.locator(".extra")).toHaveCount(ids.length);
  await page.setViewportSize({ width: 390, height: 800 }); expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390); if (SHOTS) await page.screenshot({ path: `${SHOTS}/extras-klein.png` });
  expect(errors).toEqual([]);
});

const inside = async (page, setup) => {
  const errors = []; page.on("pageerror", (e) => errors.push(e.message)); const all = await server(page); setup?.(all.state);
  await page.addInitScript(() => localStorage.setItem("bot.session", "geheim")); await page.setViewportSize({ width: 1888, height: 1043 }); await page.goto("/bot/index.html"); await expect(page.locator("#rudi")).toBeVisible();
  return { ...all, errors, shot: async (name) => { if (SHOTS) { await page.waitForTimeout(200); await page.screenshot({ path: `${SHOTS}/look-${name}.png` }); } } };
};

test("bot program: start page shows what is on, and starts favourites", async ({ page }) => {
  const { calls, state, errors, shot } = await inside(page, (s) => { s.flock.on = true; s.flock.birds = 7; s.escalation.on = true; s.goal.on = true; });
  await expect(page.locator(".live", { hasText: "Eskalation" })).toContainText("Stufe 3 von 10"); await expect(page.locator(".live", { hasText: "Hühner" })).toContainText("7 im Stream"); await shot("start");
  await page.locator('[id="fav-bot:party"]').click(); await expect(page.locator('[id="fav-bot:party"]')).toContainText("Läuft"); await expect(page.locator(".rudi.large")).toHaveClass(/dances/); await expect(page.locator(".live", { hasText: "Noch 60" })).toBeVisible(); await shot("start-party");
  expect(calls.at(-1)).toEqual(["POST", "party", { on: true }]);
  await page.locator("#fav-edit").click(); await page.getByRole("button", { name: "Party wegnehmen" }).click(); await expect(page.locator(".fav:not(.add)")).toHaveCount(7);
  await page.locator("#fav-add").click(); await page.locator("#finder").fill("tuturu"); await page.keyboard.press("Enter"); await expect(page.locator('[id="fav-bot:fx:tuturu"]')).toBeVisible();
  const before = calls.length; await page.locator("#fav-edit").click(); expect(calls.length).toBe(before);
  await page.reload(); await page.locator('[id="fav-bot:fx:tuturu"]').click(); await expect.poll(() => calls.at(-1)).toEqual(["POST", "fire", { name: "tuturu" }]);
  state.party.left = 0; state.escalation.level = 10; await page.reload(); await expect(page.locator(".rudi.large")).toHaveClass(/panics/); await shot("start-panik");
  state.on = false; await page.reload(); await expect(page.locator(".rudi.large")).toHaveClass(/sleeps/); expect(errors).toEqual([]);
});

test("bot program: every switch in the list sends all its rules", async ({ page }) => {
  const { calls, state, errors, shot } = await inside(page); await page.locator("#nav-extras").click();
  const ids = await page.evaluate("Object.keys(SWITCHES).filter((id) => id !== 'songs')"), keep = JSON.parse(JSON.stringify(state)); await expect(page.locator(".line .switch")).toHaveCount(ids.length); await shot("extras");
  for (const id of ids) {
    const line = page.locator(".line", { has: page.locator(`#extra-${id}`) }), was = keep[id].on; await line.getByRole("switch").click(); await expect(line.getByRole("switch")).toHaveAttribute("aria-checked", String(!was));
    const [method, path, body] = calls.at(-1); expect([method, path, body.on]).toEqual(["PUT", id, !was]);
    for (const [key, v] of Object.entries(body)) if (key !== "on") expect(v, `${id}.${key}`).toEqual(keep[id][key]);
  }
  await expect(page.locator("h1")).toHaveText("Extras"); expect(errors).toEqual([]);
});

test("bot program: quick search opens, starts and explains", async ({ page }) => {
  const { calls, errors, shot } = await inside(page), find = async (words) => { await page.keyboard.press("Control+k"); await page.locator("#finder").fill(words); };
  await find("musik"); await shot("suche"); await page.keyboard.press("Escape"); await expect(page.locator(".finder")).toHaveCount(0);
  await find("hut-laden"); await page.keyboard.press("Enter"); await expect(page.locator("h1")).toHaveText("🎩 Hut-Laden"); await shot("unterseite");
  await find("zombie-angriff"); await page.keyboard.press("Enter"); await expect.poll(() => calls.at(-1)).toEqual(["POST", "chaos", { what: "zombies" }]);
  await find("!duell"); await page.keyboard.press("Enter"); await expect(page.locator("h1")).toHaveText("Alle Befehle"); await expect(page.locator(".list li")).toHaveCount(1); await page.locator("#search").fill(""); await shot("befehle");
  await find("a"); await page.keyboard.press("ArrowDown"); await expect(page.locator("#found-1")).toHaveAttribute("aria-selected", "true"); await page.locator(".finder").click({ position: { x: 5, y: 5 } }); await expect(page.locator(".finder")).toHaveCount(0);
  await find("gibtesnicht"); await expect(page.getByText("Dazu gibt es nichts.")).toBeVisible(); await page.keyboard.press("Enter"); await page.keyboard.press("Escape"); expect(errors).toEqual([]);
});

test("bot program: themes stay", async ({ page }) => {
  const { errors, shot } = await inside(page, (s) => { s.flock.on = true; });
  for (const id of ["pink", "hof", "halloween"]) {
    await page.locator("#nav-settings").click(); await page.locator(`#theme-${id}`).click(); await expect(page.locator(`#theme-${id}`)).toHaveAttribute("aria-pressed", "true"); if (id === "pink") await shot("einstellungen");
    await page.locator("#nav-start").click(); await shot(`thema-${id}`);
  }
  await page.reload(); await expect(page.locator("html")).toHaveAttribute("data-theme", "halloween"); await page.setViewportSize({ width: 390, height: 800 }); await shot("klein"); expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390); expect(errors).toEqual([]);
});

test("bot program: !of, with and without the timeout", async ({ page }) => {
  const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  const { calls } = await server(page); await page.addInitScript(() => localStorage.setItem("bot.session", "geheim"));
  await page.goto("/bot/index.html"); await page.locator("#nav-extras").click(); await expect(page.locator("#extra-of .status")).toHaveText("An"); await page.locator("#extra-of").click();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/of-seite.png`, fullPage: true });
  await page.getByRole("button", { name: "Nur der Film", exact: true }).click(); await expect(page.getByRole("button", { name: "Nur der Film", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.locator("#of-go").click(); await expect(page.locator("#of-go")).toBeDisabled();
  expect(calls).toEqual([["PUT", "of", { on: true, pause: 300, timeout: false }], ["POST", "of/test", expect.anything()]].map((c, i) => (i ? expect.arrayContaining(c.slice(0, 2)) : c))); expect(errors).toEqual([]);
});

test("bot program: !marelle, show where the face is", async ({ page }) => {
  const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  const { calls } = await server(page); await page.addInitScript(() => localStorage.setItem("bot.session", "geheim"));
  await page.goto("/bot/index.html"); await page.locator("#nav-extras").click(); await expect(page.locator("#extra-marelle .status")).toHaveText("An"); await page.locator("#extra-marelle").click();
  const box = await page.locator("#face").boundingBox(); expect(box.width / box.height).toBeCloseTo(16 / 9, 1);
  await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.6); await expect(page.locator("#face i")).toHaveAttribute("style", /left: (29|30|31)%; top: (59|60|61)%/);
  await page.getByRole("button", { name: "Klein", exact: true }).click(); if (SHOTS) await page.screenshot({ path: `${SHOTS}/marelle-seite.png`, fullPage: true });
  await page.locator("#marelle-go").click(); await expect(page.locator("#marelle-go")).toBeDisabled();
  expect(calls.at(-2)[2].size).toBe(35); expect(calls.at(-1).slice(0, 2)).toEqual(["POST", "marelle/test"]); expect(errors).toEqual([]);
});

test("bot program: escalation, donations from Streamlabs and by hand, and a test", async ({ page }) => {
  const errors = []; page.on("pageerror", (e) => errors.push(e.message)); page.on("dialog", (d) => d.accept());
  const { calls } = await server(page), button = (name) => page.getByRole("button", { name, exact: true });
  await page.addInitScript(() => localStorage.setItem("bot.session", "geheim"));
  await page.goto("/bot/index.html"); await page.locator("#nav-extras").click();
  await expect(page.locator("#extra-escalation .status")).toHaveText("Aus"); await page.locator("#extra-escalation").click();
  await page.getByRole("switch", { name: "Eskalation" }).click();
  await expect(page.getByText("Stufe 3 von 10")).toBeVisible(); await expect(page.getByText("Am meisten: Mia<b> (500 Bits)")).toBeVisible();
  await button("50 €").click(); await expect(button("50 €")).toHaveAttribute("aria-pressed", "true");
  await page.locator("#sltoken").fill("falsch"); await button("Verbinden").click(); await expect(page.locator("#toast")).toHaveText("Das ist kein Socket API Token."); await expect(page.locator("#sltoken")).toHaveValue("falsch");
  await page.locator("#sltoken").fill("richtig"); await button("Verbinden").click(); await expect(page.getByText("Streamlabs ist verbunden").first()).toBeVisible(); await expect(page.locator("#sltoken")).toHaveCount(0);
  await page.locator("#giver").fill("Lisa"); await page.locator("#euros").fill("5,50"); await button("Eintragen").click();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/eskalation.png`, fullPage: true });
  await page.locator("#stage-10").click(); await expect(page.locator("#stage-1")).toBeDisabled();
  expect(calls.slice(-2)).toEqual([["POST", "escalation/give", { name: "Lisa", euros: 5.5 }], ["POST", "escalation/test", { level: 10 }]]);
  expect(errors).toEqual([]);
});

test("bot program: connect Discord, choose the channel and whom to ping", async ({ page }) => {
  const errors = []; page.on("pageerror", (e) => errors.push(e.message)); page.on("dialog", (d) => d.accept());
  const { calls } = await server(page);
  const shot = async (name) => { if (SHOTS) { await page.setViewportSize({ width: 1080, height: 1500 }); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } };
  const button = (name) => page.getByRole("button", { name, exact: true });
  await page.addInitScript(() => localStorage.setItem("bot.session", "geheim"));
  await page.goto("/bot/index.html");
  await page.locator("#nav-extras").click(); await page.locator("#extra-discord").click();
  await shot("discord-1");
  await page.locator("#token").fill("falsch"); await button("Verbinden").click();
  await expect(page.locator("#toast")).toHaveText("Das ist kein Bot-Token.");
  await page.locator("#token").fill("gut"); await button("Verbinden").click();
  await expect(page.getByText("client_id=5")).toBeVisible();
  await button("Kanäle anzeigen").click(); await expect(page.getByText("Marelles <b>Stall")).toBeVisible();
  await shot("discord-2");
  await button("#stream-info").click(); await expect(page.getByText("Gerade: #stream-info auf Marelles <b>Stall")).toBeVisible();
  await page.getByRole("switch", { name: "Stream ansagen" }).click();
  await button("@Stream-Ping").click(); await expect(button("@Stream-Ping")).toHaveAttribute("aria-pressed", "true");
  await button("Testnachricht").click();
  await shot("discord-3");
  const rules = { announce: false, report: true, guild: "100000000000000001", channel: "100000000000000002", place: "#stream-info auf Marelles <b>Stall", ping: "", trips: true, cards: true, roles: false, paper: false, friends: true, crop: [0, 0, 18.3, 22.2] };
  const ready = { ...rules, announce: true, ping: "100000000000000004" };
  expect(calls.filter(([, path]) => path !== "discord/places").slice(-4)).toEqual([
    ["PUT", "discord", rules], ["PUT", "discord", { ...rules, announce: true }], ["PUT", "discord", ready], ["POST", "discord/test", null]]);
  calls.length = 0;
  await page.locator("#game1").fill("Silent <b>Hill"); await button("+ After Play").click();
  await expect(page.locator("#game2")).toHaveValue("After Play"); await button("+ Noch ein Spiel").click(); await page.locator("#game3").fill("Minecraft");
  await page.getByRole("switch", { name: "Anpingen" }).click(); await shot("discord-4"); await button("Abstimmung starten").click();
  await expect(page.getByText("Silent <b>Hill")).toBeVisible(); await button("Jetzt beenden").click();
  await expect(page.getByText("🏆 Silent <b>Hill")).toBeVisible(); await button("📺 Ergebnis im Stream zeigen").click();
  await button("Szene ausprobieren").click(); await button("Jetzt eine schicken").click();
  await page.getByRole("switch", { name: "Rollen von selbst" }).click(); await expect(page.locator("#toast")).toHaveText("Der Bot darf noch keine Rollen vergeben.");
  await page.getByRole("switch", { name: "Rollen von selbst" }).click(); await expect(page.getByText("3 Leute", { exact: true })).toBeVisible();
  await page.getByRole("switch", { name: "Hühnerbote" }).click(); await expect(page.getByRole("switch", { name: "Hühnerbote" })).toHaveAttribute("aria-checked", "true");
  await page.getByText("🎒 Hühner-Expedition").scrollIntoViewIfNeeded(); await shot("discord-5");
  expect(calls).toEqual([["POST", "discord/vote", { games: ["Silent <b>Hill", "After Play", "Minecraft"], ping: true }], ["DELETE", "discord/vote", null], ["POST", "discord/vote/show", null],
    ["POST", "discord/trip", null], ["POST", "discord/paper", null], ["PUT", "discord", { ...ready, roles: true }], ["PUT", "discord", { ...ready, roles: true }], ["PUT", "discord", { ...ready, roles: true, paper: true }]]);
  expect(errors).toEqual([]);
});
