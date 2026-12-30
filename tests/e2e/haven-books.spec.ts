import { expect, test, type Page } from "@playwright/test";
import { execSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Server } from "node:http";
import { startDistServer } from "./dist-server.ts";

/** The Haven's bookcase (#1393) on the built site, with a made-up library: 248 books, some with no cover. */

const PORT = Number(process.env.E2E_HAVEN_BOOKS_PORT ?? 5241);
const BASE = `http://localhost:${PORT}`;
let server: Server;

test.beforeAll(async () => {
  const dist = fileURLToPath(new URL("../../apps/world/dist/index.html", import.meta.url));
  if (!existsSync(dist)) execSync("npm run build", { cwd: fileURLToPath(new URL("../..", import.meta.url)), stdio: "ignore" });
  server = await startDistServer(PORT);
});
test.afterAll(() => new Promise<void>((done) => server.close(() => done())));

const COVER = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const books = Array.from({ length: 248 }, (_, i) => ({
  id: `B${String(i).padStart(9, "0")}`, source: i < 198 ? "audible" : "graphic", title: `Story ${i + 1}`, subtitle: null, part: null, authors: [`Writer ${i % 9}`], narrators: ["Sam Holt"],
  series: { name: `Saga ${String.fromCharCode(65 + (i % 20))}`, at: String(1 + Math.floor(i / 20)) }, cover: i % 5 ? "/api/haven-library?cover=a" : null, minutes: 600, percent: i === 41 ? 60 : i % 3 ? 0 : 100, left: 240, finished: i % 3 === 0, finishedAt: null, addedAt: i,
}));

async function open(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.route("https://api.github.com/**", (r) => r.fulfill({ json: [] }));
  await page.route(`${BASE}/api/**`, (r) => {
    const u = new URL(r.request().url());
    if (u.pathname === "/api/haven-library" && r.request().method() === "POST") return r.fulfill({ json: { say: `Behold, monkeys. ${"A story about a very long road and nobody on it. ".repeat(6)}`, audio: null } });
    if (u.pathname === "/api/haven-library") return u.searchParams.has("cover") ? r.fulfill({ body: COVER, contentType: "image/png" }) : r.fulfill({ json: { state: "ok", pending: false, books, readAt: Date.now() } });
    if (u.pathname === "/api/desk-auth") return r.fulfill({ json: { ready: true, signedIn: true, until: Date.now() + 30 * 60_000, hardUntil: Date.now() + 8 * 3_600_000, device: "Test device", devices: [] } });
    return r.fulfill({ status: 404, json: {} });
  });
  await page.goto(`${BASE}/haven/books`);
  await expect(page.locator(".bks")).toHaveAttribute("data-gl", "on", { timeout: 40_000 });
  return errors;
}

for (const phone of [true, false])
  test.describe(phone ? "on a phone" : "on a computer", () => {
    test.use(phone ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 900 } });
    test("the bookcase opens on the book he is in, moves along the shelves, changes order, and finds a book", async ({ page }) => {
      test.setTimeout(240_000);
      await page.emulateMedia({ reducedMotion: "reduce" });
      const errors = await open(page), title = page.locator(".bks-book h3");
      await expect(title).toHaveText("Story 42");
      await expect(page.getByRole("link", { name: "Keep listening" })).toHaveAttribute("href", /audible\.com\/webplayer\?asin=B000000041/);
      await page.locator(".bks-gl").focus();
      await page.keyboard.press("ArrowRight");
      await expect(title).toHaveText("Story 62");
      await page.keyboard.press("ArrowLeft");
      await expect(title).toHaveText("Story 42");
      // The book opens, and Skippy says what it is; Escape closes it.
      await page.getByRole("button", { name: "Open the book" }).click();
      await expect(page.locator(".bks-says")).toContainText("Behold, monkeys.");
      // However much he says, his words and the title never lie over each other.
      const [says, name] = [await page.locator(".bks-says").boundingBox(), await title.boundingBox()];
      expect(says!.y).toBeGreaterThanOrEqual(name!.y + name!.height - 1);
      await page.getByRole("button", { name: "Hush" }).click();
      await expect(page.getByRole("button", { name: "Let him talk" })).toBeVisible();
      await page.locator(".bks-gl").focus();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("button", { name: "Open the book" })).toBeVisible();
      await expect(page.locator(".bks-says")).toHaveCount(0);
      // One shelf down and up again.
      await page.keyboard.press("ArrowDown");
      await expect(title).not.toHaveText("Story 42");
      await page.keyboard.press("ArrowUp");
      // Back to the whole case, and close again.
      await page.getByRole("button", { name: "Whole case" }).click();
      await page.getByRole("button", { name: "Come close" }).click();
      const before = await title.textContent();
      // A drag runs along the shelf, and it stops on another book.
      const box = (await page.locator(".bks-gl").boundingBox())!, x = box.x + box.width * 0.6, y = box.y + box.height * 0.3;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x - 150, y, { steps: 6 });
      await page.mouse.up();
      await expect(title).not.toHaveText(before!);
      // The order changes round the book he is on.
      const on = await title.textContent();
      await page.getByRole("button", { name: "Newest" }).click();
      await expect(title).toHaveText(on!);
      await page.getByRole("button", { name: "Find", exact: true }).click();
      await page.getByRole("searchbox", { name: "Find a book" }).fill("story 200");
      await page.keyboard.press("Enter");
      await expect(title).toHaveText("Story 200");
      // Pulled down, a book comes out and opens by itself. Once is enough: drawing it in software takes long.
      if (phone) {
        await page.locator(".bks-gl").focus();
        await page.keyboard.press("ArrowRight");
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x, y + 140, { steps: 8 });
        await page.mouse.up();
        await expect(page.getByRole("button", { name: "Close the book" })).toBeVisible({ timeout: 20_000 });
        await page.locator(".bks-gl").focus();
        await page.keyboard.press("Escape");
        await page.getByRole("button", { name: "Find", exact: true }).click();
        await page.getByRole("searchbox", { name: "Find a book" }).fill("story 200");
        await page.keyboard.press("Enter");
        await expect(title).toHaveText("Story 200");
      }
      await expect(page.locator(".bks-does").getByRole("link")).toHaveCount(0);
      expect(errors).toEqual([]);
    });
  });
