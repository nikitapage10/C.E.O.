import { describe, expect, it } from "vitest";
import { inPlace, readBasket } from "./basket.ts";
import type { Need } from "../meals.ts";
import { toPick } from "./Shop.tsx";

const same = (x: string) => x;
const need = (item: string, qty: number, unit: Need["unit"]) => ({ item, qty, unit, low: false, meals: [] });

describe("the basket on a phone", () => {
  it("keeps a picked thing where it stood, and lets it be open again", () => {
    const seen: string[] = [];
    inPlace(seen, ["beef", "steak", "lime"], [], same);
    expect(inPlace(seen, ["beef", "lime"], ["steak"], same)).toEqual([{ x: "beef", got: false }, { x: "steak", got: true }, { x: "lime", got: false }]);
    expect(inPlace(seen, ["beef", "steak", "lime"], ["steak"], same).every((r) => !r.got)).toBe(true);
  });
  it("forgets an old trip and anything it can't read", () => {
    const p = { key: "x", at: 1_000_000_000, item: { id: "x", name: "Soap" } };
    expect(readBasket(JSON.stringify([p]), p.at + 60_000)).toHaveLength(1);
    expect(readBasket(JSON.stringify([p]), p.at + 5 * 3_600_000)).toEqual([]);
    expect(readBasket("{nope", 0)).toEqual([]);
    expect(readBasket(JSON.stringify([null, { key: "y", at: 9e15 }]), 0)).toEqual([]);
  });
  it("counts garlic by the head, as it's sold", () => {
    expect(toPick(need("Garlic", 18, "clove"))).toBe("2 heads");
    expect(toPick(need("Garlic", 4, "clove"))).toBe("1 head");
    expect(toPick(need("Garlic", 2, "tbsp"))).toBe("2 tbsp");
  });
});
