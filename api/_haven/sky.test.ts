import { beforeEach, describe, expect, it } from "vitest";
import { MemoryAuthStore } from "../_desk/store.js";
import { signedInCookie } from "../_desk/testing.js";
import { forgetWeather } from "../_skippy/weather.js";
import { BlobPreconditionError, type BlobBackend } from "../_blob.js";
import { lookOf, skyLine } from "../../rooms/haven/web/skyNow.js";
import { cloudWords, fogOf, forgetSky, FRESH_MS, modelSky, SKY_KEEP_MS, skyGet, skyNow, skyPost, stationSky } from "./sky.js";
import { forgetHere, HERE_KEEP_MS, HERE_PATH, hereNow, tellHere } from "./here.js";
import { readHere, readSky } from "./skyShape.js";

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

const SPOT = { lat: 39.7, lon: -105 };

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
    expect(await skyNow({ fetch: web({ station: seen(), model }), now: NOW }, SPOT)).toMatchObject({ source: "station", words: "Light Snow", lying: 0.5 });
    expect(asked.some((u) => u.includes(".."))).toBe(false);
  });
  it("falls back to the model, keeps the last sky when both fail, then has none", async () => {
    const d = { now: NOW };
    expect(await skyNow({ ...d, fetch: web({ model }) }, SPOT)).toMatchObject({ source: "model", temp: 30, snow: 0.6, cloud: 0.9 });
    expect(await skyNow({ ...d, fetch: web({}), now: NOW + SKY_KEEP_MS + 1 }, SPOT)).toMatchObject({ source: "model" });
    expect(await skyNow({ ...d, fetch: web({}), now: NOW + 4 * 3_600_000 }, SPOT)).toBeNull();
    expect(modelSky({}, NOW)).toBeNull();
  });
  it("lets the model add a storm the hourly station hasn't seen yet", async () => {
    const storm = { current: { ...model.current, weather_code: 95 } };
    expect(await skyNow({ fetch: web({ station: seen({ textDescription: "Cloudy", presentWeather: [] }), model: storm }), now: NOW }, SPOT)).toMatchObject({ source: "station", storm: true, rain: 0.7, words: "Thunderstorms", temp: 23 });
  });
  it("answers only a passkey session, with the place the sky is over", async () => {
    const DESK = "a test desk key, not a real one", store = new MemoryAuthStore();
    const cookie = await signedInCookie(DESK, NOW, store), blob = fakeBlob();
    const deps = { desk: { deskKey: DESK, store, now: NOW }, here: { fetch: web({ station: seen(), model }), blob, zip: async () => "", now: NOW } };
    const ask = (headers: Record<string, string>, body?: string) => new Request("https://ceo.test/api/haven/sky", { headers, ...(body !== undefined && { method: "POST", body }) });
    expect((await skyGet(ask({}), deps)).status).toBe(401);
    expect((await skyPost(ask({ "content-type": "application/json" }, "{}"), deps)).status).toBe(401);
    const res = await skyGet(ask({ cookie }), deps);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    const got = (await res.json()) as { sky: unknown; here: unknown };
    expect(readSky(got.sky)).toMatchObject({ words: "Light Snow" });
    expect(readHere(got.here)).toMatchObject({ by: "home", zone: "America/Denver" });
    // Nothing read still says where, so the hour is right.
    forgetSky();
    expect(await (await skyGet(ask({ cookie }), { ...deps, here: { ...deps.here, fetch: web({}) } })).json()).toMatchObject({ sky: null, here: { by: "home" } });
    const json = { cookie, "content-type": "application/json" };
    expect((await skyPost(ask(json, "{}"), deps)).status).toBe(400);
    expect((await skyPost(ask(json, JSON.stringify({ lat: 1, lon: 2, pad: "x".repeat(500) })), deps)).status).toBe(400);
    expect(await (await skyPost(ask(json, JSON.stringify({ lat: 12.3456, lon: -45.6789 })), deps)).json()).toMatchObject({ here: { by: "device", lat: 12.3, lon: -45.7 } });
    // Away, his home's own sky comes along for the Haven; at home there is only the one.
    expect(got).not.toHaveProperty("homeSky");
    const away = (await (await skyGet(ask({ cookie }), deps)).json()) as { homeSky: unknown };
    expect(readSky(away.homeSky)).toMatchObject({ words: "Light Snow" });
  });
});

function fakeBlob(files: Record<string, unknown> = {}): BlobBackend & { files: Record<string, unknown> } {
  return {
    files,
    kind: "azureblob",
    get: async (p) => (p in files ? { stream: new Response(JSON.stringify(files[p])).body!, etag: "e", contentType: "application/json" } : null),
    etag: async (p) => (p in files ? "e" : null),
    put: async (p, body, o) => {
      if (!o.ifMatch && p in files) throw new BlobPreconditionError("changed");
      files[p] = JSON.parse(String(body));
      return { pathname: p };
    },
    del: async (p) => void delete files[p],
  };
}

/** Every place here is made up, or a big city. */
describe("where the sky is", () => {
  beforeEach(() => (forgetHere(), forgetWeather()));
  const net = (async (u: string) => {
    if (u.includes("geocoding") && u.includes("New+York")) return Response.json({ results: [{ latitude: 1, longitude: 1, timezone: "Europe/London" }, { latitude: 40.71427, longitude: -74.00597, timezone: "America/New_York" }] });
    if (u.includes("geocoding")) return Response.json({ results: [] });
    return Response.json({ timezone: u.includes("latitude=39.7") ? "America/Denver" : "America/New_York" });
  }) as unknown as typeof fetch;
  const deps = (blob: BlobBackend | null, now = NOW) => ({ fetch: net, blob, zip: async () => "", now });
  const trips = { "desk/home/items.json": { items: { "trip:a": { v: { n: "Sampleville", st: "Booked", from: "2026-12-20", to: "2026-12-28" }, at: 1 }, "place:p": { v: { n: "Sampleville", la: 41.234567, ln: -80.98765, tr: "a" }, at: 1 } } } };

  it("is home with nothing to go on, and no store", async () => {
    expect(await hereNow(deps(null))).toMatchObject({ by: "home", lat: 39.7 });
    expect(await tellHere(deps(null), { lat: 1, lon: 1 })).toBe(false);
  });
  it("takes a device's word, to the town only, and forgets the one before", async () => {
    const blob = fakeBlob();
    await tellHere(deps(blob), { lat: 40.123456, lon: -75.98765 });
    await tellHere(deps(blob, NOW + 1), { lat: 40.523456, lon: -75.98765 });
    expect(await hereNow(deps(blob, NOW + 2))).toEqual({ lat: 40.5, lon: -76, zone: "America/New_York", by: "device" });
    expect(JSON.stringify(blob.files[HERE_PATH])).not.toMatch(/40\.1|123|987/);
    expect((await hereNow(deps(blob, NOW + HERE_KEEP_MS + 5))).by).toBe("home");
  });
  it("goes by the phone's clock when that is all there is, and by today's trip before it", async () => {
    const blob = fakeBlob();
    await tellHere(deps(blob), { zone: "America/New_York" });
    expect(await hereNow(deps(blob))).toEqual({ lat: 40.7, lon: -74, zone: "America/New_York", by: "clock" });
    const both = fakeBlob({ ...trips, ...blob.files });
    expect(await hereNow(deps(both))).toMatchObject({ lat: 41.2, lon: -81, by: "trip" });
    expect(await hereNow(deps(fakeBlob(trips)))).toMatchObject({ by: "trip" });
  });
  it("comes home when the phone does", async () => {
    const blob = fakeBlob(trips);
    await tellHere(deps(blob), { lat: 40.7, lon: -74 });
    await tellHere(deps(blob, NOW + 1000), { zone: "America/Denver" });
    expect((await hereNow(deps(blob, NOW + 2000))).by).toBe("home");
  });
  it("believes nothing that isn't a place or a zone", async () => {
    for (const b of [null, {}, { lat: "1", lon: 2 }, { lat: 91, lon: 0 }, { zone: "../x" }, { zone: "Nowhere/Atall" }]) expect(await tellHere(deps(fakeBlob()), b)).toBe(false);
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
  it("is dark and heavy in a storm", () => {
    const l = lookOf(stationSky(seen({ textDescription: "Thunderstorms and Rain", presentWeather: [{ intensity: "light", weather: "thunderstorms", inVicinity: true }], cloudLayers: [{ amount: "SCT" }] }), NOW));
    expect(l).toMatchObject({ storm: true, rain: 0, snow: 0 });
    expect(l.cloud).toBeGreaterThan(0.9);
    expect(l.gloom).toBeGreaterThan(0.4);
  });
  it("says it in a line, and drops a broken one", () => {
    expect(skyLine(stationSky(seen(), NOW)!)).toBe("23°F and light snow outside, wind 10 mph");
    expect(readSky({ words: "Clear" })).toBeNull();
    expect(readSky({ words: "Clear", at: NOW, cloud: 9, rain: "x" })).toMatchObject({ cloud: 1, rain: 0 });
  });
});
