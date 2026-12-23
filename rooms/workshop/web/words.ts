import { isBusy, lengthText, type BenchView, type Live, type Print, type Spool } from "./bench.ts";
import type { BenchFacts } from "./benchScene.ts";

/** The Workshop's words for what the printer said (#1366). Pure. */

const clock = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });
const day = new Intl.DateTimeFormat("en-US", { weekday: "long" });
const date = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();
const DAY = 86_400_000;

/** "at 4:40 PM", "tomorrow at 4:40 PM", "Friday at 4:40 PM". */
export function doneAt(at: number, now: number): string {
  const d = sameDay(at, now) ? "" : sameDay(at, now + DAY) ? "tomorrow " : `${day.format(at)} `;
  return `${d}at ${clock.format(at)}`;
}
export function whenWas(at: number, now: number): string {
  if (now - at < 60_000) return "just now";
  if (now - at < 3_600_000) return `${Math.round((now - at) / 60_000)} min ago`;
  if (sameDay(at, now)) return `today, ${clock.format(at)}`;
  if (sameDay(at, now - DAY)) return `yesterday, ${clock.format(at)}`;
  return now - at < 6 * DAY ? `${day.format(at)}, ${clock.format(at)}` : date.format(at);
}

export const STATE_WORDS: Record<Live["state"], string> = { offline: "Switched off", on: "Switched on", idle: "Ready to print", preparing: "Getting ready", printing: "Printing", paused: "Paused", finished: "Finished", failed: "Stopped early" };

/** How far the print has grown, 0 to 1: by its layers when the printer gives them, by its percent otherwise. */
export function grownOf(l: Live | null): number {
  if (!l || !isBusy(l.state)) return 0;
  if (l.layer !== null && l.layers) return Math.min(1, l.layer / l.layers);
  return (l.percent ?? 0) / 100;
}

export function leftText(l: Live, now: number): string {
  if (l.endsAt === null) return "";
  return l.endsAt > now ? `${lengthText(l.endsAt - now)} left, done ${doneAt(l.endsAt, now)}` : "Due any minute";
}

export const spoolName = (s: Pick<Spool, "brand" | "type" | "name">) => {
  const n = s.name || s.type;
  return [s.brand, n.toLowerCase().includes(s.type.toLowerCase()) ? n : `${s.type} ${n}`].filter(Boolean).join(" ");
};
/** The spools that can feed a print of `grams`, the ones in the feeder first, then the fullest. */
export const enough = (spools: readonly Spool[], type: string, grams: number) =>
  spools.filter((s) => s.type.toUpperCase().startsWith(type.toUpperCase()) && s.left >= grams * 1.05).sort((a, b) => Number(b.loaded) - Number(a.loaded) || b.left - a.left);

export function totals(prints: readonly Print[]): { done: number; stopped: number; hours: number; grams: number } {
  const done = prints.filter((p) => p.result === "done");
  return { done: done.length, stopped: prints.filter((p) => p.result === "failed").length, hours: Math.round(done.reduce((n, p) => n + (p.seconds ?? 0), 0) / 3600), grams: Math.round(done.reduce((n, p) => n + (p.grams ?? 0), 0)) };
}

/** What the printer's own touch screen says in the scene. */
export function screenOf(v: BenchView | null, name: string): BenchFacts["screen"] {
  const l = v?.live;
  if (!v || !l) return { big: name, line: v?.account.state === "expired" ? "Signed out" : "Not connected yet", foot: "" };
  const heat = [l.nozzle !== null && `Nozzle ${l.nozzle}°`, l.bed !== null && `Bed ${l.bed}°`].filter(Boolean).join("   ");
  if (isBusy(l.state)) return { big: l.percent === null ? STATE_WORDS[l.state] : `${Math.round(l.percent)}%`, line: l.title, foot: l.layer !== null && l.layers ? `Layer ${l.layer} of ${l.layers}` : heat };
  return { big: STATE_WORDS[l.state], line: l.title || l.name, foot: l.state === "offline" ? "" : heat };
}
