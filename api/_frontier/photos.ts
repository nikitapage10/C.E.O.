/**
 * The photos on Frontier's moments (#1381): `/api/frontier-photos`, Azure only (azure/src/index.ts), a passkey session
 * only. They are kept in the private `haven-meals` container beside the closet's (no public access, reached only with
 * the Function App's identity), under `frontier/`. Which moment a photo belongs to is on the moment itself, in Home's
 * store; here a photo is only its own random name.
 *
 *   GET  ?id=<id>[&v=small]              the photo, 1600 px at most, or its 720 px copy
 *   POST { action: "add", image }        one photo in (base64 JPEG, shrunk by the browser first) → { id }
 *   POST { action: "remove", id }        both copies out
 *
 * Refused: 401 no session, 400 not a photo, 413 too big, 503 no store.
 * Underscore folder: never served as a function on Vercel.
 */

import { randomBytes } from "node:crypto";
import { pickBlobIn, type BlobBackend } from "../_blob.js";
import { requireSession, withCookie, type DeskDeps } from "../_desk/session.js";
import { pickAuthStore } from "../_desk/store.js";
import { kindOf, smallJpeg } from "../_haven/photoImage.js";

export const PHOTO_ID = /^[0-9a-f]{16}$/;
export const PHOTO_MAX = 4 * 1024 * 1024;
const BODY_MAX = Math.ceil((PHOTO_MAX * 4) / 3) + 1024;
const path = (id: string, small = false) => `frontier/${small ? "small" : "photo"}/${id}.jpg`;

export interface PhotoDeps {
  desk: DeskDeps;
  blob: BlobBackend | null;
}
const live = (): PhotoDeps => ({
  desk: { deskKey: process.env.FOUNDRY_DESK_KEY ?? "", store: pickAuthStore(process.env), now: Date.now() },
  blob: pickBlobIn(process.env.HAVEN_MEALS_CONTAINER?.trim() || "haven-meals", process.env),
});
const say = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

export async function photosAnswer(request: Request, deps: PhotoDeps = live()): Promise<Response> {
  const signed = await requireSession(request, deps.desk);
  if (!signed.ok) return signed.response;
  const done = (r: Response) => withCookie(r, signed), { blob } = deps;
  if (!blob) return done(say({ error: "not-set-up" }, 503));
  if (request.method === "GET") {
    const q = new URL(request.url).searchParams, id = q.get("id") ?? "";
    if (!PHOTO_ID.test(id)) return done(say({ error: "bad-request" }, 400));
    const got = await blob.get(path(id, q.get("v") === "small"));
    if (!got) return done(say({ error: "gone" }, 404));
    // A photo never changes under its name, so this browser may keep it.
    return done(new Response(got.stream, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" } }));
  }
  if (request.method !== "POST") return done(say({ error: "method" }, 405));
  const text = await request.text();
  if (text.length > BODY_MAX) return done(say({ error: "too-big" }, 413));
  let body: Record<string, unknown>;
  try {
    const x: unknown = JSON.parse(text);
    body = x && typeof x === "object" ? (x as Record<string, unknown>) : {};
  } catch {
    body = {};
  }
  if (body.action === "remove" && typeof body.id === "string" && PHOTO_ID.test(body.id)) {
    await Promise.all([blob.del(path(body.id)), blob.del(path(body.id, true))].map((p) => p.catch(() => undefined)));
    return done(say({ ok: true }));
  }
  if (body.action !== "add" || typeof body.image !== "string") return done(say({ error: "bad-request" }, 400));
  const bytes = new Uint8Array(Buffer.from(body.image.replace(/^data:image\/jpeg;base64,/, ""), "base64"));
  if (kindOf(bytes) !== "jpeg") return done(say({ error: "not-a-photo" }, 400));
  let small: Uint8Array;
  try {
    small = smallJpeg(bytes).jpeg;
  } catch {
    return done(say({ error: "not-a-photo" }, 400));
  }
  const id = randomBytes(8).toString("hex"), how = { contentType: "image/jpeg", addRandomSuffix: false, allowOverwrite: false } as const;
  await blob.put(path(id, true), small, how);
  await blob.put(path(id), bytes, how);
  return done(say({ id }));
}

export const photosRoute = { GET: (r: Request) => photosAnswer(r), POST: (r: Request) => photosAnswer(r) };
