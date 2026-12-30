import { HOME_ID, kmBetween, type Memory, type Place } from "./places.ts";

/**
 * His photo library as moments (#1381; Nikita, 2026-12-30: "how to get more memories and events and locations into
 * frontier"). A script on his Mac (scripts/photo-dates.py) lists when and where each photo was taken, no pictures, and he
 * opens that list here. It is read and sorted in his own browser: the list itself is never sent or stored, and only the
 * moments he keeps go to his private store.
 */

export interface Shot {
  at: number;
  lat: number;
  lng: number;
}
const LINE = /^(.*?)[\s,;|]+(-?\d{1,3}(?:\.\d+)?)°?[\s,;|]+(-?\d{1,3}(?:\.\d+)?)°?\s*$/;
const MOST = 1_000_000;
const good = (s: Shot) => Math.abs(s.lat) <= 85 && Math.abs(s.lng) <= 180 && (Math.abs(s.lat) > 0.01 || Math.abs(s.lng) > 0.01);

/** The list: a date, a latitude and a longitude to a line. Lines that aren't are left out. */
export function readList(text: string, home: { lat: number; lng: number } | null, now: number): Shot[] {
  const out: Shot[] = [];
  for (const row of text.split(/\r?\n/, MOST)) {
    const m = LINE.exec(row.slice(0, 200).trim());
    if (!m) continue;
    const said = m[1]!.replace(/["“”]/g, "").replace(/\s+at\s+/i, " ").replace(/[\u202f\u00a0]/g, " ").replace(/([+-]\d\d)(\d\d)$/, "$1:$2").trim();
    const at = Date.parse(said);
    if (Number.isFinite(at) && at > 0 && at < now + 86_400_000) out.push({ at, lat: Number(m[2]), lng: Number(m[3]) });
  }
  // Some lists put longitude first. Most photos are taken in his own half of the world.
  const turned = out.map((s) => ({ ...s, lat: s.lng, lng: s.lat }));
  const like = (list: Shot[]) => list.filter((s) => good(s) && (!home || kmBetween(s, home) < 5000)).length;
  return (like(turned) > like(out) ? turned : out).filter(good).sort((a, b) => a.at - b.at);
}

export type StayKind = "trip" | "night" | "day";
/** Something his photos say happened: he keeps it or skips it. */
export interface Stay {
  id: string;
  /** The year it is sorted under: its trip's, when it was on one. */
  y: string;
  kind: StayKind;
  /** What it may be called, from his calendar. Empty when nothing says. */
  n: string;
  at?: string;
  d: string;
  e?: string;
  /** The hours it ran, on the clocks there. */
  a: number;
  b: number;
  lat: number;
  lng: number;
  shots: number;
  /** The trip it was on: one in this stack, or one he already has. */
  trip?: string;
}
/** A timed entry in his calendar, as moments. */
export interface Entry {
  n: string;
  s: number;
  f: number;
  where?: string;
}
export interface Known {
  places: readonly Place[];
  memories: readonly Memory[];
  trips: ReadonlyArray<{ id: string; from?: string; to?: string; st: string }>;
  events: readonly Entry[];
  zone: ((lat: number, lng: number) => string) | null;
}

const HOUR = 3_600_000;
/** Further than this from where he lived that year is a trip. */
const AWAY_KM = 120;
/** Longer than this, he lived there. */
const TRIP_DAYS = 45;
/** A spot photographed on this many days of one year is somewhere he always is: home, work, his folks'. */
const ALWAYS_DAYS = 12;
const clocks = new Map<string, Intl.DateTimeFormat>();
/** The day and hour where it was taken. Past midnight still belongs to the night before. */
export function local(at: number, zone: string | null): { d: string; h: number } {
  const key = zone ?? "";
  let f = clocks.get(key);
  if (!f) clocks.set(key, (f = new Intl.DateTimeFormat("en-US", { ...(zone && { timeZone: zone }), year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })));
  const p = Object.fromEntries(f.formatToParts(at).map((x) => [x.type, Number(x.value)])) as Record<string, number>;
  const day = new Date(Date.UTC(p.year!, p.month! - 1, p.day! - (p.hour! < 5 ? 1 : 0)));
  return { d: day.toISOString().slice(0, 10), h: p.hour! + p.minute! / 60 };
}
const cell = (s: { lat: number; lng: number }, size: number) => [Math.round(s.lat / size), Math.round((s.lng * Math.cos((s.lat * Math.PI) / 180)) / size)] as const;
/** The photo with the most others near it. */
function heart(shots: readonly Shot[], size: number): { spot: Shot; n: number } {
  const by = new Map<string, Shot[]>();
  for (const s of shots) {
    const k = cell(s, size).join();
    const had = by.get(k);
    if (had) had.push(s);
    else by.set(k, [s]);
  }
  const most = [...by.values()].reduce((a, b) => (b.length > a.length ? b : a));
  const mid = (f: (s: Shot) => number) => most.map(f).sort((a, b) => a - b)[most.length >> 1]!;
  return { spot: { at: most[0]!.at, lat: mid((s) => s.lat), lng: mid((s) => s.lng) }, n: most.length };
}

/** Calendar entries that aren't an outing by themselves. */
const NOT_OUT = /^busy$|\b(meeting|call|zoom|teams|webinar|interview|flight|drive|drive back|stay at|birthday|standup|sync|reminder)\b/i;
/** What his calendar had on at that hour, the one that covers most of it. */
function calledBy(from: number, to: number, events: readonly Entry[]): Entry | undefined {
  let best: Entry | undefined, most = 0;
  for (const e of events) {
    if (NOT_OUT.test(e.n) || e.f - e.s > 14 * HOUR) continue;
    const over = Math.min(to, e.f + HOUR) - Math.max(from, e.s - 1.5 * HOUR);
    if (over > most) [best, most] = [e, over];
  }
  return best;
}

const idOf = (kind: string, at: number) => `${kind}${Math.floor(at / 1000).toString(36)}`;

/** Trips, nights out and days out, from when and where his photos were taken. The latest first, a trip before what happened on it. */
export function stackOf(shots: readonly Shot[], known: Known): { stays: Stay[]; always: number } {
  const home = known.places.find((p) => p.id === HOME_ID) ?? null;
  const at = shots.map((s) => ({ ...s, ...local(s.at, known.zone?.(s.lat, s.lng) ?? null) }));
  type S = (typeof at)[number];
  const yearOf = (s: S) => s.d.slice(0, 4);

  // Where he lived each year is the part of the world with photos on the most days: a library goes back past this home.
  const base = new Map<string, { lat: number; lng: number }>();
  const parts = new Map<string, Map<string, { days: Set<string>; list: S[] }>>();
  for (const s of at) {
    const y = yearOf(s), k = cell(s, 0.4).join();
    let of = parts.get(y);
    if (!of) parts.set(y, (of = new Map()));
    let part = of.get(k);
    if (!part) of.set(k, (part = { days: new Set(), list: [] }));
    part.days.add(s.d);
    part.list.push(s);
  }
  for (const [y, of] of parts) {
    const most = [...of.values()].reduce((a, b) => (b.days.size > a.days.size ? b : a));
    // Too few days to say: he lived where he does now.
    if (most.days.size >= 15 || !home) base.set(y, heart(most.list, 0.1).spot);
    else base.set(y, home);
  }
  const fromHome = (s: S) => kmBetween(s, base.get(yearOf(s))!);

  // Where he always is says nothing about a day.
  const days = new Map<string, Set<string>>();
  for (const s of at) {
    const [y, x] = cell(s, 0.002);
    for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) {
      const k = `${yearOf(s)},${y + i},${x + j}`;
      let set = days.get(k);
      if (!set) days.set(k, (set = new Set()));
      set.add(s.d);
    }
  }
  const usual = (s: S) => (home && kmBetween(s, home) < 0.35) || (days.get(`${yearOf(s)},${cell(s, 0.002).join()}`)?.size ?? 0) >= ALWAYS_DAYS;
  const out = at.filter((s) => !usual(s));

  // A trip is a run of photos far from home, until one near home or most of a week without any.
  const runs: S[][] = [];
  let run: S[] | null = null;
  for (const s of at) {
    if (fromHome(s) < AWAY_KM) run = null;
    else if (run && s.at - run.at(-1)!.at < 5 * 24 * HOUR) run.push(s);
    else runs.push((run = [s]));
  }
  const trips: Stay[] = [], tripOf = new Map<S, string>();
  for (const run of runs) {
    const from = run[0]!, to = run.at(-1)!;
    if (to.at - from.at > TRIP_DAYS * 24 * HOUR) continue;
    const had = known.trips.find((t) => t.st !== "Idea" && t.from && t.from <= to.d && (t.to ?? t.from) >= from.d);
    if (!had && run.length < 5) continue;
    const id = had?.id ?? idOf("at", from.at);
    for (const s of run) tripOf.set(s, id);
    if (had) continue;
    const { spot } = heart(run, 0.15);
    trips.push({ id, y: yearOf(from), kind: "trip", n: "", d: from.d, ...(to.d > from.d && { e: to.d }), a: from.h, b: to.h, lat: spot.lat, lng: spot.lng, shots: run.length });
  }

  // A moment is photos close together, in hours and in metres. A few can be open at once: he walks between two places.
  const piles: Array<{ list: S[]; lat: number; lng: number }> = [];
  let live: typeof piles = [];
  for (const s of out) {
    live = live.filter((p) => s.at - p.list.at(-1)!.at < 4 * HOUR);
    const p = live.filter((x) => kmBetween(x, s) < 0.45).sort((a, b) => kmBetween(a, s) - kmBetween(b, s))[0];
    if (p) {
      p.list.push(s);
      p.lat += (s.lat - p.lat) / p.list.length;
      p.lng += (s.lng - p.lng) / p.list.length;
    } else {
      const next = { list: [s], lat: s.lat, lng: s.lng };
      piles.push(next);
      live.push(next);
    }
  }
  const under = new Map(trips.map((t) => [t.id, t.y]));
  const moments = piles.flatMap(({ list }): Stay[] => {
    const from = list[0]!, to = list.at(-1)!, trip = tripOf.get(from);
    if (list.length < 3) return [];
    const { spot } = heart(list, 0.001);
    // Already in his journal: that day, at that spot. A long stay only speaks for its own door.
    if (known.memories.some((m) => from.d >= m.d && from.d <= (m.e ?? m.d) && kmBetween(m, spot) < (m.e ? 0.15 : 0.6))) return [];
    const late = from.h >= 18.5 || from.h < 5 || to.h < 5, said = calledBy(from.at, to.at, known.events);
    return [{ id: idOf("al", from.at), y: under.get(trip ?? "") ?? yearOf(from), kind: late ? "night" : "day", n: said?.n.slice(0, 90) ?? "", ...(said?.where && { at: said.where.split(",")[0]!.slice(0, 90) }), d: from.d, a: from.h, b: to.h, lat: spot.lat, lng: spot.lng, shots: list.length, ...(trip && { trip }) }];
  });

  const loose = moments.filter((m) => !m.trip || !under.has(m.trip));
  const stays = [...trips, ...loose].sort((a, b) => b.d.localeCompare(a.d) || b.a - a.a).flatMap((x) => (x.kind === "trip" ? [x, ...moments.filter((m) => m.trip === x.id)] : [x]));
  return { stays, always: at.length - out.length };
}

/* ── The stack, kept on this device until he is through it ── */

const KEEP = "ceo.fr-album";
export interface Stack {
  stays: Stay[];
  /** What he skipped, so a later list doesn't bring it back. */
  skipped: string[];
}
const EMPTY: Stack = { stays: [], skipped: [] };
export function loadStack(): Stack {
  try {
    const v = JSON.parse(localStorage.getItem(KEEP) ?? "null") as Partial<Stack> | null;
    return v && Array.isArray(v.stays) && Array.isArray(v.skipped) ? { stays: v.stays, skipped: v.skipped } : EMPTY;
  } catch {
    return EMPTY;
  }
}
export function saveStack(s: Stack): void {
  try {
    if (s.stays.length || s.skipped.length) localStorage.setItem(KEEP, JSON.stringify({ stays: s.stays, skipped: s.skipped.slice(-2000) }));
    else localStorage.removeItem(KEEP);
  } catch {
    // A full or closed storage: the stack lasts as long as the page.
  }
}
