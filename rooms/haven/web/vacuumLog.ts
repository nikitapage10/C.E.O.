import { useEffect, useState } from "react";
import { useDeskAuth } from "@ceo/engine/web/signin.ts";
import type { VacuumSlot } from "@ceo/desk/homeDevices.ts";
import type { HavenPlan } from "./data.ts";
import { pointsOf, readLive, type LiveMap } from "./liveRun.ts";
import { placerOf, type Pt } from "./vacuumPlace.ts";

/**
 * What the vacuum remembers while it stands on its dock, for the Hall page: when it goes out next, its last clean, how
 * worn its parts are, and the way it last drove, laid on the plan. Asked once each time the page opens on a docked vacuum
 * (GET /api/haven/devices/map?last=1, passkey session only) and never kept. Anything it didn't say is left out. The words
 * and the way are pure, tested in vacuumLog.test.ts.
 */
export interface VacuumPart {
  id: "main-brush" | "side-brush" | "filter" | "sensors";
  left: number;
  hours: number;
}
export interface Clean {
  at: number;
  minutes: number;
  m2: number;
  whole: boolean;
}
export interface VacuumLog {
  last?: Clean;
  /** The past week's, newest first. */
  week?: Clean[];
  totals?: { count: number; hours: number; m2: number };
  parts: VacuumPart[];
  map: LiveMap | null;
}

export const PART_NAME: Record<VacuumPart["id"], string> = { "main-brush": "Main brush", "side-brush": "Side brush", filter: "Filter", sensors: "Sensors" };

/** The most cleans the server reads for the week: with that many, the days before the oldest aren't known. */
const WEEK_MOST = 14;

const o = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const fin = (v: unknown, lo: number, hi: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;

const cleanOf = (v: unknown): Clean | null => {
  const l = o(v);
  return fin(l.at, 1e12, 1e13) && fin(l.minutes, 0, 6000) && fin(l.m2, 0, 5000) ? { at: l.at, minutes: l.minutes, m2: l.m2, whole: l.whole === true } : null;
};

/** The answer, checked; null when it says nothing at all. */
export function readLog(v: unknown): VacuumLog | null {
  const b = o(v), g = o(b.log), last = cleanOf(g.last), t = o(g.totals), live = readLive(b);
  const parts = (Array.isArray(g.parts) ? g.parts : []).map(o).filter((p) => Object.hasOwn(PART_NAME, String(p.id)) && fin(p.left, 0, 100) && fin(p.hours, -1e5, 1e5)) as unknown as VacuumPart[];
  const week = (Array.isArray(g.week) ? g.week : []).slice(0, WEEK_MOST).map(cleanOf).filter((c) => c !== null);
  const out: VacuumLog = {
    ...(last && { last }),
    ...(week.length > 0 && { week }),
    ...(fin(t.count, 1, 1e6) && fin(t.hours, 0, 1e6) && fin(t.m2, 0, 1e8) && { totals: { count: t.count, hours: t.hours, m2: t.m2 } }),
    parts: parts.slice(0, 4),
    map: live.kind === "map" ? live.map : null,
  };
  return out.last || out.totals || out.parts.length || out.map ? out : null;
}

const ZONE = "America/Denver", DAY = 86_400_000;
const fmt = (at: number, f: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { timeZone: ZONE, ...f }).format(at);
const dayKey = (at: number) => fmt(at, { year: "numeric", month: "2-digit", day: "2-digit" });
/** "9 AM", "9:05 AM". */
const clock = (h: number, m: number) => `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`;

/** Noon in Denver `plus` days from now: a safe point in that day on either side of a clock change. */
function noon(now: number, plus: number): number {
  const h = Number(fmt(now, { hour: "2-digit", hourCycle: "h23" }));
  return now + (12 - h) * 3_600_000 + plus * DAY;
}

/** When it goes out next: "Tomorrow at 9 AM"; "Nothing scheduled" when no schedule is on. */
export function nextClean(list: readonly VacuumSlot[], now: number): string {
  const today = Number(fmt(now, { hour: "2-digit", hourCycle: "h23" })) * 60 + Number(fmt(now, { minute: "2-digit" }));
  let best: { days: number; min: number } | null = null;
  for (const s of list) {
    if (!s.on) continue;
    const min = Number(s.time.slice(0, 2)) * 60 + Number(s.time.slice(3));
    for (let d = min > today ? 0 : 1; d <= 366; d++) {
      const at = noon(now, d);
      const hit = s.once ? fmt(at, { month: "2-digit", day: "2-digit" }).replace("/", "-") === s.once : !s.days.length || s.days.includes(new Date(`${dayKey(at)} 12:00 UTC`).getUTCDay());
      if (!hit) continue;
      if (!best || d < best.days || (d === best.days && min < best.min)) best = { days: d, min };
      break;
    }
  }
  if (!best) return "Nothing scheduled";
  const at = noon(now, best.days), day = best.days === 0 ? "Today" : best.days === 1 ? "Tomorrow" : best.days < 7 ? fmt(at, { weekday: "long" }) : fmt(at, { month: "short", day: "numeric" });
  return `${day} at ${clock(Math.floor(best.min / 60), best.min % 60)}`;
}

/** When a clean was: "Today at 9 AM", "Yesterday at 9 AM", "Monday at 9 AM", "Dec 4 at 9 AM". */
export function cleanedAt(at: number, now: number): string {
  const ago = [0, 1, 2, 3, 4, 5, 6].find((d) => dayKey(noon(now, -d)) === dayKey(at));
  const day = ago === 0 ? "Today" : ago === 1 ? "Yesterday" : ago !== undefined ? fmt(at, { weekday: "long" }) : fmt(at, { month: "short", day: "numeric" });
  return `${day} at ${clock(Number(fmt(at, { hour: "2-digit", hourCycle: "h23" })), Number(fmt(at, { minute: "2-digit" })))}`;
}

export interface CleanDay {
  /** "Thu", or "Today". */
  name: string;
  /** Cleaned that day, in square meters; null when it isn't known. */
  m2: number | null;
  minutes: number;
  /** One of that day's cleans didn't finish. */
  short: boolean;
}
/** Its past seven days on Denver's clock, oldest first; null when it cleaned on none of them. */
export function cleanWeek(week: readonly Clean[], now: number): CleanDay[] | null {
  const oldest = week.length >= WEEK_MOST ? Math.min(...week.map((c) => c.at)) : 0;
  const days = [6, 5, 4, 3, 2, 1, 0].map((d): CleanDay => {
    const at = noon(now, -d), of = week.filter((c) => dayKey(c.at) === dayKey(at)), name = d ? fmt(at, { weekday: "short" }) : "Today";
    if (!of.length && at < oldest) return { name, m2: null, minutes: 0, short: false };
    return { name, m2: of.reduce((a, c) => a + c.m2, 0), minutes: of.reduce((a, c) => a + c.minutes, 0), short: of.some((c) => !c.whole) };
  });
  return days.some((d) => d.m2) ? days : null;
}

/** A room counts as cleaned once its last way covered this much of it: less is only driving through. */
const CLEANED = 25;
/** Which rooms its last clean did, in words: "Every room", "Kitchen and Hall"; null when its map doesn't say. */
export function roomsDone(map: LiveMap): string | null {
  const names = map.rooms.filter((r) => r.pct !== null && r.pct >= CLEANED).map((r) => r.name);
  if (!names.length) return null;
  if (names.length === map.rooms.length && names.length > 1) return "Every room";
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0]!;
}

/** Square meters in feet, to the nearest five. */
export const feet = (m2: number): string => (Math.round((m2 * 10.7639) / 5) * 5).toLocaleString("en-US");

/** The most points of a run laid on the floor: enough for every lane of a whole-home clean. */
const MOST = 3000;
/** The way it last drove, on the plan; null when it is too short to be a clean or its map can't be laid over the plan. */
export function lastWay(plan: Pick<HavenPlan, "rooms">, map: LiveMap): Pt[] | null {
  const pts = pointsOf(map.path);
  if (pts.length < 12) return null;
  const place = placerOf(plan, map);
  return place && pts.slice(-MOST).map((p) => place.at(p));
}

/** Reads it when `on` turns true (the page is open and the vacuum is home), and once more each time it comes home. */
export function useVacuumLog(device: string | null, on: boolean): VacuumLog | null {
  const [log, setLog] = useState<VacuumLog | null>(null);
  useEffect(() => {
    if (!on || !device) return;
    const stop = new AbortController();
    void fetch(`/api/haven/devices/map?device=${encodeURIComponent(device)}&last=1`, { headers: { Accept: "application/json" }, credentials: "same-origin", cache: "no-store", signal: stop.signal })
      .then(async (res) => {
        if (res.status === 401) useDeskAuth.getState().lost();
        if (res.ok && (res.headers.get("content-type") ?? "").includes("json")) setLog(readLog(await res.json()));
      })
      .catch(() => undefined);
    return () => stop.abort();
  }, [device, on]);
  return log;
}
