import { dayLevel, glowLevel, sunAt } from "@ceo/engine/web/home/daylight.ts";

/** Which set of pictures the hour in Denver calls for (#1374). */
export type Mood = "day" | "dusk" | "night";
export function moodAt(when: Date): Mood {
  const { alt } = sunAt(when);
  return glowLevel(alt) > 0.22 ? "dusk" : dayLevel(alt) > 0.5 ? "day" : "night";
}
