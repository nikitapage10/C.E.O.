import { expect, test, type Page } from "@playwright/test";

/** The light version (packages/engine/src/web/lite.ts): where it comes on, and that it stops what it says it stops. */

const as = (page: Page, platform: string) => page.addInitScript((p) => Object.defineProperty(navigator, "platform", { get: () => p }), platform);
/** A Mac whose graphics lacks the formats Apple's own chips have. */
const intel = (page: Page) =>
  page.addInitScript(() => {
    const real = WebGLRenderingContext.prototype.getExtension as (this: WebGLRenderingContext, n: string) => unknown;
    (WebGLRenderingContext.prototype as { getExtension: unknown }).getExtension = function (this: WebGLRenderingContext, n: string) {
      return /astc|_etc$/.test(n) ? null : real.call(this, n);
    };
  });
const state = (page: Page) =>
  page.evaluate(() => ({
    lite: document.documentElement.hasAttribute("data-lite"),
    still: matchMedia("(prefers-reduced-motion: reduce)").matches,
    moving: document.getAnimations().filter((a) => a.playState === "running" && a.effect?.getTiming().iterations === Infinity).length,
  }));

test("an Intel Mac gets the light version by itself, and Full puts it all back", async ({ page }) => {
  await as(page, "MacIntel");
  await intel(page);
  await page.goto("/boiler/controls");
  await expect(page.locator(".b3-haze").first()).toBeHidden();
  await expect.poll(() => state(page)).toEqual({ lite: true, still: true, moving: 0 });
  await page.goto("/boiler/controls?lite=off");
  await expect(page.locator(".b3-haze").first()).toBeVisible();
  await expect.poll(() => state(page).catch(() => null)).toMatchObject({ lite: false, still: false });
  // Kept on this device.
  await page.goto("/boiler/controls");
  await expect(page.locator(".b3-haze").first()).toBeVisible();
});

test("Windows keeps the whole show, on the same weak graphics", async ({ page }) => {
  await as(page, "Win32");
  await intel(page);
  await page.goto("/boiler/controls");
  await expect(page.locator(".b3-haze").first()).toBeVisible();
  expect(await state(page)).toMatchObject({ lite: false, still: false });
});

test("the light version's Senate and Boiler Room are pictures with every button working, and no 3D", async ({ page }) => {
  await page.goto("/senate?lite=on");
  const stage = page.locator(".rt-stage");
  await expect(stage).toHaveAttribute("data-gl", "off");
  await expect.poll(() => page.locator(".rt-still").evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(2000);
  // Every seat is on the stage, on its member in the picture, and opens its card.
  const box = (await stage.boundingBox())!;
  for (const pod of await stage.locator(".rt-pod").all()) {
    const b = (await pod.boundingBox())!;
    expect(b.x + b.width / 2).toBeGreaterThan(box.x);
    expect(b.x + b.width / 2).toBeLessThan(box.x + box.width);
  }
  await stage.locator('.rt-pod[data-room="haven"]').click();
  await expect(stage.locator(".ti-card")).toBeVisible();

  await page.goto("/boiler");
  await expect.poll(() => page.locator(".b3-still").evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(2000);
  await expect(page.locator(".b3-gl")).toHaveCount(0);
  await expect(page.locator(".b3-tag")).toHaveCount(7);
  await page.locator(".b3-tag", { hasText: "Compliance" }).click();
  await expect(page).toHaveURL(/\/boiler\/compliance/);
  await expect(page.locator(".b3-still, .b3-gl")).toHaveCount(0);
});

test("a page at rest in the light version draws nothing new", async ({ page }) => {
  await page.goto("/relay?lite=on");
  await expect(page.locator(".room-loader")).toHaveCount(0, { timeout: 10_000 });
  await expect(page.locator(".vdock__ask")).toBeVisible();
  await page.waitForTimeout(2000);
  const cdp = await page.context().newCDPSession(page);
  let frames = 0;
  cdp.on("Page.screencastFrame", (f) => {
    frames++;
    void cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
  });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 20, everyNthFrame: 1 });
  await page.waitForTimeout(2000);
  // It was about 115 while the Ask Skippy orb kept turning.
  expect(frames).toBeLessThan(20);
});
