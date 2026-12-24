import { readCloset, readItem, readLooks, type ClosetItem, type DayWeather, type Look } from "../../../api/_haven/closetShape.ts";

import type { DayPlan, TripPlan } from "../../../api/_haven/closetPlan.ts";

export type { DayPlan };
export * from "../../../api/_haven/closetShape.ts";

/**
 * The Haven's closet, browser side (#1348; api/_haven/closet.ts). A passkey session reads the pieces and their pictures
 * from /api/haven-closet and adds, tags, cleans and logs through POST. Photos are shrunk on the phone (1600 px, JPEG)
 * before they go up. Outfits, packing and gaps are worked out here from the tags (closetShape.ts), so they cost nothing.
 */

const PATH = "/api/haven-closet";
const isJson = (res: Response) => (res.headers.get("content-type") ?? "").includes("json");

export interface ClosetView {
  items: ClosetItem[];
  /** The wish list (api/_haven/wishlist.ts): what he has said he wants to buy. */
  wishes: Wish[];
  /** Outfits he saved (api/_haven/looks.ts). */
  looks: Look[];
  ready: boolean;
  budget: { usd: number; capUsd: number; reached: boolean } | null;
}

export interface Wish {
  id: string;
  text: string;
}

const readWishes = (raw: unknown): Wish[] =>
  (Array.isArray(raw) ? raw : []).filter((w): w is Wish => !!w && typeof w === "object" && typeof (w as Wish).id === "string" && typeof (w as Wish).text === "string").map((w) => ({ id: w.id, text: w.text }));

export type ClosetLoad = { state: "idle" } | { state: "ready"; view: ClosetView } | { state: "out" } | { state: "off" } | { state: "failed" };

export async function loadCloset(f: typeof fetch = fetch): Promise<ClosetLoad> {
  try {
    const res = await f(`${PATH}?view=closet`, { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } });
    if (res.status === 401) return { state: "out" };
    if (res.status === 404 || res.status === 405 || !isJson(res)) return { state: "off" };
    if (!res.ok) return { state: "failed" };
    const got = (await res.json().catch(() => null)) as { items?: unknown; wishes?: unknown; looks?: unknown; ready?: unknown; budget?: ClosetView["budget"] } | null;
    if (!got) return { state: "failed" };
    return { state: "ready", view: { items: readCloset({ items: got.items }).items, wishes: readWishes(got.wishes), looks: readLooks(got.looks), ready: got.ready === true, budget: got.budget ?? null } };
  } catch {
    return { state: "failed" };
  }
}

type Sent = { ok: true; item: ClosetItem | null } | { ok: false; error: string };

async function send(body: unknown, f: typeof fetch = fetch): Promise<Sent> {
  try {
    const res = await f(PATH, { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body) });
    const got = (isJson(res) ? await res.json().catch(() => ({})) : {}) as { item?: unknown; error?: unknown };
    if (!res.ok) return { ok: false, error: typeof got.error === "string" ? got.error : res.status === 401 ? "out" : "failed" };
    return { ok: true, item: got.item ? readItem(got.item) : null };
  } catch {
    return { ok: false, error: "failed" };
  }
}

/** Change one of the lists kept beside the closet; the list as it now stands, or null when it didn't go through. */
async function sendList<T>(body: unknown, read: (got: { wishes?: unknown; looks?: unknown }) => T, f: typeof fetch = fetch): Promise<T | null> {
  try {
    const res = await f(PATH, { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body) });
    if (!res.ok || !isJson(res)) return null;
    const got = (await res.json().catch(() => null)) as { wishes?: unknown; looks?: unknown } | null;
    return got ? read(got) : null;
  } catch {
    return null;
  }
}
const sendWish = (body: unknown) => sendList(body, (got) => readWishes(got.wishes));
export const addWish = (text: string) => sendWish({ action: "wish", text });
export const dropWish = (id: string) => sendWish({ action: "unwish", id });
const sendLook = (body: unknown) => sendList(body, (got) => readLooks(got.looks));
/** Kept to wear again, or with a day, laid out for it. */
export const saveLook = (items: string[], day?: string) => sendLook({ action: "look", items, ...(day && { day }) });
export const dropLook = (id: string) => sendLook({ action: "unlook", id });

export const editItem = (id: string, patch: Partial<Pick<ClosetItem, "name" | "category" | "colors" | "warmth" | "formality" | "seasons" | "wash">>) => send({ action: "edit", id, patch });
export const recleanItem = (id: string) => send({ action: "clean", id });
export const woreItem = (id: string, day: string, undo = false) => send({ action: "wore", id, day, undo });
export const removeItem = (id: string) => send({ action: "remove", id });
/** `id` names the piece before it goes up, so trying again can't add it twice. */
export const uploadPhoto = (image: string, id: string) => send({ action: "upload", image, id });

/** A piece's picture: the flat-lay (or its photo until there is one), or the photo itself. */
export const imageUrl = (item: Pick<ClosetItem, "id" | "updated">, v: "clean" | "photo" = "clean") => `${PATH}?img=${item.id}${v === "photo" ? "&v=photo" : ""}&t=${encodeURIComponent(item.updated)}`;

/** Nikita's day, YYYY-MM-DD, on this device's clock. */
export function dayOf(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export interface HomeWeather extends DayWeather {
  place: string;
  sky: string;
}

export async function loadWeather(tomorrow = false, f: typeof fetch = fetch): Promise<HomeWeather | null> {
  try {
    const res = await f(`${PATH}?view=weather${tomorrow ? "&day=tomorrow" : ""}`, { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } });
    if (!res.ok || !isJson(res)) return null;
    const got = (await res.json().catch(() => null)) as { weather?: HomeWeather | null } | null;
    const w = got?.weather;
    return w && typeof w.high === "number" && typeof w.low === "number" ? w : null;
  } catch {
    return null;
  }
}

/** What his calendar says about dressing (api/_haven/closetPlan.ts). */
export interface Plan {
  today: DayPlan | null;
  tomorrow: DayPlan | null;
  trip: TripPlan | null;
}

/** Null when the calendar has nothing to say or doesn't answer in good time. */
export async function loadPlan(f: typeof fetch = fetch): Promise<Plan | null> {
  try {
    const res = await f(`${PATH}?view=plan`, { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" }, signal: AbortSignal.timeout(5000) });
    if (!res.ok || !isJson(res)) return null;
    const got = (await res.json().catch(() => null)) as { plan?: Plan } | null;
    return got?.plan ?? null;
  } catch {
    return null;
  }
}

/** The event behind an outfit, in a line: "Dinner with Sam, 7:00 PM". */
export function planLine(p: DayPlan): string {
  if (!p.at) return p.what;
  const [h = 0, m = 0] = p.at.split(":").map(Number);
  return `${p.what}, ${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

export interface TripWeather {
  place: string;
  high: number;
  low: number;
  rain: number;
  days: number;
}

export async function loadTrip(place: string, from: string, to: string, f: typeof fetch = fetch): Promise<TripWeather | null> {
  try {
    const res = await f(`${PATH}?${new URLSearchParams({ view: "weather", place, from, to })}`, { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } });
    if (!res.ok || !isJson(res)) return null;
    const got = (await res.json().catch(() => null)) as { trip?: TripWeather | null } | null;
    return got?.trip ?? null;
  } catch {
    return null;
  }
}

/** The longest side a photo goes up at. */
export const UPLOAD_SIDE = 1600;

/** A photo from the phone, shrunk to UPLOAD_SIDE and turned into a JPEG data URL (iPhone HEIC included, where the browser reads it). */
export async function shrinkPhoto(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file).catch(async () => {
    // Older Safari: through an <img>.
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } finally {
      URL.revokeObjectURL(url);
    }
  });
  const w0 = "naturalWidth" in bitmap ? bitmap.naturalWidth : bitmap.width;
  const h0 = "naturalHeight" in bitmap ? bitmap.naturalHeight : bitmap.height;
  const k = Math.min(1, UPLOAD_SIDE / Math.max(w0, h0));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w0 * k));
  canvas.height = Math.max(1, Math.round(h0 * k));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  if ("close" in bitmap) bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.86);
}

/** A colour word as a swatch colour (best effort; unknown words get a neutral grey). */
export function swatch(c: string): string {
  const s = c.toLowerCase();
  const table: Array<[RegExp, string]> = [
    [/black/, "#1b1b1d"],
    [/charcoal/, "#3a3b3f"],
    [/grey|gray|heather|silver/, "#9a9a9e"],
    [/white|ivory|off-white/, "#f3f1ec"],
    [/cream|oatmeal|sand/, "#e9dfc9"],
    [/beige|stone|taupe/, "#cdbfa8"],
    [/tan|khaki|camel/, "#b89a6c"],
    [/brown|chocolate/, "#6b4a33"],
    [/navy/, "#1f2a48"],
    [/denim|indigo/, "#3d5a85"],
    [/olive/, "#6b6b3a"],
    [/burgundy|maroon|wine/, "#6e1f2e"],
    [/red|crimson/, "#b8322f"],
    [/rust|terracotta/, "#a4522f"],
    [/pink|rose|blush/, "#e3a2ad"],
    [/orange|coral|peach/, "#e2804a"],
    [/yellow|mustard|gold/, "#d8b13f"],
    [/green|sage|mint|forest|emerald/, "#4f7d58"],
    [/teal|turquoise|aqua/, "#2f8a8a"],
    [/blue|cobalt|sky/, "#3667b8"],
    [/purple|violet|lavender|lilac|plum/, "#7b5aa6"],
  ];
  return table.find(([re]) => re.test(s))?.[1] ?? "#8f8b85";
}
