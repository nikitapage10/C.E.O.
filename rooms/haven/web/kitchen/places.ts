import type { Course } from "../meals.ts";

/**
 * Where each night's cooking got to. Kept on the device for half a day, because a phone drops a page he has turned away
 * from, and coming back must land on the same step.
 */
const KEY = "haven-kitchen-places";
const KEEP = 12 * 3_600_000;
export const EATEN = -1;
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

/** What is on the stove right now: set while the cook view is past "What's in it", gone once he closes it or eats. */
const STOVE = "haven-kitchen-stove";
export const stove = {
  get: (week: string): { i: number; course: Course } | null => {
    try {
      const got = JSON.parse(localStorage.getItem(STOVE) ?? "null") as { week: string; i: number; course: Course; at: number } | null;
      return got && got.week === week && got.at > Date.now() - KEEP / 3 && Number.isInteger(got.i) && (got.course === "dinner" || got.course === "lunch") ? { i: got.i, course: got.course } : null;
    } catch {
      return null;
    }
  },
  set: (now: { week: string; i: number; course: Course } | null): void => {
    try {
      if (now) localStorage.setItem(STOVE, JSON.stringify({ ...now, at: Date.now() }));
      else localStorage.removeItem(STOVE);
    } catch {
      // Private browsing: the kitchen opens on tonight.
    }
  },
};

export const places = {
  get: (key: string): number | undefined => {
    const got = read()[key];
    return got && got[1] > Date.now() - KEEP ? got[0] : undefined;
  },
  /** `EATEN` once he is done, so the evening stops asking him to cook it. */
  set: (key: string, step: number): void => write({ ...read(), [key]: [step, Date.now()] }),
  delete: (key: string): void => write(Object.fromEntries(Object.entries(read()).filter(([k]) => k !== key))),
};
