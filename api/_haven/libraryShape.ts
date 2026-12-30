/**
 * The Haven's bookcase: a book as the page and the server both know it, read from what Audible sends (untrusted).
 * No server code here, so the browser may import it.
 */

export interface Book {
  /** Audible's own id for the title. */
  id: string;
  title: string;
  subtitle: string | null;
  authors: string[];
  narrators: string[];
  series: { name: string; at: string | null } | null;
  /** The cover, on Amazon's own picture host. */
  cover: string | null;
  minutes: number | null;
  /** How far in he is, 0 to 100, and whether it is finished by Audible's own word. */
  percent: number;
  finished: boolean;
  /** When it was finished, when Audible says (ms). */
  finishedAt: number | null;
  /** When it came into the library (ms). */
  addedAt: number | null;
}

export type LibraryState = "none" | "ok" | "failing" | "refused";

export interface LibraryView {
  state: LibraryState;
  /** A sign-in was started and still waits for its last step. */
  pending: boolean;
  books: Book[];
  /** The last read that worked. */
  readAt: number | null;
}

/** Books kept, at most: far past any real library, and a bound on what one answer can make this store. */
export const BOOKS_MAX = 5_000;

const text = (v: unknown, max: number): string | null => {
  if (typeof v !== "string") return null;
  const s = v.replace(/\s+/g, " ").trim().slice(0, max);
  return s || null;
};
const names = (v: unknown): string[] =>
  Array.isArray(v) ? v.slice(0, 12).flatMap((p: { name?: unknown } | null) => text(p?.name, 120) ?? []) : [];
const when = (v: unknown): number | null => {
  const t = typeof v === "string" ? Date.parse(v) : NaN;
  return Number.isFinite(t) ? t : null;
};

const COVER_HOSTS = new Set(["m.media-amazon.com", "images-na.ssl-images-amazon.com"]);
/** The largest cover sent, only from Amazon's own picture hosts. */
function coverOf(v: unknown): string | null {
  if (!v || typeof v !== "object") return null;
  for (const [, url] of Object.entries(v).sort(([a], [b]) => Number(b) - Number(a))) {
    try {
      const u = new URL(String(url));
      if (u.protocol === "https:" && COVER_HOSTS.has(u.hostname) && u.href.length <= 400) return u.href;
    } catch {
      // not an address
    }
  }
  return null;
}

/** One title, or null when it isn't a book this can show (a podcast, or no id or name). */
export function readBook(raw: unknown): Book | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.asin === "string" && /^[A-Z0-9]{10}$/.test(r.asin) ? r.asin : null;
  const title = text(r.title, 300);
  if (!id || !title || /podcast/i.test(`${String(r.content_type ?? "")} ${String(r.content_delivery_type ?? "")}`)) return null;
  const listening = (r.listening_status ?? {}) as Record<string, unknown>;
  const finished = r.is_finished === true || listening.is_finished === true;
  const percent = Number(r.percent_complete ?? listening.percent_complete ?? 0);
  const first = (Array.isArray(r.series) ? r.series[0] : null) as { title?: unknown; sequence?: unknown } | null;
  const series = text(first?.title, 200);
  const minutes = Number(r.runtime_length_min);
  return {
    id,
    title,
    subtitle: text(r.subtitle, 300),
    authors: names(r.authors),
    narrators: names(r.narrators),
    series: series ? { name: series, at: text(first?.sequence, 20) } : null,
    cover: coverOf(r.product_images),
    minutes: Number.isFinite(minutes) && minutes > 0 ? Math.round(minutes) : null,
    percent: finished ? 100 : Number.isFinite(percent) ? Math.min(100, Math.max(0, percent)) : 0,
    finished,
    finishedAt: when(listening.finished_at_timestamp),
    addedAt: when((r.library_status as { date_added?: unknown } | null)?.date_added) ?? when(r.purchase_date),
  };
}
