/**
 * The sky over the Haven's house: what the weather is doing outside right now, as the drawing needs it. Shared by the
 * function that reads it (sky.ts) and the browser that draws it (rooms/haven/web/skyNow.ts). Pure.
 */

export interface SkyNow {
  /** In plain words: "Light snow", "Mostly cloudy". */
  words: string;
  /** Degrees Fahrenheit. */
  temp: number | null;
  /** How much of the sky is covered, 0 to 1. */
  cloud: number;
  /** How hard it is raining and snowing, 0 (not) to 1 (heavy). Both at once is sleet. */
  rain: number;
  snow: number;
  /** Fog, haze or smoke, 0 (clear air) to 1 (can't see across the street). */
  fog: number;
  /** Thunder is being reported. */
  storm: boolean;
  /** Miles an hour, and the compass bearing it blows from. */
  wind: number;
  windFrom: number | null;
  /** Snow lying on the ground, 0 to 1 (about four inches); null when nothing says. */
  lying: number | null;
  /** When it was measured (ms), and who measured it. */
  at: number;
  source: "station" | "model";
}

const clamp = (n: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, n));
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** A sky from the wire, every field checked; null when it isn't one. */
export function readSky(v: unknown): SkyNow | null {
  const s = obj(v);
  const at = num(s.at);
  if (at === null || typeof s.words !== "string") return null;
  const share = (k: string) => clamp(num(s[k]) ?? 0);
  const lying = num(s.lying), from = num(s.windFrom);
  return {
    words: s.words.slice(0, 60),
    temp: num(s.temp),
    cloud: share("cloud"),
    rain: share("rain"),
    snow: share("snow"),
    fog: share("fog"),
    storm: s.storm === true,
    wind: clamp(num(s.wind) ?? 0, 0, 150),
    windFrom: from === null ? null : ((from % 360) + 360) % 360,
    lying: lying === null ? null : clamp(lying),
    at,
    source: s.source === "model" ? "model" : "station",
  };
}
