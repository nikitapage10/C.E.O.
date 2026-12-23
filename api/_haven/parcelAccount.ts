/**
 * Nikita's parcel-locker account (#1353), read-only: which parcels wait and which were collected, from the same calls
 * the provider's own web app makes (myaccount.us.parcelpending.com). There is no public API, so this can change or stop
 * without notice; the shelf then falls back to the reminder mails and says so.
 *
 *   POST /api/consumer/login                     { login, password } → { token }
 *   GET  /api/consumer/tracking-parcel/parcels   the Pending and History lists
 *
 * Nothing else is ever called: no payment, profile, vacation or pickup-code endpoint. The login is typed by Nikita on
 * the shelf's page and sealed in the private store (./devices/vault.ts, `parcel-account`). One refused sign-in forgets
 * it, so a wrong password is never tried twice. Failures carry a kind only, never a body, a token or an address.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import { randomUUID } from "node:crypto";
import type { HomeVault } from "./devices/vault.js";
import type { AccountParcel } from "./packageShape.js";

export const PARCEL_HOST = "https://myaccount.us.parcelpending.com";
const BASE = `${PARCEL_HOST}/api/consumer`;
const TIMEOUT_MS = 15_000;
const BODY_MAX = 3 * 1024 * 1024;

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

/** The event codes the web app reads: it went in; it was collected; it left some other way. */
const DELIVERED = "LIVCFP";
const COLLECTED = ["COLCFM", "COLBPA", "COLADM"] as const;
const GONE = ["ENXCFP", "ENDCFP", "ENDBLK", "SOLLOS"] as const;
const WAITING = [DELIVERED, "LIVEXP", "LIVBLK"] as const;

const LIST = { size: "100", sortfield: "attributes.deliveryDate" };
/** The two lists, asked for the way the web app asks. */
export const PENDING_QUERY = new URLSearchParams({ ...LIST, "fterms_events.status.keyword": WAITING.join(","), "fterms_current.phase.name.keyword": "delivered", sortorder: "asc", from: "0" });
export const HISTORY_QUERY = new URLSearchParams({ ...LIST, "fterms_events.status.keyword": [...COLLECTED, ...GONE].join(","), sortorder: "desc", from: "0" });

export class AccountRefused extends Error {}

export interface StoredAccount {
  login: string;
  password: string;
  token: string | null;
}

async function bodyOf(res: Response): Promise<unknown> {
  const text = await res.text();
  if (text.length > BODY_MAX) throw new Error("too big");
  return JSON.parse(text) as unknown;
}

const headers = (token?: string) => ({ Accept: "application/json", "x-session-id": randomUUID(), "x-correlation-id": randomUUID(), ...(token && { Authorization: `Bearer ${token}` }) });

/** Signs in once. AccountRefused when the login is turned down; any other failure throws plainly. */
export async function signIn(f: Fetch, login: string, password: string): Promise<string> {
  const res = await f(`${BASE}/login`, { method: "POST", headers: { ...headers(), "Content-Type": "application/json" }, body: JSON.stringify({ login, password }), redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (res.status === 400 || res.status === 401) throw new AccountRefused();
  if (!res.ok) throw new Error(`login ${res.status}`);
  const token = ((await bodyOf(res)) as { token?: unknown } | null)?.token;
  if (typeof token !== "string" || !token || token.length > 8_000 || /\s/.test(token)) throw new Error("login shape");
  return token;
}

/** One list's parcels, from what the account sent (untrusted): the ones with a delivery time. */
export function readParcels(raw: unknown): AccountParcel[] {
  const data = (raw as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) throw new Error("list shape");
  const out: AccountParcel[] = [];
  for (const d of data.slice(0, 200) as { _id?: unknown; _source?: { events?: unknown } }[]) {
    if (typeof d?._id !== "string" || !Array.isArray(d._source?.events)) continue;
    const events = d._source.events as { status?: unknown; occurredAt?: unknown }[];
    const times = (codes: readonly string[]) => events.filter((e) => codes.includes(String(e?.status))).map((e) => Date.parse(String(e.occurredAt))).filter(Number.isFinite);
    const went = times([DELIVERED]);
    if (!went.length) continue;
    const collected = times(COLLECTED);
    const left = [...collected, ...times(GONE)];
    out.push({ id: d._id.slice(0, 80), deliveredAt: Math.min(...went), leftAt: left.length ? Math.max(...left) : null, returned: left.length > 0 && !collected.length });
  }
  return out;
}

async function list(f: Fetch, token: string, q: URLSearchParams): Promise<AccountParcel[]> {
  const res = await f(`${BASE}/tracking-parcel/parcels?${q}`, { method: "GET", headers: headers(token), redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (res.status === 401) throw new AccountRefused();
  if (!res.ok) throw new Error(`list ${res.status}`);
  return readParcels(await bodyOf(res));
}

const both = async (f: Fetch, token: string): Promise<AccountParcel[]> => {
  const [now, before] = await Promise.all([list(f, token, PENDING_QUERY), list(f, token, HISTORY_QUERY)]);
  // The history wins where both name a parcel: it has the later event.
  return [...before, ...now.filter((p) => !before.some((b) => b.id === p.id))];
};

export type AccountRead = { state: "ok"; parcels: AccountParcel[] } | { state: "none" | "failing" | "refused" };

/** Both lists on the stored login: signs in again once when the token ran out, forgets a login that is refused. */
export async function readAccount(f: Fetch, vault: HomeVault): Promise<AccountRead> {
  const kept = await vault.read<StoredAccount>("parcel-account").catch(() => null);
  if (!kept?.login || !kept.password) return { state: "none" };
  try {
    if (kept.token) {
      try {
        return { state: "ok", parcels: await both(f, kept.token) };
      } catch (e) {
        if (!(e instanceof AccountRefused)) throw e;
      }
    }
    let token: string;
    try {
      token = await signIn(f, kept.login, kept.password);
    } catch (e) {
      if (!(e instanceof AccountRefused)) throw e;
      await vault.forget("parcel-account");
      return { state: "refused" };
    }
    await vault.write("parcel-account", { ...kept, token } satisfies StoredAccount);
    return { state: "ok", parcels: await both(f, token) };
  } catch {
    return { state: "failing" };
  }
}
