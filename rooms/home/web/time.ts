/** Home's clock and calendar arithmetic, all in the browser's own time. A day is its key, "2026-12-23"; an hour is a number, 12.5. */

const two = (n: number) => String(n).padStart(2, "0");
export const dayKey = (d: Date | number): string => {
  const x = new Date(d);
  return `${x.getFullYear()}-${two(x.getMonth() + 1)}-${two(x.getDate())}`;
};
/** Noon, so a clock change never moves the day. */
export const dateOf = (key: string): Date => new Date(`${key}T12:00:00`);
export const addDays = (key: string, n: number): string => {
  const d = dateOf(key);
  d.setDate(d.getDate() + n);
  return dayKey(d);
};
/** From `a` to `b`, in days. */
export const daysTo = (a: string, b: string): number => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);
/** 0 Monday to 6 Sunday. */
export const weekday = (key: string): number => (dateOf(key).getDay() + 6) % 7;
export const mondayOf = (key: string): string => addDays(key, -weekday(key));
export const hourOf = (d: Date | number): number => {
  const x = new Date(d);
  return x.getHours() + x.getMinutes() / 60;
};
/** The moment an hour of a day falls on. */
export const momentOf = (key: string, hour: number): number => {
  const d = new Date(`${key}T00:00:00`);
  d.setHours(Math.floor(hour), Math.round((hour % 1) * 60));
  return d.getTime();
};

export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
export const DAYS_LONG = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] as const;

/** "12:20" */
export function clock(h: number): string {
  const m = Math.round((((h % 24) + 24) % 24) * 60);
  return `${((Math.floor(m / 60) + 11) % 12) + 1}:${two(m % 60)}`;
}
/** "12:20 PM" */
export const clockAp = (h: number): string => `${clock(h)} ${((h % 24) + 24) % 24 < 12 ? "AM" : "PM"}`;
/** "December 23" */
export const longDate = (key: string): string => `${MONTHS[dateOf(key).getMonth()]} ${dateOf(key).getDate()}`;
/** "Dec 23" */
export const shortDate = (key: string): string => `${MONTHS[dateOf(key).getMonth()]!.slice(0, 3)} ${dateOf(key).getDate()}`;
/** "Wednesday, December 23" */
export const fullDate = (key: string): string => `${DAYS_LONG[weekday(key)]}, ${longDate(key)}`;
/** "Today", "Tomorrow", "Friday", or "Jan 8" further out. */
export function dayWord(key: string, today: string): string {
  const n = daysTo(today, key);
  return n === 0 ? "Today" : n === 1 ? "Tomorrow" : n === -1 ? "Yesterday" : n > 1 && n < 7 ? DAYS_LONG[weekday(key)]! : shortDate(key);
}
/** "35 min", "4.5 h" */
export const lengthWord = (hours: number): string => {
  const m = Math.max(0, Math.round(hours * 60));
  return m < 60 ? `${m} min` : `${+(m / 60).toFixed(1)} h`;
};
/** "35 minutes", "an hour", "4 hours" */
export function lengthLong(hours: number): string {
  const m = Math.max(1, Math.round(hours * 60));
  if (m < 55) return `${m} minute${m === 1 ? "" : "s"}`;
  const h = Math.round(m / 30) / 2;
  return h === 1 ? "an hour" : `${h} hours`;
}
