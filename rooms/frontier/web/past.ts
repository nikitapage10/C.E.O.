import { local, type Entry } from "./album.ts";
import { HOME_ID, kmBetween, type Cat, type Memory, type Place } from "./places.ts";

/**
 * Plans that become memories by themselves (#1381; Nikita, 2026-12-30: "how else are we going to fill out frontier", "do it
 * for all the methods"). Once an outing in his calendar is over it belongs in his journal. Only what has a hall or a house
 * of its own name: errands, appointments, work, the road there and anybody's home address stay out.
 */

/** What isn't an outing to remember, by its own words. */
const NOT = /^busy$|\b(meeting|call|zoom|teams|webinar|interview|flight|fly|drive|driving|uber|lyft|travel|parking|check.?in|check.?out|stay at|birthday|standup|sync|reminder|appointment|appt|doctor|dr\.|dentist|dental|therap\w*|clinic|hospital|medical|exam|checkup|check-up|vet|surgery|physical|blood|pharmacy|haircut|barber|gym|workout|training|session|class|delivery|pick.?up|drop.?off|laundry|groceries|oil change|service|repair|cancel\w*|tentative|maybe|hold)\b/i;
const ONLINE = /\b(zoom|meet\.google|teams|webex|https?:|phone|online|virtual)\b/i;
/** Somebody's home, or a bare street address: never looked up. */
const PRIVATE = /^\s*#?\d|['’]s\b.*\b(place|house|home|apartment|apt)\b|\b(home|my place|apartment|apt|unit)\b/i;
const CARE = /\b(clinic|hospital|medical|dental|dentist|health|veterinary|animal|pharmacy|lab|law|court|bank)\b/i;

export interface Done {
  /** The same on every device, so two of them write it down once. */
  id: string;
  n: string;
  s: number;
  /** The hall's own name, and the town when the entry says it. */
  hall: string;
  ask: string;
}
const idOf = (key: string): string => {
  let h = 2166136261;
  for (const c of key) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return `c-${h.toString(36)}${key.length.toString(36)}`;
};
/** The outings among some calendar entries that are over. Weekly ones are his routine, not something to remember. */
export function doneOf(entries: ReadonlyArray<Entry & { id?: string }>, now: number): Done[] {
  return entries.flatMap((e) => {
    const parts = (e.where ?? "").split(/[,\n]/).map((x) => x.trim()).filter(Boolean), hall = parts[0] ?? "";
    if (!hall || e.f > now || e.f - e.s > 14 * 3_600_000 || /_\d{8}T/.test(e.id ?? "") || NOT.test(e.n) || ONLINE.test(e.where!) || PRIVATE.test(hall) || CARE.test(hall)) return [];
    // The street stays behind: the name and the town are enough to find a hall.
    const town = parts.slice(1).find((x) => !/\d/.test(x) && x.length > 2);
    return [{ id: idOf(`${e.id ?? e.n}|${e.s}`), n: e.n.slice(0, 90), s: e.s, hall: hall.slice(0, 90), ask: [hall, town].filter(Boolean).join(", ") }];
  });
}
const KIND: Array<[Cat, RegExp]> = [
  ["food", /\b(dinner|lunch|brunch|breakfast|drinks|coffee|restaurant|reservation)\b/i],
  ["sport", /\b(hike|ski\w*|snowboard\w*|golf|climb\w*|bike ride|run|race|game)\b/i],
];
/** One of them as a moment, now its spot is known. Null when his journal has it already: that day, there. */
export function momentOf(d: Done, at: { lat: number; lng: number }, zone: string | null, memories: readonly Memory[]): Memory | null {
  const { d: day, h } = local(d.s, zone);
  if (memories.some((m) => m.id === d.id || (m.d === day && !m.e && kmBetween(m, at) < 0.6))) return null;
  return { id: d.id, n: d.n, t: "", d: day, a: Math.round(h * 4) / 4, lat: at.lat, lng: at.lng, ...(d.hall !== d.n && { at: d.hall }), c: KIND.find(([, r]) => r.test(d.n))?.[0] ?? "fun", ph: [], found: true };
}
/** One of his own places by that name, which needs no looking up. */
export const ownPlace = (hall: string, places: readonly Place[]): Place | undefined => places.find((p) => p.id !== HOME_ID && !p.trip && [p.n, ...p.a].some((x) => x.toLowerCase() === hall.toLowerCase()));
const named = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f'’]/g, "").split(/[^a-z0-9]+/).filter((w) => w.length > 2 && w !== "the");
/** The answer that really is that hall: its name says so, and it stands where he could have been that day. Nothing, sooner than a wrong one. */
export function thatHall<T extends { name: string; lat: number; lng: number }>(d: Done, found: readonly T[], about: ReadonlyArray<{ lat: number; lng: number }>): T | undefined {
  const want = named(d.hall);
  return found.find((f) => {
    const got = named(f.name);
    return want.length > 0 && want.filter((w) => got.includes(w)).length >= want.length * 0.6 && about.some((p) => kmBetween(p, f) < 150);
  });
}
