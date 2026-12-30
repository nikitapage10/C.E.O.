/* global process, console, window, document, performance, requestAnimationFrame, WebGL2RenderingContext, PerformanceObserver, SIM */
/**
 * Opens pages of a built, signed-in site as if the graphics driver took MS for every shader program, in turn, the way
 * Windows does for the big ones, and prints how long each page stood still for one and which it was (docs/ROOMS.md,
 * "The first open after an update"). Usage: B=http://localhost:4173 MS=300 node scripts/slow-driver.mjs /annex,/senate
 * WAIT ms per page, N rows shown, D=1 lists the shadow programs, OUT folder for the screenshots.
 */
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const B = process.env.B ?? "http://localhost:4173",
  MS = +(process.env.MS ?? 300),
  W = +(process.env.WAIT ?? 25000),
  L = process.env.L ?? "n";
const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
for (const p0 of process.argv[2].split(",")) {
  const ctx = await b.newContext({
    viewport: { width: 900, height: 600 },
    userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36",
  });
  const p = await ctx.newPage();
  const errs = [];
  p.on("pageerror", (e) => errs.push(e.message));
  p.on("console", (m) => m.type() == "error" && errs.push(m.text().slice(0, 300)));
  await p.addInitScript((MS) => {
    const S = (window.SIM = { links: 0, frozen: 0, waits: [], long: 0, by: {}, last: 0 });
    const P = WebGL2RenderingContext.prototype,
      at = new WeakMap(),
      src = new WeakMap(),
      names = new WeakMap(),
      cache = new Map();
    let free = 0;
    const ge = P.getExtension;
    P.getExtension = function (n) {
      return n === "KHR_parallel_shader_compile" ? { COMPLETION_STATUS_KHR: 0x91b1 } : ge.call(this, n);
    };
    const ss = P.shaderSource;
    P.shaderSource = function (x, t) {
      src.set(x, t);
      return ss.call(this, x, t);
    };
    const as = P.attachShader;
    P.attachShader = function (q, x) {
      names.set(q, (names.get(q) ?? "") + (src.get(x) ?? ""));
      return as.call(this, q, x);
    };
    const l = P.linkProgram;
    P.linkProgram = function (q) {
      S.links++;
      if (/DEPTH_PACKING/.test(names.get(q)))
        (S.d ??= []).push(
          [
            Math.round(performance.now()),
            names.get(q).length,
            (names.get(q).match(/#define \w+( \w+)?/g) || [])
              .filter((x) => /USE_|SIDED|CLIP|ALPHA|FLIP|INST/.test(x))
              .map((x) => x.slice(8))
              .join(","),
          ].join(" "),
        );
      const n = names.get(q);
      const now = performance.now();
      if (cache.has(n)) {
        at.set(q, cache.get(n));
        S.dup = (S.dup ?? 0) + 1;
      } else {
        free = Math.max(free, now) + MS;
        at.set(q, free);
        cache.set(n, free);
      }
      S.last = free;
      return l.call(this, q);
    };
    const need = (q, why) => {
      const t = at.get(q);
      if (!t) return;
      const now = performance.now();
      if (now < t) {
        S.frozen += t - now;
        const n = names.get(q);
        const nm = /SHADER_NAME (\w+)/.exec(n)?.[1] ?? "?";
        const k =
          nm +
          " " +
          (/DEPTH_PACKING|vHighPrecisionZW/.test(n) ? "depth " : "") +
          (/TONE_MAPPING\b/.test(n) ? "tone " : "") +
          n.length +
          " " +
          why +
          " " +
          (n.match(/#define \w+( \w+)?/g) || [])
            .filter((x) => /USE_|SIDED|CLIP|ALPHA|FLIP/.test(x))
            .map((x) => x.slice(8))
            .join(",") +
          (window.TRACE ? " " + new Error().stack.split("\n").slice(3, 9).join("|") : "");
        S.waits.push([Math.round(now), Math.round(t - now), k]);
        while (performance.now() < t);
      }
      at.delete(q);
    };
    const gp = P.getProgramParameter;
    P.getProgramParameter = function (q, e) {
      if (e === 0x91b1) {
        const t = at.get(q);
        return !t || performance.now() >= t;
      }
      need(q, "param");
      return gp.call(this, q, e);
    };
    for (const f of ["getProgramInfoLog", "getUniformLocation", "getActiveUniform", "getAttribLocation", "useProgram"]) {
      const o = P[f];
      P[f] = function (q, ...a) {
        if (q) need(q, f);
        return o.call(this, q, ...a);
      };
    }
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) S.long += e.duration;
    }).observe({ entryTypes: ["longtask"] });
    const sel = () => {
      const r = document.querySelector(".room-loader,.rl,[class*=loader]");
      if (!r && !S.up && document.querySelector("canvas")) S.up = Math.round(performance.now());
      requestAnimationFrame(sel);
    };
    requestAnimationFrame(sel);
  }, MS);
  await p.goto(B + p0);
  await p.waitForTimeout(W);
  const s = await p.evaluate(() => SIM);
  console.log("\n##", p0, "links", s.links, "same", s.dup ?? 0, "frozen", Math.round(s.frozen) + "ms", "last built", Math.round(s.last), "cover off", s.up);
  for (const w of s.waits.slice(0, +(process.env.N ?? 25))) console.log("  ", ...w);
  if (process.env.D) console.log("  D", (s.d ?? []).join("\n    "));
  if (errs.length) console.log("  ERR", [...new Set(errs)].slice(0, 4).join("\n      "));
  await p.screenshot({ path: `${process.env.OUT ?? "/tmp"}/${L}${p0.replace(/\W/g, "_")}.jpg`, type: "jpeg", quality: 80 });
  await ctx.close();
}
await b.close();
