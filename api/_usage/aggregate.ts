/**
 * The Tokenomics tab's numbers (#1142), made from the usage ledger's lines (./meter.ts) and the providers' own
 * daily totals (./admin.ts): this month against each cap, the window's spend by provider, feature, model and day,
 * the per-call averages, the top cost drivers, the gap between the bill and the ledger, and plain-language waste
 * flags. Pure: the route reads the files and hands them in, and the tests hand in their own.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import type { Truth, TruthProvider } from "./admin.js";
import type { UsageLine } from "./meter.js";
import { claudeReport, elevenReport, type ClaudeReport, type ElevenReport, type OutsideRead } from "./outside.js";
import type { Provider } from "./prices.js";
import { claudeWeek, type ClaudeWeek } from "./week.js";

export const PROVIDERS: readonly Provider[] = ["anthropic", "google", "openai"];

/** One row of a breakdown: its calls, dollars and tokens, and averages. */
export interface UsageRow {
  key: string;
  /** The provider, when every line of the row has the same one. */
  provider?: Provider;
  calls: number;
  errors: number;
  usd: number;
  tokensIn: number;
  tokensOut: number;
  cacheRead: number;
  cacheWrite: number;
  searches: number;
  /** Mean milliseconds a call. */
  ms: number;
  /** Cache reads over all input, 0 to 1. */
  cacheHit: number;
}

export interface CapRow {
  id: string;
  label: string;
  usd: number;
  cap: number;
  /** The features it counts, by prefix. */
  features: string[];
}

export type FlagKind = "duplicate" | "cache" | "uncached" | "oversized" | "fallback" | "searches" | "cutoff" | "errors";

export interface WasteFlag {
  kind: FlagKind;
  /** "warn" costs money worth chasing; "info" is worth a look. */
  tone: "warn" | "info";
  feature?: string;
  /** The finding, in a plain sentence with its numbers. */
  text: string;
  /** What it cost, where that can be counted. */
  usd: number;
}

export interface TruthRow {
  provider: Provider;
  /** "ok": the provider's own numbers are in; "waiting": no admin key; "failed": the last pull failed; "ledger": none exists (Gemini). */
  state: "ok" | "waiting" | "failed" | "ledger";
  pulledAt?: number;
  /** The provider's dollars over the days it has reported in the window, and the ledger's over the same days. */
  billed: number | null;
  ledger: number;
  /** billed − ledger: what the ledger doesn't see. */
  gap: number | null;
  /** By model, largest bill first. */
  models: { model: string; billed: number; ledger: number }[];
}

/** The spans the tab switches between. */
export const SPANS = ["day", "week", "month", "all"] as const;
export type UsageSpan = (typeof SPANS)[number];

export interface UsageReport {
  now: number;
  /** The span asked for by name, when one was. */
  span: UsageSpan | null;
  days: number;
  from: string;
  to: string;
  month: { label: string; usd: number; calls: number; projected: number; byProvider: Record<Provider, number> };
  caps: CapRow[];
  totals: UsageRow;
  /** The window's dollars, day by day: the provider's bill where it has reported, the ledger's count elsewhere. */
  spent: { usd: number; byProvider: Record<Provider, number> };
  byProvider: UsageRow[];
  byFeature: UsageRow[];
  byModel: UsageRow[];
  byDay: { day: string; usd: Record<Provider, number>; calls: number }[];
  drivers: UsageRow[];
  flags: WasteFlag[];
  truth: TruthRow[];
  /** Claude on Nikita's plan (the project's threads), at list-price value: never part of the dollars above. */
  claude: ClaudeReport | null;
  /** What is left of the plan's week: typed by Nikita, then estimated (./week.ts). */
  claudeWeek: ClaudeWeek | null;
  /** ElevenLabs, in the plan's credits: never part of the dollars above. */
  eleven: ElevenReport | null;
  /** When the Studio's own image calls were last sent in, and how many of them came with no token count. */
  studio: { at: number; calls: number; uncounted: number } | null;
}

type Env = Record<string, string | undefined>;

/** The caps the callers hold, grouped by the features they count (each a non-secret app setting, else its default). */
export const CAP_GROUPS: { id: string; label: string; features: string[]; setting: string; fallback: number }[] = [
  { id: "skippy", label: "Skippy's month", features: ["skippy.", "call.", "kernel.", "senate.", "today.", "kitchen."], setting: "SKIPPY_BUDGET_USD", fallback: 60 },
  { id: "email", label: "Email", features: ["email."], setting: "EMAIL_BUDGET_USD", fallback: 10 },
  { id: "relay", label: "Texts", features: ["relay."], setting: "RELAY_BUDGET_USD", fallback: 10 },
  { id: "claude", label: "World, Green and shaping", features: ["world.", "green.", "foundry."], setting: "CLAUDE_CAP_USD", fallback: 10 },
  { id: "annex", label: "Job fit checks", features: ["annex."], setting: "FIT_CAP_USD", fallback: 15 },
  { id: "images", label: "Images", features: ["haven."], setting: "IMAGES_CAP_USD", fallback: 10 },
];

const capOf = (raw: string | undefined, fallback: number) => {
  const n = Number(raw);
  return raw !== undefined && raw.trim() !== "" && Number.isFinite(n) && n >= 0 && n <= 500 ? n : fallback;
};

const inOf = (l: Pick<UsageLine, "tokensIn" | "cacheRead" | "cacheWrite" | "cacheWrite1h">) => l.tokensIn + l.cacheRead + l.cacheWrite + (l.cacheWrite1h ?? 0);
const money = (usd: number) => (usd >= 1 ? `$${usd.toFixed(2)}` : usd >= 0.01 ? `$${usd.toFixed(2)}` : usd > 0 ? `$${usd.toFixed(4)}` : "$0");
const k = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1_000 ? `${Math.round(n / 1_000)}k` : String(Math.round(n)));
const pct = (x: number) => `${Math.round(x * 100)}%`;
const r6 = (n: number) => Math.round(n * 1e6) / 1e6;

/** The calls a line stands for: one, or a day's total from outside the Function App. */
const callsOf = (l: UsageLine) => l.calls ?? 1;
const countCalls = (lines: readonly UsageLine[]) => lines.reduce((s, l) => s + callsOf(l), 0);

/** Lines summed into one row. */
export function rowOf(key: string, lines: readonly UsageLine[]): UsageRow {
  const row: UsageRow = { key, calls: 0, errors: 0, usd: 0, tokensIn: 0, tokensOut: 0, cacheRead: 0, cacheWrite: 0, searches: 0, ms: 0, cacheHit: 0 };
  let ms = 0;
  let timed = 0;
  const providers = new Set<Provider>();
  for (const l of lines) {
    row.calls += callsOf(l);
    if (!l.ok) row.errors += 1;
    row.usd += l.usd;
    row.tokensIn += l.tokensIn;
    row.tokensOut += l.tokensOut;
    row.cacheRead += l.cacheRead;
    row.cacheWrite += l.cacheWrite + (l.cacheWrite1h ?? 0);
    row.searches += l.searches;
    // A day's total from outside carries no timings, so it stays out of the mean.
    if (l.calls === undefined) {
      ms += l.ms;
      timed += 1;
    }
    providers.add(l.provider);
  }
  const input = row.tokensIn + row.cacheRead + row.cacheWrite;
  row.usd = r6(row.usd);
  row.ms = timed ? Math.round(ms / timed) : 0;
  row.cacheHit = input ? row.cacheRead / input : 0;
  if (providers.size === 1) row.provider = [...providers][0];
  return row;
}

function groupBy(lines: readonly UsageLine[], key: (l: UsageLine) => string): UsageRow[] {
  const m = new Map<string, UsageLine[]>();
  for (const l of lines) {
    const id = key(l);
    const list = m.get(id);
    if (list) list.push(l);
    else m.set(id, [l]);
  }
  return [...m.entries()].map(([id, ls]) => rowOf(id, ls)).sort((a, b) => b.usd - a.usd || b.calls - a.calls);
}

/* ── waste flags ── */

/** Two calls of a feature this close together, with the same model and nearly the same input, count as a repeat. */
export const DUPLICATE_MS = 10_000;
/** A cached feature reading back less than this share of its input is missing its cache. */
export const LOW_CACHE_HIT = 0.3;
/** A feature sending at least this much input a call, with no cache at all, could use one. */
export const UNCACHED_INPUT = 8_000;
/** One call's input past this is oversized. */
export const OVERSIZED_INPUT = 50_000;
/** Searches a call may run at most (api/_skippy/budget.ts SEARCH_MAX). */
export const SEARCH_CAP = 3;
const CUTOFF = new Set(["max_tokens", "length", "MAX_TOKENS", "refusal", "SAFETY", "model_context_window_exceeded"]);

export function wasteFlags(lines: readonly UsageLine[]): WasteFlag[] {
  const flags: WasteFlag[] = [];
  const sorted = [...lines].sort((a, b) => a.at - b.at);
  const byFeature = new Map<string, UsageLine[]>();
  for (const l of sorted) byFeature.set(l.feature, [...(byFeature.get(l.feature) ?? []), l]);

  // Repeats: the same feature, model and input size again within seconds (a double tap, a retry that wasn't needed).
  for (const [feature, ls] of byFeature) {
    const last = new Map<string, UsageLine>();
    let n = 0;
    let usd = 0;
    for (const l of ls) {
      if (l.batch || !l.ok) continue;
      const prev = last.get(l.model);
      const size = inOf(l);
      if (prev && l.at - prev.at <= DUPLICATE_MS && size > 500 && Math.abs(size - inOf(prev)) <= size * 0.02) {
        n += 1;
        usd += l.usd;
      }
      last.set(l.model, l);
    }
    if (n > 0) flags.push({ kind: "duplicate", tone: "warn", feature, usd: r6(usd), text: `${feature} ran the same-sized call again within ${DUPLICATE_MS / 1000} s ${n} time${n === 1 ? "" : "s"}, ${money(usd)} for repeats.` });
  }

  for (const [feature, ls] of byFeature) {
    const ok = ls.filter((l) => l.ok && l.provider === "anthropic");
    if (ok.length < 5) continue;
    const row = rowOf(feature, ok);
    const input = row.tokensIn + row.cacheRead + row.cacheWrite;
    const avgIn = input / ok.length;
    if (row.cacheWrite + row.cacheRead > 0 && row.cacheHit < LOW_CACHE_HIT) {
      // What the writes cost over plain input (0.25x of the input rate at 5 minutes), against what the reads saved.
      flags.push({ kind: "cache", tone: "warn", feature, usd: 0, text: `${feature} caches its prompt but reads only ${pct(row.cacheHit)} of its input back (${k(row.cacheWrite)} written, ${k(row.cacheRead)} read over ${ok.length} calls): the cache expires before the next call, or its prefix changes.` });
    } else if (row.cacheWrite + row.cacheRead === 0 && avgIn >= UNCACHED_INPUT && ok.length >= 10) {
      flags.push({ kind: "uncached", tone: "info", feature, usd: 0, text: `${feature} sends about ${k(avgIn)} tokens a call with no prompt cache over ${ok.length} calls; a cached prefix would cut repeated input to a tenth.` });
    }
  }

  const big = sorted.filter((l) => l.ok && inOf(l) > OVERSIZED_INPUT);
  if (big.length) {
    const top = groupBy(big, (l) => l.feature).slice(0, 3);
    const usd = big.reduce((s, l) => s + l.usd, 0);
    flags.push({ kind: "oversized", tone: "warn", usd: r6(usd), feature: top[0]?.key, text: `${big.length} call${big.length === 1 ? "" : "s"} sent over ${k(OVERSIZED_INPUT)} tokens of input (${top.map((t) => `${t.key} ${t.calls}`).join(", ")}), ${money(usd)} in all.` });
  }

  // Gemini failing and the ask going on to Claude: a Gemini error or empty answer, then Claude within 30 s.
  const gem = sorted.filter((l) => l.provider === "google" && (!l.ok || l.stop === "empty"));
  if (gem.length) {
    let after = 0;
    let usd = gem.reduce((s, l) => s + l.usd, 0);
    for (const g of gem) {
      const next = sorted.find((l) => l.provider === "anthropic" && l.at >= g.at && l.at - g.at <= 30_000);
      if (next) {
        after += 1;
        usd += next.usd;
      }
    }
    flags.push({ kind: "fallback", tone: "warn", feature: gem[0]?.feature, usd: r6(usd), text: `Gemini failed or came back empty ${gem.length} time${gem.length === 1 ? "" : "s"}${after ? `; ${after} went on to Claude, ${money(usd)} for both tries` : ""}.` });
  }

  for (const [feature, ls] of byFeature) {
    const searching = ls.filter((l) => l.searches > 0);
    const maxed = searching.filter((l) => l.searches >= SEARCH_CAP);
    if (searching.length >= 3 && maxed.length / searching.length >= 0.3) {
      flags.push({ kind: "searches", tone: "info", feature, usd: r6(maxed.reduce((s, l) => s + l.usd, 0)), text: `${feature} hit its ${SEARCH_CAP}-search limit on ${maxed.length} of ${searching.length} searching calls: the question may be too broad, or the limit too low for it.` });
    }
  }

  const cut = sorted.filter((l) => l.ok && l.stop && CUTOFF.has(l.stop));
  if (cut.length) {
    const usd = cut.reduce((s, l) => s + l.usd, 0);
    const top = groupBy(cut, (l) => l.feature).slice(0, 3);
    flags.push({ kind: "cutoff", tone: "warn", usd: r6(usd), feature: top[0]?.key, text: `${cut.length} answer${cut.length === 1 ? " was" : "s were"} cut off or refused and still cost ${money(usd)} (${top.map((t) => `${t.key} ${t.calls}`).join(", ")}): raise max_tokens or trim the ask.` });
  }

  const errs = sorted.filter((l) => !l.ok);
  if (errs.length && errs.length / Math.max(1, sorted.length) >= 0.05) {
    const usd = errs.reduce((s, l) => s + l.usd, 0);
    const top = groupBy(errs, (l) => l.feature).slice(0, 3);
    flags.push({ kind: "errors", tone: usd > 0 ? "warn" : "info", usd: r6(usd), feature: top[0]?.key, text: `${errs.length} of ${sorted.length} calls failed (${top.map((t) => `${t.key} ${t.calls}`).join(", ")})${usd > 0 ? `, ${money(usd)} still billed` : ", nothing billed"}.` });
  }

  return flags.sort((a, b) => (a.tone === b.tone ? b.usd - a.usd : a.tone === "warn" ? -1 : 1));
}

/* ── the report ── */

const dayKey = (at: number) => new Date(at).toISOString().slice(0, 10);

/** The days of a window ending today (UTC), oldest first. */
export function windowDays(now: number, days: number): string[] {
  const d = new Date(now);
  const out: string[] = [];
  for (let i = days - 1; i >= 0; i--) out.push(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - i)).toISOString().slice(0, 10));
  return out;
}

/** The days the month-to-date covers (UTC), oldest first. */
export function monthDays(now: number): string[] {
  const d = new Date(now);
  return windowDays(now, d.getUTCDate());
}

/** The usage ledger's first day (#1142). */
export const LEDGER_FROM = "2026-11-12";

/** A span's days: today, the last seven, this month so far, or every day since the first anything is known of. */
export function spanDays(now: number, span: UsageSpan, truth: Truth = {}, outside?: OutsideRead): string[] {
  if (span === "day") return windowDays(now, 1);
  if (span === "week") return windowDays(now, 7);
  if (span === "month") return monthDays(now);
  const known = [
    LEDGER_FROM,
    ...Object.values(truth).flatMap((t) => Object.entries(t?.days ?? {}).filter(([, models]) => Object.values(models).some((m) => m.usd > 0)).map(([d]) => d)),
    ...(outside?.studioLines ?? []).map((l) => dayKey(l.at)),
    ...Object.values(outside?.claude?.threads ?? {}).map((t) => t.created.slice(0, 10)),
    ...Object.keys(outside?.eleven?.days ?? {}),
  ];
  const first = known.reduce((a, d) => (d < a ? d : a));
  return windowDays(now, Math.max(1, Math.round((Date.parse(dayKey(now)) - Date.parse(first)) / 86_400_000) + 1));
}

/**
 * Each day's dollars by provider. The provider's bill wins for a day it had closed when it was read; a day still open
 * then takes the larger of the two, and a day it hasn't reported keeps the ledger's count.
 */
function dollarsByDay(lines: readonly UsageLine[], days: readonly string[], truth: Truth): Map<string, Record<Provider, number>> {
  const out = new Map(days.map((d) => [d, { anthropic: 0, google: 0, openai: 0 } as Record<Provider, number>]));
  for (const l of lines) {
    const d = out.get(dayKey(l.at));
    if (d) d[l.provider] += l.usd;
  }
  for (const p of ["anthropic", "openai"] as const) {
    const t = truth[p];
    if (!t) continue;
    for (const [day, usd] of out) {
      const models = t.days[day];
      if (!models) continue;
      const billed = Object.values(models).reduce((s, m) => s + m.usd, 0);
      usd[p] = day < dayKey(t.pulledAt) && t.ok ? billed : Math.max(billed, usd[p]);
    }
  }
  return out;
}

function sumDollars(byDay: Map<string, Record<Provider, number>>): { usd: number; byProvider: Record<Provider, number> } {
  const byProvider = { anthropic: 0, google: 0, openai: 0 } as Record<Provider, number>;
  for (const d of byDay.values()) for (const p of PROVIDERS) byProvider[p] += d[p];
  for (const p of PROVIDERS) byProvider[p] = r6(byProvider[p]);
  return { usd: r6(PROVIDERS.reduce((s, p) => s + byProvider[p], 0)), byProvider };
}

function truthRows(window: readonly UsageLine[], days: readonly string[], truth: Truth, env: Env): TruthRow[] {
  const keyed: Record<TruthProvider, string> = { anthropic: "ANTHROPIC_ADMIN_KEY", openai: "OPENAI_ADMIN_KEY" };
  return PROVIDERS.map((provider): TruthRow => {
    const mine = window.filter((l) => l.provider === provider);
    if (provider === "google") return { provider, state: "ledger", billed: null, ledger: r6(mine.reduce((s, l) => s + l.usd, 0)), gap: null, models: [] };
    const t = truth[provider];
    const reported = t ? days.filter((d) => t.days[d]) : [];
    const sameDays = new Set(reported);
    const ledgerSame = mine.filter((l) => sameDays.has(dayKey(l.at)));
    const ledger = r6(ledgerSame.reduce((s, l) => s + l.usd, 0));
    if (!t || (!t.ok && !reported.length)) {
      const state = !env[keyed[provider]]?.trim() && !t ? "waiting" : t && !t.ok ? "failed" : "waiting";
      return { provider, state, ...(t && { pulledAt: t.pulledAt }), billed: null, ledger: r6(mine.reduce((s, l) => s + l.usd, 0)), gap: null, models: [] };
    }
    const byModel = new Map<string, { billed: number; ledger: number }>();
    for (const d of reported) for (const [m, v] of Object.entries(t.days[d] ?? {})) byModel.set(m, { billed: (byModel.get(m)?.billed ?? 0) + v.usd, ledger: byModel.get(m)?.ledger ?? 0 });
    for (const l of ledgerSame) byModel.set(l.model, { billed: byModel.get(l.model)?.billed ?? 0, ledger: (byModel.get(l.model)?.ledger ?? 0) + l.usd });
    const billed = r6([...byModel.values()].reduce((s, v) => s + v.billed, 0));
    return {
      provider,
      state: t.ok ? "ok" : "failed",
      pulledAt: t.pulledAt,
      billed,
      ledger,
      gap: r6(billed - ledger),
      models: [...byModel.entries()].map(([model, v]) => ({ model, billed: r6(v.billed), ledger: r6(v.ledger) })).sort((a, b) => b.billed - a.billed || b.ledger - a.ledger).slice(0, 8),
    };
  });
}

/**
 * The report. `lines`: every ledger line of the window and of this month so far (either may be longer; each part
 * picks its own days). `days`: the window's length, ending today (UTC), or `span` by name.
 */
export function buildReport(ledger: readonly UsageLine[], truth: Truth, opts: { now: number; days: number; span?: UsageSpan; env: Env; outside?: OutsideRead }): UsageReport {
  const { now, env, outside } = opts;
  const lines = outside?.studioLines.length ? [...ledger, ...outside.studioLines] : ledger;
  const days = opts.span ? spanDays(now, opts.span, truth, outside) : windowDays(now, opts.days);
  const inWindow = new Set(days);
  const window = lines.filter((l) => inWindow.has(dayKey(l.at)));
  const inMonth = new Set(monthDays(now));
  const month = lines.filter((l) => inMonth.has(dayKey(l.at)));

  const byProvider = PROVIDERS.map((p) => rowOf(p, window.filter((l) => l.provider === p)));
  const dollars = dollarsByDay(window, days, truth);
  const calls = new Map<string, number>();
  for (const l of window) calls.set(dayKey(l.at), (calls.get(dayKey(l.at)) ?? 0) + callsOf(l));
  const byDay = days.map((day) => {
    const d = dollars.get(day)!;
    return { day, usd: { anthropic: r6(d.anthropic), google: r6(d.google), openai: r6(d.openai) }, calls: calls.get(day) ?? 0 };
  });

  const d = new Date(now);
  const { usd: monthUsd, byProvider: monthBy } = sumDollars(dollarsByDay(month, monthDays(now), truth));
  const daysIn = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  const elapsed = Math.max(1, (now - Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)) / 86_400_000);

  return {
    now,
    span: opts.span ?? null,
    days: days.length,
    from: days[0] ?? "",
    to: days[days.length - 1] ?? "",
    month: { label: d.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }), usd: r6(monthUsd), calls: countCalls(month), projected: r6((monthUsd / elapsed) * daysIn), byProvider: monthBy },
    caps: CAP_GROUPS.map((g) => ({ id: g.id, label: g.label, features: g.features, cap: capOf(env[g.setting], g.fallback), usd: r6(month.filter((l) => g.features.some((f) => l.feature.startsWith(f))).reduce((s, l) => s + l.usd, 0)) })),
    totals: rowOf("all", window),
    spent: sumDollars(dollars),
    byProvider,
    byFeature: groupBy(window, (l) => l.feature),
    byModel: groupBy(window, (l) => l.model || "unknown"),
    byDay,
    drivers: groupBy(window, (l) => `${l.feature} · ${l.model || "unknown"}`).slice(0, 6),
    // The flags read single calls, so a day's total from outside isn't one of them.
    flags: wasteFlags(window.filter((l) => l.calls === undefined)),
    truth: truthRows(window, days, truth, env),
    claude: outside ? claudeReport(outside.claude, days) : null,
    eleven: outside ? elevenReport(outside.eleven, days, monthDays(now), windowDays(now - 86_400_000, 7)) : null,
    claudeWeek: outside ? claudeWeek(outside.week ?? null, outside.claude, now) : null,
    studio: outside?.studio ?? null,
  };
}

/** One ledger line read back from a day's file, or null when it isn't one (an old or broken line). */
export function readLine(raw: string): UsageLine | null {
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  const l = v as Partial<UsageLine>;
  if (!l || typeof l !== "object" || typeof l.at !== "number" || typeof l.feature !== "string" || !PROVIDERS.includes(l.provider as Provider)) return null;
  const n = (x: unknown) => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? x : 0);
  return {
    at: l.at,
    provider: l.provider as Provider,
    model: typeof l.model === "string" ? l.model : "",
    feature: l.feature,
    tokensIn: n(l.tokensIn),
    tokensOut: n(l.tokensOut),
    cacheWrite: n(l.cacheWrite),
    cacheWrite1h: n(l.cacheWrite1h),
    cacheRead: n(l.cacheRead),
    searches: n(l.searches),
    usd: n(l.usd),
    ms: n(l.ms),
    ok: l.ok !== false,
    ...(typeof l.status === "number" && { status: l.status }),
    ...(typeof l.stop === "string" && { stop: l.stop }),
    ...(l.batch === true && { batch: true }),
  };
}
