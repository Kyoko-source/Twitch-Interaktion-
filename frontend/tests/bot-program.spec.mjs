import { test, expect } from "@playwright/test";

const SHOTS = process.env.BOT_SHOTS;

async function server(page) {
  const calls = [];
  const state = {
    me: "einsmarello", channel: "einsmarello", bot: "magical_kyoko_", connected: true, reason: "", on: true, who: "alle", pause: 60, off: [],
    commands: [{ name: "discord", text: "Komm vorbei: https://example.org" }],
    effects: [{ name: "konfetti", label: "konfetti", emoji: "🎉" }, { name: "huehner", label: "hühner", emoji: "🐔" }, { name: "pizza", label: "pizza", emoji: "🍕" }],
    sounds: [{ name: "tuturu", label: "Tuturu", emoji: "🎀", dur: 1 }, { name: "kgf", label: "KGF", emoji: "😈", dur: 21 }],
    recent: [{ at: 990, name: "Mia<b>", text: "!pizza" }], now: 1000,
  };
  let polls = 0;
  await page.route("**/api/bot/**", (route) => {
    const request = route.request(), path = new URL(request.url()).pathname.replace("/api/bot/", ""), body = request.postDataJSON();
    if (path === "login") return route.fulfill({ json: { key: "k", url: "https://www.twitch.tv/activate?device-code=ABCD", code: "ABCD", interval: 0.2 } });
    if (path === "login/k") { polls += 1; return route.fulfill({ json: polls < 2 ? { waiting: true } : { token: "geheim", name: "einsmarello" } }); }
    if (request.headers().authorization !== "Bearer geheim") return route.fulfill({ status: 401, json: { detail: "Bitte neu anmelden." } });
    if (path !== "state") calls.push([request.method(), path, body]);
    if (path === "settings") Object.assign(state, body);
    if (path === "switch") state.off = body.on ? state.off.filter((n) => n !== body.name) : [...state.off, body.name];
    if (path === "commands") {
      if (body.name === "pizza") return route.fulfill({ status: 400, json: { detail: "!pizza ist schon vergeben." } });
      state.commands = [...state.commands.filter((c) => c.name !== body.old), { name: body.name, text: body.text }];
    }
    if (path.startsWith("commands/")) state.commands = state.commands.filter((c) => c.name !== path.slice(9));
    return route.fulfill({ json: path === "fire" || path === "logout" ? { ok: true } : state });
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
  await expect(page.getByRole("heading", { name: "Hallo einsmarello!" })).toBeVisible();
  await expect(page.getByText("Mia<b>")).toBeVisible();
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
  await page.getByRole("button", { name: /^Subs/ }).click();
  await page.getByRole("button", { name: /^5 Minuten/ }).click();
  await expect(page.getByRole("button", { name: /^5 Minuten/ })).toHaveAttribute("aria-pressed", "true");
  await shot("6-einstellungen");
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
