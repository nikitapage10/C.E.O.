import { describe, expect, it } from "vitest";
import { readSky } from "../../../api/_haven/skyShape.ts";
import { outsideLine, weatherOf } from "./outside.ts";

const sky = (over: object) => readSky({ at: 1, words: "Light Snow", temp: 18.6, cloud: 0.9, snow: 0.4, ...over })!;

describe("the weather past the glass", () => {
  it("says the temperature and the words", () => {
    expect(outsideLine(sky({}))).toBe("19°F and light snow outside");
    expect(outsideLine(sky({ temp: null }))).toBe("light snow outside");
  });
  it("lays snow down while it falls, even before anyone has measured it", () => {
    expect(weatherOf(sky({})).lying).toBeCloseTo(0.14);
    expect(weatherOf(sky({ lying: 0.8 })).lying).toBe(0.8);
    expect(weatherOf(sky({ snow: 0 })).lying).toBe(0);
  });
});
