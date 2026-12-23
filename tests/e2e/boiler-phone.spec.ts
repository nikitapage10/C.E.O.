import { expect, test, type Page } from "@playwright/test";
import { existsSync } from "node:fs";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import type { Server } from "node:http";
import { startDistServer } from "./dist-server.ts";

/** The Boiler Room at phone width on the built site (#1380): its maps are lists, its tables are cards, nothing hides under a tap. */
const PORT = Number(process.env.E2E_BOILER_PHONE_PORT ?? 5198);
const BASE = `http://localhost:${PORT}`;
const ROOT = fileURLToPath(new URL("../..", import.meta.url));
let server: Server;

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
test.beforeAll(async () => {
  if (!existsSync(`${ROOT}apps/world/dist/index.html`)) execSync("npm run build", { cwd: ROOT, stdio: "inherit" });
  server = await startDistServer(PORT);
});
test.afterAll(() => void server?.close());

async function stub(page: Page) {
  await page.route("https://api.github.com/**", (r) => r.fulfill({ json: [] }));
  await page.route(`${BASE}/api/**`, (r) => r.fulfill({ status: 404, json: { error: "none" } }));
}

test("the agent map is a list: a tap shows an agent's boundaries, another shuts them", async ({ page }) => {
  await stub(page);
  await page.goto(`${BASE}/boiler/governance`);
  const row = page.locator(".rsl > li > button", { hasText: "Rivet" });
  await row.click();
  await expect(row).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("list", { name: /^Rivet: / })).toContainText("TB");
  await row.click();
  await expect(row).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator(".rsg")).toHaveCount(0);
});

test("a table is one card per row, inside the screen", async ({ page }) => {
  await stub(page);
  await page.goto(`${BASE}/boiler/security`);
  const cell = page.locator('.b3d .body > * .tb td[data-l="What crosses"]').first();
  await cell.scrollIntoViewIfNeeded();
  const box = (await cell.boundingBox())!;
  expect(box.width).toBeGreaterThan(250);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
});

test("the map's lenses are 44px tall and don't overlap", async ({ page }) => {
  await stub(page);
  await page.goto(`${BASE}/boiler/map`);
  const lens = page.locator(".b3-map .lens button");
  await expect(lens.first()).toBeVisible();
  const boxes = await lens.evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((b) => ({ l: b.left, r: b.right, h: b.height })));
  boxes.forEach((b, i) => {
    expect(b.h).toBeGreaterThanOrEqual(44);
    if (i) expect(b.l).toBeGreaterThanOrEqual(boxes[i - 1]!.r - 0.5);
  });
});
