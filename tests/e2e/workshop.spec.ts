import { expect, test, type Page } from "@playwright/test";
import { execSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Server } from "node:http";
import { startDistServer } from "./dist-server.ts";

/**
 * The Workshop (#1366) on the built site, with the endpoint stubbed in the browser and made-up prints. E2E_SHOTS=<dir>
 * also saves pictures.
 */

const PORT = Number(process.env.E2E_WORKSHOP_PORT ?? 5211);
const SHOTS = process.env.E2E_SHOTS ?? "";
const BASE = `http://localhost:${PORT}`;
const HOUR = 3_600_000;
let server: Server;

test.beforeAll(async () => {
  const dist = fileURLToPath(new URL("../../apps/world/dist/index.html", import.meta.url));
  if (!existsSync(dist)) execSync("npm run build", { cwd: fileURLToPath(new URL("../..", import.meta.url)), stdio: "ignore" });
  server = await startDistServer(PORT);
});
test.afterAll(() => new Promise<void>((done) => server.close(() => done())));

const bare = () => ({ printer: "p2s", printerFrom: "hand", account: { state: "none", checkedAt: null as number | null, okAt: null as number | null }, live: null as object | null, prints: [] as object[], spools: [] as object[], jobs: [] as Array<Record<string, unknown>>, reading: false });
const full = (now: number) => ({
  printer: "p2s",
  printerFrom: "account",
  account: { state: "ok", checkedAt: now - 120_000, okAt: now - 120_000 },
  live: { name: "P2S", model: "p2s", product: "P2S", state: "printing", title: "Headphone stand", percent: 62, startedAt: now - 3 * HOUR, endsAt: now + 1.8 * HOUR, layer: 210, layers: 338, nozzle: 220, bed: 60, at: now, deepAt: now, trays: [{ slot: "A1", type: "PLA", color: "#e07a2f", left: 71, now: true }, { slot: "A2", type: "PLA", color: "#f2f2ee", left: 40, now: false }, { slot: "A3", type: "PETG", color: "#1d4f91", left: null, now: false }, { slot: "A4", type: "PLA", color: "#2f8f4e", left: 12, now: false }] },
  prints: ["Headphone stand", "Cable clips", "Drawer divider", "Plant pot", "Wall hook"].map((title, i) => ({ id: `p${i}`, title, result: i === 0 ? "running" : i === 3 ? "failed" : "done", startedAt: now - (3 + i * 26) * HOUR, endedAt: i ? now - (i * 26 - 1) * HOUR : null, grams: 40 + i * 31, seconds: (2 + i) * 3600, colors: [["#e07a2f"], ["#f2f2ee", "#111111"], ["#1d4f91"], ["#2f8f4e"], ["#b41e2a", "#d8b45a"]][i], type: "PLA", cover: true })),
  spools: [["PLA Basic", "Orange", "#e07a2f", 710, true], ["PLA Matte", "Ivory White", "#f2f2ee", 400, true], ["PETG HF", "Blue", "#1d4f91", 880, false], ["PLA Basic", "Green", "#2f8f4e", 90, false], ["PLA Silk", "Gold", "#d8b45a", 640, false]].map(([type, name, color, left, loaded], i) => ({ id: `a${i}`, from: "account", brand: "Bambu Lab", type, name, color, left, full: 1000, loaded })),
  jobs: [["Phone dock", "idea"], ["Skippy statue", "model"], ["Lens cap holder", "sliced"]].map(([title, stage], i) => ({ id: `j00000000000${i}`, title, stage, link: "", note: "", grams: i ? 60 : null, picture: false, addedAt: now, movedAt: now })),
  reading: false,
});

async function stub(page: Page, view: ReturnType<typeof bare>, signedIn = true) {
  const now = Date.now(), posts: Array<Record<string, unknown>> = [];
  await page.route("https://api.github.com/**", (r) => r.fulfill({ json: [] }));
  await page.route(`${BASE}/api/foundry-feed`, (r) => r.fulfill({ json: { issues: [], runs: { workflow_runs: [] }, e2e: { workflow_runs: [] }, pulls: [], commits: [] } }));
  await page.route(`${BASE}/api/desk-auth`, (r) => r.fulfill({ json: signedIn ? { ready: true, signedIn: true, until: now + 30 * 60_000, hardUntil: now + 8 * HOUR, device: "Test device", devices: [] } : { ready: true, signedIn: false } }));
  await page.route(/\/api\/workshop(\?.*)?$/, (r) => {
    if (new URL(r.request().url()).search) return r.fulfill({ contentType: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#d9d4c8"/><path d="M70 190h116l-22-120h-72z" fill="#b8652a"/></svg>` });
    if (r.request().method() === "POST") {
      const b = r.request().postDataJSON() as { action: string; code?: string; job?: Record<string, unknown>; id?: string };
      posts.push(b);
      if (b.action === "signin" && b.code !== "123456") return r.fulfill({ status: 422, json: { error: "code" } });
      if (b.action === "signin") view = full(Date.now()) as unknown as typeof view;
      if (b.action === "job-add") view = { ...view, jobs: [{ id: "j0000000000ff", stage: "idea", link: "", note: "", grams: null, picture: false, addedAt: 1, movedAt: 1, ...b.job }, ...view.jobs] };
      if (b.action === "job-edit") view = { ...view, jobs: view.jobs.map((j) => (j.id === b.id ? { ...j, ...b.job } : j)) };
    }
    return r.fulfill({ json: view });
  });
  return posts;
}
const errorsOf = (page: Page) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && /shader|webgl|content security/i.test(m.text()) && errors.push(m.text()));
  return errors;
};
const shot = async (page: Page, name: string, ms = 6_000) => {
  if (!SHOTS) return;
  await page.waitForTimeout(ms);
  await page.screenshot({ path: `${SHOTS}/workshop-${name}.png` });
};

/** A table: a wide top on one thin leg, as a binary STL. Upright it hangs; upside down it doesn't. */
function table(scale = 1): Buffer {
  const tris: number[][] = [];
  const brick = (x: number, y: number, z: number, w: number, d: number, h: number) => {
    const [X, Y, Z] = [x + w, y + d, z + h];
    for (const [a, b, c, e] of [[[x, y, z], [x, Y, z], [X, Y, z], [X, y, z]], [[x, y, Z], [X, y, Z], [X, Y, Z], [x, Y, Z]], [[x, y, z], [X, y, z], [X, y, Z], [x, y, Z]], [[x, Y, z], [x, Y, Z], [X, Y, Z], [X, Y, z]], [[x, y, z], [x, y, Z], [x, Y, Z], [x, Y, z]], [[X, y, z], [X, Y, z], [X, Y, Z], [X, y, Z]]] as number[][][]) tris.push([...a!, ...b!, ...c!], [...a!, ...c!, ...e!]);
  };
  brick(-3.5, -3.5, 0, 7, 7, 60);
  brick(-45, -45, 60, 90, 90, 8);
  const buf = Buffer.alloc(84 + tris.length * 50);
  buf.writeUInt32LE(tris.length, 80);
  tris.forEach((t, f) => t.forEach((v, k) => buf.writeFloatLE(v * scale, 84 + f * 50 + 12 + k * 4)));
  return buf;
}
const panel = (page: Page) => page.locator(".ws-panel");
/** Anything to tap that is under 44 px either way. (The hint about the keys only shows to a mouse.) */
const small = (page: Page) =>
  page.locator(".ws-hall :is(.ws-panel, .ws-views) :is(button, input, select, summary, a):visible").evaluateAll((all) => all.map((e) => ({ r: e.getBoundingClientRect(), t: `${e.className} ${e.textContent}` })).filter(({ r }) => Math.min(r.width, r.height) < 43.5).map(({ r, t }) => `${t} ${Math.round(r.width)}x${Math.round(r.height)}`));
const walk = async (page: Page, name: string) => {
  const desk = page.locator(".ph-bar");
  if (!(await desk.count())) return page.locator(".ws-views").getByRole("button", { name, exact: true }).click();
  // On a phone the Desk's own bar opens them.
  await desk.getByRole("button", { name: "Workshop" }).click();
  await page.getByRole("menu", { name: "Tabs" }).getByRole("menuitem", { name, exact: true }).click();
};

test("signing in to Bambu Lab with an emailed code brings the printer in (#1366)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors = errorsOf(page), posts = await stub(page, bare());
  await page.goto(`${BASE}/workshop`);
  await expect(panel(page).getByRole("heading", { name: "Connect your P2S" })).toBeVisible({ timeout: 25_000 });
  await shot(page, "connect");
  await panel(page).getByLabel("Your Bambu Lab email").fill("someone@example.com");
  await panel(page).getByRole("button", { name: "Email me a code" }).click();
  const code = panel(page).getByLabel("The code Bambu Lab emailed you");
  await code.fill("000000");
  await panel(page).getByRole("button", { name: "Connect", exact: true }).click();
  await expect(panel(page).getByRole("alert")).toContainText("didn't work");
  await code.fill("123456");
  await panel(page).getByRole("button", { name: "Connect", exact: true }).click();
  await expect(panel(page).getByRole("heading", { name: "Headphone stand" })).toBeVisible();
  await expect(panel(page)).toContainText("210 of 338");
  await expect(panel(page)).toContainText("1 h 48 min left");
  expect(posts.map((p) => p.action)).toEqual(["code", "signin", "signin"]);
  await shot(page, "printer");
  for (const [name, text] of [["Filament", "1 spool is running low"], ["To print", "3 to print"], ["Prints", "3 finished, 1 stopped"]] as const) {
    await walk(page, name);
    await expect(panel(page).getByRole("heading", { level: 2 })).toHaveText(text);
    await shot(page, name.toLowerCase().replace(" ", "-"), 3_500);
  }
  await page.keyboard.press("Escape");
  await expect(panel(page).getByRole("heading", { name: "Headphone stand" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("a model is checked in the browser, signed out too: too much hanging, then the best way up", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors = errorsOf(page), posts = await stub(page, bare(), false);
  await page.goto(`${BASE}/workshop`);
  await expect(panel(page).getByRole("heading", { name: "Your bench is locked" })).toBeVisible({ timeout: 25_000 });
  await walk(page, "Check a model");
  await panel(page).locator("input[type=file]").setInputFiles({ name: "side_table.stl", mimeType: "model/stl", buffer: table() });
  await expect(panel(page).getByRole("heading", { level: 2 })).toHaveText("Printable, with care");
  await expect(panel(page)).toContainText("90 × 90 × 68 mm");
  await expect(panel(page)).toContainText("Needs supports");
  await shot(page, "check");
  await panel(page).getByRole("button", { name: "Best way up" }).click();
  await expect(panel(page).getByRole("heading", { level: 2 })).toHaveText("Ready to slice");
  const down = page.waitForEvent("download");
  await panel(page).getByRole("button", { name: "Save for Bambu Studio" }).click();
  expect((await down).suggestedFilename()).toBe("side-table.stl");
  await panel(page).locator("input[type=file]").setInputFiles({ name: "big.stl", mimeType: "model/stl", buffer: table(4) });
  await expect(panel(page)).toContainText("104 mm too wide");
  await panel(page).getByRole("button", { name: "Shrink to fit" }).click();
  await expect(panel(page)).toContainText("Fits the P2S");
  await panel(page).locator("input[type=file]").setInputFiles({ name: "notes.stl", mimeType: "model/stl", buffer: Buffer.from("hello") });
  await expect(panel(page).getByRole("alert")).toHaveText("There's no shape in that file.");
  await panel(page).getByRole("button", { name: "Clear", exact: true }).click();
  await panel(page).getByRole("button", { name: "Divided tray" }).click();
  await expect(panel(page)).toContainText("160 × 100 × 35 mm");
  await panel(page).getByLabel("Width").fill("900");
  await panel(page).getByLabel("Width").press("Enter");
  await expect(panel(page)).toContainText("256 × 100 × 35 mm");
  await panel(page).getByLabel("Width").fill("200");
  await panel(page).getByLabel("Width").press("Enter");
  await expect(panel(page)).toContainText("200 × 100 × 35 mm");
  await expect(panel(page).getByRole("heading", { level: 2 })).toHaveText("Ready to slice");
  await shot(page, "make");
  await panel(page).getByRole("button", { name: "Clear", exact: true }).click();
  await panel(page).getByRole("button", { name: "Box with a lid" }).click();
  await expect(panel(page)).toContainText("90 × 128 × 40 mm");
  await expect(panel(page).getByRole("heading", { level: 2 })).toHaveText("Ready to slice");
  expect(posts).toEqual([]);
  expect(errors).toEqual([]);
});

test("on a phone: the bench above, the words under the thumb, and the list", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = errorsOf(page), posts = await stub(page, full(Date.now()) as unknown as ReturnType<typeof bare>);
  await page.goto(`${BASE}/workshop`);
  await expect(panel(page).getByRole("heading", { name: "Headphone stand" })).toBeVisible({ timeout: 25_000 });
  await shot(page, "phone-printer");
  await walk(page, "To print");
  await panel(page).getByLabel("What to print").fill("https://makerworld.com/en/models/12345-desk-cable-clip?from=search");
  await panel(page).getByRole("button", { name: "Add" }).click();
  await expect(panel(page).getByRole("heading", { level: 2 })).toHaveText("4 to print");
  await expect(panel(page)).toContainText("desk cable clip");
  await shot(page, "phone-list", 3_500);
  await panel(page).getByRole("button", { name: "Printed it" }).first().click();
  await expect(panel(page).getByRole("heading", { level: 2 })).toHaveText("3 to print");
  expect(posts).toEqual([
    { action: "job-add", job: { title: "desk cable clip", link: "https://makerworld.com/en/models/12345-desk-cable-clip?from=search" } },
    { action: "job-edit", id: "j000000000002", job: { stage: "printed" } },
  ]);
  await walk(page, "Check a model");
  await panel(page).locator("input[type=file]").setInputFiles({ name: "side_table.stl", mimeType: "model/stl", buffer: table() });
  await expect(panel(page)).toContainText("Needs supports");
  expect(await small(page)).toEqual([]);
  await shot(page, "phone-check", 4_000);
  await panel(page).getByRole("button", { name: "Clear", exact: true }).click();
  expect(await small(page)).toEqual([]);
  await panel(page).getByRole("button", { name: "Plant pot" }).click();
  await expect(panel(page)).toContainText("drain hole");
  expect(await small(page)).toEqual([]);
  await shot(page, "phone-make", 4_000);
  for (const name of ["To print", "Printer", "Filament", "Prints"]) {
    await walk(page, name);
    expect(await small(page), name).toEqual([]);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test("the light version draws the same bench", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 760 });
  const errors = errorsOf(page);
  await stub(page, full(Date.now()) as unknown as ReturnType<typeof bare>);
  await page.goto(`${BASE}/workshop?lite=on`);
  await expect(page.locator(".ws-hall[data-gl=on]")).toBeVisible({ timeout: 25_000 });
  await expect(panel(page).getByRole("heading", { name: "Headphone stand" })).toBeVisible();
  await shot(page, "light", 5_000);
  expect(errors).toEqual([]);
});
