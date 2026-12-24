import { afterEach, describe, expect, it } from "vitest";
import { dayLevel, standAt, sunAt } from "./daylight.ts";
import { CLEAR, flashAt, homeView, hourIn, kindOf, roams, skyTones, sunHour } from "./outside.ts";

/** The Desk's one sky (#1386): the place it stands in, the hour there, and the words for it. */
describe("the place the sky stands in", () => {
  afterEach(() => standAt());
  // 22:30 UTC in late December: past sunset on the east coast, still afternoon in Denver.
  const when = new Date("2026-12-24T22:30:00Z");
  it("moves the sun with him, and back", () => {
    const denver = dayLevel(sunAt(when).alt);
    standAt(40.7, -74);
    expect(dayLevel(sunAt(when).alt)).toBeLessThan(denver - 0.4);
    // A page with a place of its own is not moved.
    expect(dayLevel(sunAt(when, 39.7, -105).alt)).toBeCloseTo(denver);
    standAt();
    expect(dayLevel(sunAt(when).alt)).toBeCloseTo(denver);
  });
  it("has the hour there, whatever clock the device keeps", () => {
    expect(hourIn("America/New_York", when)).toBeCloseTo(17.5);
    expect(hourIn("America/Denver", when)).toBeCloseTo(15.5);
    expect(hourIn("America/New_York", new Date("2026-12-24T05:00:00Z"))).toBe(0);
  });
  it("keeps the Haven under his home's sky and hour while he is away", () => {
    const sky = (words: string, storm: boolean) => ({ words, temp: 50, cloud: 1, rain: 0, snow: 0, fog: 0, storm, wind: 0, windFrom: null, lying: null, at: when.getTime(), source: "station" as const });
    const here = { lat: 40.7, lon: -74, zone: "America/New_York", by: "clock" as const };
    standAt(here.lat, here.lon);
    const home = homeView({ here, sky: sky("Thunderstorms", true), homeSky: sky("Cloudy", false), at: when.getTime() });
    expect(home).toMatchObject({ kind: "cloud", sky: { words: "Cloudy" }, here: { zone: "America/Denver" } });
    expect(home.hour).toBeCloseTo(15.5);
    expect(home.alt).toBeCloseTo(sunAt(when, 39.7, -105).alt);
    // Never his sky in its place: with none read at home, it is clear.
    expect(homeView({ here, sky: sky("Thunderstorms", true), homeSky: null, at: when.getTime() })).toMatchObject({ kind: "clear", sky: null });
  });
  it("paints by the sun: sunset is 17 and sunrise 7 at any time of the year", () => {
    const over = (day: string) => Array.from({ length: 288 }, (_, i) => new Date(Date.parse(`${day}T07:00:00Z`) + i * 300_000));
    for (const day of ["2026-06-21", "2026-12-21"]) {
      const all = over(day), low = (a: Date) => Math.abs(sunAt(a).alt) < 0.012;
      const hours = all.filter(low).map((d) => sunHour(d));
      expect(hours.some((h) => Math.abs(h - 7) < 0.3)).toBe(true);
      expect(hours.some((h) => Math.abs(h - 17) < 0.3)).toBe(true);
    }
  });
});

describe("the sky in a word", () => {
  it("puts a storm first, then what falls, then the cover", () => {
    expect(kindOf({ ...CLEAR, storm: true, rain: 0.9 })).toEqual({ kind: "storm", much: 0.9 });
    expect(kindOf({ ...CLEAR, rain: 0.4, cloud: 1 }).kind).toBe("rain");
    expect(kindOf({ ...CLEAR, snow: 0.4, cloud: 1 }).kind).toBe("snow");
    expect(kindOf({ ...CLEAR, cloud: 0.9 }).kind).toBe("cloud");
    expect(kindOf(CLEAR).kind).toBe("clear");
  });
  it("has colours that darken in a storm", () => {
    const sum = (gloom: number) => skyTones({ look: { ...CLEAR, cloud: 1, gloom }, day: 1, glow: 0 }).cloud.reduce((a, b) => a + b);
    expect(sum(0.48)).toBeLessThan(sum(0) * 0.6);
  });
  it("flashes now as it did at the start: softly, and seconds apart", () => {
    let starts = 0, was = 0;
    const t0 = Date.parse("2026-12-24T18:00:00Z") / 1000;
    for (let t = 0; t < 200; t += 0.02) {
      const v = flashAt(t0 + t);
      if (v > 0 && !was) starts++;
      was = v;
    }
    expect(starts).toBeGreaterThan(7);
    expect(starts).toBeLessThan(12);
  });
});

describe("which devices say where he is", () => {
  it("is the phone, the tablet and the laptop, never the desktop at home", () => {
    expect(roams("iPhone", "", 5)).toBe("pocket");
    expect(roams("MacIntel", "Macintosh", 5)).toBe("pocket");
    expect(roams("MacIntel", "Macintosh", 0)).toBe("laptop");
    expect(roams("Win32", "Windows NT 10.0", 0)).toBeNull();
    expect(roams("Linux x86_64", "X11", 0)).toBeNull();
  });
});
