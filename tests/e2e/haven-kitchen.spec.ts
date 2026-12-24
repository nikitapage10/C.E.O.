import { expect, test, type Locator, type Page } from "@playwright/test";
import { execSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Server } from "node:http";
import { startDistServer } from "./dist-server.ts";
import { fakeMeals } from "../../api/_haven/meals.fixture.ts";
import { allComponents, applyEdit, readEdit, readMeals, shopLine, shoppingList, type MealEdit, type MealsFile } from "../../api/_haven/mealShape.ts";

/**
 * The kitchen (#1357) on the built site, with its endpoints stubbed in the browser: the made-up week as plates on the
 * table, dragging, the cook view changing as things run out, and the shopping going to DoorDash. The stub changes the
 * file with the same edits the server runs, so what's on the page is what would be stored. The page's clock says it's
 * Wednesday of the made-up week. E2E_SHOTS=<dir> also saves pictures.
 */

const PORT = Number(process.env.E2E_KITCHEN_PORT ?? 5196);
const SHOTS = process.env.E2E_SHOTS ?? "";
const BASE = `http://localhost:${PORT}`;
let server: Server;

test.beforeAll(async () => {
  const dist = fileURLToPath(new URL("../../apps/world/dist/index.html", import.meta.url));
  if (!existsSync(dist)) execSync("npm run build", { cwd: fileURLToPath(new URL("../..", import.meta.url)), stdio: "ignore" });
  server = await startDistServer(PORT);
});
test.afterAll(() => new Promise<void>((done) => server.close(() => done())));

const shoot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/kitchen-1357-${name}.png` });
};

/** The made-up week, with one dish the kitchen can act out on Wednesday (its name and steps are the site's own). */
function week(): MealsFile {
  const raw = JSON.parse(JSON.stringify(fakeMeals()));
  const i = (item: string, qty: number, unit: string) => ({ item, qty, unit });
  raw.catalog.push({ ...raw.catalog[0], id: "gochujang-beef", name: "Gochujang beef bowls", photo: null, minutes: 25, parts: [{ role: "protein", option: "ground-beef", alts: [] }], ingredients: [i("Jasmine rice", 0.5, "cup"), i("Kimchi", 0.5, "cup"), i("Garlic", 3, "clove"), i("Eggs", 1, "each"), i("Gochujang", 1.5, "tbsp")] });
  const got = applyEdit(readMeals(raw)!, { op: "table", put: [{ day: "wed", course: "dinner", meal: "gochujang-beef" }] }, 0);
  if (!got.ok) throw new Error(got.error);
  return got.file;
}

async function open(page: Page, path = "/haven/kitchen") {
  const now = new Date("2026-11-11T12:00:00").getTime();
  await page.clock.setFixedTime(now);
  const store = { file: week(), items: [{ id: "k0", name: "Dish soap", addedAt: new Date(now).toISOString(), source: "phone", done: false }], edits: [] as MealEdit[], actions: [] as string[], ticked: [] as string[] };
  await page.route("https://api.github.com/**", (r) => r.fulfill({ json: [] }));
  await page.route(`${BASE}/api/foundry-feed`, (r) => r.fulfill({ json: { issues: [], runs: { workflow_runs: [] }, e2e: { workflow_runs: [] }, pulls: [], commits: [] } }));
  await page.route(`${BASE}/api/desk-auth`, (r) => r.fulfill({ json: { ready: true, signedIn: true, until: now + 30 * 60_000, hardUntil: now + 8 * 3_600_000, device: "Test device", devices: [] } }));
  await page.route(`${BASE}/api/haven-plan`, (r) => r.fulfill({ json: { plan: null } }));
  await page.route(/\/api\/haven\/devices(\?.*)?$/, (r) => r.fulfill({ json: { vendors: {}, devices: [] } }));
  await page.route(/\/api\/haven(\?.*)?$/, (r) => {
    if (r.request().method() === "POST") {
      const body = r.request().postDataJSON() as { action: string; id: string; done: boolean; text?: string };
      if (body.action === "list-add") {
        const added = body.text!.split(/\s*,\s*/);
        added.forEach((name) => store.items.push({ id: `a${store.items.length}`, name, addedAt: new Date(now).toISOString(), source: "desk", done: false }));
        return r.fulfill({ json: { ok: true, added, already: [], items: store.items } });
      }
      if (body.action === "tick") {
        store.ticked.push(store.items.find((i) => i.id === body.id)!.name);
        store.items = store.items.map((i) => (i.id === body.id ? { ...i, done: body.done } : i));
      }
      return r.fulfill({ json: { ok: true } });
    }
    const view = new URL(r.request().url()).searchParams.get("view");
    return r.fulfill({ json: view === "list" ? { items: store.items } : { kitchen: { open: 1, done: 0 }, todos: 0, ready: true } });
  });
  await page.route(`${BASE}/api/haven-meals`, (r) => {
    const answer = (more = {}) => r.fulfill({ json: { ok: true, meals: store.file, components: allComponents(store.file), ...more } });
    if (r.request().method() !== "POST") return answer();
    const body = r.request().postDataJSON() as { action: string; edit?: unknown };
    store.actions.push(body.action);
    const edit = body.action === "confirm" ? ({ op: "confirm" } as const) : readEdit(body.edit);
    const got = edit ? applyEdit(store.file, edit, now) : null;
    if (!got?.ok) return r.fulfill({ status: 409, json: { error: got && !got.ok ? got.error : "bad-request" } });
    if (body.action === "edit") store.edits.push(edit!);
    else for (const l of shoppingList(got.file, 2)) store.items.push({ id: `m${store.items.length}`, name: shopLine(l), addedAt: new Date(now).toISOString(), source: "meals", done: false });
    store.file = got.file;
    return answer({ changes: got.changes });
  });
  await page.goto(BASE + path);
  await expect(page.getByRole("dialog", { name: "Kitchen" })).toBeVisible();
  return store;
}

const place = (page: Page, day: string, course = "dinner") => page.getByRole("button", { name: new RegExp(`^${day} ${course}:`) });

/** Picks a plate up and puts it down, the way a hand does. */
async function drag(page: Page, from: Locator, to: { x: number; y: number }) {
  const a = (await from.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2 - 30, { steps: 3 });
  await expect(page.locator(".kt-ghost")).toHaveCount(1);
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.waitForTimeout(250);
  await page.mouse.up();
}
const middle = async (l: Locator) => {
  const b = (await l.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

test("the week is a table: a dish drags up from the rack, two plates trade places, one drags off, and Undo brings it back", async ({ page }) => {
  const store = await open(page);
  await expect(page.getByText("Today", { exact: true })).toBeVisible();
  await expect(place(page, "Wednesday")).toHaveAttribute("aria-label", "Wednesday dinner: Gochujang beef bowls");
  await shoot(page, "week");
  // Never a second menu under the Desk's own: the page has no nav, tabs or tablist of its own.
  await expect(page.locator(".kt-page nav, .kt-page [role=tablist]")).toHaveCount(0);

  const dish = page.locator(".rack .ri.sel, .rack .ri").nth(5);
  const name = (await dish.getAttribute("aria-label"))!;
  await drag(page, dish, await middle(place(page, "Thursday")));
  await expect(place(page, "Thursday")).toHaveAttribute("aria-label", `Thursday dinner: ${name}`);

  await drag(page, place(page, "Thursday"), await middle(place(page, "Wednesday")));
  await expect(place(page, "Wednesday")).toHaveAttribute("aria-label", `Wednesday dinner: ${name}`);
  await expect(place(page, "Thursday")).toHaveAttribute("aria-label", "Thursday dinner: Gochujang beef bowls");

  await drag(page, place(page, "Thursday"), { x: 200, y: 640 });
  await expect(place(page, "Thursday")).toHaveAttribute("aria-label", "Thursday dinner: empty");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(place(page, "Thursday")).toHaveAttribute("aria-label", "Thursday dinner: Gochujang beef bowls");
  await expect.poll(() => store.edits.map((e) => e.op)).toEqual(["table", "move", "night", "undo"]);

  // A day that's over takes nothing.
  await drag(page, dish, await middle(place(page, "Monday")));
  await expect(place(page, "Monday")).toHaveAttribute("aria-label", "Monday dinner: beef bowl");
});

test("tapping works too: a dish then a day, and a day's own options", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Options for Friday" }).click();
  await page.getByRole("menuitem", { name: "Clear it" }).click();
  await expect(place(page, "Friday")).toHaveAttribute("aria-label", "Friday dinner: empty");
  await page.locator(".rack .ri").nth(5).click();
  await expect(page.getByText("Now tap a day")).toBeVisible();
  const name = (await page.locator(".rack .ri.sel").getAttribute("aria-label"))!;
  await place(page, "Friday").click();
  await expect(place(page, "Friday")).toHaveAttribute("aria-label", `Friday dinner: ${name}`);
  await page.getByRole("button", { name: "Options for Saturday" }).click();
  await page.getByRole("menuitem", { name: "Order in on DoorDash" }).click();
  await expect(place(page, "Saturday")).toHaveAttribute("aria-label", "Saturday dinner: DoorDash");
});

test("cooking bends: portions, a thing that ran out and a swap change the steps as he goes, and no line goes without its number", async ({ page }) => {
  const store = await open(page);
  await place(page, "Wednesday").first().click();
  const cook = page.getByRole("dialog", { name: "Cooking Gochujang beef bowls" });
  await expect(cook.getByRole("heading", { name: "Gochujang beef bowls" })).toBeVisible();
  // Thursday's lunch is this dinner's leftovers, so it's already cooked for two.
  await cook.getByRole("button", { name: "One more" }).click();
  await cook.getByRole("button", { name: "Start cooking" }).click();
  await expect(cook.getByRole("heading", { name: "Rice" })).toBeVisible();
  await expect(cook.getByRole("button", { name: /1½ cups of jasmine rice/ })).toBeVisible();
  // Four lines, and the numbers on the pictures are 1, 2, 3 and 4.
  const lines = cook.locator(".do li");
  const n = await lines.count();
  await expect.poll(async () => (await cook.locator(".tags b").allTextContents()).join(", "), { timeout: 60_000 }).toBe([...Array(n)].map((_, i) => i + 1).join(", "));
  await shoot(page, "rice");

  await cook.getByRole("textbox", { name: "Tell Skippy what changed" }).fill("we're out of kimchi");
  await cook.getByRole("button", { name: "Tell" }).click();
  await expect(page.getByText("Done: no kimchi")).toBeVisible();
  await cook.getByRole("button", { name: /jasmine rice/ }).click();
  await cook.getByRole("dialog", { name: "Change Jasmine rice" }).getByRole("button", { name: /^Noodles/ }).click();
  await expect(cook.getByRole("button", { name: /jasmine rice/ })).toHaveCount(0);
  await expect(cook.getByRole("button", { name: /noodles/ }).first()).toBeVisible();

  await cook.getByRole("button", { name: /timer/ }).first().click();
  await expect(cook.getByRole("button", { name: "Stop" })).toBeVisible();
  while (await cook.getByRole("button", { name: /^(Next|It's on the table)/ }).count()) await cook.getByRole("button", { name: /^(Next|It's on the table)/ }).click();
  await expect(cook.getByRole("heading", { name: "Eat." })).toBeVisible();
  await cook.getByRole("button", { name: "Keep it", exact: true }).click();
  await cook.getByRole("button", { name: "Done", exact: true }).click();
  await expect(cook).toHaveCount(0);
  const mine = () => store.file.catalog.find((m) => m.id === "gochujang-beef")!.mine;
  await expect.poll(() => mine()?.sub?.kimchi).toBeNull();
  expect(store.file.week!.slots[2]!.custom.n).toBe(3);
});

test("shopping is the rest of the week less what's in the house, and the whole list goes to DoorDash", async ({ page }) => {
  const store = await open(page, "/haven/kitchen/shopping");
  await page.route(/\/api\/haven\/doordash.*/, (r) => r.fulfill({ status: 503, json: { error: "not-set-up" } }));
  const shop = page.getByRole("region", { name: "Shopping" });
  await expect(shop.getByText("Dish soap")).toBeVisible();
  const kimchi = shop.getByRole("button", { name: /^Got Kimchi/ });
  await kimchi.click();
  await expect(kimchi).toHaveCount(0);
  await expect.poll(() => store.file.stock?.kimchi).toBe(2);
  await shop.getByRole("button", { name: "Kimchi: plenty" }).click();
  await expect(kimchi).toContainText("running low");
  await shop.getByRole("button", { name: "Got Dish soap" }).click();
  await expect.poll(() => store.ticked).toEqual(["Dish soap"]);
  await shoot(page, "shopping");
  await shop.getByRole("button", { name: "Order it on DoorDash" }).click();
  await expect(page.getByRole("dialog", { name: "DoorDash" })).toBeVisible();
  expect(store.actions).toContain("confirm");
  expect(store.items.filter((i) => i.source === "meals").length).toBeGreaterThan(5);
  await page.keyboard.press("Escape");
  await shop.getByRole("button", { name: "Shop at King Soopers instead" }).click();
  await expect(page.getByRole("dialog", { name: "King Soopers" }).getByRole("tablist", { name: "Shopping" })).toBeVisible();
});

test("what Skippy changes shows on the table at once (#698)", async ({ page }) => {
  const store = await open(page);
  await page.route(`${BASE}/api/skippy`, (r) => {
    if (r.request().method() !== "POST") return r.fulfill({ json: { ready: true } });
    const got = applyEdit(store.file, { op: "swap", day: "thu", meal: "kofta" }, Date.now());
    if (got.ok) store.file = got.file;
    return r.fulfill({ json: { reply: "Kofta on Thursday.", actions: [], did: [got.ok ? got.changes[0] : ""], wrote: ["meals_swap"], spend: { usd: 1, cap: 60, warn: 50 } } });
  });
  await page.evaluate(() => (document.querySelector(".desk__skippy") as HTMLElement | null)?.click());
  const chat = page.getByRole("dialog", { name: "Skippy, the Magnificent" });
  await chat.getByRole("textbox", { name: "Message to Skippy" }).fill("swap Thursday for kofta");
  await chat.getByRole("textbox", { name: "Message to Skippy" }).press("Enter");
  await expect(place(page, "Thursday")).toHaveAttribute("aria-label", "Thursday dinner: kofta");
});

test("a week ahead is its own empty table, and the counter's tablet opens on tonight", async ({ page }) => {
  const store = await open(page);
  await page.getByRole("button", { name: "The week after" }).click();
  await expect(page.getByText("Next week")).toBeVisible();
  await expect(place(page, "Monday")).toHaveAttribute("aria-label", "Monday dinner: empty");
  await page.getByRole("button", { name: "Fill my week" }).click();
  await expect(place(page, "Monday")).not.toHaveAttribute("aria-label", "Monday dinner: empty");
  await expect.poll(() => store.file.ahead).toHaveLength(1);
  await expect(page.getByText(/meals? added/)).toBeVisible();

  await page.goto(`${BASE}/haven/kitchen/screen`);
  await expect(page.getByRole("heading", { name: "Gochujang beef bowls" })).toBeVisible();
  await expect(page.getByText(/^Start at 6:30 to eat at 7/)).toBeVisible();
  await shoot(page, "screen");
  await page.getByRole("button", { name: "Start cooking" }).click();
  await expect(page.getByRole("dialog", { name: "Cooking Gochujang beef bowls" })).toBeVisible();
});

test("nothing on the week is cut off on a laptop, however short the window", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Fill my week" }).click();
  for (const [width, height] of [[1713, 871], [1440, 700], [1280, 600]] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(500);
    const cut = await page.evaluate(() => {
      const bad: string[] = [];
      const inside = (what: string, box: string) => {
        const b = document.querySelector(box)!.getBoundingClientRect();
        for (const e of document.querySelectorAll<HTMLElement>(what)) {
          const r = e.getBoundingClientRect();
          if (r.height && (r.top < b.top - 6 || r.bottom > b.bottom + 1)) bad.push(`${what} ${Math.round(r.top - b.top)} ${Math.round(r.bottom - b.bottom)}`);
        }
      };
      inside(".table .slot, .table .gold, .table .nm", ".table");
      inside(".rack .pl", ".rack");
      inside(".held", ".kt-page");
      // Safari drew the plates several times too tall from `aspect-ratio`, so their height is always written out.
      for (const e of document.querySelectorAll<HTMLElement>(".rack .pl")) if (e.offsetWidth !== e.offsetHeight) bad.push("a plate isn't round");
      return bad;
    });
    expect(cut, `${width} by ${height}`).toEqual([]);
  }
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test("nothing runs off the side", async ({ page }) => {
    await open(page);
    for (const at of ["/haven/kitchen", "/haven/kitchen/shopping", "/haven/kitchen/screen"]) {
      await page.goto(BASE + at);
      await expect(page.locator(".kt").first()).toBeVisible();
      await page.waitForTimeout(400);
      const over = await page.evaluate(() => [...document.querySelectorAll(".kt h1, .kt h2, .kt .gold, .kt .dd, .kt .ways button, .kt .it, .kt .din")].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && (b.left < -1 || b.right > innerWidth + 1); }).map((e) => e.className || e.tagName));
      expect(over, at).toEqual([]);
      await shoot(page, `phone${at.replace(/\//g, "-")}`);
    }
  });

  const wide = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth);

  test("tonight comes first: pick a dish, cook it by swiping, and come back to the same step", async ({ page }) => {
    const store = await open(page);
    // His day's options and every dish are a tap away, in a sheet.
    await page.getByRole("button", { name: "Change tonight" }).tap();
    const sheet = page.getByRole("dialog", { name: "Today's dinner" });
    await sheet.getByRole("button", { name: "Choose another dish" }).tap();
    await shoot(page, "phone-picker");
    await sheet.getByRole("button", { name: /^Gochujang beef bowls/ }).tap();
    await expect(sheet).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Tonight" }).getByRole("heading")).toHaveText("Gochujang beef bowls");

    await page.getByRole("button", { name: "Cook tonight" }).tap();
    const cook = page.getByRole("dialog", { name: "Cooking Gochujang beef bowls" });
    // Cook means cook: straight to the first step, with what's in it one step back.
    const at = cook.locator(".prog [aria-current=step]");
    await expect(at).toHaveAttribute("aria-label", "Step 1");
    // Next sits under the thumb, and everything about the step is on the screen.
    const next = cook.getByRole("button", { name: /^Next/ });
    expect((await next.boundingBox())!.height).toBeGreaterThanOrEqual(56);
    expect(await cook.locator(".scr").evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThan(21);
    expect(await wide(page)).toBe(390);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", x?: number) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: x === undefined ? [] : [{ x, y: 500 }] });
    await touch("touchStart", 310);
    for (const x of [270, 210, 150, 100]) await touch("touchMove", x);
    await touch("touchEnd");
    await expect(at).toHaveAttribute("aria-label", "Step 2");
    await shoot(page, "phone-step");

    // Everything that can change is behind Adjust, and it changes the plan.
    await cook.getByRole("button", { name: "Adjust" }).tap();
    const adjust = page.getByRole("dialog", { name: "Adjust" });
    await adjust.getByRole("button", { name: "One more" }).tap();
    await expect.poll(() => store.edits.length).toBeGreaterThan(0);
    await adjust.getByRole("button", { name: "Close" }).tap();
    await cook.getByRole("button", { name: "Close" }).tap();

    // He comes back later: still step 2.
    await page.reload();
    await page.getByRole("button", { name: "Carry on from step 2" }).tap();
    await expect(at).toHaveAttribute("aria-label", "Step 2");
    // The phone dropped the page with the pan on: the kitchen opens right on the step, not on the week.
    await page.goto(BASE + "/haven/kitchen");
    await expect(at).toHaveAttribute("aria-label", "Step 2");
  });

  test("a day's dish moves by touch: held and carried, or picked from the list of days", async ({ page }) => {
    const store = await open(page);
    const rows = page.locator(".kph-row");
    const thursday = place(page, "Thursday");
    const was = (await thursday.getAttribute("aria-label"))!.replace(/^.*?: /, "");
    await rows.nth(1).scrollIntoViewIfNeeded();
    const a = await middle(thursday);
    const b = await middle(rows.nth(1).locator(".kph-n"));
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [a] });
    await expect(page.locator(".kt-ghost")).toHaveCount(1);
    for (let k = 1; k <= 8; k++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: a.x + ((b.x - a.x) * k) / 8, y: a.y + ((b.y - a.y) * k) / 8 }] });
    await page.waitForTimeout(250);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    // Let go beside the plate, on its name: the whole row is the day.
    await expect(place(page, "Friday")).toHaveAttribute("aria-label", `Friday dinner: ${was}`);
    expect(store.edits.at(-1)!.op).toBe("move");

    await place(page, "Friday").tap();
    await page.getByRole("button", { name: "Move it to another day" }).tap();
    await page.getByRole("dialog", { name: /^Move/ }).getByRole("button", { name: /^Thursday dinner/ }).tap();
    await expect(thursday).toHaveAttribute("aria-label", `Thursday dinner: ${was}`);
  });

  test("hands-free: said out loud, it turns the step, starts the timer and asks Skippy, and lets the rest of the room talk", async ({ page }) => {
    // The browser's own speech recognition, played by the test.
    await page.addInitScript(() => {
      const w = window as unknown as Record<string, unknown>;
      class Rec {
        onresult?: (e: unknown) => void;
        onend?: () => void;
        words = "";
        start() {
          w.say = (t: string) => {
            this.words += ` ${t}`;
            this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: this.words }], { isFinal: false })] });
          };
        }
        stop() {
          this.onend?.();
        }
        abort() {
          this.onend?.();
        }
      }
      w.SpeechRecognition = w.webkitSpeechRecognition = Rec;
    });
    const asked: string[] = [];
    await page.route("**/api/skippy-room", (r) => {
      const body = r.request().postDataJSON() as { text?: string };
      if (body.text) asked.push(body.text);
      return r.fulfill({ json: { say: "Rinse it three times.", kind: "skippy" } });
    });
    const store = await open(page);
    await place(page, "Wednesday").first().tap();
    const cook = page.getByRole("dialog", { name: /^Cooking/ });
    await cook.getByRole("button", { name: "Start cooking" }).tap();
    await cook.getByRole("button", { name: "Hands-free" }).tap();
    const say = (t: string) => page.evaluate((x) => (window as unknown as { say: (t: string) => void }).say(x), t);
    const at = cook.locator(".prog [aria-current=step]");
    await page.waitForTimeout(200);
    await say("so what are you doing next weekend");
    await page.waitForTimeout(700);
    await expect(at).toHaveAttribute("aria-label", "Step 1");
    await say("start the timer");
    await expect(cook.locator(".tm")).toHaveCount(1);
    await say("next");
    await expect(at).toHaveAttribute("aria-label", "Step 2");
    await say("Skippy, how many times do I rinse the rice");
    await expect(cook.getByRole("status").filter({ hasText: "Rinse it three times." })).toBeVisible();
    expect(asked).toEqual(["how many times do i rinse the rice"]);
    const before = store.edits.length;
    await say("Skippy make it for 3");
    await expect.poll(() => store.edits.length).toBeGreaterThan(before);
    expect(asked).toHaveLength(1);
    // The timer outlives the page.
    await cook.getByRole("button", { name: "Close" }).tap();
    await page.reload();
    await expect(page.locator(".kph .tm")).toHaveCount(1);
  });

  test("after eating, one tap teaches the planner, and tonight stays what was eaten", async ({ page }) => {
    const store = await open(page);
    await page.getByRole("button", { name: "Cook tonight" }).tap();
    const cook = page.getByRole("dialog", { name: "Cooking Gochujang beef bowls" });
    await cook.locator(".prog button").last().tap();
    await cook.getByRole("button", { name: "It's on the table" }).tap();
    await cook.getByRole("button", { name: "Not for me" }).tap();
    await cook.getByRole("button", { name: "Done" }).tap();
    await expect.poll(() => store.file.catalog.find((m) => m.id === "gochujang-beef")!.passed).toBe(true);
    await expect(page.getByRole("region", { name: "Tonight" }).getByRole("heading")).toHaveText("Gochujang beef bowls");
    // Dinner is done, so the evening stops asking him to cook or shop for it.
    await expect(page.getByText("Cooked and eaten.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Cook it again" })).toBeVisible();
    await expect(page.getByText("Still to buy for tonight")).toHaveCount(0);
    // And back again from What you like.
    await page.getByRole("button", { name: "What you like" }).tap();
    await page.getByRole("dialog", { name: "What you like" }).getByRole("button", { name: /^Gochujang beef bowls/ }).tap();
    await expect.poll(() => store.file.catalog.find((m) => m.id === "gochujang-beef")!.passed).toBe(false);
  });

  test("a wet thumb: two taps turn one page, a step's timer starts once, and a stopped one can come back", async ({ page }) => {
    await open(page);
    await page.getByRole("button", { name: "Cook tonight" }).tap();
    const cook = page.getByRole("dialog", { name: "Cooking Gochujang beef bowls" });
    const at = cook.locator(".prog [aria-current=step]");
    await cook.getByRole("button", { name: /^Start rice timer/ }).tap();
    // The button is the countdown now, and another tap on it does nothing.
    const own = cook.getByRole("button", { name: "Rice timer is running" });
    await expect(own).toHaveText("15:00");
    await own.tap();
    await expect(cook.locator(".tm")).toHaveCount(1);
    await cook.getByRole("button", { name: "Stop", exact: true }).tap();
    await cook.getByRole("button", { name: "Keep it going" }).tap();
    await expect(own).toBeVisible();
    await cook.getByRole("button", { name: "Stop", exact: true }).tap();
    await expect(cook.locator(".tm")).toHaveCount(0, { timeout: 15_000 });
    await expect(at).toHaveAttribute("aria-label", "Step 1");
    await cook.locator(".go .gold").evaluate((b: HTMLElement) => {
      b.click();
      b.click();
    });
    await expect(at).toHaveAttribute("aria-label", "Step 2");
  });

  test("in the shop: a ticked thing keeps its place, comes back with a tap, and anything can be added", async ({ page }) => {
    const store = await open(page, "/haven/kitchen/shopping");
    const shop = page.getByRole("region", { name: "Shopping" });
    const rows = () => shop.locator(".it").evaluateAll((all) => all.map((e) => (e.getAttribute("aria-label") ?? "").replace(/^(Got|Put) /, "").replace(/ back$/, "").split(",")[0]!.replace(/ \(.*/, "")));
    const before = await rows();
    const kimchi = shop.getByRole("button", { name: /^Got Kimchi/ });
    await kimchi.scrollIntoViewIfNeeded();
    const y = (await kimchi.boundingBox())!.y;
    await kimchi.tap();
    const back = shop.getByRole("button", { name: "Put Kimchi back" });
    await expect(back).toBeVisible();
    expect(Math.abs((await back.boundingBox())!.y - y)).toBeLessThan(4);
    expect(await rows()).toHaveLength(before.length);
    await expect.poll(() => store.file.stock?.kimchi).toBe(2);
    await expect(shop.getByText("1 in the basket")).toBeVisible();
    await shoot(page, "phone-basket");
    // The phone drops the page between two aisles.
    await page.reload();
    await back.tap();
    await expect(kimchi).toBeVisible();
    await expect.poll(() => store.file.stock?.kimchi).toBeLessThan(2);

    await shop.getByRole("textbox", { name: "Add something to the list" }).fill("Paper towels, coffee");
    await shop.getByRole("button", { name: "Add", exact: true }).tap();
    await shop.getByRole("button", { name: "Got coffee" }).tap();
    await shop.getByRole("button", { name: "Put coffee back" }).tap();
    await expect.poll(() => store.items.find((i) => i.name === "coffee")?.done).toBe(false);
    await expect(shop.getByRole("textbox", { name: "Add something to the list" })).toHaveValue("");
  });

  test("ordering on DoorDash goes straight to the matched list, and a placed order ticks the list off by itself", async ({ page }) => {
    const store = await open(page, "/haven/kitchen/shopping");
    const sent: string[] = [];
    await page.route(/\/api\/haven\/doordash$/, (r) => r.fulfill({ json: { state: "live", expiresAt: null } }));
    await page.route(/\/api\/haven\/doordash\/order$/, (r) => {
      const body = r.request().postDataJSON() as { action: string; lines?: { for: string[] }[] };
      sent.push(body.action);
      const open = store.items.filter((i) => !i.done);
      const shop = { id: "777001", name: "Fresh Mart" };
      if (body.action === "grocery-home") return r.fulfill({ json: { ok: true, store: shop, open: open.length, cart: null } });
      if (body.action === "grocery-build") return r.fulfill({ json: { ok: true, store: shop, asked: [], missing: [], lines: open.map((i, n) => ({ id: `${500 + n}`, name: `Store ${i.name.replace(/ \(.*/, "")}, 16 oz`, forName: i.name.replace(/ \(.*/, ""), need: /\((.*)\)/.exec(i.name)?.[1] ?? null, qty: n % 4 === 3 ? 2 : 1, priceCents: 300, out: false, subs: [] })) } });
      if (body.action === "grocery-add") {
        expect(body.lines!.flatMap((l) => l.for)).toEqual(open.map((i) => i.name.replace(/ \(.*/, "")));
        return r.fulfill({ json: { ok: true, cart: { storeName: "Fresh Mart", lines: [] } } });
      }
      if (body.action === "preview") return r.fulfill({ json: { ok: true, preview: { id: "0123456789abcdef", until: "2030-01-01T00:00:00Z", storeName: "Fresh Mart", lines: [], breakdown: [], netCents: 4200, pickup: true, windows: [], capCents: 100_000 } } });
      if (body.action === "place") {
        store.items = store.items.map((i) => ({ ...i, done: true }));
        const stock = Object.fromEntries(shoppingList(store.file, 2).map((l) => [l.item.toLowerCase(), 2 as const]));
        store.file = { ...store.file, stock: { ...store.file.stock, ...stock } };
        return r.fulfill({ json: { ok: true, placement: { status: "placed", orderId: null, error: null, totalCents: 4200, ticked: open.length } } });
      }
      return r.fulfill({ json: { ok: true } });
    });
    await page.getByRole("button", { name: "Order it on DoorDash" }).click();
    const drawer = page.getByRole("dialog", { name: "DoorDash" });
    await expect(drawer.getByText("Store Dish soap, 16 oz")).toBeVisible();
    await expect(drawer.getByText("for Jasmine rice, 2 cups")).toBeVisible();
    await shoot(page, "phone-doordash");
    await drawer.getByRole("button", { name: /Add .*cart/i }).click();
    await drawer.getByRole("button", { name: "Place order, $42.00" }).click();
    await expect(drawer.getByText(/things it covers are ticked off your list/)).toBeVisible();
    await shoot(page, "phone-doordash-placed");
    expect(sent.filter((a) => a === "grocery-build")).toHaveLength(1);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("heading", { name: "Nothing to buy" })).toBeVisible();
  });
});
