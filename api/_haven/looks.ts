/**
 * The closet's saved outfits (#1348, 2026-12-23): sets of pieces Nikita wants to wear again, or laid out for
 * one day the night before, by the pieces' ids, beside the closet in the same private container. A piece that leaves the closet leaves its outfits too, when they're read.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import { randomBytes } from "node:crypto";
import type { BlobBackend } from "../_blob.js";
import { ITEM_ID, readLooks, type Look } from "./closetShape.js";
import { readJson, updateJson } from "./json.js";

export const LOOKS_PATH = "closet/looks.json";
export const LOOKS_MAX = 200;

const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((id) => b.includes(id));

export const savedLooks = async (blob: BlobBackend): Promise<Look[]> => readLooks(await readJson<unknown>(blob, LOOKS_PATH, []));

/** The pieces asked for, checked: two to eight different ones, or null. */
export function lookOf(v: unknown): string[] | null {
  const ids = [...new Set((Array.isArray(v) ? v : []).filter((id): id is string => typeof id === "string" && ITEM_ID.test(id)))];
  return ids.length >= 2 && ids.length <= 8 ? ids : null;
}

/**
 * Keeps an outfit, newest first; the same pieces are never kept twice. With a `day` it's laid out for that day instead,
 * one outfit a day, and days gone by are let go. Null when the list is full.
 */
export async function addLook(blob: BlobBackend, items: string[], now: number, day?: string): Promise<Look[] | null> {
  return updateJson<unknown, Look[] | null>(blob, LOOKS_PATH, [], (cur) => {
    const old = new Date(now - 3 * 86_400_000).toISOString().slice(0, 10);
    const list = readLooks(cur).filter((l) => !l.day || (l.day >= old && l.day !== day));
    if (!day && list.some((l) => !l.day && same(l.items, items))) return { next: null, result: list };
    if (list.length >= LOOKS_MAX) return { next: null, result: null };
    const next = [{ id: randomBytes(6).toString("hex"), items, added: new Date(now).toISOString(), ...(day && { day }) }, ...list];
    return { next, result: next };
  });
}

/** Lets go of the outfits laid out for days before `today`, once they're logged (./closetPlan.ts). */
export async function dropPast(blob: BlobBackend, today: string): Promise<Look[]> {
  return updateJson<unknown, Look[]>(blob, LOOKS_PATH, [], (cur) => {
    const list = readLooks(cur);
    const next = list.filter((l) => !l.day || l.day >= today);
    return { next: next.length === list.length ? null : next, result: next };
  });
}

export async function dropLook(blob: BlobBackend, id: string): Promise<Look[]> {
  return updateJson<unknown, Look[]>(blob, LOOKS_PATH, [], (cur) => {
    const list = readLooks(cur);
    const next = list.filter((l) => l.id !== id);
    return { next: next.length === list.length ? null : next, result: next };
  });
}
