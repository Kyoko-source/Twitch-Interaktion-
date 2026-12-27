import { test, expect } from "@playwright/test";
import { EFFECTS } from "../src/stream/effects.js";

const SHOTS = process.env.STREAM_SHOTS;
test.use({ launchOptions: { args: ["--autoplay-policy=no-user-gesture-required"] } });

function feed(page) {
  const state = { events: [], id: 0 };
  page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/api/stream-control")) return route.fulfill({ json: { server_time: Date.now() / 1000, last_id: state.id, events: state.events, ...state.board } });
    return route.fulfill({ json: [] });
  });
  const fire = (effect, extra = {}) => { state.id += 1; state.events = [...state.events.slice(-10), { id: state.id, effect, duration: 4, video: null, created: Date.now() / 1000, ...extra }]; };
  fire.board = (board) => { state.board = board; };
  return fire;
}

test.describe("overlay", () => {
  test.use({ viewport: { width: 1920, height: 1080 } });

  test("is transparent and ignores old events, then plays every one of the 50 effects without errors", async ({ page }) => {
    test.setTimeout(240000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const fire = feed(page);
    fire("gg");                                     // already there before the source loads
    await page.goto("/stream/control");
    await page.waitForTimeout(1800);
    await expect(page.locator(".scEffect")).toHaveCount(0);
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe("rgba(0, 0, 0, 0)");
    const shots = new Set(["confetti-cannon", "noir-rain", "thunderstorm", "fireworks", "matrix", "glass-crack", "fire", "vhs", "chicken-run", "frost", "horror", "fail", "respect", "sunglasses", "disco", "underwater"]);
    for (const e of EFFECTS.filter((x) => x.id !== "ad")) {
      fire(e.id);
      await expect(page.locator(`.scEffect[data-effect="${e.id}"]`)).toHaveCount(1, { timeout: 4000 });
      await page.waitForTimeout(shots.has(e.id) ? 1700 : 500);
      if (SHOTS && shots.has(e.id)) await page.screenshot({ path: `${SHOTS}/${e.id}.png` });
      fire("stop");
      await expect(page.locator(".scEffect")).toHaveCount(0, { timeout: 4000 });
    }
    expect(errors).toEqual([]);
  });

  test("a raid takes the whole picture with its own music, and leaves again", async ({ page }) => {
    const errors = [], music = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("request", (r) => { if (r.url().endsWith("/audio/stream/raid.mp3")) music.push(r.url()); });
    const fire = feed(page);
    await page.goto("/stream/control");
    await page.waitForTimeout(1200);
    await expect(page.locator(".scRaid")).toHaveCount(0);
    fire.board({ raid: { id: "r1", name: "Kollegin_<b>", people: 23, picture: "", volume: 80, age: 9.8 } });   // right at the drop: the name
    await expect(page.locator(".scRaid")).toHaveCount(1, { timeout: 3000 });
    await page.waitForTimeout(1500);
    const lit = await page.locator(".scRaid").evaluate((c) => { const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4000) n += d[i] > 200; return n / (d.length / 4000); });
    expect(lit).toBeGreaterThan(0.9);   // covers the stream
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/raid.png` });
    expect(music).toEqual([], "joined after 4 s: no music that would not fit the picture");
    fire.board({ raid: { id: "r2", name: "Zweite", people: 1, picture: "", volume: 80, age: 0 } });
    await expect.poll(() => music.length, { timeout: 3000 }).toBeGreaterThan(0);
    fire.board({});
    await expect(page.locator(".scRaid")).toHaveCount(0, { timeout: 3000 });
    expect(errors).toEqual([]);
  });

  test("chaos: every show appears in time, draws, and leaves when it is stopped", async ({ page }) => {
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const fire = feed(page), show = page.locator(".scChaos");
    const lit = () => show.evaluate((c) => { const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 400) n += d[i] > 200; return n / (d.length / 400); });
    const way = Array.from({ length: 401 }, (_, i) => [0.88 - i * 0.001, 0.17 + i * 0.001, 0, 1]);
    await page.goto("/stream/control");
    for (const [kind, age, least, most] of [["crash", 2, 0.99, 1], ["crash", 15.5, 0, 0.1], ["button", 2, 0.03, 0.5], ["pressed", 2, 0.03, 1], ["end", 8, 0.99, 1], ["quake", 3.5, 0.005, 0.3], ["theft", 5, 0.005, 0.2], ["brave", 0.5, 0.005, 0.2], ["popups", 1.5, 0.05, 0.6], ["popups", 11, 0.6, 1], ["popups", 19, 0.02, 0.2], ["clean", 5, 0.05, 0.9], ["clean", 12, 0.05, 0.9], ["pinball", 6, 0.01, 0.4], ["pinball", 19, 0.2, 0.6]]) {
      fire.board({ chaos: { id: `${kind}${age}`, kind, age, name: "Mia<b>", text: "Konfetti!", home: [0.88, 0.17, 0.19, 0.23], rate: 20, way, hits: [[3.5, 1, 100, 540, 372], [5.8, 0, 5000, 960, 348], [5.9, -1, 0, 700, 1000]], score: 5100, best: 4200 } });
      await expect(page.locator(`.scChaos[data-kind="${kind}"]`)).toHaveCount(1, { timeout: 3000 });
      await expect.poll(lit, { timeout: 3000 }).toBeGreaterThanOrEqual(least);
      expect(await lit()).toBeLessThanOrEqual(most);
      fire.board({}); await expect(show).toHaveCount(0, { timeout: 3000 });
    }
    expect(errors).toEqual([]);
  });

  const STAGES = [[1, 5], [2, 5], [3, 5], [4, 6.9], [5, 7], [6, 11.5], [7, 14], [8, 15], [9, 16.3], [10, 6.8], [10, 13], [10, 25], [10, 40], [10, 49], [10, 55.4], [10, 69.5], [5, 1.8], [10, 8.4], [7, 3.5]];
  for (const half of [0, 1, 2]) test(`escalation: who gave what, stage by stage, part ${half + 1}`, async ({ page }) => {
    const errors = []; page.on("pageerror", (e) => errors.push(e.message));
    const fire = feed(page), show = page.locator(".scEscalation"), meter = (level) => ({ level, part: 0.6, missing: 122, side: "links" });
    const givers = [["Mia<b>", "500 Bits", 500], ["Ben", "2 Subs verschenkt", 500], ["EinSehrLangerNameHierDrinn", "100 Bits + 1 Sub", 350], ["Lisa", "5,50 €", 550], ["Kevin", "1 Sub", 250]];
    const lit = (x, y, w, h) => show.evaluate((c, [x, y, w, h]) => { const d = c.getContext("2d").getImageData(x, y, w, h).data; let n = 0; for (let i = 3; i < d.length; i += 40) n += d[i] > 100; return n / (d.length / 40); }, [x, y, w, h]);
    fire.board({ escalation: { meter: meter(3), gift: { id: "g", name: "Mia<b>", what: "100 Bits", kind: "bits" }, show: null } }); await page.goto("/stream/control");
    await expect(page.locator(".scMeter")).toContainText("noch 122"); await expect(page.locator(".scMeter > b")).toHaveText("3"); await expect(page.locator(".scMeter p")).toHaveText("Mia<b> +100 Bits 💎"); await expect(show).toHaveCount(0);
    if (SHOTS && !half) await page.waitForTimeout(700).then(() => page.screenshot({ path: `${SHOTS}/eskalation-0.png` }));
    for (const [level, age] of STAGES.filter((_, i) => i % 3 === half)) {
      fire.board({ escalation: { meter: meter(level), gift: null, show: { id: `${level}-${age}`, level, was: level - 1, name: "Mia<b>", what: "500 Bits", kind: "bits", title: "VOLL AUFGEDREHT", volume: 80, givers, age } } }); await expect(show).toHaveCount(1, { timeout: 3000 }); await page.waitForTimeout(500);
      const frames = await page.evaluate(() => new Promise((done) => { let n = 0; const from = performance.now(), go = () => { n += 1; if (performance.now() - from > 600) done(Math.round(n / (performance.now() - from) * 1000)); else requestAnimationFrame(go); }; requestAnimationFrame(go); }));
      console.log(`Stufe ${level} bei ${age} s: ${frames} Bilder/s`);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/eskalation-${level}-${age}.png` });
      expect(await lit(400, 780, 1100, 280)).toBeGreaterThan(0.15); if (level >= 4) expect(await lit(300, 100, 1300, 700)).toBeGreaterThan(level === 4 ? 0.4 : 0.6); if (level <= 2) expect(await lit(400, 200, 1100, 400)).toBeLessThan(0.1);
      fire.board({}); await expect(show).toHaveCount(0, { timeout: 3000 });
    }
    if (!half) { fire.board({ chaos: { id: "q", kind: "quake", age: 2.6 } }); await expect(page.locator(".scRoot.quake")).toHaveCount(1); }
    expect(errors).toEqual([]);
  });

  test("!marelle: circle, Rüdiger with his stick, and the name", async ({ page }) => {
    const errors = [], asked = []; page.on("pageerror", (e) => errors.push(e.message)); page.on("request", (r) => asked.push(r.url()));
    const fire = feed(page), show = page.locator('.scChaos[data-kind="marelle"]'), red = (x, y, w, h) => show.evaluate((c, [x, y, w, h]) => { const d = c.getContext("2d").getImageData(x, y, w, h).data; let n = 0; for (let i = 0; i < d.length; i += 4) n += d[i] > 220 && d[i + 1] < 80 && d[i + 3] > 200; return n; }, [x, y, w, h]);
    await page.route("**/api/stream-control/tts/*", (route) => route.fulfill({ status: 404 })); await page.goto("/stream/control");
    if (SHOTS) await page.addStyleTag({ content: "body{background:linear-gradient(#51657a,#2b3642)!important}" });
    for (const [n, age, face] of [["1", -1, [50, 45, 50]], ["2", 2.6, [50, 45, 50]], ["3", 5.4, [50, 45, 50]], ["4", 9.7, [50, 45, 50]], ["5", 5.4, [70, 50, 35]], ["6", 12.2, [50, 45, 50]]]) {
      fire.board({ chaos: { id: n, kind: "marelle", age, name: "Mia_<b>", voice: "a".repeat(32), face } }); await expect(show).toHaveCount(1, { timeout: 3000 }); await page.waitForTimeout(500);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/marelle-${n}.png` });
      if (n === "1") expect(await red(0, 0, 1920, 1080)).toBe(0); if (["2", "3", "4"].includes(n)) expect(await red(600, 150, 720, 700)).toBeGreaterThan(20000); if (n === "4") expect(await red(200, 900, 1000, 150)).toBeGreaterThan(5000);
      fire.board({}); await expect(show).toHaveCount(0, { timeout: 3000 });
    }
    expect(asked.some((u) => u.endsWith("/marelle-das.mp3"))).toBe(true); expect(asked.some((u) => u.includes("/tts/aaaa"))).toBe(true); expect(errors).toEqual([]);
  });

  for (const [part, moments] of [[1, [1.2, 4.9, 8, 10.6]], [2, [13.4, 16.8, 19.5, 23.15]], [3, [24.1, 25.2, 26.8, 28.7]], [4, [29.3, 30.6, 33.2, 34.6]]]) test(`!of: the film with the SEK, part ${part}`, async ({ page }) => {
    const errors = []; page.on("pageerror", (e) => errors.push(e.message)); const fire = feed(page), show = page.locator('.scChaos[data-kind="of"]'); await page.goto("/stream/control");
    for (const [i, age] of moments.entries()) {
      fire.board({ chaos: { id: `of${i}`, kind: "of", age, name: "Mia_<b>", out: true } }); await expect(show).toHaveCount(1, { timeout: 3000 }); await page.waitForTimeout(250);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/of-${part}${i}.png` });
      expect(await show.evaluate((c) => c.getContext("2d").getImageData(960, 540, 1, 1).data[3])).toBe(255);   // it covers the stream
      fire.board({}); await expect(show).toHaveCount(0, { timeout: 3000 });
    }
    expect(errors).toEqual([]);
  });

  test("zombies: a shot arrives at once, then bites and the result", async ({ page }) => {
    const errors = [], waiting = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const fire = feed(page), show = page.locator('.scChaos[data-kind="zombies"]');
    const lit = (x, y, w, h) => show.evaluate((c, [x, y, w, h]) => { const d = c.getContext("2d").getImageData(x, y, w, h).data; let n = 0; for (let i = 0; i < d.length; i += 40) n += d[i + 3] > 215 && d[i] > 150; return n / (d.length / 40); }, [x, y, w, h]);
    const zombies = [{ n: 0, kind: "walker", words: ["Gehirn"], at: 5, walk: 17, x: 0 }, { n: 1, kind: "boss", words: ["Kevin", "geh"], at: 6, walk: 20, x: 0.5 }, { n: 2, kind: "hen", words: ["Ei"], at: 6, walk: 15, x: -0.6 }, { n: 3, kind: "kit", words: ["Pflaster"], at: 8, walk: 12, x: -0.2 }];
    const game = { zombies, hits: [], misses: [], bites: [], hp: 100, over: null, won: false, best: 3 }, at = Date.now() - 14000;
    const now = () => (Date.now() - at) / 1000;
    const send = (more) => { Object.assign(game, more, { t: now() }); while (waiting.length) waiting.pop()(); };   // the fast line only
    await page.route("**/api/stream-control/zombies*", async (route) => {
      if (!route.request().url().includes("seen=&")) await Promise.race([new Promise((go) => { waiting.push(go); }), new Promise((go) => { setTimeout(go, 1000); })]);
      await route.fulfill({ json: { id: "z1", seen: "x", game: { ...game, t: now() } } }).catch(() => {});
    });
    fire.board({ chaos: { id: "z1", kind: "zombies", age: now(), game: { ...game, hits: [], t: 14 } } }); await page.goto("/stream/control"); await expect(show).toHaveCount(1, { timeout: 3000 });
    await page.waitForTimeout(1200);
    const red = (x) => lit(x, 380, 260, 260), calm = await red(830), shotAt = Date.now(); send({ hits: [[0, now(), "Mia<b>", 60]] });
    await expect.poll(() => red(830), { timeout: 1500, intervals: [15] }).toBeGreaterThan(calm + 0.02); const took = Date.now() - shotAt; console.log("Treffer bis Schuss:", took, "ms"); expect(took).toBeLessThan(700);
    await page.waitForTimeout(1300);   // a slow, older answer of the normal poll must not bring the zombie back
    send({ hits: [...game.hits, [1, now(), "Ben", 100, "late"]], misses: [[now(), "Lisa", "Pflastr"]], bites: [[2, now()]], hp: 30 });
    await page.waitForTimeout(700); if (SHOTS) await page.screenshot({ path: `${SHOTS}/zombies.png` });
    await expect.poll(() => lit(0, 300, 24, 400), { timeout: 3000, intervals: [60] }).toBeGreaterThan(0.2);   // red alarm at the edge
    send({ hits: [...game.hits, [1, now(), "Ben", 100], [3, now(), "Mia<b>", 80]], hp: 0, over: now() });
    await page.waitForTimeout(3600); expect(await lit(500, 190, 900, 130)).toBeGreaterThan(0.1); if (SHOTS) await page.screenshot({ path: `${SHOTS}/zombies-ende.png` });
    fire.board({}); await expect(show).toHaveCount(0, { timeout: 3000 }); expect(errors).toEqual([]);
  });

  test("shows the counters of the bot in the chosen corner", async ({ page }) => {
    const fire = feed(page), tode = (value) => ({ name: "tode", label: "Tode", emoji: "💀", value });
    fire.board({ counters: [tode(3), { name: "siege", label: "Siege", emoji: "🏆", value: 12 }], corner: "unten-rechts" });
    await page.goto("/stream/control");
    await expect(page.locator(".scBoard div")).toHaveText(["💀 Tode 3", "🏆 Siege 12"]);
    const box = await page.locator(".scBoard").boundingBox();
    expect(box.x + box.width).toBeGreaterThan(1850);
    expect(box.y).toBeGreaterThan(850);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/zaehler.png` });
    fire.board({ counters: [tode(4)], corner: "oben-links" });
    await expect(page.locator(".scBoard div")).toHaveText(["💀 Tode 4"]);
    fire.board({ counters: [] });
    await expect(page.locator(".scBoard")).toHaveCount(0);
  });

  test("shows the current song, the common goal and a raffle with its drawing", async ({ page }) => {
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const fire = feed(page);
    await page.route("https://i.scdn.co/**", (route) => route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#e0603a"/></svg>' }));
    const song = { title: "Ein Lied mit einem wirklich sehr langen Namen (Remastered 2011)", artist: "Toto", cover: "https://i.scdn.co/image/x", by: "Mia<b>", corner: "unten-links" };
    const goal = { n: 60, target: 300, label: "Marelle tanzt", place: "oben", rounds: 0 };
    const base = { counters: [{ name: "tode", label: "Tode", emoji: "💀", value: 3 }], corner: "unten-links", song, goal };
    fire.board({ ...base, raffle: { id: "r", prize: "Steam-Key", count: 12 } });
    await page.goto("/stream/control");
    await expect(page.locator(".scSong")).toContainText("gewünscht von Mia<b>");
    await expect(page.locator(".scGoal")).toHaveText("🎯 Marelle tanzt60 / 300");
    await expect(page.locator(".scRaffle")).toContainText("12 dabei");
    const [board, card] = [await page.locator(".scBoard").boundingBox(), await page.locator(".scSong").boundingBox()];
    expect(board.y + board.height, "same corner, but not on top of each other").toBeLessThanOrEqual(card.y);
    await page.waitForTimeout(900);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/bot-1.png` });
    const names = ["Mia", "Ben", "Kyoko", "Lena", "Tom"];
    fire.board({ ...base, goal: { ...goal, n: 0, rounds: 1 }, raffle: { id: "r-1", prize: "Steam-Key", count: 5, winner: "Kyoko", names, age: 1 } });
    await expect(page.locator(".scGoal")).toHaveText("🎆 GESCHAFFT! 🎆");
    await expect(page.locator(".scDraw")).toBeVisible();
    await page.waitForTimeout(1500);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/bot-2.png` });
    await expect(page.locator(".scDraw.won")).toBeVisible({ timeout: 8000 });
    await expect(page.locator('.scEffect[data-effect="confetti-cannon"]')).toHaveCount(1);
    const [reel, last] = [await page.locator(".scReel").boundingBox(), await page.locator(".scReel li").last().boundingBox()];
    expect(Math.abs(reel.y - last.y), "the winner stands in the window").toBeLessThan(20);
    await expect(page.locator(".scReel li").last()).toHaveText("Kyoko");
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/bot-3.png` });
    await expect(page.locator(".scDraw")).toHaveCount(0, { timeout: 16000 });
    await expect(page.locator(".scGoal")).toContainText("0 / 300");
    fire.board({ counters: [], song: null, goal: null, raffle: null });
    await expect(page.locator(".scSong, .scGoal, .scRaffle, .scCorner")).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("chickens: hats, sleep, duel, fox and raid bus, and the emote combo", async ({ page }) => {
    test.setTimeout(120000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("https://static-cdn.jtvnw.net/**", (route) => route.abort());
    const fire = feed(page), shot = async (name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
    const bird = (name, hats = [], more = {}) => ({ name, hats, cup: false, sleeps: false, act: "", acted: 0, ...more });
    const birds = [bird("Mia", ["brille"]), bird("Kyoko", ["krone", "brille"]), bird("Ben", ["schal"]), bird("Lena", [], { sleeps: true }), bird("EinSehrLangerTwitchName"), bird("Tom", [], { cup: true })];
    const seconds = 25, nobody = { birds, duel: null, fox: null, bus: null };
    const drawn = () => page.evaluate(() => { const c = document.querySelector(".scFlock"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n += 1; return n; });
    await page.goto("/stream/control");
    await page.waitForTimeout(1500);
    expect(await drawn()).toBe(0);
    if (SHOTS) await page.addStyleTag({ content: "html.streamOverlay body { background: #4b6b52 !important; }" });
    fire.board({ flock: nobody });
    await expect.poll(drawn).toBeGreaterThan(5000);
    await page.waitForTimeout(2500);
    await shot("flock-1");
    fire.board({ flock: { ...nobody, birds: birds.map((b) => (b.name === "Mia" ? { ...b, act: "tanz", acted: 5 } : b)), duel: { id: "d", age: 0, a: "Ben", b: "Tom", winner: "Ben" } } });
    await page.waitForTimeout(4800);
    await shot("flock-duel");
    await page.waitForTimeout(3300);
    await shot("flock-won");
    fire.board({ flock: { ...nobody, fox: { id: "f", age: 12, seconds, need: 3, have: 1, end: "", victim: "" } }, combo: { id: "k", n: 12, emote: { id: "", name: "😂" }, record: false, over: false } });
    await expect(page.locator(".scCombo")).toContainText("x12");
    await page.waitForTimeout(6500);
    await shot("flock-fox");
    fire.board({ flock: { ...nobody, birds: birds.slice(1), fox: { id: "f", age: 25, seconds, need: 3, have: 1, end: "geschnappt", victim: "Mia" } }, combo: { id: "k", n: 52, emote: { id: "emotesv2_1", name: "KEKW<b>" }, record: true, over: false } });
    await expect(page.locator(".scCombo")).toContainText("KEKW<b>");   // the picture is missing: the name instead
    await page.waitForTimeout(1100);
    await shot("flock-caught");
    fire.board({ flock: { ...nobody, birds: birds.slice(1), bus: { id: "b", age: 0, name: "Kyoko", people: 45 } }, combo: { id: "k", n: 52, emote: { id: "", name: "😂" }, record: true, over: true } });
    await expect(page.locator('.scEffect[data-effect="shockwave"]')).toHaveCount(1);
    await expect(page.locator(".scCombo")).toContainText("NEUER REKORD!");
    await page.waitForTimeout(1000);
    await shot("combo-over");
    await page.waitForTimeout(5000);
    await shot("flock-bus");
    fire.board({ flock: null, combo: null });
    await expect.poll(drawn, { timeout: 8000 }).toBe(0);
    await expect(page.locator(".scCombo")).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("chickens: the police takes one away, and it comes back", async ({ page }) => {
    test.setTimeout(90000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const fire = feed(page), shot = async (name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
    const bird = (name, hats = []) => ({ name, hats, cup: false, sleeps: false, act: "", acted: 0 });
    const rest = { duel: null, fox: null, bus: null }, police = [{ id: "p", age: 0, name: "Ben" }];
    // blue of the car door, which nothing else has
    const car = () => page.evaluate(() => { const c = document.querySelector(".scFlock"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] === 31 && d[i + 1] === 87 && d[i + 2] === 214 && d[i + 3] === 255) n += 1; return n; });
    await page.goto("/stream/control");
    fire.board({ flock: { ...rest, birds: [bird("Mia", ["brille"]), bird("Ben", ["schal"]), bird("Kyoko", ["krone"])], police: [] } });
    await page.waitForTimeout(2500);
    if (SHOTS) await page.addStyleTag({ content: "html.streamOverlay body { background: #4b6b52 !important; }" });
    expect(await car()).toBe(0);
    fire.board({ flock: { ...rest, birds: [bird("Mia", ["brille"]), bird("Kyoko", ["krone"])], police } });
    await expect.poll(car, { timeout: 8000 }).toBeGreaterThan(1000);
    for (let i = 1; i <= 14; i++) { await page.waitForTimeout(900); await shot(`police-${i}`); }
    await expect.poll(car, { timeout: 20000 }).toBe(0);
    await page.waitForTimeout(3000);
    expect(await car()).toBe(0);   // the same news again brings no second car
    fire.board({ flock: null });
    expect(errors).toEqual([]);
  });

  for (const [what, show, after, headline] of [
    ["wedding", { names: ["Mia<b>", "Ben"] }, { mate: true }, "Mia<b> & Benhaben geheiratet! 💍"],
    ["star", { name: "Neuling", text: "ist jetzt Sub!" }, {}, "⭐ Neuling ⭐ist jetzt Sub!"],
    ["ufo", { name: "Ben" }, { alien: true }, ""],
    ["funeral", { name: "Ben" }, {}, ""],
    ["bits", { name: "Fan<b>", bits: 1500 }, {}, "💎 Fan<b> 💎1.500 Bits – Futter für alle!"],
    ["nuke", { name: "Ben" }, {}, "☢️ NUKLEAR-ALARM ☢️Ben wird gleich explodieren!"],
    ["night", {}, {}, "🌙 Gute Nacht! 🌙Danke, dass ihr da wart! 💜"],
    ["train", { name: "Ben" }, {}, ""],
    ["swat", { name: "Ben", kid: "Mien", kid_id: "k1" }, {}, "🚨 SEK-EINSATZ 🚨Ben zielt auf das Küken Mien!"],
    ["affair", { names: ["Mia<b>", "Ben", "Tom"] }, { rides: true }, "Mia<b> geht mit Tom fremd! 💔Ben, schreib !rache"],
    ["revenge", { names: ["Mia<b>", "Ben", "Tom"] }, {}, "Die Ehe von Ben und Mia<b>ist gescheitert 💔"],
  ]) test(`chickens: the scene "${what}" runs once and lets everybody go again`, async ({ page }) => {
    test.setTimeout(120000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const fire = feed(page), shot = async (name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
    const names = ["Mia<b>", "Ben", "Tom", "Kyoko", "Lea", "Max"], rest = { duel: null, fox: null, bus: null, police: [], snipe: null };
    const birds = (done) => names.map((name, i) => ({ name, hats: i === 3 ? ["krone"] : i % 2 ? ["schal"] : [], cup: false, sleeps: i === 4, act: "", acted: 0, mate: done && after.mate && i < 2 ? names[1 - i] : "", alien: Boolean(done && after.alien && i === 1), rides: (done ? after.rides : what === "revenge") && i === 0 ? "Tom" : "", sad: Boolean((done ? after.rides : what === "revenge") && i === 1) }));
    await page.goto("/stream/control");
    const families = what === "swat" ? [{ near: ["Mia<b>", "Tom"], parents: ["Mia<b>", "Tom"], egg: null, kids: [{ id: "k1", name: "Mien", grown: 0.2 }] }] : [];
    fire.board({ flock: { ...rest, birds: birds(false), families, shows: [] } });
    await page.waitForTimeout(2500);
    if (SHOTS) await page.addStyleTag({ content: "html.streamOverlay body { background: #4b6b52 !important; }" });
    fire.board({ flock: { ...rest, birds: birds(false), families, shows: [{ id: "x", age: 0, what, ...show }] } });
    for (let i = 0; i < (SHOTS ? (["bits", "nuke", "night", "train", "swat"].includes(what) ? 99 : ["revenge", "funeral"].includes(what) ? 72 : 48) : 0); i++) { await page.waitForTimeout(230); await shot(`${what}-${String(i).padStart(2, "0")}`); }
    if (!SHOTS && headline) await expect(page.locator(".scBounty p")).toHaveText(headline, { timeout: 30000 });
    if (!SHOTS && !headline) await page.waitForTimeout(16000);
    fire.board({ flock: { ...rest, birds: birds(true), families, shows: [] } });
    if (what === "swat" && !SHOTS) await expect(page.locator(".scBounty p")).toHaveText("Ben ist festgenommen! 🚔Hände weg von den Küken.", { timeout: 20000 });
    await expect(page.locator(".scBounty")).toHaveCount(0, { timeout: 15000 });
    await page.waitForTimeout(["bits", "nuke", "night", "train", "swat"].includes(what) ? 22000 : 6000);
    for (let i = 0; i < 4; i++) { await shot(`${what}-z${i}`); await page.waitForTimeout(700); }
    fire.board({ flock: null });
    await page.waitForTimeout(1500);
    expect(errors).toEqual([]);
  });

  for (const bits of [100, 101]) test(`chickens: ${bits} bits ${bits > 100 ? "make them burst" : "only fill them up"}`, async ({ page }) => {
    test.setTimeout(60000);
    const errors = []; page.on("pageerror", (e) => errors.push(e.message)); const fire = feed(page);
    const flock = { duel: null, fox: null, bus: null, police: [], snipe: null, birds: ["Mia", "Ben", "Tom", "Lea", "Max", "Ida"].map((name) => ({ name, hats: [], cup: false, sleeps: false, act: "", acted: 0 })) };
    const blood = () => page.locator("canvas.scFlock").evaluate((c) => { const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 16) n += d[i + 3] > 200 && d[i] > 90 && d[i] < 200 && d[i + 1] < 25 && d[i + 2] < 25; return n; });
    fire.board({ flock: { ...flock, shows: [] } }); await page.goto("/stream/control"); await page.waitForTimeout(1500);
    if (SHOTS) await page.addStyleTag({ content: "html.streamOverlay body { background: #4b6b52 !important; }" });
    fire.board({ flock: { ...flock, shows: [{ id: "x", age: 0, what: "bits", name: "Fan", bits }] } });
    let most = 0; for (let i = 0; i < 48; i++) { await page.waitForTimeout(400); most = Math.max(most, await blood()); if (SHOTS && i % 4 === 3) await page.screenshot({ path: `${SHOTS}/bits${bits}-${String(i).padStart(2, "0")}.png`, clip: { x: 0, y: 540, width: 1920, height: 540 } }); }
    console.log(bits, "Bits, Blut:", most); if (bits > 100) expect(most).toBeGreaterThan(300); else expect(most).toBeLessThan(40);
    expect(errors).toEqual([]);
  });

  test("chickens: a grill, sausages, a fire and the firefighter", async ({ page }) => {
    test.setTimeout(120000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const fire = feed(page), shot = async (name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
    const birds = ["Mia", "Ben", "Tom", "Lea"].map((name) => ({ name, hats: [], cup: false, sleeps: false, act: "", acted: 0, mate: "", alien: false, rides: "" }));
    const flock = (grill) => ({ flock: { duel: null, fox: null, bus: null, police: [], snipe: null, shows: [], birds, grill } });
    const grill = { id: "g1", age: 0, name: "Mia", heat: 0, need: 5, eaters: [], fire: null };
    await page.goto("/stream/control");
    fire.board(flock(null));
    await page.waitForTimeout(2500);
    if (SHOTS) await page.addStyleTag({ content: "html.streamOverlay body { background: #4b6b52 !important; }" });
    fire.board(flock(grill));
    for (let i = 0; i < 8; i++) { await page.waitForTimeout(500); await shot(`grill-a${i}`); }
    fire.board(flock({ ...grill, heat: 3, eaters: ["Ben", "Tom"] }));
    for (let i = 0; i < 10; i++) { await page.waitForTimeout(500); await shot(`grill-b${i}`); }
    fire.board(flock({ ...grill, heat: 5, eaters: ["Ben", "Tom"], fire: 0 }));
    for (let i = 0; i < 34; i++) { await page.waitForTimeout(500); await shot(`grill-c${String(i).padStart(2, "0")}`); }
    fire.board(flock(null));
    await page.waitForTimeout(2500);
    await shot("grill-z");
    fire.board({ flock: null });
    await page.waitForTimeout(1000);
    expect(errors).toEqual([]);
  });

  test("chickens: an egg hatches, the chick stays with its parents, and somebody sings", async ({ page }) => {
    test.setTimeout(120000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const fire = feed(page), shot = async (name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
    const names = ["Mia", "Ben", "Tom", "Kyoko", "Lea", "Max"], rest = { duel: null, fox: null, bus: null, police: [], snipe: null, shows: [] };
    const birds = names.map((name, i) => ({ name, hats: i === 3 ? ["krone"] : [], cup: false, sleeps: i === 4, act: "", acted: 0, mate: i < 2 ? names[1 - i] : "" }));
    const family = (egg, kids) => [{ near: ["Mia", "Ben"], parents: ["Mia", "Ben"], egg, kids }];
    // pixels of one colour which nothing else has: the cloth of the stage, the cheek of a chick is not enough
    const cloth = () => page.evaluate(() => { const c = document.querySelector(".scFlock"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] === 125 && d[i + 1] === 31 && d[i + 2] === 92 && d[i + 3] === 255) n += 1; return n; });
    let k = 0;
    const film = async (n) => { for (let i = 0; i < n; i++) { await page.waitForTimeout(SHOTS ? 500 : 250); await shot(`family-${String(k++).padStart(2, "0")}`); } };
    await page.goto("/stream/control");
    fire.board({ flock: { ...rest, birds, families: [] } });
    await page.waitForTimeout(2500);
    if (SHOTS) await page.addStyleTag({ content: "html.streamOverlay body { background: #4b6b52 !important; }" });
    for (const n of [0, 7, 17]) { fire.board({ flock: { ...rest, birds, families: family({ id: "e", n, need: 20 }, []) } }); await film(4); }
    const kids = [{ id: "e", name: "Mien", grown: 0 }, { id: "g", name: "Beia", grown: 0.9 }];
    fire.board({ flock: { ...rest, birds, families: family(null, kids) } });
    await film(12);
    expect(await cloth()).toBe(0);
    fire.board({ flock: { ...rest, birds, families: family(null, kids), singer: { name: "Tom", title: "Africa <b>" } } });
    await film(12);
    await expect.poll(cloth, { timeout: 15000 }).toBeGreaterThan(1500);
    fire.board({ flock: { ...rest, birds, families: family(null, kids), singer: { name: "Mia", title: "Ein Lied mit einem wirklich sehr langen Namen, der nie endet" } }, party: null });
    await film(8);
    fire.board({ flock: { ...rest, birds: birds.slice(2), families: [] } });   // the parents are gone, and nobody sings any more
    await film(4);
    await expect.poll(cloth, { timeout: 15000 }).toBe(0);
    fire.board({ flock: null });
    await page.waitForTimeout(1500);
    expect(errors).toEqual([]);
  });

  for (const broken of [false, true]) test(`chickens: the hunter shoots one${broken ? " although it is a mod, because the shield breaks" : ""}, and everybody reads who paid for it`, async ({ page }) => {
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const fire = feed(page), shot = async (name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
    const bird = (name, hats = []) => ({ name, hats, cup: false, sleeps: false, act: "", acted: 0 }), rest = { duel: null, fox: null, bus: null, police: [] };
    await page.goto("/stream/control");
    fire.board({ flock: { ...rest, snipe: null, birds: [bird("Mia", ["brille"]), bird("Ben", ["schal"])] } });
    await page.waitForTimeout(2500);
    if (SHOTS) await page.addStyleTag({ content: "html.streamOverlay body { background: #4b6b52 !important; }" });
    fire.board({ flock: { ...rest, birds: [bird("Mia", ["brille"])], snipe: { id: "s", age: 0, by: "Mia<b>", name: "Ben", shield: false, broken } } });
    for (let i = 0; i < (SHOTS ? 48 : 0); i++) { await page.waitForTimeout(150); await shot(`snipe${broken ? "-broken" : ""}-${String(i).padStart(2, "0")}`); }
    if (!SHOTS) await expect(page.locator(".scBounty p")).toHaveText(`Mia<b> hat einen Kopfgeldjäger auf Ben gesetzt.${broken ? "Der Schild hat versagt!" : ""}`, { timeout: 20000 });
    await expect(page.locator(".scBounty")).toHaveCount(0, { timeout: 12000 });
    expect(errors).toEqual([]);
  });

  test("chickens: who is quiet finds something to do", async ({ page }) => {
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const fire = feed(page), names = ["Mia", "Ben", "Tom", "Kyoko", "Lea", "Max", "Ida", "Olli", "Pia"];
    const tell = (sleeps, shows = []) => fire.board({ flock: { duel: null, fox: null, bus: null, police: [], snipe: null, shows, birds: names.map((name, i) => ({ name, hats: i === 3 ? ["krone"] : [], cup: false, sleeps, lurks: i === 8 && sleeps, act: "", acted: 0 })) } });
    tell(true);
    await page.goto("/stream/control");
    if (SHOTS) await page.addStyleTag({ content: "html.streamOverlay body { background: #4b6b52 !important; }" });
    for (let i = 0; i < 14; i++) {
      await page.waitForTimeout(2000);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/idle-${String(i).padStart(2, "0")}.png`, clip: { x: 0, y: 780, width: 1920, height: 300 } });
    }
    tell(true, [{ id: "star", age: 0, what: "star", name: "Ben" }]);   // a scene takes them away from it, and afterwards they go on
    await page.waitForTimeout(5000);
    tell(false);
    await page.waitForTimeout(2500);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/idle-awake.png`, clip: { x: 0, y: 780, width: 1920, height: 300 } });
    expect(errors).toEqual([]);
  });

  for (const won of [true, false]) test(`chickens: Huhnzilla ${won ? "is defeated" : "eats everybody"}`, async ({ page }) => {
    test.setTimeout(180000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.addInitScript(() => {   // listens to everything that goes to the speakers
      const connect = AudioNode.prototype.connect;
      AudioNode.prototype.connect = function (to, ...more) {
        if (to instanceof AudioDestinationNode) { const ear = this.context.createAnalyser(); ear.fftSize = 32768; connect.call(this, ear); (window.ears ||= []).push(ear); }
        return connect.call(this, to, ...more);
      };
      window.loudness = () => Math.max(0, ...(window.ears || []).map((ear) => { const x = new Float32Array(ear.fftSize); ear.getFloatTimeDomainData(x); return Math.sqrt(x.reduce((sum, v) => sum + v * v, 0) / x.length); }));
    });
    const loud = async (when) => { const x = await page.evaluate(() => window.loudness()); if (SHOTS) console.log(when, x.toFixed(3)); return x; };
    const fire = feed(page), names = ["Mia<b>", "Ben", "Tom", "Kyoko", "Lea", "Max", "Ida", "Olli"];
    const bird = (name, i) => ({ name, hats: i === 3 ? ["krone"] : i % 2 ? ["schal"] : [], cup: false, sleeps: i === 4, act: "", acted: 0 });
    let shots = 0, begin = 0;
    const tell = (zilla) => {
      const age = (Date.now() - begin) / 1000;
      fire.board({ flock: { duel: null, fox: null, bus: null, police: [], snipe: null, birds: names.map(bird), shows: zilla ? [{ id: "z", age, what: "zilla", name: "Mia<b>" }] : [],
        zilla: zilla && { id: "z", age, name: "Mia<b>", hp: 100, end: "", best: "", call: null, last: null, ready: [], down: [], boosts: 0, ...zilla } } });
    };
    const film = async (seconds, what = {}, live = () => ({})) => {
      for (const from = Date.now(); Date.now() - from < seconds * 1000;) {
        tell({ ...what, ...live((Date.now() - from) / 1000) });
        await page.waitForTimeout(250);
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/zilla-${won ? "won" : "lost"}-${String(shots++).padStart(3, "0")}.png` });
      }
    };
    await page.goto("/stream/control");
    tell(null);
    await page.waitForTimeout(3000);
    if (SHOTS) await page.addStyleTag({ content: "html.streamOverlay body { background: #4b6b52 !important; }" });
    begin = Date.now();
    await film(7);
    await expect(page.locator(".scBig.zilla")).toHaveCount(1);
    if (!SHOTS) await expect(page.locator(".scBounty p")).toContainText("HUHNZILLA!", { timeout: 5000 });
    await film(4);
    expect(await loud("music and the first shots")).toBeGreaterThan(0.05);
    const call = (id, what) => (t) => ({ call: { id, what, left: Math.max(0, 5 - t), long: 5 } });
    await film(5, { ready: ["Ben", "Tom", "Kyoko", "Ida"] }, call("a", "laser"));
    await loud("warning");
    const one = { last: { id: "a", what: "laser", hit: ["Lea", "Max", "Olli"] }, down: ["Lea", "Max", "Olli"], hp: 62, boosts: 1 };
    await film(6, one);
    await loud("after the laser");
    await film(5, { ...one, ready: ["Ben", "Tom"] }, call("b", "stampf"));
    const hit = won ? ["Kyoko"] : ["Ben", "Tom", "Kyoko", "Ida"], two = { ...one, last: { id: "b", what: "stampf", hit }, down: [...one.down, ...hit] };
    await film(4, { ...two, end: won ? "" : "huhnzilla" });
    const over = { ...two, hp: won ? 0 : 62, end: won ? "chat" : "huhnzilla", best: won ? "Tom" : "" };
    await film(3, over);
    if (!SHOTS) await expect(page.locator(".scBounty p")).toContainText(won ? "Am schnellsten war Tom" : "HUHNZILLA hat alle gefressen!", { timeout: 8000 });
    await film(9, over);
    tell(null);
    await expect(page.locator(".scBig, .scBounty")).toHaveCount(0, { timeout: 15000 });
    await page.waitForTimeout(4000);
    expect(await loud("over")).toBeLessThan(0.01);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/zilla-${won ? "won" : "lost"}-end.png` });
    expect(errors).toEqual([]);
  });

  test("chickens: a mod has a shield, makes a call, and the beam hits who sent the hunter", async ({ page }) => {
    test.setTimeout(120000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const fire = feed(page), bird = (name, hats = []) => ({ name, hats, cup: false, sleeps: false, act: "", acted: 0 }), rest = { duel: null, fox: null, bus: null, police: [] };
    await page.addInitScript(() => { window.heard = []; const start = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (...a) { if (this.buffer?.numberOfChannels === 2) window.heard.push(this.buffer.duration.toFixed(1)); return start.apply(this, a); }; });
    await page.goto("/stream/control");
    fire.board({ flock: { ...rest, snipe: null, birds: [bird("Mia", ["brille"]), bird("Kyoko", ["krone"])] } });
    await page.waitForTimeout(2500);
    if (SHOTS) await page.addStyleTag({ content: "html.streamOverlay body { background: #4b6b52 !important; }" });
    fire.board({ flock: { ...rest, birds: [bird("Kyoko", ["krone"])], snipe: { id: "s", age: 0, by: "Mia", name: "Kyoko", shield: true } } });
    for (let i = 0; i < (SHOTS ? 44 : 0); i++) { await page.waitForTimeout(340); await page.screenshot({ path: `${SHOTS}/ion-${String(i).padStart(2, "0")}.png` }); }
    if (!SHOTS) {
      await expect(page.locator(".scBeam.fire")).toHaveCount(1, { timeout: 25000 });
      await expect(page.locator(".scBounty p")).toContainText("Mia wollte Kyoko snipen.", { timeout: 8000 });
    }
    await expect(page.locator(".scBeam, .scBounty")).toHaveCount(0, { timeout: 15000 });
    const heard = await page.evaluate(() => window.heard);   // shot, shield, charging, beam: also when nothing else has made a sound before
    for (const length of ["3.4", "1.3", "1.4", "4.0"]) expect(heard).toContain(length);
    expect(errors).toEqual([]);
  });

  test("chickens go wild in party mode, and calm down afterwards", async ({ page }) => {
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const fire = feed(page), names = ["Mia", "Ben", "Kyoko", "Lena", "Tom", "Jule", "Rosi", "Max", "Finn", "Pia"];
    const flock = { birds: names.map((name, i) => ({ name, hats: i === 2 ? ["krone"] : i % 3 ? [] : ["brille"], cup: false, sleeps: i % 2 === 0, act: "", acted: 0 })), duel: null, fox: null, bus: null, police: [], snipe: null };
    const drawn = () => page.evaluate(() => { const c = document.querySelector(".scFlock"), d = c.getContext("2d").getImageData(0, 0, c.width, Math.round(c.height * 0.6)).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n += 1; return n; });
    await page.goto("/stream/control");
    fire.board({ flock });
    await page.waitForTimeout(2500);
    expect(await drawn()).toBeLessThan(500);   // above their heads is nothing
    fire.board({ flock, party: { id: "p", beat: false, filter: "party", left: 60 } });
    await expect.poll(drawn, { timeout: 8000 }).toBeGreaterThan(1500);
    for (let i = 0; i < (SHOTS ? 8 : 0); i++) { await page.waitForTimeout(700); await page.screenshot({ path: `${SHOTS}/rave-${i}.png` }); }
    fire.board({ flock, party: null });
    await expect.poll(drawn, { timeout: 9000 }).toBeLessThan(500);
    expect(errors).toEqual([]);
  });

  test("party mode: disco and changing colours for exactly as long as it lasts", async ({ page }) => {
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const fire = feed(page), end = Date.now() + 9000, light = page.locator(".scParty i");
    fire.board({ party: { id: "p1", left: 8, beat: false, filter: "mittel" } });
    await page.goto("/stream/control");
    await expect(light).toHaveCount(1);
    await page.waitForTimeout(1500);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/party-1.png` });
    const color = () => light.evaluate((n) => getComputedStyle(n).backgroundColor), first = await color();
    const pixels = () => page.locator(".scCanvas").evaluate((c) => { const d = c.getContext("2d").getImageData(c.width / 2 - 50, 60, 100, 100).data; let n = 0; for (let i = 3; i < d.length; i += 4) n += d[i]; return n; });
    expect(await pixels()).toBeGreaterThan(0);
    fire.board({ party: { id: "p1", left: 5, beat: false, filter: "mittel" } });   // counting down does not restart it
    await page.waitForTimeout(3500);
    expect(await color()).not.toBe(first);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/party-2.png` });
    await page.waitForTimeout(Math.max(0, end - Date.now()));
    fire.board({ party: null });
    await expect(light).toHaveCount(0);
    await expect.poll(pixels, { timeout: 5000 }).toBe(0);
    expect(errors).toEqual([]);
  });

  test("party mode: every part on its own, and changed in the middle", async ({ page }) => {
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const fire = feed(page), set = (parts, more = {}) => fire.board({ party: { id: "p1", left: 60, beat: false, filter: "aus", palette: "bunt", tempo: "normal", parts, ...more } });
    const lit = (x, y) => page.locator(".scCanvas").evaluate((c, [px, py]) => { const d = c.getContext("2d").getImageData(Math.max(0, c.width * px - 40), Math.max(0, c.height * py - 40), 80, 80).data; let n = 0; for (let i = 3; i < d.length; i += 4) n += d[i]; return n; }, [x, y]);
    set(["blink"]);
    await page.goto("/stream/control");
    if (SHOTS) await page.addStyleTag({ content: "html.streamOverlay body { background: #39415a !important; }" });
await expect.poll(() => lit(0.01, 0.5)).toBeGreaterThan(0);
    await expect(page.locator(".scParty b")).toHaveCount(0);
    await expect(page.locator(".scParty i")).toHaveCount(0);
    set(["ball"]);
    await expect.poll(() => lit(0.01, 0.5)).toBe(0);
    expect(await lit(0.5, 0.06)).toBeGreaterThan(0);
    await page.waitForTimeout(700);
    for (const [name, parts, more] of SHOTS ? [["blink", ["blink"]], ["laser", ["laser", "fog"], { palette: "neon" }], ["ball", ["ball"]], ["cozy", ["ball", "sparkles", "fog"], { palette: "gold", filter: "leicht" }], ["all", ["ball", "beams", "blink", "laser", "sparkles", "fog", "confetti", "balloons"], { filter: "mittel", tempo: "wild" }], ["pink", ["beams", "confetti", "balloons"], { palette: "pink", filter: "stark" }]] : []) {
      set(parts, more); await page.waitForTimeout(5000); await page.screenshot({ path: `${SHOTS}/look-${name}.png` });
    }
    fire.board({ party: null });
    await expect.poll(() => lit(0.5, 0.06), { timeout: 6000 }).toBe(0);
    expect(errors).toEqual([]);
  });

  test("reads texts aloud one after the other and stops on command", async ({ page }) => {
    const fire = feed(page), asked = [], id = (c) => c.repeat(32);
    const wav = Buffer.alloc(44 + 8000 * 4);   // 2 s of silence, 8 kHz, 16 bit
    wav.write("RIFF", 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write("WAVEfmt ", 8); wav.writeUInt32LE(16, 16);
    wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
    wav.write("data", 36); wav.writeUInt32LE(wav.length - 44, 40);
    await page.route("**/api/stream-control/tts/*", (route) => { asked.push([route.request().url().slice(-32)[0], Date.now()]); return route.fulfill({ contentType: "audio/wav", body: wav }); });
    fire.board({ voice: 0.4 });
    await page.addInitScript(() => { window.volumes = []; const play = Audio.prototype.play; Audio.prototype.play = function () { window.volumes.push(this.volume); return play.call(this); }; });
    await page.goto("/stream/control");
    await page.waitForTimeout(1500);
    fire("tts", { sound: id("a") }); fire("tts", { sound: id("b") }); fire("tts", { sound: "../boese" });
    await expect.poll(() => new Set(asked.map(([c]) => c)).size, { timeout: 6000 }).toBe(2);
    expect(asked.find(([c]) => c === "b")[1] - asked[0][1]).toBeGreaterThan(1500);
    expect(await page.evaluate(() => window.volumes)).toEqual([0.4, 0.4]);
    fire("tts", { sound: id("c") }); fire("stop");
    await page.waitForTimeout(4000);
    expect(asked.some(([c]) => c === "c")).toBe(false);
    fire("tts", { sound: id("d") });
    await expect.poll(() => asked.some(([c]) => c === "d"), { timeout: 4000 }).toBe(true);
  });

  test("chickens: !lurk tucks one in until its owner writes again", async ({ page }) => {
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const fire = feed(page), bird = (name, lurks, hats = []) => ({ name, hats, cup: false, sleeps: lurks, lurks, act: "", acted: 0 });
    const show = (...lurks) => fire.board({ flock: { duel: null, fox: null, bus: null, snipe: null, police: [], shows: [], birds: ["Mia", "Ben", "Kyoko", "Tom"].map((n, i) => bird(n, lurks[i], i === 2 ? ["krone"] : [])) } });
    const blanket = () => page.evaluate(() => { const c = document.querySelector(".scFlock"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] === 244 && d[i + 1] === 241 && d[i + 2] === 255) n += 1; return n; });   // the pillow
    await page.goto("/stream/control");
    show(false, false, false, false);
    await page.waitForTimeout(2000);
    if (SHOTS) await page.addStyleTag({ content: "html.streamOverlay body { background: #4b6b52 !important; }" });
    expect(await blanket()).toBe(0);
    show(true, true, true, false);
    await expect.poll(blanket, { timeout: 4000 }).toBeGreaterThan(50);
    if (SHOTS) { await page.waitForTimeout(800); await page.screenshot({ path: `${SHOTS}/lurk.png` }); }
    show(false, false, false, false);
    await expect.poll(blanket, { timeout: 4000 }).toBe(0);
    expect(errors).toEqual([]);
  });

  test("the chicken of whoever wrote the text moves its beak to the voice", async ({ page }) => {
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const fire = feed(page), rate = 8000, wav = Buffer.alloc(44 + rate * 6);   // 3 s: one second loud, one silent, one loud
    wav.write("RIFF", 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write("WAVEfmt ", 8); wav.writeUInt32LE(16, 16);
    wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
    wav.write("data", 36); wav.writeUInt32LE(wav.length - 44, 40);
    for (let i = 0; i < rate * 3; i++) if (i < rate || i > rate * 2) wav.writeInt16LE(Math.round(Math.sin(i / 4) * 12000), 44 + i * 2);
    await page.route("**/api/stream-control/tts/*", (route) => route.fulfill({ contentType: "audio/wav", body: wav }));
    const throat = () => page.evaluate(() => { const c = document.querySelector(".scFlock"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] === 124 && d[i + 1] === 29 && d[i + 2] === 29 && d[i + 3] === 255) n += 1; return n; });
    const bird = (name) => ({ name, hats: [], cup: false, sleeps: false, act: "", acted: 0 });
    await page.goto("/stream/control");
    fire.board({ voice: 0.4, flock: { duel: null, fox: null, bus: null, snipe: null, police: [], shows: [], birds: [bird("Mia"), bird("Ben")] } });
    await page.waitForTimeout(2000);
    if (SHOTS) await page.addStyleTag({ content: "html.streamOverlay body { background: #4b6b52 !important; }" });
    expect(await throat()).toBe(0);
    fire("tts", { sound: "a".repeat(32), video: "Mia" });
    await expect.poll(throat, { timeout: 6000, intervals: [50] }).toBeGreaterThan(5);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/beak.png` });
    await expect.poll(throat, { timeout: 2500, intervals: [50] }).toBe(0);              // a pause in the voice
    await expect.poll(throat, { timeout: 2500, intervals: [50] }).toBeGreaterThan(5);
    await page.waitForTimeout(2000);
    expect(await throat()).toBe(0);
    fire("tts", { sound: "b".repeat(32), video: "Niemand" });                           // without a chicken it is only read aloud
    await page.waitForTimeout(1500);
    expect(await throat()).toBe(0);
    expect(errors).toEqual([]);
  });

  test("shows shared YouTube videos one after the other for the chosen time", async ({ page }) => {
    const fire = feed(page), clip = page.locator(".scClip");
    // A stand-in for YouTube's player: "err" refuses to play, everything else starts after "playVideo".
    await page.route(/www\.youtube(-nocookie)?\.com/, (route) => route.fulfill({ contentType: "text/html", body: `<script>
      const tell = (m) => parent.postMessage(JSON.stringify(m), "*"); let ready = false; window.got = [];
      addEventListener("message", (e) => { const m = JSON.parse(e.data); window.got.push(m);
        if (m.event === "listening" && !ready) { ready = true; tell({ event: "onReady" }); }
        if (m.func === "playVideo") tell(location.pathname.includes("errerrerrer") ? { event: "onError", info: 150 } : { event: "onStateChange", info: 1 }); });
      </script>` }));
    fire.board({ clip: { volume: 25, small: true } });
    await page.goto("/stream/control");
    await page.waitForTimeout(1500);
    fire("youtube", { video: "../boese:0" }); fire("youtube", { video: "errerrerrer:0" }); fire("youtube", { video: "aaaaaaaaaaa:43", duration: 3 }); fire("youtube", { video: "bbbbbbbbbbb:0", duration: 30 });
    await expect(page.locator(".scClipNote")).toBeVisible({ timeout: 4000 });
    await expect(clip).toHaveClass(/small play/, { timeout: 8000 });
    await expect(clip.locator("iframe")).toHaveAttribute("src", /aaaaaaaaaaa.*start=43/);
    const got = await page.frames().find((f) => f.url().includes("aaaaaaaaaaa")).evaluate(() => window.got);
    expect(got.find((m) => m.func === "setVolume").args).toEqual([25]);
    await expect(clip.locator("iframe")).toHaveAttribute("src", /bbbbbbbbbbb/, { timeout: 6000 });
    await expect(clip).toHaveClass(/play/);
    fire("stop");
    await expect(clip).toHaveCount(0, { timeout: 4000 });
  });

  test("a shared video also plays where sound needs a click, if necessary with YouTube's other player", async ({ page }) => {
    const fire = feed(page), clip = page.locator(".scClip"), notes = [], played = [];
    page.on("request", (r) => { const id = new URL(r.url()).searchParams.get("played"); if (id) played.push(id); });
    page.on("request", (r) => { const note = new URL(r.url()).searchParams.get("clip"); if (note) notes.push(note); });
    // Refuses to play with sound and pauses when it is unmuted later, like Chrome without a click.
    const player = (dead) => `<script>const tell = (m) => parent.postMessage(JSON.stringify(m), "*"); let ready = false, muted = false, playing = false;
      addEventListener("message", (e) => { const m = JSON.parse(e.data);
        if (m.event === "listening" && !ready) { ready = true; tell({ event: "onReady" }); }
        if (m.func === "mute") muted = true;
        if (m.func === "unMute") { muted = false; if (playing) { playing = false; tell({ event: "onStateChange", info: 2 }); } }
        if (m.func === "playVideo") { playing = muted && !${dead}; tell({ event: "onStateChange", info: playing ? 1 : -1 }); } });</script>`;
    await page.route("https://www.youtube-nocookie.com/**", (route) => route.fulfill({ contentType: "text/html", body: player(route.request().url().includes("bbbbbbbbbbb")) }));
    await page.route("https://www.youtube.com/**", (route) => route.fulfill({ contentType: "text/html", body: player(false) }));
    await page.goto("/stream/control");
    await page.waitForTimeout(1500);
    fire("youtube", { video: "aaaaaaaaaaa:0", duration: 3 });
    await expect(clip).toHaveClass(/play/, { timeout: 6000 });
    await expect(clip).toHaveCount(0, { timeout: 6000 });
    expect(notes).toEqual(["h0.s-1.m.s1.s2.stumm.s1"]);
    expect(played, "tells the server once that the video is running").toHaveLength(1);
    fire("youtube", { video: "bbbbbbbbbbb:0", duration: 3 });
    await expect(clip).toHaveClass(/play/, { timeout: 14000 });
    await expect(clip.locator("iframe")).toHaveAttribute("src", /www\.youtube\.com/);
  });

  test("real YouTube", async ({ page }) => {
    test.skip(!process.env.REAL_YOUTUBE, "needs the internet");
    const fire = feed(page);
    await page.goto("/stream/control");
    await page.waitForTimeout(1500);
    fire("youtube", { video: "jNQXAC9IVRw:2", duration: 6 });
    await expect(page.locator(".scClip")).toHaveClass(/play/, { timeout: 20000 });
    await page.waitForTimeout(3000);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/youtube.png` });
    await expect(page.locator(".scClip")).toHaveCount(0, { timeout: 8000 });
  });

  test("Werbung plays the chosen video full screen and hides when it ends", async ({ page }) => {
    const fire = feed(page);
    await page.goto("/stream/control");
    await page.waitForTimeout(1500);
    fire("ad", { video: "after-play" });
    const video = page.locator(".scAd video");
    await expect(video).toHaveAttribute("data-film", "/stream-media/after-play-nachtschicht.mp4", { timeout: 4000 });
    await expect(page.locator(".scAdTag")).toContainText("WERBUNG");
    await page.waitForFunction(() => { const v = document.querySelector(".scAd video"); return v && v.currentTime > 0.5; }, null, { timeout: 15000 });
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/ad.png` });
    await page.evaluate(() => { const v = document.querySelector(".scAd video"); v.currentTime = v.duration - 0.3; });
    await expect(page.locator(".scAd")).toHaveCount(0, { timeout: 6000 });
  });

  test("Werbung is fetched in advance and then needs no internet", async ({ page }) => {
    test.setTimeout(90000);
    const fire = feed(page), films = ["kanaltrailer-2", "marelle-trailer", "after-play-nachtschicht", "tierdoku-stream-huhn", "gacker-tv-nachrichten"].map((f) => `/stream-media/${f}.mp4`);
    await page.goto("/stream/control");
    const kept = () => page.evaluate(async () => (await (await caches.open("stream-films")).keys()).map((r) => new URL(r.url).pathname));
    await expect.poll(kept, { timeout: 60000 }).toEqual(films);
    const asked = [];
    await page.route("**/stream-media/*.mp4", (route) => { asked.push(route.request().method()); return route.abort(); });
    fire("ad", { video: "kanaltrailer" });
    await page.waitForFunction(() => document.querySelector(".scAd video")?.currentTime > 5, null, { timeout: 15000 });
    expect(await page.evaluate(() => { const v = document.querySelector(".scAd video"); return [v.src.startsWith("blob:"), v.buffered.length > 0]; })).toEqual([true, true]);
    expect(asked).toEqual([]);
  });

  test("Werbung silences everything else, and waiting texts and videos come afterwards", async ({ page }) => {
    await page.addInitScript(() => {
      window.made = [];
      const Real = window.Audio;
      window.Audio = function (src) { const el = new Real(src); window.made.push(el); return el; };
    });
    const fire = feed(page), asked = [];
    page.on("request", (r) => { if (r.url().includes("/api/stream-control?ad")) asked.push(new URL(r.url()).search); });
    await page.route("**/stream-media/sounds/**", (route) => route.fulfill({ contentType: "audio/wav", body: silence(20) }));
    await page.route("**/api/stream-control/tts/**", (route) => route.fulfill({ contentType: "audio/wav", body: silence(20) }));
    const playing = () => page.evaluate(() => window.made.filter((a) => !a.paused).map((a) => new URL(a.src).pathname.split("/").pop()));
    const first = "a".repeat(32), second = "b".repeat(32);
    await page.goto("/stream/control");
    await page.waitForTimeout(1500);
    fire("sound", { sound: "tuturu" }); fire("tts", { sound: first });
    await expect.poll(playing).toEqual(["tuturu.mp3", first]);
    fire("ad", { video: "after-play" });
    const ad = page.locator(".scAd video");
    await expect(ad).toHaveCount(1, { timeout: 4000 });
    expect(await playing()).toEqual([]);
    fire("sound", { sound: "tuturu" }); fire("tts", { sound: second }); fire("youtube", { video: "jNQXAC9IVRw:2", duration: 6 });
    await page.waitForFunction(() => document.querySelector(".scAd video")?.currentTime > 2, null, { timeout: 15000 });
    expect(await playing()).toEqual([]);
    await expect(page.locator(".scClip")).toHaveCount(0);
    expect(asked.some((q) => q.startsWith("?ad=3&film="))).toBe(true);
    expect(asked).not.toContain("?ad_over=3");
    fire("ad-stop");
    await expect(page.locator(".scAd")).toHaveCount(0, { timeout: 4000 });
    expect(asked).toContain("?ad_over=3");
    await expect.poll(playing).toEqual([first]);      // was interrupted, so it starts again; the second one waits
    await expect(page.locator(".scClip")).toHaveCount(1);
    const before = asked.length;   // what is asked from here on
    await page.waitForTimeout(1500);
    expect(asked.length).toBe(before);                // no more reports
  });

  test("Werbung that gets stuck is woken up again", async ({ page }) => {
    const fire = feed(page);
    await page.goto("/stream/control");
    await page.waitForTimeout(1500);
    fire("ad", { video: "kanaltrailer" });
    await page.waitForFunction(() => document.querySelector(".scAd video")?.currentTime > 1, null, { timeout: 15000 });
    const at = await page.evaluate(() => { const v = document.querySelector(".scAd video"); v.pause(); return v.currentTime; });
    await page.waitForFunction((t) => document.querySelector(".scAd video")?.currentTime > t + 1, at, { timeout: 8000 });
    await page.evaluate(() => { const v = document.querySelector(".scAd video"); v.playbackRate = 0; window.jumped = 0; v.addEventListener("seeking", () => { window.jumped += 1; }); });
    await page.waitForFunction(() => window.jumped > 0, null, { timeout: 9000 });
  });

  test("Werbung that cannot play gives the sound back at once", async ({ page }) => {
    const fire = feed(page), asked = [];
    page.on("request", (r) => { if (r.url().includes("/api/stream-control?")) asked.push(new URL(r.url()).search); });
    await page.route("**/stream-media/*.mp4", (route) => route.fulfill({ status: 404 }));
    await page.goto("/stream/control");
    await page.waitForTimeout(1500);
    fire("ad", { video: "kanaltrailer" });
    await expect.poll(() => asked, { timeout: 5000 }).toContain("?ad_over=1");
    await expect(page.locator(".scAd")).toHaveCount(0);
  });
});

test.describe("breaks", () => {
  test.use({ viewport: { width: 1920, height: 1080 } });
  const now = () => Date.now() / 1000;

  test("timer counts down, stands still while paused, and up", async ({ page }) => {
    const fire = feed(page), clock = { id: "a", label: "Pause <b>", place: "oben-rechts", mode: "down", zero: now() + 63, value: null };
    fire.board({ clock });
    await page.goto("/stream/control");
    const text = page.locator(".scClock b");
    await expect(text).toHaveText(/^(1:0[0-3]|0:59)$/);
    await expect(page.locator(".scClock span")).toHaveText("Pause <b>");
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/clock.png` });
    fire.board({ clock: { ...clock, zero: now() + 2 } });
    await expect(page.locator(".scClock.soon")).toBeVisible();
    await expect(page.locator(".scClock.done b")).toHaveText("0:00", { timeout: 6000 });
    fire.board({ clock: { ...clock, zero: null, value: 125.2 } });
    await expect(text).toHaveText("⏸ 2:06");
    fire.board({ clock: { ...clock, mode: "up", place: "mitte", zero: now() - 3700 } });
    await expect(page.locator(".scClockMid b")).toHaveText(/^1:01:4\d$/);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/clock-mid.png` });
    fire.board({ clock: null });
    await expect(page.locator(".scClock")).toHaveCount(0);
  });

  test("clip cinema plays what the server says, reports it, and gives way to adverts", async ({ page }) => {
    const fire = feed(page), asked = [];
    page.on("request", (r) => { if (r.url().includes("/api/stream-control?")) asked.push(new URL(r.url()).search); });
    await page.route("https://clips.twitch.tv/**", (route) => route.fulfill({ contentType: "text/html", body: "<body style='background:#264'>" }));
    const clip = { key: "k1", id: "Slug-1_a", title: "Das <i>war</i> knapp", by: "Mia", seconds: 30 };
    fire.board({ cinema: { id: "c1", until: now() + 300, clip: null } });
    await page.goto("/stream/control");
    await expect(page.getByText("CLIP-KINO")).toBeVisible();
    fire.board({ cinema: { id: "c1", until: now() + 300, clip } });
    const frame = page.locator(".scCinemaScreen");
    await expect(frame).toHaveAttribute("src", /embed\?clip=Slug-1_a&parent=127\.0\.0\.1&autoplay=true&muted=false/);
    await page.waitForTimeout(2500);
    await expect(page.locator(".scCinemaTitle")).toContainText("Das <i>war</i> knapp");
    await expect(page.locator(".scCinemaTitle")).toContainText("Clip von Mia");
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/cinema.png` });
    expect(asked).toContain("?cinema=c1");
    fire.board({ cinema: { id: "c1", until: now() + 300, clip }, goal: { n: 45, target: 3000, label: "Chat Ziel", place: "oben", rounds: 0 }, corner: "oben-links", counters: [{ name: "a", label: "Tode", emoji: "💀", value: 7 }],
      clock: { id: "t", mode: "down", label: "Pause", place: "oben-links", zero: now() + 100, value: null }, raffle: { id: "r", prize: "Key", count: 3 }, flock: { birds: [{ name: "Mia", hats: [], sleeps: false, cup: false, act: "", acted: 0 }] } });
    await expect(page.locator(".scCinemaMore .scClock")).toBeVisible();
    await expect(page.locator(".scCinemaMore .scRaffle")).toBeVisible();
    await expect(page.locator(".scGoal, .scBoard")).toHaveCount(0);
    // Twitch does not start a player that is covered or faded: ask the browser in the same way.
    const free = () => page.evaluate(() => new Promise((done) => {
      const watch = new IntersectionObserver(([e]) => { watch.disconnect(); done(e.isVisible && e.intersectionRatio === 1); }, { trackVisibility: true, delay: 100 });
      watch.observe(document.querySelector(".scCinemaScreen"));
    }));
    expect(await free()).toBe(true);
    fire("confetti-cannon"); fire("gg");
    await expect(page.locator(".scEffect")).toHaveCount(2, { timeout: 4000 });
    expect(await free()).toBe(true);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/cinema-goal.png` });
    fire("ad", { video: "after-play" });
    await expect(page.locator(".scAd")).toHaveCount(1, { timeout: 4000 });
    await expect(frame).toHaveCount(0);
    fire("ad-stop");
    await expect(frame).toHaveCount(1, { timeout: 4000 });
    fire.board({});
    await expect(page.locator(".scCinema")).toHaveCount(0);
  });

  test("credits roll and stop on the last words", async ({ page }) => {
    const fire = feed(page), names = Array.from({ length: 40 }, (_, i) => `Zuschauer_${i}`);
    const credits = { channel: "einsmarello", title: "Horror <b>", game: "After Play", date: "16.12.2026", ending: "Danke! 💜", speed: "schnell",
      sections: [{ title: "💜 Neue Follower", names: ["Mia", "Ben<i>"] }, { title: "🏆 Fleißigste im Chat", names: ["Mia · 240 Nachrichten"] }, { title: "🎬 Im Chat dabei", names }], numbers: [{ n: 1284, label: "Nachrichten" }, { n: 41, label: "Leute im Chat" }] };
    await page.route("**/api/stream-control/credits", (route) => route.fulfill({ json: { credits } }));
    await page.goto("/stream/control");
    await page.waitForTimeout(1500);
    fire("credits");
    await expect(page.locator(".scCredits h1")).toHaveText("einsmarello", { timeout: 4000 });
    for (const [n, wait] of [[1, 6500], [2, 6000]]) { await page.waitForTimeout(wait); if (SHOTS) await page.screenshot({ path: `${SHOTS}/credits-${n}.png` }); }
    await expect.poll(async () => Math.abs(Math.round((await page.locator(".scRoll footer").boundingBox()).y)), { timeout: 30000 }).toBe(0);
    fire("credits-stop");
    await expect(page.locator(".scCredits")).toHaveCount(0, { timeout: 4000 });
  });
});

function silence(seconds) {
  const wav = Buffer.alloc(44 + 8000 * 2 * seconds);
  wav.write("RIFF", 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write("WAVEfmt ", 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write("data", 36); wav.writeUInt32LE(wav.length - 44, 40);
  return wav;
}

// The real sounds are not in Git: serve two seconds of silence instead.
async function fakeSounds(page) {
  const wav = Buffer.alloc(44 + 8000 * 4); // 2 s, 8 kHz, 16 bit
  wav.write("RIFF", 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write("WAVEfmt ", 8); wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16000, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write("data", 36); wav.writeUInt32LE(wav.length - 44, 40);
  await page.route("**/stream-media/sounds/**", (route) => (route.request().url().includes("sounds.json")
    ? route.fulfill({ json: [{ id: "kgf", label: "KGF", emoji: "😈", dur: 21.2 }, { id: "tuturu", label: "Tuturu", emoji: "🎀", dur: 1.2 }] })
    : route.fulfill({ body: wav, contentType: "audio/wav" })));
  await page.addInitScript(() => {
    window.sounds = [];
    const Real = window.Audio;
    window.Audio = function Audio(src) { const el = new Real(src); window.sounds.push(el); return el; };
  });
}

for (const muted of [false, true]) {
  test(`soundboard: the overlay ${muted ? "stays silent as a preview" : "plays sounds and stops them"}`, async ({ page }) => {
    await fakeSounds(page);
    const fire = feed(page);
    await page.goto(`/stream/control${muted ? "?muted=1" : ""}`);
    await page.waitForTimeout(1500);
    fire("sound", { sound: "tuturu" });
    if (muted) {
      await page.waitForTimeout(2000);
      expect(await page.evaluate(() => window.sounds.length)).toBe(0);
      return;
    }
    await page.waitForFunction(() => window.sounds[0]?.currentTime > 0, null, { timeout: 5000 });
    expect(await page.evaluate(() => window.sounds[0].src)).toContain("/stream-media/sounds/tuturu.mp3");
    await page.waitForFunction(() => window.sounds[0].ended, null, { timeout: 5000 });
    await page.evaluate(() => { const P = window.Audio; window.Audio = function Audio(src) { const el = new P(src); el.loop = true; return el; }; });
    fire("sound", { sound: "kgf" });
    await page.waitForFunction(() => window.sounds[1]?.currentTime > 0, null, { timeout: 5000 });
    fire("sound-stop");
    await page.waitForFunction(() => window.sounds[1].paused, null, { timeout: 5000 });
  });
}

test("the overlay reloads itself after a website update", async ({ page }) => {
  feed(page);
  let loads = 0, checks = 0, updated = false;
  await page.route("**/stream/control", async (route) => {
    if (route.request().isNavigationRequest()) { loads += 1; return route.continue(); }
    checks += 1;
    const response = await route.fetch();
    const body = await response.text();
    return route.fulfill({ response, body: updated ? body.replace(/index-[\w-]+\.js/, "index-newbuild.js") : body });
  });
  await page.clock.install();
  await page.goto("/stream/control");
  await expect(page.locator(".scRoot")).toBeAttached();
  await page.clock.runFor(31000);
  await expect.poll(() => checks).toBe(1);
  expect(loads).toBe(1);
  updated = true;
  await page.clock.runFor(31000);
  await expect.poll(() => loads).toBe(2);
});

test("admin tab fires effects, custom durations, ads and the stop button", async ({ page }) => {
  const posts = [];
  await fakeSounds(page);
  await page.route("**/api/**", (route) => {
    const req = route.request(), path = new URL(req.url()).pathname;
    if (path.endsWith("/api/admin/stream-control")) {
      expect(req.headers()["x-admin-password"]).toBe("test-password");
      posts.push(req.postDataJSON());
      return route.fulfill({ json: { event: { id: posts.length, ...req.postDataJSON() }, message: "Läuft im Stream." } });
    }
    if (path.endsWith("/api/stream-control")) return route.fulfill({ json: { server_time: Date.now() / 1000, last_id: 0, events: [] } });
    if (path.endsWith("/admin/overview")) return route.fulfill({ json: { users: [], registration_requests: [], support_messages: [], wishes: [] } });
    if (path.endsWith("/auth/me")) return route.fulfill({ json: { user: null } });
    return route.fulfill({ json: [] });
  });
  await page.goto("/#admin");
  await page.getByLabel("Admin Passwort").fill("test-password");
  await page.getByRole("button", { name: "Dashboard laden" }).click();
  await page.getByRole("button", { name: "Stream Control", exact: true }).click();
  await expect(page.locator(".scBtn")).toHaveCount(49);
  await expect(page.getByLabel("Stream-Control-URL")).toHaveValue(/\/stream\/control$/);
  await expect(page.locator(".scPreview iframe")).toHaveAttribute("src", "/stream/control?muted=1");
  await page.getByRole("button", { name: "Ton aus" }).click();
  await expect(page.locator(".scPreview iframe")).toHaveAttribute("src", "/stream/control");
  await page.getByRole("button", { name: "Ton an" }).click();
  await expect(page.locator(".scPreview iframe")).toHaveAttribute("src", "/stream/control?muted=1");
  await page.locator(".scBtn", { hasText: "Konfetti-Kanone" }).click();
  await expect.poll(() => posts.length).toBe(1);
  expect(posts[0]).toEqual({ effect: "confetti-cannon", duration: 8 });
  await expect(page.locator(".scBtn.live")).toContainText("läuft");
  await page.getByLabel("Eigene Dauer statt Standard").check();
  await page.locator(".scDuration input[type=range]").fill("25");
  await page.locator(".scBtn", { hasText: "Schwarz-Weiß + Regen" }).click();
  await expect.poll(() => posts.length).toBe(2);
  expect(posts[1]).toEqual({ effect: "noir-rain", duration: 25 });
  await page.locator(".scVideo", { hasText: "After Play" }).click();
  await page.getByRole("button", { name: "Werbung abspielen" }).click();
  await expect.poll(() => posts.length).toBe(3);
  expect(posts[2]).toMatchObject({ effect: "ad", video: "after-play" });
  await page.getByRole("button", { name: "ALLES STOPPEN" }).click();
  await expect.poll(() => posts.length).toBe(4);
  expect(posts[3].effect).toBe("stop");
  await expect(page.locator(".scBtn.live")).toHaveCount(0);
  await page.locator(".scSoundPlay", { hasText: "KGF" }).click();
  await expect.poll(() => posts.length).toBe(5);
  expect(posts[4]).toEqual({ effect: "sound", sound: "kgf" });
  await expect(page.locator(".scSound.live")).toContainText("läuft");
  await page.getByRole("button", { name: "Tuturu nur bei mir anhören" }).click();
  await page.waitForFunction(() => window.sounds[0]?.currentTime > 0);
  await page.getByRole("button", { name: "Sounds stoppen" }).click();
  await expect.poll(() => posts.length).toBe(6);
  expect(posts[5]).toEqual({ effect: "sound-stop" });
  await expect(page.locator(".scSound.live")).toHaveCount(0);
  await page.getByLabel("Sound suchen").fill("tutu");
  await expect(page.locator(".scSound")).toHaveCount(1);
  if (SHOTS) await page.locator(".streamControl").screenshot({ path: `${SHOTS}/admin.png` });
});

test("a browser source with the server's number moves to the domain, where YouTube allows more videos", async ({ page, baseURL }) => {
  let up = false;
  await page.route(/^https:\/\/(62\.238\.49\.219|my-aviary\.de)\//, async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/health" && !up) return route.abort();
    if (url.pathname.startsWith("/api/")) return route.fulfill({ json: { last_id: 0, events: [], server_time: 0 } });
    return route.fulfill({ response: await route.fetch({ url: baseURL + url.pathname + url.search }) });
  });
  await page.goto("https://62.238.49.219/stream/control?muted=1");
  await page.waitForTimeout(800);
  expect(page.url(), "stays while the domain cannot be reached").toContain("62.238.49.219");
  up = true;
  await page.reload();
  await page.waitForURL("https://my-aviary.de/stream/control?muted=1");
});
