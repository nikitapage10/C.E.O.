import type { LibraryView } from "../../../api/_haven/libraryShape.ts";

export * from "../../../api/_haven/libraryShape.ts";

/** The bookcase, browser side (#1393; api/_haven/library.ts). Passkey session only; nothing is kept in the browser. */

const PATH = "/api/haven-library";
const isJson = (res: Response) => (res.headers.get("content-type") ?? "").includes("json");
const viewOf = (got: unknown): LibraryView | null => (got && typeof got === "object" && Array.isArray((got as LibraryView).books) ? (got as LibraryView) : null);

export type LibraryLoad = { state: "idle" } | { state: "ready"; view: LibraryView } | { state: "out" } | { state: "off" } | { state: "failed" };

export async function loadLibrary(f: typeof fetch = fetch): Promise<LibraryLoad> {
  try {
    const res = await f(PATH, { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } });
    if (res.status === 401) return { state: "out" };
    if (res.status === 404 || res.status === 503 || !isJson(res)) return { state: "off" };
    const view = res.ok ? viewOf(await res.json().catch(() => null)) : null;
    return view ? { state: "ready", view } : { state: "failed" };
  } catch {
    return { state: "failed" };
  }
}

export type LibraryAction = { action: "start" } | { action: "finish"; address: string } | { action: "refresh" } | { action: "disconnect" };
export interface LibrarySent {
  view?: LibraryView;
  /** Amazon's sign-in page (start). */
  url?: string;
  /** Whether Amazon took the device off the account (disconnect). */
  removed?: boolean;
  error?: string;
}

export async function sendLibrary(body: LibraryAction, f: typeof fetch = fetch): Promise<LibrarySent> {
  try {
    const res = await f(PATH, { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body) });
    const got = (isJson(res) ? await res.json().catch(() => null) : null) as { url?: unknown; removed?: unknown; error?: unknown } | null;
    if (!res.ok || !got) return { error: res.status === 401 ? "out" : typeof got?.error === "string" ? got.error : "failed" };
    const view = viewOf(got);
    if (view) return { view, ...(typeof got.removed === "boolean" && { removed: got.removed }) };
    return typeof got.url === "string" && got.url.startsWith("https://www.amazon.com/ap/signin?") ? { url: got.url } : { error: "failed" };
  } catch {
    return { error: "failed" };
  }
}

/** Skippy's introduction to a book: his words, and the sound of them (base64 MP3). Null when he has none to give. */
export async function bookPreview(id: string, f: typeof fetch = fetch): Promise<{ say: string; audio: string | null } | null> {
  try {
    const res = await f(PATH, { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ action: "preview", id }) });
    const got = (res.ok && isJson(res) ? await res.json().catch(() => null) : null) as { say?: unknown; audio?: unknown } | null;
    if (typeof got?.say !== "string") return null;
    return { say: got.say, audio: typeof got.audio === "string" && /^[A-Za-z0-9+/=]+$/.test(got.audio) ? got.audio : null };
  } catch {
    return null;
  }
}

export const LIBRARY_NOTE: Record<string, string> = {
  "wrong-address": "That isn't the address Amazon ends on. It starts with https://www.amazon.com/ap/maplanding. Copy the whole thing.",
  expired: "That sign-in ran out of time. Start again.",
  refused: "Amazon turned that sign-in down. Start again for a new page.",
  unreachable: "Amazon didn't answer. Try Connect again in a minute.",
  out: "Your Desk session ended. Sign in with your passkey and try again.",
  failed: "That didn't go through. Try again.",
};
