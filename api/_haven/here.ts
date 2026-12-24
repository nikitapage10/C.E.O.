/**
 * Where Nikita is now, to the nearest town, for the sky every page of the Desk draws (#1386): its weather and its hour.
 * Only the picture of the sky follows him. What runs the home (climate, the plants' light, the forecast) keeps the
 * home's own place (api/_skippy/weather.ts `homeSpot`).
 *
 * Best first:
 *   1. a reading from one of his own devices, where he has allowed the Desk to have it, rounded to a tenth of a degree
 *      (about seven miles) in the browser and again here;
 *   2. his phone's clock standing in another time zone than home's: the trip Home has for today, else that zone's city;
 *   3. with no phone heard from: the trip Home has for today;
 *   4. home.
 * One small private file holds the last reading and the phone's last time zone. Each new one replaces the one before, so
 * there is never a trail, and both lapse after two days. Nothing here is logged or public.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import type { BlobBackend } from "../_blob.js";
import { HOME_STORE } from "../_home/route.js";
import { HOME_TZ } from "../_skippy/clock.js";
import { GEO_BASE, homeSpot, METEO_BASE, type WeatherDeps } from "../_skippy/weather.js";
import { readJson, updateJson } from "./json.js";

export const HERE_PATH = "desk/here.json";
/** How long a device's word stands. */
export const HERE_KEEP_MS = 48 * 3_600_000;
const REQUEST_MS = 4_000;

export interface Spot {
  lat: number;
  lon: number;
  /** The place's time zone, when known. */
  zone: string | null;
  /** Home, or somewhere else, and how that is known. */
  by: "device" | "trip" | "clock" | "home";
}
interface HereFile {
  spot?: { lat: number; lon: number; zone: string | null; at: number };
  clock?: { zone: string; at: number };
}
export interface HereDeps extends WeatherDeps {
  blob: BlobBackend | null;
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
/** A tenth of a degree: the town, never the street. */
const town = (n: number) => Math.round(n * 10) / 10;
const place = (lat: unknown, lon: unknown): { lat: number; lon: number } | null =>
  typeof lat === "number" && typeof lon === "number" && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat: town(lat), lon: town(lon) } : null;

/** A time zone's name as the browser gives it ("America/New_York"), or null for anything else. */
export function zoneName(v: unknown): string | null {
  if (typeof v !== "string" || !/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){1,2}$/.test(v) || v.length > 48) return null;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: v });
    return v;
  } catch {
    return null;
  }
}

function fileOf(v: unknown, now: number): HereFile {
  const f = obj(v), s = obj(f.spot), c = obj(f.clock), at = place(s.lat, s.lon), zone = zoneName(c.zone);
  const fresh = (t: unknown): t is number => typeof t === "number" && now - t < HERE_KEEP_MS;
  return { ...(at && fresh(s.at) && { spot: { ...at, zone: zoneName(s.zone), at: s.at } }), ...(zone && fresh(c.at) && { clock: { zone, at: c.at } }) };
}

/** The trip Home has for today (in the home's own days), at the place Frontier pinned for it. */
export function tripToday(items: unknown, now: number): { lat: number; lon: number } | null {
  const all = Object.entries(obj(items)).map(([k, x]) => [k, obj(obj(x).v)] as const);
  const today = new Date(now).toLocaleDateString("en-CA", { timeZone: HOME_TZ });
  for (const [k, t] of all) {
    if (!k.startsWith("trip:") || t.st === "Idea" || typeof t.from !== "string" || t.from > today || (typeof t.to === "string" ? t.to : t.from) < today) continue;
    const pin = all.find(([key, p]) => key.startsWith("place:") && p.tr === k.slice(5)), at = pin && place(pin[1].la, pin[1].ln);
    if (at) return at;
  }
  return null;
}

const cities = new Map<string, { lat: number; lon: number } | null>();
export const forgetHere = () => cities.clear();
async function getJson(d: HereDeps, url: string): Promise<Record<string, unknown>> {
  const res = await d.fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(REQUEST_MS) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return obj(await res.json());
}
/** The city a time zone is named after. */
async function cityOf(d: HereDeps, zone: string): Promise<{ lat: number; lon: number } | null> {
  const had = cities.get(zone);
  if (had !== undefined) return had;
  try {
    const got = await getJson(d, `${GEO_BASE}?${new URLSearchParams({ name: zone.split("/").pop()!.replace(/_/g, " "), count: "10", language: "en", format: "json" })}`);
    const r = (Array.isArray(got.results) ? got.results : []).map(obj).find((x) => x.timezone === zone), at = r ? place(r.latitude, r.longitude) : null;
    cities.set(zone, at);
    return at;
  } catch {
    return null;
  }
}

/** Where he is now, as well as the Desk knows. */
export async function hereNow(d: HereDeps): Promise<Spot> {
  const f = d.blob ? fileOf(await readJson<unknown>(d.blob, HERE_PATH, {}).catch(() => ({})), d.now) : {};
  // A phone that has since shown another zone has moved on from the last reading.
  const moved = f.spot && f.clock && f.spot.zone && f.clock.at > f.spot.at && f.clock.zone !== f.spot.zone;
  if (f.spot && !moved) return { lat: f.spot.lat, lon: f.spot.lon, zone: f.spot.zone, by: "device" };
  if (f.clock?.zone !== HOME_TZ) {
    const trip = d.blob ? tripToday((await readJson<{ items?: unknown }>(d.blob, HOME_STORE, {}).catch(() => ({ items: null }))).items, d.now) : null;
    if (trip) return { ...trip, zone: f.clock?.zone ?? null, by: "trip" };
    const city = f.clock ? await cityOf(d, f.clock.zone) : null;
    if (city) return { ...city, zone: f.clock!.zone, by: "clock" };
  }
  const home = await homeSpot(d);
  return { lat: home.lat, lon: home.lon, zone: HOME_TZ, by: "home" };
}

/** What a device says about where it is: `{ lat, lon }` and, from a phone or tablet, `{ zone }`. False when it says neither. */
export async function tellHere(d: HereDeps, body: unknown): Promise<boolean> {
  const b = obj(body), at = place(b.lat, b.lon), clock = zoneName(b.zone);
  if (!d.blob || (!at && !clock)) return false;
  const zone = at && (await getJson(d, `${METEO_BASE}?${new URLSearchParams({ latitude: String(at.lat), longitude: String(at.lon), timezone: "auto" })}`).then((x) => zoneName(x.timezone), () => clock));
  await updateJson<unknown, null>(d.blob, HERE_PATH, {}, (cur) => {
    const was = fileOf(cur, d.now);
    return { next: { ...was, ...(at && { spot: { ...at, zone, at: d.now } }), ...(clock && { clock: { zone: clock, at: d.now } }) }, result: null };
  });
  return true;
}
