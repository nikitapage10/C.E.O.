/**
 * The Haven's bookcase: Nikita's Audible library, kept for the page (./audible.ts reads it).
 *
 *   GET  /api/haven-library   passkey session: { state, pending, books, readAt }
 *   POST /api/haven-library   passkey session:
 *          { action: "start" }              → { url }: Amazon's own sign-in page, for his browser
 *          { action: "finish", address }    the address that page ended on; registers, then reads the library once
 *          { action: "refresh" }            reads it again now (at most every ten minutes)
 *          { action: "disconnect" }         takes the device off his Amazon account and forgets keys and books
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
import { homeKey, HomeVault } from "./devices/vault.js";
import { readJson, updateJson } from "./json.js";
import type { Book, LibraryState, LibraryView } from "./libraryShape.js";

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

export interface LibraryDeps {
  desk: DeskDeps;
  blob: BlobBackend | null;
  vault: HomeVault | null;
  fetch: Fetch;
  log: (line: string) => void;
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
  if (deps.now - (lib.triedAt ?? 0) < (lib.state === "ok" ? EVERY_MS : RETRY_MS)) return "idle";
  const device = await deps.vault.read<AudibleDevice>("audible");
  if (!device) return "idle";
  const { state } = await sync(deps, device);
  return state === "ok" ? "read" : state === "refused" ? "refused" : "failing";
}

type Env = Record<string, string | undefined>;
const vaultFromEnv = (env: Env, blob: BlobBackend | null): HomeVault | null => {
  const key = homeKey(env.HOME_TOKEN_KEY, "seal");
  return blob && key ? new HomeVault(blob, key) : null;
};

export async function runLibraryTick(env: Env = process.env): Promise<LibraryRun> {
  const blob = pickBlob(env);
  const vault = vaultFromEnv(env, blob);
  return blob && vault ? runLibrary({ blob, vault, fetch: (u, i) => fetch(u, i), now: Date.now() }) : "idle";
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store" } });

const pendingOf = async (vault: HomeVault, now: number): Promise<PendingSignIn | null> => {
  const p = await vault.read<PendingSignIn>("audible-pending");
  return p && now - p.at < PENDING_MS ? p : null;
};
const viewOf = (lib: Library, pending: boolean): LibraryView => ({ state: lib.state, pending, books: lib.books, readAt: lib.readAt });

export async function libraryGet(request: Request, deps: LibraryDeps): Promise<Response> {
  const signed = await requireSession(request, deps.desk);
  if (!signed.ok) return signed.response;
  const { blob, vault } = deps;
  if (!blob || !vault) return withCookie(json({ error: "not-set-up" }, 503), signed);
  const [lib, pending] = await Promise.all([readStore(blob), pendingOf(vault, deps.desk.now)]);
  return withCookie(json(viewOf(lib, pending !== null)), signed);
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
  type Body = { action?: unknown; address?: unknown };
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
    return reply(viewOf(lib, false));
  }
  if (body?.action === "refresh") {
    const device = await vault.read<AudibleDevice>("audible");
    if (!device) return reply({ error: "not-connected" }, 409);
    const lib = await readStore(blob);
    return reply(viewOf(now - (lib.triedAt ?? 0) < REFRESH_MS ? lib : await sync(ready, device), false));
  }
  if (body?.action === "disconnect") {
    const device = await vault.read<AudibleDevice>("audible");
    const off = device ? await deregister(f, device) : true;
    await vault.forget("audible");
    await vault.forget("audible-pending");
    log(`haven library: disconnected, device ${off ? "removed" : "not removed at Amazon"}`);
    return reply({ ...viewOf(await change(blob, () => EMPTY), false), removed: off });
  }
  return reply({ error: "bad-request" }, 400);
}

function liveDeps(env: Env = process.env): LibraryDeps {
  const blob = pickBlob(env);
  return {
    desk: { deskKey: env.FOUNDRY_DESK_KEY ?? "", store: pickAuthStore(env), now: Date.now() },
    blob,
    vault: vaultFromEnv(env, blob),
    fetch: (u, i) => fetch(u, i),
    log: (line) => console.log(line),
  };
}

export const libraryRoute = {
  GET: (request: Request) => libraryGet(request, liveDeps()),
  POST: (request: Request) => libraryPost(request, liveDeps()),
};
