/**
 * Relay's texts line on the site (#535, docs/RELAY-PRIVACY.md). Azure only: azure/src/index.ts registers the three
 * routes behind the site gate, which lets the hub's calls through on its own token and the installer's pair call on
 * its one-time code.
 *
 * The Desk (a passkey session, same origin):
 *   GET  /api/relay?view=status   the public counts (RelayStatus): the Lattice, Today and Systems. No session.
 *   GET  /api/relay               the Relay page's Texts panel: the counts, the pairing, the who's-waiting list
 *                                 (names, Dialtone's gist, Blasto's drafts), the requests and whether this device's
 *                                 send unlock is on.
 *   POST /api/relay { action }
 *          "pair-code"        → { code, until }: a one-time code for the installer (10 minutes, 5 tries); needs
 *                                the send unlock, since a paired Mac can push the list and poll for sends
 *          "unpair"           → forgets the pairing (the hub's token stops working at once) and clears the list
 *          "unlock-options"   → a passkey request for this session's own passkey (2 minutes)
 *          "unlock", response → the fresh passkey answer: sets this device's send unlock (an HttpOnly cookie, 72 hours)
 *          "lock"             → clears it
 *          "send", thread, draftAt, text [, reply]  → a send request (needs the unlock; see "The send path" below).
 *                                `reply` (#950): the ref of one of their shown lines, for an inline reply like iMessage's;
 *                                signed with the rest, mapped to the message on the Mac (as a tapback's is)
 *          "resend", rid      → a new send request for one that expired (the Mac was offline) or failed
 *          "react", thread, ref, tapback  → a tapback (#888: heart, thumbs up, thumbs down, haha, !!, ?) on one of their
 *                                shown lines, by its opaque ref. A send like the one above: the unlock, single-use,
 *                                10 minutes, one at a time per thread. The Mac maps the ref to the message; the site
 *                                never has the message's id. It doesn't settle the thread.
 *          "later" | "done", thread        → a request to push a thread to the next nudge, or mark it handled
 *          "back", thread     → "Bring back" (#870): a thread Relay set aside (not by a rule) back in line, kept owed
 *          "restyle", thread, text         → Nikita's dictated words, for Blasto to put in his style
 *          "draft", thread    → "Write for me" (#923): Blasto writes one draft for a one-to-one thread, only on this
 *                                tap (the hub no longer drafts on its own). No text; it can't send
 *          "rescan"           → a request for the hub to read every chat again (#758): the backlog. Needs the session only
 *          "learn"            → a request for the hub to learn Nikita's voice from their sent texts (#758). Session only
 *          "compose", who, gist [, card, pick] → a new text Skippy was asked for (#536): the hub finds who on the Mac
 *                                and Blasto writes it onto a card (`cards` in the GET). The relay's rules run first
 *                                (skip list, money and legal, codes: ./compose.ts). It sends nothing. A card's "send" is
 *                                the ordinary send below, with `thread` the card's id and `draftAt` its text's time.
 *
 * The hub (Authorization: Bearer <hub token>; api/_relay/tokens.ts):
 *   POST /api/relay-pair { code }      the installer: trades an open code for the hub token and send key, once
 *   POST /api/relay-hub                its status: parseRelayStatus (4 KB, the allowlist), kept whole or not at all
 *   POST /api/relay-hub?view=texts     its who's-waiting list (TextsView, read by hand, sealed at rest, 7 days)
 *   POST /api/relay-hub?view=sort|draft  one placeholdered, trimmed snippet for Dialtone or Blasto (./models.ts):
 *                                      Claude with the Key Vault key, under the texts line's own $10 (./budget.ts).
 *                                      The snippet is never stored or logged.
 *   POST /api/relay-hub?view=learn     "Learn from my texts" (#758, ./voice.ts): the placeholdered, labelled sample of
 *                                      Nikita's own texts, the rules run again here, one Sonnet call under the same cap
 *                                      (LEARN_CEILING reserved first); style traits back, never stored or logged here
 *   GET  /api/relay-hub?view=requests  the Desk's waiting requests, each handed out once (then "taken")
 *   POST /api/relay-hub?view=results   what became of the requests it took
 *   GET  /api/relay-hub?view=skip      the private skip list's terms (EMAIL_SKIP_TERMS), memory only on the Mac
 *   POST /api/relay-hub?view=unpair    the wipe: forgets this pairing, clears the list and the requests, shows "wiped"
 *   GET  /api/relay-hub?view=photo-key the key the hub hashes email addresses under for the photo match (#642, ./photos.ts)
 *   POST /api/relay-hub?view=photo     one contact photo: an opaque id and a small PNG, cleaned again here, sealed
 *   POST /api/relay-hub?view=photos    the ids the Mac has now (the rest are deleted) and the email-hash → id map
 *
 * The Desk also reads GET /api/relay?photo=<id>: one contact photo, passkey session only (#642).
 *
 * The send path (the part to review hardest). Nothing sends without Nikita's tap:
 *   1. Unlock, once per device: a fresh passkey answer (the device's own unlock, user verification required) to a
 *      challenge made for this session's own passkey, spent atomically so it works once. It sets `__Host-ceo-relay-unlock`,
 *      HttpOnly, Secure, SameSite=Strict, signed with a key derived from the Desk key, naming that passkey, good 72
 *      hours. It is checked on every send together with the session: the same passkey, unexpired. Another device, or
 *      this one after 72 hours, or after "lock", has to unlock again. Since #870 the Desk's passkey sign-in (the same
 *      kind of fresh, user-verified answer) sets it too, so a signed-in device isn't asked twice (./unlock.ts).
 *   2. Send: one tap writes one request: a random id, the thread, the draft it was made from (`draftAt`), the text,
 *      10 minutes to live, signed with the pairing's send key over all of those. The thread must be on the hub's
 *      latest list, one-to-one, still owed, with that very draft. One send at a time per thread.
 *   3. The hub polls; each waiting, unexpired request is handed out once and marked taken in the same conditional
 *      write, so a second poll never gets it. The hub checks the signature, the 10 minutes, that it never saw the id,
 *      and the thread and draft again on its own list, then sends through BlueBubbles and reports sent or failed.
 *   4. Not taken within 10 minutes (the Mac was offline): it is "expired", never sent late. The Desk says "Not sent,
 *      the Mac was offline" with Resend, which makes a new request (steps 2 and 3 again, the unlock still needed).
 * No model output, message or webhook can make a request: only these Desk actions do.
 *
 * Nothing here logs. Underscore folder: never served as a function.
 */

import { randomBytes, timingSafeEqual } from "node:crypto";
import { generateAuthenticationOptions, type AuthenticationResponseJSON } from "@simplewebauthn/server";
import { emptyRelayStatus, TEXTS_TURNED_OFF, parseRelayStatus, type RelayStatus } from "../../packages/core/src/relay.ts";
import { checkAssertion } from "../_desk/assert.js";
import { deskKeyFor } from "../_desk/keys.js";
import { addressOf, Gate } from "../_desk/limits.js";
import { isQuiet, liveSubs, type PingText } from "../_desk/pings.js";
import { CHALLENGE_COOKIE, challengeOf, cookie, readCookie, requireSession, signToken, withCookie, type DeskDeps, type Signed } from "../_desk/session.js";
import { pickAuthStore, type AuthStore } from "../_desk/store.js";
import { deliver, webPushSend } from "../desk-pings.js";
import { skipTermsFrom } from "../_email/filter.js";
import { pickBlob } from "../_blob.js";
import { BlobSpendStore, LEARN_CEILING, monthSpend, relayBudget, reserveSpend, settleSpend, type SpendStore } from "./budget.js";
import { costFor } from "../_email/budget.js";
import { learnRequest, readLearn, readLearnInput } from "./voice.js";
import { liveClaude } from "./claude.js";
import { claudeProvider, DRAFT_MODEL, readComposeInput, readDraftInput, readSortInput, SORT_MODEL, type ClaudeCall } from "./models.js";
import { pickRelayStore, update, type PrivateState, type RelayStore, type RequestEntry } from "./store.js";
import { BACKABLE, DICTATED_MAX, LINE_REF, tapbackText, TAPBACKS, type Tapback, freshItems, MAX_CARDS, OWED_WINDOW_MS, olderWithin, readReason, readTextsView, RESENDABLE, RESULTS, RID, SEND_MAX, type Reason, type RequestKind, type RequestResult, type RequestState, type TextCard, type TextItem, type TextRequest } from "./texts.js";
import { askRuled, cleanGist, cleanWho } from "./compose.js";
import { privateParts } from "../_privacy.js";
import { cleanPng, emptyPhotoIndex, MAX_PHOTOS, PHOTO_ID, photoEmailKey, readPhotoIndex, readPhotoList } from "./photos.js";
import { dropPhotos } from "./store.js";
import { clearUnlock, unlockCookie, unlockedUntil } from "./unlock.js";
import { bearer, hubKey, hubTokenPair, mintPairCode, mintPairing, normalCode, PAIR_CODE_MS, PAIR_TRIES, REQUEST_MS, sendKeyFor, sha256, showCode, signRequest } from "./tokens.js";

export const RELAY_PATH = "/api/relay";
export const PAIR_PATH = "/api/relay-pair";
export const HUB_PATH = "/api/relay-hub";
export { UNLOCK_COOKIE, unlockedUntil } from "./unlock.js";
/** The unlock's passkey request is good for this long (s). */
export const STEPUP_S = 120;
/** A taken request with no result this long after it ended shows as failed. */
export const RESULT_GRACE_MS = 5 * 60_000;
/** The most a hub's texts list may be (bytes): 100 items (#803) with 5 shown texts each (#758), drafts, cards and the older names. */
export const MAX_TEXTS_BYTES = 1024 * 1024;
/** The most a learn sample may be (bytes): 1,000 texts of 200 characters, emoji and all. */
export const MAX_LEARN_BYTES = 1024 * 1024;

type Env = Record<string, string | undefined>;

export interface RelayRouteDeps {
  desk: DeskDeps;
  store: RelayStore | null;
  spend: SpendStore | null;
  /** One Claude call with the Key Vault's key, or null without one. */
  claude: ClaudeCall | null;
  budget: number;
  skipTerms: string[];
  /** Sends one ping to every device that turned pings on (counts only); how many took it. */
  ping: (text: PingText) => Promise<number>;
  now: number;
  /** The texts line is turned off (TEXTS_TURNED_OFF): the Desk gets no texts and no counts, and no nudge ever pings. */
  textsOff?: boolean;
  /** The key email addresses are hashed under for the photo match (#642); null without GMAIL_TOKEN_KEY. */
  photoKey?: Buffer | null;
}

/** The most a hub's photo list may be (bytes). */
export const MAX_PHOTOS_BYTES = 512 * 1024;

export function liveRelayDeps(env: Env = process.env): RelayRouteDeps {
  const blob = pickBlob(env);
  return {
    desk: { deskKey: env.FOUNDRY_DESK_KEY ?? "", store: pickAuthStore(env), now: Date.now() },
    store: pickRelayStore(env),
    spend: blob && blob.kind === "azureblob" ? new BlobSpendStore(blob) : null,
    claude: liveClaude(env.CLAUDE_API_KEY || env.ANTHROPIC_API_KEY || ""),
    budget: relayBudget(env.RELAY_BUDGET_USD),
    skipTerms: skipTermsFrom(env.EMAIL_SKIP_TERMS),
    ping: async (text) => {
      const auth = pickAuthStore(env);
      if (!auth || !env.DESK_VAPID_PUBLIC_KEY || !env.DESK_VAPID_PRIVATE_KEY) return 0;
      const [state, passkeys] = await Promise.all([auth.pings(), auth.passkeys()]);
      const subs = liveSubs(state.subs, passkeys);
      return subs.length ? deliver(auth, subs, text, webPushSend) : 0;
    },
    now: Date.now(),
    textsOff: TEXTS_TURNED_OFF,
    photoKey: photoEmailKey(env.GMAIL_TOKEN_KEY),
  };
}

function json(body: unknown, status = 200, cookies: string[] = []): Response {
  const res = new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store" } });
  for (const c of cookies) res.headers.append("Set-Cookie", c);
  return res;
}

const sameHash = (a: string, b: string) => {
  const x = Buffer.from(a, "hex");
  const y = Buffer.from(b, "hex");
  return x.length === 32 && y.length === 32 && timingSafeEqual(x, y);
};

/** The words of a nudge ping: a count, never a name. Safe on a lock screen. */
export function relayPing(owed: number): PingText {
  return { title: "C.E.O. Desk", body: owed === 1 ? "1 reply owed" : `${owed} replies owed`, url: "/relay" };
}

/** A request's state as the Desk sees it now: a waiting one past its 10 minutes is expired, never sent late. */
export function shownState(e: RequestEntry, now: number): RequestState {
  if (e.state === "waiting" && e.req.until <= now) return "expired";
  if (e.state === "taken" && e.req.until + RESULT_GRACE_MS <= now) return "failed";
  return e.state;
}

/** Why a request didn't go, as the Desk sees it (#767): the hub's code, or "no-answer" for one it took and never reported. */
export function shownReason(e: RequestEntry, now: number): Reason | undefined {
  if (e.reason) return e.reason;
  return e.state === "taken" && shownState(e, now) === "failed" ? "no-answer" : undefined;
}

/** Whether Resend may make a new request from this one: expired, failed, or refused for a reason another try can fix. */
export function resendable(e: RequestEntry, now: number): boolean {
  if (e.req.kind !== "send") return false;
  const shown = shownState(e, now);
  if (shown === "expired" || shown === "failed") return true;
  const why = shownReason(e, now);
  return shown === "refused" && why !== undefined && RESENDABLE.includes(why);
}

/** The hub's token, checked: signed by this Desk key, for the pairing on record, with the hash on record. */
async function hubOf(request: Request, deps: RelayRouteDeps): Promise<{ pairId: string } | null> {
  const token = bearer(request);
  const pairId = hubTokenPair(token, deps.desk.deskKey);
  if (!token || !pairId || !deps.store) return null;
  const hub = await deps.store.hub().catch(() => null);
  return hub && hub.pairId === pairId && sameHash(sha256(token), hub.tokenHash) ? { pairId } : null;
}

async function publicStatus(deps: RelayRouteDeps): Promise<RelayStatus> {
  // Turned off, the hub on the Mac may still report: what it says is stored but never shown.
  if (deps.textsOff) return emptyRelayStatus(deps.now, "off");
  return (deps.store ? await deps.store.status().catch(() => null) : null) ?? emptyRelayStatus(deps.now, "off");
}

/* ── The send unlock ── */


/* ── GET ── */

export async function GET(request: Request, deps: RelayRouteDeps = liveRelayDeps()): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname === HUB_PATH) return hubGet(request, url, deps);
  if (url.pathname !== RELAY_PATH) return json({ error: "not-found" }, 404);
  if (url.searchParams.get("view") === "status") {
    return new Response(JSON.stringify({ ok: true, status: await publicStatus(deps) }), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
  }
  const signed = await requireSession(request, deps.desk);
  if (!signed.ok) return signed.response;
  if (url.searchParams.has("photo")) return withCookie(await photoAnswer(url, deps), signed);
  if ([...url.searchParams.keys()].length) return withCookie(json({ error: "bad-request" }, 400), signed);
  try {
    // Turned off, it reads as no Mac paired: no texts, no groups, no requests. The pairing itself is kept.
    const hub = deps.store && !deps.textsOff ? await deps.store.hub() : null;
    const priv = deps.store && !deps.textsOff ? (await deps.store.load()).state : { texts: null, requests: [] };
    const spent = deps.spend ? (await deps.spend.load().catch(() => ({ ledger: null }))).ledger : null;
    return withCookie(
      json({
        ok: true,
        status: await publicStatus(deps),
        ready: deps.store !== null && hubKey(deps.desk.deskKey) !== null,
        paired: hub !== null,
        pairedAt: hub?.pairedAt ?? null,
        lastSeen: hub?.lastSeen ?? null,
        unlockedUntil: await unlockedUntil(request, deps.desk.deskKey, signed.passkey.id, deps.now),
        texts: hub ? freshItems(priv.texts?.items ?? [], deps.now) : [],
        cards: hub ? (priv.texts?.cards ?? []) : [],
        older: hub ? olderWithin(priv.texts?.older ?? { count: 0, items: [] }, deps.now) : { count: 0, items: [] },
        scannedAt: hub ? (priv.texts?.scannedAt ?? null) : null,
        voice: hub ? (priv.texts?.voice ?? null) : null,
        // The one-to-one threads Relay set aside (#870): who, when, why from a closed list. No text.
        aside: hub ? (priv.texts?.aside ?? []).filter((a) => deps.now - a.since < OWED_WINDOW_MS) : [],
        textsAt: hub ? (priv.texts?.at ?? null) : null,
        // Whether tapbacks can go from the Mac (#888): BlueBubbles' Private API on or off, a state only.
        tapbacks: hub ? (priv.texts?.tapbacks ?? null) : null,
        // A tapback's text is which one and on which line ("love:1a2b3c4d"), never words.
        requests: priv.requests.map((e) => ({ rid: e.req.rid, kind: e.req.kind, thread: e.req.thread, text: e.req.kind === "send" || e.req.kind === "compose" || e.req.kind === "react" ? e.req.text : "", created: e.req.created, until: e.req.until, state: shownState(e, deps.now), ...(shownReason(e, deps.now) && { reason: shownReason(e, deps.now) }) })),
        spend: { usd: spent ? Math.round(monthSpend(spent, deps.now).usd * 10_000) / 10_000 : 0, budget: deps.budget },
      }),
      signed,
    );
  } catch {
    return withCookie(json({ error: "store" }, 502), signed);
  }
}

/** One contact photo for the passkey Desk (#642): only an id the paired Mac sent, sealed; never cached by the edge. */
async function photoAnswer(url: URL, deps: RelayRouteDeps): Promise<Response> {
  const id = url.searchParams.get("photo") ?? "";
  if ([...url.searchParams.keys()].length !== 1 || !PHOTO_ID.test(id) || !deps.store) return json({ error: "bad-request" }, 400);
  try {
    const index = readPhotoIndex(await deps.store.photoIndex());
    const png = index.ids[id] !== undefined ? await deps.store.photo(id) : null;
    if (!png) return json({ error: "not-found" }, 404);
    return new Response(Buffer.from(png), { headers: { "Content-Type": "image/png", "Cache-Control": "private, max-age=600", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox" } });
  } catch {
    return json({ error: "store" }, 502);
  }
}

/** The views the hub may call; the site gate (api/_site/gate.ts, HUB_POSTS and HUB_GETS) must open each one (#891). */
export const HUB_POST_VIEWS: readonly string[] = ["texts", "results", "sort", "draft", "learn", "unpair", "photo", "photos"];
export const HUB_GET_VIEWS: readonly string[] = ["skip", "requests", "photo-key"];

async function hubGet(request: Request, url: URL, deps: RelayRouteDeps): Promise<Response> {
  const view = url.searchParams.get("view");
  if ([...url.searchParams.keys()].length !== 1 || !HUB_GET_VIEWS.includes(view ?? "")) return json({ error: "bad-request" }, 400);
  if (!(await hubOf(request, deps)) || !deps.store) return json({ error: "unauthorized" }, 401);
  if (view === "skip") return json({ ok: true, terms: deps.skipTerms });
  if (view === "photo-key") return deps.photoKey ? json({ ok: true, key: deps.photoKey.toString("base64url") }) : json({ error: "not-set-up" }, 503);
  // Single-use: every waiting, unexpired request is handed out in the same conditional write that marks it taken.
  const now = deps.now;
  const taken = await update(deps.store, (s) => {
    const out: TextRequest[] = [];
    const requests = s.requests.map((e) => {
      if (e.state !== "waiting") return e;
      if (e.req.until <= now) return { ...e, state: "expired" as const };
      out.push(e.req);
      return { ...e, state: "taken" as const, takenAt: now };
    });
    return { next: { ...s, requests }, result: out };
  });
  return json({ ok: true, requests: taken ?? [] });
}

/* ── POST ── */

export async function POST(request: Request, deps: RelayRouteDeps = liveRelayDeps()): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname === HUB_PATH) return hubPost(request, url, deps);
  if (url.pathname === PAIR_PATH) return pairHub(request, deps);
  if (url.pathname !== RELAY_PATH) return json({ error: "not-found" }, 404);
  if (!(request.headers.get("content-type") ?? "").startsWith("application/json")) return json({ error: "bad-request" }, 415);
  const raw = await request.text().catch(() => "");
  if (raw.length > 16 * 1024) return json({ error: "too-big" }, 413);
  const signed = await requireSession(request, deps.desk);
  if (!signed.ok) return signed.response;
  let body: Record<string, unknown> | null = null;
  try {
    const got: unknown = JSON.parse(raw);
    body = got && typeof got === "object" && !Array.isArray(got) ? (got as Record<string, unknown>) : null;
  } catch {
    body = null;
  }
  const store = deps.store;
  const key = hubKey(deps.desk.deskKey);
  if (!store || !key || !deps.desk.store) return withCookie(json({ error: "not-set-up" }, 503), signed);
  const keep = [signed.cookie];
  const action = body?.action;

  if (action === "pair-code") {
    // Pairing hands a Mac the right to push the list and poll for sends, so it needs the send unlock, like a send.
    if ((await unlockedUntil(request, deps.desk.deskKey, signed.passkey.id, deps.now)) === null) return json({ error: "locked" }, 401, keep);
    // Never silently replaces a paired Mac: Unpair first.
    if (await store.hub()) return json({ error: "paired" }, 409, keep);
    const code = mintPairCode();
    const until = deps.now + PAIR_CODE_MS;
    await store.savePair({ codeHash: sha256(code), until, tries: 0 });
    return json({ ok: true, code: showCode(code), until }, 200, keep);
  }
  if (action === "unpair") {
    await store.saveHub(null);
    await store.savePair(null);
    await update(store, () => ({ next: { texts: null, requests: [] }, result: true }));
    await dropPhotos(store);
    await store.saveStatus(emptyRelayStatus(deps.now, "off"));
    return json({ ok: true }, 200, keep);
  }
  if (action === "unlock-options" || action === "unlock") return unlock(request, body ?? {}, signed, { ...deps.desk, store: deps.desk.store }, keep);
  if (action === "lock") return json({ ok: true }, 200, [clearUnlock(), ...keep]);

  const hub = await store.hub();
  if (!hub) return json({ error: "not-paired" }, 409, keep);
  const sendKey = sendKeyFor(key, hub.pairId);

  if (action === "send" || action === "resend") {
    // The unlock first: no send request without this device's fresh-passkey unlock for this very passkey.
    if ((await unlockedUntil(request, deps.desk.deskKey, signed.passkey.id, deps.now)) === null) return json({ error: "locked" }, 401, keep);
    const made = await update(store, (s) => {
      let fields: { thread: unknown; draftAt: unknown; text: unknown; reply?: unknown } = { thread: body?.thread, draftAt: body?.draftAt, text: body?.text, ...(body?.reply !== undefined && { reply: body.reply }) };
      if (action === "resend") {
        const old = typeof body?.rid === "string" && RID.test(body.rid) ? s.requests.find((e) => e.req.rid === body!.rid) : undefined;
        if (!old || !resendable(old, deps.now)) return { next: s, result: { error: "no-resend" as const } };
        fields = { thread: old.req.thread, draftAt: old.req.draftAt, text: old.req.text, ...(old.req.reply !== undefined && { reply: old.req.reply }) };
      }
      return makeRequest(s, sendKey, "send", fields, deps.now);
    });
    return requestAnswer(made, keep);
  }
  if (action === "react") {
    // A tapback (#888) reaches someone, so it is a send: this device's unlock first, as for a text.
    if ((await unlockedUntil(request, deps.desk.deskKey, signed.passkey.id, deps.now)) === null) return json({ error: "locked" }, 401, keep);
    const made = await update(store, (s) => makeTapback(s, sendKey, { thread: body?.thread, ref: body?.ref, tapback: body?.tapback }, deps.now));
    return requestAnswer(made, keep);
  }
  if (action === "compose") {
    // A new text Skippy was asked for (#536). It can't send, so it needs the session but not the unlock; the send that
    // may follow is the ordinary one above. The relay's rules and the privacy check run before anything is kept.
    const who = cleanWho(body?.who);
    const gist = cleanGist(body?.gist);
    if (!who || !gist) return json({ error: "bad-text" }, 400, keep);
    // No numbers, addresses, cards or keys in either (a name is the point of who, so names may pass).
    if (privateParts(`${who}\n${gist}`).some((k) => k !== "name")) return json({ error: "private" }, 422, keep);
    if (askRuled(who, gist, deps.skipTerms)) return json({ error: "off-limits" }, 422, keep);
    const made = await update(store, (s) => makeCompose(s, sendKey, { who, gist, card: body?.card, pick: body?.pick }, deps.now));
    if (made && !("error" in made)) return json({ ok: true, card: made.card, rid: made.rid, until: made.until }, 200, keep);
    return requestAnswer(made, keep);
  }
  if (action === "rescan" || action === "learn") {
    // The chores (#758): no thread, no text, can't send, so the session is enough. One waiting at a time.
    const made = await update(store, (s) => makeChore(s, sendKey, action, deps.now));
    return requestAnswer(made, keep);
  }
  if (action === "later" || action === "done" || action === "restyle" || action === "draft") {
    const made = await update(store, (s) => makeRequest(s, sendKey, action, { thread: body?.thread, draftAt: body?.draftAt ?? 0, text: action === "restyle" ? body?.text : "" }, deps.now));
    return requestAnswer(made, keep);
  }
  if (action === "back") {
    // "Bring back" (#870): a set-aside thread back in line. It can't send, so the session is enough.
    const made = await update(store, (s) => makeBack(s, sendKey, body?.thread, deps.now));
    return requestAnswer(made, keep);
  }
  return json({ error: "bad-request" }, 400, keep);
}

/** A "back" request (#870): only for a thread on the hub's set-aside list whose kind can come back (never a rule's). */
export function makeBack(s: PrivateState, sendKey: Buffer, thread: unknown, now: number): { next: PrivateState; result: Made } {
  const item = typeof thread === "string" ? s.texts?.aside?.find((a) => a.id === thread) : undefined;
  if (!item || !BACKABLE.includes(item.why)) return { next: s, result: { error: "no-thread" } };
  if (s.requests.some((e) => e.req.thread === item.id && e.req.kind === "back" && (shownState(e, now) === "waiting" || shownState(e, now) === "taken"))) return { next: s, result: { error: "busy" } };
  const fields = { rid: randomBytes(12).toString("hex"), kind: "back" as const, thread: item.id, draftAt: 0, text: "", until: now + REQUEST_MS };
  const req: TextRequest = { ...fields, created: now, sig: signRequest(sendKey, fields) };
  return { next: { ...s, requests: [...s.requests, { req, state: "waiting", takenAt: null, doneAt: null }] }, result: { rid: req.rid, until: req.until } };
}

/**
 * A tapback request (#888): one of the six, on one of their lines the Desk shows for a listed thread (owed, later, or a
 * group with its summary), by the line's ref, never Nikita's own line. Not while the Mac says the Private API is off.
 * One at a time per thread, like every kind but a send. Signed over the thread and "tapback:ref", 10 minutes.
 */
export function makeTapback(s: PrivateState, sendKey: Buffer, given: { thread: unknown; ref: unknown; tapback: unknown }, now: number): { next: PrivateState; result: Made } {
  const no = (error: Exclude<Made, { rid: string }>["error"]) => ({ next: s, result: { error } as Made });
  const item = typeof given.thread === "string" ? s.texts?.items.find((i) => i.id === given.thread) : undefined;
  if (!item || (item.state === "settled" && !(item.group && item.summary))) return no("no-thread");
  if (s.texts?.tapbacks === "off") return no("tapbacks-off");
  if (typeof given.tapback !== "string" || !(TAPBACKS as readonly string[]).includes(given.tapback)) return no("bad-text");
  const ref = typeof given.ref === "string" && LINE_REF.test(given.ref) ? given.ref : null;
  if (!ref || !item.messages?.some((m) => m.ref === ref && !m.me)) return no("no-line");
  if (s.requests.some((e) => e.req.thread === item.id && e.req.kind === "react" && (shownState(e, now) === "waiting" || shownState(e, now) === "taken"))) return no("busy");
  const fields = { rid: randomBytes(12).toString("hex"), kind: "react" as const, thread: item.id, draftAt: 0, text: tapbackText(given.tapback as Tapback, ref), until: now + REQUEST_MS };
  const req: TextRequest = { ...fields, created: now, sig: signRequest(sendKey, fields) };
  return { next: { ...s, requests: [...s.requests, { req, state: "waiting", takenAt: null, doneAt: null }] }, result: { rid: req.rid, until: req.until } };
}

type Made = { rid: string; until: number } | { error: "no-thread" | "changed" | "busy" | "bad-text" | "no-resend" | "no-line" | "tapbacks-off" };
type MadeCompose = { rid: string; until: number; card: string } | Extract<Made, { error: string }>;

function requestAnswer(made: Made | null, keep: string[]): Response {
  if (!made) return json({ error: "store" }, 502, keep);
  if ("error" in made) return json({ error: made.error }, made.error === "bad-text" ? 400 : 409, keep);
  return json({ ok: true, rid: made.rid, until: made.until }, 200, keep);
}

/**
 * One request, bound to a thread on the hub's latest list and to the draft it was made from, signed, 10 minutes.
 * The checks a send must pass on this side (the hub checks again on its own list).
 */
export function makeRequest(s: PrivateState, sendKey: Buffer, kind: RequestKind, given: { thread: unknown; draftAt: unknown; text: unknown; reply?: unknown }, now: number): { next: PrivateState; result: Made } {
  const no = (error: Exclude<Made, { rid: string }>["error"]) => ({ next: s, result: { error } as Made });
  if (kind === "compose" || kind === "react") return no("no-thread");
  const found: TextItem | undefined = typeof given.thread === "string" ? s.texts?.items.find((i) => i.id === given.thread) : undefined;
  // A card Skippy asked for (#536) takes a send (bound to its text's time, like a draft) or a "done" (dismiss), nothing else.
  const card: TextCard | undefined = !found && typeof given.thread === "string" ? s.texts?.cards?.find((c) => c.id === given.thread) : undefined;
  if (card && kind !== "send" && kind !== "done") return no("no-thread");
  const item = found ?? (card ? { id: card.id, group: false, state: card.state === "ready" ? ("owed" as const) : ("settled" as const), draft: card.draft } : undefined);
  if (!item) return no("no-thread");
  const draftAt = typeof given.draftAt === "number" && Number.isInteger(given.draftAt) ? given.draftAt : -1;
  const text = typeof given.text === "string" ? given.text.replace(/\r\n?/g, "\n").replace(/[\p{Cc}\p{Cf}]/gu, (c) => (c === "\n" ? "\n" : "")).trim() : "";
  // "Write for me" (#923): a one-to-one thread still owed; a group is never drafted for.
  if (kind === "draft" && (item.group || item.state === "settled")) return no("no-thread");
  if (kind === "send" || kind === "restyle") {
    // A group is never drafted for, so never restyled; it takes only Nikita's own typed words (#805), with no draft.
    if (item.group && (kind === "restyle" || draftAt !== 0)) return no("no-thread");
    if (!text || text.length > (kind === "send" ? SEND_MAX : DICTATED_MAX)) return no("bad-text");
  }
  if (kind === "send") {
    // A group shows on the Desk as settled with its summary (#758), and takes a send there; a one-to-one never.
    if (item.state === "settled" && !(item.group && "summary" in item && item.summary)) return no("no-thread");
    // Bound to the draft on screen: a newer draft (or none) since the Desk last read the list refuses it.
    if (draftAt !== (item.draft?.at ?? 0)) return no("changed");
    // A card that already went (or one being sent) takes no second send, whatever its state shows.
    if (card && s.requests.some((e) => e.req.thread === card.id && e.req.kind === "send" && shownState(e, now) === "sent")) return no("no-thread");
  }
  // An inline reply (#950): only a send, to one of their lines the Desk was shown for this thread, by its ref, and only
  // while the Mac's Private API is on (BlueBubbles sends a reply only through it). Signed with the rest.
  let reply: string | undefined;
  if (given.reply !== undefined && given.reply !== null) {
    if (kind !== "send" || card) return no("no-line");
    reply = typeof given.reply === "string" && LINE_REF.test(given.reply) ? given.reply : undefined;
    if (!reply || !found?.messages?.some((m) => m.ref === reply && !m.me)) return no("no-line");
    if (s.texts?.tapbacks === "off") return no("tapbacks-off");
  }
  // One of each kind at a time per thread, except a thread's sends (#870, multi-send, Nikita 2026-11-05): each is its
  // own single-use request, so a second may follow the first. A card still takes one.
  if (!(kind === "send" && !card) && s.requests.some((e) => e.req.thread === item.id && e.req.kind === kind && (shownState(e, now) === "waiting" || shownState(e, now) === "taken"))) return no("busy");
  const fields = { rid: randomBytes(12).toString("hex"), kind, thread: item.id, draftAt: kind === "send" ? draftAt : 0, text: kind === "send" || kind === "restyle" ? text : "", ...(reply && { reply }), until: now + REQUEST_MS };
  const req: TextRequest = { ...fields, created: now, sig: signRequest(sendKey, fields) };
  return { next: { ...s, requests: [...s.requests, { req, state: "waiting", takenAt: null, doneAt: null }] }, result: { rid: req.rid, until: req.until } };
}

/** A chore for the hub (#758): read every chat again, or learn the voice. A fresh id, no text, one of each kind at a time. */
export function makeChore(s: PrivateState, sendKey: Buffer, kind: "rescan" | "learn", now: number): { next: PrivateState; result: Made } {
  if (s.requests.some((e) => e.req.kind === kind && (shownState(e, now) === "waiting" || shownState(e, now) === "taken"))) return { next: s, result: { error: "busy" } };
  const fields = { rid: randomBytes(12).toString("hex"), kind, thread: randomBytes(8).toString("hex"), draftAt: 0, text: "", until: now + REQUEST_MS };
  const req: TextRequest = { ...fields, created: now, sig: signRequest(sendKey, fields) };
  return { next: { ...s, requests: [...s.requests, { req, state: "waiting", takenAt: null, doneAt: null }] }, result: { rid: req.rid, until: req.until } };
}

/** The most new-text asks waiting for the Mac at once. */
export const MAX_COMPOSING = 3;

/**
 * A compose request (#536): a new card id (or, for a pick, the card that offered the choice), who and the gist, signed,
 * 10 minutes, like every request. The hub writes the card; this side keeps only the request.
 */
export function makeCompose(s: PrivateState, sendKey: Buffer, given: { who: string; gist: string; card?: unknown; pick?: unknown }, now: number): { next: PrivateState; result: MadeCompose } {
  const no = (error: Exclude<Made, { rid: string }>["error"]) => ({ next: s, result: { error } as MadeCompose });
  let thread = randomBytes(8).toString("hex");
  let who = given.who;
  if (given.card !== undefined || given.pick !== undefined) {
    // One of a card's choices: the same card, and the hub's own id for that choice, never a handle from the browser.
    const card = typeof given.card === "string" ? s.texts?.cards?.find((c) => c.id === given.card) : undefined;
    if (!card || card.state !== "choices" || typeof given.pick !== "string" || !card.choices.some((c) => c.pick === given.pick)) return no("no-thread");
    thread = card.id;
    who = `pick:${given.pick}`;
  }
  const open = s.requests.filter((e) => e.req.kind === "compose" && (shownState(e, now) === "waiting" || shownState(e, now) === "taken"));
  if (open.length >= MAX_COMPOSING || open.some((e) => e.req.thread === thread) || (s.texts?.cards?.length ?? 0) >= MAX_CARDS * 2) return no("busy");
  const fields = { rid: randomBytes(12).toString("hex"), kind: "compose" as const, thread, draftAt: 0, text: given.gist, who, until: now + REQUEST_MS };
  const req: TextRequest = { ...fields, created: now, sig: signRequest(sendKey, fields) };
  return { next: { ...s, requests: [...s.requests, { req, state: "waiting", takenAt: null, doneAt: null }] }, result: { rid: req.rid, until: req.until, card: thread } };
}

/** The step-up for the send unlock, the Keys form's way (api/_keys/route.ts): this passkey, fresh, once. */
async function unlock(request: Request, body: Record<string, unknown>, signed: Extract<Signed, { ok: true }>, desk: DeskDeps & { store: AuthStore }, keep: string[]): Promise<Response> {
  const url = new URL(request.url);
  const origin = url.origin;
  const rpID = url.hostname;
  const challengeKey = await deskKeyFor(desk.deskKey, "challenge");
  const signin = await Gate.open(desk.store, "signin", addressOf(request), await deskKeyFor(desk.deskKey, "client"), desk.now);
  const wait = signin.wait();
  if (wait > 0) return json({ error: "locked-out", wait: Math.ceil(wait / 1000) }, 429, keep);
  const p = signed.passkey;
  if (body.action === "unlock-options") {
    const options = await generateAuthenticationOptions({ rpID, userVerification: "required", timeout: STEPUP_S * 1000, allowCredentials: [{ id: p.id, ...(p.transports && { transports: p.transports as never }) }] });
    const challenge = cookie(CHALLENGE_COOKIE.relay, signToken(challengeKey, { t: "relay", ch: options.challenge, e: Math.floor(desk.now / 1000) + STEPUP_S }), STEPUP_S);
    return json(options, 200, [challenge, ...keep]);
  }
  const clearChallenge = cookie(CHALLENGE_COOKIE.relay, "", 0);
  const challenge = challengeOf(challengeKey, readCookie(request, CHALLENGE_COOKIE.relay), "relay", desk.now);
  const checked = challenge && !signin.spent(challenge.ch) ? await checkAssertion({ response: body.response as AuthenticationResponseJSON | undefined, challenge: challenge.ch, origin, rpID, passkey: p }) : { ok: false as const };
  // Spent before anything acts on it, atomically: of two requests racing with one answer, only one gets past here.
  const claimed = checked.ok && challenge ? await signin.claim(challenge.ch, challenge.e * 1000) : false;
  if (!checked.ok || !challenge || !claimed) {
    await signin.fail();
    return json({ error: "step-up" }, 401, [clearChallenge, ...keep]);
  }
  await signin.pass(challenge.ch, challenge.e * 1000);
  const list = await desk.store.passkeys();
  await desk.store.savePasskeys(list.map((k) => (k.id === p.id ? { ...k, counter: checked.counter } : k)));
  const { cookie: unlockSet, until } = await unlockCookie(desk.deskKey, p.id, desk.now);
  return json({ ok: true, unlockedUntil: until }, 200, [clearChallenge, unlockSet, ...keep]);
}

/** The installer's trade: an open pair code for the hub's token and send key, once. */
async function pairHub(request: Request, deps: RelayRouteDeps): Promise<Response> {
  if (!(request.headers.get("content-type") ?? "").startsWith("application/json")) return json({ error: "bad-request" }, 415);
  // A page in a browser can't pair: the installer sends no Origin.
  if (request.headers.get("origin")) return json({ error: "cross-site" }, 403);
  const raw = await request.text().catch(() => "");
  if (raw.length > 256) return json({ error: "bad-request" }, 413);
  let code: string | null;
  try {
    code = normalCode((JSON.parse(raw) as { code?: unknown }).code);
  } catch {
    code = null;
  }
  const store = deps.store;
  if (!store || !hubKey(deps.desk.deskKey)) return json({ error: "not-set-up" }, 503);
  const open = await store.pair();
  if (!open || open.until <= deps.now || open.tries >= PAIR_TRIES) {
    if (open) await store.savePair(null);
    return json({ error: "no-code" }, 404);
  }
  if (!code || !sameHash(sha256(code), open.codeHash)) {
    const tries = open.tries + 1;
    await store.savePair(tries >= PAIR_TRIES ? null : { ...open, tries });
    return json({ error: "wrong-code", left: Math.max(0, PAIR_TRIES - tries) }, 403);
  }
  const minted = mintPairing(deps.desk.deskKey);
  if (!minted) return json({ error: "not-set-up" }, 503);
  await store.savePair(null);
  await store.saveHub({ pairId: minted.pairId, tokenHash: sha256(minted.token), pairedAt: deps.now, lastSeen: null });
  // A new pairing starts with an empty list: nothing of an earlier Mac carries over, its photos included.
  await update(store, () => ({ next: { texts: null, requests: [] }, result: true }));
  await dropPhotos(store);
  return json({ ok: true, token: minted.token, sendKey: minted.sendKey });
}

async function hubPost(request: Request, url: URL, deps: RelayRouteDeps): Promise<Response> {
  if (!(request.headers.get("content-type") ?? "").startsWith("application/json")) return json({ error: "bad-request" }, 415);
  const view = url.searchParams.get("view");
  if ([...url.searchParams.keys()].length > 1 || (url.search && !HUB_POST_VIEWS.includes(view ?? ""))) return json({ error: "bad-request" }, 400);
  if (!(await hubOf(request, deps)) || !deps.store) return json({ error: "unauthorized" }, 401);
  const store = deps.store;
  const raw = await request.text().catch(() => "");

  if (!view) {
    const read = parseRelayStatus(raw);
    if (!read.ok) return json({ error: "refused", problems: read.problems }, 422);
    const before = await store.status().catch(() => null);
    await store.saveStatus(read.status);
    const hub = await store.hub();
    if (hub) await store.saveHub({ ...hub, lastSeen: deps.now }).catch(() => undefined);
    // Dialtone's nudge: once, when the nudge time the hub last reported has passed; a count, never in quiet hours, and never
    // while the texts line is turned off (the hub may still be running and reporting on the Mac).
    const s = read.status;
    if (!deps.textsOff && before?.nextNudgeAt && before.nextNudgeAt <= s.at && s.owed > 0 && s.hub === "listening" && !isQuiet(deps.now)) await deps.ping(relayPing(s.owed)).catch(() => 0);
    return json({ ok: true });
  }

  if (view === "unpair") {
    // The wipe on the Mac (`relay wipe`): the hub forgets itself on the site too. Its token stops working, and the
    // list and the requests go, as with Unpair on the Desk.
    await store.saveHub(null);
    await update(store, () => ({ next: { texts: null, requests: [] }, result: true }));
    await dropPhotos(store);
    await store.saveStatus(emptyRelayStatus(deps.now, "wiped"));
    return json({ ok: true });
  }

  if (view === "photos") {
    // The ids the Mac has now and the email map: a photo the Mac no longer has is deleted here.
    if (raw.length > MAX_PHOTOS_BYTES) return json({ error: "too-big" }, 413);
    let list: ReturnType<typeof readPhotoList>;
    try {
      list = readPhotoList(JSON.parse(raw));
    } catch {
      list = null;
    }
    if (!list) return json({ error: "refused" }, 422);
    const before = readPhotoIndex(await store.photoIndex().catch(() => null));
    const keep = new Set(list.keep);
    for (const id of Object.keys(before.ids)) if (!keep.has(id)) await store.dropPhoto(id).catch(() => undefined);
    const ids: Record<string, number> = {};
    for (const id of list.keep) if (before.ids[id] !== undefined) ids[id] = before.ids[id]!;
    const emails: Record<string, string> = {};
    for (const [k, p] of list.emails) if (ids[p] !== undefined) emails[k] = p;
    await store.savePhotoIndex({ ids, emails, at: deps.now });
    return json({ ok: true, have: Object.keys(ids) });
  }

  if (raw.length > (view === "learn" ? MAX_LEARN_BYTES : MAX_TEXTS_BYTES)) return json({ error: "too-big" }, 413);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: "bad-request" }, 400);
  }

  if (view === "photo") {
    // One photo: an opaque id and a PNG, cleaned again here (only the image chunks, small), sealed at rest.
    const o = body as { id?: unknown; png?: unknown } | null;
    if (!o || typeof o !== "object" || Object.keys(o).some((k) => k !== "id" && k !== "png") || typeof o.id !== "string" || !PHOTO_ID.test(o.id) || typeof o.png !== "string" || o.png.length > 80_000) return json({ error: "refused" }, 422);
    const png = cleanPng(new Uint8Array(Buffer.from(o.png, "base64")));
    if (!png) return json({ error: "refused" }, 422);
    const index = readPhotoIndex(await store.photoIndex().catch(() => null));
    if (index.ids[o.id] === undefined && Object.keys(index.ids).length >= MAX_PHOTOS) return json({ error: "full" }, 409);
    await store.savePhoto(o.id, png);
    await store.savePhotoIndex({ ...(Object.keys(index.ids).length ? index : emptyPhotoIndex()), ids: { ...index.ids, [o.id]: deps.now }, at: deps.now });
    return json({ ok: true });
  }

  if (view === "texts") {
    const texts = readTextsView(body, deps.now);
    if (!texts) return json({ error: "refused" }, 422);
    await update(store, (s) => ({ next: { ...s, texts }, result: true }));
    return json({ ok: true });
  }

  if (view === "results") {
    const list = (body as { results?: unknown })?.results;
    if (!Array.isArray(list) || list.length > 50) return json({ error: "bad-request" }, 400);
    const results = new Map<string, { result: RequestResult; reason?: Reason }>();
    for (const r of list as Record<string, unknown>[]) {
      if (typeof r?.rid !== "string" || !RID.test(r.rid) || !(RESULTS as readonly string[]).includes(r.result as string)) continue;
      // A reason only with a refusal or a failure, and only a code from the closed list (#767): never words from the Mac.
      const reason = r.result === "refused" || r.result === "failed" ? readReason(r.reason) : undefined;
      results.set(r.rid, { result: r.result as RequestResult, ...(reason && { reason }) });
    }
    // Only a request the hub took, once: a result for anything else changes nothing.
    await update(store, (s) => ({
      next: {
        ...s,
        requests: s.requests.map((e) => {
          const got = e.state === "taken" ? results.get(e.req.rid) : undefined;
          return got ? { ...e, state: got.result, doneAt: deps.now, ...(got.reason && { reason: got.reason }) } : e;
        }),
      },
      result: true,
    }));
    return json({ ok: true });
  }

  if (view === "learn") return learnCall(body, deps);

  // A model call: the hub's placeholdered snippet, read again, trimmed, under the texts line's own cap. The worst case
  // is reserved on the ledger before the call (a conditional write), then settled to the real cost.
  if (!deps.claude || !deps.spend) return json({ error: "not-set-up" }, 503);
  const spend = deps.spend;
  const sortInput = view === "sort" ? readSortInput(body) : null;
  // A new text (#536) comes on the draft view with `intent` in place of thread lines; the rules run here too.
  const composing = view === "draft" && !!body && typeof body === "object" && "intent" in body;
  const composeInput = composing ? readComposeInput(body) : null;
  if (composeInput && askRuled("", composeInput.intent, deps.skipTerms)) return json({ error: "bad-request" }, 400);
  const draftInput = view === "draft" && !composing ? readDraftInput(body) : null;
  if (!sortInput && !draftInput && !composeInput) return json({ error: "bad-request" }, 400);
  const model = sortInput ? SORT_MODEL : DRAFT_MODEL;
  if (!(await reserveSpend(spend, model, deps.budget, deps.now).catch(() => false))) return json({ ok: false, paused: true });
  const provider = claudeProvider(deps.claude);
  try {
    const got = sortInput ? await provider.sort(sortInput) : composeInput ? await provider.compose(composeInput) : await provider.draft(draftInput!);
    await settleSpend(spend, model, got.usage, deps.now).catch(() => undefined);
    return json({ ok: true, answer: got.answer });
  } catch (e) {
    // Released only when Anthropic answered with an error status (not billed). A timeout or a dropped connection may
    // have been billed, so its reservation (the worst case) stays on the ledger.
    if (typeof (e as { status?: unknown } | null)?.status === "number") await settleSpend(spend, model, null, deps.now).catch(() => undefined);
    return json({ error: "model" }, 502);
  }
}

/**
 * "Learn from my texts" (#758): the hub's sample, read again against its caps, every text through the rules once more
 * (one a rule matches is dropped), then one Sonnet call with LEARN_CEILING reserved first and settled to the real
 * cost. Nothing of the sample is stored or logged; the answer goes back checked, with what the call cost.
 */
async function learnCall(body: unknown, deps: RelayRouteDeps): Promise<Response> {
  if (!deps.claude || !deps.spend) return json({ error: "not-set-up" }, 503);
  const input = readLearnInput(body);
  if (!input) return json({ error: "bad-request" }, 400);
  const clean = { contacts: input.contacts.map((c) => ({ label: c.label, texts: c.texts.filter((t) => !askRuled("", t, deps.skipTerms)) })).filter((c) => c.texts.length) };
  if (!clean.contacts.length) return json({ error: "bad-request" }, 400);
  const spend = deps.spend;
  if (!(await reserveSpend(spend, DRAFT_MODEL, deps.budget, deps.now, LEARN_CEILING).catch(() => false))) return json({ ok: false, paused: true });
  try {
    const { answer, usage } = await deps.claude(learnRequest(clean));
    await settleSpend(spend, DRAFT_MODEL, usage, deps.now, LEARN_CEILING).catch(() => undefined);
    // Checked here, in the model's own shape, and again on the Mac.
    const a = readLearn(answer, clean.contacts.map((c) => c.label));
    return json({ ok: true, answer: a && { traits: a.traits, family: a.tones.family, friends: a.tones.friends, work: a.tones.work, relations: a.relations }, usd: Math.round(costFor(DRAFT_MODEL, usage) * 10_000) / 10_000 });
  } catch (e) {
    if (typeof (e as { status?: unknown } | null)?.status === "number") await settleSpend(spend, DRAFT_MODEL, null, deps.now, LEARN_CEILING).catch(() => undefined);
    return json({ error: "model" }, 502);
  }
}
