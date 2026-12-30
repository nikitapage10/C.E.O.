/**
 * What Nikita keeps on the Desk's Home (#1360): habits and their days, goals, trips, a to-do's extra facts (its area,
 * length, steps), their own calendar entries, links to papers, the places and memories on Frontier (#1381), and how they arranged the page. One flat set of small
 * items by key, so two devices merge item by item and a new kind needs no new store. Pure, and shared with the browser
 * (rooms/home/web/homeStore.ts); the private store is next door (./route.ts).
 *
 * Underscore folder: never served as a function.
 */

export interface Item {
  /** The item, or null once it is taken away (kept a while so another device hears of it). */
  v: Record<string, unknown> | null;
  /** When it last changed, epoch ms: the newer of two wins. */
  at: number;
}
export type Items = Record<string, Item>;

/** The kinds, as the first part of a key: `habit:water`, `day:2026-12-23`, `task:<to-do id>`, `ui:home`. */
export const KINDS = ["habit", "goal", "trip", "task", "event", "paper", "day", "place", "memory", "ui"] as const;
export type Kind = (typeof KINDS)[number];

const KEY = new RegExp(`^(${KINDS.join("|")}):[A-Za-z0-9_-]{1,48}$`);
const DAY = /^day:\d{4}-\d{2}-\d{2}$/;
export const VALUE_MAX = 8_000;
export const ITEMS_MAX = 3_000;
export const BODY_MAX = 200_000;
/** A removal is remembered this long, a habit's day this long. */
const GONE_MS = 60 * 86_400_000;
const DAYS_KEPT_MS = 800 * 86_400_000;
/** A device's clock may run a little ahead; further than this is wrong. */
const AHEAD_MS = 5 * 60_000;

export const isKey = (k: unknown): k is string => typeof k === "string" && KEY.test(k) && (!k.startsWith("day:") || (DAY.test(k) && Number.isFinite(Date.parse(k.slice(4)))));

/** Items as sent or stored, checked one by one: anything that isn't one is dropped. */
export function readItems(v: unknown, now: number): Items {
  const out: Items = {};
  if (!v || typeof v !== "object" || Array.isArray(v)) return out;
  for (const [k, raw] of Object.entries(v).slice(0, ITEMS_MAX)) {
    const x = (raw && typeof raw === "object" ? raw : {}) as Partial<Item>;
    if (!isKey(k) || typeof x.at !== "number" || !(x.at > 0)) continue;
    const value = x.v ?? null;
    if (value !== null && (typeof value !== "object" || Array.isArray(value) || JSON.stringify(value).length > VALUE_MAX)) continue;
    out[k] = { v: value, at: Math.min(Math.round(x.at), now + AHEAD_MS) };
  }
  return out;
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/**
 * Two copies of one item. The newer wins, except a day: there each habit (`h`), each mark on the line (`m`, ./marks.ts)
 * and each other fact stands alone, so logging water on the phone never undoes the gym logged on the PC.
 */
export function mergeItem(key: string, had: Item | undefined, next: Item): Item {
  if (!had) return next;
  if (key.startsWith("day:") && had.v && next.v) {
    const [old, late] = had.at > next.at ? [next.v, had.v] : [had.v, next.v];
    return { v: { ...old, ...late, h: { ...obj(old.h), ...obj(late.h) }, ...(Boolean(old.m || late.m) && { m: { ...obj(old.m), ...obj(late.m) } }) }, at: Math.max(had.at, next.at) };
  }
  return next.at >= had.at ? next : had;
}

/** Both sets together, with old removals and very old days let go. Null when that would be too many to keep. */
export function mergeItems(had: Items, next: Items, now: number): Items | null {
  const out: Items = { ...had };
  for (const [k, item] of Object.entries(next)) out[k] = mergeItem(k, out[k], item);
  for (const [k, item] of Object.entries(out)) {
    const old = item.v === null ? now - item.at > GONE_MS : k.startsWith("day:") && now - Date.parse(k.slice(4)) > DAYS_KEPT_MS;
    if (old) delete out[k];
  }
  return Object.keys(out).length > ITEMS_MAX ? null : out;
}
