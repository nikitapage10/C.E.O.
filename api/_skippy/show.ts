/**
 * An answer's card (2026-12-23, the one-Skippy plan: "answer in a nice UI"): what Skippy shows beside the line he
 * says, when the answer is more than a sentence can carry. A list, options side by side, the state of a few things,
 * a note, or a picture of the numbers: one big figure, bars, a line over time, the shares of a whole, a timeline
 * ("interactive graphs, designs, cards… obviously, not everything needs it"). He says the short version; the card holds the rest, so a spoken answer stays one or two sentences.
 *
 * The model fills it in its closed answer (SHOW_SCHEMA, kind "none" for most answers). Everything in it is plain text,
 * capped, with no links, and goes through the same privacy check as the reply; a card that trips it is dropped whole.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import { privateParts } from "../_privacy.js";
import { plainLine } from "../foundry.js";

export const SHOW_KINDS = ["none", "list", "compare", "status", "note", "figure", "bars", "trend", "split", "timeline"] as const;
export type ShowKind = Exclude<(typeof SHOW_KINDS)[number], "none">;

export interface ShowRow {
  label: string;
  value: string;
  /** The row as numbers, for the kinds that draw them: one for each series; a figure's own number and its goal. */
  amounts?: number[];
  /** The one that matters: the winner, today, the next thing. */
  mark?: true;
}

export interface Show {
  kind: ShowKind;
  title: string;
  /** One line each: what it is, and what there is to say about it (a quantity, a state, a reason); `value` may be "". */
  rows: ShowRow[];
  /** What each amount in a row is, for bars or a trend that carry more than one ("Inside", "Outside"). */
  series?: string[];
  /** What the amounts are in ("$", "°F", "%", "hours"). */
  unit?: string;
  /** One thing to tap: a page of the Desk ("/connect") or a page on a host in LINK_HOSTS. */
  link?: { label: string; url: string };
}

/** The only places a card's link may lead: the Desk's own pages (a path) and these hosts, over https. */
export const LINK_HOSTS = ["ceo.nikita.page", "console.cloud.google.com", "calendar.google.com", "myaccount.google.com", "drive.google.com", "mail.google.com", "maps.google.com", "maps.apple.com"] as const;
/** A link a card may carry, or null. */
export function safeLink(url: unknown): string | null {
  if (typeof url !== "string" || url.length > 300 || /[\s<>"'`\\]/.test(url)) return null;
  if (/^\/[A-Za-z0-9][A-Za-z0-9/_-]{0,80}$/.test(url)) return url;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && !u.username && !u.password && !u.port && (LINK_HOSTS as readonly string[]).includes(u.hostname) ? u.toString() : null;
  } catch {
    return null;
  }
}

export const SHOW_LIMITS = { title: 60, label: 80, value: 120, rows: 8, points: 24, series: 3, name: 24, unit: 10, link: 40 } as const;
/** The fewest rows a chart needs to say something; under it the card is a plain list. */
const LEAST = { bars: 2, trend: 3, split: 2 } as const;
const isChart = (kind: string): kind is keyof typeof LEAST => kind in LEAST;

/** The answer schema's `card` (strict: every key required, nothing optional). */
export const SHOW_SCHEMA = {
  type: "object",
  properties: {
    kind: { type: "string", enum: [...SHOW_KINDS] },
    title: { type: "string" },
    rows: {
      type: "array",
      items: { type: "object", properties: { label: { type: "string" }, value: { type: "string" }, amounts: { type: "array", items: { type: "number" } }, mark: { type: "boolean" } }, required: ["label", "value", "amounts", "mark"], additionalProperties: false },
    },
    series: { type: "array", items: { type: "string" } },
    unit: { type: "string" },
    link: { type: "object", properties: { label: { type: "string" }, url: { type: "string" } }, required: ["label", "url"], additionalProperties: false },
  },
  required: ["kind", "title", "rows", "series", "unit", "link"],
  additionalProperties: false,
} as const;

/** How Skippy uses it, for his prompt. */
export const SHOW_RULES = `Your answer's "card" is what he sees beside your line; most answers need none: kind "none", title "", rows [], series [], unit "", link { label: "", url: "" }. Fill it only when seeing it beats hearing it, and pick the kind by what the answer is:
"list" three or more items (what's on a list, the steps). "compare" options side by side (label the option, value what sets it apart, mark the one you'd pick). "status" the state of several things (label the thing, value its state). "note" a few facts worth keeping in view. "timeline" things in time order: the events of a day, a trip, a plan (label the time or date, value what happens, mark what is on now or next). "figure" one number is the answer (one row: label what it is, value the number as you'd write it; amounts [now, goal] only when there is a goal or a cap to measure against; up to three more rows for small facts beside it). "bars" sizes side by side, two to eight rows. "trend" one thing moving over time, three to twenty-four rows in time order, short labels ("Mon", "6 PM"). "split" the parts of one whole, two to six rows.
For bars, trend and split each row's "amounts" holds its plain numbers, one for each name in "series" (one number and series [] when there is only one thing measured, three at most), "unit" says what they are in ("$", "°F", "%", "hours", "" for a count), "value" stays "" unless a few words help, and mark picks out at most one row. In every other kind amounts is []. Mark is false unless said here.
Every number on a card is one a tool, <desk>, <page> or your notes gave you this turn: never estimate, round into a pattern or fill a gap to make a chart, and when you have too few numbers use a list or no card. Never a chart for its own sake: a yes or no, a quick fact, small talk or something you just did needs no card.
Beside a card "reply" stays one or two sentences that give the point ("Six things, mostly dairy.", "Warmer every day until Friday.") and never reads the rows out. At most eight rows unless said above, each a few words, plain text. Never put on a card what you wouldn't say: nothing private, and no links in the rows. The card's "link" is the one thing he can tap: when he asks for a link, or the next step is a page he has to open, give it there with a short label ("Open the console") and a card of kind "note" saying what to do on it. Only a page of his Desk as a path ("/connect", "/boiler/cortex", "/haven/closet") or an https page a tool or your notes gave you this turn on Google's console, Calendar, Drive, Mail or Maps; any other is dropped. Never say you can't give a link: put it on the card.
"stress" lights up what matters in a longer reply on screen: at most two short phrases copied exactly from "reply" (the number, the name, the time, the catch), [] for most answers and always for a one-line one. "moment" is a small animation over the answer, for something worth celebrating that he just told you or that you just found: "birthday" (someone's birthday is today or being talked about), "congrats" (good news, a win, something finished), "cheers" (a toast, a night out); "none" nearly always, and never twice for the same thing.`;

/** The little animations an answer may call for (apps/desk/src/skippy/Moment.tsx draws them). */
export const MOMENTS = ["birthday", "congrats", "cheers"] as const;
export type Moment = (typeof MOMENTS)[number];
export const MOMENT_SCHEMA = { type: "string", enum: ["none", ...MOMENTS] } as const;
export const STRESS_SCHEMA = { type: "array", items: { type: "string" } } as const;

/** What to light up in the reply: at most two short phrases that are really in it, and never most of it. */
export function readStress(v: unknown, reply: string): string[] {
  if (!Array.isArray(v)) return [];
  const low = reply.toLowerCase();
  const out = v
    .filter((p): p is string => typeof p === "string")
    .map((p) => p.trim())
    .filter((p) => p.length > 1 && p.length <= 60 && low.includes(p.toLowerCase()));
  const kept = [...new Set(out)].slice(0, 2);
  return kept.join("").length * 2 <= reply.length ? kept : [];
}

/** What goes with an answer on screen besides its words, as the page gets it: the card, the lit phrases, the moment. */
export function readExtras(answer: unknown, reply: string): { show?: Show; stress?: string[]; moment?: Moment } {
  const a = (answer && typeof answer === "object" ? answer : {}) as { card?: unknown; stress?: unknown; moment?: unknown };
  const show = readShow(a.card);
  const stress = readStress(a.stress, reply);
  const moment = MOMENTS.find((m) => m === a.moment);
  return { ...(show && { show }), ...(stress.length && { stress }), ...(moment && { moment }) };
}

const NO_LINK = /\b(?:https?:\/\/|www\.)|[<>]/i;
const NO_LINK_RAW = /\b(?:https?:\/\/|www\.)/i;

/** Numbers a chart may draw: finite and of a sane size, or nothing at all for the row. */
const amountsOf = (v: unknown, most: number): number[] => {
  if (!Array.isArray(v) || !v.length || !v.every((n) => typeof n === "number" && Number.isFinite(n) && Math.abs(n) < 1e12)) return [];
  return (v as number[]).slice(0, most);
};

/** An amount in words, for a row that has to stand as text. */
export function amountText(n: number, unit: string): string {
  const t = Math.abs(n).toLocaleString("en-US", { maximumFractionDigits: 2 });
  const sign = n < 0 ? "-" : "";
  if (/^[$€£]$/.test(unit)) return `${sign}${unit}${t}`;
  return `${sign}${t}${unit && !/^[%°]/.test(unit) ? " " : ""}${unit}`;
}

/**
 * The card as the page may show it, or null: none asked for, nothing in it, or something on it that doesn't belong. A
 * chart whose numbers don't add up to one (too few, a gap, a negative share) comes back as the plain list it still is.
 */
export function readShow(v: unknown): Show | null {
  if (!v || typeof v !== "object") return null;
  const o = v as { kind?: unknown; title?: unknown; rows?: unknown; series?: unknown; unit?: unknown };
  if (typeof o.kind !== "string" || o.kind === "none" || !(SHOW_KINDS as readonly string[]).includes(o.kind) || !Array.isArray(o.rows)) return null;
  // A link is refused as written: plainLine would only blank it.
  if (JSON.stringify([o.title, o.rows, o.series, o.unit]).match(NO_LINK_RAW)) return null;
  let kind = o.kind as ShowKind;
  const line = (t: unknown, max: number) => plainLine(typeof t === "string" ? t : "", max);
  const series = (Array.isArray(o.series) ? o.series : []).slice(0, SHOW_LIMITS.series).map((n) => line(n, SHOW_LIMITS.name));
  const unit = line(o.unit, SHOW_LIMITS.unit);
  let rows: ShowRow[] = o.rows
    .slice(0, kind === "trend" ? SHOW_LIMITS.points : SHOW_LIMITS.rows)
    .map((r) => {
      const row = (r ?? {}) as { label?: unknown; value?: unknown; amounts?: unknown; mark?: unknown };
      const amounts = isChart(kind) ? amountsOf(row.amounts, kind === "split" ? 1 : SHOW_LIMITS.series) : kind === "figure" ? amountsOf(row.amounts, 2) : [];
      return { label: line(row.label, SHOW_LIMITS.label), value: line(row.value, SHOW_LIMITS.value), ...(amounts.length && { amounts }), ...(row.mark === true && { mark: true as const }) };
    })
    .filter((r) => r.label);
  if (!rows.length) return null;
  const wide = rows[0]!.amounts?.length ?? 0;
  if (isChart(kind)) {
    const fits =
      rows.length >= LEAST[kind] &&
      wide > 0 &&
      rows.every((r) => r.amounts?.length === wide) &&
      (wide === 1 || (series.length === wide && series.every(Boolean))) &&
      (kind !== "split" || (rows.every((r) => r.amounts![0]! >= 0) && rows.some((r) => r.amounts![0]! > 0)));
    if (!fits) {
      rows = rows.slice(0, SHOW_LIMITS.rows).map(({ amounts, ...r }) => ({ ...r, value: r.value || (amounts ?? []).map((n) => amountText(n, unit)).join(", ") }));
      kind = "list";
    }
  } else if (kind === "figure" && !rows[0]!.value) {
    if (!wide) return null;
    rows = [{ ...rows[0]!, value: amountText(rows[0]!.amounts![0]!, unit) }, ...rows.slice(1)];
  }
  const title = line(o.title, SHOW_LIMITS.title);
  const all = [title, unit, ...series, ...rows.flatMap((r) => [r.label, r.value])];
  if (all.some((t) => NO_LINK.test(t) || privateParts(t).length)) return null;
  const l = (o as { link?: { label?: unknown; url?: unknown } }).link;
  const url = safeLink(l?.url);
  const label = plainLine(typeof l?.label === "string" ? l.label : "", SHOW_LIMITS.link) || "Open";
  const drawn = isChart(kind) || kind === "figure";
  return { kind, title, rows, ...(isChart(kind) && wide > 1 && { series }), ...(drawn && unit && { unit }), ...(url && !privateParts(label).length && { link: { label, url } }) };
}
