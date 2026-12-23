import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";

/**
 * A room that wears the flow kit's classes asks for its styles itself. The Haven once had them only because another
 * page happened to bring them, and lost its margins the day that page stopped (2026-12-23).
 */
const ROOMS = fileURLToPath(new URL("../../../../rooms", import.meta.url));
const sources = (dir: string): string[] => readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".tsx") && !f.includes("node_modules")).map((f) => readFileSync(join(dir, f), "utf8"));

describe("the flow kit's styles", () => {
  for (const room of readdirSync(ROOMS, { withFileTypes: true }).filter((d) => d.isDirectory()))
    test(`${room.name} brings what it wears`, () => {
      const all = sources(join(ROOMS, room.name));
      const wears = all.some((s) => /className=[^>]*["'` ]fl-[a-z]/.test(s));
      if (wears) expect(all.some((s) => s.includes('"@ceo/desk/flow/index.ts"')), `rooms/${room.name} uses fl- classes: import "@ceo/desk/flow/index.ts" in its page`).toBe(true);
    });
});
