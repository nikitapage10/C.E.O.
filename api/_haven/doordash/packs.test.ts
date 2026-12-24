import { describe, expect, it } from "vitest";
import { shopLine } from "../mealShape.ts";
import { amountOf, amountText, askName, packsFor, weightFor } from "./packs.ts";

describe("from a Kitchen list line to what DoorDash is asked for", () => {
  it("asks for the thing without its amount or commas, and leaves his own words alone", () => {
    expect(askName("Ground beef 85/15 (1½ lb)")).toBe("Ground beef 85/15");
    expect(askName("Chicken thighs, boneless (2¼ lb)")).toBe("Chicken thighs boneless");
    expect(askName("Limes (3)")).toBe("Limes");
    expect(askName("Milk (the oat one)")).toBe("Milk (the oat one)");
    expect(askName("Something very long that the list had to cut off (12 clov")).toBe("Something very long that the list had to cut off");
    expect(askName("(2)")).toBe("(2)");
  });

  it("reads back every amount the planner writes", () => {
    expect(amountOf(shopLine({ item: "Beef", qty: 1.5, unit: "lb" }))).toEqual({ qty: 1.5, unit: "lb" });
    expect(amountOf(shopLine({ item: "Rice", qty: 0.25, unit: "cup" }))).toEqual({ qty: 0.25, unit: "cup" });
    expect(amountOf(shopLine({ item: "Cilantro", qty: 2, unit: "bunch" }))).toEqual({ qty: 2, unit: "bunch" });
    expect(amountOf(shopLine({ item: "Lime", qty: 3, unit: "each" }))).toEqual({ qty: 3, unit: "each" });
    expect(amountText("Beef (1½ lb)")).toBe("1½ lb");
    expect(amountOf("Dish soap")).toBeNull();
  });

  it("buys enough packs of the size in the item's name", () => {
    const need = (qty: number, unit: string, item: string) => packsFor({ qty, unit }, item);
    expect(need(1.5, "lb", "Ground Beef 85/15 (1 lb)")).toBe(2);
    expect(need(1.5, "lb", "Ground Beef (24 oz)")).toBe(1);
    expect(need(1, "lb", "Italian Sausage 454 g")).toBe(1);
    expect(need(4, "cup", "Chicken Broth (32 fl oz)")).toBe(1);
    expect(need(6, "cup", "Chicken Broth (32 fl oz)")).toBe(2);
    expect(need(2, "each", "Large Eggs (12 ct)")).toBe(1);
    expect(need(14, "each", "Large Eggs (12 ct)")).toBe(2);
    expect(need(3, "each", "Organic Limes")).toBe(3);
    expect(need(3, "each", "Limes, 2 lb Bag")).toBe(1);
    expect(need(20, "clove", "Garlic, each")).toBe(2);
    expect(need(2, "can", "Chickpeas (15.5 oz)")).toBe(2);
  });

  it("buys one when it can't tell, and never a silly number", () => {
    expect(packsFor({ qty: 2, unit: "each" }, "Large Eggs")).toBe(1);
    expect(packsFor({ qty: 7, unit: "tbsp" }, "Sea Salt (26 oz)")).toBe(1);
    expect(packsFor({ qty: 2, unit: "lb" }, "Ground Beef")).toBe(1);
    expect(packsFor({ qty: 3, unit: "lb" }, "Shrimp Paste (1 oz)")).toBe(6);
    expect(packsFor(null, "Dish Soap (12 fl oz)")).toBe(1);
  });

  it("weighs out enough in the store's own steps", () => {
    expect(weightFor({ qty: 1.5, unit: "lb" }, 1, "lb")).toBe(2);
    expect(weightFor({ qty: 1.5, unit: "lb" }, 0.25, "lb")).toBe(1.5);
    expect(weightFor({ qty: 24, unit: "oz" }, 0.5, "lb")).toBe(1.5);
    expect(weightFor({ qty: 2, unit: "cup" }, 1, "lb")).toBeNull();
  });
});
