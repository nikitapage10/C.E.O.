import { expect, test, type Page } from "@playwright/test";
import { execSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Server } from "node:http";
import { startDistServer } from "./dist-server.ts";
import { stubHome } from "./home.fixture.ts";

/**
 * Home, the Desk's first page (#1360): the built site with a made-up day (home.fixture.ts). It opens at "/" with the
 * Senate second, a to-do is done with one tap, a panel snoozes and comes back by itself, every section opens without a
 * page error or a sideways scroll, and signed out it shows nothing personal.
 */

const PORT = Number(process.env.E2E_HOME_PORT ?? 5197);
const BASE = `http://localhost:${PORT}`;
const SHOTS = process.env.E2E_SHOTS ?? "";
let server: Server;

test.beforeAll(async () => {
  const dist = fileURLToPath(new URL("../../apps/world/dist/index.html", import.meta.url));
  if (!existsSync(dist)) execSync("npm run build", { cwd: fileURLToPath(new URL("../..", import.meta.url)), stdio: "ignore" });
  server = await startDistServer(PORT);
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
});
test.afterAll(() => new Promise<void>((done) => server.close(() => done())));

const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const errorsOf = (page: Page) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
};

test("Home opens first with the day, and one tap finishes the leading to-do", async ({ page }) => {
  const errors = errorsOf(page);
  const stub = await stubHome(page);
  await page.goto(`${BASE}/`);
  await expect(page.locator(".hm-hero h1")).toContainText("Busy in 40 minutes.");
  await expect(page.locator(".hm-hero h1")).toContainText("Call the vet.");
  await expect(page.locator(".wv-tab").nth(0)).toHaveText(/home/i);
  await expect(page.locator(".wv-tab").nth(1)).toHaveText(/senate/i);
  await page.getByRole("button", { name: "Done: Call the vet" }).first().click();
  await expect(page.locator(".hm-hero h1")).not.toContainText("Call the vet.");
  await expect.poll(() => stub.todos.find((t) => t.text === "Call the vet")?.done ?? null).not.toBeNull();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/home.png` });
  await page.keyboard.press("2");
  await expect(page).toHaveURL(/\/senate$/);
  expect(errors).toEqual([]);
});

test("a snoozed panel leaves, stays away on a reload, and comes back by itself", async ({ page }) => {
  const stub = await stubHome(page);
  await page.goto(`${BASE}/`);
  const goals = page.getByRole("button", { name: "Snooze Goals", exact: true });
  await goals.click();
  await page.getByRole("menuitem", { name: "Until tomorrow" }).click();
  await expect(goals).toHaveCount(0);
  await expect.poll(() => stub.saved["ui:panels"]).toBeTruthy();
  await page.reload();
  await expect(page.locator(".hm-hero h1")).toContainText("Busy in 40 minutes.");
  await expect(goals).toHaveCount(0);
  await page.clock.setFixedTime(new Date(2026, 9, 15, 13, 20));
  await page.reload();
  await expect(goals).toHaveCount(1);
});

for (const [name, size] of [["a computer", { width: 1440, height: 900 }], ["a phone", { width: 390, height: 844 }]] as const)
  test(`every section opens on ${name}`, async ({ page }) => {
    test.setTimeout(120_000);
    const errors = errorsOf(page);
    await page.setViewportSize(size);
    await stubHome(page);
    for (const [path, title] of [["/", "Busy in 40 minutes."], ["/home/calendar", "Oct"], ["/home/todos", "To do"], ["/home/lists", "Lists"], ["/home/habits", "Habits"], ["/home/goals", "Goals"], ["/home/trips", "Trips"], ["/home/papers", "Papers"]] as const) {
      await page.goto(BASE + path);
      await expect(page.locator(".hm h1").first(), path).toContainText(title);
      expect(await sideways(page), `${path} scrolls sideways`).toBeLessThanOrEqual(0);
    }
    expect(errors).toEqual([]);
  });

test("his lists are on Home, and a tick there is saved to the Haven's", async ({ page }) => {
  await stubHome(page);
  await page.goto(`${BASE}/`);
  const panel = page.locator(".lsp");
  const sent = page.waitForRequest((r) => r.method() === "POST" && new URL(r.url()).pathname === "/api/haven");
  await panel.getByRole("button", { name: "Done: Lemons" }).click();
  expect((await sent).postDataJSON()).toMatchObject({ action: "tick", list: "groceries", done: true });
  await expect(panel.getByText("Lemons")).toHaveCount(0);
  await panel.getByRole("button", { name: /Things to buy/ }).click();
  await expect(panel.getByText("Phone charger")).toBeVisible();
});

test("signed out, Home asks for the passkey and shows nothing personal", async ({ page }) => {
  await stubHome(page, { signedIn: false });
  await page.goto(`${BASE}/`);
  await expect(page.locator(".hm")).toBeVisible();
  await expect(page.locator(".hm")).not.toContainText("Call the vet");
  await expect(page.locator(".hm")).not.toContainText("Lisbon");
});

test("a phone gets the week in one row, short panels, and food's words clear of its plate", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await stubHome(page, { empty: true });
  await page.goto(BASE + "/");
  await expect(page.locator(".wks button")).toHaveCount(7);
  await expect(page.locator(".hm .cb")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Start with" }).getByRole("button")).toHaveCount(3);
  const words = page.locator(".fo3 h3");
  await expect(words).toBeVisible();
  const a = (await words.boundingBox())!, b = (await page.locator(".fo3 .pw").boundingBox())!;
  expect(a.x + a.width).toBeLessThanOrEqual(b.x);
  // The whole first day in about two looks.
  expect(await page.locator(".pg").evaluate((el) => el.scrollHeight)).toBeLessThan(1500);
  await page.getByRole("button", { name: "Quick add" }).click();
  await expect(page.getByRole("dialog", { name: "Quick add" })).toBeVisible();
});
