import type { Point } from "./places.ts";
import type { SkyNow } from "@ceo/engine/web/home/outside.ts";
import type { SkyFacts } from "./engine/world.d.ts";

/**
 * The three things Frontier asks of the outside besides the map's own squares (#1381): what a searched name is and where
 * (OpenStreetMap's Nominatim, only when he presses Enter or a Find button), the weather over the part of the world on
 * screen (Open-Meteo, to the nearest tenth of a degree), and a drive, which is worked out here in a worker from the map
 * itself. None of them is told who he is, where he lives or what he has saved.
 */

export interface Found {
  name: string;
  /** Its town and country, or its street. */
  line: string;
  lat: number;
  lng: number;
  /** How close to stand to see it. */
  zoom: number;
  kind: string;
}
const FIND = "https://nominatim.openstreetmap.org/search";
const found = new Map<string, Found[]>();
let last = 0;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Towns of every size: he lands among their buildings, however large the area they are drawn with. */
const TOWN = /^(city|town|village|hamlet|suburb|borough|municipality|neighbourhood|quarter)$/;
/** Cities that are also their own state or province, and are listed as one. */
const CITY_STATE = /^(Tokyo|Berlin|Hamburg|Bremen|Vienna|Brussels|Brussels-Capital|Madrid|Moscow|Saint Petersburg|Istanbul|Beijing|Shanghai|Tianjin|Chongqing|Hong Kong|Macau|Seoul|Busan|Bangkok|Jakarta|Singapore|Mexico City|Delhi|Dubai|Abu Dhabi|Buenos Aires|Bogot[aá]|Washington|District of Columbia|Monaco|Vatican City|Prague|Budapest|Oslo|Kyiv|Bucharest|Sofia)$/;

export function readFound(v: unknown): Found[] {
  const list = (Array.isArray(v) ? v : []).flatMap((x: Record<string, unknown>) => {
    const lat = Number(x?.lat), lng = Number(x?.lon), all = typeof x?.display_name === "string" ? x.display_name : "";
    if (!all || !Number.isFinite(lat) || !Number.isFinite(lng)) return [];
    const parts = all.split(", ");
    const name = (typeof x.name === "string" && x.name) || (/^\d/.test(parts[0]!) && parts[1] ? `${parts[0]} ${parts[1]}` : parts[0]!);
    const rank = Number(x.place_rank) || 30;
    const rest = parts.filter((p) => !name.includes(p) && !/^\d{4,}(-\d+)?$/.test(p));
    return [{ name: name.slice(0, 80), line: (rest.length > 3 ? [rest[0], ...rest.slice(-2)] : rest).join(", ").slice(0, 120), lat, lng, zoom: TOWN.test(String(x.addresstype)) || CITY_STATE.test(name) && x.category !== "highway" ? 14.4 : rank <= 4 ? 4.5 : rank <= 8 ? 6.2 : rank <= 12 ? 10 : rank <= 16 ? 14.2 : rank <= 22 ? 15 : 16.4, kind: String(x.addresstype === "county" ? "county" : (x.type ?? "place")).replace(/_/g, " ") }];
  });
  // Asked for Ouray, he means the town, not the county round it.
  const town = list[0]?.kind === "county" ? list.findIndex((f) => f.zoom === 14.4 && list[0]!.name.startsWith(f.name)) : -1;
  return town > 0 ? [list[town]!, ...list.filter((_, i) => i !== town)] : list;
}
/** Looks a name up anywhere in the world. Their rule is one question a second, and never while he is still typing. */
export async function find(words: string, near?: { lat: number; lng: number; zoom: number }): Promise<Found[] | null> {
  const q = words.trim().slice(0, 160);
  if (!q) return [];
  // Close in, what is around comes first; it still finds everything else.
  // Naming the state or country says he means somewhere in particular.
  const box = near && near.zoom > 8 && !/,\s*\S/.test(q) ? [near.lng - 0.6, near.lat + 0.45, near.lng + 0.6, near.lat - 0.45].map((x) => x.toFixed(1)).join() : "";
  const key = `${q.toLowerCase()}|${box}`;
  const had = found.get(key);
  if (had) return had;
  const gap = last + 1100 - Date.now();
  last = Math.max(Date.now(), last + 1100);
  if (gap > 0) await wait(gap);
  try {
    const res = await fetch(`${FIND}?${new URLSearchParams({ q, format: "jsonv2", limit: "7", "accept-language": "en", ...(box && { viewbox: box }) })}`, { credentials: "omit", headers: { Accept: "application/json" } });
    if (!res.ok) return null;
    const got = readFound(await res.json());
    found.set(key, got);
    return got;
  } catch {
    return null;
  }
}

export interface Weather extends SkyFacts {
  /** Fahrenheit. */
  temp: number;
  words: string;
  /** How far that place's clock is from UTC, in seconds. */
  offset: number;
}
const CODES: Array<[number, string]> = [[0, "Clear"], [2, "Some cloud"], [3, "Overcast"], [48, "Fog"], [57, "Drizzle"], [67, "Rain"], [77, "Snow"], [82, "Showers"], [86, "Snow showers"], [99, "Storm"]];
export function readWeather(v: unknown): Weather | null {
  const o = v && typeof v === "object" ? (v as { current?: Record<string, unknown>; utc_offset_seconds?: unknown }) : {}, c = o.current ?? {};
  const n = (k: string) => (typeof c[k] === "number" ? (c[k] as number) : NaN);
  const code = n("weather_code"), temp = n("temperature_2m");
  if (!Number.isFinite(code) || !Number.isFinite(temp)) return null;
  const snows = (code >= 71 && code <= 77) || code === 85 || code === 86, rains = !snows && code >= 51;
  const much = Math.min(1, 0.25 + (n("precipitation") || 0) / 4);
  return { temp: Math.round(temp), words: CODES.find((x) => code <= x[0])?.[1] ?? "Cloud", offset: typeof o.utc_offset_seconds === "number" ? o.utc_offset_seconds : 0, storm: code >= 95, cloud: Math.max(0, Math.min(1, (n("cloud_cover") || 0) / 100)), rain: rains ? much : 0, snow: snows ? Math.max(0.35, much) : 0, fog: code === 45 || code === 48 ? 1 : 0, lies: Math.max(0, Math.min(1, (n("snow_depth") || 0) / 0.06)) };
}
/** Over the town he is in, the map shows the Desk's one sky (#1386), so it never argues with the other pages. */
export const ownSky = (w: Weather, s: SkyNow | null): Weather => (s ? { ...w, ...(s.temp !== null && { temp: Math.round(s.temp) }), words: s.words, cloud: s.cloud, rain: s.rain, snow: s.snow, fog: s.fog, storm: s.storm, lies: s.lying ?? w.lies } : w);
export interface DayAhead {
  d: string;
  hi: number;
  lo: number;
  words: string;
}
export function readDays(v: unknown): DayAhead[] {
  const o = v && typeof v === "object" ? (v as { daily?: Record<string, unknown> }) : {}, at = (k: string): unknown[] => (Array.isArray(o.daily?.[k]) ? (o.daily[k] as unknown[]) : []);
  const hi = at("temperature_2m_max"), lo = at("temperature_2m_min"), code = at("weather_code");
  return at("time").flatMap((d, i) => {
    const [h, l, c] = [hi[i], lo[i], code[i]];
    return typeof d === "string" && typeof h === "number" && typeof l === "number" && typeof c === "number" ? [{ d, hi: Math.round(h), lo: Math.round(l), words: CODES.find((x) => c <= x[0])?.[1] ?? "Cloud" }] : [];
  });
}
/** The days ahead over a city, as far as a forecast reaches: two weeks. */
export async function daysAt(lat: number, lng: number): Promise<DayAhead[]> {
  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${new URLSearchParams({ latitude: lat.toFixed(1), longitude: lng.toFixed(1), daily: "weather_code,temperature_2m_max,temperature_2m_min", temperature_unit: "fahrenheit", timezone: "auto", forecast_days: "14" })}`, { credentials: "omit" });
  return res.ok ? readDays(await res.json()) : [];
}
const skies = new Map<string, { at: number; got: Promise<Weather | null> }>();
/** The weather over a patch of the world about ten kilometres wide, kept for a quarter of an hour. */
export function weatherAt(lat: number, lng: number): Promise<Weather | null> {
  const la = lat.toFixed(1), ln = lng.toFixed(1), key = `${la},${ln}`, had = skies.get(key);
  if (had && Date.now() - had.at < 900_000) return had.got;
  const got = fetch(`https://api.open-meteo.com/v1/forecast?${new URLSearchParams({ latitude: la, longitude: ln, current: "temperature_2m,weather_code,cloud_cover,precipitation,snow_depth", temperature_unit: "fahrenheit", timezone: "auto" })}`, { credentials: "omit" })
    .then(async (r) => (r.ok ? readWeather(await r.json()) : null))
    .catch(() => null);
  skies.set(key, { at: Date.now(), got });
  void got.then((x) => x || skies.delete(key));
  return got;
}

export interface Drive {
  km: number;
  /** Minutes on empty streets, with lights and parking. */
  min?: number;
  /** How many times longer the streets take right now, when live traffic can tell. */
  times?: number;
  path?: Point[];
  /** Too far to drive in one go: only the straight distance. */
  far?: boolean;
}
let worker: Worker | null = null;
let count = 0;
const asked = new Map<number, (d: Drive | null) => void>();
const TILES = "https://tiles.openfreemap.org/planet";
let tiles: Promise<string> | null = null;
/** A drive between two points, worked out on this device from the open map's streets. */
export async function drive(a: Point, b: Point): Promise<Drive | null> {
  tiles ??= fetch(TILES).then(async (r) => String(((await r.json()) as { tiles: string[] }).tiles[0]));
  const url = await tiles.catch(() => ((tiles = null), null));
  if (!url) return null;
  if (!worker) {
    worker = new Worker(new URL("./engine/paths.js", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }: MessageEvent<{ id: number; r?: Drive }>) => {
      asked.get(data.id)?.(data.r ?? null);
      asked.delete(data.id);
    };
  }
  const id = ++count;
  const got = new Promise<Drive | null>((r) => asked.set(id, r));
  worker.postMessage({ id, url, a, b });
  return got;
}
/** Several drives one after another as one; null when any of them has no road. */
export function joined(legs: ReadonlyArray<Drive | null>): Drive | null {
  if (!legs.length || legs.some((l) => !l?.path)) return null;
  const sum = (f: (d: Drive) => number) => legs.reduce((n, l) => n + f(l!), 0);
  return { km: sum((l) => l.km), min: sum((l) => l.min ?? 0), path: legs.flatMap((l, i) => l!.path!.slice(i ? 1 : 0)) };
}
export function endDrives(): void {
  worker?.terminate();
  worker = null;
  for (const f of asked.values()) f(null);
  asked.clear();
}
