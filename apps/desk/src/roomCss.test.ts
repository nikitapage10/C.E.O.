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
