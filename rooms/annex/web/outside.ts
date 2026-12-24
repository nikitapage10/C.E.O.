import type { Outside, SkyLook } from "@ceo/engine/web/home/outside.ts";
import type { Weather } from "./glasshouse.ts";

/**
 * The weather past the Glasshouse's glass (#1375): the Desk's one sky (@ceo/engine/web/home/outside.ts, #1386).
 * Signed out, or with nothing read, the house keeps its fair sky and says nothing about it.
 */
export const weatherOf = ({ cloud, rain, snow, fog, lying, storm, gloom }: SkyLook): Weather => ({ cloud, rain, snow, fog, lying, storm, gloom });

/** "19°F and light snow outside", or "where you are" when he isn't home. */
export function outsideLine({ sky, here }: Pick<Outside, "sky" | "here">): string | null {
  return sky && `${sky.temp === null ? "" : `${Math.round(sky.temp)}°F and `}${sky.words.toLowerCase()} ${here && here.by !== "home" ? "where you are" : "outside"}`;
}
