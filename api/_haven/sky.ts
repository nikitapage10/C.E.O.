/**
 * The one sky every page of the Desk draws, right now (#1358, #1386). A passkey session only:
 *   GET  /api/haven/sky                      → { sky, here } (skyShape.ts)
 *   POST /api/haven/sky  { lat, lon, zone }  → the same, once the device has said where it is (here.ts)
 *
 * Measured, not forecast: the latest reading from the nearest National Weather Service stations to the town Nikita is in
 * (here.ts: a town at most, never said or logged; home when nothing says otherwise). A station reports about once an
 * hour, and sooner when the weather turns. Open-Meteo's current conditions stand in when no station has a fresh
 * reading, and are the only source for snow lying on the ground. Both are free and keyless.
 *
 * Kept ten minutes on a warm instance, so an open Desk costs the services a handful of reads an hour. A failed read
 * hands back the last sky for up to three hours, with its own time on it, then none: the house never makes weather up.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import { pickBlob } from "../_blob.js";
import { requireSession, withCookie, type DeskDeps } from "../_desk/session.js";
import { pickAuthStore } from "../_desk/store.js";
import { HOME_TZ } from "../_skippy/clock.js";
import { homeSpot, METEO_BASE, NWS_AGENT, NWS_BASE } from "../_skippy/weather.js";
import { hereNow, tellHere, type HereDeps, type Spot } from "./here.js";
import { readKroger } from "./kroger/store.js";
import type { Here, SkyNow } from "./skyShape.js";

export const SKY_KEEP_MS = 10 * 60_000;
/** A reading older than this isn't "now" (stations report hourly, a little late). */
export const FRESH_MS = 100 * 60_000;
const STALE_MS = 3 * 60 * 60_000;
const DAY_MS = 24 * 60 * 60_000;
const REQUEST_MS = 4_000;
/** How many stations are asked, nearest first. */
const STATIONS = 3;

export interface SkyDeps {
  fetch: typeof fetch;
  now: number;
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const val = (v: unknown): number | null => num(obj(v).value);
const clamp = (n: number) => Math.max(0, Math.min(1, n));

/** A METAR's cloud words as the share of the sky they stand for (eighths, their middle). */
const COVER: Record<string, number> = { CLR: 0, SKC: 0, FEW: 0.2, SCT: 0.45, BKN: 0.75, OVC: 1, VV: 1 };
const FORCE: Record<string, number> = { light: 0.3, moderate: 0.6, heavy: 1 };
const WET = new Set(["rain", "drizzle", "rain_showers", "freezing_rain", "freezing_drizzle", "unknown"]);
const WHITE = new Set(["snow", "snow_grains", "snow_showers", "ice_crystals"]);
const BOTH = new Set(["ice_pellets", "snow_pellets", "sleet"]);
const MURK = new Set(["fog", "fog_mist", "haze", "smoke", "dust", "sand"]);

/** How thick the air is, from how far one can see (metres): nothing at eight kilometres, all of it under 300 m. */
export const fogOf = (metres: number | null): number => (metres === null ? 0 : clamp((8_000 - metres) / 7_700) ** 2);

/** A station's latest observation as a sky; null when it is old or says nothing about the sky. */
export function stationSky(v: unknown, now: number): SkyNow | null {
  const p = obj(obj(v).properties);
  const at = Date.parse(String(p.timestamp));
  if (!Number.isFinite(at) || now - at > FRESH_MS || at - now > 10 * 60_000) return null;
  const words = typeof p.textDescription === "string" ? p.textDescription.trim().slice(0, 60) : "";
  const layers = list(p.cloudLayers).map((l) => COVER[String(obj(l).amount)]).filter((n): n is number => n !== undefined);
  if (!words && !layers.length) return null;
  let rain = 0, snow = 0, storm = false, murk = false;
  for (const w of list(p.presentWeather).map(obj)) {
    const kind = String(w.weather);
    const force = FORCE[String(w.intensity)] ?? 0.6;
    // Thunder a few miles off is still seen and heard; anything else "in the vicinity" is weather somewhere else.
    if (kind.startsWith("thunderstorm")) storm = true;
    if (w.inVicinity === true) continue;
    if (WET.has(kind)) rain = Math.max(rain, kind.includes("drizzle") ? force * 0.5 : force);
    if (WHITE.has(kind)) snow = Math.max(snow, force);
    if (BOTH.has(kind)) [rain, snow] = [Math.max(rain, force * 0.5), Math.max(snow, force * 0.5)];
    if (MURK.has(kind)) murk = true;
  }
  if (/thunder/i.test(words)) storm = true;
  const falling = Math.max(rain, snow);
  const c = val(p.temperature), kmh = val(p.windSpeed);
  // Snow and rain cut the view by themselves; only the air's own murk is drawn as fog.
  const fog = murk || !falling ? fogOf(val(p.visibility)) : 0;
  return {
    words: words || "Clear",
    temp: c === null ? null : Math.round((c * 9) / 5 + 32),
    cloud: Math.max(layers.length ? Math.max(...layers) : cloudWords(words), storm ? 0.9 : falling ? 0.75 : 0),
    rain,
    snow,
    fog,
    storm,
    wind: kmh === null ? 0 : Math.round(kmh * 0.6214),
    windFrom: val(p.windDirection),
    lying: null,
    at,
    source: "station",
  };
}

/** The sky's cover from its words, for a station that sends no layers. */
export function cloudWords(words: string): number {
  const w = words.toLowerCase();
  if (/mostly (?:clear|sunny)|^fair|few/.test(w)) return 0.2;
  if (/partly/.test(w)) return 0.45;
  if (/mostly cloudy|broken/.test(w)) return 0.75;
  if (/cloud|overcast/.test(w)) return 1;
  return 0;
}

const WMO: Record<number, [string, { rain?: number; snow?: number; fog?: number; storm?: true }?]> = {
  0: ["Clear"], 1: ["Mostly clear"], 2: ["Partly cloudy"], 3: ["Cloudy"], 45: ["Fog", { fog: 0.8 }], 48: ["Freezing fog", { fog: 0.8 }],
  51: ["Light drizzle", { rain: 0.15 }], 53: ["Drizzle", { rain: 0.3 }], 55: ["Heavy drizzle", { rain: 0.45 }], 56: ["Freezing drizzle", { rain: 0.25 }], 57: ["Freezing drizzle", { rain: 0.4 }],
  61: ["Light rain", { rain: 0.3 }], 63: ["Rain", { rain: 0.6 }], 65: ["Heavy rain", { rain: 1 }], 66: ["Freezing rain", { rain: 0.4 }], 67: ["Freezing rain", { rain: 0.8 }],
  71: ["Light snow", { snow: 0.3 }], 73: ["Snow", { snow: 0.6 }], 75: ["Heavy snow", { snow: 1 }], 77: ["Snow grains", { snow: 0.3 }],
  80: ["Light rain showers", { rain: 0.35 }], 81: ["Rain showers", { rain: 0.6 }], 82: ["Heavy rain showers", { rain: 1 }], 85: ["Snow showers", { snow: 0.45 }], 86: ["Heavy snow showers", { snow: 0.9 }],
  95: ["Thunderstorms", { rain: 0.7, storm: true }], 96: ["Thunderstorms with hail", { rain: 0.8, storm: true }], 99: ["Thunderstorms with hail", { rain: 1, storm: true }],
};

/** Open-Meteo's current conditions as a sky; null when they don't say. */
export function modelSky(v: unknown, now: number): SkyNow | null {
  const c = obj(obj(v).current);
  const got = WMO[num(c.weather_code) ?? -1];
  if (!got) return null;
  const [words, falls = {}] = got;
  const secs = num(c.time);
  const temp = num(c.temperature_2m), depth = num(c.snow_depth);
  return {
    words,
    temp: temp === null ? null : Math.round(temp),
    cloud: Math.max(clamp((num(c.cloud_cover) ?? cloudWords(words) * 100) / 100), falls.storm ? 0.9 : 0),
    rain: falls.rain ?? 0,
    snow: falls.snow ?? 0,
    fog: falls.fog ?? 0,
    storm: falls.storm ?? false,
    wind: Math.round(num(c.wind_speed_10m) ?? 0),
    windFrom: num(c.wind_direction_10m),
    // Metres deep: a tenth of one covers everything.
    lying: depth === null ? null : clamp(depth / 0.1),
    at: secs === null ? now : secs * 1000,
    source: "model",
  };
}

const stations = new Map<string, { at: number; ids: string[] }>();
/** The last reading over each town: where he is, and his home. */
const kept = new Map<string, { at: number; sky: SkyNow }>();
export const forgetSky = () => {
  stations.clear();
  kept.clear();
};

/** The sky over a town now; null when nobody answers and the last one is too old. */
export async function skyNow(d: SkyDeps, spot: Pick<Spot, "lat" | "lon">): Promise<SkyNow | null> {
  const key = `${spot.lat},${spot.lon}`;
  const had = kept.get(key);
  if (had && d.now - had.at < SKY_KEEP_MS) return had.sky;
  const get = async (url: string, nws: boolean): Promise<unknown> => {
    const res = await d.fetch(url, { headers: nws ? { "User-Agent": NWS_AGENT, Accept: "application/geo+json" } : { Accept: "application/json" }, signal: AbortSignal.timeout(REQUEST_MS) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  };
  const near = async (): Promise<string[]> => {
    const had = stations.get(key);
    if (had && d.now - had.at < DAY_MS) return had.ids;
    const got = obj(await get(`${NWS_BASE}/points/${key}/stations`, true));
    const ids = list(got.features).map((f) => String(obj(obj(f).properties).stationIdentifier)).filter((id) => /^[A-Z0-9]{3,8}$/.test(id)).slice(0, STATIONS);
    if (ids.length) stations.set(key, { at: d.now, ids });
    return ids;
  };
  const measured = async (): Promise<SkyNow | null> => {
    const ids = await near();
    const got = await Promise.all(ids.map((id) => get(`${NWS_BASE}/stations/${id}/observations/latest`, true).then((v) => stationSky(v, d.now), () => null)));
    return got.find((s) => s !== null) ?? null;
  };
  const modelled = async () =>
    modelSky(
      await get(
        `${METEO_BASE}?${new URLSearchParams({ latitude: String(spot.lat), longitude: String(spot.lon), current: "temperature_2m,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m,snow_depth", temperature_unit: "fahrenheit", wind_speed_unit: "mph", timeformat: "unixtime" })}`,
        false,
      ),
      d.now,
    );
  const [station, model] = await Promise.all([measured().catch(() => null), modelled().catch(() => null)]);
  // A station speaks about once an hour, and a storm comes up faster than that: the model may add the thunder and its rain.
  const sky = !station ? model : !model?.storm || station.storm ? { ...station, lying: model?.lying ?? null } : { ...station, words: model.words, storm: true, rain: Math.max(station.rain, model.rain), cloud: Math.max(station.cloud, model.cloud), lying: model.lying };
  if (sky) {
    // Only the towns read lately, so no list of places builds up.
    for (const [k, v] of kept) if (d.now - v.at >= STALE_MS) kept.delete(k);
    kept.set(key, { at: d.now, sky });
    return sky;
  }
  return had && d.now - had.sky.at < STALE_MS ? had.sky : null;
}

/* ── The endpoint ── */

export interface SkyRouteDeps {
  desk: DeskDeps;
  here: HereDeps;
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store" } });

/**
 * The answer to both: the sky (null when nothing could be read) and the place it is over, which also gives the hour.
 * While he is away, his home's own sky too: the Haven shows only that one.
 */
async function answer(d: HereDeps): Promise<{ sky: SkyNow | null; here: Here; homeSky?: SkyNow | null }> {
  const spot = await hereNow(d), away = spot.by !== "home";
  const [sky, homeSky] = await Promise.all([skyNow(d, spot).catch(() => null), away ? homeSpot(d).then((home) => skyNow(d, home)).catch(() => null) : null]);
  return { sky, ...(away && { homeSky }), here: { lat: spot.lat, lon: spot.lon, zone: spot.zone ?? HOME_TZ, by: spot.by } };
}

export async function skyGet(request: Request, deps: SkyRouteDeps): Promise<Response> {
  const signed = await requireSession(request, deps.desk);
  if (!signed.ok) return signed.response;
  return withCookie(json(await answer(deps.here)), signed);
}

/** A device says where it is, and gets the sky there back. */
export async function skyPost(request: Request, deps: SkyRouteDeps): Promise<Response> {
  const signed = await requireSession(request, deps.desk);
  if (!signed.ok) return signed.response;
  if (!(request.headers.get("content-type") ?? "").startsWith("application/json")) return withCookie(json({ error: "bad-request" }, 415), signed);
  const raw = await request.text().catch(() => "");
  let body: unknown = null;
  try {
    body = raw.length <= 400 ? JSON.parse(raw) : null;
  } catch {
    /* refused below */
  }
  if (!(await tellHere(deps.here, body))) return withCookie(json({ error: "bad-request" }, 400), signed);
  return withCookie(json(await answer(deps.here)), signed);
}

const live = (): SkyRouteDeps => {
  const blob = pickBlob(process.env);
  const now = Date.now();
  return {
    desk: { deskKey: process.env.FOUNDRY_DESK_KEY ?? "", store: pickAuthStore(process.env), now },
    here: { fetch: (u, i) => fetch(u, i), blob, zip: async () => (blob ? (await readKroger(blob)).zip : ""), now },
  };
};
export const skyRoute = {
  GET: (request: Request) => skyGet(request, live()),
  POST: (request: Request) => skyPost(request, live()),
};
