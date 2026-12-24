/**
 * What the closet works out by itself (#1348, 2026-12-24), so it asks nothing of Nikita: how dressed up a day is and the
 * next trip, both read from his calendar by plain rules (no model, nothing stored), a laid-out outfit logged as worn once
 * its day is over, and washed pieces back on the rail after a few days.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import type { Closet, Look, Occasion } from "./closetShape.js";
import type { CalEvent } from "./google/calendar.js";

/** Days a piece stays in the wash before it counts as clean again. */
export const WASH_DAYS = 3;

export interface DayPlan {
  occasion: Occasion;
  /** The event that decided it, in his own words, and its local time when it has one ("19:00"). */
  what: string;
  at?: string;
}

export interface TripPlan {
  what: string;
  place: string;
  from: string;
  to: string;
}

const DRESSY = /\b(wedding|gala|black[- ]tie|cocktails?|opera|ballet|symphony|ceremony|graduation|funeral|memorial service|interview)\b/i;
const SMART = /\b(dinner|supper|brunch|date night|anniversary|reservation|restaurant|theat(?:er|re)|client|meeting|conference|presentation|networking|party|reception|church|christmas|new year'?s eve)\b/i;
/** Words that take the dressing up back out: calls from home, chores and errands around the word. */
const AT_HOME = /\b(zoom|teams|google meet|phone call|call with|virtual|online|webinar|remote|remind(?:er)?|buy|order|prep|cook|pick up|rsvp|plan)\b/i;

const dayAfter = (day: string, n: number) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** The last day an event touches. A whole-day event's end is the morning after it. */
const lastDay = (e: CalEvent) => (e.allDay && e.end > e.start ? dayAfter(e.end.slice(0, 10), -1) : e.end.slice(0, 10));

/** How dressed up a day is, by its dressiest event; null when nothing on it says. */
export function planOf(events: readonly CalEvent[], day: string): DayPlan | null {
  const on = events.filter((e) => e.start.slice(0, 10) <= day && lastDay(e) >= day && !AT_HOME.test(e.title));
  const pick = on.find((e) => DRESSY.test(e.title)) ?? on.find((e) => SMART.test(e.title));
  if (!pick) return null;
  return { occasion: DRESSY.test(pick.title) ? "dressy" : "smart", what: pick.title, ...(!pick.allDay && pick.start.startsWith(day) && { at: pick.start.slice(11) }) };
}

const TRIP = /\b(trip|travel(?:l?ing)?|vacation|visit(?:ing)?|getaway|flights?|fly(?:ing)?)\b/i;
const FLIGHT = /\b(flights?|fly(?:ing)?)\b/i;
/** The place a title names: "Trip to Lisbon", "Flight UA 12 to Austin, TX", "Visiting Boston". */
function placeOf(e: CalEvent): string {
  const m = /\b(?:to|in|visit(?:ing)?)\s+(?!the\b)(\p{Lu}[\p{L}.'’-]*(?:[ ,]+\p{Lu}[\p{L}.'’-]*){0,3})/u.exec(e.title);
  const place = m?.[1]?.replace(/[ ,.]+$/, "") ?? "";
  // A bare airport code isn't a town the forecast knows.
  return /^\p{Lu}{3}$/u.test(place) ? "" : place;
}

/** The next trip away from `home` on the calendar, or null: a stay of two days or more, or a flight out and the one after it. */
export function tripOf(events: readonly CalEvent[], today: string, home: string): TripPlan | null {
  const town = home.split(",")[0]!.trim().toLowerCase();
  const away = (place: string) => place !== "" && place.split(",")[0]!.trim().toLowerCase() !== town;
  const ahead = events.filter((e) => e.start.slice(0, 10) >= today && TRIP.test(e.title));
  for (const e of ahead) {
    const place = placeOf(e);
    if (!away(place)) continue;
    const from = e.start.slice(0, 10);
    const last = lastDay(e);
    if (last > from && !FLIGHT.test(e.title)) return { what: e.title, place, from, to: last };
    if (!FLIGHT.test(e.title)) continue;
    const back = ahead.find((x) => FLIGHT.test(x.title) && x.start.slice(0, 10) > from && placeOf(x) !== place);
    return { what: e.title, place, from, to: back ? back.start.slice(0, 10) : dayAfter(from, 3) };
  }
  return null;
}

/**
 * The closet brought up to today, or null when it already is: each outfit laid out for a day now over is logged as worn
 * that day (unless he logged something else himself), and a piece WASH_DAYS in the wash is clean.
 */
export function tidied(c: Closet, looks: readonly Look[], today: string): Closet | null {
  const wore = new Map<string, string[]>();
  for (const l of looks) if (l.day && l.day < today && !c.items.some((i) => i.worn.includes(l.day!))) for (const id of l.items) wore.set(id, [...(wore.get(id) ?? []), l.day]);
  const due = dayAfter(today, -WASH_DAYS);
  let changed = false;
  const items = c.items.map((i) => {
    const days = wore.get(i.id);
    const dry = i.wash && (i.washed ?? i.updated.slice(0, 10)) <= due;
    if (!days && !dry) return i;
    changed = true;
    const next = { ...i, worn: days ? [...new Set([...i.worn, ...days])].sort() : i.worn };
    if (dry) {
      delete next.wash;
      delete next.washed;
    }
    return next;
  });
  return changed ? { ...c, items } : null;
}
