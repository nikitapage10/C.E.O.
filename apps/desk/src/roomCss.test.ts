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

/**
 * The same between rooms: the Hall was thrown out of place after Frontier had been open, because both began their class
 * names with `fr-`. A rule may only reach another room's page if it names nothing but the Desk's own shared classes.
 */
it("no room styles another room's class names", () => {
  const sheets = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? sheets(join(dir, f)) : f.endsWith(".css") ? [join(dir, f)] : []));
  /** The selectors of a sheet: inside @media and the like too, but not those nested in another rule, which that rule already keeps in. */
  const selectors = (file: string): string[] => {
    const out: string[] = [], open: string[] = [];
    let at = "";
    for (const c of readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "")) {
      if (c === "{") {
        const s = at.trim();
        if (!s.startsWith("@") && open.every((o) => /^@(media|supports|container|layer)/.test(o))) out.push(...s.split(/,(?![^([]*[)\]])/));
        open.push(s);
      } else if (c === "}") open.pop();
      at = /[{};]/.test(c) ? "" : at + c;
    }
    return out;
  };
  const classes = (s: string) => [...s.matchAll(/\.([a-zA-Z][\w-]*)/g)].map((m) => m[1]!);
  const shared = new Set(sheets(fileURLToPath(new URL(".", import.meta.url))).flatMap(selectors).flatMap(classes));
  shared.delete("wt-sheet"); // the Archive's own, only placed by the phone's bar
  const rooms = readdirSync(ROOMS).filter((r) => statSync(join(ROOMS, r)).isDirectory()).map((room) => {
    // What names its own room's root (data-room) stays in that room by itself.
    const rules = sheets(join(ROOMS, room)).flatMap(selectors).filter((s) => !s.includes(`[data-room="${room}"]`)).map((sel) => ({ sel: sel.trim(), own: classes(sel).filter((c) => !shared.has(c)) })).filter((r) => r.own.length > 0);
    return { room, rules, names: new Set(rules.flatMap((r) => r.own)) };
  });
  expect(rooms.find((r) => r.room === "frontier")!.names.size).toBeGreaterThan(20);
  const clashes = rooms.flatMap((a) => rooms.filter((b) => b !== a).flatMap((b) => a.rules.filter((r) => r.own.every((c) => b.names.has(c))).map((r) => `${a.room} reaches ${b.room}: ${r.sel}`)));
  expect(clashes).toEqual([]);
});
