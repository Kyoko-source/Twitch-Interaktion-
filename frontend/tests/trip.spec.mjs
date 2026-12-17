// The story of a trip and the result of the vote on Discord (src/stream/Trip.jsx).
import { test, expect } from "@playwright/test";
const S = process.env.TRIP_SHOTS;
test("trip and game vote on stream", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  let board = {};
  await page.route("**/api/**", (r) => r.fulfill({ json: r.request().url().includes("/api/stream-control") ? { server_time: Date.now() / 1000, last_id: 0, events: [], ...board } : [] }));
  const flock = { birds: ["Mia", "Ben"].map((name) => ({ name, hats: [], cup: false, sleeps: false, act: "", acted: 0 })) };
  await page.goto("/stream/control");
  await page.addStyleTag({ content: "html.streamOverlay body { background: #4b6b52 !important; }" });
  const hat = '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="130" viewBox="0 0 100 130"><g stroke="#281609" stroke-width="4"><path d="M50 18 75 80C60 86 40 86 25 80Z" fill="#ff5fa8"/></g></svg>';
  const trips = [["wiese", "auf der Wiese", "🐑", "Es wollte einem Schaf die Haare schneiden. Das Schaf trägt jetzt eine Mütze und redet nicht mehr mit ihm.", ""], ["wald", "im Wald", "🐻", "Es hat einen Bären geweckt.", hat], ["berg", "auf dem Berg", "🐐", "Es hat mit einer Ziege gewettet.", hat]];
  for (const [place, where, prop, text, worn] of trips) {
    board = { flock, trip: { id: place, name: "Mia_<b>LangerName12345", place, where, prop, text, hat: worn } };
    await expect(page.locator(".scTrip")).toContainText(`Das Huhn von Mia_<b>LangerName12345 war ${where}!`);
    if (S) { await page.waitForTimeout(1600); await page.screenshot({ path: `${S}/trip-${place}-1.png` }); await page.waitForTimeout(4200); await page.screenshot({ path: `${S}/trip-${place}-2.png` }); }
  }
  board = { flock, vote: { id: "v", games: [{ name: "Silent <b>Hill", n: 7 }, { name: "After Play", n: 4 }, { name: "Minecraft", n: 0 }], won: ["Silent <b>Hill"] } };
  await expect(page.locator(".scTrip")).toHaveCount(0); await expect(page.locator(".scGames h2")).toHaveText("🎮 Silent <b>Hill"); await expect(page.locator(".scGames .won")).toHaveCount(1);
  if (S) { await page.waitForTimeout(3000); await page.screenshot({ path: `${S}/vote.png` }); }
  board = { flock }; await expect(page.locator(".scGames")).toHaveCount(0);
  expect(errors).toEqual([]);
});
