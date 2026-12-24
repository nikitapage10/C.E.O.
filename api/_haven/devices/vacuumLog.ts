/**
 * What the vacuum remembers while it stands on its dock, for the Hall page: its last clean, its lifetime totals and how
 * worn its parts are. Read-only calls, as python-roborock documents them (data/v1/v1_containers.py, const.py):
 *
 *   get_clean_summary  { clean_time s, clean_area mm², clean_count, records: [start, …] }, or the same four as a list
 *   (records: the starts of its latest cleans, up to 20)
 *   get_clean_record   [start] → { begin, end, duration s, area mm², error, complete }, or the same six as a list
 *   get_consumable     seconds of work on each part since it was last reset; the dock's own parts count washes
 *
 * Pure. Underscore folder: Vercel never serves it as a function.
 */

import { obj } from "./types.js";

export interface CleanRecord {
  /** When it began, in ms. */
  at: number;
  minutes: number;
  m2: number;
  /** It finished what it was sent to do. */
  whole: boolean;
}
export interface VacuumPart {
  id: "main-brush" | "side-brush" | "filter" | "sensors";
  /** Percent of its life left, 0 when it is due. */
  left: number;
  /** Hours of cleaning until it is due, below 0 when overdue. */
  hours: number;
}
export interface VacuumLog {
  last?: CleanRecord;
  /** Its cleans of the past week, newest first; left out when one of them didn't come back. */
  week?: CleanRecord[];
  totals?: { count: number; hours: number; m2: number };
  parts?: VacuumPart[];
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
/** An answer is the thing itself or a list holding it. */
const inner = (v: unknown): unknown => (Array.isArray(v) && v.length && typeof v[0] === "object" && v[0] !== null ? v[0] : v);

/** The totals and when its latest cleans began (seconds, newest first), from get_clean_summary. */
export function summaryOf(answer: unknown): { totals?: VacuumLog["totals"]; starts: number[] } {
  const v = inner(answer), o = obj(v), list = Array.isArray(answer) && !Object.keys(o).length ? answer : null;
  const time = num(list ? list[0] : o.clean_time), area = num(list ? list[1] : o.clean_area), count = num(list ? list[2] : o.clean_count), records = list ? list[3] : o.records;
  const starts = (Array.isArray(records) ? records : []).map(num).filter((n): n is number => !!n);
  return {
    ...(time !== null && area !== null && count ? { totals: { count, hours: Math.round(time / 3600), m2: Math.round(area / 1e6) } } : {}),
    starts: [...new Set(starts)].sort((a, b) => b - a),
  };
}

/** The most cleans read one by one for the week. */
export const WEEK_MOST = 14;
/** The cleans worth reading: the past week's, and always the newest. */
export const weekStarts = (starts: readonly number[], now: number): number[] => starts.filter((s, i) => i === 0 || (i < WEEK_MOST && s * 1000 > now - 7 * 86_400_000));

export function recordOf(answer: unknown): CleanRecord | null {
  const first = Array.isArray(answer) && Array.isArray(answer[0]) ? answer[0] : inner(answer), o = obj(first), list = Array.isArray(first) ? first : null;
  const begin = num(list ? list[0] : o.begin), duration = num(list ? list[2] : o.duration), area = num(list ? list[3] : o.area), complete = list ? list[5] : o.complete;
  return begin && duration !== null && area !== null ? { at: begin * 1000, minutes: Math.round(duration / 60), m2: +(area / 1e6).toFixed(1), whole: complete === 1 } : null;
}

/** Each part's life in hours of cleaning, as the Roborock app counts it. */
const LIFE: [VacuumPart["id"], string, number][] = [
  ["main-brush", "main_brush_work_time", 300],
  ["side-brush", "side_brush_work_time", 200],
  ["filter", "filter_work_time", 150],
  ["sensors", "sensor_dirty_time", 30],
];

export function partsOf(answer: unknown): VacuumPart[] {
  const o = obj(inner(answer));
  return LIFE.flatMap(([id, key, life]) => {
    const used = num(o[key]);
    if (used === null) return [];
    const hours = life - used / 3600;
    return [{ id, left: Math.max(0, Math.min(100, Math.round((hours / life) * 100))), hours: Math.round(hours) }];
  });
}
