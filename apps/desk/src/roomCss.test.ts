import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

/**
 * A phone loads a room's files only when it is opened (Desk.tsx, `prefetchTabs`), so a room can't lean on a style
 * another room happened to bring. One that draws with the flow kit's page classes loads the kit itself.
 */
const ROOMS = fileURLToPath(new URL("../../../rooms", import.meta.url));
const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : /(?<!\.test)\.tsx?$/.test(f) ? [join(dir, f)] : []));

it("a room that uses the flow kit's page classes loads flow.css itself", () => {
  const missing = readdirSync(ROOMS).filter((room) => {
    const text = files(join(ROOMS, room)).map((f) => readFileSync(f, "utf8"));
    return text.some((t) => /className=[^>]*\bfl-(page|stage|eyb)\b/.test(t)) && !text.some((t) => /(?:from|import) "[^"]*flow(?:\/index\.ts|\.css)"/.test(t));
  });
  expect(missing).toEqual([]);
});

/**
 * Styles stay loaded when a page is left. The Kitchen draws with short class names of its own (`pl` a plate, `sh` the
 * shopping page), all inside `.kt`, so another Haven page that styled the same names changed its plates once that page
 * had been open. Every other Haven page starts its class names with its own prefix, its root's too (`pl-root`).
 */
it("no other Haven page styles the Kitchen's short class names", () => {
  const web = join(ROOMS, "haven/web");
  const css = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const classes = (s: string) => [...s.matchAll(/\.([a-zA-Z][\w-]*)/g)].map((m) => m[1]!);
  const kitchen = new Set(classes(css(join(web, "kitchen/kitchen.css")).replace(/\{[^{}]*\}/g, " ")).filter((c) => !c.includes("-")));
  expect(kitchen.size).toBeGreaterThan(20);
  const sheets = readdirSync(web).filter((f) => f.endsWith(".css"));
  const clashes = sheets.flatMap((f) =>
    [...css(join(web, f)).matchAll(/([^{};]+)\{/g)]
      .filter((m) => !m[1]!.includes("@"))
      .flatMap((m) => m[1]!.split(","))
      .filter((s) => { const c = classes(s); return c.length > 0 && c.every((x) => kitchen.has(x)); })
      .map((s) => `${f}: ${s.trim()}`),
  );
  expect(clashes).toEqual([]);
});
