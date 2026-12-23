/**
 * The closet's wish list (2026-12-23): things Nikita says he wants to buy for his wardrobe, in his own words. It sits
 * beside the closet in the same private container, and is not the Kitchen's "Things to buy": a jacket he wants was
 * landing on the grocery list because Skippy had nowhere else to put it. The closet page shows it above the gaps it
 * works out itself, and Skippy reads, adds to and takes from it by voice (rooms/haven/tools.ts).
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import { randomBytes } from "node:crypto";
import type { BlobBackend } from "../_blob.js";
import { readJson, updateJson } from "./json.js";

export const WISH_PATH = "closet/wishlist.json";
export const WISH_MAX = 100;
export const WISH_TEXT_MAX = 120;
export const WISH_ID = /^[a-f0-9]{12}$/;

export interface Wish {
  id: string;
  text: string;
  /** ISO time it was added. */
  added: string;
}

const tidy = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, WISH_TEXT_MAX) : "");
const key = (s: string) => s.toLowerCase().replace(/\b(?:a|an|the|some|new|pair of)\b/g, " ").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export function cleanWishes(raw: unknown): Wish[] {
  return (Array.isArray(raw) ? raw : [])
    .filter((w): w is Wish => !!w && typeof w === "object" && typeof (w as Wish).id === "string" && WISH_ID.test((w as Wish).id) && typeof (w as Wish).text === "string" && typeof (w as Wish).added === "string")
    .map((w) => ({ id: w.id, text: tidy(w.text), added: w.added }))
    .filter((w) => w.text)
    .slice(0, WISH_MAX);
}

export const readWishes = async (blob: BlobBackend): Promise<Wish[]> => cleanWishes(await readJson<unknown>(blob, WISH_PATH, []));

/** Add wishes; one already on the list (the same words, give or take "a" and "the") is not added twice. */
export async function addWishes(blob: BlobBackend, texts: readonly string[], now: number): Promise<{ added: Wish[]; had: string[]; full: boolean }> {
  return updateJson<unknown, { added: Wish[]; had: string[]; full: boolean }>(blob, WISH_PATH, [], (cur) => {
    const list = cleanWishes(cur);
    const seen = new Set(list.map((w) => key(w.text)));
    const added: Wish[] = [];
    const had: string[] = [];
    let full = false;
    for (const t of texts.map(tidy).filter(Boolean)) {
      if (seen.has(key(t))) had.push(t);
      else if (list.length + added.length >= WISH_MAX) full = true;
      else {
        seen.add(key(t));
        added.push({ id: randomBytes(6).toString("hex"), text: t, added: new Date(now).toISOString() });
      }
    }
    return { next: added.length ? [...list, ...added] : null, result: { added, had, full } };
  });
}

/** Take a wish off, by its id or by words that name exactly one wish. Null when nothing, or more than one, matches. */
export async function removeWish(blob: BlobBackend, which: string): Promise<Wish | null> {
  return updateJson<unknown, Wish | null>(blob, WISH_PATH, [], (cur) => {
    const list = cleanWishes(cur);
    const want = key(which);
    const hits = WISH_ID.test(which) ? list.filter((w) => w.id === which) : want ? list.filter((w) => key(w.text) === want) : [];
    const loose = hits.length ? hits : want ? list.filter((w) => key(w.text).includes(want) || want.includes(key(w.text))) : [];
    if (loose.length !== 1) return { next: null, result: null };
    return { next: list.filter((w) => w.id !== loose[0]!.id), result: loose[0]! };
  });
}

/** The list in words, for Skippy. */
export const wishWords = (list: readonly Wish[]): string => (list.length ? `On the closet's wish list (${list.length}): ${list.map((w) => w.text).join("; ")}.` : "The closet's wish list is empty.");
