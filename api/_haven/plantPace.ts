/**
 * How fast a pot empties (#1352; Nikita, 2026-12-23: "automate as much of that as possible"), so its next date moves by
 * itself and says why. Pure and with no server imports: the page and the store count with the same code.
 *
 * easyplant's own rule is a fill about once a month (60 days for a snake plant or a ZZ), longer in winter, because a
 * plant drinks less with less light (help.easyplant.com, "cold seasons" and "How often should I fill"). So a day counts
 * for more or less than one by how much sun Denver had: measured where it is known (plantLight.ts), the season's
 * average where it isn't. How strongly is our own guess and stays gentle: the cabinet has its own grow light, the
 * office pair only a window. A pot that was still damp when its day came teaches its own number. Nothing measures a pot,
 * so all of it is an estimate and is worded as one.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

/** Sun on Denver by calendar day ("2026-12-22"), megajoules a square metre. Days not in it count as the season's average. */
export type SunDays = Record<string, number>;

/** Denver's sun over a whole year, a day. */
export const SUN_MEAN = 17;
/** What a season gives, a day: about 9 at New Year and 25 at midsummer. */
export const sunNormal = (dayOfYear: number): number => SUN_MEAN + 8.2 * Math.cos((2 * Math.PI * (dayOfYear - 172)) / 365);

/** How much of a pot's pace follows the sun: its own light evens it out. */
export const SUN_SHARE = { cabinet: 0.15, office: 0.35 } as const;

export const DAY_MS = 86_400_000;
/** A count of days (plantShape.ts `dayNumber`) as "2026-12-22". */
export const keyOfDay = (n: number): string => new Date(n * DAY_MS).toISOString().slice(0, 10);
function normalOn(n: number): number {
  const d = new Date(n * DAY_MS);
  return sunNormal((n * DAY_MS - Date.UTC(d.getUTCFullYear(), 0, 0)) / DAY_MS);
}

/** How many average days one day counts for. */
const pace = (n: number, share: number, sun: SunDays): number => 1 + share * ((sun[keyOfDay(n)] ?? normalOn(n)) / SUN_MEAN - 1);

/** Average days' worth of water used from day `from` up to day `to`. */
export function usedBetween(from: number, to: number, share: number, sun: SunDays): number {
  let used = 0;
  for (let n = from; n < to; n++) used += pace(n, share, sun);
  return used;
}

/** The first day by which `units` average days of water are gone. */
export function dryOn(from: number, units: number, share: number, sun: SunDays): number {
  let left = units, n = from;
  // A hair of slack, so a sum of ones is that many days; twice the time is the most it ever waits.
  while (left > 1e-6 && n - from < units * 2) left -= pace(n++, share, sun);
  return n;
}

/** The days a pot really lasted, from the cycles that ended with it still damp on its day: a mean of the last three, kept within reason. */
export function learnedUnits(cycles: readonly number[], every: number): number | null {
  const last = cycles.slice(-3);
  if (!last.length) return null;
  const mean = last.reduce((a, b) => a + b, 0) / last.length;
  return Math.min(every * 1.6, Math.max(every, mean));
}

/** Why the date isn't the plain calendar one, in a sentence or two; "" when the light and the past didn't move it. */
export function whyMoved(from: number, dry: number, every: number, units: number, sun: SunDays): string {
  const said: string[] = [], later = dry - from > every;
  if (dry - from === every) return "";
  if (units > every + 0.5) said.push("It was still damp when its day came before, so it gets longer now.");
  let normal = 0, seen = 0, usual = 0, days = 0;
  for (let n = from; n < dry; n++) {
    const s = sun[keyOfDay(n)];
    normal += normalOn(n);
    if (s === undefined) continue;
    seen += s;
    usual += normalOn(n);
    days++;
  }
  const mean = normal / (dry - from), sky = days >= 5 ? seen / usual : 1;
  if (later && mean < 14.5) said.push("Short winter days mean it drinks less.");
  if (!later && mean > 19.5) said.push("Long summer days mean it drinks more.");
  if (later && sky < 0.88) said.push("Denver has been cloudier than usual too.");
  if (!later && sky > 1.12) said.push("Denver has been sunnier than usual too.");
  return (said.length ? said : [later ? "It has had less light than usual." : "It has had more light than usual."]).join(" ").replace(/^Denver has been (\w+) than usual too\.$/, "Denver has been $1 than usual.");
}
