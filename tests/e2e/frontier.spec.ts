import { expect, test, type Page } from "@playwright/test";
import { stubHome } from "./home.fixture.ts";

/** Frontier (#1381) with made-up places. The open map itself is left out: its squares are refused, and the page's own part must work anyway. */
async function open(page: Page, phone = false, more: Record<string, Record<string, unknown>> = {}) {
  const stub = await stubHome(page);
  const put = (k: string, v: Record<string, unknown>) => (stub.items[k] = { v, at: stub.now.getTime() - 60_000 });
  put("place:home", { n: "Home", la: 39.7527, ln: -105.0002 });
  put("place:market", { n: "Corner Market", la: 39.7551, ln: -104.9915, c: "shop", been: ["2026-10-01", "2026-10-08"], q: ["t:todo-shoes1"] });
  put("place:dentist", { n: "Sample Dentist", la: 39.7401, ln: -104.9822, c: "health" });
  put("place:bikes", { n: "Sample Bikes", la: 39.7455, ln: -104.9995, c: "shop", been: ["2026-09-02"], q: ["t:todo-bikes1"] });
  put("place:clinic", { n: "Sample Clinic", la: 39.7301, ln: -104.9722, c: "pet", s: "email", w: { d: "2026-10-20", a: 9, n: "Check-up" } });
  put("place:chicago", { n: "Chicago", la: 41.88, ln: -87.63, c: "travel", s: "email", tp: { n: "Chicago trip", from: "2026-11-02", to: "2026-11-06" } });
  put("memory:rain", { n: "Caught in the rain", d: "2026-08-02", la: 39.75, ln: -105, t: "Worth it." });
  put("ui:frontier", { surveyed: 1 });
  for (const [k, v] of Object.entries(more)) put(k, v);
  await page.route(/openfreemap\.org|open-meteo\.com/, (r) => r.abort());
  put("place:hall", { n: "Sample Theater", la: 41.885, ln: -87.627, c: "fun", s: "email", w: { d: "2026-11-03", a: 19, n: "The Sample Show" } });
  await page.route(/open-meteo\.com.*daily=/, (r) => r.fulfill({ json: { daily: { time: ["2026-11-01", "2026-11-02", "2026-11-03"], temperature_2m_max: [50, 51, 47], temperature_2m_min: [40, 39, 33], weather_code: [0, 63, 3] } } }));
  await page.route(/nominatim\.openstreetmap\.org/, (r) => r.fulfill({ json: [{ lat: "38.7223", lon: "-9.1393", name: "Lisbon", display_name: "Lisbon, Portugal", place_rank: 14, type: "city" }] }));
  // Sign-in is often still being checked when the page is already up: his to-dos must come all the same.
  await page.route((u) => u.pathname === "/api/desk-auth", async (r) => {
    await new Promise((d) => setTimeout(d, 1_500));
    await r.fallback();
  });
  if (phone) await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/frontier");
  await expect(page.locator(".fr-hall")).toHaveAttribute("data-gl", /on|none/, { timeout: 20_000 });
  return stub;
}

test("the survey: asked once on the map, answered with real places, and an errand then knows where to go", async ({ page }) => {
  const stub = await open(page, false, { "ui:frontier": {}, "memory:none": { n: "x" } });
  await expect(page.getByRole("heading", { name: "Make this map yours" })).toBeVisible();
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page.getByRole("heading", { name: "Where do you go grocery shopping?" })).toBeVisible();
  await expect(page.locator(".fr-panel")).toHaveCount(0);
  await page.getByRole("searchbox", { name: "Where do you go grocery shopping?" }).fill("Sample Foods");
  await page.keyboard.press("Enter");
  await page.locator(".fr-sv-near button", { hasText: "Lisbon" }).click();
  await expect(page.locator(".fr-sv-mine")).toContainText("Lisbon");
  await expect.poll(() => Object.values(stub.saved).some((v) => (v as { k?: string } | null)?.k === "grocery")).toBe(true);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Where do you go clubbing?" })).toBeVisible();
  await page.getByRole("button", { name: "Pass" }).click();
  await page.getByRole("button", { name: "Finish later" }).click();
  await expect.poll(() => (stub.saved["ui:frontier"] as { passed?: string[]; surveyed?: number }).passed).toEqual(["club"]);
  await expect(page.locator(".fr-chart")).toContainText("15 questions left");
});

test("places: check in with an Undo, and nothing found in his email is asked about", async ({ page }) => {
  const stub = await open(page);
  await expect(page.getByRole("button", { name: /Corner Market/ })).toContainText("2 visits");
  await expect(page.locator(".fr-panel")).not.toContainText(/yours\?|Sample Clinic/);
  await page.locator(".fr-row", { hasText: "Sample Dentist" }).click();
  await page.getByRole("button", { name: "I'm here" }).click();
  await expect(page.getByRole("button", { name: "You were here today" })).toBeDisabled();
  await expect.poll(() => (stub.saved["place:dentist"] as { been?: string[] } | undefined)?.been).toEqual(["2026-10-14"]);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("button", { name: "I'm here" })).toBeEnabled();
});

test("quests: the route goes to his phone, and to its camera when no phone has alerts on", async ({ page }) => {
  const asked: unknown[] = [];
  await page.route((u) => u.pathname === "/api/frontier-phone", (r) => (asked.push(r.request().postDataJSON()), r.fulfill({ json: { sent: asked.length > 1 ? 0 : 1 } })));
  const stub = await open(page);
  await page.getByRole("button", { name: "Quests" }).click();
  const dentist = page.locator(".fr-quest", { hasText: "Maybe at Sample Dentist?" });
  await dentist.getByRole("button", { name: "Yes, there" }).click();
  await page.locator(".fr-go", { hasText: "Return the shoes" }).click();
  await page.getByRole("button", { name: "Send to my phone" }).click();
  await expect(page.getByRole("button", { name: "On your phone" })).toBeDisabled();
  expect(asked[0]).toMatchObject({ go: "place.market" });
  await page.getByRole("button", { name: "Back" }).click();
  await page.locator(".fr-go", { hasText: "Return the shoes" }).click();
  await page.getByRole("button", { name: "Send to my phone" }).click();
  await expect(page.locator(".fr-qr path")).toHaveAttribute("d", /^M0 0/);
  // Done, and kept: the errand becomes a moment in the journal, and a visit.
  await page.getByRole("button", { name: "Done, and keep the memory" }).click();
  await expect(page.locator(".fr-card")).toContainText("What do you remember about it?");
  await expect.poll(() => (stub.saved["place:market"] as { been?: string[] } | undefined)?.been).toContain("2026-10-14");
  await expect.poll(() => Object.values(stub.saved).some((v) => (v as { p?: string } | null)?.p === "market")).toBe(true);
});

test("journal: a trip found in his email holds what happened there, with his words and photos", async ({ page }) => {
  await page.route((u) => u.pathname === "/api/frontier-photos", (r) => (r.request().method() === "POST" ? r.fulfill({ json: { id: "0123456789abcdef" } }) : r.fulfill({ status: 404 })));
  const stub = await open(page);
  await page.getByRole("button", { name: "Journal" }).click();
  const chapter = page.locator(".fr-chapter", { hasText: "Chicago trip" });
  await expect(chapter).toContainText("The Sample Show");
  await expect(page.locator(".fr-panel")).toContainText("Caught in the rain");
  await chapter.locator(".fr-trip").click();
  await expect(page.locator(".fr-days li")).toHaveCount(2);
  await page.getByRole("button", { name: "Add a plan" }).click();
  await page.getByLabel("What happened").fill("Deep dish");
  await page.getByRole("button", { name: "Keep it" }).click();
  await expect(page.locator(".fr-card")).toContainText("on Chicago trip");
  const pic = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 8;
    return c.toDataURL("image/jpeg").split(",")[1]!;
  });
  await page.locator('.fr-card input[type="file"]').setInputFiles({ name: "a.jpg", mimeType: "image/jpeg", buffer: Buffer.from(pic, "base64") });
  await expect(page.locator(".fr-photos button")).toHaveCount(1);
  const saved = () => Object.values(stub.saved).find((v) => (v as { n?: string } | null)?.n === "Deep dish") as { ph?: string[]; tr?: string } | undefined;
  await expect.poll(saved).toMatchObject({ tr: "f-chicago", ph: ["0123456789abcdef"] });
});

test("trips are put on the map by search", async ({ page }) => {
  const stub = await open(page);
  await page.getByRole("button", { name: "Journal" }).click();
  await page.locator(".fr-chapter", { hasText: "Lisbon" }).getByRole("button", { name: "Put it on the map" }).click();
  await page.getByRole("button", { name: /Lisbon Portugal/ }).click();
  await expect.poll(() => Object.values(stub.saved).some((v) => (v as { tr?: string } | null)?.tr === "trip0001")).toBe(true);
});

test("phone: the map is the page, and the Desk's bar is the only bar", async ({ page }) => {
  await open(page, true);
  await expect(page.locator(".fr-panel")).toHaveCount(0);
  await expect(page.locator(".fr-tabs")).toHaveCount(0);
  // What comes next is one line on the map, and the way into the quests.
  await page.locator(".fr-next").click();
  await expect(page.locator(".fr-panel")).toBeVisible();
  const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(over).toBeLessThanOrEqual(0);
});

test.describe("away from home", () => {
  test.use({ timezoneId: "America/New_York", geolocation: { latitude: 40.74, longitude: -74.17 }, permissions: ["geolocation"] });
  test("phone: what's next opens the place itself, and the drive starts where he is", async ({ page }) => {
    await open(page, true, { "place:air": { n: "Sample Airport", la: 40.69, ln: -74.17, c: "travel", s: "email", w: { d: "2026-10-14", a: 9, n: "Airport pickup" } } });
    await page.locator(".fr-next").click();
    await expect(page.locator(".fr-card h2")).toHaveText("Airport pickup");
    await page.getByRole("button", { name: "Show the way" }).click();
    // The map's streets are left out here, so it says there is no road, from where he is and not from home.
    await expect(page.locator(".fr-way")).toContainText("where you are");
    await expect(page.locator(".fr-way")).toContainText("no road");
  });
});
