/**
 * Nikita's Audible library, read only. Audible has no public API for it, so this speaks the way the Audible phone app
 * and the audible-cli tool do: he signs in on Amazon's own page, which hands back a one-time code, and that code
 * registers this as one of his Audible devices. It isn't sanctioned by Audible and can stop without notice.
 *
 *   POST https://api.amazon.com/auth/register     the one-time code → the device's own keys
 *   POST https://api.amazon.com/auth/token        only on Disconnect: a token to take the device off with
 *   POST https://api.amazon.com/auth/deregister   only on Disconnect
 *   GET  https://api.audible.com/1.0/library      the titles, covers and progress
 *
 * Nothing else is ever called: no purchase, no playback, no download, and nothing in the library is changed. His password never comes here.
 * Of what registering returns, only the request-signing key and the refresh token are kept; the cookies and the
 * customer details are dropped unread. Failures carry a kind only, never a body, a code or a key.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import { createHash, createSign, randomBytes } from "node:crypto";
import { BOOKS_MAX, readBook, type Book } from "./libraryShape.js";

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

const AMAZON = "https://api.amazon.com";
const AUDIBLE = "https://api.audible.com";
const DEVICE = "A2CZJZGLK2JJVM";
const US_MARKET = "AF2M0KC94RCEA";
const LANDING = "/ap/maplanding";
const CODE = "openid.oa2.authorization_code";
const TIMEOUT_MS = 20_000;
const BODY_MAX = 20 * 1024 * 1024;
const PAGE = 200;

/** Amazon turned the sign-in or the device down: nothing to try again without him. */
export class AudibleRefused extends Error {}

/** A sign-in in progress, sealed until he comes back with the address. */
export interface PendingSignIn {
  verifier: string;
  serial: string;
  at: number;
}
/** What is kept of the registered device. */
export interface AudibleDevice {
  adpToken: string;
  privateKey: string;
  refreshToken: string;
}

const clientId = (serial: string) => Buffer.from(`${serial}#${DEVICE}`).toString("hex");

/** A new sign-in: Amazon's own page, for his browser, and what must be remembered to finish it. */
export function beginSignIn(now: number): { url: string; pending: PendingSignIn } {
  const verifier = randomBytes(32).toString("base64url");
  const serial = randomBytes(20).toString("hex");
  const spec = "http://specs.openid.net/auth/2.0";
  const url = new URL("https://www.amazon.com/ap/signin");
  url.search = new URLSearchParams({
    "openid.ns": spec,
    "openid.mode": "checkid_setup",
    "openid.identity": `${spec}/identifier_select`,
    "openid.claimed_id": `${spec}/identifier_select`,
    "openid.assoc_handle": "amzn_audible_ios_us",
    "openid.return_to": `https://www.amazon.com${LANDING}`,
    "openid.ns.pape": "http://specs.openid.net/extensions/pape/1.0",
    "openid.pape.max_auth_age": "0",
    "openid.ns.oa2": "http://www.amazon.com/ap/ext/oauth/2",
    "openid.oa2.response_type": "code",
    "openid.oa2.scope": "device_auth_access",
    "openid.oa2.client_id": `device:${clientId(serial)}`,
    "openid.oa2.code_challenge_method": "S256",
    "openid.oa2.code_challenge": createHash("sha256").update(verifier).digest("base64url"),
    pageId: "amzn_audible_ios",
    marketPlaceId: US_MARKET,
    accountStatusPolicy: "P1",
    forceMobileLayout: "true",
  }).toString();
  return { url: url.href, pending: { verifier, serial, at: now } };
}

/** The one-time code in the address he copied, or null when it isn't the page Amazon ends on. */
export function codeFrom(address: string): string | null {
  try {
    const u = new URL(address.trim());
    if (u.protocol !== "https:" || u.hostname !== "www.amazon.com" || !u.pathname.startsWith(LANDING)) return null;
    const code = u.searchParams.get(CODE);
    return code && /^[\w-]{8,200}$/.test(code) ? code : null;
  } catch {
    return null;
  }
}

async function bodyOf(res: Response): Promise<unknown> {
  const text = await res.text();
  if (text.length > BODY_MAX) throw new Error("too big");
  return JSON.parse(text) as unknown;
}

const send = (f: Fetch, url: string, init: RequestInit) => f(url, { ...init, redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS) });
const isKey = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 10_000;

/** Trades the one-time code for the device's keys. */
export async function register(f: Fetch, code: string, pending: PendingSignIn): Promise<AudibleDevice> {
  const res = await send(f, `${AMAZON}/auth/register`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      requested_token_type: ["bearer", "mac_dms", "website_cookies", "store_authentication_cookie"],
      cookies: { website_cookies: [], domain: ".amazon.com" },
      registration_data: {
        domain: "Device",
        device_type: DEVICE,
        device_serial: pending.serial,
        device_name: "%FIRST_NAME%%FIRST_NAME_POSSESSIVE_STRING%%DUPE_STRATEGY_1ST%Audible for iPhone",
        device_model: "iPhone",
        os_version: "26.2",
        app_name: "Audible",
        app_version: "4.60",
        software_version: "46000856",
      },
      auth_data: { client_id: clientId(pending.serial), authorization_code: code, code_verifier: pending.verifier, code_algorithm: "SHA-256", client_domain: "DeviceLegacy" },
      requested_extensions: ["device_info", "customer_info"],
    }),
  });
  if (res.status >= 400 && res.status < 500 && res.status !== 429) throw new AudibleRefused();
  if (!res.ok) throw new Error(`register ${res.status}`);
  const got = (await bodyOf(res)) as { response?: { success?: { tokens?: { mac_dms?: Record<string, unknown>; bearer?: Record<string, unknown> } } } } | null;
  const tokens = got?.response?.success?.tokens;
  const adpToken = tokens?.mac_dms?.adp_token;
  const privateKey = tokens?.mac_dms?.device_private_key;
  const refreshToken = tokens?.bearer?.refresh_token;
  if (!isKey(adpToken) || !isKey(privateKey) || !isKey(refreshToken)) throw new Error("register shape");
  return { adpToken, privateKey, refreshToken };
}

/** The headers that say a request is from this device. */
export function signedHeaders(device: AudibleDevice, method: string, path: string, now: number): Record<string, string> {
  const date = new Date(now).toISOString();
  const signature = createSign("RSA-SHA256").update(`${method}\n${path}\n${date}\n\n${device.adpToken}`).sign(device.privateKey, "base64");
  return { "x-adp-token": device.adpToken, "x-adp-alg": "SHA256withRSA:1.0", "x-adp-signature": `${signature}:${date}` };
}

const GROUPS = "contributors,media,product_attrs,product_desc,series,is_finished,percent_complete,listening_status";

/** Every book in the library, the newest first. */
export async function readLibrary(f: Fetch, device: AudibleDevice, now: () => number = Date.now): Promise<Book[]> {
  const books = new Map<string, Book>();
  for (let page = 1; page <= BOOKS_MAX / PAGE; page++) {
    const q = new URLSearchParams({ num_results: String(PAGE), page: String(page), response_groups: GROUPS, image_sizes: "500", sort_by: "-PurchaseDate" });
    const path = `/1.0/library?${q}`;
    const res = await send(f, `${AUDIBLE}${path}`, { method: "GET", headers: { Accept: "application/json", ...signedHeaders(device, "GET", path, now()) } });
    if (res.status === 401 || res.status === 403) throw new AudibleRefused();
    if (!res.ok) throw new Error(`library ${res.status}`);
    const items = ((await bodyOf(res)) as { items?: unknown } | null)?.items;
    if (!Array.isArray(items)) throw new Error("library shape");
    for (const raw of items) {
      const book = readBook(raw);
      if (book) books.set(book.id, book);
    }
    if (items.length < PAGE) break;
  }
  return [...books.values()];
}

/** Takes this device off his Amazon account. True when Amazon said it did. */
export async function deregister(f: Fetch, device: AudibleDevice): Promise<boolean> {
  try {
    const res = await send(f, `${AMAZON}/auth/token`, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ app_name: "Audible", app_version: "4.60", source_token: device.refreshToken, requested_token_type: "access_token", source_token_type: "refresh_token" }).toString(),
    });
    const token = res.ok ? ((await bodyOf(res)) as { access_token?: unknown } | null)?.access_token : null;
    if (!isKey(token)) return false;
    // This device alone: never the switch that signs out his phone too.
    const off = await send(f, `${AMAZON}/auth/deregister`, { method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json", "x-amz-access-token": token }, body: JSON.stringify({ deregister_all_existing_accounts: false }) });
    return off.ok;
  } catch {
    return false;
  }
}
