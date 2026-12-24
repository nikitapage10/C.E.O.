import { expect, it } from "vitest";
import { rowsOf, together } from "./amounts.ts";
import type { Ev } from "./calendar.ts";
import { nextOf, placeOf, plansOf, startOf, wayTo } from "./plans.ts";

/** Made-up plans and groceries. */
const ev = (n: string, a: number, b: number): Ev => ({ id: n, d: "2026-10-14", a, b, n, c: "busy" });

it("folds the drives into the plan they are for, by name or by the hour, and never into someone's flight", () => {
  const day = [ev("Alex's flight to Lakeside", 17, 21.5), ev("Drive to Lakeside to pick up Alex", 20.6, 21.5), ev("Pick up Alex", 21.5, 22), ev("Drive back from Pick up Alex", 22, 23)];
  const got = plansOf(day);
  expect(got.map((p) => [p.e.n, p.leave, p.home, p.theirs])).toEqual([["Alex's flight to Lakeside", null, null, true], ["Pick up Alex", 20.6, 23, false]]);
  expect(nextOf(got, 16)?.e.n).toBe("Pick up Alex");
  expect(startOf(got[1]!)).toBe(20.6);
  expect(nextOf(plansOf(day.slice(0, 1)), 16)?.e.n).toBe("Alex's flight to Lakeside");
});
it("keeps a drive that is for nothing else, and a plan of his own that names somebody", () => {
  expect(plansOf([ev("Drive to the lake", 9, 11), ev("Lunch", 13, 14)]).map((p) => [p.e.n, p.leave])).toEqual([["Drive to the lake", null], ["Lunch", null]]);
  expect(plansOf([ev("Sam's birthday dinner", 19, 21)])[0]!.theirs).toBe(false);
});
it("lists each thing once with its amounts added up", () => {
  const rows = rowsOf(["Butter (6 tbsp)", "Chicken breast (1½ lb)", "butter (2 tbsp)", "Chicken breast (2¼ lb)", "Garlic (1 head)", "Garlic (2 heads)", "Rice", "Greek yogurt (¾ cup)", "Greek yogurt, 32 oz (½ tub)"].map((name, i) => ({ id: i, name })));
  expect(rows.map((r) => r.name)).toEqual(["Butter (8 tbsp)", "Chicken breast (3¾ lb)", "Garlic (3 heads)", "Rice", "Greek yogurt (¾ cup)", "Greek yogurt, 32 oz (½ tub)"]);
  expect(rows[0]!.all.map((x) => x.id)).toEqual([0, 2]);
  expect([together(["1 cup", "2 tbsp"]), together(["⅓ cup", "⅔ cup"]), together(["a pinch", "1"]), together(["3", "2"])]).toEqual(["1 cup and 2 tbsp", "1 cup", "1 and a pinch", "5"]);
});
it("finds the way to a plan's place, never to a video call", () => {
  expect([placeOf({ n: "Pick up Alex at Lakeside (LK 204)" }, true), placeOf({ n: "Pick up Alex at Lakeside" }), placeOf({ n: "Call", where: "https://example.com/x" }), placeOf({ n: "Dinner", where: "Corner table" })]).toEqual(["Lakeside", "", "", "Corner table"]);
  expect(wayTo("A & B", true)).toBe("https://maps.apple.com/?daddr=A%20%26%20B&dirflg=d");
});
