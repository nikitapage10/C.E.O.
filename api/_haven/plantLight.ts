/**
 * Denver's sun, day by day, for the plants' dates (#1352, plantPace.ts): Open-Meteo's measured total for each day gone,
 * keyless and free, kept in the private store (`haven/plant-light.json`). Asked for once a day by the five-minute beat,
 * for the town only, like the forecast (api/_skippy/weather.ts). A day it can't get counts as the season's average.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import type { BlobBackend } from "../_blob.js";
import { homeSpot, METEO_BASE, type WeatherDeps } from "../_skippy/weather.js";
import { HOME_TZ } from "../_skippy/clock.js";
import { readJson, updateJson } from "./json.js";
import { dayNumber } from "./plantShape.js";
import { keyOfDay, type SunDays } from "./plantPace.js";

export const LIGHT_PATH = "haven/plant-light.json";
/** Days kept: longer than any pot lasts. */
const KEEP_DAYS = 200;
/** After a refusal, asked again this much later. */
const RETRY_MS = 6 * 3_600_000;
/** The most sun a day can hold there; anything else isn't a reading. */
const SUN_TOP = 40;

interface LightFile {
  days: SunDays;
  tried: number;
}

function fileOf(v: unknown): LightFile {
  const f = (v && typeof v === "object" ? v : {}) as { days?: unknown; tried?: unknown };
  const days = Object.entries(f.days && typeof f.days === "object" ? f.days : {}).filter((e): e is [string, number] => /^\d{4}-\d{2}-\d{2}$/.test(e[0]) && typeof e[1] === "number" && e[1] >= 0 && e[1] <= SUN_TOP);
  return { days: Object.fromEntries(days), tried: typeof f.tried === "number" ? f.tried : 0 };
}

export const sunDays = async (blob: BlobBackend): Promise<SunDays> => fileOf(await readJson<unknown>(blob, LIGHT_PATH, {})).days;

/** Fetches the days that are missing, once yesterday is over. A day already kept is never changed, so a date never wobbles. */
export async function refreshSun(blob: BlobBackend, d: WeatherDeps): Promise<"kept" | "added" | "failed"> {
  const have = fileOf(await readJson<unknown>(blob, LIGHT_PATH, {})), today = dayNumber(d.now);
  if (have.days[keyOfDay(today - 1)] !== undefined || d.now - have.tried < RETRY_MS) return "kept";
  const found: SunDays = {};
  try {
    const spot = await homeSpot(d);
    const q = new URLSearchParams({ latitude: String(spot.lat), longitude: String(spot.lon), daily: "shortwave_radiation_sum", past_days: "92", forecast_days: "1", timezone: HOME_TZ });
    const res = await d.fetch(`${METEO_BASE}?${q}`, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(8_000) });
    const daily = res.ok ? ((await res.json()) as { daily?: { time?: unknown[]; shortwave_radiation_sum?: unknown[] } }).daily : undefined;
    daily?.time?.forEach((day, i) => {
      const sun = daily.shortwave_radiation_sum?.[i];
      if (typeof day === "string" && day < keyOfDay(today) && typeof sun === "number") found[day] = sun;
    });
  } catch {
    /* counted as a refusal below */
  }
  await updateJson<unknown, null>(blob, LIGHT_PATH, {}, (cur) => {
    const days = Object.entries({ ...found, ...fileOf(cur).days }).filter(([day]) => day >= keyOfDay(today - KEEP_DAYS));
    return { next: { days: Object.fromEntries(days), tried: d.now }, result: null };
  });
  return Object.keys(found).length ? "added" : "failed";
}
