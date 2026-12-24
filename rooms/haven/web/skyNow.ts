import { CLEAR, lookOf, type SkyLook, type SkyNow } from "@ceo/engine/web/home/outside.ts";

/**
 * The weather round the house (#1358): always his home's own (`useHomeSky`,
 * @ceo/engine/web/home/outside.ts, #1386), also while the rest of the Desk stands under the sky where he is. Nothing read, nothing drawn: a clear sky, and no line.
 */
export { CLEAR, lookOf, type SkyLook, type SkyNow };

/** The line under the house's name: "19°F and partly cloudy outside, wind 12 mph". */
export function skyLine(s: SkyNow): string {
  const words = s.words.charAt(0).toLowerCase() + s.words.slice(1).toLowerCase();
  return `${s.temp === null ? "" : `${s.temp}°F and `}${words} outside${s.wind >= 5 ? `, wind ${s.wind} mph` : ""}`;
}
