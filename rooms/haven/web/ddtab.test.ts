import { describe, expect, it } from "vitest";
import { activeOrderOf, cartCents, cartCount, goesWith, initialOf, newPlaces, rememberStore, shopParam, slotParam, stepOf, storeFacts, storeParam, toneOf, withShop, withStore, withStoreInfo } from "./ddtab.ts";
import { ddImage, readMenu, readOrder, readStore } from "./order.ts";

/** The DoorDash tab's small rules (#1195). */
describe("the DoorDash tab (#1195)", () => {
  it("stand-ins: a letter and a steady tint", () => {
    expect(initialOf("  sakura sushi")).toBe("S");
    expect(initialOf("—")).toBe("?");
    expect(toneOf("Ramen Bar")).toBe(toneOf("ramen bar"));
    expect(toneOf("x")).toBeGreaterThanOrEqual(0);
  });

  it("shopping has its own address, and leaves the restaurant behind", () => {
    expect(shopParam("?slot=sat-dinner")).toBeNull();
    expect(shopParam("?shop=")).toBe("");
    expect(shopParam("?shop=77")).toBe("77");
    expect(shopParam("?shop=x;rm")).toBe("");
    expect(withShop("/haven/kitchen/doordash", "?store=5", "77")).toBe("/haven/kitchen/doordash?shop=77");
    expect(withStore("/haven/kitchen/doordash", "?shop=77", null)).toBe("/haven/kitchen/doordash");
  });

  it("what goes with a cart: had before first, never what's in it or what's off", () => {
    const item = (name: string, orderable: "asap" | "no" = "asap") => ({ id: name, name, desc: null, priceCents: 500, image: null, orderable });
    const menu = { storeId: "5", menuId: "1", storeName: "Ramen", nextOpen: null, deals: [], image: null, logo: null, sections: [{ name: "Most Ordered", items: [item("Tonkotsu"), item("Miso"), item("Gyoza")] }, { name: "Ramen", items: [item("Shoyu")] }, { name: "Drinks", items: [item("Green tea"), item("Beer", "no")] }] };
    const cart = { storeId: "5", storeName: "Ramen", maybeSpent: false, lines: [{ id: "l", itemId: "1", name: "tonkotsu", qty: 1, unit: null, priceCents: 1500, canChange: true }] };
    expect(goesWith(menu, ["Shoyu"], cart).map((x) => [x.item.name, x.why])).toEqual([
      ["Shoyu", "You had it before"],
      ["Miso", "A favorite there"],
      ["Gyoza", "A favorite there"],
      ["Green tea", "To go with it"],
    ]);
  });

  it("new places are well rated and not ones he's been to", () => {
    const at = (id: string, rating: number | null) => ({ id, name: id, eta: null, image: null, pickup: null, miles: null, rating, logo: null, fee: null, cuisine: null });
    expect(newPlaces([at("1", 4.5), at("2", 4.9), at("3", 4.8), at("4", 4.1), at("5", null)], ["3"]).map((s) => s.id)).toEqual(["2", "1"]);
  });

  it("a store's facts line", () => {
    expect(storeFacts({ rating: 4.6, eta: "25 min", fee: "Free delivery", miles: 1.2 })).toEqual(["★ 4.6", "25 min", "Free delivery", "1.2 mi"]);
    expect(storeFacts({ rating: null, eta: null, fee: null, miles: null })).toEqual([]);
  });

  it("the deep link: a numeric store, other parameters kept", () => {
    expect(storeParam("?store=928163")).toBe("928163");
    expect(storeParam("?store=92;rm")).toBeNull();
    expect(storeParam("")).toBeNull();
    expect(withStore("/haven/kitchen/doordash", "?slot=sat-dinner", "5")).toBe("/haven/kitchen/doordash?slot=sat-dinner&store=5");
    expect(withStore("/haven/kitchen/doordash", "?store=5&slot=sat-dinner", null)).toBe("/haven/kitchen/doordash?slot=sat-dinner");
    expect(withStore("/haven/kitchen/doordash", "?store=5", null)).toBe("/haven/kitchen/doordash");
  });

  it("the meal plan's slot, and remembering a store for it", async () => {
    expect(slotParam("?slot=sat-dinner&week=2026-11-16")).toEqual({ day: "sat", course: "dinner", words: "Saturday dinner" });
    expect(slotParam("?slot=xyz-dinner")).toBeNull();
    expect(slotParam("?slot=sat-brunch")).toBeNull();
    let sent: unknown = null;
    const f = (async (_u: string, init: RequestInit) => {
      sent = JSON.parse(String(init.body));
      return new Response("{}", { status: 400 });
    }) as unknown as typeof fetch;
    expect(await rememberStore({ day: "sat", course: "dinner" }, { id: "5", name: "Sakura" }, f)).toBe(false);
    expect(sent).toEqual({ action: "edit", edit: { op: "order-store", day: "sat", course: "dinner", store: { id: "5", name: "Sakura" } } });
    const ok = (async () => new Response("{}", { status: 200 })) as unknown as typeof fetch;
    expect(await rememberStore({ day: "sun", course: "dinner" }, null, ok)).toBe(true);
  });

  it("which order the Active strip follows, and its step", () => {
    const now = Date.parse("2026-11-18T02:00:00Z");
    expect(activeOrderOf(["a1"], [], now)).toBe("a1");
    expect(activeOrderOf([], [{ id: "old", when: "2026-11-17T20:00:00Z" }, { id: "x", when: null }], now)).toBeNull();
    expect(activeOrderOf([], [{ id: "new", when: "2026-11-18T01:15:00Z" }], now)).toBe("new");
    expect(["placed", "dasher_at_store", "picked_up", "completed", "order_declined"].map(stepOf)).toEqual([0, 1, 2, 3, -1]);
  });

  it("the cart's count and subtotal", () => {
    const cart = { storeId: "1", storeName: "A", maybeSpent: false, lines: [{ id: "l1", itemId: "i", name: "Roll", qty: 2, unit: null, priceCents: 650, canChange: false }, { id: "l2", itemId: "j", name: "Fish", qty: 1.5, unit: "lb", priceCents: 1200, canChange: false }] };
    expect(cartCount(cart)).toBe(3);
    expect(cartCents(cart)).toBe(2500);
    expect(cartCents({ ...cart, lines: [{ ...cart.lines[0]!, priceCents: null }] })).toBeNull();
    expect(cartCount(null)).toBe(0);
  });

  it("pictures from the server are read again: DoorDash's hosts only", () => {
    expect(ddImage("https://img.cdn4dd.com/a.jpg")).toBe("https://img.cdn4dd.com/a.jpg");
    expect(ddImage("https://doordash-static.s3.amazonaws.com/a.jpg")).toBe("https://doordash-static.s3.amazonaws.com/a.jpg");
    expect(ddImage("https://evil.test/a.jpg")).toBeNull();
    expect(ddImage("javascript:alert(1)")).toBeNull();
    const s = readStore({ id: "5", name: "Sakura", image: "https://evil.test/a.jpg", logo: "https://img.cdn4dd.com/l.png", fee: "Free delivery", cuisine: "Sushi" })!;
    expect(s).toMatchObject({ image: null, logo: "https://img.cdn4dd.com/l.png", fee: "Free delivery", cuisine: "Sushi" });
    expect(readMenu({ storeId: "1", menuId: "2", sections: [], image: "https://img.cdn4dd.com/h.jpg" })!.image).toBe("https://img.cdn4dd.com/h.jpg");
    const o = readOrder({ id: "abcdef01-0000", store: "Sakura", storeId: "5", image: "https://img.cdn4dd.com/c.jpg" })!;
    expect(withStoreInfo(o, new Map([["5", s]]))).toEqual({ image: "https://img.cdn4dd.com/c.jpg", facts: ["Free delivery"], cuisine: "Sushi" });
    expect(withStoreInfo({ ...o, image: null }, new Map([["5", s]])).image).toBe("https://img.cdn4dd.com/l.png");
  });
});
