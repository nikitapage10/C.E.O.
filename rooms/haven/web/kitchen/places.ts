import type { Course } from "../meals.ts";

/**
 * Where each night's cooking got to. Kept on the device for half a day, because a phone drops a page he has turned away
 * from, and coming back must land on the same step.
 */
const KEY = "haven-kitchen-places";
const KEEP = 12 * 3_600_000;
type Kept = Record<string, [step: number, at: number]>;

let kept: Kept | null = null;
function read(): Kept {
  if (kept) return kept;
  kept = {};
  try {
    const got: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    for (const [k, v] of Object.entries(got ?? {})) if (Array.isArray(v) && Number.isInteger(v[0]) && Number(v[1]) > Date.now() - KEEP) kept[k] = [Number(v[0]), Number(v[1])];
  } catch {
    // Nothing kept, or private browsing.
  }
  return kept;
}
function write(next: Kept): void {
  kept = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Private browsing: it still holds while the page is open.
  }
}

export const placeKey = (week: string | undefined, at: { i: number; course: Course } | null, meal: string): string => `${week}|${at ? `${at.i}${at.course}` : "loose"}|${meal}`;

export const places = {
  get: (key: string): number | undefined => {
    const got = read()[key];
    return got && got[1] > Date.now() - KEEP ? got[0] : undefined;
  },
  set: (key: string, step: number): void => write({ ...read(), [key]: [step, Date.now()] }),
  delete: (key: string): void => write(Object.fromEntries(Object.entries(read()).filter(([k]) => k !== key))),
};
