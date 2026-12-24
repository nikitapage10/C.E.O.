import { expect, test, type Page } from "@playwright/test";
import { execSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Server } from "node:http";
import sharp from "sharp";
import { startDistServer } from "./dist-server.ts";

/**
 * The Foundry's factory hall (#1372): with the feed stubbed, every open job stands at its station, a station and a job
 * open from the page's own buttons, and what shipped, the ideas and the replay are one press away. Signed out it says so;
 * signed in, a thread's own steps and usage show on its job.
 */

const PORT = Number(process.env.E2E_LOOM_PORT ?? 5184);
const BASE = `http://localhost:${PORT}`;
/** Where to save the screenshots, when set (the Foundry's Pictures step). */
const SHOTS = process.env.E2E_SHOTS ?? "";
let server: Server;

test.beforeAll(async () => {
  const dist = fileURLToPath(new URL("../../apps/world/dist/index.html", import.meta.url));
  if (!existsSync(dist)) execSync("npm run build", { cwd: fileURLToPath(new URL("../..", import.meta.url)), stdio: "ignore" });
  server = await startDistServer(PORT);
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
});
test.afterAll(() => new Promise<void>((done) => server.close(() => done())));

const minsAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
const issue = (number: number, title: string, labels: string[], at: string, builder: string) => ({
  number,
  title,
  state: "open",
  html_url: `https://github.com/nikitapage10/C.E.O./issues/${number}`,
  created_at: minsAgo(240),
  updated_at: at,
  closed_at: null,
  body: `**Pitch:** ${title}.\n**Size:** small\n**Builder:** ${builder}`,
  labels: labels.map((name) => ({ name })),
});

const CHAT = ["foundry", "foundry:chat", "foundry:working"];
const FEED = {
  issues: [
    issue(61, "The loom shows every job in flight", CHAT, minsAgo(2), "Rusty (Opus)"),
    issue(62, "Brighter idea cards on the bench", CHAT, minsAgo(9), "Rusty (Sonnet)"),
    issue(63, "A new skyline for the Spire", CHAT, minsAgo(15), "Rocky (Opus)"),
    issue(64, "Bump the test runner", ["foundry", "foundry:upkeep", "foundry:working"], minsAgo(20), "Rivet (Sonnet)"),
    issue(65, "Faster room tour", CHAT, minsAgo(30), "Rusty (Sonnet)"),
    issue(66, "Quieter pings at night", CHAT, minsAgo(40), "Rusty (Sonnet)"),
    issue(70, "Idea: A lantern walk through the Archive", ["foundry", "foundry:idea"], minsAgo(60), "Rocky (Opus)"),
    issue(71, "Idea: Rivet's lens on the Systems page", ["foundry", "foundry:idea"], minsAgo(70), "Rusty (Sonnet)"),
    { ...issue(55, "Room tour tag colours for the tenth room", ["foundry", "foundry:chat", "foundry:shipped"], minsAgo(50), "Rusty (Sonnet)"), state: "closed", closed_at: minsAgo(50) },
  ],
  runs: { workflow_runs: [] },
  e2e: { workflow_runs: [] },
  pulls: [],
  commits: [],
  open: [{ number: 90, html_url: "https://github.com/nikitapage10/C.E.O./pull/90", created_at: minsAgo(5), draft: false, issue: 61, checks: "running" }],
};

const THREAD = {
  threads: [
    { id: "threadAAAA1", title: "Brighter bench", state: "waiting", steps: [{ s: "done", t: "Draw the cards" }, { s: "now", t: "Pick the lamp" }, { s: "todo", t: "Hang it" }], log: [], issue: 62, model: "claude-opus-5-6", usd: 12.4, usdAt: Date.now(), tokens: 9_000_000, started: Date.now() - 7_200_000, at: Date.now() - 60_000 },
    { id: "threadBBBB2", title: "Sketch the orchard", state: "working", steps: [{ s: "now", t: "First sketch" }], log: [], issue: null, model: "claude-fable-5-2", usd: null, usdAt: null, tokens: null, started: Date.now() - 3_600_000, at: Date.now() - 60_000 },
  ],
  days: [{ day: "2026-12-23", usd: 12.4, by: [{ id: "threadAAAA1", title: "Brighter bench", usd: 12.4 }] }],
  usageAt: Date.now(),
};

async function stub(page: Page, signedIn: boolean) {
  await page.route("https://api.github.com/**", (r) => r.fulfill({ json: [] }));
  await page.route(`${BASE}/api/foundry-feed`, (r) => r.fulfill({ json: FEED }));
  await page.route(`${BASE}/api/foundry-line`, (r) => (signedIn ? r.fulfill({ json: THREAD }) : r.fulfill({ status: 401, json: { error: "signed-out" } })));
  await page.route(`${BASE}/api/desk-auth`, (r) => r.fulfill({ json: signedIn ? { ready: true, signedIn: true, until: Date.now() + 30 * 60_000, hardUntil: Date.now() + 8 * 3_600_000, device: "Test device", devices: [] } : { ready: true, signedIn: false } }));
}

for (const [name, size] of [
  ["wide", { width: 1440, height: 900 }],
  ["phone", { width: 390, height: 844 }],
] as const) {
  test(`every open job stands in the hall, and opens (${name})`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.setViewportSize(size);
    await stub(page, false);
    await page.goto(BASE + "/foundry");
    const hall = page.getByRole("region", { name: "The factory hall" });
    await expect(hall).toHaveAttribute("data-gl", /on|none/, { timeout: 30_000 });
    await expect(hall.getByRole("heading", { level: 1 })).toHaveText("Six in the works");
    const stations = hall.getByRole("navigation", { name: "Stations" });
    // On a phone the stations are in the Desk's own bar, and the one in view heads its list.
    if (name === "phone") {
      await expect(stations).toHaveCount(0);
      await expect(hall.locator(".fh-at h2")).toHaveText(/Building\s*5/);
    } else await expect(stations.getByRole("button")).toHaveText([/^2\s*Asked/, /^0\s*Designing/, /^5\s*Building/, /^1\s*Checking/, /^1\s*Live/]);
    await expect(hall.getByRole("button", { name: "Sign in for steps and usage" })).toBeVisible();

    // The job with a pull request open and checks running is at Checking; its panel has GitHub's milestones and the link.
    await (name === "phone" ? hall.getByRole("button", { name: "On to Checking" }) : stations.getByRole("button", { name: /Checking/ })).click();
    const job = name === "phone" ? hall.locator(".fh-list > button") : hall.locator('.fh-tags [data-id="i61"]');
    await expect(job).toContainText("The loom shows every job in flight");
    await job.evaluate((b: HTMLElement) => b.click());
    const panel = hall.getByRole("complementary");
    await expect(panel.getByRole("heading", { level: 2 })).toHaveText("The loom shows every job in flight");
    await expect(panel.locator('.fh-steps [aria-current="step"]')).toBeVisible();
    await expect(panel.getByRole("link", { name: "#90" })).toHaveAttribute("href", /pull\/90$/);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/hall-${name}-job.png` });
    // The arrows step to the next job; Escape closes.
    await page.keyboard.press("ArrowRight");
    await expect(panel.getByRole("heading", { level: 2 })).not.toHaveText("The loom shows every job in flight");
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);

    await hall.getByRole("button", { name: "Everything shipped" }).click();
    await expect(panel.locator(".cl-entry")).toContainText("Room tour tag colours for the tenth room");
    await panel.getByRole("button", { name: "Close" }).click();
    await hall.getByRole("button", { name: "Suggest an idea" }).click();
    await expect(panel.getByRole("textbox", { name: "Your idea" })).toBeVisible();
    await expect(panel.getByRole("button", { name: /A lantern walk through the Archive/ })).toBeVisible();
    await panel.getByRole("button", { name: "Close" }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });
}

test("signed in, a thread's own steps, model and usage show on its job, and the day plays again", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1440, height: 900 });
  await stub(page, true);
  await page.goto(BASE + "/foundry");
  const hall = page.getByRole("region", { name: "The factory hall" });
  await expect(hall).toHaveAttribute("data-gl", /on|none/, { timeout: 30_000 });
  // A thread with no issue yet is being designed; the one that waits is said first.
  await expect(hall.getByRole("button", { name: /1\s*Designing/ })).toBeVisible();
  await hall.locator(".fh-needs").click();
  const panel = hall.getByRole("complementary");
  await expect(panel.locator(".fh-lead")).toHaveText(/pick|Waiting for you/);
  await hall.locator('.fh-tags [data-id="i62"]').evaluate((b: HTMLElement) => b.click());
  await expect(panel.locator(".fh-two")).toContainText("1/3");
  await expect(panel.locator(".fh-two")).toContainText("$12");
  await expect(panel).toContainText("Opus 5.6");
  await expect(panel.getByRole("link", { name: "Open its thread" })).toHaveAttribute("href", "https://claude.ai/code/session_threadAAAA1");
  await panel.getByRole("button", { name: "Close" }).click();

  await hall.getByRole("button", { name: /used by these jobs/ }).click();
  await expect(panel.getByRole("heading", { level: 2 })).toHaveText("Usage");
  await panel.getByRole("button", { name: "Close" }).click();
  await hall.getByRole("button", { name: "Replay the day" }).click();
  await expect(hall.getByRole("slider", { name: "Time" })).toBeVisible();
  await hall.getByRole("button", { name: "Back to now" }).click();
  await expect(hall.getByRole("slider", { name: "Time" })).toHaveCount(0);
  expect(errors).toEqual([]);
});

for (const [name, at, moves] of [
  ["runs the work while someone is on a job", minsAgo(2), true],
  ["rests when nobody is on anything", minsAgo(70), false],
] as const)
  test(`the light version ${name}`, async ({ page }) => {
    await stub(page, false);
    const still = { ...FEED, open: [], issues: FEED.issues.map((i) => ({ ...i, updated_at: at })) };
    await page.route(`${BASE}/api/foundry-feed`, (r) => r.fulfill({ json: still }));
    await page.setViewportSize({ width: 1000, height: 640 });
    await page.goto(`${BASE}/foundry?lite=on`);
    const canvas = page.locator(".fh-cv");
    await expect(page.locator('.fh-hall[data-gl="on"]')).toBeVisible({ timeout: 120_000 });
    let last: Buffer | null = null;
    /** How much of the picture changed since the last look, in color values. */
    const changed = async () => {
      const raw = await sharp(await canvas.screenshot()).removeAlpha().raw().toBuffer(), was = last;
      last = raw;
      return was ? raw.reduce((n, v, k) => n + (Math.abs(v - was[k]!) > 6 ? 1 : 0), 0) : Infinity;
    };
    if (moves) {
      // Past the time the camera takes to settle, what still changes is work.
      await page.waitForTimeout(45_000);
      await changed();
      await page.waitForTimeout(3000);
      expect(await changed()).toBeGreaterThan(5000);
    } else await expect.poll(changed, { timeout: 120_000, intervals: [5000] }).toBeLessThan(2000);
  });
