import { expect, test } from "@playwright/test";
import { execSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Server } from "node:http";
import { startDistServer } from "./dist-server.ts";
import { stubHome } from "./home.fixture.ts";

/**
 * One menu bar on a phone, the Desk's own (Nikita, 2026-12-23: "the double menu situation again"). On every page,
 * signed in, nothing that holds a row of buttons is fixed or pinned just above it or just under the top bar; a room's
 * views open from its button in the bar.
 */

const PORT = Number(process.env.E2E_PHONE_BARS_PORT ?? 5237);
const BASE = `http://localhost:${PORT}`;
let server: Server;

test.beforeAll(async () => {
  const dist = fileURLToPath(new URL("../../apps/world/dist/index.html", import.meta.url));
  if (!existsSync(dist)) execSync("npm run build", { cwd: fileURLToPath(new URL("../..", import.meta.url)), stdio: "ignore" });
  server = await startDistServer(PORT);
});
test.afterAll(() => new Promise<void>((done) => server.close(() => done())));
test.use({ viewport: { width: 390, height: 760 }, isMobile: true, hasTouch: true });

const PAGES = {
  "Home and the Senate": ["/", "/home/calendar", "/home/todos", "/home/lists", "/senate"],
  "the Haven": ["/haven", "/haven/kitchen", "/haven/hall", "/haven/pets"],
  "the Haven's other rooms": ["/haven/closet", "/haven/plants", "/haven/packages", "/haven/island", "/haven/books"],
  Frontier: ["/frontier"],
  "the Boiler Room": ["/boiler", "/boiler/map", "/boiler/controls", "/boiler/security", "/boiler/tokenomics"],
  "the Green, the Exchange and Relay": ["/green", "/green/lineup", "/exchange", "/exchange/book", "/relay"],
  "the Studio, the Workshop and the Foundry": ["/studio", "/workshop", "/foundry"],
  "the Annex, the Spire and the Archive": ["/annex", "/spire", "/archive"],
};

for (const [name, paths] of Object.entries(PAGES))
  test(`one bar on a phone: ${name}`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.route("https://api.github.com/**", (r) => r.fulfill({ json: [] }));
    await stubHome(page);
    for (const path of paths) {
      await page.goto(BASE + path);
      await expect(page.locator(".ph-bar")).toBeVisible();
      await page.waitForTimeout(2_500);
      const second = await page.evaluate(() => {
        const foot = document.querySelector(".ph-bar")!.getBoundingClientRect().top, head = document.querySelector(".ph-top")!.getBoundingClientRect().bottom;
        const out: string[] = [];
        for (const el of document.querySelectorAll<HTMLElement>(".desk *")) {
          if (el.closest(".ph-bar, .ph-top, .vdock, svg")) continue;
          const r = el.getBoundingClientRect(), css = getComputedStyle(el);
          const menu = el.matches("nav, [role=tablist]"), held = css.position === "fixed" || css.position === "sticky" || (menu && css.position === "absolute");
          if (!held || css.visibility === "hidden" || r.width < innerWidth * 0.55 || r.height < 24 || r.height > 120) continue;
          if (el.querySelectorAll("a, button").length < 3) continue;
          if ((r.bottom > foot - 40 && r.top < foot + 10) || (r.top < head + 30 && r.bottom > head)) out.push(`${el.tagName.toLowerCase()}.${el.className}: ${el.textContent?.trim().slice(0, 50)}`);
        }
        return out;
      });
      expect(second, `a second bar on ${path}`).toEqual([]);
    }
  });

test("a room's button opens its views, Rooms among them, and one tap goes there", async ({ page }) => {
  test.setTimeout(90_000);
  await stubHome(page);
  await page.goto(`${BASE}/boiler`);
  const bar = page.locator(".ph-bar"), menu = page.getByRole("menu", { name: "Tabs" });
  await bar.getByRole("button", { name: "Boiler" }).tap();
  await menu.getByRole("menuitem", { name: "Controls" }).tap();
  await expect(page).toHaveURL(`${BASE}/boiler/controls`);
  await expect(page.locator(".ph-title")).toContainText("Controls");
  await bar.getByRole("button", { name: "Boiler" }).tap();
  await expect(menu.getByRole("menuitem", { name: "Controls" })).toHaveAttribute("aria-current", "page");
  await menu.getByRole("menuitem", { name: "Rooms" }).tap();
  await expect(page.getByRole("dialog", { name: "Rooms" })).toBeVisible();
  // The Workshop's stops have no addresses: it hands them to the bar.
  // A tap before it has loaded opens the same grid, which fills in.
  await page.goto(`${BASE}/workshop`, { waitUntil: "commit" });
  await bar.getByRole("button", { name: "Workshop" }).tap();
  await expect(page.getByRole("dialog", { name: "Rooms" })).toHaveCount(0);
  await menu.getByRole("menuitem", { name: "Filament" }).tap();
  await expect(page.locator(".ph-title")).toContainText("Filament");
});

test("the Green and the Exchange are one page each: no views to pick, and an old view's link opens the page there (#1370)", async ({ page }) => {
  test.setTimeout(90_000);
  await stubHome(page);
  for (const [path, label] of [
    ["/exchange/book", "My book"],
    ["/green/booth", "Booth"],
  ] as const) {
    await page.goto(BASE + path);
    const head = page.getByRole("region", { name: label }).getByRole("button", { name: label });
    await expect(head).toHaveAttribute("aria-expanded", "true");
    await expect(head).toBeInViewport();
    await head.tap();
    await expect(head).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator(".rv-bar")).toHaveCount(0);
  }
  // With no views of its own, the room's button opens Rooms.
  await page.locator(".ph-bar").getByRole("button", { name: "Green" }).tap();
  await expect(page.getByRole("dialog", { name: "Rooms" })).toBeVisible();
});

test("the room's mic is in the top bar, and nothing floats over the page", async ({ page }) => {
  await stubHome(page);
  for (const path of ["/haven", "/spire", "/workshop"]) {
    await page.goto(`${BASE}${path}`);
    const mic = page.locator(".ph-top .ph-mic");
    await expect(mic).toBeVisible();
    const box = (await mic.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    await expect(page.locator(".vdock__mic")).toHaveCount(0);
  }
});

test("the bar: Home, Rooms, Skippy, the Haven and Frontier, which goes in first and then opens its views", async ({ page }) => {
  test.setTimeout(60_000);
  await stubHome(page);
  await page.route(/openfreemap\.org|open-meteo\.com/, (r) => r.abort());
  await page.goto(BASE);
  const bar = page.locator(".ph-bar"), menu = page.getByRole("menu", { name: "Tabs" });
  expect(await bar.locator(".ph-slot > span").allTextContents()).toEqual(["Home", "Rooms", "Skippy", "Haven", "Frontier"]);
  await bar.getByRole("link", { name: "Frontier" }).tap();
  await expect(page).toHaveURL(`${BASE}/frontier`);
  await expect(menu).toHaveCount(0);
  await expect(bar.getByRole("button", { name: "Rooms" })).toBeVisible();
  await bar.getByRole("link", { name: "Frontier" }).tap();
  await menu.getByRole("menuitem", { name: "Quests" }).tap();
  await expect(page.locator(".ph-title")).toContainText("Quests");
  // The Senate is in Rooms, and then stands in its slot.
  await bar.getByRole("button", { name: "Rooms" }).tap();
  await page.getByRole("dialog", { name: "Rooms" }).getByRole("link", { name: /^Senate/ }).tap();
  await expect(page).toHaveURL(`${BASE}/senate`);
  await expect(bar.getByRole("button", { name: /^Senate/ })).toHaveAttribute("aria-current", "page");
});
