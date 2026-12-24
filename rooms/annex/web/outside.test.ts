import { describe, expect, it } from "vitest";
import { lookOf } from "@ceo/engine/web/home/outside.ts";
import { readSky } from "../../../api/_haven/skyShape.ts";
import { outsideLine, weatherOf } from "./outside.ts";

const sky = (over: object) => readSky({ at: 1, words: "Light Snow", temp: 18.6, cloud: 0.9, snow: 0.4, ...over })!;

describe("the weather past the glass", () => {
  it("says the temperature and the words", () => {
    expect(outsideLine({ sky: sky({}), here: null })).toBe("19°F and light snow outside");
    expect(outsideLine({ sky: sky({ temp: null }), here: null })).toBe("light snow outside");
    expect(outsideLine({ sky: sky({}), here: { lat: 40.7, lon: -74, zone: "America/New_York", by: "clock" } })).toBe("19°F and light snow where you are");
    expect(outsideLine({ sky: null, here: null })).toBeNull();
  });
  it("lays snow down while it falls, even before anyone has measured it", () => {
    expect(weatherOf(lookOf(sky({}))).lying).toBeCloseTo(0.14);
    expect(weatherOf(lookOf(sky({ lying: 0.8 }))).lying).toBe(0.8);
    expect(weatherOf(lookOf(sky({ snow: 0 }))).lying).toBe(0);
  });
});
