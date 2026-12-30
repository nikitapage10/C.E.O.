/**
 * The bookcase's tall covers (#1393). Audiobook art is square, so each book's printed cover is looked up once in Open
 * Library, a free public catalogue, by its title and its first author (Nikita's OK, 2026-12-30). Nothing else is sent: not
 * who asks, not what he listened to. What is found is kept in the private store and served from there, so a browser
 * never asks Open Library for anything.
 *
 * It works through the shelf a few books at a turn, one request at a time, because the catalogue drops anyone who hurries.
 * A cover must be shaped like a book and come from an edition with this title, in English; a book with none is asked about
 * again after a month.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import type { BlobBackend } from "../_blob.js";
import { readJson, updateJson } from "./json.js";
import type { Book } from "./libraryShape.js";

export const JACKETS_PATH = "haven/jackets.json";
const HOST = "https://openlibrary.org", COVERS = "https://covers.openlibrary.org/b/id";
export const A_TURN = 6;
const EDITIONS_TRIED = 4;
export const JACKET_MAX = 1024 * 1024;
const AGAIN_MS = 30 * 24 * 60 * 60_000;
const PAUSE_MS = 1_200;
const WAIT_MS = 12_000;
/** A turn stops here, whatever is left, so the timer's other work is never held up. */
export const TURN_MS = 60_000;

interface Jacket {
  /** Open Library's number for the cover, or null when it has none. */
  id: number | null;
  at: number;
}
interface Jackets {
  v: 1;
  of: Record<string, Jacket>;
}
const EMPTY: Jackets = { v: 1, of: {} };
type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

const plain = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, " ").trim();
/** The title as it is printed: without the edition's notes in brackets or what follows a colon. */
export const printed = (title: string): string => (title.replace(/\s*[([][^)\]]*[)\]]/g, "").split(/:\s|\s[-\u2013]\s/)[0] ?? "").trim() || title;
export const jacketKey = (b: Pick<Book, "title" | "authors">): string => `${plain(printed(b.title)).replace(/ /g, "-").slice(0, 70)}.${plain(b.authors[0] ?? "").split(" ").at(-1)!.slice(0, 24)}`;
const KEY = /^[a-z0-9-]{1,70}\.[a-z0-9]{0,24}$/;
export const isJacketKey = (v: unknown): v is string => typeof v === "string" && KEY.test(v);
const pathOf = (key: string) => `haven/jackets/${key}.jpg`;

/** A JPEG's width and height, from its own header. */
export function jpegSize(b: Uint8Array): { w: number; h: number } | null {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  for (let i = 2; i + 9 < b.length; ) {
    if (b[i] !== 0xff) return null;
    const kind = b[i + 1]!;
    if (kind === 0xff) {
      i += 1;
      continue;
    }
    if (kind >= 0xc0 && kind <= 0xcf && kind !== 0xc4 && kind !== 0xc8 && kind !== 0xcc) return { h: (b[i + 5]! << 8) | b[i + 6]!, w: (b[i + 7]! << 8) | b[i + 8]! };
    i += 2 + ((b[i + 2]! << 8) | b[i + 3]!);
  }
  return null;
}
/** Shaped like a printed book, and large enough to look at. */
const bookish = (b: Uint8Array): boolean => {
  const s = jpegSize(b);
  return s !== null && s.w >= 240 && s.h / s.w > 1.32 && s.h / s.w < 1.78;
};

interface Work { key?: unknown; title?: unknown; author_name?: unknown }
interface Edition { covers?: unknown; languages?: unknown; physical_format?: unknown; title?: unknown }

/** The books this one title and author could be, in the catalogue's order. */
export function workOf(docs: unknown, title: string, author: string): string | null {
  const want = plain(printed(title)), by = plain(author).split(" ").at(-1)!;
  for (const d of (Array.isArray(docs) ? docs : []) as (Work | null)[]) {
    if (typeof d?.key !== "string" || !/^\/works\/OL\d+W$/.test(d.key) || typeof d.title !== "string") continue;
    const has = plain(printed(d.title)), names = Array.isArray(d.author_name) ? plain(d.author_name.join(" ")).split(" ") : [];
    if ((has === want || has === want.replace(/^(the|a|an) /, "") || want === has.replace(/^(the|a|an) /, "")) && names.includes(by)) return d.key;
  }
  return null;
}

/** The covers of a work's English printed editions, hardcovers first. */
export function coversOf(entries: unknown): number[] {
  const found: { id: number; rank: number }[] = [];
  for (const e of (Array.isArray(entries) ? entries : []) as (Edition | null)[]) {
    const id = Array.isArray(e?.covers) ? e.covers.find((c): c is number => Number.isInteger(c) && c > 0) : undefined, format = String(e?.physical_format ?? "").toLowerCase();
    if (!e || id === undefined || /audio|cd|mp3/.test(format)) continue;
    const said = Array.isArray(e.languages) ? (e.languages as { key?: unknown }[]).map((l) => l?.key) : null;
    if (said && !said.includes("/languages/eng")) continue;
    found.push({ id, rank: (format.includes("hard") ? 0 : 1) + (said ? 0 : 2) });
  }
  return [...new Set(found.sort((a, b) => a.rank - b.rank).map((f) => f.id))].slice(0, EDITIONS_TRIED);
}

export interface JacketDeps {
  blob: BlobBackend;
  fetch: Fetch;
  now: () => number;
  pause?: (ms: number) => Promise<void>;
}

/** One book's cover: its bytes, null when there is none. Throws when the catalogue doesn't answer. */
async function find(d: JacketDeps, b: Book): Promise<{ id: number; bytes: Uint8Array } | null> {
  const get = async (url: string) => {
    await (d.pause ?? ((ms) => new Promise((r) => setTimeout(r, ms))))(PAUSE_MS);
    const res = await d.fetch(url, { headers: { "User-Agent": "Bookcase/1.0", Accept: "application/json, image/jpeg" }, signal: AbortSignal.timeout(WAIT_MS) });
    if (!res.ok && res.status !== 404) throw new Error(`catalogue ${res.status}`);
    return res.ok ? res : null;
  };
  const title = printed(b.title), author = b.authors[0]!;
  const said = (await (await get(`${HOST}/search.json?${new URLSearchParams({ title, author, limit: "5", fields: "key,title,author_name" })}`))?.json()) as { docs?: unknown } | undefined;
  const work = workOf(said?.docs, title, author);
  if (!work) return null;
  const got = (await (await get(`${HOST}${work}/editions.json?limit=80`))?.json()) as { entries?: unknown } | undefined;
  for (const id of coversOf(got?.entries)) {
    const res = await get(`${COVERS}/${id}-L.jpg?default=false`);
    const bytes = res && new Uint8Array(await res.arrayBuffer());
    if (bytes && bytes.length <= JACKET_MAX && bookish(bytes)) return { id, bytes };
  }
  return null;
}

/** One turn: the next few books with no answer yet. Returns how many were settled. */
export async function runJackets(d: JacketDeps, books: readonly Book[]): Promise<number> {
  const { of } = await readJson<Jackets>(d.blob, JACKETS_PATH, EMPTY), start = d.now(), due = new Map<string, Book>();
  for (const b of books) {
    const key = jacketKey(b), was = of[key];
    if (b.authors[0] && isJacketKey(key) && (!was || (was.id === null && start - was.at > AGAIN_MS))) due.set(key, b);
  }
  // Each turn starts at another place, so one the catalogue chokes on never holds up the rest.
  const guests = [...due].filter(([, b]) => b.guest), all = [...due].filter(([, b]) => !b.guest), from = all.length ? Math.floor(start / 300_000) % all.length : 0;
  let done = 0;
  for (const [key, b] of [...guests, ...all.slice(from), ...all.slice(0, from)].slice(0, A_TURN)) {
    if (d.now() - start > TURN_MS) break;
    let got: Awaited<ReturnType<typeof find>>;
    try {
      got = await find(d, b);
    } catch {
      // It isn't answering: the rest wait for the next turn.
      break;
    }
    if (got) await d.blob.put(pathOf(key), got.bytes, { contentType: "image/jpeg", addRandomSuffix: false, allowOverwrite: true });
    const jacket: Jacket = { id: got?.id ?? null, at: d.now() };
    await updateJson<Jackets, void>(d.blob, JACKETS_PATH, EMPTY, (cur) => ({ next: { v: 1, of: { ...cur.of, [key]: jacket } }, result: undefined }));
    done += 1;
  }
  return done;
}

/** The books with their tall cover's address, where one was found. */
export async function withJackets(blob: BlobBackend, books: readonly Book[]): Promise<Book[]> {
  const { of } = await readJson<Jackets>(blob, JACKETS_PATH, EMPTY);
  return books.map((b) => {
    const key = jacketKey(b);
    return { ...b, jacket: of[key]?.id ? `/api/haven-library?jacket=${encodeURIComponent(key)}` : null };
  });
}
export const jacketsTried = async (blob: BlobBackend, books: readonly Book[]): Promise<number> => {
  const { of } = await readJson<Jackets>(blob, JACKETS_PATH, EMPTY);
  return books.filter((b) => of[jacketKey(b)]).length;
};
export const jacketFile = async (blob: BlobBackend, key: string): Promise<ReadableStream | null> => (await blob.get(pathOf(key)))?.stream ?? null;
