import { expect, test, type Page } from "@playwright/test";
import { execSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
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
  const now = page.getByRole("region", { name: "Now", exact: true });
  await expect(now.locator("h1")).toHaveText("40 minutes free");
  await expect(now).toContainText("Then Busy at 2:00");
  await expect(now).toContainText("61°");
  await expect(page.getByRole("region", { name: "Schedule" })).toContainText("Dinner with Alex");
  await expect(page.locator(".hm-rail")).toHaveCount(0);
  await expect(page.locator(".wv-tab").nth(0)).toHaveText(/home/i);
  await expect(page.locator(".wv-tab").nth(1)).toHaveText(/senate/i);
  await page.getByRole("button", { name: "Done: Call the vet" }).first().click();
  await expect(page.getByRole("button", { name: "Done: Call the vet" })).toHaveCount(0);
  await expect.poll(() => stub.todos.find((t) => t.text === "Call the vet")?.done ?? null).not.toBeNull();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/home.png` });
  await page.keyboard.press("2");
  await expect(page).toHaveURL(/\/senate$/);
  expect(errors).toEqual([]);
});

test("a snoozed panel leaves, stays away on a reload, and comes back by itself", async ({ page }) => {
  const stub = await stubHome(page);
  await page.goto(`${BASE}/`);
  const lists = page.getByRole("button", { name: "Snooze Lists", exact: true });
  await lists.click();
  await page.getByRole("menuitem", { name: "Until tomorrow" }).click();
  await expect(lists).toHaveCount(0);
  await expect.poll(() => stub.saved["ui:panels"]).toBeTruthy();
  await page.reload();
  await expect(page.locator(".hm h1")).toHaveText("40 minutes free");
  await expect(page.locator(".hm .pn").first()).toBeVisible();
  await expect(lists).toHaveCount(0);
  await page.clock.setFixedTime(new Date(2026, 9, 15, 13, 20));
  await page.reload();
  await expect(lists).toHaveCount(1);
});

for (const [name, size] of [["a computer", { width: 1440, height: 900 }], ["a phone", { width: 390, height: 844 }]] as const)
  test(`every section opens on ${name}`, async ({ page }) => {
    test.setTimeout(120_000);
    const errors = errorsOf(page);
    await page.setViewportSize(size);
    await stubHome(page);
    for (const [path, title] of [["/", "40 minutes free"], ["/home/calendar", "Oct"], ["/home/todos", "To do"], ["/home/lists", "Lists"], ["/home/habits", "Habits"], ["/home/goals", "Goals"], ["/home/trips", "Trips"], ["/home/papers", "Papers"]] as const) {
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

test("a phone opens on one line of the day, and nothing in it overlaps, however long, badly heard or empty", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const line = page.getByRole("region", { name: "Your day" });
  /** The words on the page that print over other words, and any past the screen's edge. */
  const clashes = () =>
    page.locator(".pg").evaluate((root) => {
      const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), boxes: Array<{ t: string; r: DOMRect }> = [], out: string[] = [];
      while (walk.nextNode()) {
        const n = walk.currentNode, el = n.parentElement!;
        if (!n.textContent?.trim() || el.closest(".pw, .hr1, .lst, svg")) continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        // What a clamped title hides is not on screen.
        const b = el.getBoundingClientRect(), r = range.getBoundingClientRect();
        const top = Math.max(b.top, r.top), bottom = Math.min(b.bottom, r.bottom);
        boxes.push({ t: n.textContent.trim().slice(0, 40), r: new DOMRect(r.left, top, r.width, bottom - top) });
      }
      boxes.forEach((a, i) => {
        if (a.r.right > innerWidth + 1) out.push(`off the edge: ${a.t}`);
        for (const b of boxes.slice(i + 1)) if (Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left) > 2 && Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top) > 5) out.push(`${a.t} / ${b.t}`);
      });
      return out;
    });

  await stubHome(page, { rough: true });
  await page.goto(BASE + "/");
  await expect(line.getByRole("button", { name: "Done: Move the pasta with mushrooms for instead" })).toBeVisible();
  await expect(line).toContainText("Then Laundry, new lamp, pack");
  await expect(line).not.toContainText("Stupid");
  expect(await clashes()).toEqual([]);
  // Every to-do on the line is on the first screen, above the bar: they come before anything else.
  const last = (await line.locator(".td1").last().boundingBox())!;
  expect(last.y + last.height).toBeLessThan(844 - 60);
  // All he said is one tap away.
  await line.getByRole("button", { name: /^Send me two or three/ }).click();
  await expect(line).toContainText("even though it says ready");
  expect(await clashes()).toEqual([]);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/home-phone.png` });

  await page.unrouteAll();
  await stubHome(page, { empty: true });
  await page.goto(BASE + "/");
  await expect(line).toContainText("Nothing waiting on you");
  await expect(line).toContainText("Nothing booked this week");
  await expect(page.getByPlaceholder("Add a to-do")).toHaveCount(0);
  expect(await clashes()).toEqual([]);
  await page.getByRole("button", { name: "Quick add" }).click();
  await expect(page.getByRole("dialog", { name: "Quick add" })).toBeVisible();
});

test("on a phone a badly heard to-do opens in its own row and can be put right, and an event opens at the thumb", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const stub = await stubHome(page, { rough: true });
  await page.goto(`${BASE}/home/todos`);
  const row = page.getByRole("button", { name: /^Move the pasta/ });
  await expect(page.getByLabel("What it says")).toHaveCount(0);
  await row.click();
  const words = page.getByLabel("What it says");
  await expect(words).toHaveValue(/^Stupid can you move the pasta/);
  await words.fill("Move the pasta to Friday");
  await words.press("Enter");
  await expect.poll(() => stub.todos.some((t) => t.text === "Move the pasta to Friday")).toBe(true);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => stub.todos.some((t) => t.text.startsWith("Stupid can you move the pasta"))).toBe(true);

  await page.goto(`${BASE}/home/calendar`);
  await page.locator(".hm .wk .ev").first().click();
  const sheet = page.locator(".hm .evs");
  await expect(sheet).toBeInViewport({ ratio: 1 });
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(sheet).toHaveCount(0);
  // Nothing on any page is wider than the phone.
  for (const path of ["/", "/home/calendar", "/home/todos", "/home/lists"]) {
    await page.goto(BASE + path);
    await expect(page.locator(".hm h1").first()).toBeVisible();
    expect(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".hm .pg button")].filter((b) => b.offsetParent && !b.closest(".fls, .hr1, .seg, .lst, .qk-row") && b.getBoundingClientRect().right > innerWidth + 1).map((b) => b.className))).toEqual([]);
  }
});

test("on a computer a pickup is one plan with its drive, a parcel shows who brought it, and what he types lands on the day", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await stubHome(page, { pickup: true, parcel: true, now: new Date(2026, 9, 14, 15, 58), sky: { snow: 0.4, words: "Snow", temp: 29 } });
  await page.goto(BASE);
  const now = page.getByRole("region", { name: "Now", exact: true }), hours = page.locator(".hm-hrs");
  await expect(now.locator("h1")).toHaveText("Leave at 8:36");
  await expect(now).toContainText("Pick up Alex at Lakeside at 9:30");
  await expect(now).toContainText("29°");
  await expect(now.getByRole("link", { name: "Directions to Lakeside" })).toHaveAttribute("href", /destination=Lakeside|daddr=Lakeside/);
  await expect(hours).toContainText("9:30 PM, leave by 8:36");
  await expect(hours).not.toContainText("Drive back");
  await expect(page.getByRole("button", { name: "Packages" })).toContainText("In locker 14Free until Saturday");
  await expect(page.getByRole("img", { name: "USPS" })).toBeVisible();
  await page.getByLabel("Add anything").fill("Lunch with Sam tomorrow 1pm");
  await page.getByLabel("Add anything").press("Enter");
  await hours.getByRole("button", { name: "Tomorrow", exact: true }).click();
  await expect(hours).toContainText("Lunch with Sam");
  // The box he types in is on the first screen.
  const y = (await page.getByLabel("Add anything").boundingBox())!;
  expect(y.y + y.height).toBeLessThan(900);
});

test("in a narrow window a pickup reads as one plan: when to leave, the to-dos due together, and nothing drawn over anything", async ({ page }) => {
  await page.setViewportSize({ width: 1040, height: 950 });
  const stub = await stubHome(page, { pickup: true, now: new Date(2026, 9, 14, 15, 58) });
  await page.goto(BASE);
  await expect(page.locator(".hm h1")).toHaveText("Leave at 8:36");
  await expect(page.locator(".hm-ev")).toHaveCount(2);
  await expect(page.getByRole("region", { name: "To do" }).getByRole("button", { name: /^Done: / })).toHaveCount(4);
  const over = (sel: string) =>
    page.locator(sel).evaluateAll((els) => {
      const r = els.map((e) => e.getBoundingClientRect());
      return r.flatMap((a, i) => r.slice(i + 1).filter((b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1)).length;
    });
  expect(await over(".hm-ev, .hm-head, .hm-arnd, .hm-days")).toBe(0);
  // Butter asked for by two dishes is one line, and one tick gets both.
  await page.getByRole("button", { name: "Done: Butter (8 tbsp)" }).click();
  await expect(page.getByRole("button", { name: "Done: Garlic (3 heads)" })).toBeVisible();
  await expect.poll(() => stub.ticked).toEqual(["g5", "g7"]);
});

test("on a phone, a pickup soon to leave for is first, with his to-dos under it above the bar", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 760 });
  await stubHome(page, { pickup: true, now: new Date(2026, 9, 14, 19, 23) });
  await page.goto(BASE);
  const line = page.getByRole("region", { name: "Your day" });
  await expect(line.locator("h1")).toHaveText("Leave at 8:36");
  await expect(line.locator(".hm-ev.nx")).toContainText("Pick up Alex at Lakeside");
  await expect(line.getByRole("link", { name: "Directions to Lakeside" })).toHaveAttribute("href", /destination=Lakeside|daddr=Lakeside/);
  await expect(line.locator(".td1")).toHaveCount(4);
  const y = async (sel: string) => (await page.locator(sel).first().boundingBox())!;
  expect((await y(".hm-ev.nx")).y).toBeLessThan((await y(".hm-th .td1")).y);
  const third = (await line.locator(".td1").nth(2).boundingBox())!;
  expect(third.y + third.height).toBeLessThanOrEqual((await y(".ph-bar")).y);
});

test("a to-do is carried onto the day on a computer, and swiped away on a phone", async ({ page, browser }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const stub = await stubHome(page);
  await page.goto(BASE);
  const words = page.getByRole("button", { name: /^Send the photos/ }).first();
  const from = (await words.boundingBox())!, day = page.locator(".hm-cs"), to = (await day.boundingBox())!;
  await page.mouse.move(from.x + 40, from.y + 10);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width * 0.62, to.y + to.height * 0.5, { steps: 8 });
  await expect(day).toHaveClass(/ov/);
  await page.mouse.up();
  await expect(day.locator(".hm-ev", { hasText: "Send the photos" })).toBeVisible();
  // A tap on its words opens it; only the ring finishes it.
  await page.getByRole("button", { name: /^Call the vet/ }).first().click();
  await expect(page.getByLabel("What it says")).toHaveValue("Call the vet");
  expect(stub.todos.find((t) => t.text === "Call the vet")?.done).toBeFalsy();

  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const kept = await stubHome(phone);
  await phone.goto(BASE);
  const cdp = await phone.context().newCDPSession(phone);
  const draw = async (name: string, dx: number) => {
    const r = (await phone.locator(".hm-th .td1 > div", { hasText: name }).boundingBox())!, x = r.x + r.width / 2, y = r.y + r.height / 2;
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (let i = 1; i <= 8; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + (dx * i) / 8, y }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  await draw("Call the vet", 90);
  await phone.waitForTimeout(600);
  expect(kept.todos.find((t) => t.text === "Call the vet")?.done).toBeFalsy();
  await draw("Call the vet", 140);
  await expect.poll(() => !!kept.todos.find((t) => t.text === "Call the vet")?.done).toBe(true);
  // Finished by a slip: it stays in sight, and one tap brings it back.
  await phone.getByRole("button", { name: "Not done yet: Call the vet" }).click();
  await expect.poll(() => !!kept.todos.find((t) => t.text === "Call the vet")?.done).toBe(false);
  await expect(phone.locator(".hm-th .td1", { hasText: "Call the vet" })).toBeVisible();
  await draw("Send the photos", -140);
  await expect.poll(() => !!kept.todos.find((t) => t.text === "Send the photos")?.due).toBe(true);
  await phone.getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => !!kept.todos.find((t) => t.text === "Send the photos")?.due).toBe(false);
  await phone.close();
});

/**
 * A room's styles stay loaded after he leaves it, or once it warms up. On Dec 23, 2026 a new Studio rule for its own
 * `.gl` blew Home's panels up over the whole phone, and no test saw it. So: with every stylesheet of the Desk loaded at
 * once, no rule written for another room may reach anything of Home's.
 */
test("no other room's styles reach Home, with all of them loaded", async ({ page }) => {
  test.setTimeout(120_000);
  const sheets = readdirSync(fileURLToPath(new URL("../../apps/world/dist/assets", import.meta.url))).filter((f) => f.endsWith(".css"));
  expect(sheets.length).toBeGreaterThan(5);
  const found = new Set<string>();
  for (const [width, height] of [[1440, 900], [390, 844]] as const) {
    await page.setViewportSize({ width, height });
    await stubHome(page);
    for (const path of ["/", "/home/calendar", "/home/todos", "/home/lists", "/home/habits", "/home/goals", "/home/trips", "/home/papers"]) {
      await page.goto(BASE + path);
      await expect(page.locator(".hm h1").first()).toBeVisible();
      if (path === "/") await page.getByRole("button", { name: /^More/ }).click();
      await page.evaluate((all) => Promise.all(all.map((f) => new Promise<void>((done) => {
        const l = Object.assign(document.createElement("link"), { rel: "stylesheet", href: `/assets/${f}`, onload: () => done(), onerror: () => done() });
        document.head.append(l);
      }))), sheets);
      const hits = await page.evaluate(() => {
        const out = new Set<string>(), els = [...document.querySelectorAll(".hm, .hm *")];
        const walk = (rules: CSSRuleList) => {
          for (const r of rules) {
            if (r instanceof CSSStyleRule) {
              for (const one of r.selectorText.split(/,(?![^(]*\))/).map((x) => x.trim())) {
                const last = one.replace(/::[\w-]+(\([^)]*\))?/g, "").split(/[\s>+~]+(?![^(]*\))/).at(-1)!;
                // The Desk's own shared pieces, and Home's: everything else is a room's.
                if (!/\.[a-z]/i.test(last) || /\.(hm|wv-|desk|ph-|qk-|ink|pv|signin)/.test(one)) if (!/^\.desk \.(?!wv-|desk|ph-|qk-|ink)/.test(one) || /\.hm/.test(one)) continue;
                try {
                  const plain = one.replace(/::[\w-]+(\([^)]*\))?/g, "") || "*";
                  const el = els.find((e) => e.matches(plain));
                  if (el) out.add(`${one} on <${el.tagName.toLowerCase()} class="${el.getAttribute("class")}">`);
                } catch {
                  /* a selector this browser can't ask about */
                }
              }
            }
            const inner = (r as CSSGroupingRule).cssRules;
            if (inner?.length && !(r instanceof CSSStyleRule)) walk(inner);
          }
        };
        for (const s of document.styleSheets) walk(s.cssRules);
        return [...out];
      });
      hits.forEach((h) => found.add(h));
    }
  }
  expect([...found].sort()).toEqual([]);
});

const today = "day:2026-10-14";
type Marked = { m?: Record<string, { u: number; t: number; n?: string; w?: string } | null> };
for (const [name, size] of [["a computer", { width: 1440, height: 900 }], ["a phone", { width: 390, height: 844 }]] as const)
  test(`the line is pulled up or down on ${name}, with a word, and undone`, async ({ page }) => {
    const errors = errorsOf(page);
    await page.setViewportSize(size);
    const stub = await stubHome(page);
    const marks = () => Object.values((stub.saved[today] as Marked | undefined)?.m ?? {}).filter((x) => x !== null);
    await page.goto(`${BASE}/`);
    await expect(page.getByRole("region", { name: "Schedule" })).toContainText("Dinner with Alex");
    const now = page.getByRole("slider", { name: "Right now" });
    await expect(now).toHaveAttribute("aria-valuetext", "Level");
    const pull = async (grip: typeof now, dy: number) => {
      const b = (await grip.boundingBox())!, x = b.x + b.width / 2, y = b.y + b.height / 2;
      expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(44);
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y + dy / 2, { steps: 3 });
      await page.mouse.move(x, y + dy, { steps: 3 });
      await page.mouse.up();
    };
    // Barely moved is level still, and nothing is kept.
    await pull(now, -7);
    await expect(now).toHaveAttribute("aria-valuetext", "Level");
    await pull(now, -80);
    const how = page.getByRole("dialog", { name: "How it was" });
    await expect(how.getByRole("button", { name: "Gave" })).toHaveAttribute("aria-pressed", "true");
    await expect(how.getByRole("button", { name: "Tense" })).toHaveCount(0);
    await expect(page.getByRole("status")).toContainText("Gave you something");
    await how.getByRole("button", { name: "Fun" }).click();
    await expect(how).toHaveCount(0);
    await expect.poll(marks).toMatchObject([{ u: 1, w: "Fun" }]);
    expect(await sideways(page)).toBeLessThanOrEqual(0);

    // The other way on the same place: the word no longer fits, and goes.
    const made = page.getByRole("slider", { name: "1:20 PM" });
    await expect(made).toHaveAttribute("aria-valuetext", "Gave, fun");
    await pull(made, size.width < 600 ? 80 : 120);
    await expect(made).toHaveAttribute("aria-valuetext", "Took");
    await page.getByRole("status").getByRole("button", { name: "Undo" }).click();
    await expect(made).toHaveAttribute("aria-valuetext", "Gave, fun");
    await page.keyboard.press("Escape");
    await expect(how).toHaveCount(0);

    // A tap does it too, and takes it off.
    await made.click();
    await how.getByRole("button", { name: "Take off" }).click();
    await expect.poll(marks).toEqual([]);
    await expect(now).toHaveAttribute("aria-valuetext", "Level");

    // By keyboard alone.
    await now.focus();
    await page.keyboard.press("ArrowDown");
    await expect(how.getByRole("button", { name: "Tired" })).toBeVisible();
    await expect.poll(marks).toMatchObject([{ u: -0.7 }]);
    expect(errors).toEqual([]);
  });

test("on a phone a mark can be given to something from earlier today", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const stub = await stubHome(page);
  await page.goto(`${BASE}/`);
  await expect(page.getByRole("region", { name: "Schedule" })).toContainText("Dinner with Alex");
  await page.getByRole("slider", { name: "Right now" }).click();
  const how = page.getByRole("dialog", { name: "How it was" });
  await how.getByRole("button", { name: "Busy", exact: true }).click();
  await how.getByRole("button", { name: "Took" }).click();
  await expect.poll(() => Object.values((stub.saved[today] as Marked | undefined)?.m ?? {}).filter((x) => x !== null)).toMatchObject([{ u: -0.7, t: 9, n: "Busy" }]);
});
