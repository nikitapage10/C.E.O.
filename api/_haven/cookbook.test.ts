import { describe, expect, it } from "vitest";
import { BY, macros, MORE } from "../../rooms/haven/web/kitchen/cooking.js";
import { recipeOf } from "../../rooms/haven/web/kitchen/book.ts";
// @ts-expect-error plain JS, no types
import { look } from "../../rooms/haven/web/kitchen/acts3d.js";
import { existsSync } from "node:fs";
import { BOOK, withBook } from "./cookbook.ts";
import { fakeMeals } from "./meals.fixture.ts";
import { candidates, dishOf, readMeals } from "./mealShape.ts";

const raw = () => JSON.parse(JSON.stringify(fakeMeals())) as { catalog: Array<Record<string, unknown>>; undo: unknown };

describe("the cookbook's fifty", () => {
  it("are fifty dishes of their own, each with a picture for both sizes", () => {
    expect(BOOK).toHaveLength(50);
    expect(new Set(BOOK.map((m) => m.id)).size).toBe(50);
    for (const m of BOOK) {
      expect(BY[m.id]!.name).toBe(m.name);
      for (const s of ["", "-s"]) expect(existsSync(`apps/world/public/kitchen/${m.id}${s}.webp`), m.id + s).toBe(true);
    }
  });

  it("read back from the store as written, amounts and steps included", () => {
    const f = readMeals(withBook(raw()))!;
    for (const m of BOOK) {
      const got = f.catalog.find((x) => x.id === m.id)!;
      const { steps, ...rest } = got;
      const { steps: wrote, ...want } = m;
      expect(rest).toEqual(want);
      expect(steps.length, m.id).toBeGreaterThanOrEqual(wrote.length);
      expect(steps.join(" "), m.id).not.toMatch(/[{}<>;]|undefined/);
      // Everything the recipe uses is on the shopping list, and the cook view acts it out.
      expect(dishOf(f, got).ingredients, m.id).toHaveLength(BY[m.id]!.ing.length);
      expect(recipeOf(f, got).written, m.id).toBeUndefined();
    }
  });

  it("has a look for every food, so no step shows a nameless dust", () => {
    const dust = look("something nobody has heard of");
    for (const r of MORE) for (const [name] of r.ing) if (!/salt|seasoning/i.test(name)) expect(look(name), `${r.id}: ${name}`).not.toEqual(dust);
  });

  it("counts the protein of a swap", () => {
    const r = BY["smash-burger"]!;
    const now = macros(r, { n: 1, size: 1, heat: 1, sub: { "Burger buns": { to: "Romaine hearts", qty: 0.5, unit: "each", note: "" } } });
    expect(now.c).toBeLessThan(r.c - 40);
  });
});

describe("withBook", () => {
  it("puts his own dishes first and leaves them alone, and adds nothing twice", () => {
    const his = raw();
    const once = withBook(his) as typeof his;
    expect(once.catalog.slice(0, his.catalog.length)).toEqual(his.catalog);
    expect(once.catalog).toHaveLength(his.catalog.length + 50);
    expect(withBook(once)).toEqual(once);
  });

  it("keeps what he made of a dish while its recipe follows the book", () => {
    const his = raw();
    his.catalog.push({ ...BOOK[0]!, minutes: 99, steps: ["Old words."], timesHad: 3, lastHad: "2026-12-30T00:00:00.000Z", passed: true });
    const got = (withBook(his) as typeof his).catalog.filter((m) => m.id === BOOK[0]!.id);
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ minutes: BOOK[0]!.minutes, steps: BOOK[0]!.steps, timesHad: 3, passed: true });
  });

  it("leaves out one he already has under another id, and a kitchen with no plan yet", () => {
    const his = raw();
    his.catalog.push({ ...his.catalog[0], id: "my-butter-chicken", name: "Butter Chicken" });
    expect((withBook(his) as typeof his).catalog.filter((m) => /butter chicken/i.test(String(m.name)))).toHaveLength(1);
    expect(withBook(null)).toBeNull();
    expect(readMeals(withBook({ catalog: [] }))).toBeNull();
  });

  it("never plans the three hour one on its own while anything else is left", () => {
    expect(candidates(readMeals(withBook(raw()))!).at(-1)!.minutes).toBeGreaterThan(90);
  });
});
