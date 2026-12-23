import { expect, test, type Page } from "@playwright/test";
import { execSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Server } from "node:http";
import { startDistServer } from "./dist-server.ts";
import { FAKE_PLAN } from "../../api/_haven/plan.fixture.ts";
import { PLANT_IDS, statesOf, type PlantEntry, type PlantId } from "../../api/_haven/plantShape.ts";

/**
 * The Haven's plants (#1352) on the built site, with the endpoints stubbed in the browser and made-up dates.
 * E2E_SHOTS=<dir> also saves pictures.
 */

const PORT = Number(process.env.E2E_HAVEN_PLANTS_PORT ?? 5207);
const SHOTS = process.env.E2E_SHOTS ?? "";
const BASE = `http://localhost:${PORT}`;
const DAY = 86_400_000;
let server: Server;

test.beforeAll(async () => {
  const dist = fileURLToPath(new URL("../../apps/world/dist/index.html", import.meta.url));
  if (!existsSync(dist)) execSync("npm run build", { cwd: fileURLToPath(new URL("../..", import.meta.url)), stdio: "ignore" });
  server = await startDistServer(PORT);
});
test.afterAll(() => new Promise<void>((done) => server.close(() => done())));

/** That many seconds of silence, as a WAV. */
function hush(secs: number): Buffer {
  const n = secs * 8_000, b = Buffer.alloc(44 + n, 128);
  b.write("RIFF", 0);
  b.writeUInt32LE(36 + n, 4);
  b.write("WAVEfmt ", 8);
  for (const [i, v] of [16, 0x10001, 8_000, 8_000, 0x80001].entries()) b.writeUInt32LE(v, 16 + i * 4);
  b.write("data", 36);
  b.writeUInt32LE(n, 40);
  return b;
}

/** The endpoints, with a small store of their own: fills logged by the page change what it reads next. */
async function stub(page: Page, days: Partial<Record<PlantId, number>>) {
  const now = Date.now(), posts: Array<Record<string, unknown>> = [];
  const entry = (plant: PlantId, at: number, id: string): PlantEntry => ({ id, plant, kind: "fill", at: new Date(at).toISOString(), via: "desk" });
  let log = PLANT_IDS.filter((id) => days[id] !== undefined).map((id) => entry(id, now - days[id]! * DAY, "first"));
  log.push({ ...entry("fig", now - 600 * DAY, "potted"), kind: "pot" });
  await page.route("https://api.github.com/**", (r) => r.fulfill({ json: [] }));
  await page.route(`${BASE}/api/foundry-feed`, (r) => r.fulfill({ json: { issues: [], runs: { workflow_runs: [] }, e2e: { workflow_runs: [] }, pulls: [], commits: [] } }));
  await page.route(`${BASE}/api/desk-auth`, (r) => r.fulfill({ json: { ready: true, signedIn: true, until: now + 30 * 60_000, hardUntil: now + 8 * 3_600_000, device: "Test device", devices: [] } }));
  await page.route(/\/api\/haven\/devices(\?.*)?$/, (r) => r.fulfill({ json: { vendors: { roborock: "waiting", petlibro: "waiting", whisker: "waiting" }, devices: [] } }));
  await page.route(/\/api\/haven\/lights(\?.*)?$/, (r) => r.fulfill({ status: 404, json: {} }));
  await page.route(`${BASE}/api/haven-plan`, (r) => r.fulfill({ json: { plan: FAKE_PLAN } }));
  await page.route(/\/api\/haven(\?.*)?$/, (r) => {
    if (r.request().method() === "POST") {
      const b = r.request().postDataJSON() as { action: string; plants?: PlantId[]; id?: string };
      posts.push(b);
      if (b.action === "plant-fill") log = [...log, ...b.plants!.map((p) => entry(p, Date.now(), "fill-1"))];
      if (b.action === "plant-undo") log = log.filter((e) => e.id !== b.id);
      return r.fulfill({ json: { ok: true, id: "fill-1", plants: statesOf({}, log) } });
    }
    const view = new URL(r.request().url()).searchParams.get("view");
    if (view === "plant-day") return r.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"><rect width="40" height="30" fill="#486"/></svg>' });
    if (view === "tale") return r.fulfill({ contentType: "audio/wav", body: hush(60) });
    return r.fulfill({ json: view === "plants" ? { plants: statesOf({}, log).map((p) => (p.id === "pothos" ? { ...p, why: "Short winter days mean it drinks less." } : p)), film: [{ day: "2027-01-01", seen: {} }, { day: "2027-01-02", seen: { fig: { sign: "droop", note: "" } } }], absent: [{ name: "Lord Fern", title: "Lost to Drought", species: "Boston fern", fate: "gone", lore: ["He wilted nobly."] }, { name: "Lord Swiss", title: "", species: "Monstera deliciosa", fate: "away", lore: ["He is on the mend."] }, { name: "Lady Palm", title: "", species: "Majesty palm", fate: "gone", lore: ["She is not."] }], journeys: { fig: ["He came through it."] }, tales: { fig: { at: 1, secs: 60, starts: [0, 0.2, 0.4, 0.6] } } } : view === "status" ? { kitchen: { open: 0, done: 0 }, todos: 0, ready: true } : { items: [] } });
  });
  return posts;
}

const errorsOf = (page: Page) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && /shader|webgl/i.test(m.text()) && errors.push(m.text()));
  return errors;
};
const settle = async (page: Page, name: string) => {
  if (!SHOTS) return;
  await page.waitForTimeout(4_000);
  await page.screenshot({ path: `${SHOTS}/plants-${name}.png` });
};

test("the cabinet: levels, a fill, its Undo, and the office (#1352)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors = errorsOf(page), posts = await stub(page, { pothos: 30, philodendron: 30, fig: 15, snake: 10, zz: 10 });
  await page.goto(`${BASE}/haven/plants`);
  const pl = page.locator(".pl-root");
  await expect(pl.getByRole("heading", { name: "Plants" })).toBeVisible({ timeout: 20_000 });
  await expect(pl.locator(".pl-sum")).toHaveText("2 pots need filling.");
  // No refill known for the humidifier: it asks, and shows no level.
  await expect(pl.getByRole("button", { name: /Refill it/ })).toContainText("when was the last?");
  await expect(pl.getByRole("button", { name: /Refill it/ }).locator("i")).toHaveCount(0);
  await settle(page, "desk");
  await pl.getByRole("button", { name: /Archduke Figginton.*Fiddle leaf fig/ }).click();
  await expect(pl).toContainText("About 50% of its water left");
  // His tale is read aloud: the words light as they are said, and the panel has scrolled to them.
  await pl.getByRole("button", { name: /Tell the tale/ }).click();
  await expect(pl.locator(".pl-w.is-said")).toHaveCount(4, { timeout: 20_000 });
  await expect(pl.locator(".pl-w.is-now")).toBeInViewport();
  await pl.getByRole("button", { name: "Pause the tale" }).click();
  await expect(pl.getByRole("button", { name: "Go on with the tale" })).toBeVisible();
  // Who he is: the real plant under the name, what it likes and doesn't, and his place at court.
  await expect(pl.locator(".pl-name")).toHaveText("Archduke Figginton");
  await expect(pl).toContainText("Baron on the Bookcase");
  await expect(pl).toContainText("Fiddle leaf fig, Ficus lyrata");
  for (const name of ["The tale", "Likes", "Doesn't like"]) await expect(pl.getByRole("heading", { name })).toBeAttached();
  await expect(pl.getByRole("img", { name: "The arms of House Figginton" })).toBeVisible();
  await expect(pl.getByRole("heading", { name: "House Figginton" })).toBeAttached();
  // Its pot is past its 18 months, and his private tale stands in for the one in the repo.
  await expect(pl).toContainText("Time to look at the roots.");
  await expect(pl.getByRole("button", { name: "Repotted it" })).toBeAttached();
  await expect(pl).toContainText("He came through it.");
  await settle(page, "fig");
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/\/haven\/plants$/);
  await pl.getByRole("button", { name: "Filled the 2 due" }).click();
  await expect(pl.locator(".pl-sum")).toContainText("All good. Next is Archduke Figginton, in 15 days.");
  expect(posts[0]).toEqual({ action: "plant-fill", plants: ["pothos", "philodendron"] });
  await pl.getByRole("button", { name: "Undo" }).click();
  await expect(pl.locator(".pl-sum")).toHaveText("2 pots need filling.");
  // The camera's days: the newest first, what was seen on it, and played through from the start.
  await expect(pl.locator(".pl-film")).toContainText("Archduke Figginton: it looks droopy.");
  await pl.getByRole("slider", { name: "Day" }).fill("0");
  await expect(pl.locator(".pl-film")).toContainText("Nothing new to see.");
  await pl.getByRole("button", { name: "Play" }).click();
  await expect(pl.locator(".pl-film")).toContainText("Jan 2, 2027");
  await pl.getByRole("button", { name: /Lord Fern/ }).click();
  await expect(pl).toContainText("He wilted nobly.");
  await pl.getByRole("button", { name: /All plants/ }).click();
  for (const [name, says] of [["Lord Swiss", "He is on the mend."], ["Lady Palm", "She is not."]] as const) {
    await pl.getByRole("button", { name: new RegExp(name) }).click();
    await expect(pl).toContainText(says);
    await settle(page, name.replace(" ", "-").toLowerCase());
    await pl.getByRole("button", { name: /All plants/ }).click();
  }
  await pl.getByRole("button", { name: "Office", exact: true }).click();
  await settle(page, "office");
  expect(errors).toEqual([]);
});

test("on a phone: the list under the cabinet, and a plant opened from it (#1352)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = errorsOf(page);
  await stub(page, { humidifier: 1, pothos: 13, philodendron: 13, fig: 13, snake: 13, zz: 13 });
  await page.goto(`${BASE}/haven/plants`);
  const pl = page.locator(".pl-root");
  await expect(pl.getByRole("button", { name: /Refill it/ })).toContainText("in 2 days", { timeout: 20_000 });
  await settle(page, "phone");
  await pl.getByRole("button", { name: /Lady Pothos/ }).click();
  await expect(pl.getByRole("button", { name: "Filled it" })).toBeInViewport();
  await expect(pl.locator(".pl-why")).toHaveText("Short winter days mean it drinks less.");
  await settle(page, "phone-pothos");
  await pl.getByRole("heading", { name: "Doesn't like" }).scrollIntoViewIfNeeded();
  await settle(page, "phone-lore");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});
