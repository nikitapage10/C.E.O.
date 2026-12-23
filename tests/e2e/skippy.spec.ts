import { expect, test, type Page } from "@playwright/test";
import { execSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Server } from "node:http";
import { startDistServer } from "./dist-server.ts";

/**
 * Skippy on Today (#224): the built site, with a signed-in session, the Foundry feed and /api/skippy stubbed in the
 * browser. Tapping his portrait opens the chat; a message gets his reply and his buttons; an "open" button moves the
 * Desk without sending anything. Signed out, the box is off with a sign-in hint.
 */

const PORT = Number(process.env.E2E_SKIPPY_PORT ?? 5185);
const BASE = `http://localhost:${PORT}`;
/** Where to save the screenshots, when set. */
const SHOTS = process.env.E2E_SHOTS ?? "";
let server: Server;

test.beforeAll(async () => {
  const dist = fileURLToPath(new URL("../../apps/world/dist/index.html", import.meta.url));
  if (!existsSync(dist)) execSync("npm run build", { cwd: fileURLToPath(new URL("../..", import.meta.url)), stdio: "ignore" });
  server = await startDistServer(PORT);
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
});
test.afterAll(() => new Promise<void>((done) => server.close(() => done())));

const FEED = { issues: [], runs: { workflow_runs: [] }, e2e: { workflow_runs: [] }, pulls: [], commits: [] };
const REPLY = {
  reply: "Two things are building and Rivet has one question for you, monkey. Bask in my summary.",
  actions: [
    { kind: "open", label: "Open the Foundry", page: "foundry" },
    { kind: "idea", label: "File: podium in the Spire", text: "A podium in the Spire for the Executive's keynotes" },
    { kind: "merge", label: "Merge everything" },
  ],
};

async function stub(page: Page, signedIn: boolean): Promise<Record<string, unknown>[]> {
  const asked: Record<string, unknown>[] = [];
  await page.route("https://api.github.com/**", (r) => r.fulfill({ json: [] }));
  await page.route(`${BASE}/api/foundry-feed`, (r) => r.fulfill({ json: FEED }));
  await page.route(`${BASE}/api/foundry`, (r) => r.fulfill({ json: { buttons: true, direct: true, shape: true, images: false } }));
  await page.route(`${BASE}/api/desk-auth`, (r) =>
    r.fulfill({ json: signedIn ? { ready: true, signedIn: true, until: Date.now() + 30 * 60_000, hardUntil: Date.now() + 8 * 3_600_000, device: "Test device", devices: [] } : { ready: true, signedIn: false } }),
  );
  await page.route(`${BASE}/api/skippy`, async (r) => {
    if (r.request().method() !== "POST") return r.fulfill({ json: { ready: true } });
    asked.push(r.request().postDataJSON() as Record<string, unknown>);
    return r.fulfill({ json: REPLY });
  });
  return asked;
}

for (const width of [1280, 400]) {
  test(`Skippy answers on Today and routes with a tap (${width} wide)`, async ({ page }) => {
    await page.setViewportSize({ width, height: width > 600 ? 860 : 820 });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const asked = await stub(page, true);

    await page.goto(BASE + "/senate");
    await expect(page.locator(".today .desk__title")).toBeVisible();
    // Today's avatar went with the Confluence (#413); the bar's Ask Skippy opens the same dialogue on every page.
    await page.locator(".desk__skippy").click();
    const chat = page.getByRole("dialog", { name: "Skippy, the Magnificent" });
    await expect(chat).toBeVisible();

    const box = chat.getByRole("textbox", { name: "Message to Skippy" });
    await box.fill("What's going on?");
    await box.press("Enter");
    await expect(chat.getByText("Bask in my summary.")).toBeVisible();
    // The message goes with the page's own data for his quick take (#341), never with anything typed before,
    // plus the small screen-context facts (#1027): the room and tab he's on, never a screenshot unless asked.
    // The screen facts ride along once the page has registered them, so they're checked only when present.
    expect(asked).toEqual([expect.objectContaining({ message: "What's going on?", history: [], page: expect.stringMatching(/^Nikita is on the Desk's Senate page\./) })]);
    const sent = asked[0] ?? {};
    expect(Object.keys(sent).sort()).toEqual(sent.screen === undefined ? ["history", "message", "page"] : ["history", "message", "page", "screen"]);
    if (sent.screen !== undefined) expect(JSON.parse(String(sent.screen))).toMatchObject({ room: "today" });
    // The unknown "merge" button is dropped in the browser too.
    await expect(chat.getByRole("button", { name: "Merge everything" })).toHaveCount(0);
    await expect(chat.getByRole("button", { name: /File: podium/ })).toBeVisible();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/skippy-chat-${width}.png` });

    await chat.getByRole("button", { name: "Open the Foundry" }).click();
    await expect(page).toHaveURL(`${BASE}/foundry`);
    expect(asked).toHaveLength(1);
    expect(errors).toEqual([]);
  });
}

test("signed out, Skippy's box is off with a sign-in hint", async ({ page }) => {
  await stub(page, false);
  await page.goto(BASE + "/senate");
  await page.locator(".desk__skippy").click();
  const chat = page.getByRole("dialog", { name: "Skippy, the Magnificent" });
  const box = chat.getByRole("textbox", { name: "Message to Skippy" });
  await expect(box).toBeDisabled();
  await expect(box).toHaveAttribute("placeholder", /Sign in/);
  await expect(chat.getByRole("button", { name: "Sign in" })).toBeVisible();
});

test("the agent's chips, a call waiting for the tap, the month, and the memory panel (#646)", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await stub(page, true);
  // Made-up sample data only.
  await page.route(`${BASE}/api/skippy`, (r) =>
    r.request().method() !== "POST"
      ? r.fulfill({ json: { ready: true } })
      : r.fulfill({
          json: {
            reply: "Added basil to the Kitchen list. Want me to remember the other thing?",
            actions: [],
            looked: ["The Green's board"],
            did: ["Added 1 to the Kitchen list"],
            confirm: [{ id: "0123456789abcdef0123", label: "Remember it", summary: "Remember: likes a window seat" }],
            spend: { usd: 12.5, cap: 60, warn: 50 },
            show: { kind: "list", title: "Kitchen list", rows: [{ label: "Basil", value: "1 bunch" }, { label: "Oat milk", value: "" }], link: { label: "Open the Haven", url: "/haven" } },
          },
        }),
  );
  const acted: unknown[] = [];
  await page.route(`${BASE}/api/skippy-act`, (r) => {
    acted.push(r.request().postDataJSON());
    return r.fulfill({ json: { ok: true, text: "Kept.", did: "Remembered it" } });
  });
  const posted: unknown[] = [];
  await page.route(`${BASE}/api/skippy-memory`, (r) => {
    if (r.request().method() === "GET") return r.fulfill({ json: { core: "Short answers first.", facts: [{ id: "f0123456789ab", text: "Waters the plants on Sundays", topic: "home", source: "desk", at: "2026-11-01T00:00:00Z" }], pages: [], journal: 3 } });
    posted.push(r.request().postDataJSON());
    return r.fulfill({ json: { ok: true } });
  });
  await page.goto(BASE + "/senate");
  await page.locator(".desk__skippy").click();
  const chat = page.getByRole("dialog", { name: "Skippy, the Magnificent" });
  const box = chat.getByRole("textbox", { name: "Message to Skippy" });
  await box.fill("Add basil");
  await box.press("Enter");
  await expect(chat.getByRole("list", { name: "What Skippy looked at and did" })).toContainText("The Green's board");
  await expect(chat.getByText("$12.50")).toBeVisible();
  await expect(chat.getByRole("group", { name: "Kitchen list" }).getByRole("listitem")).toHaveText(["Basil1 bunch", "Oat milk"]);
  await expect(chat.getByRole("link", { name: "Open the Haven" })).toHaveAttribute("href", "/haven");
  // Nothing runs until the tap; the tap sends only the kept call's id.
  expect(acted).toEqual([]);
  await chat.getByRole("button", { name: "Remember it" }).click();
  await expect(chat.getByText("Remembered it")).toBeVisible();
  expect(acted).toEqual([{ confirm: "0123456789abcdef0123", yes: true }]);

  await chat.getByRole("button", { name: "What Skippy remembers" }).click();
  await expect(chat.getByText("Waters the plants on Sundays")).toBeVisible();
  await chat.getByRole("button", { name: "Forget this" }).click();
  await expect(chat.getByText("Waters the plants on Sundays")).toHaveCount(0);
  expect(posted).toEqual([{ action: "forget", id: "f0123456789ab" }]);

  // The card's link opens a room in place: no reload, so the chat (and a call) carries on.
  await page.evaluate(() => void ((window as { stayed?: boolean }).stayed = true));
  await chat.getByRole("link", { name: "Open the Haven" }).click();
  await expect(page).toHaveURL(/\/haven/);
  expect(await page.evaluate(() => (window as { stayed?: boolean }).stayed)).toBe(true);
  expect(errors).toEqual([]);
});

test("an answer draws its numbers: a line to run along, its words lit, and a moment that comes and goes", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await stub(page, true);
  // Made-up sample data only.
  await page.route(`${BASE}/api/skippy`, (r) =>
    r.request().method() !== "POST"
      ? r.fulfill({ json: { ready: true } })
      : r.fulfill({
          json: {
            reply: "Warmer every day, 58 by Thursday.",
            actions: [],
            stress: ["58 by Thursday"],
            moment: "cheers",
            show: { kind: "trend", title: "Highs this week", unit: "°F", rows: [["Mon", 41], ["Tue", 47], ["Wed", 52], ["Thu", 58]].map(([label, n]) => ({ label, value: "", amounts: [n] })) },
          },
        }),
  );
  await page.goto(BASE + "/");
  await page.locator(".desk__skippy").click();
  const chat = page.getByRole("dialog", { name: "Skippy, the Magnificent" });
  const box = chat.getByRole("textbox", { name: "Message to Skippy" });
  await box.fill("How's the week?");
  await box.press("Enter");
  await expect(page.locator('.mo[data-kind="cheers"]')).toBeAttached();
  await expect(chat.locator("strong")).toHaveText("58 by Thursday");
  const card = chat.getByRole("group", { name: "Highs this week" });
  await expect(card.locator(".skp-show__read")).toContainText("Thu58°F");
  // The arrow keys and the pointer both move along it.
  await card.getByRole("slider").focus();
  await page.keyboard.press("ArrowLeft");
  await expect(card.locator(".skp-show__read")).toContainText("Wed52°F");
  const field = (await card.locator(".skp-show__field").boundingBox())!;
  await page.mouse.move(field.x + 2, field.y + field.height / 2);
  await expect(card.locator(".skp-show__read")).toContainText("Mon41°F");
  await card.getByRole("button", { name: "Numbers" }).click();
  await expect(card.getByRole("row")).toHaveCount(5);
  await expect(page.locator(".mo")).toHaveCount(0);
  expect(errors).toEqual([]);
});

/** Call history (#1160): made-up conversations, never a real one. */
const HISTORY = {
  conversations: [
    { id: "tconv_sample", kind: "talk", via: "talk", at: new Date(Date.now() - 2 * 3_600_000).toISOString(), end: new Date(Date.now() - 2 * 3_600_000 + 9 * 60_000).toISOString(), turns: 4, first: "What's building in the Foundry right now?" },
    { id: "c1700000000000", kind: "chat", via: "phone", at: new Date(Date.now() - 5 * 3_600_000).toISOString(), end: new Date(Date.now() - 5 * 3_600_000).toISOString(), turns: 1, first: "Add basil to the Kitchen list" },
    { id: "c1600000000000", kind: "chat", via: "desk", at: new Date(Date.now() - 30 * 3_600_000).toISOString(), end: new Date(Date.now() - 30 * 3_600_000).toISOString(), turns: 2, first: "Plan a sample week of dinners with something new on Thursday, nothing too long to cook" },
  ],
};

for (const width of [1280, 390]) {
  test(`History lists past calls and chats and reads one back (${width} wide)`, async ({ page }) => {
    await page.setViewportSize({ width, height: width > 600 ? 860 : 844 });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await stub(page, true);
    const asked: string[] = [];
    await page.route(`${BASE}/api/skippy-history**`, (r) => {
      const url = new URL(r.request().url());
      asked.push(url.search);
      if (!url.searchParams.has("id")) return r.fulfill({ json: HISTORY });
      return r.fulfill({
        json: {
          conversation: {
            ...HISTORY.conversations[0],
            lines: [
              { at: HISTORY.conversations[0]!.at, via: "talk", q: "What's building in the Foundry right now?", a: "[smug] Two things, monkey. Rusty has the history button and Rivet is tidying the docs." },
              { at: HISTORY.conversations[0]!.end, via: "talk", q: "Nice. Anything waiting on me?", a: "One question from Rivet. I'd answer it, magnificently." },
            ],
          },
        },
      });
    });
    await page.goto(BASE + "/senate");
    await page.locator(".desk__skippy").click();
    const chat = page.getByRole("dialog", { name: "Skippy, the Magnificent" });
    await chat.getByRole("button", { name: "Call history" }).click();
    const list = chat.getByRole("region", { name: "Call history" });
    await expect(list.getByText("Add basil to the Kitchen list")).toBeVisible();
    // Newest first, each with how it came in.
    await expect(list.locator(".skp-hist__item").first()).toContainText("Call");
    await expect(list.locator(".skp-hist__item").first()).toContainText("What's building in the Foundry");
    if (width < 600) {
      // Phone-native: no sideways scroll, and every tap target in the chat at least 44px.
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      for (const b of await chat.locator(".skp-chat__icon, .skp-hist__back, .skp-hist__item").all()) {
        const box = await b.boundingBox();
        if (box) expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
      }
    }
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/history-list-${width}.png` });
    await list.locator(".skp-hist__item").first().click();
    const read = chat.getByRole("region", { name: "A past conversation" });
    await expect(read.getByText("Rusty has the history button")).toBeVisible();
    // The voice's audio tags stay out of the transcript.
    await expect(read.getByText("[smug]")).toHaveCount(0);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/history-read-${width}.png` });
    expect(asked).toEqual(["", "?id=tconv_sample"]);
    await read.getByRole("button", { name: "All chats" }).click();
    await chat.getByRole("button", { name: "Back to chat" }).click();
    await expect(chat.getByRole("textbox", { name: "Message to Skippy" })).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test("Talk has no site budget: it shows the plan's credits left, and falls back to typing with ElevenLabs' own note when they are used up (#532)", async ({ page }) => {
  await stub(page, true);
  // A stand-in microphone, so the call gets past the browser's prompt in a headless run.
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => new AudioContext().createMediaStreamDestination().stream;
  });
  let starts = 0;
  await page.route(`${BASE}/api/skippy-voice`, (r) => {
    if (r.request().method() === "POST") {
      starts++;
      return r.fulfill({ status: 502, json: { error: "quota" } });
    }
    return r.fulfill({ json: { ready: true, credits: { used: 100370, limit: 122113, resetAt: "2026-11-05", tier: "creator" } } });
  });
  await page.goto(BASE + "/senate");
  // Signed in, Skippy's button starts Talk from the same tap (#1120): here the plan's credits are used up.
  await expect(signedIn(page)).toBeAttached();
  await page.getByRole("button", { name: "Ask Skippy", exact: true }).first().click();
  const chat = page.getByRole("dialog", { name: "Skippy, the Magnificent" });
  await expect(chat.getByText(/ElevenLabs credits used up/).first()).toBeVisible();
  expect(starts).toBe(1);
  // No talk minutes or budget block; only the plan's own credits.
  await expect(chat.getByText("Creator plan: 21,743 credits left of 122,113 · resets Nov 5")).toBeVisible();
  await expect(chat.getByText(/talk min|share|cap/)).toHaveCount(0);
  // Typing still works, and Talk can be tried again (the plan may have refilled).
  await expect(chat.getByRole("textbox", { name: "Message to Skippy" })).toBeEnabled();
  const talk = chat.getByRole("button", { name: /live voice call/ });
  await expect(talk).toBeEnabled();
  await talk.click();
  await expect.poll(() => starts).toBe(2);
  await expect(chat.getByRole("button", { name: /live voice call/ })).toBeEnabled();
});

/** The bar's sign-in chip once the Desk knows it is signed in (DeskNav.tsx's AccountMenu). */
const signedIn = (page: Page) => page.locator(".wv-acct__btn[data-in]");

/**
 * Skippy's button starts the call from the tap itself (#1120: "pressing the Skippy button immediately initiates a
 * call"), so a call is one tap, made once the sign-in has landed: signed out the button only opens the chat.
 */
async function tapToCall(page: Page) {
  await expect(signedIn(page)).toBeAttached();
  await page.locator(".desk__skippy").click();
}

/** A stand-in for the ElevenLabs call (talkSession.ts's chunk): the test drives it from window.__holoCall. */
const FAKE_CALL = `export async function openCall(h) {
  window.__holoCall = h;
  return { level: () => window.__holoLevel ?? 0, mute: (m) => { window.__holoMuted = m; }, end: async () => {} };
}`;

/**
 * Waits until the page's main thread runs freely: two seconds of a 100 ms tick with no gap over 300 ms. On the
 * software renderer a 3D build (a room, the hologram) holds it for a second or more, which times the runner.
 */
async function mainThreadFree(page: Page) {
  const worstGap = () =>
    page.evaluate(
      () =>
        new Promise<number>((done) => {
          let last = performance.now();
          let worst = 0;
          let n = 0;
          const id = setInterval(() => {
            const now = performance.now();
            worst = Math.max(worst, now - last);
            last = now;
            if (++n === 20) {
              clearInterval(id);
              done(worst);
            }
          }, 100);
        }),
    );
  await expect.poll(worstGap, { timeout: 120_000, intervals: [0] }).toBeLessThan(300);
}

async function startCall(page: Page) {
  await stub(page, true);
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => new AudioContext().createMediaStreamDestination().stream;
  });
  await page.route(`${BASE}/api/skippy-voice`, (r) =>
    r.fulfill({ json: r.request().method() === "POST" ? { ok: true, token: "t", conversation: "", desk: "", crew: { agent_turf01: "turf", agent_soot01: "soot" } } : { ready: true } }),
  );
  await page.route(/\/assets\/talkSession-[\w-]+\.js$/, (r) => r.fulfill({ contentType: "text/javascript", body: FAKE_CALL }));
  const asked: string[] = [];
  page.on("request", (r) => asked.push(r.url()));
  return asked;
}

test("Talk projects Skippy as a hologram, and nothing of it loads before the tap (#481)", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const asked = await startCall(page);
  await page.goto(BASE + "/senate");
  await expect(page.locator(".today .desk__title")).toBeVisible();
  await page.waitForTimeout(1500);
  // The Council of Skippies on Today loads his model since #666 (the Senate since #740, rotunda/rotundaScene.ts), but never the hologram itself.
  expect(asked.filter((u) => /holoScene|HologramStage/.test(u))).toEqual([]);

  // The call itself is made from a page with no 3D scene behind it, like the hold-music test below (#834): on a CI
  // runner the Senate's software-rendered chamber holds the main thread for seconds, so his face (a 32 Hz tick) and
  // the 0.7 s sink after End time the runner, not the call (nightly f691bda, #844). Since the room redesigns nearly
  // every room has a 3D hall of its own (the Foundry's Deep Furnace since #813), so it is the Boiler Room's Controls,
  // drawn flat (nightly d4e53b9, #990).
  await page.goto(BASE + "/boiler/controls");
  await expect(page.locator(".desk__skippy")).toBeVisible();
  expect(asked.filter((u) => /holoScene|HologramStage/.test(u))).toEqual([]);
  await tapToCall(page);
  const chat = page.getByRole("dialog", { name: "Skippy, the Magnificent" });
  const call = page.getByRole("region", { name: "Call with Skippy, the Magnificent" });
  await expect(call).toBeVisible();
  // He stands inside the chat box, under its header, and the controls run along its foot: one box, nothing beside it.
  const within = async () => {
    const box = await chat.boundingBox();
    const parts = await Promise.all([call.locator(".holo__stage").boundingBox(), call.locator(".holo__pill").boundingBox()]);
    return Boolean(box && parts.every((p) => p && p.x >= box.x && p.y >= box.y && p.x + p.width <= box.x + box.width && p.y + p.height <= box.y + box.height) && parts[0]!.y + parts[0]!.height <= parts[1]!.y);
  };
  await expect.poll(within, { timeout: 60_000 }).toBe(true);
  await page.waitForFunction(() => Boolean((window as { __holoCall?: unknown }).__holoCall));
  await page.evaluate(() => {
    const h = (window as unknown as { __holoCall: { onMode: (m: string) => void; onMessage: (w: string, t: string) => void } }).__holoCall;
    (window as { __holoLevel?: number }).__holoLevel = 0.6;
    h.onMode("speaking");
    h.onMessage("skippy", "[laughs] Monkey, it was always fast. [smug] You were slow.");
  });
  // His words are in the conversation under him, without the audio tags (#490).
  await expect(chat.getByText("Monkey, it was always fast. You were slow.", { exact: true })).toBeVisible();
  await expect(chat.getByText(/\[smug\]|\[laughs\]/)).toHaveCount(0);
  // Nikita's line types itself as he says it, cleaned up, and the finished one takes its place.
  type Hears = { __holoCall: { onHearing: (t: string) => void; onMessage: (w: string, t: string) => void } };
  await page.evaluate(() => (window as unknown as Hears).__holoCall.onHearing("um what's the the"));
  await expect(chat.locator(".skp-turn--hearing")).toHaveText("What's the");
  await page.evaluate(() => (window as unknown as Hears).__holoCall.onHearing("um what's the the score tonight"));
  await expect(chat.locator(".skp-turn--hearing")).toHaveText("What's the score tonight");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/call-hearing.png` });
  await page.evaluate(() => (window as unknown as Hears).__holoCall.onMessage("nikita", "Um, what's the the score tonight?"));
  await expect(chat.locator(".skp-turn--hearing")).toHaveCount(0);
  await expect(chat.getByText("What's the score tonight?", { exact: true })).toBeVisible();
  await expect(call).toHaveAttribute("data-expr", "laughing");
  await expect(call.getByText("Live", { exact: true })).toBeVisible();
  await call.getByRole("button", { name: "Mute your microphone" }).click();
  expect(await page.evaluate(() => (window as { __holoMuted?: boolean }).__holoMuted)).toBe(true);
  await expect(page.locator(".holo--ready")).toBeVisible({ timeout: 90_000 });
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/hologram-today.png` });

  // A submind takes the mic (#479's transfer): the hologram becomes its can, and Skippy's own agent brings him back.
  // The glitch class lasts SWAP_MS (0.9 s), shorter than a few assertions take on a busy CI runner, so it is caught
  // as it happens by an observer armed before the swap, never polled for after it.
  const sawSwitch = page.evaluate(
    () =>
      new Promise<boolean>((done) => {
        const seen = () => Boolean(document.querySelector(".holo.holo--switch"));
        const watch = new MutationObserver(() => seen() && (watch.disconnect(), done(true)));
        watch.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["class"], childList: true });
        setTimeout(() => (watch.disconnect(), done(seen())), 15_000);
      }),
  );
  await page.evaluate(() => (window as unknown as { __holoCall: { onAgent: (a: string) => void } }).__holoCall.onAgent("agent_turf01"));
  // The switch is unmistakable (#490): the whole projection in the Green's colour, the label renamed, a glitch.
  const sub = page.getByRole("region", { name: "Call with Skippy, the Commentator" });
  await expect(sub).toBeVisible();
  await expect(sub).toHaveAttribute("data-speaker", "green");
  expect(await sawSwitch).toBe(true);
  await expect(sub.locator(".holo__name")).toHaveText("Skippy, the Commentator");
  expect(await sub.evaluate((el) => getComputedStyle(el).getPropertyValue("--holo").trim().toLowerCase())).toBe("#a3e04f");
  // ...and its own persona: the Commentator grins all the time.
  await page.evaluate(() => (window as unknown as { __holoCall: { onMessage: (w: string, t: string) => void } }).__holoCall.onMessage("skippy", "[fast] THE COMMENTATOR, live from the floating booth, folks!"));
  // Its line in the conversation carries its name.
  await expect(chat.locator(".skp-turn").last()).toContainText("The Commentator");
  // A laugh tag (the [fast] line reads as excited) shows the laugh first, and it holds longer on a slow frame rate.
  await expect(sub).toHaveAttribute("data-face", "grin", { timeout: 90_000 });
  await expect(sub).not.toHaveClass(/holo--switch/);
  await page.waitForTimeout(600);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/hologram-commentator.png` });
  // The Pessimist: grey, unimpressed.
  await page.evaluate(() => (window as unknown as { __holoCall: { onAgent: (a: string) => void } }).__holoCall.onAgent("agent_soot01"));
  const soot = page.getByRole("region", { name: "Call with Skippy, the Pessimist" });
  await page.evaluate(() => (window as unknown as { __holoCall: { onMessage: (w: string, t: string) => void } }).__holoCall.onMessage("skippy", "[slow] The Pessimist. Something's leaking. Let's see what."));
  await expect(soot).toHaveAttribute("data-face", "unimpressed");
  await expect(soot.locator(".holo__name")).toHaveText("Skippy, the Pessimist");
  await expect(soot).not.toHaveClass(/holo--switch/);
  await page.waitForTimeout(600);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/hologram-pessimist.png` });
  await page.evaluate(() => (window as unknown as { __holoCall: { onAgent: (a: string) => void } }).__holoCall.onAgent("agent_skippy1"));
  await expect(call).toBeVisible();
  await expect(call).toHaveAttribute("data-speaker", "skippy");
  await expect(call).toHaveAttribute("data-face", "smug");

  // On End he sinks back down into the box, and then the chat is back.
  // Caught by an observer armed before the tap, like the switch above: the sink is shorter than a busy runner's poll.
  const sawSink = page.evaluate(
    () =>
      new Promise<boolean>((done) => {
        const seen = () => Boolean(document.querySelector(".holo.holo--leaving"));
        const watch = new MutationObserver(() => seen() && (watch.disconnect(), done(true)));
        watch.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["class"], childList: true });
        setTimeout(() => (watch.disconnect(), done(seen())), 15_000);
      }),
  );
  await call.getByRole("button", { name: "End the call" }).click();
  expect(await sawSink).toBe(true);
  await expect(call).toHaveCount(0);
  await expect(page.locator(".holo")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("until the call connects he comes through garbled, clears once it is live, and glitches out when it drops (#1053)", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await startCall(page);
  // The start answer is held back until the test lets it through, so the call sits connecting.
  let connect = () => {};
  const held = new Promise<void>((done) => (connect = done));
  await page.route(`${BASE}/api/skippy-voice`, async (r) => {
    if (r.request().method() !== "POST") return r.fulfill({ json: { ready: true } });
    await held;
    return r.fulfill({ json: { ok: true, token: "t", conversation: "", desk: "" } });
  });
  // A flat room, as in the call test above (#990), with nothing mounted behind it (keptRooms.ts).
  await page.goto(BASE + "/boiler/controls");
  await expect(page.locator(".desk__main")).toHaveCount(1);
  await tapToCall(page);
  const call = page.getByRole("region", { name: "Call with Skippy, the Magnificent" });
  await expect(call).toHaveClass(/holo--connecting/);
  await expect(call).toHaveAttribute("data-link", "connecting");
  await expect(call.getByText("Calling", { exact: true })).toBeVisible();
  // His model comes up while it connects, garbled; on a software renderer the 3D boot can take a while (#798).
  await expect(page.locator(".holo--ready")).toBeVisible({ timeout: 90_000 });
  await page.waitForTimeout(900);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/1053-connecting.png` });

  connect();
  await expect(call).toHaveAttribute("data-link", "live");
  await expect(call).not.toHaveClass(/holo--connecting/);
  await expect(call.getByText("Live", { exact: true })).toBeVisible();
  await expect(call).not.toHaveClass(/holo--clear/, { timeout: 15_000 });
  await mainThreadFree(page);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/1053-connected.png` });

  // The line drops: he glitches out instead of sinking, and then the chat is back.
  const sawLost = page.evaluate(
    () =>
      new Promise<boolean>((done) => {
        const seen = () => Boolean(document.querySelector(".holo.holo--lost"));
        const watch = new MutationObserver(() => seen() && (watch.disconnect(), done(true)));
        watch.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["class"], childList: true });
        setTimeout(() => (watch.disconnect(), done(seen())), 15_000);
      }),
  );
  await page.waitForFunction(() => Boolean((window as { __holoCall?: unknown }).__holoCall));
  await page.evaluate(() => (window as unknown as { __holoCall: { onError: () => void } }).__holoCall.onError());
  expect(await sawLost).toBe(true);
  await expect(call).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("Talk plays hold music on a long wait, ducks it the moment anyone speaks, and mutes from the pill (#546)", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await startCall(page);
  // Called from a page with no 3D scene behind it. On the Senate ("/"), the chamber's software-rendered frames on a CI
  // runner (SwiftShader) hold the main thread for seconds at a time, so the call's 120 ms hold check (skippy/hold.ts)
  // can go 4 s without a tick and the music never gets its turn: the waits below would time the runner, not the rules.
  // The Foundry has its own 3D furnace since #813, as most rooms now have a 3D hall, so the Boiler Room's Controls,
  // drawn flat, is the page (nightly d4e53b9, #990). Nothing is mounted behind it (keptRooms.ts).
  await page.goto(BASE + "/boiler/controls");
  await expect(page.locator(".desk__main")).toHaveCount(1);
  await tapToCall(page);
  const call = page.getByRole("region", { name: "Call with Skippy, the Magnificent" });
  await expect(call.getByText("Live", { exact: true })).toBeVisible();
  await page.waitForFunction(() => Boolean((window as { __holoCall?: unknown }).__holoCall));
  const drive = (fn: string, ...args: string[]) => page.evaluate(([f, a]) => ((window as unknown as { __holoCall: Record<string, (...x: string[]) => void> }).__holoCall[f as string]!(...(a as string[]))), [fn, args] as const);
  await expect(call).toHaveAttribute("data-hold", "ready");
  // The hologram's own 3D boot (#798) holds the main thread too: the waits start once the page runs freely.
  await mainThreadFree(page);

  // A lookup goes out; for the first second nothing plays (a quick one never gets music)...
  await drive("onToolStart");
  await page.waitForTimeout(1000);
  await expect(call).toHaveAttribute("data-hold", "ready");
  // ...then, two quiet seconds in and still waiting, the loop comes in under the call.
  await expect(call).toHaveAttribute("data-hold", "playing", { timeout: 4000 });
  await expect(call.getByText("On hold", { exact: true })).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/546-hold-playing.png` });

  // He starts speaking: out at once.
  await drive("onMode", "speaking");
  await expect(call).toHaveAttribute("data-hold", "ready", { timeout: 1500 });
  await drive("onMode", "listening");
  await expect(call).toHaveAttribute("data-hold", "playing", { timeout: 4000 });
  // Nikita speaks (barge-in): out at once.
  await drive("onMessage", "nikita", "Actually, never mind that.");
  await expect(call).toHaveAttribute("data-hold", "ready", { timeout: 1500 });
  await expect(call).toHaveAttribute("data-hold", "playing", { timeout: 4000 });

  // The toggle on the pill mutes it, and the device remembers.
  const toggle = call.getByRole("button", { name: "Mute hold music" });
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  if (SHOTS) await call.locator(".holo__pill").screenshot({ path: `${SHOTS}/546-hold-toggle-on.png` });
  await toggle.click();
  await expect(call).toHaveAttribute("data-hold", "muted");
  await expect(call.getByText("On hold", { exact: true })).toHaveCount(0);
  const off = call.getByRole("button", { name: "Turn hold music on" });
  await expect(off).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate(() => localStorage.getItem("desk.holdMusic"))).toBe("off");
  if (SHOTS) await call.locator(".holo__pill").screenshot({ path: `${SHOTS}/546-hold-toggle-off.png` });
  await off.click();
  await expect(call).toHaveAttribute("data-hold", "playing", { timeout: 4000 });
  expect(await page.evaluate(() => localStorage.getItem("desk.holdMusic"))).toBe("on");

  // The answer lands: out, and it stays out.
  await drive("onTool", "lookup");
  await expect(call).toHaveAttribute("data-hold", "ready", { timeout: 1500 });
  await page.waitForTimeout(2500);
  await expect(call).toHaveAttribute("data-hold", "ready");

  // A new wait, then the call ends: out with it.
  await drive("onToolStart");
  await expect(call).toHaveAttribute("data-hold", "playing", { timeout: 4000 });
  await call.getByRole("button", { name: "End the call" }).click();
  await expect(page.locator(".holo")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("on a phone the call fills the sheet with its controls at the foot, in reach (#481, #538)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await startCall(page);
  await page.goto(BASE + "/foundry");
  await tapToCall(page);
  const chat = page.getByRole("dialog", { name: "Skippy, the Magnificent" });
  const call = page.getByRole("region", { name: "Call with Skippy, the Magnificent" });
  await expect(call.getByRole("button", { name: "End the call" })).toBeVisible();
  await page.waitForTimeout(1000);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/hologram-phone.png` });
  const end = call.getByRole("button", { name: "End the call" });
  const pill = await end.boundingBox();
  const dock = await chat.boundingBox();
  expect(pill && dock && pill.y >= dock.y + dock.height * 0.8 && pill.y + pill.height <= 844).toBe(true);
  expect(pill && pill.x >= 0 && pill.x + pill.width <= 390).toBe(true);
  await end.click();
  await expect(call).toHaveCount(0);
});

/* ── Texts Skippy drafts and sends on a tap (#536). Every name, number and text here is made up. ── */

const CARD = "aaaabbbbccccdddd";
const TEXT = "Running 10 late, sorry! Save me a seat.";

/** /api/relay as the signed-in Desk reads it: the card comes back a beat after the compose, and a send goes at once. */
async function relayStub(page: Page, unlocked: boolean) {
  const posts: Record<string, unknown>[] = [];
  let reads = 0;
  let composedAt = 0;
  let requests: Record<string, unknown>[] = [];
  const status = () => ({ v: 1, at: Date.now(), hub: "listening", messages: "up", models: "up", owed: 0, sooner: 0, overdue: 0, later: 0, settled: 0, draftsReady: 0, sentToday: 0, streakDays: 0, week: [], nextNudgeAt: null });
  await page.route(/\/api\/relay(\?.*)?$/, async (r) => {
    const url = new URL(r.request().url());
    if (r.request().method() === "GET") {
      if (url.searchParams.get("view") === "status") return r.fulfill({ json: { ok: true, status: status() } });
      reads += 1;
      const cards = composedAt && reads > 1 ? [{ id: CARD, state: "ready", name: "Riley Test", mask: "ending 0123", channel: "iMessage", draft: { text: TEXT, at: composedAt }, choices: [], at: composedAt }] : [];
      return r.fulfill({ json: { ok: true, status: status(), ready: true, paired: true, pairedAt: Date.now() - 86_400_000, lastSeen: Date.now(), unlockedUntil: unlocked ? Date.now() + 3_600_000 : null, texts: [], cards, textsAt: Date.now(), requests, spend: { usd: 0.01, budget: 10 } } });
    }
    const body = r.request().postDataJSON() as Record<string, unknown>;
    posts.push(body);
    if (body.action === "compose") {
      composedAt = Date.now() - 1_000;
      reads = 0;
      return r.fulfill({ json: { ok: true, card: CARD, rid: "a".repeat(24), until: Date.now() + 600_000 } });
    }
    if (body.action === "send") {
      requests = [{ rid: "b".repeat(24), kind: "send", thread: CARD, text: body.text, created: Date.now(), until: Date.now() + 600_000, state: "sent" }];
      return r.fulfill({ json: { ok: true, rid: "b".repeat(24), until: Date.now() + 600_000 } });
    }
    return r.fulfill({ json: { ok: true, rid: "c".repeat(24), until: Date.now() + 600_000 } });
  });
  return posts;
}

const TEXT_REPLY = { reply: "Fine. Blasto is drafting it, and you'll see it before a single letter goes, monkey.", actions: [{ kind: "text", label: "Text Riley", who: "Riley", text: "running 10 late, save me a seat" }], room: "relay" };

for (const width of [1280, 400]) {
  test(`Skippy drafts a text, an edit asks again, and only a tap sends it (#536, ${width} wide)`, async ({ page }) => {
    await page.setViewportSize({ width, height: width > 600 ? 860 : 820 });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await stub(page, true);
    await page.route(`${BASE}/api/skippy`, (r) => r.fulfill({ json: r.request().method() === "POST" ? TEXT_REPLY : { ready: true } }));
    const posts = await relayStub(page, true);
    await page.goto(BASE + "/senate");
    await page.locator(".desk__skippy").click();
    const chat = page.getByRole("dialog", { name: "Skippy, the Magnificent" });
    const box = chat.getByRole("textbox", { name: "Message to Skippy" });
    await box.fill("text Riley I'm running 10 late, save me a seat");
    await box.press("Enter");
    await expect(chat.getByText(/Blasto is drafting it/)).toBeVisible();
    // The card: who it goes to (the name and the last 4 digits only) and the whole text, with Send, Edit and Cancel.
    const card = chat.locator(".txc");
    await expect(card.getByText(TEXT)).toBeVisible({ timeout: 15_000 });
    await expect(card.getByText("Riley Test")).toBeVisible();
    await expect(card.getByText("ending 0123")).toBeVisible();
    for (const name of ["Send", "Edit", "Cancel"]) await expect(card.getByRole("button", { name, exact: true })).toBeVisible();
    // No chip for the text action, and nothing sent yet: only the compose went.
    await expect(chat.getByRole("button", { name: "Text Riley" })).toHaveCount(0);
    expect(posts.map((p) => p.action)).toEqual(["compose"]);
    expect(posts[0]).toEqual({ action: "compose", who: "Riley", gist: "running 10 late, save me a seat" });
    if (SHOTS) await card.screenshot({ path: `${SHOTS}/536-card-${width}.png` });
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/536-chat-${width}.png` });

    // An edit refreshes the card and asks again.
    await card.getByRole("button", { name: "Edit", exact: true }).click();
    await card.getByRole("textbox", { name: "The text" }).fill("Running 15 late, sorry! Save me a seat.");
    await card.getByRole("button", { name: "Done editing" }).click();
    await expect(card.getByText("Running 15 late, sorry! Save me a seat.")).toBeVisible();
    await expect(card.getByText("Edited. Check the card again before you send.")).toBeVisible();
    expect(posts.map((p) => p.action)).toEqual(["compose"]);
    if (SHOTS && width === 1280) await card.screenshot({ path: `${SHOTS}/536-edited.png` });

    await card.getByRole("button", { name: "Send", exact: true }).click();
    await expect(card.getByText("Sent.")).toBeVisible({ timeout: 10_000 });
    const sends = posts.filter((p) => p.action === "send");
    expect(sends).toEqual([{ action: "send", thread: CARD, draftAt: expect.any(Number), text: "Running 15 late, sorry! Save me a seat." }]);
    expect(errors).toEqual([]);
  });
}

test("a locked device unlocks first, and Cancel sends nothing (#536)", async ({ page }) => {
  await stub(page, true);
  await page.route(`${BASE}/api/skippy`, (r) => r.fulfill({ json: r.request().method() === "POST" ? TEXT_REPLY : { ready: true } }));
  const posts = await relayStub(page, false);
  await page.goto(BASE + "/senate");
  await page.locator(".desk__skippy").click();
  const chat = page.getByRole("dialog", { name: "Skippy, the Magnificent" });
  const box = chat.getByRole("textbox", { name: "Message to Skippy" });
  await box.fill("text Riley I'm running 10 late");
  await box.press("Enter");
  const card = chat.locator(".txc");
  await expect(card.getByText(TEXT)).toBeVisible({ timeout: 15_000 });
  await expect(card.getByRole("button", { name: "Send", exact: true })).toHaveCount(0);
  await expect(card.getByRole("button", { name: "Unlock sending" })).toBeVisible();
  if (SHOTS) await card.screenshot({ path: `${SHOTS}/536-locked.png` });
  await card.getByRole("button", { name: "Cancel" }).click();
  await expect(chat.getByText("Dropped. Nothing was sent.")).toBeVisible();
  expect(posts.map((p) => p.action)).toEqual(["compose", "done"]);
});

test("on a call Skippy reads the card aloud and it sends only after Nikita says send (#536)", async ({ page }) => {
  test.setTimeout(120_000);
  await startCall(page);
  const posts = await relayStub(page, true);
  await page.goto(BASE + "/senate");
  await tapToCall(page);
  const chat = page.getByRole("dialog", { name: "Skippy, the Magnificent" });
  await page.waitForFunction(() => Boolean((window as { __holoCall?: { clientTools?: unknown } }).__holoCall?.clientTools));
  type Tools = Record<string, (p: Record<string, unknown>) => Promise<string>>;
  const tool = (name: string, p: Record<string, unknown> = {}) => page.evaluate(([n, args]) => (window as unknown as { __holoCall: { clientTools: Tools } }).__holoCall.clientTools[n as string]!(args as Record<string, unknown>), [name, p] as const);
  const heard = (words: string) => page.evaluate((w) => (window as unknown as { __holoCall: { onMessage: (who: string, t: string) => void } }).__holoCall.onMessage("nikita", w), words);

  // The call carries the five texting tools, by the names Skippy's agent has them under (api/_skippy/voicecrew.ts, TEXT_TOOLS).
  const names = await page.evaluate(() => Object.keys((window as unknown as { __holoCall: { clientTools: Record<string, unknown> } }).__holoCall.clientTools).sort());
  expect(names).toEqual(["cancel_text", "draft_text", "edit_text", "pick_contact", "send_text"]);
  const drafted = await tool("draft_text", { who: "Riley", gist: "running 10 late, save me a seat" });
  // The tool fired: the site was asked for this card, and the card is in the chat.
  expect(posts.filter((p) => p.action === "compose")).toHaveLength(1);
  expect(drafted).toContain("Riley Test");
  expect(drafted).toContain("the number ending 0 1 2 3");
  expect(drafted).toContain(TEXT);
  await expect(chat.locator(".txc").getByText(TEXT)).toBeVisible();
  await expect(chat.getByText("Say “send”, or tap Send.")).toBeVisible();
  // The agent asking is not enough: nothing goes until Nikita's own words say send.
  expect(await tool("send_text")).toMatch(/^Not sent/);
  await heard("hmm, sounds about right");
  expect(await tool("send_text")).toMatch(/^Not sent/);
  // A question or a redirect with "send" in it isn't a yes.
  for (const line of ["Did you send it?", "Send it to Sam instead", "I'll send it myself"]) {
    await heard(line);
    expect(await tool("send_text"), line).toMatch(/^Not sent/);
  }
  // An edit is a new card: read again, asked again; a send said before it doesn't count.
  await heard("send it");
  const edited = await tool("edit_text", { text: "Running 15 late, sorry!" });
  expect(edited).toContain("Running 15 late, sorry!");
  expect(posts.filter((p) => p.action === "send")).toEqual([]);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/536-talk.png` });
  await heard("yes, send it");
  expect(await tool("send_text")).toMatch(/^Sent/);
  expect(posts.filter((p) => p.action === "send")).toEqual([{ action: "send", thread: CARD, draftAt: expect.any(Number), text: "Running 15 late, sorry!" }]);
});
