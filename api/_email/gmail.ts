/**
 * Gmail (#263, docs/GMAIL.md): Google's OAuth 2.0 web flow for `gmail.readonly` and, since #615, `gmail.send`, and the
 * Gmail API calls the agent makes. Nothing here can label, archive or delete: no scope that allows it is ever accepted.
 * The reads are GETs to the profile, the history, the catch-up list and one message. The one write is a reply Nikita
 * confirmed on the Desk (sendReply, below), and only when they granted gmail.send.
 *
 *   GET users/me/profile                 the mailbox's current history id (the first check starts there) and its own address
 *   GET users/me/threads/{id}            headers only (From): who started a thread, when Nikita keeps a priority list (#522)
 *   GET users/me/history                 what changed since a history id: the minute check, free of Claude
 *   GET users/me/messages?q=…            once per connection: the unread inbox mail of the last 48 hours (#323)
 *   GET users/me/messages/{id}           one new inbox mail, read only to sort it
 *   POST users/me/messages/send          a reply on its thread, after Nikita's yes and the undo window (#615)
 *
 * `fetcher` is passed in everywhere, so the tests never touch the network.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import { CATCH_UP_MAX } from "./types.js";

export type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

export const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
export const TOKEN_URL = "https://oauth2.googleapis.com/token";
export const REVOKE_URL = "https://oauth2.googleapis.com/revoke";
export const GMAIL_API = "https://gmail.googleapis.com/gmail/v1/users/me";
/** Reading: Gmail itself refuses a send, a label change or a delete with it. */
export const GMAIL_SCOPE = "https://www.googleapis.com/auth/gmail.readonly";
/** Sending only (#615): it can't read, label, archive or delete. Asked for beside gmail.readonly; optional in a grant. */
export const GMAIL_SEND_SCOPE = "https://www.googleapis.com/auth/gmail.send";

const TIMEOUT_MS = 10_000;
const MAX_BYTES = 3_000_000;

export interface OAuthClient {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

/** Google refused the refresh token (revoked, expired, or the app is still in Testing and a week passed). */
export class TokenRefusedError extends Error {
  constructor() {
    super("gmail token refused");
    this.name = "TokenRefusedError";
  }
}

/** Gmail's history id is too old to list from (a 404): start again from the mailbox's current one. */
export class HistoryGoneError extends Error {
  constructor() {
    super("gmail history gone");
    this.name = "HistoryGoneError";
  }
}

/** Where Connect Gmail sends the browser: Google's consent page for gmail.readonly and gmail.send, offline, asking every time. */
export function authUrl(client: Pick<OAuthClient, "clientId" | "redirectUri">, state: string): string {
  const q = new URLSearchParams({
    client_id: client.clientId,
    redirect_uri: client.redirectUri,
    response_type: "code",
    scope: `${GMAIL_SCOPE} ${GMAIL_SEND_SCOPE}`,
    access_type: "offline",
    // Always show consent, so Google always hands back a refresh token (it only does on consent).
    prompt: "consent",
    include_granted_scopes: "false",
    state,
  });
  return `${AUTH_URL}?${q.toString()}`;
}

async function readBody(res: Response): Promise<unknown> {
  const text = await res.text();
  if (text.length > MAX_BYTES) throw new Error("gmail answer too big");
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

async function postForm(fetcher: Fetcher, url: string, form: Record<string, string>): Promise<{ status: number; body: unknown }> {
  const res = await fetcher(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams(form).toString(),
    signal: AbortSignal.timeout(TIMEOUT_MS),
    redirect: "error",
  });
  return { status: res.status, body: await readBody(res) };
}

/** The only scopes a grant may hold: read, and optionally send. */
const GRANT_ALLOWED: ReadonlySet<string> = new Set([GMAIL_SCOPE, GMAIL_SEND_SCOPE]);

/**
 * Trades the callback's one-time code for tokens. Takes the grant only when Google granted gmail.readonly, maybe
 * gmail.send, and no other Gmail scope (nothing that could label, archive or delete); anything else is refused (and the
 * access it came with simply expires). `send` says whether Nikita granted sending.
 */
export async function exchangeCode(fetcher: Fetcher, client: OAuthClient, code: string): Promise<{ refresh: string; send: boolean }> {
  const { status, body } = await postForm(fetcher, TOKEN_URL, {
    code,
    client_id: client.clientId,
    client_secret: client.clientSecret,
    redirect_uri: client.redirectUri,
    grant_type: "authorization_code",
  });
  const b = (body ?? {}) as Record<string, unknown>;
  if (status !== 200 || typeof b.refresh_token !== "string" || !b.refresh_token) throw new Error(`gmail code exchange ${status}`);
  const scopes = typeof b.scope === "string" ? b.scope.split(/\s+/).filter(Boolean) : [];
  // An exact allowlist: every granted scope must be one of these two strings, so nothing wider (modify, labels, full
  // mail, or any other API) can ride along on the grant.
  if (!scopes.includes(GMAIL_SCOPE) || scopes.some((s) => !GRANT_ALLOWED.has(s))) {
    throw new Error("gmail scope not allowed");
  }
  return { refresh: b.refresh_token, send: scopes.includes(GMAIL_SEND_SCOPE) };
}

/** A short-lived access token from the refresh token. TokenRefusedError when Google says the grant is gone. */
export async function accessToken(fetcher: Fetcher, client: Pick<OAuthClient, "clientId" | "clientSecret">, refresh: string): Promise<string> {
  const { status, body } = await postForm(fetcher, TOKEN_URL, { client_id: client.clientId, client_secret: client.clientSecret, refresh_token: refresh, grant_type: "refresh_token" });
  const b = (body ?? {}) as Record<string, unknown>;
  if (status === 400 || status === 401) {
    if (b.error === "invalid_grant" || b.error === "unauthorized_client") throw new TokenRefusedError();
  }
  if (status !== 200 || typeof b.access_token !== "string") throw new Error(`gmail token ${status}`);
  return b.access_token;
}

/** Tells Google to forget the grant (Disconnect on the Desk). Best effort. */
export async function revoke(fetcher: Fetcher, refresh: string): Promise<void> {
  await postForm(fetcher, REVOKE_URL, { token: refresh }).catch(() => undefined);
}

async function gmailGet(fetcher: Fetcher, token: string, path: string, query?: URLSearchParams): Promise<unknown> {
  const qs = query?.toString();
  const res = await fetcher(`${GMAIL_API}${path}${qs ? `?${qs}` : ""}`, {
    method: "GET",
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    redirect: "error",
  });
  if (res.status === 401) throw new TokenRefusedError();
  if (res.status === 404 && path === "/history") throw new HistoryGoneError();
  if (!res.ok) throw new Error(`gmail ${res.status}`);
  return readBody(res);
}

/** The mailbox's current history id. */
export async function currentHistoryId(fetcher: Fetcher, token: string): Promise<string> {
  const b = (await gmailGet(fetcher, token, "/profile")) as Record<string, unknown> | null;
  const id = b?.historyId;
  if (typeof id !== "string" && typeof id !== "number") throw new Error("gmail profile without history id");
  return String(id);
}

export interface HistoryPage {
  history?: { id?: string; messagesAdded?: { message?: { id?: string; labelIds?: string[] } }[] }[];
  historyId?: string;
  nextPageToken?: string;
}

/** Every page of history since `start`: messages added to the inbox only. At most `maxPages` pages. */
export async function historySince(fetcher: Fetcher, token: string, start: string, maxPages = 5): Promise<HistoryPage[]> {
  const pages: HistoryPage[] = [];
  let pageToken: string | undefined;
  for (let i = 0; i < maxPages; i++) {
    const q = new URLSearchParams({ startHistoryId: start, historyTypes: "messageAdded", labelId: "INBOX", maxResults: "100" });
    if (pageToken) q.set("pageToken", pageToken);
    const page = ((await gmailGet(fetcher, token, "/history", q)) ?? {}) as HistoryPage;
    pages.push(page);
    pageToken = typeof page.nextPageToken === "string" ? page.nextPageToken : undefined;
    if (!pageToken) break;
  }
  return pages;
}

const MESSAGE_ID = /^[0-9a-f]{6,32}$/;
/** Labels that make an added message not new inbox mail for Nikita. */
const NOT_NEW = new Set(["DRAFT", "SENT", "SPAM", "TRASH", "CHAT"]);

/**
 * The history diff: the ids of messages newly added to the inbox, oldest first, each once, leaving out anything
 * already seen and anything Nikita sent or drafted himself. Pure, so it is tested on its own.
 */
export function newInboxIds(pages: HistoryPage[], seen: Iterable<string>): string[] {
  const skip = new Set(seen);
  const out: string[] = [];
  for (const page of pages) {
    for (const h of page.history ?? []) {
      for (const added of h.messagesAdded ?? []) {
        const m = added.message;
        const id = m?.id;
        if (typeof id !== "string" || !MESSAGE_ID.test(id) || skip.has(id)) continue;
        const labels = Array.isArray(m?.labelIds) ? m.labelIds : [];
        if (!labels.includes("INBOX") || labels.some((l) => NOT_NEW.has(l))) continue;
        skip.add(id);
        out.push(id);
      }
    }
  }
  return out;
}

/** The newest history id the pages report, to start the next check from. */
export function lastHistoryId(pages: HistoryPage[], fallback: string): string {
  let best = fallback;
  for (const p of pages) if (typeof p.historyId === "string" && /^\d+$/.test(p.historyId) && BigInt(p.historyId) > BigInt(best)) best = p.historyId;
  return best;
}

/** The catch-up's search (#323): unread inbox mail from the last two days. */
export const CATCH_UP_QUERY = "in:inbox is:unread newer_than:2d";

/** The ids of the unread inbox mail of the last 48 hours, newest first, at most CATCH_UP_MAX: ids only. */
export async function catchUpIds(fetcher: Fetcher, token: string): Promise<string[]> {
  const b = (await gmailGet(fetcher, token, "/messages", new URLSearchParams({ q: CATCH_UP_QUERY, maxResults: String(CATCH_UP_MAX) }))) as { messages?: { id?: unknown }[] } | null;
  const out: string[] = [];
  for (const m of b?.messages ?? []) {
    if (typeof m?.id === "string" && MESSAGE_ID.test(m.id) && !out.includes(m.id)) out.push(m.id);
    if (out.length >= CATCH_UP_MAX) break;
  }
  return out;
}

/** The ids of the mail matching a fixed search, oldest first (#1353, the package shelf's first look). */
export async function searchIds(fetcher: Fetcher, token: string, q: string, max: number): Promise<string[]> {
  const b = (await gmailGet(fetcher, token, "/messages", new URLSearchParams({ q, maxResults: String(max) }))) as { messages?: { id?: unknown }[] } | null;
  return (b?.messages ?? []).map((m) => m?.id).filter((id): id is string => typeof id === "string" && MESSAGE_ID.test(id)).slice(0, max).reverse();
}

/** The ids of Nikita's own sent mail matching `q` (#615, the style profile), newest first: ids only. */
export async function sentIds(fetcher: Fetcher, token: string, q: string, max: number): Promise<string[]> {
  const b = (await gmailGet(fetcher, token, "/messages", new URLSearchParams({ q, labelIds: "SENT", maxResults: String(max) }))) as { messages?: { id?: unknown }[] } | null;
  return (b?.messages ?? []).map((m) => m?.id).filter((id): id is string => typeof id === "string" && MESSAGE_ID.test(id)).slice(0, max);
}

/** One message, fully. */
export async function readMessageRaw(fetcher: Fetcher, token: string, id: string): Promise<unknown> {
  if (!MESSAGE_ID.test(id)) throw new Error("not a message id");
  return gmailGet(fetcher, token, `/messages/${id}`, new URLSearchParams({ format: "full" }));
}

/* ── reading a message into something small and safe to sort ── */

/** The most body text that ever goes to a model. */
export const BODY_MAX = 2_500;

export interface MailForSort {
  id: string;
  at: number;
  from: string;
  /** The sender's address's domain only ("example.com"), a hint for the sort. */
  fromDomain: string;
  /** The sender's address, lower-cased, for the filters only (./filter.ts); never sent to a model. */
  fromAddress: string;
  subject: string;
  /** Plain text, links taken out, trimmed to BODY_MAX. */
  body: string;
  /** Gmail filed it under Promotions or Social: sorted as noise without a model. */
  promo: boolean;
  /** A List-Unsubscribe header: a mailing list. */
  bulk: boolean;
  /** Gmail's thread id, to look at who started the thread (#522). */
  threadId?: string;
  /** Every address on the To line, lower-cased, for the filters only; never sent to a model. */
  to?: string[];
  /** A calendar invite (#642): its iCal UID when it carries one, "" when only its subject says so; undefined otherwise. Never sent to a model. */
  invite?: string;
}

/** Subjects calendar apps give invitations and their updates. */
export const INVITE_SUBJECT = /^(?:(?:updated |new |canceled |cancelled )?(?:invitation|event)(?: from google calendar)?:|invitation:|(?:accepted|declined|tentatively accepted|tentative):|updated invitation with note:)/i;

interface Part {
  mimeType?: string;
  body?: { data?: string; size?: number };
  parts?: Part[];
  headers?: { name?: string; value?: string }[];
}

const b64 = (s: string) => Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");

function findPart(p: Part | undefined, type: string, depth = 0): string | null {
  if (!p || depth > 6) return null;
  if (p.mimeType === type && typeof p.body?.data === "string") return b64(p.body.data);
  for (const c of p.parts ?? []) {
    const got = findPart(c, type, depth + 1);
    if (got !== null) return got;
  }
  return null;
}

/** The entities mail text uses, decoded in one pass so "&amp;lt;" stays "&lt;" (any other entity becomes a space). */
const ENTITIES: Readonly<Record<string, string>> = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", apos: "'" };

/**
 * Mail text made plain and safe to quote: HTML tags and entities gone, every link and bare address of a web page
 * replaced by "[link]", invisible characters dropped, whitespace folded, trimmed to `max`.
 */
export function plainMail(raw: string, max = BODY_MAX): string {
  const text = raw
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/p>|<\/div>|<\/li>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(#?\w{1,8});/g, (_, e: string) => ENTITIES[e.toLowerCase()] ?? " ")
    .replace(/\p{Cf}/gu, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\b(?:https?|ftp|mailto|javascript|data|vbscript):\S*/gi, "[link]")
    .replace(/\bwww\.\S+/gi, "[link]")
    .replace(/(?:\[link\][\s,]*){2,}/g, "[link] ")
    .replace(/^>.*$/gm, "")
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/** "Sam Reyes <sam@example.com>" → "Sam Reyes"; a bare address stays itself. Never more than 80 characters. */
export function senderName(header: string): string {
  const m = /^\s*"?([^"<]*?)"?\s*<[^>]+>\s*$/.exec(header);
  const name = (m?.[1] ?? "").trim();
  return plainMail(name || header.replace(/[<>]/g, "").trim(), 80);
}

export function senderAddress(header: string): string {
  const m = /([A-Za-z0-9._%+'-]{1,64}@[A-Za-z0-9.-]+\.[A-Za-z]{2,24})/.exec(header);
  return (m?.[1] ?? "").toLowerCase().slice(0, 120);
}

export function senderDomain(header: string): string {
  const m = /@([A-Za-z0-9.-]+\.[A-Za-z]{2,24})/.exec(header);
  return (m?.[1] ?? "").toLowerCase().slice(0, 80);
}

/** A Gmail message's whole body as plain text, untrimmed (up to 200,000 characters): for the private skip list only. */
export function fullBody(raw: unknown): string {
  const m = raw as { snippet?: unknown; payload?: Part } | null;
  if (!m) return "";
  const text = findPart(m.payload, "text/plain") ?? findPart(m.payload, "text/html") ?? (typeof m.snippet === "string" ? m.snippet : "");
  return plainMail(text, 200_000);
}

/** A Gmail message's body as it was sent, links and tags and all (up to 300,000 characters): for reading a link's own number by rule. */
export function bodyWithLinks(raw: unknown): string {
  const p = (raw as { payload?: Part } | null)?.payload;
  return (findPart(p, "text/plain") ?? findPart(p, "text/html") ?? "").slice(0, 300_000);
}

/** A Gmail message (format=full) as the sort needs it; null when it isn't one. */
export function readMessage(raw: unknown): MailForSort | null {
  const m = raw as { id?: unknown; internalDate?: unknown; labelIds?: unknown; snippet?: unknown; payload?: Part } | null;
  if (!m || typeof m.id !== "string" || !MESSAGE_ID.test(m.id)) return null;
  const headers = new Map<string, string>();
  for (const h of m.payload?.headers ?? []) if (h.name && typeof h.value === "string") headers.set(h.name.toLowerCase(), h.value);
  const labels = Array.isArray(m.labelIds) ? (m.labelIds as unknown[]).filter((l): l is string => typeof l === "string") : [];
  const plain = findPart(m.payload, "text/plain");
  const html = plain === null ? findPart(m.payload, "text/html") : null;
  const body = plainMail(plain ?? html ?? (typeof m.snippet === "string" ? m.snippet : ""));
  const from = headers.get("from") ?? "";
  const at = Number(m.internalDate);
  return {
    id: m.id,
    at: Number.isFinite(at) && at > 0 ? at : Date.now(),
    from: senderName(from) || "Unknown sender",
    fromDomain: senderDomain(from),
    fromAddress: senderAddress(from),
    subject: plainMail(headers.get("subject") ?? "(no subject)", 160),
    body,
    promo: labels.includes("CATEGORY_PROMOTIONS") || labels.includes("CATEGORY_SOCIAL"),
    bulk: headers.has("list-unsubscribe"),
    ...(typeof (m as { threadId?: unknown }).threadId === "string" && MESSAGE_ID.test((m as { threadId: string }).threadId) && { threadId: (m as { threadId: string }).threadId }),
    to: [...(headers.get("to") ?? "").matchAll(/([A-Za-z0-9._%+'-]{1,64}@[A-Za-z0-9.-]+\.[A-Za-z]{2,24})/g)].map((x) => x[1]!.toLowerCase()),
    ...inviteOf(m.payload, headers.get("subject") ?? ""),
  };
}

/** A calendar invite's UID from its text/calendar part, or "" when only the subject says it is one (#642). */
export function inviteOf(payload: Part | undefined, subject: string): { invite?: string } {
  const ics = findPart(payload, "text/calendar") ?? findPart(payload, "application/ics");
  const uid = ics ? /^UID[^:\r\n]*:([^\r\n]{1,300})/m.exec(ics)?.[1]?.trim() : undefined;
  if (uid) return { invite: uid };
  return ics || INVITE_SUBJECT.test(subject.trim()) ? { invite: "" } : {};
}

/** One header of a Gmail message, or "". */
export function headerOf(raw: unknown, name: string): string {
  const h = (raw as { payload?: Part } | null)?.payload?.headers?.find((x) => x.name?.toLowerCase() === name);
  return typeof h?.value === "string" ? h.value : "";
}

/** One message of a thread as the closing check sees it: metadata only (#642). */
export interface ThreadMessage {
  id: string;
  at: number;
  /** Nikita sent it (Gmail's SENT label). */
  sent: boolean;
  /** Gmail's own snippet, made plain: only ever Nikita's own reply goes on, to Dialtone, as context. */
  snippet: string;
}

/** A thread's messages, oldest first: ids, times, who sent them and Gmail's snippet, never a body (format=metadata). */
export async function threadView(fetcher: Fetcher, token: string, threadId: string): Promise<ThreadMessage[]> {
  if (!MESSAGE_ID.test(threadId)) return [];
  const q = new URLSearchParams({ format: "metadata" });
  q.append("metadataHeaders", "From");
  const b = (await gmailGet(fetcher, token, `/threads/${threadId}`, q)) as { messages?: { id?: unknown; internalDate?: unknown; labelIds?: unknown; snippet?: unknown }[] } | null;
  const out: ThreadMessage[] = [];
  for (const m of b?.messages ?? []) {
    const at = Number(m.internalDate);
    if (typeof m.id !== "string" || !MESSAGE_ID.test(m.id) || !Number.isFinite(at)) continue;
    const labels = Array.isArray(m.labelIds) ? m.labelIds : [];
    out.push({ id: m.id, at, sent: labels.includes("SENT"), snippet: typeof m.snippet === "string" ? plainMail(m.snippet, 300) : "" });
  }
  return out.sort((a, b) => a.at - b.at);
}

/** The mailbox's own address (users.getProfile, metadata only), lower-cased; "" when Gmail doesn't say. */
export async function ownAddress(fetcher: Fetcher, token: string): Promise<string> {
  const b = (await gmailGet(fetcher, token, "/profile")) as Record<string, unknown> | null;
  return typeof b?.emailAddress === "string" ? b.emailAddress.trim().toLowerCase().slice(0, 120) : "";
}

/**
 * The sender address of a thread's first message (headers only: format=metadata, From). "" when the thread can't be
 * read. A one-message thread is its own first message, so it costs no call.
 */
export async function threadStarter(fetcher: Fetcher, token: string, threadId: string, messageId: string): Promise<string> {
  if (!MESSAGE_ID.test(threadId) || threadId === messageId) return "";
  const q = new URLSearchParams({ format: "metadata" });
  q.append("metadataHeaders", "From");
  const b = (await gmailGet(fetcher, token, `/threads/${threadId}`, q)) as { messages?: { internalDate?: unknown; payload?: Part }[] } | null;
  let first: { at: number; from: string } | null = null;
  for (const m of b?.messages ?? []) {
    const at = Number(m.internalDate);
    const from = (m.payload?.headers ?? []).find((h) => h.name?.toLowerCase() === "from")?.value;
    if (typeof from !== "string" || !Number.isFinite(at)) continue;
    if (!first || at < first.at) first = { at, from };
  }
  return first ? senderAddress(first.from) : "";
}

/* ── one reply, sent (#615) ── */

/** What a reply needs from the mail it answers: headers only (format=metadata). */
export interface ReplyTo {
  /** The address the reply goes to: Reply-To when there is one, else From. */
  to: string;
  subject: string;
  messageId: string;
  references: string;
  threadId: string;
}

const HEADER_SAFE = (v: string, max: number) => v.replace(/[\r\n\0]+/g, " ").trim().slice(0, max);
const MSG_ID = /^<[^<>\s]{3,250}>$/;

/** The headers of one mail, for a reply; null when it can't be answered (no sender address). */
export async function replyHeaders(fetcher: Fetcher, token: string, id: string): Promise<ReplyTo | null> {
  if (!MESSAGE_ID.test(id)) throw new Error("not a message id");
  const q = new URLSearchParams({ format: "metadata" });
  for (const h of ["From", "Reply-To", "Subject", "Message-ID", "References"]) q.append("metadataHeaders", h);
  const m = (await gmailGet(fetcher, token, `/messages/${id}`, q)) as { threadId?: unknown; payload?: Part } | null;
  return readReplyTo(m);
}

/** The reply headers from a metadata read, checked. Pure, so it is tested on its own. */
export function readReplyTo(m: { threadId?: unknown; payload?: Part } | null): ReplyTo | null {
  if (!m) return null;
  const h = new Map<string, string>();
  for (const x of m.payload?.headers ?? []) if (x.name && typeof x.value === "string") h.set(x.name.toLowerCase(), x.value);
  const to = senderAddress(h.get("reply-to") ?? "") || senderAddress(h.get("from") ?? "");
  if (!to) return null;
  const mid = HEADER_SAFE(h.get("message-id") ?? "", 300);
  const refs = HEADER_SAFE(h.get("references") ?? "", 4_000)
    .split(/\s+/)
    .filter((r) => MSG_ID.test(r));
  return {
    to,
    subject: HEADER_SAFE(h.get("subject") ?? "", 300),
    messageId: MSG_ID.test(mid) ? mid : "",
    references: [...refs, ...(MSG_ID.test(mid) ? [mid] : [])].slice(-20).join(" "),
    threadId: typeof m.threadId === "string" && MESSAGE_ID.test(m.threadId) ? m.threadId : "",
  };
}

/** A header value in RFC 2047 when it isn't plain ASCII. */
const encodeWord = (v: string) => (/^[\x20-\x7e]*$/.test(v) ? v : `=?UTF-8?B?${Buffer.from(v, "utf8").toString("base64")}?=`);

/** The reply as an RFC 5322 message: on the same thread (In-Reply-To, References), plain text, UTF-8. */
export function replyMessage(r: ReplyTo, text: string): string {
  const subject = /^re:/i.test(r.subject) ? r.subject : `Re: ${r.subject || "(no subject)"}`;
  const lines = [
    `To: ${r.to}`,
    `Subject: ${encodeWord(subject)}`,
    ...(r.messageId ? [`In-Reply-To: ${r.messageId}`] : []),
    ...(r.references ? [`References: ${r.references}`] : []),
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    (Buffer.from(text.replace(/\r?\n/g, "\r\n"), "utf8").toString("base64").match(/.{1,76}/g) ?? []).join("\r\n"),
  ];
  return lines.join("\r\n");
}

/** Sends one reply on its thread; Gmail's id for the sent message. */
export async function sendReply(fetcher: Fetcher, token: string, r: ReplyTo, text: string): Promise<string> {
  const raw = Buffer.from(replyMessage(r, text), "utf8").toString("base64url");
  const res = await fetcher(`${GMAIL_API}/messages/send`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ raw, ...(r.threadId && { threadId: r.threadId }) }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
    redirect: "error",
  });
  if (res.status === 401) throw new TokenRefusedError();
  if (res.status === 403) throw new SendNotAllowedError();
  if (!res.ok) throw new Error(`gmail send ${res.status}`);
  const b = (await readBody(res)) as { id?: unknown } | null;
  return typeof b?.id === "string" ? b.id : "";
}

/** Gmail refused the send (the grant has no gmail.send). */
export class SendNotAllowedError extends Error {
  constructor() {
    super("gmail send not allowed");
    this.name = "SendNotAllowedError";
  }
}
