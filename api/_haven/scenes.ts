/**
 * The scene that comes out of each book on the Haven's bookcase (#1393): one a series, or one for a book on its own. What a scene is made
 * of is written by a thread and kept in the private store, never in this public repository, because the set of them would be a list
 * of his books. The page asks for one only when its book is opened, so nothing else waits for them.
 *
 *   haven/scenes/index.json    which scene a series or a title opens into
 *   haven/scenes/<key>.json    one scene, as rooms/haven/web/books/scene.ts reads it
 *   haven/scenes/sets.json     which books stand together on the shelf, each set's colour and mark, and which are his favorites
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import type { BlobBackend } from "../_blob.js";
import { readJson, updateJson } from "./json.js";
import type { Book, BookSet } from "./libraryShape.js";

const INDEX = "haven/scenes/index.json";
export const SCENE_MAX = 90_000;
const NAMES_MAX = 2_000;
/** Plain names to scene keys: a series, or a title. */
export interface SceneIndex {
  v: 1;
  of: Record<string, string>;
  /** When each was last written, so the browser takes a new one. */
  at: Record<string, number>;
}
const NONE: SceneIndex = { v: 1, of: {}, at: {} };

export const isSceneKey = (v: unknown): v is string => typeof v === "string" && /^[a-z0-9-]{2,60}$/.test(v);
/** A name as the index knows it: no case, no marks, no "[Dramatized]", no "the" in front. */
export const plainName = (s: string): string => s.toLowerCase().replace(/[[(][^\])]*[\])]/g, " ").replace(/[^a-z0-9]+/g, " ").trim().replace(/^(the|a|an) /, "");
const pathOf = (key: string) => `haven/scenes/${key}.json`;

const readIndex = async (blob: BlobBackend): Promise<SceneIndex> => {
  const got = await readJson<SceneIndex>(blob, INDEX, NONE);
  return got.v === 1 && got.of ? got : NONE;
};
/** A title of its own wins over its series. */
export function sceneOf(ix: SceneIndex, b: Pick<Book, "title" | "series">): string | null {
  const key = ix.of[plainName(b.title)] ?? (b.series ? ix.of[plainName(b.series.name)] : undefined);
  return key ? `${key}.${ix.at[key] ?? 0}` : null;
}
export async function withScenes(blob: BlobBackend, books: Book[]): Promise<Book[]> {
  const [ix, sets] = await Promise.all([readIndex(blob), readJson<SetFile>(blob, SETS, { v: 1, sets: [] })]), by = new Map<string, BookSet>();
  for (const { of, ...set } of sets.sets ?? []) for (const n of of) by.set(n, set);
  return books.map((b) => {
    const scene = sceneOf(ix, b), set = (b.series && by.get(plainName(b.series.name))) ?? by.get(plainName(b.title));
    return scene || set ? { ...b, ...(scene && { scene }), ...(set && { set }) } : b;
  });
}
const SETS = "haven/scenes/sets.json", SETS_MAX = 200;
type SetFile = { v: 1; sets: (BookSet & { of: string[] })[] };
/** What stands together, all of it at once. Answers how many sets were kept. */
export async function keepSets(blob: BlobBackend, list: readonly unknown[]): Promise<number> {
  const sets: SetFile["sets"] = [];
  for (const raw of list.slice(0, SETS_MAX)) {
    const r = raw as Record<string, unknown> | null;
    if (typeof r?.name !== "string" || !r.name.trim() || typeof r.tint !== "string" || !/^#[0-9a-f]{6}$/i.test(r.tint) || !Array.isArray(r.of)) continue;
    const of = r.of.filter((n): n is string => typeof n === "string").map(plainName).filter(Boolean);
    if (of.length) sets.push({ name: r.name.trim().slice(0, 80), tint: r.tint, of, ...(typeof r.mark === "string" && /^[\dMmLlHhVvCcSsQqTtAaZz\s,.+-]{1,1200}$/.test(r.mark) && { mark: r.mark }), ...(Number.isInteger(r.loved) && (r.loved as number) > 0 && { loved: r.loved as number }) });
  }
  await updateJson<SetFile, void>(blob, SETS, { v: 1, sets: [] }, () => ({ next: { v: 1, sets }, result: undefined }));
  return sets.length;
}
export async function sceneFile(blob: BlobBackend, asked: string): Promise<string | null> {
  const key = asked.split(".")[0];
  if (!isSceneKey(key)) return null;
  const got = await blob.get(pathOf(key));
  return got ? await new Response(got.stream).text() : null;
}

/** Scenes to keep, each with the names that open into it. Anything misshapen is passed over; answers how many were kept. */
export async function keepScenes(blob: BlobBackend, list: readonly unknown[], now: number): Promise<number> {
  const good: { key: string; names: string[] }[] = [];
  for (const raw of list) {
    const r = raw as { key?: unknown; names?: unknown; scene?: unknown } | null;
    if (!r || !isSceneKey(r.key) || !Array.isArray(r.names) || !r.scene || typeof r.scene !== "object") continue;
    const body = JSON.stringify(r.scene);
    if (body.length > SCENE_MAX) continue;
    await blob.put(pathOf(r.key), body, { contentType: "application/json", addRandomSuffix: false, allowOverwrite: true });
    good.push({ key: r.key, names: r.names.filter((n): n is string => typeof n === "string").map(plainName).filter(Boolean) });
  }
  if (good.length) await updateJson<SceneIndex, void>(blob, INDEX, NONE, (cur) => {
    const keys = new Set(good.map((g) => g.key)), of = Object.fromEntries(Object.entries(cur.of ?? {}).filter(([, k]) => !keys.has(k))), at = { ...cur.at };
    for (const g of good) { at[g.key] = now; for (const n of g.names) of[n] = g.key; }
    return { next: { v: 1, of: Object.fromEntries(Object.entries(of).slice(-NAMES_MAX)), at }, result: undefined };
  });
  return good.length;
}
