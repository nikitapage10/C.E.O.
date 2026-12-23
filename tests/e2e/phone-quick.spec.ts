import { expect, test, type Page } from "@playwright/test";
import { execSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Server } from "node:http";
import { startDistServer } from "./dist-server.ts";
import { stubHome } from "./home.fixture.ts";

/**
 * The phone's quick views (@ceo/desk/quick) on the built site, with the endpoints stubbed in the browser and everything
 * in them made up. E2E_SHOTS=<dir> also saves pictures.
 */

const PORT = Number(process.env.E2E_PHONE_QUICK_PORT ?? 5231);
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

test.use({ viewport: { width: 390, height: 760 }, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: true, hasTouch: true });

const parcel = (id: string, kiosk: string, spot: object, code: string, hours: number) => ({ id, kiosk, spot, code, undo: false, carrier: "USPS", deliveredAt: Date.now() - hours * HOUR, freeDays: 2, fee: null, cleared: null as object | null, seenAt: null });
const light = (id: string, vendor: string, name: string, on: boolean, rgb: string | null = null) => ({ id, vendor, name, type: "t", on, online: true, rgb });

async function stub(page: Page, signedIn = true) {
  const posts: { to: string; body: Record<string, unknown> }[] = [];
  const now = Date.now();
  let shelf = [parcel("000000000001", "B", { kind: "box", box: "32", size: "M" }, "50607080", 45), parcel("000000000002", "A", { kind: "room" }, "10203040", 9)];
  let lights = [light("a", "switchbot", "Kitchen", true), light("b", "switchbot", "Dining room", false), light("c", "govee", "Lamp one", true, "#39ff7a"), light("d", "govee", "Lamp two", false)];
  let notes: Record<string, unknown>[] = [];
  let approved = false;
  const cut = (id: string, n: number, title: string) => ({ id, n, title, stages: { render: { status: approved ? "approved" : "ready", versions: [{ v: 2, media: `${BASE}/made-up-cut.mp4`, label: "new ending" }] } } });
  await page.route("https://api.github.com/**", (r) => r.fulfill({ json: [] }));
  await page.route(`${BASE}/api/desk-auth`, (r) => r.fulfill({ json: { ready: true, signedIn, until: now + 30 * 60_000, hardUntil: now + 8 * HOUR, device: "Test device", devices: [] } }));
  await page.route(/\/api\/haven\?view=status$/, (r) => r.fulfill({ json: { kitchen: { open: 5, done: 1 }, todos: 0, lists: [{ id: "kitchen", name: "Groceries", open: 5, done: 1 }], ready: true } }));
  await page.route(`${BASE}/api/haven-packages`, (r) => {
    if (r.request().method() === "POST") {
      const b = r.request().postDataJSON() as { action: string; ids: string[] };
      posts.push({ to: "packages", body: b });
      if (b.action === "picked") shelf = shelf.map((p) => (b.ids.includes(p.id) ? { ...p, cleared: { how: "tap", at: Date.now() }, undo: true } : p));
    }
    return r.fulfill({ json: { packages: shelf, account: { state: "none", checkedAt: null, okAt: null }, ready: true } });
  });
  await page.route(/\/api\/haven\/lights(\?.*)?$/, (r) => {
    if (r.request().method() === "POST") {
      const b = r.request().postDataJSON() as { op: string; id: string; on: boolean };
      posts.push({ to: "lights", body: b });
      if (b.op === "scene") lights = lights.map((l) => (l.vendor === "switchbot" ? { ...l, on: false } : l));
      else lights = lights.map((l) => (l.id === b.id ? { ...l, on: b.on } : l));
      return r.fulfill({ json: { ok: true, say: "Done." } });
    }
    return r.fulfill({ json: { vendors: { switchbot: "live", govee: "live" }, lights, scenes: [{ id: "s", name: "Turn off lights" }], house: [{ id: "h", name: "Movie night", running: false }], groups: [], remotes: [] } });
  });
  await page.route(`${BASE}/api/studio-desk`, (r) => {
    if (r.request().method() === "POST") {
      const b = r.request().postDataJSON() as Record<string, unknown>;
      posts.push({ to: "studio", body: b });
      if (b.action === "note") notes.push({ ...b, id: `n${notes.length}`, at: Date.now(), state: "draft" });
      if (b.action === "send") notes = notes.map((n) => ({ ...n, state: "sent" }));
      if (b.action === "approve") approved = true;
      return r.fulfill({ json: { ok: true } });
    }
    return r.fulfill({ json: { ideas: [], episodes: [cut("ep91", 91, "A made-up chapter about lanterns"), cut("ep92", 92, "Another one")], notes, approvals: [], social: null } });
  });
  return posts;
}
const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  await page.waitForTimeout(1_300);
  await page.screenshot({ path: `${SHOTS}/quick-${name}.png` });
};
/** Opens the menu's quick row, from a page with no scene of its own. */
async function openRow(page: Page) {
  await page.goto(`${BASE}/annex`);
  await page.locator(".ph-title").tap();
  const row = page.getByRole("dialog").getByRole("group", { name: "Quick views" });
  await expect(row).toBeVisible();
  return row;
}
const wide = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test("packages: the count on the tile, the parcel with no 3D, the pass, Got it, and a swipe back shuts it", async ({ page }) => {
  const posts = await stub(page);
  const scenes: string[] = [];
  page.on("request", (r) => /packageScene/.test(r.url()) && scenes.push(r.url()));
  const row = await openRow(page);
  await expect(row.getByRole("button", { name: /Packages/ })).toContainText("2 waiting");
  await expect(row.getByRole("button", { name: /Lights/ })).toContainText("2 on");
  await expect(row.getByRole("link", { name: /Cuts/ })).toContainText("2 ready");
  await shot(page, "row");
  await row.getByRole("button", { name: /Packages/ }).tap();
  const sheet = page.getByRole("dialog", { name: "Packages" });
  await expect(sheet.getByRole("heading", { name: "2 packages waiting" })).toBeVisible();
  await expect(sheet.locator(".pl-label")).toContainText("5060 7080");
  await shot(page, "packages");
  await sheet.getByRole("button", { name: "Show at the kiosk" }).tap();
  const pass = page.getByRole("dialog", { name: "Pickup code" });
  await expect(pass).toContainText("5060 7080");
  // Escape puts the pass away and leaves the sheet.
  await page.keyboard.press("Escape");
  await expect(pass).toHaveCount(0);
  await expect(sheet).toBeVisible();
  await sheet.getByRole("button", { name: "Got it" }).tap();
  await expect(sheet.getByRole("heading", { name: "One package waiting" })).toBeVisible();
  expect(posts.map((p) => p.body.action)).toEqual(["opened", "picked"]);
  expect(await wide(page)).toBe(true);
  expect(scenes).toEqual([]);
  await page.goBack();
  await expect(sheet).toHaveCount(0);
  await expect(page).toHaveURL(`${BASE}/annex`);
});

test("from Home, the menu leads with the quick row, and Groceries goes to his lists", async ({ page }) => {
  await stubHome(page);
  await stub(page);
  await page.goto(`${BASE}/`);
  await page.locator(".ph-title").tap();
  const row = page.getByRole("dialog").getByRole("group", { name: "Quick views" });
  await expect(row.locator(".qk-tile")).toHaveCount(4);
  await expect(row.getByRole("link", { name: /Groceries/ })).toContainText("5 to get");
  await expect(row.getByRole("button", { name: /Packages/ })).toContainText("2 waiting");
  // In sight without a scroll.
  const at = (await row.boundingBox())!;
  expect(at.y + at.height).toBeLessThan(760);
  await shot(page, "home");
  expect(await wide(page)).toBe(true);
  await row.getByRole("link", { name: /Groceries/ }).tap();
  await expect(page).toHaveURL(`${BASE}/home/lists`);
  await shot(page, "lists");
});

test("lights: a tap switches one, a scene sets them, and the full page is a link away", async ({ page }) => {
  const posts = await stub(page);
  await (await openRow(page)).getByRole("button", { name: /Lights/ }).tap();
  const sheet = page.getByRole("dialog", { name: "Lights" });
  await shot(page, "lights");
  const dining = sheet.getByRole("button", { name: /Dining room/ });
  await expect(dining).toHaveAttribute("aria-pressed", "false");
  await dining.tap();
  await expect(dining).toHaveAttribute("aria-pressed", "true");
  await sheet.getByRole("button", { name: "Turn off lights" }).tap();
  await expect(sheet.getByRole("button", { name: /Kitchen/ })).toHaveAttribute("aria-pressed", "false");
  expect(posts.map((p) => p.body)).toEqual([{ op: "set", id: "b", on: true }, { op: "scene", id: "s" }]);
  await sheet.getByRole("link", { name: "The Haven" }).tap();
  await expect(page).toHaveURL(`${BASE}/haven`);
  await expect(sheet).toHaveCount(0);
});

test("Cuts opens the phone's Studio: the video, one comment box, and nothing else until asked", async ({ page }) => {
  const posts = await stub(page);
  const scenes: string[] = [];
  page.on("request", (r) => /soundstage/i.test(r.url()) && scenes.push(r.url()));
  await (await openRow(page)).getByRole("link", { name: /Cuts/ }).tap();
  await expect(page).toHaveURL(`${BASE}/studio`);
  const pr = page.locator(".st-pr");
  await expect(pr.getByRole("button", { name: /A made-up chapter/ })).toBeVisible();
  // One screen: the page doesn't scroll, and the comment box is in sight.
  expect(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 1)).toBe(true);
  await expect(pr.getByLabel(/^Comment at/)).toBeInViewport({ ratio: 1 });
  await shot(page, "review");
  await pr.getByLabel(/^Comment at/).fill("Hold on the lantern longer");
  await pr.getByRole("button", { name: "Add" }).tap();
  await expect(pr.getByRole("button", { name: "1 comment", exact: true })).toBeVisible();
  await shot(page, "review-comment");
  await pr.getByRole("button", { name: "1 comment", exact: true }).tap();
  await expect(page.getByRole("dialog", { name: "Comments" })).toContainText("Hold on the lantern longer");
  await page.getByRole("dialog", { name: "Comments" }).getByRole("button", { name: "Close" }).tap();
  await pr.getByRole("button", { name: "Send 1 comment to the Director" }).tap();
  // Another cut, and every other tool, are a tap away.
  await pr.getByRole("button", { name: /Choose another cut/ }).tap();
  await shot(page, "review-cuts");
  await page.getByRole("dialog", { name: "Choose a cut" }).getByRole("button", { name: /Another one/ }).tap();
  await expect(pr.getByRole("button", { name: /Another one/ })).toBeVisible();
  await pr.getByRole("button", { name: "More" }).tap();
  await shot(page, "review-more");
  await page.getByRole("button", { name: /All the edit tools/ }).tap();
  await expect(page.getByRole("tablist", { name: "Stages" })).toBeVisible();
  await page.getByRole("button", { name: /Back to the video/ }).tap();
  // Approving asks once.
  await pr.getByRole("button", { name: "Looks good" }).tap();
  expect(posts.some((p) => p.body.action === "approve")).toBe(false);
  const small = await pr.locator("button, input, select").evaluateAll((els) => els.filter((e) => Math.min(e.getBoundingClientRect().width, e.getBoundingClientRect().height) < 43.5).map((e) => e.outerHTML.slice(0, 90)));
  expect(small).toEqual([]);
  await pr.getByRole("button", { name: "Yes, approve it" }).tap();
  await expect.poll(() => posts.map((p) => p.body.action)).toEqual(["note", "send", "approve"]);
  expect(posts[0]!.body).toMatchObject({ episode: "ep91", stage: "render", version: 2, t: 0 });
  expect(await wide(page)).toBe(true);
  expect(scenes).toEqual([]);
});

test("every tap target is at least 44px, and signed out it asks for the passkey and shows no counts", async ({ page }) => {
  await stub(page);
  for (const [tile, name] of [["Packages", "Packages"], ["Lights", "Lights"]] as const) {
    await (await openRow(page)).getByRole("button", { name: new RegExp(tile) }).tap();
    const sheet = page.getByRole("dialog", { name, exact: true });
    await expect(sheet.locator("button:not(.qk-x)").first()).toBeVisible();
    const small = await sheet.locator("button, a, summary, input").evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().height > 0 && Math.min(e.getBoundingClientRect().width, e.getBoundingClientRect().height) < 43.5).map((e) => e.outerHTML.slice(0, 90)));
    expect(small, name).toEqual([]);
    await page.goBack();
    await expect(sheet).toHaveCount(0);
  }
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await stub(page, false);
  const row = await openRow(page);
  await expect(row.locator("small")).toHaveCount(0);
  await row.getByRole("button", { name: /Lights/ }).tap();
  await expect(page.getByRole("dialog", { name: "Lights" })).toContainText("This opens with your passkey.");
});
