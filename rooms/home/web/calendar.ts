import type { Items } from "../../../api/_home/shape.ts";
import { areaOf, isArea, type Area, type Trip } from "./model.ts";
import { addDays, dayKey, daysTo, hourOf, weekday } from "./time.ts";

/**
 * Home's calendar (#1360): his Google Calendar (read through /api/haven/calendar, passkey only), what he put on it here,
 * the to-dos he gave a time, and his trips, as one list per day. Pure: what fetches and changes is ./google.ts.
 */

export type Cat = Area | "busy";
export interface Ev {
  id: string;
  /** Its day, and its hours on that day. */
  d: string;
  a: number;
  b: number;
  n: string;
  c: Cat;
  /** The id of an entry kept only on the Desk. */
  own?: string;
  /** Google's id for it, for one of Google's. */
  g?: string;
  /** Others are on it, or Google keeps it: looked at only. */
  lock?: boolean;
  /** One time of a repeating one. */
  series?: string;
  /** The to-do it holds a time for. */
  todo?: string;
  weekly?: boolean;
  where?: string;
  /** The rest of something that began the day before. */
  rest?: boolean;
}
/** Something that takes whole days. */
export interface Bar {
  id: string;
  from: string;
  to: string;
  n: string;
  c: Cat;
  trip?: string;
  g?: string;
}
export interface Own {
  id: string;
  n: string;
  c: Cat;
  d: string;
  a: number;
  b: number;
  todo?: string;
  /** Every week, on that weekday, from `d` on. */
  weekly?: boolean;
  /** The weeks it doesn't happen. */
  skip: string[];
}
/** One of Google's as the server sends it (api/_haven/google/calendarPage.ts). */
export interface GoogleEvent {
  id: string;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  where?: string;
  notes?: string;
  rich?: true;
  join?: string;
  link?: string;
  series?: string;
  lock?: "others" | "google";
  hidden?: true;
  kind?: string;
  alert?: number;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const hour = (v: unknown): number | null => (typeof v === "number" && v >= 0 && v <= 24 ? v : null);

export function ownOf(items: Items): Own[] {
  return Object.entries(items).flatMap(([k, { v }]) => {
    if (!v || !k.startsWith("event:") || typeof v.n !== "string" || !v.n || typeof v.d !== "string" || !DAY.test(v.d)) return [];
    const a = hour(v.a), b = hour(v.b);
    if (a === null || b === null || b <= a) return [];
    return [{ id: k.slice(6), n: v.n.slice(0, 120), c: isArea(v.c) ? v.c : "busy", d: v.d, a, b, ...(typeof v.todo === "string" && { todo: v.todo }), ...(v.weekly === 1 && { weekly: true }), skip: Array.isArray(v.skip) ? v.skip.filter((x): x is string => typeof x === "string") : [] }];
  });
}
export const ownValue = (o: Own): Record<string, unknown> => ({ n: o.n, c: o.c, d: o.d, a: o.a, b: o.b, ...(o.todo && { todo: o.todo }), ...(o.weekly && { weekly: 1 }), ...(o.skip.length && { skip: o.skip.slice(-60) }) });

/**
 * A local time in the calendar's own zone as the moment it is. Google's calendar keeps the zone he lives in, so read as
 * this machine's time every plan would be hours off whenever he is away. A time that names its offset needs none of this.
 */
export function momentIn(zone: string | null, local: string): number {
  const at = Date.parse(local);
  if (!zone || !Number.isFinite(at) || /(?:Z|[+-]\d{2}:?\d{2})$/.test(local)) return at;
  try {
    const f = new Intl.DateTimeFormat("en-US", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", hourCycle: "h23" });
    const wall = Date.parse(`${local}Z`);
    const off = (t: number) => {
      const p = Object.fromEntries(f.formatToParts(t).map((x) => [x.type, Number(x.value)])) as Record<string, number>;
      return Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!) - Math.floor(t / 60_000) * 60_000;
    };
    // Twice, so a time just after the clocks change still lands right.
    return wall - off(wall - off(wall));
  } catch {
    return at;
  }
}

/** Google's events from what the server sent, in this machine's time, each day's part of a timed one apart. */
export function readGoogle(v: unknown): { evs: Ev[]; bars: Bar[] } {
  const evs: Ev[] = [], bars: Bar[] = [];
  const events = v && typeof v === "object" ? (v as { events?: unknown }).events : null;
  const z = v && typeof v === "object" ? (v as { zone?: unknown }).zone : null, zone = typeof z === "string" && z ? z : null;
  for (const e of (Array.isArray(events) ? events : []) as GoogleEvent[]) {
    if (!e || typeof e.id !== "string" || typeof e.start !== "string" || typeof e.end !== "string") continue;
    const n = (typeof e.title === "string" && e.title.trim()) || "Busy";
    // No title is "busy" and nothing more: most often work.
    const c: Cat = e.kind === "busy" || isArea(e.kind) ? e.kind : n === "Busy" ? "busy" : guess(n);
    if (e.allDay) {
      const from = e.start.slice(0, 10), last = addDays(e.end.slice(0, 10), -1);
      if (DAY.test(from)) bars.push({ id: `g-${e.id}`, from, to: last < from ? from : last, n, c, g: e.id });
      continue;
    }
    const s = momentIn(zone, e.start), f = momentIn(zone, e.end);
    if (!Number.isFinite(s) || !Number.isFinite(f) || f <= s) continue;
    const d0 = dayKey(s), span = Math.min(14, daysTo(d0, dayKey(f - 1)));
    for (let i = 0; i <= span; i++) evs.push({ id: `g-${e.id}${i ? `-${i}` : ""}`, d: addDays(d0, i), a: i ? 0 : hourOf(s), b: i < span ? 24 : hourOf(f) || 24, n, c, g: e.id, ...(e.lock && { lock: true }), ...(e.series && { series: e.series }), ...(i && { rest: true }), ...(typeof e.where === "string" && e.where && { where: e.where.slice(0, 160) }) });
  }
  return { evs, bars };
}
export const guess = (n: string): Cat => {
  const a = areaOf(n);
  if (a !== "home") return a;
  return /\b(dinner|lunch|brunch|drinks|coffee|wedding|date)\b/i.test(n) ? "people" : /\b(clean|repair|delivery|vet|plumber|maintenance)\b/i.test(n) ? "home" : "busy";
};

export interface Calendar {
  day: (key: string) => Ev[];
  bars: (key: string) => Bar[];
}
/** Every day's list, from the three places entries come from. */
export function calendarOf(items: Items, google: { evs: Ev[]; bars: Bar[] }, trips: readonly Trip[]): Calendar {
  const own = ownOf(items);
  const by = new Map<string, Ev[]>();
  for (const e of google.evs) by.set(e.d, [...(by.get(e.d) ?? []), e]);
  const bars: Bar[] = [...google.bars, ...trips.filter((t) => t.st === "Booked" && t.from).map((t): Bar => ({ id: `t-${t.id}`, from: t.from!, to: t.to ?? t.from!, n: t.n, c: "out", trip: t.id }))];
  const made = new Map<string, Ev[]>();
  return {
    day: (key) => {
      const had = made.get(key);
      if (had) return had;
      const mine = own.filter((o) => (o.weekly ? o.d <= key && weekday(o.d) === weekday(key) && !o.skip.includes(key) : o.d === key)).map((o): Ev => ({ id: o.weekly ? `o-${o.id}@${key}` : `o-${o.id}`, own: o.id, d: key, a: o.a, b: o.b, n: o.n, c: o.c, ...(o.todo && { todo: o.todo }), ...(o.weekly && { weekly: true }) }));
      const got = [...(by.get(key) ?? []), ...mine].sort((a, b) => a.a - b.a || b.b - a.b);
      made.set(key, got);
      return got;
    },
    bars: (key) => bars.filter((b) => b.from <= key && key <= b.to),
  };
}

/** The open stretches of a day, an hour or longer unless told otherwise, between 9 in the morning and 9 at night. */
export function freeOf(evs: readonly Ev[], from = 9, least = 1, to = 21): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  let h = Math.max(9, Math.ceil(from * 4) / 4);
  for (const e of [...evs].sort((a, b) => a.a - b.a)) {
    if (Math.min(e.a, to) - h >= least) out.push([h, Math.min(e.a, to)]);
    h = Math.max(h, e.b);
  }
  if (to - h >= least) out.push([h, to]);
  return out;
}

/** Where each sits when some overlap: its lane, and how many lanes share that stretch. */
export function lanesOf(evs: readonly Ev[]): Map<string, [lane: number, of: number]> {
  const out = new Map<string, [number, number]>();
  let group: Array<[Ev, number]> = [], end = -1;
  const close = () => {
    const n = Math.max(1, ...group.map((g) => g[1] + 1));
    for (const [e, l] of group) out.set(e.id, [l, n]);
    group = [];
  };
  for (const e of [...evs].sort((a, b) => a.a - b.a || b.b - a.b)) {
    if (e.a >= end) close();
    const busy = new Set(group.filter(([x]) => x.b > e.a).map((g) => g[1]));
    let lane = 0;
    while (busy.has(lane)) lane++;
    group.push([e, lane]);
    end = Math.max(end, e.b);
  }
  close();
  return out;
}

/** His Google Calendar itself, read and changed (./google.ts). */
export { googleNote, useCalendarSync, useGoogleCalendar, type GoogleState } from "./google.ts";
