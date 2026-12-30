/**
 * The bookcase's GraphicAudio books (#1393). GraphicAudio has no way to ask for a library, so the books come from its own
 * order emails, read by rule as they arrive (api/_email/tick.ts) and once for the past ones. Only the title, the product
 * code and the order's date are taken: never the address, the card or the price, and never by a model.
 *
 * The emails carry no covers and no progress. Those, and the author, can be seeded with PUT /api/haven-library (the feed key, ./library.ts):
 * how much was left of a volume, and its cover. A book with neither says so instead of guessing.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import type { BlobBackend } from "../_blob.js";
import { readJson, updateJson } from "./json.js";
import type { Book } from "./libraryShape.js";
import { fromAddressOf } from "./packageMail.js";

export const GRAPHIC_PATH = "haven/graphic.json";
export const GRAPHIC_SENDER = "sales@graphicaudio.net";
/** Every order there has been: read once. */
export const GRAPHIC_QUERY = `from:${GRAPHIC_SENDER} subject:"New Order"`;
export const GRAPHIC_BACKFILL_MAX = 200;
const VOLUMES_MAX = 2_000;
/** A volume with this little left has only its credits to go. */
export const CREDITS_MIN = 20;
export const COVER_MAX = 200 * 1024;

/** One volume bought. */
export interface Volume {
  sku: string;
  title: string;
  series: { name: string; at: string | null } | null;
  part: { n: number; of: number } | null;
  /** When it was bought (ms). */
  at: number;
}
/** What a seed says about one volume, under `keyOf` its title and part. */
export interface Seen {
  /** Minutes left, when known. */
  left: number | null;
  cover: boolean;
  author?: string;
}
interface Shelf {
  v: 1;
  /** The reading rule (RULE) the past orders were last read by; a newer rule reads them all again. */
  rule: number;
  volumes: Volume[];
  seen: Record<string, Seen>;
}
/** Goes up when `readOrder` learns something: 2 opens a set into its volumes, 3 knows a story between two numbers. */
const RULE = 3;
const EMPTY: Shelf = { v: 1, rule: 0, volumes: [], seen: {} };

export const isGraphicOrder = (from: string, subject: string): boolean => fromAddressOf(from) === GRAPHIC_SENDER && /^GraphicAudio: New Order # ?\d+$/i.test(subject.trim());

/** "The Way of Kings", 2 → "the-way-of-kings-2"; a book in one volume is part 1. */
export const keyOf = (title: string, part: number): string => `${title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80)}-${part}`;

/** An order's words → the volumes in it. `body` is the mail as plain text. */
export function readOrder(at: number, body: string): Volume[] {
  const t = body
    .slice(0, 200_000)
    .replace(/[|*]+/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\s*\n\s*/g, "\n");
  const out = new Map<string, Volume>();
  let from = 0;
  for (const m of t.matchAll(/\sSKU: ?([A-Z0-9][A-Z0-9-]{3,39})\b/g)) {
    // The name is on its code's own line, or on the line above.
    const name = t.slice(from, m.index).split("\n").at(-1)!.trim();
    from = m.index + m[0].length;
    const sku = m[1]!;
    if (!name || name.length > 240) continue;
    // A set names itself, then what is in it, each as "1 x Name $0.00".
    const rest = t.slice(from);
    const next = rest.search(/\sSKU: ?[A-Z0-9]/);
    const inside = [...(next < 0 ? rest : rest.slice(0, next)).matchAll(/\b\d x (.{1,240}?)\s\$0\.00/g)].map((x) => x[1]!);
    if (inside.length) inside.forEach((n, i) => out.set(`${sku}.${i + 1}`, volume(`${sku}.${i + 1}`, n, at)));
    else out.set(sku, volume(sku, name, at));
  }
  return [...out.values()];
}

function volume(sku: string, name: string, at: number): Volume {
  const parts = /^(.*?) \(?(\d{1,2}) of (\d{1,2})\)?$/i.exec(name);
  const whole = parts?.[1] ?? name;
  // "A Saga 5: The Long Night", or a story beside the numbered ones: "A Saga: Small Hours".
  const inSeries = /^(.{1,120}?)(?: (\d{1,3}(?:\.\d)?))?: (.{1,160})$/.exec(whole);
  return {
    sku,
    title: inSeries?.[3] ?? whole,
    series: inSeries ? { name: inSeries[1]!, at: inSeries[2] ?? null } : null,
    part: parts ? { n: Number(parts[2]), of: Number(parts[3]) } : null,
    at,
  };
}

const same = (a: Volume, b: Volume) => a.sku === b.sku || keyOf(a.title, a.part?.n ?? 1) === keyOf(b.title, b.part?.n ?? 1);
/** The volumes with new ones added: one bought twice counts once, from when it was first bought. */
export function withVolumes(have: readonly Volume[], more: readonly Volume[]): Volume[] {
  const out = [...have];
  for (const v of more) {
    const i = out.findIndex((o) => same(o, v));
    if (i < 0) out.push(v);
    else if (v.at < out[i]!.at) out[i] = v;
  }
  return out.sort((a, b) => a.at - b.at).slice(0, VOLUMES_MAX);
}

const bookOf = (v: Volume, seen: Seen | undefined, author: string | undefined): Book => {
  const left = seen?.left ?? null;
  const finished = left !== null && left <= CREDITS_MIN;
  return {
    id: v.sku,
    source: "graphic",
    title: v.title,
    subtitle: null,
    part: v.part,
    authors: author ? [author] : [],
    narrators: [],
    series: v.series,
    cover: seen?.cover ? `/api/haven-library?cover=${keyOf(v.title, v.part?.n ?? 1)}` : null,
    minutes: null,
    percent: finished ? 100 : null,
    left,
    finished,
    finishedAt: null,
    addedAt: v.at,
  };
};

export interface GraphicShelf {
  needsBackfill(): Promise<boolean>;
  /** Adds an order's volumes; `all` when these are every past order. */
  add(volumes: readonly Volume[], all?: boolean): Promise<void>;
  books(): Promise<Book[]>;
  /** What a seed says of one volume. Counts nothing it can't match: the volume may be bought later. */
  see(key: string, seen: { left?: number | null; cover?: Uint8Array; author?: string }): Promise<void>;
  cover(key: string): Promise<ReadableStream | null>;
}

const KEY = /^[a-z0-9-]{1,90}$/;
export const coverKey = (v: unknown): string | null => (typeof v === "string" && KEY.test(v) ? v : null);
const coverPath = (key: string) => `haven/graphic/${key}.jpg`;

export function graphicShelf(blob: BlobBackend): GraphicShelf {
  const read = async (): Promise<Shelf> => {
    const got = await readJson<Shelf>(blob, GRAPHIC_PATH, EMPTY);
    return got.v === 1 && Array.isArray(got.volumes) ? got : EMPTY;
  };
  return {
    needsBackfill: async () => (await read()).rule !== RULE,
    add: (volumes, all = false) =>
      updateJson<Shelf, void>(blob, GRAPHIC_PATH, EMPTY, (cur) => ({
        next: volumes.length || all ? { ...cur, rule: all ? RULE : (cur.rule ?? 0), volumes: withVolumes(all ? [] : cur.volumes, volumes) } : null,
        result: undefined,
      })),
    books: async () => {
      const s = await read();
      const seen = (v: Volume) => s.seen[keyOf(v.title, v.part?.n ?? 1)], by = new Map<string, string>();
      for (const v of s.volumes) if (v.series && seen(v)?.author) by.set(v.series.name, seen(v)!.author!);
      // A new volume of a series whose author is known is by the same one.
      return s.volumes.map((v) => bookOf(v, seen(v), seen(v)?.author ?? (v.series ? by.get(v.series.name) : undefined)));
    },
    see: async (key, { left, cover, author }) => {
      if (cover) await blob.put(coverPath(key), cover, { contentType: "image/jpeg", addRandomSuffix: false, allowOverwrite: true });
      await updateJson<Shelf, void>(blob, GRAPHIC_PATH, EMPTY, (cur) => {
        const was: Seen = cur.seen[key] ?? { left: null, cover: false }, by = author ?? was.author;
        if (!cur.seen[key] && Object.keys(cur.seen).length >= VOLUMES_MAX) return { next: null, result: undefined };
        return { next: { ...cur, seen: { ...cur.seen, [key]: { left: left === undefined ? was.left : left, cover: was.cover || cover !== undefined, ...(by && { author: by }) } } }, result: undefined };
      });
    },
    cover: async (key) => (await blob.get(coverPath(key)))?.stream ?? null,
  };
}
