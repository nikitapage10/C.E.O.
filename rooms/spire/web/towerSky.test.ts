import { describe, expect, it } from "vitest";
import { skyAt, STOPS } from "./towerSky.ts";

const light = (hex: string) => parseInt(hex.slice(1, 3), 16) + parseInt(hex.slice(3, 5), 16) + parseInt(hex.slice(5, 7), 16);

describe("the sky over the Spire", () => {
  const noon = skyAt(new Date("2026-12-23T19:00:00Z")), dusk = skyAt(new Date("2026-12-23T23:40:00Z")), night = skyAt(new Date("2026-12-23T07:00:00Z"));
  it("follows the hour in Denver", () => {
    expect(noon.stars).toBe(0);
    expect(night.stars).toBeGreaterThan(0.9);
    expect(light(noon.dome[1]!)).toBeGreaterThan(light(dusk.dome[1]!));
    expect(light(noon.haze)).toBeGreaterThan(light(night.haze));
    expect(night.windows).toBeGreaterThan(noon.windows);
  });
  it("burns red at the horizon only when the sun is there", () => {
    const red = (c: string) => parseInt(c.slice(1, 3), 16) - parseInt(c.slice(5, 7), 16);
    expect(red(dusk.dome[4]!)).toBeGreaterThan(60);
    expect(red(night.dome[4]!)).toBeLessThan(0);
  });
  it("gives every stop and cloud bank a colour", () => {
    for (const s of [noon, dusk, night]) {
      expect(s.dome).toHaveLength(STOPS.length);
      expect([...s.dome, ...s.clouds, s.haze].every((c) => /^#[0-9a-f]{6}$/.test(c))).toBe(true);
    }
  });
});
