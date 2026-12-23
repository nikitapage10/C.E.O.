// Draws the Haven's surfaces (rooms/haven/web/finish.ts, SHEETS, and surroundings.ts, CITY) as the picture files Safari uses in place of a canvas.
// Run after changing a sheet: node scripts/haven-surfaces.mjs
import { Buffer } from "node:buffer";
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import process from "node:process";
import { build } from "vite";

const { chromium } = createRequire(import.meta.url)("playwright");
const out = "apps/world/public/desk";
const both = {
  name: "sheets",
  resolveId: (id) => (id.endsWith("haven-sheets") ? "\0haven-sheets" : null),
  load: (id) => (id === "\0haven-sheets" ? `export { SHEETS } from "${process.cwd()}/rooms/haven/web/finish.ts"; export { CITY } from "${process.cwd()}/rooms/haven/web/surroundings.ts";` : null),
};
const js = await build({ configFile: false, logLevel: "error", plugins: [both], build: { write: false, lib: { entry: "haven-sheets", formats: ["iife"], name: "F" } } });
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined });
/* global F */
const page = await browser.newPage();
await page.addScriptTag({ content: js[0].output[0].code });
const sheets = await page.evaluate(() => Object.entries({ ...F.SHEETS, ...F.CITY }).map(([name, draw]) => [name, draw().toDataURL("image/webp", 0.86)]));
await browser.close();
for (const [name, url] of sheets) {
  const bytes = Buffer.from(url.split(",")[1], "base64");
  writeFileSync(`${out}/haven-${name}.webp`, bytes);
  process.stdout.write(`${name} ${Math.round(bytes.length / 1024)} KB\n`);
}
