// Draws the Pets page's pictures (rooms/haven/web/PetsStill.tsx), which stand in for its 3D where that is too much for the machine.
// They come from the page's own stage, at rest and with no reading on them. Run after changing the stage, a machine or how
// Myshka sits: node scripts/pets-stills.mjs [the start of a picture's name]
import { Buffer } from "node:buffer";
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import process from "node:process";
import { URL } from "node:url";
import { build } from "vite";

const { chromium } = createRequire(import.meta.url)("playwright");
const out = "apps/world/public/desk/haven";
const entry = {
  name: "stage",
  resolveId: (id) => (id.endsWith("pets-stage") ? "\0pets-stage" : null),
  load: (id) => (id === "\0pets-stage" ? `export { PetStage } from "${process.cwd()}/rooms/haven/web/petStage.ts"; export { SHOTS, WALL_VIEW, NICHE_VIEW } from "${process.cwd()}/rooms/haven/web/petStills.ts";` : null),
};
const js = await build({ configFile: false, logLevel: "error", plugins: [entry], define: { "process.env.NODE_ENV": '"production"', "import.meta.env.BASE_URL": '"/"' }, build: { write: false, lib: { entry: "pets-stage", formats: ["iife"], name: "P" } } });
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage();
page.on("pageerror", (e) => process.stderr.write(`${e.message}\n`));
await page.route("http://stage.test/**", (r) => {
  const path = new URL(r.request().url()).pathname;
  return path === "/" ? r.fulfill({ contentType: "text/html", body: "<!doctype html><body style='margin:0'>" }) : r.fulfill({ path: `apps/world/public${path}` });
});
await page.goto("http://stage.test/");
await page.addScriptTag({ content: js[0].output[0].code });
/* global P, document, setTimeout */
for (const name of (await page.evaluate(() => Object.keys(P.SHOTS))).filter((n) => n.startsWith(process.argv[2] ?? ""))) {
  const url = await page.evaluate(async (name) => {
    // The same glance in every picture, so two of them can lie side by side with him in the middle.
    let seed = 7;
    Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const shot = P.SHOTS[name], v = shot.booth ? P.NICHE_VIEW : P.WALL_VIEW, cv = document.createElement("canvas");
    Object.assign(cv.style, { width: `${v.w}px`, height: `${v.h}px`, display: "block" });
    document.body.replaceChildren(cv);
    const s = new P.PetStage(cv, { onPick() {}, onSwipe() {} }, true);
    s.setInsets(v);
    s.set(shot.states);
    s.setFocus(shot.booth);
    // Shut, as the page shows it: what is inside is a reading.
    if (shot.booth) s.machines[shot.booth].open(false);
    for (let i = 0; i < 400 && !s.cat; i++) await new Promise((r) => setTimeout(r, 25));
    if (!s.cat) throw new Error("Myshka didn't load");
    s.gl.setPixelRatio(1);
    s.gl.setSize(v.w, v.h, false);
    await s.gl.compileAsync(s.scene, s.cam);
    seed = 7;
    s.settle(1);
    s.settle(0.1);
    const url = cv.toDataURL("image/webp", 0.84);
    s.dispose();
    return url;
  }, name);
  const bytes = Buffer.from(url.split(",")[1], "base64");
  writeFileSync(`${out}/pets-${name}.webp`, bytes);
  process.stdout.write(`${name} ${Math.round(bytes.length / 1024)} KB\n`);
}
await browser.close();
