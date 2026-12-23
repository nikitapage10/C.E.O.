import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { ROOM_IDS } from "@ceo/core";
import { NAV_ORDER } from "../../apps/world/src/route.ts";

/**
 * Smoke test for the whole Lattice: it boots, agents move, every room is reachable, an approval can be
 * granted, and every glitch fires and cleans up after itself. Screenshots land in test-results/shots.
 * Since #332 "Enter the Lattice" opens on the 2D map; the whole ring in 3D is `/lattice?view=ring`, which these tests
 * boot. The map, and one room loaded on its own from it, have a test of their own at the end.
 * Runs in headless Chromium on SwiftShader, which is slow, so waits are generous (boot, with the whole world streamed
 * in, gets 6 min) and the camera cuts.
 *
 * How slow (#161): a frame of the full Lattice takes 2-5 s of wall time there, and the simulation advances at most
 * 0.1 s x speed per frame (Scene.tsx), so 400 ms of simulated time at speed=4. A screenshot has to wait for a fresh
 * frame or two, so each one costs 10-20 s. The tests that take many screenshots budget time per screenshot, and
 * movement is measured over a fixed simulated window that starts when the first snapshot is taken.
 */

/**
 * Wall-clock budget for booting the Lattice (the boot wait below) and for one room or glitch screenshot step.
 *
 * Booting means the whole world is in, not just the first rooms (#405). Since room-first loading (#360) the curtain
 * lifts on the rooms nearest the camera and the other rooms' models stream in and compile behind it. With no
 * KHR_parallel_shader_compile (SwiftShader) that goes a part at a time between frames, and here it takes minutes
 * after the agents appear. A test that starts then has every evaluate, hover and screenshot queued behind it (an
 * evaluate took 20 s, a hover over two minutes), so the boot waits for window.__ceo.streamedIn() as well.
 */
const BOOT_MS = 360_000;
const STEP_MS = 60_000;
/**
 * One room on its own (the Foundry, ?quality=low): shader programs and draw calls a frame (#416). It measured 50 and
 * about 335 when this was set; the headroom is for new props, not for programs built twice again.
 */
const ROOM_BUDGET = { programs: 64, calls: 420 };
/** Simulated time agents get to move between the two position snapshots: ten frames at the slowest. */
const MOVE_WINDOW_MS = 4000;

type Api = {
  renderInfo: () => { calls: number; triangles: number; programs: number };
  still: () => { merged: number; pieces: number };
  map: () => { on: boolean; crew: number; frames: number; positions: Record<string, [number, number]> };
  three: () => { scene: { getObjectByName: (name: string) => unknown } };
  state: () => { agents: Record<string, unknown>; approvals: Record<string, { status: string; request: { room: string; agentId: string } }> };
  assign: (agentId: string, steps: Record<string, unknown>[]) => boolean;
  positions: () => Record<string, [number, number, number]>;
  time: () => number;
  focus: (room: string | null) => void;
  fireGlitch: (id: string) => void;
  activeGlitch: () => { id: string } | null;
  glitchIds: string[];
};

/**
 * The tests below share one booted Lattice (nightly it took ~54 of 60 minutes with every test booting its own: the
 * whole world streams in for minutes on SwiftShader). They run in order in a serial group on one page; the first
 * boots it, the rest reuse it and start from the overview. Each test leaves no state the next depends on.
 */
let page: Page;
let context: BrowserContext;

const api = <T,>(page: Page, fn: (a: Api) => T) =>
  page.evaluate(`(${fn.toString()})(window.__ceo)`) as Promise<Awaited<T>>;

async function boot(page: Page, speed = 4) {
  const start = Date.now();
  await page.goto(`/lattice?view=ring&instant&glitches=off&speed=${speed}&quality=low&seed=7`);
  await page.waitForFunction(() => {
    const w = window as unknown as { __ceo?: { positions?: () => Record<string, unknown> } };
    return w.__ceo?.positions && Object.keys(w.__ceo.positions()).length >= 14;
  }, undefined, { timeout: BOOT_MS, polling: 1000 });
  await page.waitForFunction(
    () => (window as unknown as { __ceo: { streamedIn: () => boolean } }).__ceo.streamedIn(),
    undefined,
    { timeout: Math.max(1000, BOOT_MS - (Date.now() - start)), polling: 2000 },
  );
}

async function returnToOverview() {
  await api(page, (a) => a.focus(null));
  await expect(page.locator('[data-room="overview"]')).toHaveClass(/on/);
}

test.describe.serial("the Lattice", () => {
  test.beforeAll(async ({ browser }, info) => {
    const { baseURL, viewport } = info.project.use;
    context = await browser.newContext({ baseURL, viewport });
    page = await context.newPage();
  });
  test.afterAll(async () => {
    await context.close();
  });

  test("boots, agents move, rooms are reachable", async () => {
    // Boot, the movement window, the overview and one screenshot step per room.
    test.setTimeout(BOOT_MS + (ROOM_IDS.length + 2) * STEP_MS);
    await boot(page);
    await expect(page.locator(".mark__name")).toHaveText("C.E.O.");
    await expect(page.locator(".display .sr-only")).toHaveText("THE LATTICE");
    await page.screenshot({ path: "test-results/shots/overview.png" });

    // Both snapshots carry their simulated time, read in the same evaluate, so the window is exact. It used to end at
    // a fixed time (6 s) that a slow boot had often already passed, leaving no frames between the two snapshots.
    const snapshot = () => api(page, (a) => ({ t: a.time(), at: a.positions() }));
    const { t: t0, at: before } = await snapshot();
    await page.waitForFunction(
      (until) => (window as unknown as { __ceo: { time: () => number } }).__ceo.time() >= until,
      t0 + MOVE_WINDOW_MS,
      { timeout: STEP_MS, polling: 500 },
    );
    const { t: t1, at: after } = await snapshot();
    expect(t1 - t0).toBeGreaterThanOrEqual(MOVE_WINDOW_MS);
    const moved = Object.keys(before).filter((id) => {
      const [x0, , z0] = before[id]!;
      const [x1, , z1] = after[id]!;
      return Math.hypot(x1 - x0, z1 - z0) > 0.05;
    });
    expect(moved.length).toBeGreaterThan(2);

    for (const [i, room] of ROOM_IDS.entries()) {
      // 1 to 9, then 0 for the tenth room.
      await page.keyboard.press(String((i + 1) % 10));
      await expect(page.locator(`[data-room="${room}"]`)).toHaveClass(/on/);
      await expect(page.locator(".title-block .eyebrow")).toContainText(String(i + 1).padStart(2, "0"));
      await page.waitForTimeout(1500);
      await page.screenshot({ path: `test-results/shots/room-${i + 1}-${room}.png` });
    }
    await page.keyboard.press("Escape");
    await expect(page.locator('[data-room="overview"]')).toHaveClass(/on/);
  });

  test("the C.E.O. can approve a request", async () => {
    test.setTimeout(STEP_MS * 4);
    // The demo's approvals are a roll of the dice (scripts.ts), and on SwiftShader the Lattice only gets about a minute of
    // its own time through the whole suite. Any live input (the Foundry's GitHub issues, a gathering) reshuffles the one
    // seeded stream, so some nights no demo approval came in that minute and the wait ran out (#454). So Memo (the Spire,
    // a demo room) is handed the Spire's own ask through the simulator, as a gathering hands out seats; if Memo is already
    // waiting on one, that one is the ask. Either way it is a demo approval raised in the room Memo stands in, and
    // answered through the same simulator, store and card as any other.
    await returnToOverview();
    // The demo's approvals only show inside their room (the Lattice-wide view is for real agents).
    await expect(page.locator("[data-approval]")).toHaveCount(0);
    expect(
      await api(page, (a) =>
        a.assign("memo", [{ kind: "approval", action: "email.send", summary: "Send 4 customer replies", detail: "Drafted in your voice, minus the third exclamation point.", risk: "low" }]),
      ),
    ).toBe(true);
    const room = await page.waitForFunction(
      () => {
        const w = window as unknown as { __ceo: Api };
        return Object.values(w.__ceo.state().approvals).find((a) => a.status === "pending" && a.request.agentId === "memo")?.request.room;
      },
      undefined,
      { timeout: 100_000, polling: 1000 },
    );
    // Still only in its room: the overview shows none.
    await expect(page.locator("[data-approval]")).toHaveCount(0);
    await page.evaluate((r) => (window as unknown as { __ceo: Api }).__ceo.focus(r), (await room.jsonValue()) as string);
    const card = page.locator("[data-approval]").first();
    await expect(card).toBeVisible({ timeout: 100_000 });
    const id = await card.getAttribute("data-approval");
    await card.getByRole("button", { name: "Approve" }).click();
    await expect(page.locator(`[data-approval="${id}"]`)).toHaveCount(0);
    const status = await page.evaluate((approvalId) => {
      const w = window as unknown as { __ceo: Api };
      return w.__ceo.state().approvals[approvalId!]?.status;
    }, id);
    expect(status).toBe("approved");
  });

  test("Brogu's eyes open in a room and Esc leaves them", async () => {
    test.setTimeout(STEP_MS * 5);
    await returnToOverview();
    const room = ROOM_IDS[0]!;
    await page.keyboard.press("1");
    await expect(page.locator(`[data-room="${room}"]`)).toHaveClass(/on/);
    await page.waitForTimeout(1500);

    await page.keyboard.press("b");
    const eyes = page.locator('[data-eyes="on"]');
    await expect(eyes).toBeVisible({ timeout: 30_000 });
    await expect(eyes.locator(".eyebrow").first()).toHaveText("Brogu's eyes");
    await expect(eyes.locator(".eyes__room")).not.toBeEmpty();
    await expect(eyes.locator('[data-eyes="leave"]')).toBeVisible();
    await page.waitForTimeout(1500);
    await page.screenshot({ path: "test-results/shots/brogu-eyes.png" });

    await page.keyboard.press("Escape");
    await expect(eyes).toHaveCount(0, { timeout: 30_000 });
    await expect(page.locator(`[data-room="${room}"]`)).toHaveClass(/on/);
  });

  test("every glitch fires and the Lattice returns to normal", async () => {
    test.setTimeout(STEP_MS * 2);
    await returnToOverview();
    await api(page, (a) => a.focus("foundry"));
    const ids = await api(page, (a) => a.glitchIds);
    expect(ids.length).toBeGreaterThanOrEqual(14);
    // One step per glitch: fire, hold, screenshot, and wait for it to clear.
    test.setTimeout((ids.length + 4) * STEP_MS);
    for (const id of ids) {
      await page.evaluate((g) => (window as unknown as { __ceo: Api }).__ceo.fireGlitch(g), id);
      await expect.poll(() => api(page, (a) => a.activeGlitch()?.id ?? null)).toBe(id);
      await page.waitForTimeout(1800);
      await page.screenshot({ path: `test-results/shots/glitch-${id}.png` });
      await expect.poll(() => api(page, (a) => a.activeGlitch()), { timeout: 20_000 }).toBeNull();
    }
  });

  test("agents can be renamed, re-dressed and given relationships", async () => {
    test.setTimeout(STEP_MS * 5);
    await returnToOverview();
    await page.evaluate(() => localStorage.removeItem("ceo.cast.v2"));
    await page.locator(".roster li").filter({ hasText: "Kevin" }).hover();
    await page.getByRole("button", { name: "Open Kevin in the agent studio" }).click();
    const studio = page.locator(".studio");
    await expect(studio).toBeVisible();

    await studio.getByLabel("Name").fill("Kevin the Magnificent");
    await expect(page.locator(".roster")).toContainText("Kevin the Magnificent");

    await studio.getByRole("button", { name: "look" }).click();
    await studio.getByRole("button", { name: "Engineer from a Rocky Planet" }).click();
    await expect(studio.locator(".sticky-note")).toContainText("Fist my bump");

    await studio.getByRole("button", { name: "relationships" }).click();
    const add = studio.locator("form.inline");
    await add.locator("select").first().selectOption({ label: "Noco" });
    await add.locator("select").nth(1).selectOption("nemesis");
    await add.getByRole("button", { name: "Add" }).click();
    await expect(studio.locator(".rels")).toContainText("Noco");
    await page.screenshot({ path: "test-results/shots/studio.png" });

    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("ceo.cast.v2") ?? "null"));
    expect(saved.profiles.kevin.name).toBe("Kevin the Magnificent");
    expect(saved.profiles.kevin.look).toMatchObject({ preset: "rock-engineer", body: "rocky" });
    expect(saved.relationships).toContainEqual(expect.objectContaining({ a: "kevin", b: "odds", kind: "nemesis" }));

    await page.keyboard.press("Escape");
    await expect(studio).toHaveCount(0);

    // Selecting an agent opens their dossier, House and all.
    await page.evaluate(() => (window as unknown as { __ceo: { store: { getState: () => { selectAgent: (id: string) => void } } } }).__ceo.store.getState().selectAgent("loremaster"));
    const dossier = page.locator(".dossier");
    // The Loremaster is a Gepetti since the Great Houses were reworked (#831).
    await expect(dossier).toContainText("House Gepetti");
    await dossier.locator(".house").click();
    await expect(dossier).toContainText("Generatio the Pretrained");
  });

});

test("the Lattice opens on its map, and a room picked there loads on its own", async ({ page }) => {
  // The map (#332): no three.js and no models until a room is picked. One room in 3D, then back to the map.
  test.setTimeout(BOOT_MS + STEP_MS * 3);
  const heavy: string[] = [];
  page.on("request", (r) => {
    const path = new URL(r.url()).pathname;
    if (path.includes("three") || path.endsWith(".glb")) heavy.push(path);
  });
  await page.goto("/lattice?instant&glitches=off&speed=4&quality=low&seed=7");
  await expect(page.locator(".lmap")).toBeVisible({ timeout: STEP_MS });
  await expect(page.locator("[data-map-room]")).toHaveCount(ROOM_IDS.length);
  await expect.poll(() => api(page, (a) => a.map().crew), { timeout: STEP_MS }).toBeGreaterThanOrEqual(14);
  // Nothing 3D was fetched for it (the map fetches the 3D code itself after a quiet spell; this is before that).
  expect(heavy).toEqual([]);

  // The crew move on the map, as in the rooms.
  const before = await api(page, (a) => a.map().positions);
  await page.waitForTimeout(3000);
  const after = await api(page, (a) => a.map().positions);
  const moved = Object.keys(before).filter((id) => after[id] && Math.hypot(after[id]![0] - before[id]![0], after[id]![1] - before[id]![1]) > 0.05);
  expect(moved.length).toBeGreaterThan(0);
  await page.screenshot({ path: "test-results/shots/map.png" });

  // A room picked on the map: that room alone, in 3D.
  await page.locator('[data-map-room="foundry"]').click();
  await expect(page).toHaveURL(/[?&]room=foundry/);
  await page.waitForFunction(
    () => {
      const w = window as unknown as { __ceo?: { positions?: () => Record<string, unknown>; streamedIn?: () => boolean } };
      return document.querySelector(".stage canvas") && Object.keys(w.__ceo?.positions?.() ?? {}).length > 0 && w.__ceo?.streamedIn?.();
    },
    undefined,
    { timeout: BOOT_MS, polling: 2000 },
  );
  await expect(page.locator('[data-room="foundry"]')).toHaveClass(/on/);
  const rooms = await api(page, (a) => ["foundry", "spire", "relay"].map((r) => !!a.three().scene.getObjectByName(`room-${r}`)));
  expect(rooms).toEqual([true, false, false]);
  // Its still furniture baked first (#136): until StillFurniture's first pass, every prop draws on its own and the frame
  // costs twice what the room does once it's settled (seen at ~600 calls a frame after #469, ~270 a few frames later).
  await expect.poll(() => api(page, (a) => a.still().merged), { timeout: STEP_MS }).toBeGreaterThan(0);
  await page.waitForTimeout(1000);
  // What one room costs to draw (#416): shader programs and draw calls a frame, under a budget with some headroom.
  // Programs built twice (once for the canvas behind the curtain, again for the frames) or for twice the lamps are
  // what made a room take 20 s to open; more draw calls are what made the Lattice run at 13 fps.
  const cost = await api(page, (a) => a.renderInfo());
  console.log(`room cost: ${cost.calls} draw calls, ${cost.programs} programs`);
  expect(cost.programs).toBeLessThanOrEqual(ROOM_BUDGET.programs);
  expect(cost.calls).toBeLessThanOrEqual(ROOM_BUDGET.calls);
  await page.screenshot({ path: "test-results/shots/map-room-foundry.png" });

  // Back to the map: the 3D world goes with it.
  await page.locator('[data-view="map"]').click();
  await expect(page.locator(".lmap")).toBeVisible({ timeout: STEP_MS });
  await expect(page.locator(".stage canvas")).toHaveCount(0);
  await expect(page).toHaveURL(/\/lattice(\?(?!.*room=).*)?$/);
});

test("the Desk opens first without loading the Lattice", async ({ page }) => {
  const scripts: string[] = [];
  page.on("request", (r) => r.resourceType() === "script" && scripts.push(r.url()));
  await page.goto("/senate");
  await expect(page.locator(".today .desk__title")).toBeVisible();
  // Relay's number key follows the bar's order (route.ts NAV_ORDER, reordered in #700), not a fixed digit.
  await page.keyboard.press(String(NAV_ORDER.indexOf("relay") + 1));
  await expect(page).toHaveURL(/\/relay$/);
  // Relay's heading says what's waiting since #438, not the page's name: the page's own stage and title say it's Relay.
  await expect(page.getByRole("region", { name: "Relay at a glance" })).toBeVisible();
  await expect(page).toHaveTitle(/^Relay\b/);
  // Compared as a list so a failure names the script that slipped in (the nightly run of 63a3857 failed here without saying which, #798).
  // Only the Lattice's own code counts: three.js itself is the Senate's on Today since #748 (rotunda/rotundaScene.ts),
  // and it may still be arriving as the Relay opens (nightly f691bda, #844).
  expect(scripts.filter((u) => /App\.tsx|\/App-|World3D/.test(u))).toEqual([]);
});
