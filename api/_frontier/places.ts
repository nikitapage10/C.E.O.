/**
 * Skippy's side of Frontier (#1381): his places and memories in words, and one more place looked up and saved. They are
 * items in Home's private store (../_home/route.ts), read and written here only on Skippy's own turn, which is Nikita's
 * passkey session or phone key. The lookup goes to OpenStreetMap's Nominatim with the words he said and nothing else.
 *
 * Underscore folder: never served as a function.
 */

import { pickBlob, type BlobBackend } from "../_blob.js";
import { readJson, updateJson } from "../_haven/json.js";
import { HOME_STORE } from "../_home/route.js";
import { mergeItems, readItems, type Items } from "../_home/shape.js";

const FIND = "https://nominatim.openstreetmap.org/search";
const text = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const quote = (s: string): string => `"${s.replace(/"/g, "'")}"`;

/** The day it is for him (Mountain Time, his own). */
export const dayOf = (now: number): string => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Denver", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);

export function mapText(items: Items): string {
  const of = (kind: string) => Object.entries(items).flatMap(([k, { v }]) => (v && k.startsWith(`${kind}:`) && text(v.n, 80) ? [{ id: k.slice(kind.length + 1), v }] : []));
  const places = of("place").filter((p) => p.id !== "home");
  const line = ({ v }: { v: Record<string, unknown> }) => {
    const been = Array.isArray(v.been) ? v.been.filter((x): x is string => typeof x === "string").sort() : [];
    return `- ${quote(text(v.n, 80))}: ${been.length ? `${been.length} visit${been.length === 1 ? "" : "s"}, last ${been.at(-1)}` : "not visited yet"}${text(v.t, 200) ? `; his note: ${quote(text(v.t, 200))}` : ""}`;
  };
  const kept = places.filter((p) => !p.v.s && !p.v.tr), offered = places.filter((p) => p.v.s), memories = of("memory").sort((a, b) => text(b.v.d, 10).localeCompare(text(a.v.d, 10)));
  return [
    kept.length ? `Places on his map (${kept.length}):\n${kept.slice(0, 60).map(line).join("\n")}` : "No places are saved on his map yet.",
    ...(offered.length ? [`Suggested, waiting for him to keep or dismiss: ${offered.slice(0, 12).map((p) => quote(text(p.v.n, 80))).join(", ")}.`] : []),
    ...(memories.length ? [`Memories pinned: ${memories.slice(0, 20).map((m) => `${quote(text(m.v.n, 90))} (${text(m.v.d, 10)})`).join(", ")}.`] : []),
  ].join("\n");
}

export interface Hit {
  name: string;
  line: string;
  lat: number;
  lng: number;
}
export async function lookUp(words: string, fetcher: typeof fetch = fetch): Promise<Hit | null> {
  const q = text(words, 160);
  if (!q) return null;
  try {
    const res = await fetcher(`${FIND}?${new URLSearchParams({ q, format: "jsonv2", limit: "1", "accept-language": "en" })}`, { headers: { Accept: "application/json", "User-Agent": "ceo-desk-frontier/1.0" }, signal: AbortSignal.timeout(6_000) });
    if (!res.ok) return null;
    const x = ((await res.json()) as Array<Record<string, unknown>>)[0];
    const lat = Number(x?.lat), lng = Number(x?.lon), line = text(x?.display_name, 200);
    if (!x || !line || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 85) return null;
    return { name: text(x.name, 80) || q.slice(0, 80), line, lat, lng };
  } catch {
    return null;
  }
}

/** Saves a place found by name. One already there (within about 60 m, the same name) gets the note or the visit instead. */
export async function addPlace(blob: BlobBackend, hit: Hit, more: { note?: string; been?: boolean }, now: number): Promise<"new" | "had" | null> {
  const note = text(more.note, 600), day = dayOf(now);
  return updateJson<{ items?: unknown }, "new" | "had" | null>(blob, HOME_STORE, {}, (cur) => {
    const had = readItems(cur.items, now);
    const same = Object.entries(had).find(([k, { v }]) => v && k.startsWith("place:") && text(v.n, 80).toLowerCase() === hit.name.toLowerCase() && Math.abs(Number(v.la) - hit.lat) < 0.0006 && Math.abs(Number(v.ln) - hit.lng) < 0.0008);
    const was = same?.[1].v ?? {}, been = Array.isArray(was.been) ? was.been.filter((x): x is string => typeof x === "string") : [];
    const { s: _suggested, ...own } = was;
    const v = { n: hit.name, la: +hit.lat.toFixed(6), ln: +hit.lng.toFixed(6), c: "other", ...own, ...(note && { t: [text(was.t, 600), note].filter(Boolean).join("\n") }), ...(more.been && { been: [...new Set([...been, day])].sort() }) };
    const next = mergeItems(had, { [same?.[0] ?? `place:${now.toString(36)}s`]: { v, at: Math.max(now, (same?.[1].at ?? 0) + 1) } }, now);
    return { next: next && { items: next }, result: next && (same ? "had" : "new") };
  });
}

export function frontierFor(env: Record<string, string | undefined>): { read: () => Promise<string>; add: (i: Record<string, unknown>) => Promise<{ hit: Hit; state: "new" | "had" } | "none" | null> } | null {
  const blob = pickBlob(env);
  if (!blob) return null;
  return {
    read: async () => mapText(readItems((await readJson<{ items?: unknown }>(blob, HOME_STORE, {})).items, Date.now())),
    add: async (i) => {
      const hit = await lookUp(String(i.place ?? ""));
      if (!hit) return "none";
      const state = await addPlace(blob, hit, { note: String(i.note ?? ""), been: i.been === true }, Date.now());
      return state && { hit, state };
    },
  };
}
