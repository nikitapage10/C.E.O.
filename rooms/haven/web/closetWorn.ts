import { daysSince, type Category, type ClosetItem } from "./closet.ts";

/** What the wear log adds up to (#1348): worked out from each piece's own days, so there is nothing else to keep. */

const ORDER: Category[] = ["outer", "top", "dress", "bottom", "shoes", "accessory"];

/** What was worn on a day, top to toe. */
export const wornOn = (items: readonly ClosetItem[], day: string): ClosetItem[] => items.filter((i) => i.worn.includes(day)).toSorted((a, b) => ORDER.indexOf(a.category) - ORDER.indexOf(b.category));

const pad = (n: number) => String(n).padStart(2, "0");

/** A month as weeks of days from Sunday, with null outside it. `month` is YYYY-MM. */
export function weeksOf(month: string): Array<Array<string | null>> {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const first = new Date(y, m - 1, 1).getDay();
  const days = new Date(y, m, 0).getDate();
  const cells = Array.from({ length: Math.ceil((first + days) / 7) * 7 }, (_, i) => (i >= first && i < first + days ? `${month}-${pad(i - first + 1)}` : null));
  return Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
}

export function monthBy(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const d = new Date(y, m - 1 + by, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

export interface WearSum {
  /** Pieces worn in the last 90 days. */
  used: number;
  most: ClosetItem[];
  /** Longest unworn first; a piece never worn waits from the day it was added. */
  waiting: Array<{ item: ClosetItem; days: number | null }>;
}

export function wearSum(items: readonly ClosetItem[], today: string): WearSum {
  const waited = (i: ClosetItem) => (i.worn.length ? daysSince(i, today) : Infinity);
  return {
    used: items.filter((i) => waited(i) <= 90).length,
    most: items.filter((i) => i.worn.length > 1).toSorted((a, b) => b.worn.length - a.worn.length).slice(0, 5),
    waiting: items
      .filter((i) => waited(i) > 45)
      .toSorted((a, b) => waited(b) - waited(a) || a.added.localeCompare(b.added))
      .slice(0, 5)
      .map((item) => ({ item, days: item.worn.length ? waited(item) : null })),
  };
}
