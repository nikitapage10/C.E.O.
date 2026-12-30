/**
 * Skippy's side of Frontier (#1381): his places and memories in words, one more place looked up and saved, and a memory
 * he tells written in his journal. They are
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

const plain = (s: string): string => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
/** His map in words. `about` narrows it to a name, a town, a year or a month: his journal goes back years. */
export function mapText(items: Items, about = ""): string {
  const of = (kind: string) => Object.entries(items).flatMap(([k, { v }]) => (v && k.startsWith(`${kind}:`) && text(v.n, 90) ? [{ id: k.slice(kind.length + 1), v }] : []));
  const places = of("place").filter((p) => p.id !== "home"), trips = new Map(of("trip").map((t) => [t.id, t.v]));
  const asked = plain(text(about, 80)), wanted = asked.split(/[^a-z0-9-]+/).filter((w) => w.length > 1 && !/^(the|in|at|my|trip|show|concert|with|and|of)$/.test(w));
  const about_ = (...said: string[]) => {
    const all = plain(said.join(" "));
    return wanted.every((w) => all.includes(w));
  };
  const line = ({ v }: { v: Record<string, unknown> }) => {
    const been = Array.isArray(v.been) ? v.been.filter((x): x is string => typeof x === "string").sort() : [];
    return `- ${quote(text(v.n, 80))}: ${been.length ? `${been.length} visit${been.length === 1 ? "" : "s"}, last ${been.at(-1)}` : "not visited yet"}${text(v.t, 200) ? `; his note: ${quote(text(v.t, 200))}` : ""}`;
  };
  const tripOf = (v: Record<string, unknown>) => text(trips.get(text(v.tr, 48))?.n, 80);
  const day = (v: Record<string, unknown>) => `${text(v.d, 10)}${text(v.e, 10) ? ` to ${text(v.e, 10)}` : ""}`;
  const told = (v: Record<string, unknown>) => `- ${day(v)}: ${quote(text(v.n, 90))}${text(v.v, 90) && text(v.v, 90) !== text(v.n, 90) ? ` at ${quote(text(v.v, 90))}` : ""}${tripOf(v) ? `, on ${quote(tripOf(v))}` : ""}${text(v.t, 200) ? `; his words: ${quote(text(v.t, 200))}` : ""}`;
  const kept = places.filter((p) => !p.v.s && !p.v.tr && about_(text(p.v.n, 80), text(p.v.t, 600)));
  const memories = of("memory").sort((a, b) => text(b.v.d, 10).localeCompare(text(a.v.d, 10)));
  const mine = memories.filter(({ v }) => about_(day(v), text(v.n, 90), text(v.v, 90), text(v.t, 1000), tripOf(v)));
  const went = [...trips.values()].filter((v) => v.st !== "Idea" && about_(text(v.n, 80), text(v.from, 10), text(v.to, 10))).sort((a, b) => text(b.from, 10).localeCompare(text(a.from, 10)));
  if (wanted.length && !kept.length && !mine.length && !went.length) return `Nothing on his map or in his journal says ${quote(text(about, 80))}. It holds ${memories.length} moments, so it may simply not be written down.`;
  const most = wanted.length ? 60 : 20;
  return [
    kept.length ? `Places on his map (${kept.length}):\n${kept.slice(0, 60).map(line).join("\n")}` : wanted.length ? "" : "No places are saved on his map yet.",
    went.length ? `Trips (${went.length}):\n${went.slice(0, most).map((v) => `- ${text(v.from, 10)}${text(v.to, 10) && v.to !== v.from ? ` to ${text(v.to, 10)}` : ""}: ${quote(text(v.n, 80))}`).join("\n")}` : "",
    mine.length ? `Moments in his journal (${mine.length}${mine.length > most ? `, the latest ${most}` : ""}):\n${mine.slice(0, most).map(({ v }) => told(v)).join("\n")}` : "",
  ].filter(Boolean).join("\n");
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

const rad = Math.PI / 180;
const kmApart = (a: { lat: number; lng: number }, b: { lat: number; lng: number }): number => Math.hypot(a.lat - b.lat, (a.lng - b.lng) * Math.cos(a.lat * rad)) * 111.2;
const spot = (v: Record<string, unknown>) => ({ lat: Number(v.la), lng: Number(v.ln) });
const SAID = new Set("the a an at in on of with and to for my was show concert dinner lunch night day trip party festival".split(" "));
const saidIn = (s: string) => plain(s).split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !SAID.has(w));

export interface Told {
  what: string;
  day: string;
  place: string;
  words: string;
}
export interface Kept {
  state: "new" | "had";
  n: string;
  d: string;
  at?: string;
}
/** What he told Skippy, as asked for: a real day that has come, and what it was. Otherwise what to ask him. */
export function toldOf(i: Record<string, unknown>, now: number): Told | string {
  const told = { what: text(i.what, 90), day: text(i.day, 10), place: text(i.place, 160), words: typeof i.words === "string" ? i.words.trim().slice(0, 2_000) : "" };
  if (!told.what) return "It needs a few words on what happened.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(told.day) || !Number.isFinite(Date.parse(told.day)) || new Date(told.day).toISOString().slice(0, 10) !== told.day) return "Which day was it? A month and year aren't enough to put it in the journal.";
  // Where he is it can be tomorrow already.
  if (told.day > dayOf(now + 86_400_000)) return "That day hasn't come yet. Plans go in his calendar, and Frontier writes them down once they have happened.";
  return told;
}
/** The moment already in his journal that he is talking about: that day, and the same name, hall or town. */
export function momentFor(items: Items, told: Told, hit: { lat: number; lng: number } | null): string | null {
  const on = Object.entries(items).filter(([k, { v }]) => v && k.startsWith("memory:") && told.day >= text(v.d, 10) && told.day <= (text(v.e, 10) || text(v.d, 10)));
  // A stay of days is only meant when he names it: the town alone says nothing about which moment it was.
  const what = saidIn(told.what), where = saidIn(told.place);
  const like = on.map(([k, { v }]) => ({ k, one: !text(v!.e, 10), n: saidIn(`${text(v!.n, 90)} ${text(v!.v, 90)}`).filter((w) => what.includes(w) || (!text(v!.e, 10) && where.includes(w))).length, km: hit ? kmApart(spot(v!), hit) : null }));
  const best = like.filter((x) => x.n > 0 && (x.km === null || x.km < 60)).sort((a, b) => b.n - a.n || +b.one - +a.one)[0];
  return best?.k ?? like.filter((x) => x.one && x.km !== null && x.km < 0.3)[0]?.k ?? null;
}
/** Writes it down: his words on the moment already there, or a new one. Null when his store is full. */
export async function keepMemory(blob: BlobBackend, told: Told, hit: { lat: number; lng: number; name?: string } | null, now: number): Promise<Kept | "where" | null> {
  return updateJson<{ items?: unknown }, Kept | "where" | null>(blob, HOME_STORE, {}, (cur) => {
    const had = readItems(cur.items, now), key = momentFor(had, told, hit), was = key ? had[key]! : null;
    const save = (k: string, v: Record<string, unknown>, state: Kept["state"]) => {
      const next = mergeItems(had, { [k]: { v, at: Math.max(now, (had[k]?.at ?? 0) + 1) } }, now), at = text(v.v, 90);
      return { next: next && { items: next }, result: next && { state, n: text(v.n, 90), d: text(v.d, 10), ...(at && { at }) } };
    };
    if (key && was?.v) {
      const old = typeof was.v.t === "string" ? was.v.t : "", more = told.words || told.what;
      return save(key, { ...was.v, t: (old.includes(more) ? old : [old, more].filter(Boolean).join("\n")).slice(0, 3_000) }, "had");
    }
    // No place said: on a trip it was in that town, otherwise he is asked.
    const trips = Object.entries(had).filter(([k, { v }]) => v && k.startsWith("trip:") && v.st !== "Idea" && text(v.from, 10) && told.day >= text(v.from, 10) && told.day <= (text(v.to, 10) || text(v.from, 10))).map(([k]) => k.slice(5));
    const pins = Object.entries(had).flatMap(([k, { v }]) => (v && k.startsWith("place:") && trips.includes(text(v.tr, 48)) ? [{ tr: text(v.tr, 48), n: text(v.n, 80), ...spot(v) }] : []));
    const on = hit ? pins.find((p) => kmApart(p, hit) < 90) : pins[0], at = hit ?? on;
    if (!at) return { next: null, result: "where" as const };
    const name = hit ? hit.name : on?.n;
    return save(`memory:${now.toString(36)}s`, { n: told.what, d: told.day, la: +at.lat.toFixed(6), ln: +at.lng.toFixed(6), ...(told.words && told.words !== told.what && { t: told.words }), ...(name && name !== told.what && { v: name }), ...(on && { tr: on.tr }) }, "new");
  });
}

export function frontierFor(env: Record<string, string | undefined>): { read: (about?: string) => Promise<string>; remember: (i: Record<string, unknown>) => Promise<Kept | string>; add: (i: Record<string, unknown>) => Promise<{ hit: Hit; state: "new" | "had" } | "none" | null> } | null {
  const blob = pickBlob(env);
  if (!blob) return null;
  return {
    read: async (about) => mapText(readItems((await readJson<{ items?: unknown }>(blob, HOME_STORE, {})).items, Date.now()), about),
    remember: async (i) => {
      const now = Date.now(), told = toldOf(i, now);
      if (typeof told === "string") return told;
      let hit: { lat: number; lng: number; name?: string } | null = null;
      if (told.place) {
        // His own home and his saved places are never looked up outside.
        const items = readItems((await readJson<{ items?: unknown }>(blob, HOME_STORE, {})).items, now), said = plain(told.place);
        const own = /^(my |at |our )*(home|house|place|apartment)$/.test(said) ? items["place:home"]?.v : Object.entries(items).find(([k, { v }]) => v && k.startsWith("place:") && !v.tr && k !== "place:home" && plain(text(v.n, 80)) === said)?.[1].v;
        hit = own ? { ...spot(own), name: text(own.n, 80) } : momentFor(items, told, null) ? null : await lookUp(told.place);
        if (!hit && !momentFor(items, told, null)) return "That place wasn't found on the map. Ask for its town, or a place next to it.";
      }
      const kept = await keepMemory(blob, told, hit, now);
      return kept === "where" ? "Where was it? The town is enough." : (kept ?? "That wasn't saved. His journal may be full.");
    },
    add: async (i) => {
      const hit = await lookUp(String(i.place ?? ""));
      if (!hit) return "none";
      const state = await addPlace(blob, hit, { note: String(i.note ?? ""), been: i.been === true }, Date.now());
      return state && { hit, state };
    },
  };
}
