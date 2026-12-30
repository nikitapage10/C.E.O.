import { expect, test, type Page } from "@playwright/test";
import type { Server } from "node:http";
import { mkdirSync } from "node:fs";
import { startDistServer } from "./dist-server.ts";
import { stubHome } from "./home.fixture.ts";

/**
 * The Desk's calendar changing his Google Calendar (#1395): the built site against a made-up Google that remembers
 * (home.fixture.ts). What he adds, moves, changes and takes off reaches it once each, with a way back.
 */
const PORT = Number(process.env.E2E_CALENDAR_PORT ?? 5198);
const URL_ = `http://localhost:${PORT}/home/calendar`;
const SHOTS = process.env.E2E_SHOTS ?? "";
let server: Server;
test.beforeAll(async () => {
  server = await startDistServer(PORT);
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
});
test.afterAll(() => new Promise<void>((done) => server.close(() => done())));

const ev = (page: Page, n: string) => page.locator(".hm .wk .ev", { hasText: n });
const card = (page: Page) => page.locator(".hm .evd");
const at = (d: number, h: number) => new Date(2026, 9, d, Math.floor(h), (h % 1) * 60).getTime();
const shot = async (page: Page, n: string) => void (SHOTS && (await page.screenshot({ path: `${SHOTS}/${n}.png` })));

test("on a computer: typed, changed, moved, stretched and taken off, each with an Undo", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1440, height: 1100 });
  const stub = await stubHome(page);
  await page.goto(URL_);
  await expect(ev(page, "Dentist")).toBeVisible();

  // Typed: it is there at once, and once.
  await page.getByLabel("Add an event").fill("Planning at Corner Table friday 2 to 3:30pm");
  await expect(page.locator(".nlp")).toContainText("Corner Table");
  await page.getByLabel("Add an event").press("Enter");
  await expect(ev(page, "Planning")).toHaveCount(1);
  await expect.poll(() => stub.asked.length).toBe(1);
  expect(stub.asked[0]).toMatchObject({ action: "add", event: { title: "Planning at Corner Table", where: "Corner Table", start: at(16, 14), end: at(16, 15.5) } });
  await expect(ev(page, "Planning")).toHaveCount(1);

  // Changed in its card.
  await card(page).getByRole("button", { name: "Change", exact: true }).click();
  await page.getByLabel("Name").fill("Planning");
  await page.getByLabel("Starts").fill("15:00");
  await expect(page.getByLabel("Ends")).toHaveValue("16:30");
  await shot(page, "calendar-change");
  await card(page).getByRole("button", { name: "Save" }).click();
  await expect.poll(() => stub.asked.length).toBe(2);
  expect(stub.asked[1]).toMatchObject({ action: "change", event: { title: "Planning", start: at(16, 15), end: at(16, 16.5) } });
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => stub.asked[2]).toMatchObject({ action: "change", event: { title: "Planning at Corner Table", start: at(16, 14), end: at(16, 15.5) } });

  // Carried to another day, then its foot pulled down an hour.
  const coffee = ev(page, "Coffee with Sam"), sunday = page.locator('.wk .d[data-d="2026-10-18"]');
  const from = (await coffee.boundingBox())!, to = (await sunday.boundingBox())!;
  await page.mouse.move(from.x + 30, from.y + 10);
  await page.mouse.down();
  await page.mouse.move(to.x + 40, from.y + 10, { steps: 6 });
  await page.mouse.up();
  await expect.poll(() => stub.asked[3]).toMatchObject({ action: "change", id: "g", event: { start: at(18, 11), end: at(18, 12) } });
  const box = (await coffee.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height - 3);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height * 2, { steps: 6 });
  await page.mouse.up();
  await expect.poll(() => stub.asked[4]).toMatchObject({ id: "g", event: { start: at(18, 11), end: at(18, 13) } });

  // Drawn on an empty stretch, and named.
  await page.keyboard.press("Escape");
  const mon = (await page.locator('.wk .d[data-d="2026-10-12"]').boundingBox())!, hour = mon.height / 14.5;
  await page.mouse.move(mon.x + 40, mon.y + hour * 2 + 2);
  await page.mouse.down();
  await page.mouse.move(mon.x + 40, mon.y + hour * 4 + 2, { steps: 6 });
  await page.mouse.up();
  await expect(page.getByLabel("Starts")).toHaveValue("10:00");
  await expect(page.getByLabel("Ends")).toHaveValue("12:00");
  expect(stub.asked).toHaveLength(5);
  await page.getByLabel("Name").fill("Draw the plan");
  await page.getByLabel("Repeats").selectOption("week");
  await card(page).getByRole("button", { name: "Add" }).click();
  await expect.poll(() => stub.asked[5]).toMatchObject({ action: "add", event: { title: "Draw the plan", repeat: "week", start: at(12, 10), end: at(12, 12) } });

  // Taken off: gone here at once, told to Google only once the Undo is past.
  await ev(page, "Dentist").click();
  await card(page).getByRole("button", { name: "Remove" }).click();
  await expect(ev(page, "Dentist")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(ev(page, "Dentist")).toHaveCount(1);
  await ev(page, "Dentist").click();
  await card(page).getByRole("button", { name: "Remove" }).click();
  await expect.poll(() => stub.asked[6]).toMatchObject({ action: "remove", id: "f" });
  await expect(ev(page, "Dentist")).toHaveCount(0);
  expect(stub.asked).toHaveLength(7);
  expect(errors).toEqual([]);
});

test("a locked one is only looked at, a refusal loses nothing, and a search finds what is far away", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  const stub = await stubHome(page);
  stub.events.push({ id: "z1", title: "Team review", start: new Date(at(15, 13)).toISOString(), end: new Date(at(15, 14)).toISOString(), allDay: false, lock: "others", link: "https://calendar.google.com/x" }, { id: "z2", title: "Ski weekend", start: "2027-02-05", end: "2027-02-08", allDay: true });
  await page.goto(URL_);
  await ev(page, "Team review").click();
  await expect(card(page)).toContainText("Other people are on this one");
  await expect(card(page).getByRole("button", { name: "Change", exact: true })).toHaveCount(0);

  stub.down = true;
  await page.getByLabel("Add an event").fill("Haircut saturday 3pm");
  await page.getByLabel("Add an event").press("Enter");
  await expect(page.getByRole("status")).toContainText("kept on the Desk");
  await expect(ev(page, "Haircut")).toHaveCount(1);
  stub.down = false;
  await ev(page, "Haircut").click();
  await card(page).getByRole("button", { name: "Put it on Google" }).click();
  await expect.poll(() => stub.events.filter((e) => e.title === "Haircut").length).toBe(1);
  await expect(ev(page, "Haircut")).toHaveCount(1);

  // A name and no time: he sees the time it would get first.
  const before = stub.asked.length;
  await page.getByLabel("Add an event").fill("Fix the lamp");
  await page.getByLabel("Add an event").press("Enter");
  await expect(page.getByLabel("Name")).toHaveValue("Fix the lamp");
  expect(stub.asked).toHaveLength(before);
  await page.keyboard.press("Escape");

  await page.getByLabel("Search the calendar").fill("ski");
  await page.locator(".hm-found .agr", { hasText: "Ski weekend" }).click();
  await expect(page.locator(".hm h1")).toHaveText("Feb 1 to Feb 7");
  await expect(card(page)).toContainText("to Feb 7");
  await shot(page, "calendar-far");
  await page.keyboard.press("t");
  await expect(page.locator(".hm h1")).toHaveText("Oct 12 to Oct 18");
});

test("on a phone: a tap starts one, a swipe turns the days, and everything stays on the screen", async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })).newPage();
  const stub = await stubHome(page);
  await page.goto(URL_);
  await expect(ev(page, "Dentist")).toBeVisible();
  const col = page.locator('.wk .d[data-d="2026-10-16"]'), b = (await col.boundingBox())!;
  await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height * 0.33);
  const sheet = page.locator(".hm .evs");
  await expect(sheet).toBeInViewport({ ratio: 1 });
  await page.getByLabel("Name").fill("Haircut");
  await shot(page, "calendar-phone-new");
  await sheet.getByRole("button", { name: "Add", exact: true }).click();
  await expect.poll(() => stub.asked[0]).toMatchObject({ action: "add", event: { title: "Haircut" } });
  await expect(ev(page, "Haircut")).toHaveCount(1);
  await sheet.getByRole("button", { name: "Close" }).click();

  const touch = await page.context().newCDPSession(page), y = 500;
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 300, y }] });
  for (const x of [270, 230, 190, 150]) await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y }] });
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(page.locator(".hm h1")).toHaveText("Oct 17 to Oct 19");
  await expect(sheet).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
