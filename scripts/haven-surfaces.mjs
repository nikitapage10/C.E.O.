// Draws the Haven's surfaces (rooms/haven/web/finish.ts, SHEETS) as the picture files Safari uses in place of a canvas.
// Run after changing a sheet: node scripts/haven-surfaces.mjs
import { Buffer } from "node:buffer";
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import process from "node:process";
import { build } from "vite";

const { chromium } = createRequire(import.meta.url)("playwright");
const out = "apps/world/public/desk";
const js = await build({ configFile: false, logLevel: "error", build: { write: false, lib: { entry: "rooms/haven/web/finish.ts", formats: ["iife"], name: "F" } } });
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined });
/* global F */
const page = await browser.newPage();
await page.addScriptTag({ content: js[0].output[0].code });
const sheets = await page.evaluate(() => Object.entries(F.SHEETS).map(([name, draw]) => [name, draw().toDataURL("image/webp", 0.86)]));
await browser.close();
for (const [name, url] of sheets) {
  const bytes = Buffer.from(url.split(",")[1], "base64");
  writeFileSync(`${out}/haven-${name}.webp`, bytes);
  process.stdout.write(`${name} ${Math.round(bytes.length / 1024)} KB\n`);
}
