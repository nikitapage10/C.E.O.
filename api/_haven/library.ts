/**
 * The Haven's bookcase: Nikita's Audible library, kept for the page (./audible.ts reads it).
 *
 *   GET  /api/haven-library   passkey session: { state, pending, books, readAt }, GraphicAudio's books among them (./graphic.ts)
 *   GET  /api/haven-library?cover=<key>   passkey session: the kept cover of one GraphicAudio volume
 *   GET  /api/haven-library?scene=<key>   passkey session: what comes out of one book when it is opened (./scenes.ts)
 *   GET  /api/haven-library?jacket=<key>  passkey session: the kept printed cover of one book (./jackets.ts)
 *   POST /api/haven-library   passkey session:
 *          { action: "start" }              → { url }: Amazon's own sign-in page, for his browser
 *          { action: "finish", address }    the address that page ended on; registers, then reads the library once
 *          { action: "preview", id }        → { say, audio }: Skippy's own introduction to a book on the shelf (./preview.ts)
 *          { action: "refresh" }            reads it again now (at most every ten minutes)
 *          { action: "disconnect" }         takes the device off his Amazon account and forgets keys and books
 *   PUT  /api/haven-library   the feed key alone, no query: { volumes: [{ title, part?, left?, cover?, author? }] }, what is known of
 *          GraphicAudio volumes that their order emails don't say. `cover` is a JPEG in base64. Counts back, of the whole
 *          shelf too (and whether the Audible sign-in works), never a title.
 *          { scenes: [{ key, names, scene }] } keeps scenes (./scenes.ts), and { shelf: true } answers which books there are, for whoever
 *          makes those scenes: titles and the shop's own lines, nothing of how he listens.
 *
 * Read once a day on the Haven's five-minute timer (azure/src/index.ts); a failed read waits an hour, and a refused one waits for him.
 * The device's keys are sealed in the private store (./devices/vault.ts, `audible`), and the books in haven/library.json.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import { pickBlob, type BlobBackend } from "../_blob.js";
import { requireSession, withCookie, type DeskDeps } from "../_desk/session.js";
import { pickAuthStore } from "../_desk/store.js";
import { AudibleRefused, beginSignIn, codeFrom, deregister, readLibrary, register, type AudibleDevice, type Fetch, type PendingSignIn } from "./audible.js";
import { coverKey, COVER_MAX, graphicShelf, keyOf } from "./graphic.js";
import { roomKeyOf } from "../_site/roomkeys.js";
import { homeKey, HomeVault } from "./devices/vault.js";
import { isJacketKey, jacketFile, jacketsTried, runJackets, withJackets } from "./jackets.js";
import { readJson, updateJson } from "./json.js";
import { keepScenes, keepSets, sceneFile, withScenes } from "./scenes.js";
import { livePreviewAsk, previewOf, type PreviewDeps } from "./preview.js";
import { skippyMonth } from "./kroger/live.js";
import { speakRoom } from "../_skippy/roomvoice.js";
import { SKIPPY_SOUND } from "../_skippy/voicecrew.js";
import { claudeKey } from "../_world/claude.js";
import { elevenFromEnv, pickStoryStore } from "../_world/story.js";
import { joinParts, type Book, type LibraryState, type LibraryView } from "./libraryShape.js";

export const LIBRARY_PATH = "haven/library.json";
const MINUTE = 60_000;
export const PENDING_MS = 20 * MINUTE;
/** A beat early, so once a day never drifts later. */
export const EVERY_MS = 24 * 60 * MINUTE - 5 * MINUTE;
export const RETRY_MS = 60 * MINUTE;
export const REFRESH_MS = 10 * MINUTE;
const BODY_MAX = 8 * 1024;

interface Library {
  v: 1;
  state: LibraryState;
  books: Book[];
  readAt: number | null;
  triedAt: number | null;
}
const EMPTY: Library = { v: 1, state: "none", books: [], readAt: null, triedAt: null };

type Env = Record<string, string | undefined>;
export interface LibraryDeps {
  desk: DeskDeps;
  blob: BlobBackend | null;
  vault: HomeVault | null;
  fetch: Fetch;
  log: (line: string) => void;
  /** The server's settings, for the feed key (PUT). */
  env: Env;
  /** What Skippy's introductions need; without it he says nothing. */
  preview?: Omit<PreviewDeps, "blob">;
}
type Ready = Pick<LibraryDeps, "fetch"> & { blob: BlobBackend; vault: HomeVault; now: number };

const readStore = async (blob: BlobBackend): Promise<Library> => {
  const got = await readJson<Library>(blob, LIBRARY_PATH, EMPTY);
  return got.v === 1 && Array.isArray(got.books) ? got : EMPTY;
};
const change = (blob: BlobBackend, to: (cur: Library) => Library): Promise<Library> =>
  updateJson<Library, Library>(blob, LIBRARY_PATH, EMPTY, (cur) => {
    const next = to(cur);
    return { next, result: next };
  });

/** One read. A failure keeps the books already on the shelf. */
async function sync({ fetch: f, blob, now }: Ready, device: AudibleDevice): Promise<Library> {
  try {
    const books = await readLibrary(f, device);
    return await change(blob, () => ({ v: 1, state: "ok", books, readAt: now, triedAt: now }));
  } catch (e) {
    const state = e instanceof AudibleRefused ? "refused" : "failing";
    return change(blob, (cur) => ({ ...cur, state, triedAt: now }));
  }
}

export type LibraryRun = "idle" | "read" | "failing" | "refused";

/** One beat of the timer: nothing until it is due. */
export async function runLibrary(deps: Ready): Promise<LibraryRun> {
  const lib = await readStore(deps.blob);
  if (lib.state === "none" || lib.state === "refused") return "idle";
  // Books kept before the shop's description was read are read again at once, a beat apart from a failure.
  const thin = lib.state === "ok" && lib.books.some((b) => b.about === undefined);
  if (deps.now - (lib.triedAt ?? 0) < (thin ? REFRESH_MS : lib.state === "ok" ? EVERY_MS : RETRY_MS)) return "idle";
  const device = await deps.vault.read<AudibleDevice>("audible");
  if (!device) return "idle";
  const { state } = await sync(deps, device);
  return state === "ok" ? "read" : state === "refused" ? "refused" : "failing";
}

const vaultFromEnv = (env: Env, blob: BlobBackend | null): HomeVault | null => {
  const key = homeKey(env.HOME_TOKEN_KEY, "seal");
  return blob && key ? new HomeVault(blob, key) : null;
};

export async function runLibraryTick(env: Env = process.env): Promise<LibraryRun> {
  const blob = pickBlob(env);
  const vault = vaultFromEnv(env, blob);
  if (!blob || !vault) return "idle";
  const run = await runLibrary({ blob, vault, fetch: (u, i) => fetch(u, i), now: Date.now() });
  await runJackets({ blob, fetch: (u, i) => fetch(u, i), now: Date.now }, await shelfOf(blob, await readStore(blob)));
  return run;
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store" } });

const pendingOf = async (vault: HomeVault, now: number): Promise<PendingSignIn | null> => {
  const p = await vault.read<PendingSignIn>("audible-pending");
  return p && now - p.at < PENDING_MS ? p : null;
};
const shelfOf = async (blob: BlobBackend, lib: Library): Promise<Book[]> => joinParts([...lib.books, ...(await graphicShelf(blob).books())]);
const viewOf = async (blob: BlobBackend, lib: Library, pending: boolean): Promise<LibraryView> => ({ state: lib.state, pending, books: await withScenes(blob, await withJackets(blob, await shelfOf(blob, lib))), readAt: lib.readAt });

export async function libraryGet(request: Request, deps: LibraryDeps): Promise<Response> {
  const signed = await requireSession(request, deps.desk);
  if (!signed.ok) return signed.response;
  const { blob, vault } = deps;
  if (!blob || !vault) return withCookie(json({ error: "not-set-up" }, 503), signed);
  const params = new URL(request.url).searchParams, asked = params.get("cover"), jacket = params.get("jacket"), scene = params.get("scene");
  if (scene !== null) {
    const got = await sceneFile(blob, scene);
    if (!got) return withCookie(json({ error: "not-found" }, 404), signed);
    return withCookie(new Response(got, { headers: { "Content-Type": "application/json", "Cache-Control": "private, max-age=604800" } }), signed);
  }
  if (asked !== null || jacket !== null) {
    const key = coverKey(asked);
    const cover = isJacketKey(jacket) ? await jacketFile(blob, jacket) : key && (await graphicShelf(blob).cover(key));
    if (!cover) return withCookie(json({ error: "not-found" }, 404), signed);
    return withCookie(new Response(cover, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" } }), signed);
  }
  const [lib, pending] = await Promise.all([readStore(blob), pendingOf(vault, deps.desk.now)]);
  return withCookie(json(await viewOf(blob, lib, pending !== null)), signed);
}

export async function libraryPost(request: Request, deps: LibraryDeps): Promise<Response> {
  if (!(request.headers.get("content-type") ?? "").startsWith("application/json")) return json({ error: "bad-request" }, 415);
  const signed = await requireSession(request, deps.desk);
  if (!signed.ok) return signed.response;
  const reply = (body: unknown, status = 200) => withCookie(json(body, status), signed);
  const { blob, vault, fetch: f, log } = deps;
  const { now } = deps.desk;
  if (!blob || !vault) return reply({ error: "not-set-up" }, 503);
  const raw = await request.text().catch(() => "");
  type Body = { action?: unknown; address?: unknown; id?: unknown };
  let body: Body | null;
  try {
    body = raw.length <= BODY_MAX ? (JSON.parse(raw) as Body | null) : null;
  } catch {
    body = null;
  }
  const ready: Ready = { blob, vault, fetch: f, now };

  if (body?.action === "start") {
    const { url, pending } = beginSignIn(now);
    await vault.write("audible-pending", pending);
    return reply({ url });
  }
  if (body?.action === "finish") {
    const code = typeof body.address === "string" ? codeFrom(body.address) : null;
    if (!code) return reply({ error: "wrong-address" }, 400);
    const pending = await pendingOf(vault, now);
    if (!pending) return reply({ error: "expired" }, 409);
    let device: AudibleDevice;
    try {
      device = await register(f, code, pending);
    } catch (e) {
      const refused = e instanceof AudibleRefused;
      log(`haven library: sign-in ${refused ? "refused" : "failed"}`);
      return reply({ error: refused ? "refused" : "unreachable" }, refused ? 422 : 502);
    }
    const old = await vault.read<AudibleDevice>("audible");
    await vault.write("audible", device);
    await vault.forget("audible-pending");
    // Signed in again: the device it had before comes off the account, so they never pile up.
    if (old) await deregister(f, old);
    const lib = await sync(ready, device);
    log(`haven library: connected, first read ${lib.state}, ${lib.books.length} books`);
    return reply(await viewOf(blob, lib, false));
  }
  if (body?.action === "preview") {
    const book = typeof body.id === "string" ? (await shelfOf(blob, await readStore(blob))).find((b) => b.id === body!.id) : undefined;
    if (!book) return reply({ error: "not-found" }, 404);
    const got = deps.preview ? await previewOf({ ...deps.preview, blob }, book) : null;
    return got ? reply(got) : reply({ error: "quiet" }, 503);
  }
  if (body?.action === "refresh") {
    const device = await vault.read<AudibleDevice>("audible");
    if (!device) return reply({ error: "not-connected" }, 409);
    const lib = await readStore(blob);
    return reply(await viewOf(blob, now - (lib.triedAt ?? 0) < REFRESH_MS ? lib : await sync(ready, device), false));
  }
  if (body?.action === "disconnect") {
    const device = await vault.read<AudibleDevice>("audible");
    const off = device ? await deregister(f, device) : true;
    await vault.forget("audible");
    await vault.forget("audible-pending");
    log(`haven library: disconnected, device ${off ? "removed" : "not removed at Amazon"}`);
    return reply({ ...(await viewOf(blob, await change(blob, () => EMPTY), false)), removed: off });
  }
  return reply({ error: "bad-request" }, 400);
}

const VOLUMES_A_PUT = 60;
const PUT_MAX = 3 * 1024 * 1024;

/** PUT /api/haven-library: what is known of GraphicAudio volumes, with the feed key alone. */
export async function libraryPut(request: Request, deps: LibraryDeps): Promise<Response> {
  if (roomKeyOf(request, deps.env) !== "feed") return json({ error: "unauthorized" }, 401);
  if (!(request.headers.get("content-type") ?? "").startsWith("application/json")) return json({ error: "bad-request" }, 415);
  if (Number(request.headers.get("content-length") ?? 0) > PUT_MAX) return json({ error: "too-big" }, 413);
  if (!deps.blob) return json({ error: "not-set-up" }, 503);
  const raw = await request.text().catch(() => "");
  if (raw.length > PUT_MAX) return json({ error: "too-big" }, 413);
  let list: unknown;
  try {
    const sent = JSON.parse(raw) as { volumes?: unknown; scenes?: unknown; sets?: unknown; shelf?: unknown } | null;
    if (Array.isArray(sent?.scenes) && sent.scenes.length <= VOLUMES_A_PUT) return json({ ok: true, scenes: await keepScenes(deps.blob, sent.scenes, deps.desk.now) });
    if (Array.isArray(sent?.sets)) return json({ ok: true, sets: await keepSets(deps.blob, sent.sets) });
    // What a thread needs to make their scenes: which books there are, and nothing of how he listens.
    if (sent?.shelf === true) return json({ ok: true, books: (await withScenes(deps.blob, await withJackets(deps.blob, await shelfOf(deps.blob, await readStore(deps.blob))))).map(({ id, title, series, authors, about, scene, jacket }) => ({ id, title, series, authors, about, scene, tall: !!jacket })) });
    list = sent?.volumes;
  } catch {
    list = null;
  }
  if (!Array.isArray(list) || list.length > VOLUMES_A_PUT) return json({ error: "bad-request" }, 400);
  const shelf = graphicShelf(deps.blob);
  let kept = 0;
  let covers = 0;
  for (const v of list as ({ title?: unknown; part?: unknown; left?: unknown; cover?: unknown; author?: unknown } | null)[]) {
    if (typeof v?.title !== "string") continue;
    const key = coverKey(keyOf(v.title, Number.isInteger(v.part) ? Number(v.part) : 1));
    if (!key) continue;
    const left = typeof v.left === "number" && v.left >= 0 && v.left < 100_000 ? Math.round(v.left) : undefined;
    const bytes = typeof v.cover === "string" ? Buffer.from(v.cover, "base64") : null;
    const cover = bytes && bytes.length <= COVER_MAX && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff ? bytes : undefined;
    const author = typeof v.author === "string" ? v.author.replace(/\s+/g, " ").trim().slice(0, 120) || undefined : undefined;
    if (left === undefined && !cover && !author) continue;
    await shelf.see(key, { ...(left !== undefined && { left }), ...(cover && { cover }), ...(author && { author }) });
    kept += 1;
    if (cover) covers += 1;
  }
  deps.log(`haven library: ${kept} volumes noted, ${covers} covers`);
  // Whether the sign-in and the order mails work, in counts, so a thread can check without a session.
  const [lib, graphic] = await Promise.all([readStore(deps.blob), shelf.books()]);
  const count = (books: readonly Book[]) => ({ books: books.length, finished: books.filter((b) => b.finished).length, covers: books.filter((b) => b.cover).length });
  const all = await withJackets(deps.blob, [...lib.books, ...graphic]);
  return json({ ok: true, volumes: kept, covers, jackets: { tried: await jacketsTried(deps.blob, all), found: all.filter((b) => b.jacket).length }, audible: { state: lib.state, readAt: lib.readAt, triedAt: lib.triedAt, ...count(lib.books) }, graphic: count(graphic) });
}

function liveDeps(env: Env = process.env): LibraryDeps {
  const blob = pickBlob(env), eleven = elevenFromEnv(env), ledger = pickStoryStore(env);
  return {
    desk: { deskKey: env.FOUNDRY_DESK_KEY ?? "", store: pickAuthStore(env), now: Date.now() },
    blob,
    vault: vaultFromEnv(env, blob),
    fetch: (u, i) => fetch(u, i),
    log: (line) => console.log(line),
    env,
    preview: { ask: livePreviewAsk(claudeKey(env)), budget: blob ? skippyMonth(blob, env) : null, speak: (say) => speakRoom(say, SKIPPY_SOUND, eleven, ledger, Date.now()) },
  };
}

export const libraryRoute = {
  GET: (request: Request) => libraryGet(request, liveDeps()),
  POST: (request: Request) => libraryPost(request, liveDeps()),
  PUT: (request: Request) => libraryPut(request, liveDeps()),
};
