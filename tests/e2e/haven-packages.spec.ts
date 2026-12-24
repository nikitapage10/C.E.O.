import { expect, test, type Page } from "@playwright/test";
import { execSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Server } from "node:http";
import { startDistServer } from "./dist-server.ts";
import { FAKE_PLAN } from "../../api/_haven/plan.fixture.ts";

/**
 * The Haven's package room (#1353) on the built site, with the endpoints stubbed in the browser and made-up packages and
 * codes. E2E_SHOTS=<dir> also saves pictures.
 */

const PORT = Number(process.env.E2E_HAVEN_PACKAGES_PORT ?? 5208);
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

const made = (id: string, kiosk: string, spot: object, code: string | null, hours: number) => ({ id, kiosk, spot, code, undo: false, carrier: "USPS", deliveredAt: Date.now() - hours * HOUR, freeDays: 2, fee: null, rate: 5, cleared: null as object | null, seenAt: null });

/** The endpoints, with a small shelf of their own: what the page marks changes what it reads next. */
async function stub(page: Page, some: boolean) {
  const now = Date.now(), posts: Array<Record<string, unknown>> = [];
  let shelf = some ? [made("000000000001", "B", { kind: "box", box: "32", size: "M" }, "50607080", 45), made("000000000002", "A", { kind: "box", box: "14", size: "L" }, "10203040", 9), made("000000000003", "A", { kind: "room" }, "11223344", 4)] : [
    { ...made("000000000004", "B", { kind: "box", box: "7", size: "S" }, null, 60), cleared: { how: "account", at: now - 50 * HOUR } },
    { ...made("000000000005", "A", { kind: "room" }, null, 24 * 21), cleared: { how: "quiet", at: now - 24 * 20 * HOUR } },
  ];
  const day = (d: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Denver" }).format(now + d * 24 * HOUR);
  const trips = [
    { key: "aaaaaaaaaaaa", shop: "Amazon", stage: "out", count: 2, what: "Desk Lamps, Batteries", due: day(0), hours: "1:45 PM to 5:45 PM", at: now - 3 * HOUR },
    { key: "bbbbbbbbbbbb", shop: "eBay", stage: "shipped", count: 1, what: "Brass desk clock", due: day(1), hours: "", at: now - 20 * HOUR },
  ];
  let account = { state: "none", checkedAt: null as number | null, okAt: null as number | null, found: undefined as { waiting: number; collected: number } | undefined };
  let vacation: { by: string; start: number; end: null; until: number } | null = null;
  const view = () => ({ vacation, vacationRead: null, onWay: some ? [] : trips, packages: shelf.map((p) => (p.cleared ? { ...p, code: null, undo: true } : p)), account, ready: true });
  await page.route("https://api.github.com/**", (r) => r.fulfill({ json: [] }));
  await page.route(`${BASE}/api/foundry-feed`, (r) => r.fulfill({ json: { issues: [], runs: { workflow_runs: [] }, e2e: { workflow_runs: [] }, pulls: [], commits: [] } }));
  await page.route(`${BASE}/api/desk-auth`, (r) => r.fulfill({ json: { ready: true, signedIn: true, until: now + 30 * 60_000, hardUntil: now + 8 * HOUR, device: "Test device", devices: [] } }));
  await page.route(/\/api\/haven\/devices(\?.*)?$/, (r) => r.fulfill({ json: { vendors: { roborock: "waiting", petlibro: "waiting", whisker: "waiting" }, devices: [] } }));
  await page.route(/\/api\/haven\/lights(\?.*)?$/, (r) => r.fulfill({ status: 404, json: {} }));
  await page.route(`${BASE}/api/haven-plan`, (r) => r.fulfill({ json: { plan: FAKE_PLAN } }));
  await page.route(/\/api\/haven(\?.*)?$/, (r) => r.fulfill({ json: new URL(r.request().url()).searchParams.get("view") === "status" ? { kitchen: { open: 0, done: 0 }, todos: 0, ready: true } : { items: [] } }));
  await page.route(`${BASE}/api/haven-packages`, (r) => {
    if (r.request().method() === "POST") {
      const b = r.request().postDataJSON() as { action: string; ids?: string[]; password?: string };
      posts.push(b);
      if (b.action === "signin" && b.password !== "right-one") return r.fulfill({ status: 422, json: { error: "refused" } });
      if (b.action === "signin") account = { state: "ok", checkedAt: Date.now(), okAt: Date.now(), found: { waiting: 0, collected: 3 } };
      if (b.action === "vacation") {
        vacation = { by: "hand", start: Date.now(), end: null, until: Date.now() + 30 * 24 * HOUR };
        shelf = shelf.map((p) => ({ ...p, hold: { by: "hand", until: vacation!.until } }));
      }
      if (b.action === "picked" || b.action === "undo") shelf = shelf.map((p) => (b.ids!.includes(p.id) ? { ...p, cleared: b.action === "picked" ? { how: "tap", at: Date.now() } : null } : p));
    }
    return r.fulfill({ json: view() });
  });
  return posts;
}

const errorsOf = (page: Page) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && /shader|webgl/i.test(m.text()) && errors.push(m.text()));
  return errors;
};
const settle = async (page: Page, name: string, ms = 4_000) => {
  if (!SHOTS) return;
  await page.waitForTimeout(ms);
  await page.screenshot({ path: `${SHOTS}/packages-${name}.png` });
};

test("the shelf: the most urgent first, the code at the kiosk, Got it and Undo (#1353)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = errorsOf(page), posts = await stub(page, true);
  await page.goto(`${BASE}/haven/packages`);
  const pk = page.locator(".pk");
  await expect(pk.getByRole("heading", { name: "3 packages waiting" })).toBeVisible({ timeout: 20_000 });
  await expect(pk.locator("h3")).toHaveText("Box 32");
  await expect(pk.locator(".pk-fee")).toContainText("then $5 a day");
  // The test browser's clock is not the one at home.
  await expect(pk.locator(".pk-vac a")).toHaveAttribute("href", /^https:\/\/myaccount\.us\.parcelpending\.com/);
  await page.evaluate(() => Object.defineProperty(navigator, "share", { configurable: true, value: async (d: { text: string }) => void ((window as unknown as { sent: string }).sent = d.text) }));
  await pk.getByRole("button", { name: "Have someone else pick it up" }).click();
  expect(await page.evaluate(() => (window as unknown as { sent: string }).sent)).toContain("box 32 at Kiosk B. Type 5060 7080");
  await expect(pk.locator(".pk-now").getByRole("img", { name: "USPS" })).toBeVisible();
  await settle(page, "phone", 9_000);
  await pk.getByRole("button", { name: "Show at the kiosk" }).click();
  const pass = page.getByRole("dialog", { name: "Pickup code" });
  await expect(pass).toContainText("5060 7080");
  await settle(page, "kiosk", 500);
  await page.keyboard.press("Escape");
  await expect(pass).toHaveCount(0);
  await expect(page).toHaveURL(/\/haven\/packages$/);
  await pk.getByRole("button", { name: "Got it" }).click();
  await expect(pk.getByRole("heading", { name: "2 packages waiting" })).toBeVisible();
  await pk.getByRole("button", { name: "Undo" }).click();
  await expect(pk.getByRole("heading", { name: "3 packages waiting" })).toBeVisible();
  const vacation = pk.getByRole("switch", { name: "Vacation mode is on" });
  await expect(vacation).toHaveAttribute("aria-checked", "false");
  await vacation.click();
  await expect(vacation).toHaveAttribute("aria-checked", "true");
  await expect(pk.locator(".pk-fee")).toHaveText(/No daily fee/);
  expect(posts.map((p) => p.action)).toEqual(["opened", "picked", "undo", "vacation"]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test("two codes at one kiosk, one after the other (#1353)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = errorsOf(page);
  await stub(page, true);
  await page.goto(`${BASE}/haven/packages`);
  const pk = page.locator(".pk"), pass = page.getByRole("dialog", { name: "Pickup code" });
  await pk.getByRole("button", { name: /Box 14/ }).click({ timeout: 20_000 });
  await pk.getByRole("button", { name: "Show at the kiosk" }).click();
  await expect(pass).toContainText("1 of 2 at this kiosk");
  await expect(pass).toContainText("1020 3040");
  await pass.getByRole("button", { name: "Next code" }).click();
  await expect(pass).toContainText("1122 3344");
  await pass.getByRole("button", { name: "Got it" }).click();
  await expect(pass).toContainText("1020 3040");
  await pass.getByRole("button", { name: "Got it" }).click();
  await expect(pass).toHaveCount(0);
  await expect(pk.getByRole("heading", { name: "One package waiting" })).toBeVisible();
  await expect(pk.locator(".pk-note")).toContainText("2 off the shelf.");
  expect(errors).toEqual([]);
});

test("on a phone the lobby is a picture until it is asked for in 3D (#1353)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = errorsOf(page);
  await stub(page, false);
  await page.goto(`${BASE}/haven/packages`);
  const pk = page.locator(".pk");
  await expect(pk.locator('.pcl-place[data-of="lobby"][data-in]')).toBeVisible({ timeout: 20_000 });
  await expect(pk.locator("canvas")).toHaveCount(0);
  // What is on its way is up by itself when nothing waits.
  await expect(pk.locator(".pk-way summary")).toContainText("1 today, 1 later");
  await expect(pk.locator(".pk-way li").first()).toContainText("Today, 1:45 PM to 5:45 PM");
  await expect(pk.getByText("One package is due today.")).toBeVisible();
  await settle(page, "lobby-picture", 600);
  await pk.getByRole("button", { name: "See the lobby" }).click();
  await expect(pk).toHaveAttribute("data-gl", "on", { timeout: 40_000 });
  await expect(pk.locator(".pk-stage")).toHaveCount(0);
  await settle(page, "lobby-3d", 500);
  expect(errors).toEqual([]);
});

test("nothing waiting, and the parcel account signed in (#1353)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors = errorsOf(page);
  await stub(page, false);
  await page.goto(`${BASE}/haven/packages`);
  const pk = page.locator(".pk");
  await expect(pk.getByRole("heading", { name: "Nothing waiting" })).toBeVisible({ timeout: 20_000 });
  await pk.getByText("Last 30 days").click();
  await expect(pk.locator(".pk-weeks li")).toHaveCount(2);
  await expect(pk.locator(".pk-weeks li").first()).toContainText("Box 7 · Kiosk B · USPS");
  await settle(page, "history", 9_000);
  await pk.getByText("Last 30 days").click();
  await pk.getByRole("button", { name: "Sign in to Parcel Pending" }).click();
  await settle(page, "signin");
  await pk.getByLabel("Email").fill("someone@example.com");
  await pk.getByLabel("Password").fill("wrong-one");
  await pk.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(pk.locator(".pk-note")).toHaveText("That email and password didn't work. Nothing was kept.");
  await pk.getByLabel("Password").fill("right-one");
  await pk.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(pk.locator(".pk-note")).toContainText("Signed in.");
  await expect(pk.getByRole("button", { name: "Sign out of Parcel Pending" })).toBeVisible();
  await expect(pk.locator(".pk-acct")).toContainText("0 waiting, 3 picked up in the past 30 days");
  expect(errors).toEqual([]);
});

test("on the house: the package room by the Gym says how many wait (#1353)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors = errorsOf(page);
  await stub(page, true);
  await page.goto(`${BASE}/haven`);
  const label = page.locator(".hv-lab", { hasText: "Packages" });
  await expect(label).toContainText("3 waiting", { timeout: 30_000 });
  await settle(page, "house", 9_000);
  expect(errors).toEqual([]);
});
