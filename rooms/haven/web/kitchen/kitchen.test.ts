import { describe, expect, it } from "vitest";
import { applyEdit, needsOf, readEdit, readMeals, type MealEdit, type MealsFile } from "../../../../api/_haven/mealShape.ts";
import { fakeMeals } from "../../../../api/_haven/meals.fixture.ts";
import { looseOf, portionsEdit, recipeOf, servedOf, shopName, subEdits } from "./book.ts";
import { BY, groupsOf, lines, picsOf, RECIPES, standIns, type Plan } from "./cooking.js";
import { orderOf } from "./order.ts";
import { hear } from "./hear.ts";
import { fillOf, mondayOf, plateOf, repeatOf, todayIn, usedUp } from "./week.ts";

const NOW = Date.parse("2026-11-11T18:00:00Z");
const plain = (id: string): Plan => ({ n: 1, size: 1, heat: BY[id]!.heat, sub: {} });

/** The edits as the server takes them: through its own reader, one after another. */
function after(f: MealsFile, ...edits: MealEdit[]): MealsFile {
  for (const e of edits) {
    const read = readEdit(JSON.parse(JSON.stringify(e)));
    expect(read, JSON.stringify(e)).not.toBeNull();
    const got = applyEdit(f, read!, NOW);
    if (!got.ok) throw new Error(`${got.error}: ${JSON.stringify(e)}`);
    f = readMeals(JSON.parse(JSON.stringify(got.file)))!;
  }
  return f;
}

/** The made-up plan with one dish the recipe book knows, on Wednesday. */
function withBook(): MealsFile {
  const raw = JSON.parse(JSON.stringify(fakeMeals()));
  const r = BY["gochujang-beef"]!;
  raw.catalog.push({ ...raw.catalog[0], id: r.id, name: "Gochujang beef bowls", photo: null, parts: [{ role: "protein", option: "ground-beef", alts: [] }], ingredients: r.ing.slice(1).map(([item, qty, unit]) => ({ item: shopName(item), qty, unit })) });
  return after(readMeals(raw)!, { op: "table", put: [{ day: "wed", course: "dinner", meal: r.id }] });
}

describe("the steps and their pictures", () => {
  it("numbers every line of every step on a picture, in order, with three pictures at most", () => {
    for (const r of RECIPES)
      for (const n of [1, 3])
        for (const g of groupsOf(r, { ...plain(r.id), n })) {
          const pics = picsOf(g);
          expect(pics.length).toBeLessThanOrEqual(3);
          expect(pics.flatMap((p) => p.on), `${r.id}: ${g.title}`).toEqual(g.lines.map((_, i) => i));
          for (const p of pics) expect(p.plays.flatMap((x) => x.on)).toEqual(p.on);
        }
  });

  it("keeps steps few, lines short and semicolons out", () => {
    for (const r of RECIPES) {
      const gs = groupsOf(r, plain(r.id));
      expect(gs.length, r.id).toBeLessThanOrEqual(6);
      for (const g of gs) {
        expect(g.lines.length).toBeLessThanOrEqual(6);
        for (const l of g.lines) expect(l.t + l.cue).not.toContain(";");
      }
    }
  });

  it("says what goes in whenever something goes in, so the picture isn't just water", () => {
    for (const r of RECIPES)
      for (const g of groupsOf(r, plain(r.id)))
        for (const l of g.lines) if (l.act && /^(add|panadd|potadd|coat)$/.test(l.act.a)) expect(l.act.of, `${r.id}: ${l.t}`).not.toHaveLength(0);
  });

  it("writes the steps again without what's left out", () => {
    const r = BY["gochujang-beef"]!;
    const words = (p: Plan) => groupsOf(r, p).flatMap((g) => g.lines.map((l) => l.t)).join(" ");
    expect(words(plain(r.id))).toContain("{Garlic");
    expect(words({ ...plain(r.id), sub: { Garlic: "out" } })).not.toContain("{Garlic");
  });
});

describe("between the plan and the cooking", () => {
  it("acts out a dish the book knows, and shows any other in its own words", () => {
    const f = withBook();
    expect(servedOf(f, f.week!.slots[2]!, "dinner")!.recipe.written).toBeUndefined();
    const own = recipeOf(f, f.catalog.find((m) => m.id === "beef-bowl")!);
    expect(own.written).toHaveLength(5);
    const lines0 = groupsOf(own, { n: 1, size: 1, heat: 0, sub: {} })[0]!.lines.map((l) => l.t);
    expect(lines0.join(" ")).not.toContain(";");
    expect(lines0.at(-1)).toBe("Rest 5 min off the heat.");
  });

  it("turns a swap into plan edits that read back as the same swap, and undoes it", () => {
    let f = withBook();
    const beef = standIns("Ground beef", "protein").find((o) => o.to === "Sirloin")!;
    f = after(f, ...subEdits(f, f.week!.slots[2]!, "dinner", "Ground beef", beef, false));
    const garlic = standIns("Garlic", "more")[0]!;
    f = after(f, ...subEdits(f, f.week!.slots[2]!, "dinner", "Garlic", garlic, false), ...subEdits(f, f.week!.slots[2]!, "dinner", "Kimchi", "out", false));
    const { recipe, plan } = servedOf(f, f.week!.slots[2]!, "dinner")!;
    const by = Object.fromEntries(lines(recipe, plan).map((l) => [l.name, l]));
    expect(by["Ground beef"]!.now).toBe("Sirloin");
    expect(by.Garlic!.now).toBe(garlic.to);
    expect(by.Kimchi!.out).toBe(true);
    const buy = needsOf(f, 2).filter((n) => n.meals.includes("gochujang-beef")).map((n) => n.item);
    expect(buy).toContain("Sirloin steak");
    expect(buy).not.toContain("Kimchi");
    for (const name of ["Ground beef", "Garlic", "Kimchi"]) f = after(f, ...subEdits(f, f.week!.slots[2]!, "dinner", name, null, false));
    expect(servedOf(f, f.week!.slots[2]!, "dinner")!.plan.sub).toEqual({});
  });

  it("cooks one more and tomorrow's lunch is done, and leaves a finalized week finalized while cooking", () => {
    let f = after(withBook(), { op: "night", day: "thu", skipLunch: "skip" }, { op: "confirm" });
    f = after(f, portionsEdit("wed", "dinner", 2, true));
    expect(f.week!.confirmedAt).not.toBeNull();
    expect(plateOf(f, f.week!.slots[3]!, "lunch")).toMatchObject({ kind: "left", from: "wed" });
    f = after(f, portionsEdit("wed", "dinner", 1, true));
    expect(plateOf(f, f.week!.slots[3]!, "lunch").kind).toBe("open");
  });

  it("opens a dish off the rack in the version he keeps", () => {
    let f = withBook();
    f = after(f, { op: "customize", day: "wed", portion: 1.25 }, { op: "keep", day: "wed", course: "dinner", on: true });
    expect(looseOf(f, f.catalog.find((m) => m.id === "gochujang-beef")!).plan.size).toBe(1.25);
  });
});

describe("the table", () => {
  it("moves a plate, trades two, and takes one off", () => {
    let f = fakeMeals();
    const [mon, tue] = [f.week!.slots[0]!.meal, f.week!.slots[1]!.meal];
    f = after(f, { op: "move", from: { day: "mon", course: "dinner" }, to: { day: "tue", course: "dinner" } });
    expect([f.week!.slots[0]!.meal, f.week!.slots[1]!.meal]).toEqual([tue, mon]);
    f = after(f, { op: "night", day: "tue", skipDinner: "skip" }, { op: "move", from: { day: "mon", course: "dinner" }, to: { day: "tue", course: "dinner" } });
    expect(plateOf(f, f.week!.slots[0]!, "dinner").kind).toBe("open");
    expect(plateOf(f, f.week!.slots[1]!, "dinner")).toMatchObject({ kind: "dish", meal: { id: tue } });
  });

  it("rolls on to this week with an empty table, and brings last week back on the places still open", () => {
    let f = after(fakeMeals(), { op: "this-week", start: "2026-11-23" });
    expect(f.week!.start).toBe("2026-11-23");
    expect(f.week!.slots.slice(0, 5).every((s) => plateOf(f, s, "dinner").kind === "open")).toBe(true);
    const put = repeatOf(f, 3);
    expect(put.every((p) => !["mon", "tue", "wed"].includes(p.day))).toBe(true);
    expect(put.find((p) => p.day === "fri" && p.course === "dinner")!.meal).toBe("katsu");
    f = after(f, { op: "table", put, only: "open" });
    expect(plateOf(f, f.week!.slots[4]!, "dinner")).toMatchObject({ kind: "dish", meal: { id: "katsu" } });
  });

  it("fills only open places from today on, with no dish twice", () => {
    const f = after(fakeMeals(), { op: "this-week", start: "2026-11-23" }, { op: "table", put: [{ day: "thu", course: "dinner", meal: "tacos" }] });
    const put = fillOf(f, 2);
    expect(put.length).toBeGreaterThan(2);
    expect(put.some((p) => (p.day === "thu" && p.course === "dinner") || p.day === "mon" || p.day === "tue")).toBe(false);
    expect(new Set([...put.map((p) => p.meal), "tacos"]).size).toBe(put.length + 1);
  });

  it("knows the day, and what cooking used up", () => {
    const wed = new Date(2026, 10, 11, 20);
    expect(mondayOf(wed)).toBe("2026-11-09");
    expect([todayIn("2026-11-09", wed), todayIn("2026-11-16", wed), todayIn("2026-10-05", wed)]).toEqual([2, -1, 7]);
    const f = after(withBook(), { op: "stock", set: { "ground beef 85/15": 2, kimchi: 2 } });
    expect(usedUp(f, "wed", "dinner")).toMatchObject({ Kimchi: 0 });
  });
});

describe("what he says at the counter", () => {
  const r = BY["gochujang-beef"]!;
  const L = lines(r, plain(r.id));
  it("reads several changes in one line", () => {
    const h = hear("no kimchi, make it for 3 and a bit milder", L, 1);
    expect(h).toMatchObject({ n: 3, heat: 0, subs: [{ name: "Kimchi", to: "out" }] });
  });
  it("swaps, sets a timer, turns the page, and leaves the rest to Skippy", () => {
    expect(hear("use shrimp instead", L, 1).subs[0]).toMatchObject({ name: "Ground beef", to: { to: "Shrimp" } });
    expect(hear("set a timer for 8 minutes", L, 1)).toMatchObject({ timer: 8, subs: [] });
    expect(hear("set a timer for 8 minutes", L, 1).n).toBeUndefined();
    expect(hear("next", L, 1).go).toBe(1);
    expect(hear("what wine goes with this", L, 1)).toMatchObject({ did: [], subs: [] });
  });
});

describe("hands-free", () => {
  it("takes a few short commands on their own, and nothing else that's said in a kitchen", () => {
    for (const said of ["Next", "next step", "OK, next.", "done"]) expect(orderOf(said)).toEqual({ do: "next" });
    expect(orderOf("go back")).toEqual({ do: "back" });
    expect(orderOf("read it to me")).toEqual({ do: "read" });
    expect(orderOf("start the timer")).toEqual({ do: "timer" });
    expect(orderOf("set a timer for ten minutes")).toEqual({ do: "timer", minutes: 10 });
    expect(orderOf("8 minute timer")).toEqual({ do: "timer", minutes: 8 });
    expect(orderOf("stop")).toEqual({ do: "hush" });
    expect(orderOf("how long left")).toEqual({ do: "left" });
    for (const said of ["what are you doing next weekend", "I'll be back in a minute", "no garlic", "that's done well", "stop it with that", ""]) expect(orderOf(said)).toBeNull();
  });
  it("takes anything after his name", () => {
    expect(orderOf("Hey Skippy, no garlic")).toEqual({ do: "tell", text: "no garlic" });
    expect(orderOf("Skippy, next")).toEqual({ do: "next" });
    expect(orderOf("skippy how do I know the steak is done")).toEqual({ do: "tell", text: "how do i know the steak is done" });
    expect(orderOf("Skippy")).toBeNull();
    // How a phone often hears his name.
    expect(orderOf("stupid can you make it milder")).toEqual({ do: "tell", text: "can you make it milder" });
    expect(orderOf("stupid knife")).toBeNull();
  });
});
