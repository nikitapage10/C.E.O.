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
  expect(await state(page)).toMatchObject({ lite: false, still: false });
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
