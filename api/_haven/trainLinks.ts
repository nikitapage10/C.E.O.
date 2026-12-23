/**
 * A gym guest's link (#1379, api/_haven/train.ts): what the site gate checks with nothing but the environment. The link
 * is `/train#<token>`; the part after the # never leaves the browser in an address, so no log or referrer has it. The
 * page sends the token in its own header.
 *
 *   tg1.<ends, base 36 s>.<guest id>.<HMAC-SHA256>   signed with a key derived from the Desk key
 *
 * Nothing that opens a door is stored: the Desk makes the same link again from the guest's record, and a link stops
 * when its record is turned off, given a new end, or past it (api/_haven/train.ts checks the record every time).
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import { createHmac, timingSafeEqual } from "node:crypto";

/** The guest's one endpoint. The gate opens it for a signed, unexpired link and nothing else. */
export const GUEST_PATH = "/api/train-guest";
export const GUEST_HEADER = "x-train-guest";
export const GUEST_ID = /^[A-Za-z0-9_-]{16}$/;

const macOf = (deskKey: string, body: string) => {
  const key = createHmac("sha256", deskKey.trim()).update("ceo-train-guest-v1").digest();
  return createHmac("sha256", key).update(body).digest("base64url");
};

/** The token for one guest until `ends` (ms, kept to the second), or null without a real Desk key. */
export function signGuest(deskKey: string, id: string, ends: number): string | null {
  if (deskKey.trim().length < 16 || !GUEST_ID.test(id)) return null;
  const body = `tg1.${Math.floor(ends / 1000).toString(36)}.${id}`;
  return `${body}.${macOf(deskKey, body)}`;
}

/** The guest and the end a token names, when this Desk key signed it and it hasn't ended. */
export function guestOf(token: string | null | undefined, deskKey: string, now: number): { id: string; ends: number } | null {
  if (!token || token.length > 100 || deskKey.trim().length < 16) return null;
  const m = /^(tg1\.([0-9a-z]{1,9})\.([A-Za-z0-9_-]{16}))\.([A-Za-z0-9_-]{43})$/.exec(token);
  if (!m) return null;
  const want = Buffer.from(macOf(deskKey, m[1]!));
  const got = Buffer.from(m[4]!);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  const ends = parseInt(m[2]!, 36) * 1000;
  return ends > now ? { id: m[3]!, ends } : null;
}

/** The queries the guest's GET may carry: none, the version it already has, or one figure file. */
const GUEST_QUERY = /^(?:|\?since=\d{1,9}|\?file=[a-z-]{2,20}&v=[0-9a-f]{12})$/;

/** The gate's question (api/_site/gate.ts): a guest's own request, on their one path, with a good link. */
export function isTrainGuest(request: Request, url: URL, deskKey: string, now: number): boolean {
  if (url.pathname !== GUEST_PATH) return false;
  if (!(request.method === "GET" && GUEST_QUERY.test(url.search)) && !(request.method === "POST" && url.search === "")) return false;
  return guestOf(request.headers.get(GUEST_HEADER), deskKey, now) !== null;
}
