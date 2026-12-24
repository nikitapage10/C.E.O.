import { expect, test, type Page } from "@playwright/test";
import { execSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Server } from "node:http";
import { startDistServer } from "./dist-server.ts";

/**
 * The Spire (#1374) on the built site, with its endpoints stubbed in the browser and made-up business. E2E_SHOTS=<dir>
 * also saves pictures.
 */

const PORT = Number(process.env.E2E_SPIRE_PORT ?? 5217);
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

type Idea = Record<string, unknown> & { id: string };
const idea = (id: string, title: string, pitch: string, stage: string, cost = "", first = "", kill = ""): Idea => ({ id, title, pitch, cost, first, kill, stage, addedAt: 1, movedAt: 1 });
const STATUS = { v: 1, at: Date.UTC(2026, 11, 20), paypal: "live", mode: "sandbox", drafts: 1, open: 2, overdue: 1, paid: 3 };
const inv = (k: number, state: string, clientName: string, total: string) => ({ id: `INV2-AAAA-BBBB-CCCC-DDD${k}`, number: `000${k}`, state, viewed: false, partial: false, clientName, clientEmail: `client${k}@example.com`, total, due: total, currency: "USD", invoiceDate: "2026-12-01", dueDate: "2026-12-30", link: null });

async function stub(page: Page, signedIn = true) {
  const now = Date.now(), posts: Array<Record<string, unknown>> = [];
  let ideas: Idea[] = [
    idea("i1", "Trail mugs", "Enamel mugs with the show's cast, for people who watch it", "test", "Forty dollars of samples", "Order two samples", "Nobody taps the link in a week"),
    idea("i2", "Desk props", "Small printed models, sold in tens", "run", "Nothing, the printer is here", "List three", "Fewer than two sales a month"),
    idea("i3", "Weekend workshop", "", "spark"),
    idea("i4", "Sticker club", "A sheet a month", "spark", "Ten dollars"),
    idea("i5", "Phone cases", "", "shelf"),
  ];
  await page.route("https://api.github.com/**", (r) => r.fulfill({ json: [] }));
  await page.route(`${BASE}/api/foundry-feed`, (r) => r.fulfill({ json: { issues: [], runs: { workflow_runs: [] }, e2e: { workflow_runs: [] }, pulls: [], commits: [] } }));
  await page.route(`${BASE}/api/desk-auth`, (r) => r.fulfill({ json: signedIn ? { ready: true, signedIn: true, until: now + 30 * 60_000, hardUntil: now + DAY / 3, device: "Test device", devices: [] } : { ready: true, signedIn: false } }));
  await page.route(/\/api\/skippy$/, (r) => {
    if (r.request().method() !== "POST") return r.fulfill({ json: {} });
    posts.push({ action: "skippy", ...(r.request().postDataJSON() as object) });
    ideas = ideas.map((i) => (i.id === "i3" ? { ...i, cost: "A Saturday" } : i));
    return r.fulfill({ json: { reply: "The weakest part is who pays.", actions: [] } });
  });
  await page.route(/\/api\/invoices(\?.*)?$/, (r) =>
    r.fulfill({ json: new URL(r.request().url()).search ? { ok: true, status: STATUS } : { ok: true, status: STATUS, env: "sandbox", items: [inv(1, "draft", "Acme Bakery", "450.00"), inv(2, "unpaid", "Blue Door", "1200.00"), inv(3, "overdue", "Corner Books", "300.00"), inv(4, "paid", "Dune Cafe", "80.00")] } }),
  );
  await page.route(/\/api\/spire-ideas$/, (r) => {
    if (r.request().method() === "POST") {
      const b = r.request().postDataJSON() as { action: string; id?: string; idea?: Record<string, unknown> };
      posts.push(b);
      if (b.action === "add") ideas = [{ ...idea("i9", "", "", "spark"), ...b.idea }, ...ideas];
      if (b.action === "edit") ideas = ideas.map((i) => (i.id === b.id ? { ...i, ...b.idea } : i));
      if (b.action === "remove") ideas = ideas.filter((i) => i.id !== b.id);
    }
    return r.fulfill({ json: { ideas } });
  });
  await page.route(/\/api\/studio-desk/, (r) =>
    r.fulfill({
      json: {
        social: {
          profiles: [["instagram", 1210], ["tiktok", 640]].map(([platform, followers]) => ({ platform, username: "show", name: "Show", bio: "", followers, posts: 12 })),
          posts: [300, 420, 1800, 240, 90, 700, 5200, 900, 310, 440, 1200, 2600].map((views, i) => ({ platform: i % 2 ? "tiktok" : "instagram", kind: "post", text: `Made-up post number ${i + 1} #show`, at: new Date(now - i * DAY).toISOString(), views, likes: 9, comments: 1, shares: 0, saves: 0, follows: 0, reach: views, sends: 0, profileViews: 0, completion: null, watchS: null })),
        },
      },
    }),
  );
  await page.route(/\/api\/boiler-usage/, (r) => r.fulfill({ json: { now, span: "month", month: { usd: 31.4, projected: 46 }, byDay: [2, 1, 4, 3, 6, 2, 5, 8.4].map((usd, i) => ({ day: `2026-12-0${i + 1}`, usd: { anthropic: usd, google: 0, openai: 0 }, calls: 1 })), caps: [["skippy", "Skippy's month", 18.2, 60], ["world", "World, Green and shaping", 4, 10], ["images", "Images", 9.2, 40], ["jobs", "Job fit checks", 0.2, 5]].map(([id, label, usd, cap]) => ({ id, label, usd, cap, features: [] })), flags: [], eleven: { plan: { used: 44_000, limit: 100_000 } }, claudeWeek: { left: 6 } } }));
  return posts;
}
const errorsOf = (page: Page) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && /shader|webgl|content security/i.test(m.text()) && errors.push(m.text()));
  return errors;
};
const shot = async (page: Page, name: string, ms = 7_000) => {
  if (!SHOTS) return;
  await page.waitForTimeout(ms);
  await page.screenshot({ path: `${SHOTS}/spire-${name}.png` });
};
const panel = (page: Page) => page.locator(".sp-panel");
const ride = async (page: Page, name: string) => {
  const desk = page.locator(".ph-bar");
  if (!(await desk.count())) return page.locator(".sp-views").getByRole("button", { name, exact: true }).click();
  // On a phone the Desk's own bar is the lift.
  await desk.getByRole("button", { name: "Spire" }).click();
  await page.getByRole("menu", { name: "Tabs" }).getByRole("menuitem", { name, exact: true }).click();
};
/** Anything to tap that is under 44 px either way. */
const small = (page: Page) =>
  page.locator(".sp-hall :is(.sp-panel, .sp-views) :is(button, input, select, summary, a):visible").evaluateAll((all) => all.map((e) => ({ r: e.getBoundingClientRect(), t: `${e.className} ${e.textContent}` })).filter(({ r }) => Math.min(r.width, r.height) < 43.5).map(({ r, t }) => `${t} ${Math.round(r.width)}x${Math.round(r.height)}`));
const heading = (page: Page) => panel(page).getByRole("heading", { level: 2 });

test("the lift rides the five floors, each with its own real numbers (#1374)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors = errorsOf(page);
  await stub(page);
  await page.goto(`${BASE}/spire`);
  await expect(heading(page)).toHaveText("2 floors need you", { timeout: 25_000 });
  await expect(panel(page)).toContainText("1 past due, 2 open (test money)");
  await shot(page, "tower");
  for (const [name, text, also] of [["Boardroom", "4 things to decide", "It's written and waits for your Send. (Test money.)"], ["Ideas", "4 ideas standing", "1 set aside"], ["The show", "1,850 followers", "9 times your usual post"], ["Invoices", "1 past due, 2 open", "$1,500.00"], ["Costs", "$31 on AI this month", "the month ends near $46"]] as const) {
    await ride(page, name);
    await expect(heading(page)).toHaveText(text);
    await expect(panel(page)).toContainText(also);
    await shot(page, name.toLowerCase().replace(" ", "-"));
  }
  await page.keyboard.press("Escape");
  await expect(heading(page)).toHaveText("2 floors need you");
  await panel(page).getByRole("button", { name: /^Invoices/ }).click();
  await panel(page).getByRole("button", { name: "Send", exact: true }).click();
  await expect(panel(page).getByRole("alertdialog")).toContainText("client1@example.com");
  expect(errors).toEqual([]);
});

test("the board's agenda leads to each floor, and Skippy holds the meeting", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors = errorsOf(page), posts = await stub(page);
  await page.goto(`${BASE}/spire`);
  await expect(page.locator(".sp-hall[data-gl=on]")).toBeVisible({ timeout: 25_000 });
  // From outside, a floor's tag goes straight in.
  await page.locator(".sp-tags").getByRole("button", { name: /^Boardroom/ }).click({ timeout: 25_000 });
  await expect(heading(page)).toHaveText("4 things to decide");
  await panel(page).getByRole("button", { name: "Hold the meeting with Skippy" }).click();
  await expect.poll(() => String(posts.at(-1)?.message ?? "")).toContain("1 invoice past due");
  await panel(page).getByRole("button", { name: /^1 invoice to send/ }).click();
  await expect(heading(page)).toHaveText("1 past due, 2 open");
  await expect(panel(page)).toContainText("Acme Bakery");
  await expect(panel(page)).not.toContainText("Corner Books");
  // The wheel rides back up, one floor a turn, and the best post is on the screen (which drifts a little, so no waiting for stillness).
  await page.mouse.move(400, 300);
  await page.mouse.wheel(0, -120);
  await expect(heading(page)).toHaveText("1,850 followers");
  const tile = page.locator(".sp-wall").getByRole("button", { name: /Made-up post number 7/ });
  const top = async () => (await tile.boundingBox())?.y ?? -1;
  await expect(async () => {
    const was = await top();
    await page.waitForTimeout(400);
    expect(was).toBeGreaterThan(0);
    expect(Math.abs((await top()) - was)).toBeLessThan(3);
  }, "the ride has ended").toPass({ timeout: 40_000 });
  await tile.click({ force: true });
  await expect(panel(page).locator("li[data-on]")).toContainText("Made-up post number 7");
  expect(errors).toEqual([]);
});

test("an idea is added, worked out, moved along and taken down", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const errors = errorsOf(page), posts = await stub(page);
  await page.goto(`${BASE}/spire`);
  await expect(heading(page)).toHaveText("2 floors need you", { timeout: 25_000 });
  await ride(page, "Ideas");
  await panel(page).getByLabel("A new idea").fill("Postcards");
  await panel(page).getByRole("button", { name: "Add" }).click();
  await panel(page).getByRole("button", { name: "Postcards" }).click();
  await panel(page).getByLabel("What does it cost to find out?").fill("Twenty dollars");
  await panel(page).getByRole("button", { name: "Save" }).click();
  await expect(panel(page).getByRole("status")).toHaveText("Saved.");
  await panel(page).getByRole("button", { name: "Trying it" }).click();
  await expect(panel(page).getByRole("button", { name: "Trying it" })).toHaveAttribute("aria-pressed", "true");
  await panel(page).getByRole("button", { name: "Remove" }).click();
  await panel(page).getByRole("button", { name: "Yes, remove it" }).click();
  await expect(heading(page)).toHaveText("4 ideas standing");
  expect(posts.map((p) => p.action)).toEqual(["add", "edit", "edit", "remove"]);
  // Skippy works one through, and what he wrote down shows in the form.
  await panel(page).getByRole("button", { name: "Weekend workshop" }).click();
  await panel(page).getByRole("button", { name: "Work it through with Skippy" }).click();
  await expect(panel(page).getByLabel("What does it cost to find out?")).toHaveValue("A Saturday");
  expect(String(posts.at(-1)!.message)).toContain("Weekend workshop");
  expect(posts[1]).toMatchObject({ id: "i9", idea: { title: "Postcards", cost: "Twenty dollars" } });
  expect(errors).toEqual([]);
});

test("signed out, only the invoice counts show", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await stub(page, false);
  await page.goto(`${BASE}/spire`);
  await expect(panel(page)).toContainText("1 past due, 2 open", { timeout: 25_000 });
  for (const name of ["Boardroom", "Ideas", "The show", "Invoices", "Costs"]) {
    await ride(page, name);
    await expect(panel(page).getByRole("button", { name: "Sign in" })).toBeVisible();
    await expect(panel(page)).not.toContainText(/Trail mugs|1,850|Acme|\$31|to decide/);
  }
});

test("on a phone: the picture above, the words under the thumb", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = errorsOf(page);
  await stub(page);
  await page.goto(`${BASE}/spire`);
  await expect(heading(page)).toHaveText("2 floors need you", { timeout: 25_000 });
  expect(await small(page)).toEqual([]);
  await shot(page, "phone-tower");
  for (const name of ["Boardroom", "Ideas", "The show", "Invoices", "Costs"]) {
    await ride(page, name);
    expect(await small(page), name).toEqual([]);
    await shot(page, `phone-${name.toLowerCase().replace(" ", "-")}`);
  }
  await ride(page, "Ideas");
  await panel(page).getByRole("button", { name: /Trail mugs/ }).click();
  expect(await small(page), "an idea").toEqual([]);
  await ride(page, "Invoices");
  await panel(page).getByRole("button", { name: "New invoice" }).click();
  expect(await small(page), "the form").toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test("the light version draws the same tower", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 760 });
  const errors = errorsOf(page);
  await stub(page);
  await page.goto(`${BASE}/spire?lite=on`);
  await expect(page.locator(".sp-hall[data-gl=on]")).toBeVisible({ timeout: 25_000 });
  await expect(heading(page)).toHaveText("2 floors need you");
  await shot(page, "light", 5_000);
  expect(errors).toEqual([]);
});

test("the tower stands in the weather where he is (#1386)", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 760 });
  const errors = errorsOf(page);
  await stub(page);
  await page.route(/\/api\/haven\/sky$/, (r) => r.fulfill({ json: { sky: { words: "Thunderstorm", temp: 48, cloud: 1, rain: 0.7, snow: 0, fog: 0, storm: true, wind: 18, windFrom: 270, lying: 0, at: Date.now(), source: "station" }, here: { lat: 40, lon: -75, zone: "America/New_York", by: "home" } } }));
  await page.goto(`${BASE}/spire`);
  await expect(page.locator(".sp-hall[data-gl=on][data-sky=storm]")).toBeVisible({ timeout: 25_000 });
  await shot(page, "storm", 12_000);
  await ride(page, "Boardroom");
  await expect(heading(page)).toHaveText("4 things to decide");
  await shot(page, "storm-boardroom");
  expect(errors).toEqual([]);
});
