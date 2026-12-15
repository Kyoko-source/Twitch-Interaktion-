import { test, expect } from "@playwright/test";

async function open(page, role) {
  const calls = [];
  let letters = [{ id: "a1", text: "Viel Glück heute!", author: "flo", sent_at: "2026-12-14T08:00:00+00:00", read_at: "2026-12-14T09:00:00+00:00" }];
  const user = { username: "flo", role, chickens: 10, chickens_earned: 10, level: 1, level_progress: 0, level_target: 100 };
  await page.route("**/api/**", (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    let json = [];
    if (path.includes("/studybloom/")) calls.push(`${request.method()} ${path}`);
    if (path.endsWith("/auth/me")) json = { user };
    else if (path.endsWith("/chat/unread")) json = { total: 0, conversations: [] };
    else if (path.endsWith("/dashboard")) json = { stats: {}, leaderboard: [], active_members: [], news: [], events: [] };
    else if (path.endsWith("/chat/styles")) json = { selected: "default", styles: [] };
    else if (path.endsWith("/studybloom/letters") && request.method() === "POST") {
      json = { id: "b2", text: request.postDataJSON().text, author: "flo", sent_at: "2026-12-15T08:00:00+00:00", read_at: null };
      letters = [...letters, json];
    } else if (path.endsWith("/studybloom/letters")) json = letters;
    return route.fulfill({ json });
  });
  await page.goto("/");
  await page.getByRole("button", { name: /^Chat/ }).first().click();
  await expect(page.getByTestId("chat-page")).toBeVisible();
  return calls;
}

test("publisher writes a letter to Pia from the chat tab", async ({ page }) => {
  await open(page, "publisher");
  await page.getByRole("button", { name: /Schreibe Pia eine Nachricht/ }).click();
  const box = page.getByTestId("pia-letters");
  await expect(box).toContainText("Viel Glück heute!");
  await expect(box).toContainText("Gelesen");
  await box.getByLabel("Nachricht an Pia").fill("Ich bin stolz auf dich ❤️");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await box.getByRole("button", { name: "In den Briefkasten werfen" }).click();
  await expect(box.locator(".cLetter").first()).toContainText("Ich bin stolz auf dich ❤️");
  await expect(box.locator(".cLetter").first()).toContainText("Liegt im Briefkasten");
  await page.getByRole("button", { name: /Globalchat/ }).click();
  await expect(box).toHaveCount(0);
});

for (const role of ["admin", "member"]) {
  test(`${role} never sees the letters`, async ({ page }) => {
    const calls = await open(page, role);
    await expect(page.getByText("Schreibe Pia")).toHaveCount(0);
    expect(calls).toEqual([]);
  });
}
