/**
 * What is usual for Myshka (#1369): how much he drinks, hour by hour, over the last two weeks. The upkeep read
 * (upkeep.ts, hourly, 9 AM to 9 PM Mountain) writes down the fountain's count for the day so far; from that comes what
 * he has usually drunk by this hour, his week for the Pets page, and the two things worth a to-do on Today: a day
 * without the litter box, and far less water than usual by the evening. A cat hides feeling ill, and these are the first signs.
 *
 *   haven/habits.json   { days: { "YYYY-MM-DD": { "14": mL } } }: private, a passkey session reads it
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import type { BlobBackend } from "../../_blob.js";
import { readJson } from "../json.js";
import type { DeviceReading } from "./types.js";

export const HABITS_PATH = "haven/habits.json";
const HOUR = 3_600_000, DAY = 24 * HOUR;
/** Days kept, and how many it takes before anything is called usual. */
const KEEP = 14, ENOUGH = 5;

/** mL drunk so far, by the day and the hour it was read. */
export type Sips = Record<string, Record<string, number>>;

const PART = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Denver", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" });
/** The day and hour in Denver, where the fountain's day turns over. */
export function denver(now: number): { day: string; hour: number } {
  const p = Object.fromEntries(PART.formatToParts(now).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
}

/** The store's file, checked: anything that isn't a day of counts is dropped. */
export function sipsOf(v: unknown): Sips {
  const days = v && typeof v === "object" ? (v as { days?: unknown }).days : null, out: Sips = {};
  if (!days || typeof days !== "object") return out;
  for (const [day, hours] of Object.entries(days)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !hours || typeof hours !== "object") continue;
    out[day] = Object.fromEntries(Object.entries(hours as Record<string, unknown>).filter((e): e is [string, number] => /^\d{1,2}$/.test(e[0]) && typeof e[1] === "number" && e[1] >= 0));
  }
  return out;
}

const fountainOf = (devices: readonly DeviceReading[]) => devices.find((d) => d.kind === "fountain" && d.online && !d.stale && typeof d.drankMl === "number") ?? null;

/** The count so far written down for this hour, and days past two weeks let go. */
export function noted(sips: Sips, devices: readonly DeviceReading[], now: number): Sips {
  const f = fountainOf(devices), { day, hour } = denver(now);
  const all: Sips = f ? { ...sips, [day]: { ...sips[day], [hour]: f.drankMl! } } : sips;
  return Object.fromEntries(Object.entries(all).sort(([a], [b]) => (a < b ? -1 : 1)).slice(-KEEP));
}

/** What a day had come to by `hour`: its last count at or before it, if that was read within two hours of it. */
function by(hours: Record<string, number>, hour: number): number | null {
  for (let h = hour; h >= Math.max(0, hour - 2); h--) if (hours[h] !== undefined) return hours[h]!;
  return null;
}
const middle = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

/** What he has usually drunk by this hour, or null until enough days are known. */
export function usualBy(sips: Sips, now: number): number | null {
  const { day, hour } = denver(now);
  const past = Object.entries(sips).filter(([d]) => d < day).map(([, h]) => by(h, hour)).filter((x): x is number => x !== null);
  return past.length >= ENOUGH ? middle(past) : null;
}

/** For the Pets page: each of the last seven days' last count, oldest first (null: nothing read), and what is usual by now. */
export interface Habit {
  week: { day: string; ml: number | null }[];
  /** What a whole day usually comes to, by the evening read. */
  full: number | null;
  /** What it usually is by this hour. */
  usual: number | null;
}
export function habitOf(sips: Sips, now: number): Habit {
  const { day } = denver(now), noon = Date.parse(`${day}T12:00:00Z`);
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(noon - (6 - i) * DAY).toISOString().slice(0, 10), v = Object.values(sips[d] ?? {});
    return { day: d, ml: v.length ? Math.round(Math.max(...v)) : null };
  });
  const past = Object.entries(sips).filter(([d]) => d < day).map(([, h]) => by(h, 20)).filter((x): x is number => x !== null);
  const usual = usualBy(sips, now);
  return { week, full: past.length >= ENOUGH ? Math.round(middle(past)) : null, usual: usual === null ? null : Math.round(usual) };
}

/** The two signs. `known` is what these readings can speak to; `wanted` is what they show. */
export function signs(sips: Sips, devices: readonly DeviceReading[], now: number): { known: string[]; wanted: string[] } {
  const known: string[] = [], wanted: string[] = [];
  const box = devices.find((d) => d.kind === "litter" && d.online && !d.stale && d.lastUse);
  if (box) {
    known.push("myshka-box");
    // Past three days he isn't unwell, he is away from home.
    const gone = now - Date.parse(box.lastUse!);
    if (!box.catInside && gone > DAY && gone < 3 * DAY) wanted.push("myshka-box");
  }
  const f = fountainOf(devices), usual = usualBy(sips, now);
  // Only from the evening: a quiet morning is just a quiet morning.
  if (f && usual !== null && usual >= 30 && denver(now).hour >= 18) {
    known.push("myshka-water");
    if (f.drankMl! < usual * 0.3) wanted.push("myshka-water");
  } else if (f && usual !== null && f.drankMl! >= usual * 0.3 && f.drankMl! >= 10) known.push("myshka-water");
  return { known, wanted };
}

export async function readSips(blob: BlobBackend): Promise<Sips> {
  return sipsOf(await readJson<unknown>(blob, HABITS_PATH, null));
}
export async function writeSips(blob: BlobBackend, days: Sips): Promise<void> {
  await blob.put(HABITS_PATH, JSON.stringify({ days }), { contentType: "application/json", addRandomSuffix: false, allowOverwrite: true });
}
