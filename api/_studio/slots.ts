/**
 * The Studio's backup poster: a finished post still goes out at its slot when no Claude session is awake to send it
 * (Nikita, 2026-12-23: "if usage is completely used up and we have a scheduled post"). No model is involved: a timer in
 * the Function App (azure/src/index.ts, `studio_slots`) pushes the kept files to Zernio, and a chapter to YouTube.
 *
 * Normally the chapter's own thread publishes at the slot. Each finished post is also kept here ahead of time, as a
 * slot: its caption, its files (copies in the render kit, `media/slot-…`) and its time. BACKUP_GRACE_MS after the slot,
 * a post nobody has sent goes out from here.
 *
 * Never twice. Every publish, from a thread, the Desk or this timer, first claims its slot in one ETag-checked write
 * (`guardedPublish`, `claim`), so exactly one of them wins:
 *   - the thread sent it      → the timer finds the slot taken and leaves it;
 *   - the timer sent it       → a thread that wakes up late is answered 409 `already-posted`;
 *   - the timer died part way → the next run reads the Zernio post it had made and only finishes that same post.
 * A thread's publish is matched to its slot by the slot's id when it gives one, else by the caption or the chapter
 * number in it. When the slots can't be read, nothing is published: the backup covers it a few minutes later.
 *
 * Only a finished cut goes out (Nikita, 2026-12-23: "only post it if the video was finished. And we've confirmed it is
 * finished"). A kept post starts held, and nothing here sends it until it is confirmed with Nikita's own words
 * (`setSlot`). A new video or new slides under the same slot are a new cut, so they are held again. A hold is only
 * about this backup: the chapter's own thread can still publish.
 *
 * Asked for through POST /api/studio-social with the feed key (./social.ts): `slot` keeps or replaces one, `slots` lists
 * them, `slot-state` confirms one, holds it, or marks it posted, `slot-rehearse` runs everything but the publish and
 * deletes the draft it made.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import type { BlobBackend } from "../_blob.js";
import { readJson, updateJson } from "../_haven/json.js";
import { isMediaName, mediaType } from "./kit.js";
import { cancelPost, CAPTION_MAX, isMediaUrl, makeDraft, PLATFORMS, publishDraft, SLIDES_MAX, SLIDES_MIN, zernio, type Platform, type ZernioDeps } from "./social.js";

const FILE = "studio/slots.json";
/** When the timer last ran, so a check can see that it is alive. */
const BEAT = "studio/slots-beat.json";
const KIT = "studio/kit/media/";
/** The timer's beat: every five minutes. */
export const SLOTS_SCHEDULE = "30 */5 * * * *";
/** How long after its slot a post waits for its own thread before the backup sends it. */
export const BACKUP_GRACE_MS = 20 * 60_000;
/** Past this a post is stale and is left alone. */
export const BACKUP_LATE_MS = 12 * 3_600_000;
/** A run that hasn't finished in this long died with its instance (the host stops one at 10 minutes). */
const RUN_STALE_MS = 11 * 60_000;
const TRIES_MAX = 5;
const KEEP = 120;

const SLOT_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
const ISO = /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?Z$/;

export interface SlotYoutube {
  /** The chapter's number on the Studio desk. */
  n: number;
  title: string;
  description: string;
  /** The 16:9 cover's file. */
  cover: string;
}

export interface SlotPost {
  id: string;
  /** When it should go out (ISO, UTC). */
  at: string;
  caption: string;
  platforms: Platform[];
  /** Files in the render kit's media/: one video with its 9:16 cover, or a carousel's slides in order. */
  video?: string;
  cover?: string;
  images?: string[];
  /** A chapter also goes to YouTube as a Short. */
  youtube?: SlotYoutube;
  /** Another slot that has to have gone out first (an ad runs only on a day its chapter posted). */
  after?: string;
}

/**
 * waiting: confirmed finished, not sent yet. held: not confirmed, or pulled: must not go out from here. thread: sent by its thread or the Desk. sending: the backup is
 * on it. backup: sent by the backup. failed: the backup gave up. missed: too late to send.
 */
export type SlotState = "waiting" | "held" | "thread" | "sending" | "backup" | "failed" | "missed";

export interface Slot extends SlotPost {
  state: SlotState;
  /** The Zernio post: the thread's, or the one the backup made. */
  postId?: string;
  /** When the state last changed. */
  since: number;
  /** Nikita's words that this cut is finished, and when. */
  confirmed?: string;
  tries?: number;
  error?: string;
  /** The backup's YouTube leg: still to do, done, or given up. */
  yt?: "todo" | "done" | "failed";
  ytTries?: number;
}

type Book = { slots: Slot[] };
const EMPTY: Book = { slots: [] };

const isText = (v: unknown, max: number): v is string => typeof v === "string" && v.trim().length > 0 && v.length <= max;
const isFile = (v: unknown, ext: RegExp): v is string => isMediaName(v) && ext.test(v);
const IMAGE = /\.(jpg|png)$/;

/** A slot as the thread sends it, or null when it doesn't fit exactly. */
export function readSlot(v: unknown): SlotPost | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const s = v as Record<string, unknown>;
  if (!Object.keys(s).every((k) => ["id", "at", "caption", "platforms", "video", "cover", "images", "youtube", "after"].includes(k))) return null;
  if (typeof s.id !== "string" || !SLOT_ID.test(s.id) || typeof s.at !== "string" || !ISO.test(s.at) || !Number.isFinite(Date.parse(s.at)) || !isText(s.caption, CAPTION_MAX)) return null;
  const p = s.platforms;
  if (!Array.isArray(p) || p.length === 0 || new Set(p).size !== p.length || !p.every((x) => (PLATFORMS as readonly unknown[]).includes(x))) return null;
  if (s.after !== undefined && (typeof s.after !== "string" || !SLOT_ID.test(s.after) || s.after === s.id)) return null;
  const out: SlotPost = { id: s.id, at: new Date(Date.parse(s.at)).toISOString(), caption: s.caption, platforms: p as Platform[], ...(s.after ? { after: s.after as string } : {}) };
  if (s.images !== undefined) {
    if (s.video !== undefined || s.cover !== undefined || s.youtube !== undefined) return null;
    if (!Array.isArray(s.images) || s.images.length < SLIDES_MIN || s.images.length > SLIDES_MAX || !s.images.every((x) => isFile(x, IMAGE))) return null;
    return { ...out, images: s.images as string[] };
  }
  if (!isFile(s.video, /\.mp4$/) || !isFile(s.cover, IMAGE)) return null;
  out.video = s.video;
  out.cover = s.cover;
  if (s.youtube !== undefined) {
    const y = s.youtube as Record<string, unknown> | null;
    if (!y || typeof y !== "object" || !Object.keys(y).every((k) => ["n", "title", "description", "cover"].includes(k))) return null;
    if (typeof y.n !== "number" || !Number.isInteger(y.n) || y.n < 0 || y.n > 999 || !isText(y.title, 100) || !isText(y.description, 2_200) || !isFile(y.cover, IMAGE)) return null;
    out.youtube = { n: y.n, title: y.title, description: y.description, cover: y.cover };
  }
  return out;
}

const filesOf = (s: SlotPost): string[] => [...(s.images ?? []), ...(s.video ? [s.video] : []), ...(s.cover ? [s.cover] : []), ...(s.youtube ? [s.youtube.cover] : [])];

async function readBook(blob: BlobBackend): Promise<Book> {
  const got = await readJson<Book>(blob, FILE, EMPTY);
  return { slots: Array.isArray(got?.slots) ? got.slots : [] };
}

/** One ETag-checked change to one slot; null when the slot isn't there or `fn` leaves it alone. */
const changeSlot = (blob: BlobBackend, id: string, fn: (s: Slot) => Slot | null) =>
  updateJson<Book, Slot | null>(blob, FILE, EMPTY, (cur) => {
    const old = cur.slots.find((x) => x.id === id);
    const next = old ? fn(old) : null;
    return next ? { next: { slots: cur.slots.map((x) => (x.id === id ? next : x)) }, result: next } : { next: null, result: null };
  });

export const listSlots = async (blob: BlobBackend): Promise<Slot[]> => (await readBook(blob)).slots;

/**
 * One post on the schedule as the signed-in Desk shows it (./desk.ts): what goes out, when, and whether it has. Files are
 * the Studio's own review links. `approved`: Nikita has said this cut is finished; `open`: he hasn't yet.
 */
export interface Outgoing {
  id: string;
  at: string;
  kind: "chapter" | "ad" | "carousel";
  /** The chapter's number; only a chapter has one. */
  n?: number;
  title: string;
  caption: string;
  platforms: Platform[];
  youtube: boolean;
  video?: string;
  cover?: string;
  images?: string[];
  state: "sent" | "approved" | "open" | "problem";
}

const OUT_STATE: Record<SlotState, Outgoing["state"]> = { thread: "sent", backup: "sent", sending: "approved", waiting: "approved", held: "open", failed: "problem", missed: "problem" };
const fileUrl = (name: string) => `/api/studio-kit?m=${encodeURIComponent(name)}`;

export function outgoing(s: Slot): Outgoing {
  const kind = s.images ? "carousel" : /^ep\d/.test(s.id) ? "chapter" : "ad";
  const first = s.caption.split("\n")[0]!.trim();
  return {
    id: s.id,
    at: s.at,
    kind,
    ...(kind === "chapter" && s.youtube ? { n: s.youtube.n } : {}),
    title: s.youtube?.title.replace(/\s*#\w+\s*$/, "") || first.slice(0, 160),
    caption: s.caption,
    platforms: s.platforms,
    youtube: !!s.youtube,
    ...(s.video ? { video: fileUrl(s.video) } : {}),
    ...(s.cover ? { cover: fileUrl(s.cover) } : {}),
    ...(s.images ? { images: s.images.map(fileUrl) } : {}),
    state: OUT_STATE[s.state],
  };
}

/** When the timer last ran (ISO), or null before its first run. */
export const lastBeat = async (blob: BlobBackend): Promise<string | null> => (await readJson<{ at?: string }>(blob, BEAT, {})).at ?? null;

const sameCut = (a: SlotPost, b: SlotPost) => a.video === b.video && (a.images ?? []).join() === (b.images ?? []).join();

/** Keep a post for its slot, or replace one that hasn't gone out. Held until it is confirmed; a new cut is held again. */
export async function keepSlot(blob: BlobBackend, post: SlotPost, now: number): Promise<{ ok: true; slot: Slot } | { ok: false; error: string; status: number }> {
  if (Date.parse(post.at) + BACKUP_GRACE_MS < now) return { ok: false, error: "slot-passed", status: 409 };
  for (const f of filesOf(post)) if (!(await blob.etag(KIT + f))) return { ok: false, error: `missing-file ${f}`, status: 404 };
  const kept = await updateJson<Book, Slot | null>(blob, FILE, EMPTY, (cur) => {
    const old = cur.slots.find((x) => x.id === post.id);
    if (old && !["waiting", "held", "failed", "missed"].includes(old.state)) return { next: null, result: null };
    const confirmed = old && old.state !== "held" && sameCut(old, post) ? old.confirmed : undefined;
    const slot: Slot = { ...post, state: confirmed ? "waiting" : "held", ...(confirmed ? { confirmed } : {}), since: now };
    const slots = [...cur.slots.filter((x) => x.id !== post.id), slot].sort((a, b) => a.at.localeCompare(b.at)).slice(-KEEP);
    return { next: { slots }, result: slot };
  });
  return kept ? { ok: true, slot: kept } : { ok: false, error: "already-posted", status: 409 };
}

export const SETTABLE = ["waiting", "held", "thread"] as const;
/** Confirm a slot's cut as finished ("waiting", with Nikita's words), hold it, or mark it posted by hand. One the backup is sending or has sent can't be changed. */
export async function setSlot(blob: BlobBackend, id: string, state: (typeof SETTABLE)[number], now: number, confirmed?: string): Promise<{ ok: true; slot: Slot } | { ok: false; error: string; status: number }> {
  if (state === "waiting" && !confirmed?.trim()) return { ok: false, error: "not-confirmed", status: 400 };
  const slot = await changeSlot(blob, id, (s) => {
    if (s.state === "sending" || s.state === "backup") return null;
    const { error: _error, tries: _tries, confirmed: _confirmed, postId, ...rest } = s;
    return { ...rest, ...(state !== "waiting" && postId ? { postId } : {}), ...(state === "waiting" ? { confirmed } : {}), state, since: now };
  });
  return slot ? { ok: true, slot } : { ok: false, error: "gone-or-sent", status: 409 };
}

const plain = (t: string) => t.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();
const chapterOf = (t: string) => /\bchapter (\d{1,3}) of so, they/i.exec(t.replace(/[\u2018\u2019]/g, "'"))?.[1] ?? null;

/** The slot a post belongs to: the id given, else the same caption, else the same chapter number. */
export function matchSlot(slots: readonly Slot[], id: string | undefined, caption: string): Slot | null {
  if (id) return slots.find((s) => s.id === id) ?? null;
  const want = plain(caption);
  if (!want) return null;
  const chapter = chapterOf(caption);
  return slots.find((s) => plain(s.caption) === want) ?? (chapter ? slots.find((s) => s.video && chapterOf(s.caption) === chapter) : undefined) ?? null;
}

function captionOf(data: unknown): string {
  const d = (data ?? {}) as { post?: { content?: unknown }; content?: unknown };
  const c = d.post?.content ?? d.content;
  return typeof c === "string" ? c : "";
}

type Published = Awaited<ReturnType<typeof publishDraft>>;

/** Publish a draft for a thread or the Desk, unless its slot has already gone out from here. The only way out for either. */
export async function guardedPublish(deps: ZernioDeps, blob: BlobBackend | null | undefined, id: string, at?: string, slotId?: string): Promise<Published> {
  if (!blob) return publishDraft(deps, id, at);
  let slots: Slot[];
  try {
    slots = await listSlots(blob);
  } catch {
    return { ok: false, error: "slots-down", status: 503 };
  }
  let caption = "";
  if (!slotId || !slots.some((s) => s.id === slotId)) {
    const r = slots.length ? await zernio(deps, "GET", `/posts/${encodeURIComponent(id)}`) : null;
    if (r && !r.ok) return { ok: false, error: `zernio-${r.status}`, status: 502 };
    caption = r ? captionOf(r.data) : "";
  }
  const slot = matchSlot(slots, slotId && slots.some((s) => s.id === slotId) ? slotId : undefined, caption);
  if (!slot) return publishDraft(deps, id, at);

  let before: Slot | null = null;
  let claimed: Slot | null;
  try {
    claimed = await changeSlot(blob, slot.id, (s) => {
      before = null;
      if (s.state === "sending" || s.state === "backup") return null;
      // Already out, or marked posted by hand: only that same post again (a re-time, or a retry).
      if (s.state === "thread" && s.postId !== id) return null;
      before = s;
      return { ...s, state: "thread", postId: id, since: deps.now };
    });
  } catch {
    return { ok: false, error: "slots-down", status: 503 };
  }
  if (!claimed) return { ok: false, error: "already-posted", status: 409 };
  const got = await publishDraft(deps, id, at).catch((): Published => ({ ok: false, error: "zernio-down", status: 502 }));
  // Zernio said no: the slot goes back, so the backup still covers it. With no answer it stays claimed, and the timer
  // looks at that very post before it does anything (`settleThread`).
  if (!got.ok && got.error !== "zernio-down" && before) {
    const old: Slot = before;
    await changeSlot(blob, slot.id, (s) => (s.state === "thread" && s.postId === id ? { ...old, since: deps.now } : null)).catch(() => undefined);
  }
  return got;
}

/** A cancelled post was pulled on purpose, so its slot is held: the backup must not put it back. */
export async function holdCancelled(blob: BlobBackend, postId: string, now: number): Promise<void> {
  const slot = (await listSlots(blob)).find((s) => s.postId === postId && s.state === "thread");
  if (slot) await changeSlot(blob, slot.id, (s) => (s.state === "thread" && s.postId === postId ? { ...s, state: "held", since: now } : null));
}

// ---------- the backup's own run ----------

export interface SlotsDeps {
  zernio: ZernioDeps;
  blob: BlobBackend;
  /** Sends a chapter to YouTube, once (./desk.ts): "done" when it is up, "wait" to look again, "failed" to try again. */
  youtube?: (slot: Slot & { youtube: SlotYoutube }, coverUrl: string) => Promise<"done" | "wait" | "failed">;
  now: () => number;
}

/** One kept file handed to Zernio's media store, as the threads' own uploads are. */
async function upload(deps: SlotsDeps, name: string): Promise<string> {
  const { blob, zernio: z } = deps;
  if (!blob.range) throw new Error("store can't stream");
  const file = await blob.range(KIT + name, 0);
  if (!file) throw new Error(`missing ${name}`);
  const contentType = mediaType(name);
  const r = await zernio(z, "POST", "/media/presign", { filename: name, contentType, size: file.size });
  const d = (r.ok ? r.data : null) as { uploadUrl?: unknown; publicUrl?: unknown } | null;
  if (!isMediaUrl(d?.uploadUrl) || !isMediaUrl(d?.publicUrl)) {
    await file.stream.cancel().catch(() => undefined);
    throw new Error(r.ok ? "presign shape" : `presign ${r.status}`);
  }
  const put = await (z.fetcher ?? fetch)(d.uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": contentType, "Content-Length": String(file.size) },
    body: file.stream,
    // Node streams a request body only half-duplex.
    ...({ duplex: "half" } as object),
    signal: AbortSignal.timeout(4 * 60_000),
  } as RequestInit);
  await put.body?.cancel().catch(() => undefined);
  if (!put.ok) throw new Error(`upload ${put.status}`);
  return d.publicUrl;
}

/** The slot's files uploaded and its Zernio draft made; nothing is published. */
async function draftSlot(deps: SlotsDeps, s: SlotPost): Promise<string> {
  const made = s.images
    ? await makeDraft(deps.zernio, { mode: "carousel", caption: s.caption, images: await Promise.all(s.images.map((i) => upload(deps, i))), platforms: s.platforms })
    : await makeDraft(deps.zernio, { mode: "draft", caption: s.caption, video: await upload(deps, s.video!), cover: await upload(deps, s.cover!), platforms: s.platforms });
  if (!made.ok || !made.id) throw new Error(`draft ${made.ok ? "without an id" : made.error}`);
  return made.id;
}

/** A Zernio post's status, "gone" when it isn't there, or null when Zernio didn't say. */
async function statusOf(z: ZernioDeps, id: string): Promise<string | null> {
  const r = await zernio(z, "GET", `/posts/${encodeURIComponent(id)}`);
  if (!r.ok) return r.status === 404 ? "gone" : null;
  const d = r.data as { post?: { status?: unknown }; status?: unknown } | null;
  const st = d?.post?.status ?? d?.status;
  return typeof st === "string" ? st : null;
}

/** Everything but the publish, then the draft deleted again: proof that a slot would go out (never touches its state). */
export async function rehearseSlot(deps: SlotsDeps, id: string): Promise<{ ok: boolean; detail: string }> {
  const slot = (await listSlots(deps.blob)).find((s) => s.id === id);
  if (!slot) return { ok: false, detail: "gone" };
  try {
    const post = await draftSlot(deps, slot);
    const st = await statusOf(deps.zernio, post);
    // The fallback a publish without a slot id leans on: Zernio gives the caption back, and it finds this slot.
    const got = await zernio(deps.zernio, "GET", `/posts/${encodeURIComponent(post)}`);
    const found = got.ok && matchSlot([slot], undefined, captionOf(got.data)) !== null;
    const del = await cancelPost(deps.zernio, post);
    return { ok: st === "draft" && del.ok, detail: `draft made (${st ?? "no status"}), caption ${found ? "matches" : "NOT matched"}, ${del.ok ? "deleted" : `not deleted: ${post} ${del.error}`}` };
  } catch (e) {
    return { ok: false, detail: (e instanceof Error ? e.message : "failed").slice(0, 160) };
  }
}

const SENT = (s: Slot | undefined) => s?.state === "thread" || s?.state === "backup";

/** Whether the backup should take this slot now. */
export function isDue(s: Slot, slots: readonly Slot[], now: number): "send" | "missed" | null {
  const late = now - Date.parse(s.at);
  if (s.state === "sending") return now - s.since >= RUN_STALE_MS ? "send" : null;
  if (s.state !== "waiting" || late < BACKUP_GRACE_MS) return null;
  if (late > BACKUP_LATE_MS) return "missed";
  if (s.after) {
    const first = slots.find((x) => x.id === s.after);
    // Its chapter never went out: neither does this. While the chapter may still go, wait.
    if (first && !SENT(first)) return first.state === "waiting" || first.state === "sending" ? null : "missed";
  }
  return "send";
}

/** Send one slot, or finish the post an earlier run started. */
async function send(deps: SlotsDeps, id: string): Promise<string> {
  const { blob } = deps;
  const z = { ...deps.zernio, now: deps.now() };
  const mine = await changeSlot(blob, id, (s) => {
    const stale = s.state === "sending" && deps.now() - s.since >= RUN_STALE_MS;
    if (s.state !== "waiting" && !stale) return null;
    return { ...s, state: "sending", since: deps.now(), tries: (s.tries ?? 0) + 1 };
  });
  if (!mine) return `${id} taken`;
  const back = async (error: string) => {
    // With a post already made, "sending" is kept so nothing but this run's own post can go out; `since: 0` lets the next beat at it.
    await changeSlot(blob, id, (s) => (s.state !== "sending" ? null : { ...s, state: (s.tries ?? 0) >= TRIES_MAX ? "failed" : s.postId ? "sending" : "waiting", since: s.postId && (s.tries ?? 0) < TRIES_MAX ? 0 : deps.now(), error: error.slice(0, 160) }));
    return `${id} ${error}`;
  };
  try {
    let post = mine.postId;
    let st = post ? await statusOf(z, post) : null;
    if (post && st === null) return await back("no status");
    if (!post || st === "gone") {
      post = await draftSlot({ ...deps, zernio: z }, mine);
      const id2 = post;
      // Kept before the publish, so a run that dies after it can never start over with a second post.
      if (!(await changeSlot(blob, id, (s) => (s.state === "sending" ? { ...s, postId: id2 } : null)))) return `${id} lost`;
      st = "draft";
    }
    if (st === "draft") {
      const got = await publishDraft({ ...z, now: deps.now() }, post);
      if (!got.ok) return await back(got.error);
    }
    await changeSlot(blob, id, (s) => {
      const { error: _error, ...rest } = s;
      return { ...rest, state: "backup", since: deps.now(), ...(s.youtube ? { yt: "todo" as const } : {}) };
    });
    return `${id} sent`;
  } catch (e) {
    return await back(e instanceof Error ? e.message : "failed").catch(() => `${id} failed`);
  }
}

/** A thread that claimed its slot and died before Zernio took it leaves its post a draft: publish that same one. */
async function settleThread(deps: SlotsDeps, s: Slot): Promise<string | null> {
  if (!s.postId) return null;
  const z = { ...deps.zernio, now: deps.now() };
  const st = await statusOf(z, s.postId);
  if (st !== "draft") return null;
  const got = await publishDraft(z, s.postId);
  return `${s.id} ${got.ok ? "finished for its thread" : got.error}`;
}

async function sendYoutube(deps: SlotsDeps, s: Slot & { youtube: SlotYoutube }): Promise<string> {
  let got: "done" | "wait" | "failed";
  try {
    got = await deps.youtube!(s, await upload(deps, s.youtube.cover));
  } catch {
    got = "failed";
  }
  await changeSlot(deps.blob, s.id, (x) => {
    if (x.yt !== "todo") return null;
    if (got === "done") return { ...x, yt: "done" };
    const n = (x.ytTries ?? 0) + 1;
    return { ...x, ytTries: n, yt: n >= 2 * TRIES_MAX ? "failed" : "todo" };
  });
  return `${s.id} youtube ${got}`;
}

/** The timer's beat: every slot that is due, one after another. Answers one short line for each thing done. */
export async function runSlots(deps: SlotsDeps): Promise<string[]> {
  const said: string[] = [];
  await deps.blob.put(BEAT, JSON.stringify({ at: new Date(deps.now()).toISOString() }), { contentType: "application/json", allowOverwrite: true }).catch(() => undefined);
  const slots = await listSlots(deps.blob);
  if (!slots.length || !deps.zernio.key) return said;
  const start = deps.now();
  // The host stops a run at 10 minutes; what is left waits for the next beat.
  const time = () => deps.now() - start < 4 * 60_000;
  for (const s of slots) {
    if (!time()) return said;
    const now = deps.now();
    const late = now - Date.parse(s.at);
    const due = isDue(s, slots, now);
    if (due === "missed") {
      await changeSlot(deps.blob, s.id, (x) => (x.state === "waiting" ? { ...x, state: "missed", since: now } : null));
      said.push(`${s.id} missed`);
    } else if (due === "send") {
      said.push(await send(deps, s.id));
    } else if (s.state === "thread" && late >= BACKUP_GRACE_MS && late < BACKUP_GRACE_MS + 30 * 60_000 && now - s.since > 5 * 60_000) {
      const got = await settleThread(deps, s).catch(() => null);
      if (got) said.push(got);
    }
  }
  if (deps.youtube) {
    for (const s of await listSlots(deps.blob)) {
      if (!time()) break;
      if (s.state === "backup" && s.yt === "todo" && s.youtube) said.push(await sendYoutube(deps, { ...s, youtube: s.youtube }));
    }
  }
  return said;
}
