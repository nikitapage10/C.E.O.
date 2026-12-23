// Takes the package room's pictures (rooms/haven/web/Parcel.tsx) from its own 3D scene (packageScene.ts): the lobby as the
// phone and the light version open on it, one open locker face on, its door, and the package room's shelves. Nothing real
// is in them. Run after changing the scene's look: node scripts/package-stills.mjs
import { Buffer } from "node:buffer";
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import process from "node:process";
import { build } from "vite";

const { chromium } = createRequire(import.meta.url)("playwright");
const out = "apps/world/public/desk";
const entry = {
  name: "stills",
  resolveId: (id) => (id.endsWith("package-stills") ? "\0package-stills" : null),
  load: (id) => (id === "\0package-stills" ? `export * from "${process.cwd()}/rooms/haven/web/packageScene.ts";` : null),
};
const js = await build({ configFile: false, logLevel: "error", define: { "process.env.NODE_ENV": "\"production\"" }, plugins: [entry], build: { write: false, lib: { entry: "package-stills", formats: ["iife"], name: "P" } } });
const font = readFileSync("node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2").toString("base64");
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined, args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ deviceScaleFactor: 1 });
page.on("pageerror", (e) => process.stderr.write(`${e.message}\n`));
await page.addStyleTag({ content: `@font-face{font-family:"Geist Variable";font-weight:100 900;src:url(data:font/woff2;base64,${font})}canvas{display:block}` });
await page.addScriptTag({ content: js[0].output[0].code });
/* global P, document */
const shots = await page.evaluate(async () => {
  await document.fonts.load('600 40px "Geist Variable"');
  const parcel = (box) => ({ id: "x", kiosk: "A", box, size: "M", code: null, place: "", carrier: "", when: "" });
  /** The scene on a canvas of this size, with `parcels` in place and nothing in the hand. */
  const stage = async (w, h, parcels = []) => {
    const el = document.body.appendChild(document.createElement("canvas"));
    el.style.cssText = `width:${w}px;height:${h}px`;
    const s = await P.PackageScene.open(el, { onPick() {} }, true, true, () => true);
    s.setShown(false);
    s.set(parcels, null, false);
    s.settle(0.2);
    return s;
  };
  const take = (s, q) => {
    s.draw(true);
    const url = s.el.toDataURL("image/webp", q);
    s.dispose();
    s.el.remove();
    return url;
  };
  /** Stands face on to a spot, `across` units of it filling the width. */
  const face = (s, x, y, z, across, back = 9) => {
    s.cam.clearViewOffset();
    s.cam.fov = (Math.atan(across / 2 / back / s.cam.aspect) * 360) / Math.PI;
    s.cam.position.set(x, y, z + back);
    s.cam.lookAt(x, y, z);
    s.cam.updateProjectionMatrix();
    s.key.position.set(x - 2.6, 6.2, z + 6.6);
    s.key.target.position.set(x, 1.5, z);
    s.key.target.updateMatrixWorld();
  };
  const got = {};
  got["lobby"] = take(await stage(780, 1240), 0.74);
  got["lobby-wide"] = take(await stage(1280, 960), 0.74);
  {
    // A box in the middle of the bank, at chest height, wider than it is high.
    const slots = P.slotsOf();
    const n = Array.from({ length: 60 }, (_, i) => String(i + 1)).find((b) => {
      const q = slots[P.doorsFor([parcel(b)], slots).get("x")];
      return q.x < -2 && q.x > -7 && q.y > 1.2 && q.y < 2.1 && q.h < 0.8;
    });
    const s = await stage(960, 1200, [parcel(n)]);
    const k = s.kept.get("x"), at = s.slots[k.slot];
    k.body.visible = k.door.hinge.visible = false;
    s.strip.position.set(at.x, at.y + at.h * 0.3, 0.16);
    s.strip.intensity = 1.6;
    face(s, at.x, at.y, 0, 3.06);
    got["locker"] = take(s, 0.8);
    const h = at.h;
    const d = await stage(520, Math.round((520 * h) / 1.02));
    face(d, at.x, at.y, 0.025, 1.002);
    got["door"] = take(d, 0.84);
    got.size = `${1.02 / h}`;
  }
  {
    const s = await stage(960, 1200, [parcel(null)]);
    const b = s.kept.get("x").body;
    b.visible = false;
    face(s, -9.95, b.position.y, b.position.z, 2.5, 5.2);
    got["shelf"] = take(s, 0.8);
  }
  return got;
});
await browser.close();
for (const [name, url] of Object.entries(shots)) {
  if (name === "size") {
    process.stdout.write(`the door is ${url} as wide as it is high\n`);
    continue;
  }
  const bytes = Buffer.from(url.split(",")[1], "base64");
  writeFileSync(`${out}/packages-${name}.webp`, bytes);
  process.stdout.write(`${name} ${Math.round(bytes.length / 1024)} KB\n`);
}
