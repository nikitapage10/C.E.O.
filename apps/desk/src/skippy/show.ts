/**
 * An answer's card, browser side (api/_skippy/show.ts builds it): a list, options side by side, the state of a few
 * things, a note, or a picture of the numbers, beside the short line Skippy says. The chat and the Listen page both
 * read it here and draw it with ShowCard.tsx.
 */
export interface ShowRow {
  label: string;
  value: string;
  /** The row as numbers: one for each series; a figure's own number and its goal. */
  amounts?: number[];
  /** The one that matters: the winner, today, the next thing. */
  mark?: true;
}
const KINDS = ["list", "compare", "status", "note", "figure", "bars", "trend", "split", "timeline"] as const;
export interface Show {
  kind: (typeof KINDS)[number];
  title: string;
  rows: ShowRow[];
  /** What each amount in a row is, when there is more than one. */
  series?: string[];
  /** What the amounts are in. */
  unit?: string;
  /** One thing to tap: a page of the Desk (a path) or an https page the server allowed. */
  link?: { label: string; url: string };
}

/** A card's link as the server allows it (api/_skippy/show.ts), checked again: the Desk's own pages, or https. */
const linkOf = (v: unknown): Show["link"] => {
  const l = (v ?? {}) as { label?: unknown; url?: unknown };
  if (typeof l.url !== "string" || !/^(?:\/[A-Za-z0-9][A-Za-z0-9/_-]*|https:\/\/[a-z0-9.-]+\/[^\s<>"'`\\]*)$/.test(l.url)) return undefined;
  return { label: typeof l.label === "string" && l.label ? l.label.slice(0, 40) : "Open", url: l.url };
};

const words = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const CHARTS: readonly string[] = ["bars", "trend", "split"];

/** The card as the server sent it, read again here so nothing unexpected is drawn. */
export function readShow(v: unknown): Show | undefined {
  const o = (v ?? {}) as { kind?: unknown; title?: unknown; rows?: unknown; series?: unknown; unit?: unknown; link?: unknown };
  const kind = KINDS.find((k) => k === o.kind);
  if (!kind || !Array.isArray(o.rows)) return undefined;
  const series = (Array.isArray(o.series) ? o.series : []).slice(0, 3).map((n) => words(n, 24));
  const unit = words(o.unit, 10);
  const rows = o.rows
    .slice(0, kind === "trend" ? 24 : 8)
    .map((r) => (r ?? {}) as { label?: unknown; value?: unknown; amounts?: unknown; mark?: unknown })
    .filter((r) => typeof r.label === "string" && r.label)
    .map((r): ShowRow => {
      const amounts = Array.isArray(r.amounts) && r.amounts.every((n) => typeof n === "number" && Number.isFinite(n)) ? (r.amounts as number[]).slice(0, 3) : [];
      return { label: words(r.label, 80), value: words(r.value, 120), ...(amounts.length && { amounts }), ...(r.mark === true && { mark: true as const }) };
    });
  if (!rows.length) return undefined;
  // A chart needs a number in every place; the server sends a list instead of one with a gap, so a gap here is not ours.
  const wide = rows[0]!.amounts?.length ?? 0;
  if (CHARTS.includes(kind) && (!wide || rows.some((r) => r.amounts?.length !== wide) || (wide > 1 && series.length !== wide))) return undefined;
  const link = linkOf(o.link);
  return { kind, title: words(o.title, 60), rows, ...(series.length && { series }), ...(unit && { unit }), ...(link && { link }) };
}

/** An amount as it reads on a card: "$1,240", "72°F", "3.5 hours". */
export function amountText(n: number, unit = ""): string {
  const t = Math.abs(n).toLocaleString("en-US", { maximumFractionDigits: Math.abs(n) < 100 ? 2 : 0 });
  const sign = n < 0 ? "-" : "";
  if (/^[$€£]$/.test(unit)) return `${sign}${unit}${t}`;
  return `${sign}${t}${unit && !/^[%°]/.test(unit) ? " " : ""}${unit}`;
}

/** Round steps for a scale from `lo` to `hi`: three or four lines at 1, 2, 2.5 or 5 times a power of ten. */
export function scaleOf(lo: number, hi: number): number[] {
  if (lo === hi) [lo, hi] = [lo - 1, hi + 1];
  const raw = (hi - lo) / 3;
  const ten = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * ten).find((s) => s >= raw)!;
  const out: number[] = [];
  for (let i = Math.floor(lo / step + 1e-9); i * step < hi + step - step * 1e-9; i++) out.push(Number((i * step).toPrecision(12)));
  return out;
}

/** What to light up in a reply: at most two phrases, each really in it (api/_skippy/show.ts checked them once). */
export function readStress(v: unknown, reply: string): string[] {
  const low = reply.toLowerCase();
  return (Array.isArray(v) ? v : []).filter((p): p is string => typeof p === "string" && p.length > 1 && p.length <= 60 && low.includes(p.toLowerCase())).slice(0, 2);
}

/** `text` cut where its lit phrases start and end, each phrase once, in order. */
export function stressed(text: string, phrases: string[] = []): { text: string; lit: boolean }[] {
  const low = text.toLowerCase();
  const spans = phrases
    .map((p) => ({ from: low.indexOf(p.toLowerCase()), to: low.indexOf(p.toLowerCase()) + p.length }))
    .filter((s) => s.from >= 0)
    .sort((a, b) => a.from - b.from);
  const out: { text: string; lit: boolean }[] = [];
  let at = 0;
  for (const s of spans) {
    if (s.from < at) continue;
    if (s.from > at) out.push({ text: text.slice(at, s.from), lit: false });
    out.push({ text: text.slice(s.from, s.to), lit: true });
    at = s.to;
  }
  if (at < text.length) out.push({ text: text.slice(at), lit: false });
  return out;
}
