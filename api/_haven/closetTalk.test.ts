import { describe, expect, it } from "vitest";
import type { Weather } from "../_skippy/weather.ts";
import { dayWeather } from "./closet.ts";
import { suggestOutfits, type ClosetItem } from "./closetShape.ts";
import { outfitText, pieceNamed } from "./closetTalk.ts";

/** Every piece and forecast here is made up. */
const piece = (n: number, name: string, category: ClosetItem["category"], more: Partial<ClosetItem> = {}): ClosetItem => ({ id: `piece${String(n).padStart(4, "0")}`, name, category, colors: [name.split(" ")[0]!.toLowerCase()], warmth: 3, formality: 2, seasons: [], status: "ready", clean: true, tagged: true, worn: [], added: "2026-12-01T00:00:00Z", updated: "2026-12-01T00:00:00Z", ...more });
const ITEMS = [piece(1, "Navy sweater", "top"), piece(2, "Grey hoodie", "top"), piece(3, "Black jeans", "bottom"), piece(4, "Brown boots", "shoes"), piece(5, "Black coat", "outer", { warmth: 5 })];

const period = (name: string, daytime: boolean, temp: number, sky = "Sunny") => ({ name, daytime, temp, sky, rain: 10, wind: "", detail: "" });
const weather = (periods: Weather["periods"]): Weather => ({ place: "Denver", source: "National Weather Service", now: { temp: 41, sky: "Cloudy" }, periods });

describe("the closet in words", () => {
  it("reads today and tomorrow off the forecast, whatever the hour", () => {
    const noon = Date.parse("2026-12-23T19:00:00Z");
    const w = weather([period("Today", true, 45), period("Tonight", false, 20), period("Thursday", true, 30, "Snow"), period("Thursday Night", false, 9)]);
    expect(dayWeather(w, false, noon)).toMatchObject({ high: 45, low: 20, snow: false });
    expect(dayWeather(w, true, noon)).toMatchObject({ high: 30, low: 9, snow: true, sky: "Snow" });
    const evening = weather(w.periods.slice(1).concat(period("Friday", true, 50)));
    expect(dayWeather(evening, true, Date.parse("2026-12-24T02:00:00Z"))).toMatchObject({ high: 30, low: 9 });
    // Two in the morning: the first day ahead is still today.
    const night = weather([period("Overnight", false, 18), period("Wednesday", true, 45), period("Wednesday Night", false, 20), period("Thursday", true, 30)]);
    expect(dayWeather(night, true, Date.parse("2026-12-23T09:00:00Z"))).toMatchObject({ high: 30 });
    expect(dayWeather(weather([period("Today", true, 45)]), true, noon)).toBeNull();
  });

  it("knows a piece by his words, and says when it can't tell", () => {
    expect(pieceNamed(ITEMS, "the navy sweater")?.id).toBe("piece0001");
    expect(pieceNamed(ITEMS, "hoodie")?.id).toBe("piece0002");
    expect(pieceNamed(ITEMS, "black")).toBeNull();
    expect(pieceNamed(ITEMS, "tuxedo")).toBeNull();
  });

  it("leaves the wash out and puts what he laid out first", () => {
    const items = ITEMS.map((i) => (i.id === "piece0001" ? { ...i, wash: true } : i));
    const w = { high: 35, low: 20, rain: 0 };
    expect(suggestOutfits(items, { weather: w, occasion: "casual", today: "2026-12-24" }).every((x) => !x.items.includes("piece0001"))).toBe(true);
    const text = outfitText(items, [{ id: "a".repeat(12), items: ["piece0002", "piece0003"], added: "", day: "2026-12-24" }], { ...w, place: "Denver", sky: "Clear" }, "2026-12-24", true, "casual");
    expect(text).toContain("He already laid out: Grey hoodie, Black jeans.");
    expect(text).toContain("1 piece is in the wash");
    expect(outfitText([], [], null, "2026-12-24", false, "casual")).toContain("only samples");
  });
});
