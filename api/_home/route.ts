/**
 * The Desk's Home (#1360): `/api/home`, Azure only (azure/src/index.ts), owned by Home's manifest (rooms/home/room.ts).
 *
 * GET    the Desk's passkey session: { items }.
 * POST   the passkey session, JSON { items } -> { items }   (merged with what is kept: ./shape.ts)
 * PUT    the feed key alone, JSON { items } -> { ok, added, kept }: items to start with, only where there are none yet.
 *        It never reads one back or changes one that is there.
 * Refused: 401 no session or key, 415 not JSON, 413 too big, 400 a bad shape, 507 full, 503 not set up.
 *
 * Kept in one private file (`desk/home/items.json`). Nothing here is public, not even a count.
 * Underscore folder: Vercel never serves it as a function.
 */

import { pickBlob, type BlobBackend } from "../_blob.js";
import { requireSession, withCookie, type DeskDeps } from "../_desk/session.js";
import { pickAuthStore } from "../_desk/store.js";
import { readJson, updateJson } from "../_haven/json.js";
import { roomKeyOf } from "../_site/roomkeys.js";
import { BODY_MAX, mergeItems, readItems, type Items } from "./shape.js";

type Env = Record<string, string | undefined>;
export const HOME_STORE = "desk/home/items.json";

export interface HomeDeps {
  env: Env;
  desk: DeskDeps;
  blob: BlobBackend | null;
}

const live = (): HomeDeps => {
  const env = process.env;
  return { env, desk: { deskKey: env.FOUNDRY_DESK_KEY ?? "", store: pickAuthStore(env), now: Date.now() }, blob: pickBlob(env) };
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

type Read = { ok: true; items: Items } | { ok: false; response: Response };
async function readBody(request: Request, now: number): Promise<Read> {
  const no = (error: string, status: number): Read => ({ ok: false, response: json({ error }, status) });
  if (new URL(request.url).search !== "") return no("bad-request", 400);
  if (!(request.headers.get("content-type") ?? "").startsWith("application/json")) return no("bad-request", 415);
  if (Number(request.headers.get("content-length") ?? 0) > BODY_MAX) return no("too-big", 413);
  const raw = await request.text().catch(() => "");
  if (raw.length > BODY_MAX) return no("too-big", 413);
  try {
    const items = readItems((JSON.parse(raw) as { items?: unknown } | null)?.items, now);
    return Object.keys(items).length ? { ok: true, items } : no("bad-request", 400);
  } catch {
    return no("bad-request", 400);
  }
}

const stored = async (blob: BlobBackend, now: number): Promise<Items> => readItems((await readJson<{ items?: unknown }>(blob, HOME_STORE, {})).items, now);

export async function homeGet(request: Request, deps: HomeDeps): Promise<Response> {
  if (new URL(request.url).search !== "") return json({ error: "bad-request" }, 400);
  const signed = await requireSession(request, deps.desk);
  if (!signed.ok) return signed.response;
  if (!deps.blob) return withCookie(json({ error: "not-set-up" }, 503), signed);
  return withCookie(json({ items: await stored(deps.blob, deps.desk.now) }), signed);
}

export async function homePost(request: Request, deps: HomeDeps): Promise<Response> {
  const signed = await requireSession(request, deps.desk);
  if (!signed.ok) return signed.response;
  if (!deps.blob) return withCookie(json({ error: "not-set-up" }, 503), signed);
  const now = deps.desk.now;
  const body = await readBody(request, now);
  if (!body.ok) return withCookie(body.response, signed);
  const items = await updateJson<{ items?: unknown }, Items | null>(deps.blob, HOME_STORE, {}, (cur) => {
    const next = mergeItems(readItems(cur.items, now), body.items, now);
    return { next: next && { items: next }, result: next };
  });
  return withCookie(items ? json({ items }) : json({ error: "full" }, 507), signed);
}

export async function homePut(request: Request, deps: HomeDeps): Promise<Response> {
  if (roomKeyOf(request, deps.env) !== "feed") return json({ error: "unauthorized" }, 401);
  if (!deps.blob) return json({ error: "not-set-up" }, 503);
  const now = deps.desk.now;
  const body = await readBody(request, now);
  if (!body.ok) return body.response;
  const got = await updateJson<{ items?: unknown }, { added: number; kept: number } | null>(deps.blob, HOME_STORE, {}, (cur) => {
    const had = readItems(cur.items, now);
    // One taken away stays away: its removal is still an item.
    const fresh = Object.fromEntries(Object.entries(body.items).filter(([k]) => !(k in had)));
    const added = Object.keys(fresh).length;
    const next = added ? mergeItems(had, fresh, now) : had;
    return { next: added && next ? { items: next } : null, result: next && { added, kept: Object.keys(body.items).length - added } };
  });
  return got ? json({ ok: true, ...got }) : json({ error: "full" }, 507);
}

export const homeRoute = {
  GET: (request: Request) => homeGet(request, live()),
  POST: (request: Request) => homePost(request, live()),
  PUT: (request: Request) => homePut(request, live()),
};
