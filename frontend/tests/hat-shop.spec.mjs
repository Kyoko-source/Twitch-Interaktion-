// The hats on stream (HatHunt.jsx, flock.js) and the shop below the stream (tools/hat-extension).
import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";
const S = process.env.HAT_SHOTS, dir = new URL("../../tools/hat-extension/", import.meta.url);
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="130" viewBox="0 0 100 130"><path d="M26 78 50 10 74 78Z" fill="#5b3fc4"/></svg>';
const hat = (id, name, rarity, label, price, own = false) => ({ id, name, rarity, label, price, svg, own });
const art = Object.fromEntries([["zauberhut", "Zauberhut"], ["strohhut", "Strohhut"], ["oktopus", "Oktopus"]].map(([id, name]) => [id, { name, svg }]));
const known = { known: true, name: "Mia<b>", grain: 450, worn: "zauberhut", hats: [hat("cowboyhut", "Cowboyhut", "common", "Gewöhnlich", 150), hat("zauberhut", "Zauberhut", "rare", "Selten", 750, true), hat("phoenixkrone", "Phönixkrone", "legendary", "Legendär", 6000)],
  found: [hat("toaster", "Toaster", "secret", "Geheim", 0, true)], hidden: 4, earn: { message: 5, bits: 100, sub: 250 }, problem: "" };
const data = { known, anon: { ...known, known: false, name: "", grain: 0, worn: "", found: [], hidden: 5 } };
test("overlay", async ({ page }) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 1920, height: 1080 });
  const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  let board = {};
  await page.route("**/api/**", (r) => r.fulfill({ json: r.request().url().includes("/api/stream-control") ? { server_time: Date.now() / 1000, last_id: 0, events: [], ...board } : [] }));
  const ids = Object.keys(art), flock = { birds: ids.map((id, i) => ({ name: art[id].name, hats: i === 1 ? ["brille", "krone"] : [], hat: id, cup: false, sleeps: i === 4, act: "", acted: 0 })), wardrobe: Object.fromEntries(ids.map((id) => [id, art[id].svg])), duel: null, fox: null, bus: null };
  board = { flock, sizes: { flock: 170 } };
  await page.goto("/stream/control");
  await page.addStyleTag({ content: "html.streamOverlay body { background: #4b6b52 !important; }" });
  await page.waitForTimeout(3500);
  if (S) await page.screenshot({ path: `${S}/flock.png`, clip: { x: 0, y: 560, width: 1920, height: 520 } });
  const hunt = { id: "h", phase: "fly", left: 24, svg: art.oktopus.svg, claims: 0, sentence: "", who: "", hat: "" };
  for (const [name, more, wait] of [["fly", {}, 5000], ["race", { claims: 2, left: 6 }, 1500], ["ready", { phase: "ready", claims: 2 }, 1600], ["type", { phase: "type", sentence: "Hühner können fliegen, nur nicht weit.", left: 52 }, 1600], ["won", { phase: "won", who: "EinSehrLangerTwitchName", hat: "Oktopus" }, 1600]]) {
    board = { hunt: { ...hunt, ...more } }; await page.waitForTimeout(wait);
    await expect(page.locator(".scHunt")).toContainText({ fly: "!claim", race: "Mehrere wollen", ready: "fehlerfrei", type: "nur nicht weit.", won: "Oktopus" }[name]);
    if (S) await page.screenshot({ path: `${S}/${name}.png` });
  }
  expect(errors).toEqual([]);
});
test("panel", async ({ page }) => {
  await page.setViewportSize({ width: 318, height: 500 });
  const errors = [], asked = []; page.on("pageerror", (e) => errors.push(e.message));
  let answer = data.anon;
  await page.route("https://x.ext-twitch.tv/**", (r) => { const f = new URL(r.request().url()).pathname.slice(1); return r.fulfill({ body: readFileSync(new URL(f, dir)), contentType: { html: "text/html", css: "text/css", js: "text/javascript" }[f.split(".")[1]], headers: { "Content-Security-Policy": "default-src 'self'; script-src 'self' https://extension-files.twitch.tv; style-src 'self' 'unsafe-inline'; connect-src https://my-aviary.de" } }); });
  await page.route("https://extension-files.twitch.tv/**", (r) => r.fulfill({ contentType: "text/javascript", body: "window.Twitch={ext:{onAuthorized:(f)=>{window.auth=f;setTimeout(()=>f({token:'t'}),50)},actions:{requestIdShare:()=>{window.shared=true}}}}" }));
  await page.route("https://my-aviary.de/**", (r) => { asked.push(r.request().method() + r.request().postData()); return r.fulfill({ json: answer, headers: { "Access-Control-Allow-Origin": "*" } }); });
  await page.goto("https://x.ext-twitch.tv/panel.html");
  await page.getByRole("button", { name: "Mit Twitch verbinden" }).click();
  expect(await page.evaluate(() => window.shared)).toBe(true);
  if (S) await page.screenshot({ path: `${S}/panel-anon.png` });
  answer = data.known; await page.evaluate(() => window.auth({ token: "t2" }));
  await expect(page.locator(".grain")).toContainText("450");
  if (S) await page.screenshot({ path: `${S}/panel.png` });
  await page.getByRole("button", { name: /Cowboyhut/ }).click();
  await page.getByRole("button", { name: "Kaufen für 150 Körner" }).click();
  await expect.poll(() => asked.at(-1)).toBe('POST{"token":"t2","do":"buy","hat":"cowboyhut"}');
  if (S) await page.screenshot({ path: `${S}/panel-buy.png` });
  await page.getByRole("button", { name: /Phönixkrone/ }).click();
  await expect(page.locator(".bar")).toContainText("5550");
  await page.locator(".shelf").evaluate((n) => { n.scrollTop = 9999; });
  if (S) await page.screenshot({ path: `${S}/panel-end.png` });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(318);
  expect(errors).toEqual([]); expect(asked.every((a) => a.startsWith("POST"))).toBe(true);
});
