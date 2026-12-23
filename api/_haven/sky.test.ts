import { beforeEach, describe, expect, it } from "vitest";
import { MemoryAuthStore } from "../_desk/store.js";
import { signedInCookie } from "../_desk/testing.js";
import { forgetWeather } from "../_skippy/weather.js";
import { lookOf, skyLine } from "../../rooms/haven/web/skyNow.js";
import { cloudWords, fogOf, forgetSky, FRESH_MS, modelSky, SKY_KEEP_MS, skyGet, skyNow, stationSky } from "./sky.js";
import { readSky, type SkyNow } from "./skyShape.js";

const NOW = Date.parse("2026-12-23T18:00:00Z");
const v = (value: number | null) => ({ value });
const seen = (o: Record<string, unknown> = {}, at = NOW - 20 * 60_000) => ({
  properties: { timestamp: new Date(at).toISOString(), textDescription: "Light Snow", temperature: v(-5), windSpeed: v(16), windDirection: v(270), visibility: v(3000), presentWeather: [{ intensity: "light", weather: "snow", inVicinity: false }], cloudLayers: [{ amount: "FEW" }, { amount: "OVC" }], ...o },
});

describe("a station's reading as a sky", () => {
  it("reads what falls, the cover, the wind and the cold", () => {
    expect(stationSky(seen(), NOW)).toMatchObject({ words: "Light Snow", temp: 23, cloud: 1, snow: 0.3, rain: 0, fog: 0, wind: 10, windFrom: 270, storm: false, source: "station" });
  });
  it("leaves out weather that is only nearby, and an old reading altogether", () => {
    expect(stationSky(seen({ presentWeather: [{ intensity: "heavy", weather: "rain", inVicinity: true }], cloudLayers: [{ amount: "CLR" }], visibility: v(16_000) }), NOW)).toMatchObject({ rain: 0, cloud: 0, fog: 0 });
    expect(stationSky(seen({}, NOW - FRESH_MS - 1), NOW)).toBeNull();
    expect(stationSky({ properties: {} }, NOW)).toBeNull();
    expect(stationSky(null, NOW)).toBeNull();
  });
  it("knows thunder and fog", () => {
    expect(stationSky(seen({ presentWeather: [{ intensity: null, weather: "thunderstorms" }, { intensity: "heavy", weather: "rain" }] }), NOW)).toMatchObject({ storm: true, rain: 1 });
    expect(stationSky(seen({ presentWeather: [{ intensity: null, weather: "fog" }], visibility: v(400) }), NOW)!.fog).toBeGreaterThan(0.9);
    expect(fogOf(16_000)).toBe(0);
    expect(cloudWords("Mostly Cloudy")).toBe(0.75);
  });
});

describe("the sky now", () => {
  beforeEach(() => (forgetSky(), forgetWeather()));
  const asked: string[] = [];
  const web = (o: { station?: unknown; model?: unknown }): typeof fetch =>
    (async (u: string) => {
      asked.push(u);
      if (u.includes("geocoding")) return Response.json({ results: [] });
      if (u.endsWith("/stations")) return Response.json({ features: [{ properties: { stationIdentifier: "KAAA" } }, { properties: { stationIdentifier: "../x" } }] });
      if (u.includes("/observations/")) return o.station ? Response.json(o.station) : new Response("", { status: 500 });
      return o.model ? Response.json(o.model) : new Response("", { status: 429 });
    }) as unknown as typeof fetch;
  const model = { current: { time: NOW / 1000, temperature_2m: 30.4, weather_code: 73, cloud_cover: 90, wind_speed_10m: 6, wind_direction_10m: 10, snow_depth: 0.05 } };

  it("takes the station's word, with the lying snow from the model", async () => {
    expect(await skyNow({ fetch: web({ station: seen(), model }), zip: async () => "", now: NOW })).toMatchObject({ source: "station", words: "Light Snow", lying: 0.5 });
    expect(asked.some((u) => u.includes(".."))).toBe(false);
  });
  it("falls back to the model, keeps the last sky when both fail, then has none", async () => {
    const d = { zip: async () => "", now: NOW };
    expect(await skyNow({ ...d, fetch: web({ model }) })).toMatchObject({ source: "model", temp: 30, snow: 0.6, cloud: 0.9 });
    expect(await skyNow({ ...d, fetch: web({}), now: NOW + SKY_KEEP_MS + 1 })).toMatchObject({ source: "model" });
    expect(await skyNow({ ...d, fetch: web({}), now: NOW + 4 * 3_600_000 })).toBeNull();
    expect(modelSky({}, NOW)).toBeNull();
  });
  it("answers only a passkey session", async () => {
    const DESK = "a test desk key, not a real one", store = new MemoryAuthStore();
    const cookie = await signedInCookie(DESK, NOW, store);
    const sky = stationSky(seen(), NOW)!;
    const deps = { desk: { deskKey: DESK, store, now: NOW }, sky: async (): Promise<SkyNow | null> => sky };
    const ask = (headers: Record<string, string>) => new Request("https://ceo.test/api/haven/sky", { headers });
    expect((await skyGet(ask({}), deps)).status).toBe(401);
    const res = await skyGet(ask({ cookie }), deps);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(readSky(((await res.json()) as { sky: unknown }).sky)).toEqual(sky);
    expect((await skyGet(ask({ cookie }), { ...deps, sky: async () => null })).status).toBe(503);
  });
});

describe("how the house shows it", () => {
  it("blows away from where the wind comes from, and dims the sun under cloud", () => {
    const l = lookOf(stationSky(seen(), NOW));
    // A west wind carries the snow east.
    expect(l.drift[0]).toBeGreaterThan(0.5);
    expect(Math.abs(l.drift[1])).toBeLessThan(0.01);
    expect(l.sun).toBeLessThan(0.1);
    expect(l.lying).toBeGreaterThan(0);
    expect(lookOf(null)).toMatchObject({ sun: 1, rain: 0, snow: 0 });
  });
  it("says it in a line, and drops a broken one", () => {
    expect(skyLine(stationSky(seen(), NOW)!)).toBe("23°F and light snow outside, wind 10 mph");
    expect(readSky({ words: "Clear" })).toBeNull();
    expect(readSky({ words: "Clear", at: NOW, cloud: 9, rain: "x" })).toMatchObject({ cloud: 1, rain: 0 });
  });
});
