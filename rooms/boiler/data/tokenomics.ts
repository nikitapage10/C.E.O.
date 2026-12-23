import { useEffect, useState } from "react";
import type { UsageReport, UsageRow, UsageSpan } from "../../../api/_usage/aggregate.ts";
import type { Provider } from "../../../api/_usage/prices.ts";

/**
 * The Tokenomics tab's data (#1142), browser side: GET /api/boiler-usage?span=month (or ?days=N) in the Desk's passkey session, once
 * when the tab opens and when the window changes. The report is made on the server from the usage ledger and the
 * providers' own totals (api/_usage); this file only reads it and words it. Real data only: signed out, unset or
 * empty, the tab says so and shows no figures.
 */

export const USAGE_PATH = "/api/boiler-usage";
export const WINDOWS = [7, 30, 90] as const;
export type UsageWindow = (typeof WINDOWS)[number];

/** The page's switch, and how each span reads in a sentence. */
export const SPAN_NAMES: readonly [UsageSpan, string][] = [["day", "Day"], ["week", "Week"], ["month", "Month"], ["all", "All time"]];
export function spanWords(r: UsageReport): string {
  if (r.span === "day") return "today";
  if (r.span === "week") return "in the last 7 days";
  if (r.span === "all") return `since ${shortDay(r.from)}`;
  return r.span === "month" ? `in ${r.month.label}` : `in the last ${r.days} days`;
}

/** The day chart's columns, by the week once there are too many days to tell apart. */
export function columns(days: { day: string; parts: number[] }[], most = 62): { label: string; parts: number[] }[] {
  if (days.length <= most) return days.map((d) => ({ label: shortDay(d.day), parts: d.parts }));
  const out: { label: string; parts: number[] }[] = [];
  for (let end = days.length; end > 0; end -= 7) {
    const week = days.slice(Math.max(0, end - 7), end);
    out.unshift({ label: shortDay(week[0]!.day), parts: week[0]!.parts.map((_, k) => week.reduce((s, d) => s + (d.parts[k] ?? 0), 0)) });
  }
  return out;
}

export type UsageState = { status: "loading" } | { status: "ready"; report: UsageReport } | { status: "signed-out" } | { status: "not-set-up" } | { status: "error" };

export const PROVIDER_NAME: Record<Provider, string> = { anthropic: "Claude", google: "Gemini", openai: "OpenAI" };

/** What an answer from the route means for the tab. */
export async function readUsage(res: Response): Promise<UsageState> {
  if (res.status === 401) return { status: "signed-out" };
  if (res.status === 503) return { status: "not-set-up" };
  if (!res.ok) return { status: "error" };
  const body = (await res.json().catch(() => null)) as UsageReport | null;
  return body && typeof body === "object" && Array.isArray(body.byFeature) ? { status: "ready", report: body } : { status: "error" };
}

/** What each span last answered, so switching back shows it at once while it is read again. */
const seen = new Map<string, UsageState>();

export function useTokenomics(window: UsageWindow | UsageSpan, signedIn: boolean, again = 0): UsageState {
  const [state, setState] = useState<UsageState>({ status: "loading" });
  useEffect(() => {
    if (!signedIn) {
      seen.clear();
      setState({ status: "signed-out" });
      return;
    }
    let live = true;
    const key = String(window);
    const last = seen.get(key);
    setState((s) => last ?? (s.status === "ready" ? s : { status: "loading" }));
    fetch(`${USAGE_PATH}?${typeof window === "number" ? "days" : "span"}=${window}`, { headers: { Accept: "application/json" }, credentials: "same-origin" })
      .then(readUsage)
      .catch((): UsageState => ({ status: "error" }))
      .then((next) => {
        if (next.status === "ready") seen.set(key, next);
        if (live) setState(next);
      });
    return () => {
      live = false;
    };
  }, [window, signedIn, again]);
  return state;
}

/** Sends what he read on Claude's own usage page: the percent used, and the reset. */
export async function sayClaudeWeek(used: number, resetsAt: number): Promise<boolean> {
  const res = await fetch(USAGE_PATH, { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ claudeWeek: { used, resetsAt } }) }).catch(() => null);
  return res?.ok === true;
}

/** The next time it is this weekday (0 Sunday) and hour, on this device's clock. */
export function nextAt(weekday: number, hour: number, now: number): number {
  const d = new Date(now);
  d.setHours(hour, 0, 0, 0);
  d.setDate(d.getDate() + ((weekday - d.getDay() + 7) % 7));
  if (d.getTime() <= now) d.setDate(d.getDate() + 7);
  return d.getTime();
}

/** "today", "tomorrow" or "in 5 days". */
export function inDays(at: number, now: number): string {
  const n = Math.max(0, Math.ceil((at - now) / 86_400_000));
  return n === 0 ? "today" : n === 1 ? "within a day" : `in ${n} days`;
}

export interface Left {
  /** Percent left, 0 to 100. */
  pct: number;
  tone: "ok" | "warn" | "over";
}
export const leftOf = (pct: number): Left => ({ pct, tone: pct <= 0 ? "over" : pct <= 20 ? "warn" : "ok" });

/** The Desk's own monthly budgets added up: what is left, and what that comes to a week until they start over. */
export function budgetsLeft(r: UsageReport): { left: number; cap: number; perWeek: number; resetsAt: number; tight: UsageReport["caps"][number] | null } {
  const cap = r.caps.reduce((s, c) => s + c.cap, 0);
  const left = r.caps.reduce((s, c) => s + Math.max(0, c.cap - c.usd), 0);
  const d = new Date(r.now);
  const resetsAt = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
  const share = (c: UsageReport["caps"][number]) => (c.cap ? c.usd / c.cap : 0);
  return { left, cap, resetsAt, perWeek: left / Math.max(1, (resetsAt - r.now) / (7 * 86_400_000)), tight: r.caps.length ? r.caps.reduce((a, b) => (share(b) > share(a) ? b : a)) : null };
}

/** Where a plan stands against the clock. */
export interface Pace {
  /** The share of the period still to come, 0 to 100: where an even pace would leave the bar. */
  even: number;
  /** When it runs out if the rest goes like the period so far; null when it lasts to the reset, or it's too early to say. */
  out: number | null;
  /** Too little of the period, or none of the plan, used to say anything. */
  early: boolean;
}

/** The pace of a plan: `left` percent as of `asOf`, in a period from `start` to `reset`. */
export function paceOf(left: number, start: number, reset: number, asOf: number, now: number): Pace {
  const even = Math.min(100, Math.max(0, ((reset - now) / (reset - start)) * 100));
  const gone = asOf - start;
  const used = 100 - left;
  if (used <= 0 || gone < (reset - start) * 0.05) return { even, out: null, early: true };
  const out = asOf + (left * gone) / used;
  return { even, out: out < reset ? out : null, early: false };
}

/** The pace in a sentence. `by` names a day and, near enough to matter, the hour. */
export function paceWords(p: Pace, left: number, reset: number, now: number): string {
  if (left >= 100) return "None used yet.";
  if (p.early) return "Too early to say if it lasts.";
  if (p.out === null) return "On pace to last until the reset.";
  if (p.out <= now) return "At the pace of the last reading, it's used up by now.";
  const d = new Date(p.out);
  const day = p.out - now < 36 * 3_600_000 ? `${d.toLocaleDateString("en-US", { weekday: "long" })} around ${d.toLocaleTimeString("en-US", { hour: "numeric" })}` : d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
  const early = Math.round((reset - p.out) / 86_400_000);
  return `On pace to run out ${day}${early >= 1 ? `, ${early} ${early === 1 ? "day" : "days"} early` : ", just before the reset"}.`;
}

/** One month before a reset: when a monthly plan's period began. */
export function monthBefore(reset: number): number {
  const d = new Date(reset);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - 1);
  d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
  return d.getTime();
}

/** Whether ElevenLabs' credits last to their reset at the last week's pace, in a sentence. */
export function lasts(left: number, perDay: number, resetAt: string | null, now: number): string {
  if (perDay <= 0) return "None used in the last week.";
  const out = now + (left / perDay) * 86_400_000;
  if (resetAt && out >= Date.parse(resetAt)) return "At last week's pace, that lasts until the reset.";
  return `At last week's pace, it runs out around ${shortDay(new Date(Math.min(out, now + 400 * 86_400_000)).toISOString().slice(0, 10))}.`;
}

/* ── words and figures ── */

/** Dollars, to the cent from a dollar up, finer below. */
export function usd(n: number): string {
  if (!Number.isFinite(n) || n === 0) return "$0";
  const a = Math.abs(n);
  const s = a >= 1_000 ? Math.round(a).toLocaleString("en-US") : a >= 100 ? a.toFixed(0) : a >= 0.995 ? a.toFixed(2) : a >= 0.01 ? a.toFixed(3) : a.toFixed(4);
  return `${n < 0 ? "−" : ""}$${s}`;
}

/** A token count: 812, 14k, 1.2M. */
export function tokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M`;
  if (n >= 10_000) return `${Math.round(n / 1_000)}k`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(Math.round(n));
}

/** A share: whole percents, one decimal under 10% so a small cache hit doesn't read as none. */
export const pct = (x: number) => (x > 0 && x < 0.1 ? `${(x * 100).toFixed(1)}%` : `${Math.round(x * 100)}%`);

/** A row's per-call figures. */
export function perCall(r: UsageRow): { usd: number; tokensIn: number; tokensOut: number } {
  const n = Math.max(1, r.calls);
  return { usd: r.usd / n, tokensIn: (r.tokensIn + r.cacheRead + r.cacheWrite) / n, tokensOut: r.tokensOut / n };
}

/** A cap's tone: red at or past the cap, amber from 80%, else fine. */
export function capTone(used: number, cap: number): "ok" | "warn" | "over" {
  if (cap <= 0) return used > 0 ? "over" : "ok";
  return used >= cap ? "over" : used >= cap * 0.8 ? "warn" : "ok";
}

/** The title's verdict on the month: the share of the largest cap reached, worded. */
export function monthVerdict(r: UsageReport): { word: string; tone: "ok" | "warn" | "over" | "wait" } {
  if (!r.month.calls) return { word: "nothing yet", tone: "wait" };
  const tones = r.caps.map((c) => capTone(c.usd, c.cap));
  if (tones.includes("over")) return { word: "a cap reached", tone: "over" };
  if (tones.includes("warn")) return { word: "near a cap", tone: "warn" };
  return { word: "under every cap", tone: "ok" };
}

/** The day chart's columns: each day's dollars by provider, scaled to the window's highest day. */
export function dayBars(r: UsageReport): { day: string; total: number; parts: { provider: Provider; usd: number }[] }[] {
  return r.byDay.map((d) => ({ day: d.day, total: (["anthropic", "google", "openai"] as const).reduce((s, p) => s + d.usd[p], 0), parts: (["anthropic", "google", "openai"] as const).map((p) => ({ provider: p, usd: d.usd[p] })) }));
}

/** "Nov 13" from "2026-11-13". */
export function shortDay(day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? day : d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

/** ElevenLabs credits, rounded: 950, 14k, 1.2M. */
export const credits = tokens;

/** Where the Studio's images come from, and what couldn't be counted. */
export function studioNote(s: NonNullable<UsageReport["studio"]>, now: number): string {
  const h = Math.max(0, Math.round((now - s.at) / 3_600_000));
  const when = h < 1 ? "in the last hour" : h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
  return `The Studio's ${s.calls.toLocaleString("en-US")} images are priced from the tokens OpenAI reported, last sent ${when}.${s.uncounted ? ` ${s.uncounted} came with no count and add nothing here.` : ""}`;
}
