/**
 * "Send to my phone" (#1381): `POST /api/frontier-phone { go, name, here? }`, Azure only (azure/src/index.ts), a passkey
 * session only. One ping (api/desk-pings.ts) to the phones Nikita turned pings on for, and a tap on it opens that place on
 * Frontier with the way to the phone's own maps app. `go` is the item's own opaque id, `name` what he calls it: both go
 * encrypted to his devices and are neither kept nor logged. `here` is the asking device's own push address, left out.
 *
 * Answers { sent } with how many devices took it; 0 means no phone has pings on.
 * Refused: 401 no session, 400 a bad request, 503 pings aren't set up.
 * Underscore folder: never served as a function on Vercel.
 */

import { liveSubs, type PingSub, type PingText } from "../_desk/pings.js";
import { requireSession, withCookie, type DeskDeps } from "../_desk/session.js";
import { pickAuthStore } from "../_desk/store.js";
import { deliver, webPushSend, type Sent } from "../desk-pings.js";

export const GO = /^(?:place|memory)\.[A-Za-z0-9_-]{1,48}$/;
const PHONE = /phone|ipad|pixel|galaxy|android|mobile/i;

export interface PhoneDeps {
  desk: DeskDeps;
  ready: boolean;
  send: (sub: PingSub, text: PingText) => Promise<Sent>;
}
const live = (): PhoneDeps => ({
  desk: { deskKey: process.env.FOUNDRY_DESK_KEY ?? "", store: pickAuthStore(process.env), now: Date.now() },
  ready: Boolean(process.env.DESK_VAPID_PUBLIC_KEY && process.env.DESK_VAPID_PRIVATE_KEY),
  send: webPushSend,
});
const say = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

/** The phones among his devices, by what he called them; every other device than this one when none is called a phone. */
export function phonesOf(subs: readonly PingSub[], labels: ReadonlyMap<string, string>, here: string): PingSub[] {
  const others = subs.filter((s) => s.endpoint !== here), phones = others.filter((s) => PHONE.test(labels.get(s.passkey) ?? ""));
  return phones.length ? phones : others;
}

export async function phoneAnswer(request: Request, deps: PhoneDeps = live()): Promise<Response> {
  const signed = await requireSession(request, deps.desk);
  if (!signed.ok) return signed.response;
  const done = (r: Response) => withCookie(r, signed), { store } = deps.desk;
  if (!deps.ready || !store) return done(say({ error: "not-set-up" }, 503));
  const x = (await request.json().catch(() => null)) as { go?: unknown; name?: unknown; here?: unknown } | null;
  const name = typeof x?.name === "string" ? x.name.replace(/\s+/g, " ").trim().slice(0, 80) : "";
  if (typeof x?.go !== "string" || !GO.test(x.go) || !name) return done(say({ error: "bad-request" }, 400));
  const keys = await store.passkeys(), subs = liveSubs((await store.pings()).subs, keys);
  const to = phonesOf(subs, new Map(keys.map((k) => [k.id, k.label])), typeof x.here === "string" ? x.here : "");
  const sent = to.length ? await deliver(store, to, { title: name, body: "Your route from Frontier. Tap for directions.", url: `/frontier?go=${x.go}` }, deps.send) : 0;
  return done(say({ sent }));
}

export const phoneRoute = { POST: (r: Request) => phoneAnswer(r) };
