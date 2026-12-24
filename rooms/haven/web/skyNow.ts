import { CLEAR, lookOf, type Outside, type SkyLook, type SkyNow } from "@ceo/engine/web/home/outside.ts";

/**
 * The weather round the house (#1358): the Desk's one sky (@ceo/engine/web/home/outside.ts, #1386), so it is what
 * Nikita has overhead where he is, not always Denver's. Nothing read, nothing drawn: a clear sky, and no line.
 */
export { CLEAR, lookOf, type SkyLook, type SkyNow };

/** The line under the house's name: "19°F and partly cloudy outside, wind 12 mph"; "where you are" when he isn't home. */
export function skyLine(s: SkyNow, away = false): string {
  const words = s.words.charAt(0).toLowerCase() + s.words.slice(1).toLowerCase();
  return `${s.temp === null ? "" : `${s.temp}°F and `}${words} ${away ? "where you are" : "outside"}${s.wind >= 5 && !away ? `, wind ${s.wind} mph` : ""}`;
}
/** He is somewhere else than home, as far as the Desk knows. */
export const isAway = (o: Outside): boolean => !!o.here && o.here.by !== "home";
