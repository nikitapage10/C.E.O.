import { describe, expect, it } from "vitest";
import { PLANT_IDS, type PlantState } from "../../../api/_haven/plantShape.ts";
import { overheard } from "./plantOverheard.ts";
import type { SkyNow } from "./skyNow.ts";

const at = (d: string) => new Date(`${d}T12:00:00-07:00`).getTime(), DAY = 864e5;
const court = (now: number, over: Partial<Record<string, number>> = {}): PlantState[] => PLANT_IDS.map((id) => ({ id, every: 30, last: now - DAY, due: now + (over[id] ?? 20) * DAY, potted: null }));
const sky = (o: Partial<SkyNow>): SkyNow => ({ words: "", temp: 40, cloud: 0.5, rain: 0, snow: 0, fog: 0, storm: false, wind: 3, windFrom: null, lying: 0, at: 0, source: "station", ...o });

describe("overheard at court", () => {
  it("says one thing all day, and something else the next", () => {
    const a = at("2027-03-02"), p = court(a);
    expect(overheard(p, null, a)).toEqual(overheard(p, null, a + 5 * 36e5));
    expect(overheard(p, null, a).text).not.toBe(overheard(p, null, a + DAY).text);
  });
  it("talks about the snow when it snows", () => {
    const seen = [0, 1, 2, 3, 4].map((i) => { const t = at("2027-01-10") + i * DAY; return overheard(court(t), sky({ snow: 0.5 }), t).text; });
    expect(new Set(seen).size).toBe(5);
    expect(seen.join(" ")).toMatch(/snow/i);
  });
  it("puts an empty pot before the weather, and a holiday before both", () => {
    const t = at("2027-01-10"), e = at("2027-12-24");
    expect(overheard(court(t, { fig: 0 }), sky({ snow: 1 }), t).who).toBe("fig");
    expect(["fig", "snake"]).toContain(overheard(court(e), sky({ snow: 1 }), e).who);
    expect(overheard(court(e), null, e).text).toMatch(/tonight/);
  });
});
