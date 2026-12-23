/**
 * Monkey Bars, the workout app at /train (#1379): what it keeps, the workout two phones share, and the guest's link.
 *
 *   /api/haven-train    Nikita's side, a Desk passkey session only.
 *     GET                              his own app state, the old Gym's plan and log, his guests (with their links) and the shared workout
 *     GET ?since=<n>                   the shared workout, only if it changed since version n
 *     GET ?file=<name>&v=<hash>        one figure file
 *     POST { action: "save", patch }   keep some of the app's state (null takes a key away)
 *     POST { action: "guest-add", name } | { action: "guest-renew" | "guest-off" | "guest-remove", id }
 *     POST { action: "start", name, steps, rude }   start a shared workout
 *     POST { action: "steps", steps }  swap moves in it, from the set he is on
 *     POST { action: "tap", tap } | { action: "end" }
 *     PUT  { file: { name, v, data } } | { seed: { trainer, guests } }   the feed key alone (api/_site/roomkeys.ts):
 *                                      loads a figure file, or first settings only where there are none. Reads nothing.
 *
 *   /api/train-guest    a guest's side: their link's token in `x-train-guest` (trainLinks.ts), nothing else.
 *     GET, GET ?since=<n>              the shared workout while one is on: moves, sets, the timer. Never his state, his
 *                                      weights, his log, a name or another guest
 *     GET ?file=<name>&v=<hash>        one of the figure files a guest's page draws
 *     POST { tap }                     pause, go on, more rest, skip, or the finger
 *
 * The figures' files live in the private store (`haven/bars/files/`), not in the public repo. They are data the page
 * parses, never code it runs, so a key that can load one can't put a script on the site.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import { createHash, randomBytes } from "node:crypto";
import { pickBlob, type BlobBackend } from "../_blob.js";
import { requireSession, withCookie, type DeskDeps } from "../_desk/session.js";
import { pickAuthStore } from "../_desk/store.js";
import { roomKeyOf } from "../_site/roomkeys.js";
import { gymForBars, KEEP_PATH } from "./gym.js";
import { readJson, updateJson } from "./json.js";
import { GUEST_HEADER, GUEST_ID, guestOf, signGuest } from "./trainLinks.js";
import { GUEST_TAPS, readName, readSteps, seek, START, tap, TAPS, type TrainRun, type TrainTap } from "./trainRoom.js";

export { KEEP_PATH };

type Env = Record<string, string | undefined>;

export const GUESTS_PATH = "haven/bars/guests.json";
export const ROOM_PATH = "haven/bars/room.json";
const filePath = (name: string, v: string) => `haven/bars/files/${name}.${v}`;

/** A guest's link works this long from when it was made or renewed. */
export const LINK_DAYS = 30;
const DAY = 86_400_000;
const GUESTS_MAX = 12;
/** A shared workout is over after this long, whatever it says, and after this long with nothing happening. */
const ROOM_MAX = 4 * 3_600_000;
const ROOM_IDLE = 2 * 3_600_000;
/** How often a guest's visit is written down. */
const SEEN_EVERY = 20_000;
const KEEP_MAX = 72 * 1024;
const BODY_MAX = 96 * 1024;
/** One figure file, in base64. */
const FILE_MAX = 3 * 1024 * 1024;

/** The files a guest's page draws with (the two monkeys), and the ones only his does. */
const GUEST_FILES: readonly string[] = ["bongo", "bongo-head", "bongo-hair", "bongo-scalp", "bongo-paint", "bongo-bumps", "bonga-shape", "bonga-scalp"];
const FILES: readonly string[] = [...GUEST_FILES, "body", "pics-bongo", "pics-human"];
const PICTURES: readonly string[] = ["bongo-paint", "bongo-bumps"];
const VERSION = /^[0-9a-f]{12}$/;

interface Guest {
  id: string;
  name: string;
  /** When the link stops (ms, whole seconds). */
  ends: number;
  off: boolean;
}
interface GuestsFile {
  guests: Guest[];
}
interface Room extends TrainRun {
  v: number;
  name: string;
  started: number;
  ended: boolean;
  /** When each guest's page last asked. */
  here: Record<string, number>;
}
interface RoomFile {
  v: number;
  room: Room | null;
}

export interface TrainDeps {
  desk: DeskDeps;
  blob: BlobBackend | null;
  random: () => number;
}

export const liveDeps = (env: Env = process.env): TrainDeps => ({
  desk: { deskKey: env.FOUNDRY_DESK_KEY ?? "", store: pickAuthStore(env), now: Date.now() },
  blob: pickBlob(env),
  random: Math.random,
});

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store" } });
const bad = () => json({ error: "bad-request" }, 400);

async function bodyOf(request: Request, max: number): Promise<Record<string, unknown> | Response> {
  if (!(request.headers.get("content-type") ?? "").startsWith("application/json")) return json({ error: "bad-request" }, 415);
  if (Number(request.headers.get("content-length") ?? 0) > max) return json({ error: "too-big" }, 413);
  const raw = await request.text().catch(() => "");
  if (raw.length > max) return json({ error: "too-big" }, 413);
  try {
    const got: unknown = JSON.parse(raw);
    if (got && typeof got === "object" && !Array.isArray(got)) return got as Record<string, unknown>;
  } catch {
    // Not JSON: refused below.
  }
  return bad();
}

/* ── What is kept ── */

const readKeep = (blob: BlobBackend) => readJson<Record<string, unknown>>(blob, KEEP_PATH, {});
const readGuests = async (blob: BlobBackend): Promise<Guest[]> => (await readJson<GuestsFile>(blob, GUESTS_PATH, { guests: [] })).guests ?? [];
const readRoom = (blob: BlobBackend) => readJson<RoomFile>(blob, ROOM_PATH, { v: 0, room: null });

const over = (r: Room, now: number) => r.ended || now - r.started > ROOM_MAX || now - r.at > ROOM_IDLE || seek(r.steps, r.pos, (now - r.at) / 1000).done;

/** The shared workout as a phone gets it. `null` when none is on. */
function roomView(f: RoomFile, now: number) {
  const r = f.room;
  if (!r || over(r, now)) return null;
  return { name: r.name, steps: r.steps, pos: r.pos, at: r.at, joke: r.joke, rude: r.rude };
}

function sinceView(f: RoomFile, since: string | null, now: number) {
  const live = roomView(f, now);
  // A workout that ran out has no new version, so "over" is always said outright.
  if (live && since !== null && Number(since) === f.v) return { now, v: f.v, same: true };
  // Ran to its end, rather than called off: the phones show "Good work" and his keeps the workout.
  const done = !live && !!f.room && seek(f.room.steps, f.room.pos, (now - f.room.at) / 1000).done;
  return done ? { now, v: f.v, live, done } : { now, v: f.v, live };
}

/** Which guests' pages asked in the last half minute. */
const hereNow = (f: RoomFile, now: number) => (f.room ? Object.entries(f.room.here).filter(([, at]) => now - at < SEEN_EVERY * 2).map(([id]) => id) : []);

const guestView = (g: Guest, deskKey: string, now: number) => ({ id: g.id, name: g.name, ends: g.ends, on: !g.off && g.ends > now, link: !g.off && g.ends > now ? signGuest(deskKey, g.id, g.ends) : null });
const newEnd = (now: number) => Math.floor((now + LINK_DAYS * DAY) / 1000) * 1000;

async function changeGuests(blob: BlobBackend, change: (g: Guest[]) => Guest[] | null): Promise<Guest[] | null> {
  return updateJson<GuestsFile, Guest[] | null>(blob, GUESTS_PATH, { guests: [] }, (cur) => {
    const next = change(cur.guests ?? []);
    return next ? { next: { guests: next }, result: next } : { next: null, result: null };
  });
}

/** One tap on the shared workout, by either phone. */
async function doTap(blob: BlobBackend, what: TrainTap, who: "bongo" | "bonga", now: number, rnd: number) {
  return updateJson<RoomFile, RoomFile | null>(blob, ROOM_PATH, { v: 0, room: null }, (f) => {
    if (!f.room || over(f.room, now)) return { next: null, result: null };
    const run = tap(f.room, what, who, now, rnd);
    if (!run) return { next: null, result: f };
    const next: RoomFile = { v: f.v + 1, room: { ...f.room, ...run, v: f.v + 1 } };
    return { next, result: next };
  });
}

async function fileAnswer(blob: BlobBackend, url: URL, allowed: readonly string[]): Promise<Response> {
  const name = url.searchParams.get("file") ?? "";
  const v = url.searchParams.get("v") ?? "";
  if (!allowed.includes(name) || !VERSION.test(v)) return json({ error: "not-found" }, 404);
  const found = await blob.get(filePath(name, v));
  if (!found) return json({ error: "not-found" }, 404);
  return new Response(found.stream, {
    status: 200,
    // The name carries the content's hash, so a phone keeps each file for good and downloads it once.
    headers: { "Content-Type": PICTURES.includes(name) ? "image/jpeg" : "application/octet-stream", "Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" },
  });
}

/* ── Nikita's side ── */

export async function trainGet(request: Request, deps: TrainDeps): Promise<Response> {
  const signed = await requireSession(request, deps.desk);
  if (!signed.ok) return signed.response;
  if (!deps.blob) return withCookie(json({ error: "not-set-up" }, 503), signed);
  const { now, deskKey } = deps.desk;
  const url = new URL(request.url);
  if (url.searchParams.has("file")) return withCookie(await fileAnswer(deps.blob, url, FILES), signed);
  if (url.searchParams.has("since")) {
    const f = await readRoom(deps.blob);
    return withCookie(json({ ...sinceView(f, url.searchParams.get("since"), now), here: hereNow(f, now) }), signed);
  }
  const [keep, guests, f, gym] = await Promise.all([readKeep(deps.blob), readGuests(deps.blob), readRoom(deps.blob), gymForBars(deps.blob).catch(() => null)]);
  return withCookie(json({ now, keep, gym, guests: guests.map((g) => guestView(g, deskKey, now)), v: f.v, live: roomView(f, now), here: hereNow(f, now) }), signed);
}

const KEEP_KEY = /^[a-z][A-Za-z0-9.]{0,23}$/;

export async function trainPost(request: Request, deps: TrainDeps): Promise<Response> {
  const signed = await requireSession(request, deps.desk);
  if (!signed.ok) return signed.response;
  const reply = (body: unknown, status = 200) => withCookie(json(body, status), signed);
  if (!deps.blob) return reply({ error: "not-set-up" }, 503);
  const body = await bodyOf(request, BODY_MAX);
  if (body instanceof Response) return withCookie(body, signed);
  const { now, deskKey } = deps.desk;
  const blob = deps.blob;
  const guestsReply = (g: Guest[] | null, status = 404) => (g ? reply({ guests: g.map((x) => guestView(x, deskKey, now)) }) : reply({ error: "not-found" }, status));

  if (body.action === "save") {
    const patch = body.patch;
    if (!patch || typeof patch !== "object" || Array.isArray(patch)) return reply({ error: "bad-request" }, 400);
    const entries = Object.entries(patch);
    if (!entries.length || entries.some(([k]) => !KEEP_KEY.test(k))) return reply({ error: "bad-request" }, 400);
    const ok = await updateJson<Record<string, unknown>, boolean>(blob, KEEP_PATH, {}, (cur) => {
      const next = Object.fromEntries([...Object.entries(cur).filter(([k]) => !entries.some(([p]) => p === k)), ...entries.filter(([, v]) => v !== null)]);
      return JSON.stringify(next).length > KEEP_MAX ? { next: null, result: false } : { next, result: true };
    });
    return ok ? reply({ ok: true }) : reply({ error: "too-big" }, 413);
  }

  if (body.action === "guest-add") {
    const name = readName(body.name);
    if (!name) return reply({ error: "bad-name" }, 400);
    return guestsReply(await changeGuests(blob, (g) => (g.length >= GUESTS_MAX ? null : [...g, { id: randomBytes(12).toString("base64url"), name, ends: newEnd(now), off: false }])), 409);
  }
  if (body.action === "guest-renew" || body.action === "guest-off" || body.action === "guest-remove") {
    const id = typeof body.id === "string" && GUEST_ID.test(body.id) ? body.id : null;
    if (!id) return reply({ error: "bad-request" }, 400);
    const { action } = body;
    return guestsReply(
      await changeGuests(blob, (g) => {
        if (!g.some((x) => x.id === id)) return null;
        if (action === "guest-remove") return g.filter((x) => x.id !== id);
        // A link that was off comes back as a new one: its end moves, so the old link never opens again.
        return g.map((x) => (x.id === id ? (action === "guest-off" ? { ...x, off: true } : { ...x, off: false, ends: Math.max(newEnd(now), x.ends + 1000) }) : x));
      }),
    );
  }

  const roomReply = (f: RoomFile | null) => (f ? reply(sinceView(f, null, now)) : reply({ error: "no-workout" }, 409));
  if (body.action === "start") {
    const name = readName(body.name);
    const steps = readSteps(body.steps);
    if (!name || !steps) return reply({ error: "bad-request" }, 400);
    return roomReply(
      await updateJson<RoomFile, RoomFile>(blob, ROOM_PATH, { v: 0, room: null }, (f) => {
        const v = f.v + 1;
        const room: Room = { v, name, steps, pos: { ...START }, at: now, joke: { n: 0, bongo: null, bonga: null, say: "" }, rude: body.rude !== false, skips: 0, lazy: 0, lazyAt: -1, started: now, ended: false, here: f.room?.here ?? {} };
        return { next: { v, room }, result: { v, room } };
      }),
    );
  }
  if (body.action === "steps") {
    const steps = readSteps(body.steps);
    if (!steps) return reply({ error: "bad-request" }, 400);
    return roomReply(
      await updateJson<RoomFile, RoomFile | null>(blob, ROOM_PATH, { v: 0, room: null }, (f) => {
        if (!f.room || over(f.room, now) || steps.length !== f.room.steps.length) return { next: null, result: null };
        const pos = seek(f.room.steps, f.room.pos, (now - f.room.at) / 1000);
        const v = f.v + 1;
        const room: Room = { ...f.room, v, steps, pos: { ...pos, t: 0 }, at: now };
        return { next: { v, room }, result: { v, room } };
      }),
    );
  }
  if (body.action === "tap") {
    if (!TAPS.includes(body.tap as TrainTap)) return reply({ error: "bad-request" }, 400);
    return roomReply(await doTap(blob, body.tap as TrainTap, "bongo", now, deps.random()));
  }
  if (body.action === "end") {
    const f = await updateJson<RoomFile, RoomFile>(blob, ROOM_PATH, { v: 0, room: null }, (cur) => {
      if (!cur.room || cur.room.ended) return { next: null, result: cur };
      const next: RoomFile = { v: cur.v + 1, room: { ...cur.room, v: cur.v + 1, ended: true } };
      return { next, result: next };
    });
    return reply({ now, v: f.v, live: null });
  }
  return reply({ error: "bad-request" }, 400);
}

/** The feed key alone: figure files, and first settings where there are none. It hands nothing back. */
export async function trainPut(request: Request, deps: TrainDeps, env: Env = process.env): Promise<Response> {
  if (roomKeyOf(request, env) !== "feed") return json({ error: "unauthorized" }, 401);
  if (new URL(request.url).search !== "") return bad();
  if (!deps.blob) return json({ error: "not-set-up" }, 503);
  const body = await bodyOf(request, FILE_MAX);
  if (body instanceof Response) return body;
  if (Object.keys(body).length !== 1) return bad();
  if (body.file && typeof body.file === "object") {
    const { name, v, data } = body.file as Record<string, unknown>;
    if (typeof name !== "string" || !FILES.includes(name) || typeof v !== "string" || !VERSION.test(v) || typeof data !== "string") return bad();
    const bytes = Buffer.from(data, "base64");
    if (createHash("sha256").update(bytes).digest("hex").slice(0, 12) !== v) return bad();
    const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
    const gzip = bytes[0] === 0x1f && bytes[1] === 0x8b;
    if (PICTURES.includes(name) ? !jpeg : !gzip) return bad();
    await deps.blob.put(filePath(name, v), bytes, { contentType: PICTURES.includes(name) ? "image/jpeg" : "application/octet-stream", addRandomSuffix: false, allowOverwrite: true });
    return json({ ok: true, bytes: bytes.length });
  }
  if (body.seed && typeof body.seed === "object") {
    const { trainer, guests } = body.seed as Record<string, unknown>;
    let set = 0;
    if (trainer !== undefined) {
      const t = readTrainer(trainer);
      if (!t) return bad();
      set += await updateJson<Record<string, unknown>, number>(deps.blob, KEEP_PATH, {}, (cur) => (cur.trainer === undefined ? { next: { ...cur, trainer: t }, result: 1 } : { next: null, result: 0 }));
    }
    if (guests !== undefined) {
      const names = Array.isArray(guests) && guests.length <= GUESTS_MAX ? guests.map(readName) : [null];
      if (names.some((n) => n === null)) return bad();
      const got = await changeGuests(deps.blob, (g) => (g.length ? null : (names as string[]).map((name) => ({ id: randomBytes(12).toString("base64url"), name, ends: newEnd(deps.desk.now), off: true }))));
      set += got ? got.length : 0;
    }
    return json({ ok: true, set });
  }
  return bad();
}

/** The trainer's days: a name, and a time for each weekday (0 is Sunday). */
export function readTrainer(v: unknown): { name: string; days: Record<string, string> } | null {
  if (!v || typeof v !== "object") return null;
  const { name, days } = v as { name?: unknown; days?: unknown };
  const n = readName(name);
  if (!n || !days || typeof days !== "object") return null;
  const list = Object.entries(days);
  if (!list.length || list.some(([d, t]) => !/^[0-6]$/.test(d) || typeof t !== "string" || !/^\d{1,2}:\d{2}$/.test(t))) return null;
  return { name: n, days: Object.fromEntries(list) as Record<string, string> };
}

/* ── A guest's side ── */

/** Taps a minute from one link, on one instance: far past what a workout needs. */
const TAPS_A_MINUTE = 40;
const recent = new Map<string, number[]>();
function tooFast(id: string, now: number): boolean {
  const list = (recent.get(id) ?? []).filter((t) => now - t < 60_000);
  list.push(now);
  recent.set(id, list);
  if (recent.size > 100) for (const [k, l] of recent) if (now - (l.at(-1) ?? 0) > 60_000) recent.delete(k);
  return list.length > TAPS_A_MINUTE;
}

/** The guest a request's link names, still on the list, or the refusal. */
async function guestIn(request: Request, deps: TrainDeps): Promise<{ guest: Guest; blob: BlobBackend } | Response> {
  const token = guestOf(request.headers.get(GUEST_HEADER), deps.desk.deskKey, deps.desk.now);
  if (!token || !deps.blob) return json({ error: "link-off" }, 403);
  const guest = (await readGuests(deps.blob)).find((g) => g.id === token.id);
  if (!guest || guest.off || guest.ends !== token.ends) return json({ error: "link-off" }, 403);
  return { guest, blob: deps.blob };
}

export async function guestGet(request: Request, deps: TrainDeps): Promise<Response> {
  const got = await guestIn(request, deps);
  if (got instanceof Response) return got;
  const url = new URL(request.url);
  if (url.searchParams.has("file")) return fileAnswer(got.blob, url, GUEST_FILES);
  const { now } = deps.desk;
  const f = await readRoom(got.blob);
  const live = f.room && !over(f.room, now);
  if (live && now - (f.room!.here[got.guest.id] ?? 0) > SEEN_EVERY)
    await updateJson<RoomFile, null>(got.blob, ROOM_PATH, { v: 0, room: null }, (cur) => ({ next: cur.room ? { ...cur, room: { ...cur.room, here: { ...cur.room.here, [got.guest.id]: now } } } : null, result: null })).catch(() => null);
  return json(sinceView(f, url.searchParams.get("since"), now));
}

export async function guestPost(request: Request, deps: TrainDeps): Promise<Response> {
  const got = await guestIn(request, deps);
  if (got instanceof Response) return got;
  if (tooFast(got.guest.id, deps.desk.now)) return json({ error: "slow-down" }, 429);
  const body = await bodyOf(request, 1024);
  if (body instanceof Response) return body;
  if (!GUEST_TAPS.includes(body.tap as TrainTap)) return bad();
  const f = await doTap(got.blob, body.tap as TrainTap, "bonga", deps.desk.now, deps.random());
  return f ? json(sinceView(f, null, deps.desk.now)) : json({ error: "no-workout" }, 409);
}

export const trainRoute = {
  GET: (request: Request) => trainGet(request, liveDeps()),
  POST: (request: Request) => trainPost(request, liveDeps()),
  PUT: (request: Request) => trainPut(request, liveDeps()),
};
export const trainGuestRoute = {
  GET: (request: Request) => guestGet(request, liveDeps()),
  POST: (request: Request) => guestPost(request, liveDeps()),
};
