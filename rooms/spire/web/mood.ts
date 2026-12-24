import { dayLevel, glowLevel } from "@ceo/engine/web/home/daylight.ts";

/** Which set of pictures the sun's height calls for (#1374). */
export type Mood = "day" | "dusk" | "night";
export const moodOf = (alt: number): Mood => (glowLevel(alt) > 0.22 ? "dusk" : dayLevel(alt) > 0.5 ? "day" : "night");

/** What it is like outside, as the Spire draws it (weather.ts). Amounts are 0 to 1. */
export interface Weather {
  cloud: number;
  rain: number;
  snow: number;
  fog: number;
  storm: boolean;
  /** Which way things blow across the picture, left (-) or right (+), and how hard. */
  wind: number;
}
export const FAIR: Weather = { cloud: 0, rain: 0, snow: 0, fog: 0, storm: false, wind: 0 };

/** The shared weather (packages/engine/src/web/home/outside.ts) as the Spire draws it. The pictures look north, so an east wind blows to the left. */
export function weatherOf(look: { cloud: number; rain: number; snow: number; fog: number; storm: boolean; drift: readonly [number, number] }): Weather {
  const { cloud, rain, snow, fog, storm } = look;
  return { cloud: storm ? 1 : Math.max(cloud, rain > 0 || snow > 0 ? 0.8 : 0), rain: storm ? Math.max(0.5, rain) : rain, snow, fog, storm, wind: Math.max(-1.6, Math.min(1.6, look.drift[0] * 0.5)) };
}
