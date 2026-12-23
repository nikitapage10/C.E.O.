/**
 * Nikita's Bambu Lab account (#1366), read only: the printer's state, the prints it made and the filament library, from
 * the same calls Bambu Studio makes. There is no public API (github.com/Doridian/OpenBambuAPI writes it down), so it
 * can change without notice; the Workshop then keeps what it last knew and says how old it is.
 *
 *   POST /v1/user-service/user/sendemail/code     { email, type } → a code in his inbox
 *   POST /v1/user-service/user/login              { account, code } → a token, good for about three months
 *   GET  /v1/design-user-service/my/preference    the user number the printer's message line signs in with
 *   GET  /v1/iot-service/api/user/bind            the printers
 *   GET  /v1/iot-service/api/user/print           what each is printing
 *   GET  /v1/user-service/my/tasks                the prints
 *   GET  /v1/design-user-service/my/filament/v2   the filament library
 *
 * Nothing here starts, stops or changes anything. No password is ever asked for. It calls itself what it is and stays
 * well inside "reasonable limits" (the maker's words, November 2026): ./workshop.ts sets the pace. Failures carry a kind
 * only, never a body, a token or an address.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

export const BAMBU_HOST = "https://api.bambulab.com";
const TIMEOUT_MS = 12_000;
const BODY_MAX = 4 * 1024 * 1024;

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

/** The token no longer opens the account, or the code was wrong. */
export class BambuRefused extends Error {}
/** The account also wants a code from an authenticator app, which this can't answer. */
export class BambuTwoStep extends Error {}

async function call(f: Fetch, path: string, o: { token?: string; body?: unknown } = {}): Promise<Record<string, unknown>> {
  const res = await f(`${BAMBU_HOST}${path}`, {
    method: o.body === undefined ? "GET" : "POST",
    headers: { Accept: "application/json", "User-Agent": "ceo-desk/1.0", ...(o.token && { Authorization: `Bearer ${o.token}` }), ...(o.body !== undefined && { "Content-Type": "application/json" }) },
    ...(o.body !== undefined && { body: JSON.stringify(o.body) }),
    redirect: "error",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.status === 401 || (o.body !== undefined && res.status === 400)) throw new BambuRefused();
  if (!res.ok) throw new Error(`bambu ${res.status}`);
  const text = await res.text();
  if (text.length > BODY_MAX) throw new Error("bambu too big");
  const got: unknown = text ? JSON.parse(text) : {};
  return got && typeof got === "object" && !Array.isArray(got) ? (got as Record<string, unknown>) : {};
}

/** Asks for the sign-in code; it goes to that address. */
export async function sendCode(f: Fetch, email: string): Promise<void> {
  await call(f, "/v1/user-service/user/sendemail/code", { body: { email, type: "codeLogin" } });
}

export interface BambuLogin {
  token: string;
  uid: string;
  until: number;
}

export async function signInWithCode(f: Fetch, email: string, code: string, now: number): Promise<BambuLogin> {
  const got = await call(f, "/v1/user-service/user/login", { body: { account: email, code } });
  if (got.loginType === "tfa") throw new BambuTwoStep();
  const token = got.accessToken;
  if (typeof token !== "string" || !token || token.length > 8_000 || /\s/.test(token)) throw new Error("bambu login shape");
  // Without the user number the line stays shut, and everything else still works.
  const me = await call(f, "/v1/design-user-service/my/preference", { token }).catch(() => ({}) as Record<string, unknown>);
  const uid = String(me.uid ?? "");
  const secs = typeof got.expiresIn === "number" && got.expiresIn > 0 ? got.expiresIn : 80 * 86_400;
  return { token, uid: /^\d{1,20}$/.test(uid) ? uid : "", until: now + Math.min(secs, 400 * 86_400) * 1000 };
}

export const getPrinters = (f: Fetch, token: string) => call(f, "/v1/iot-service/api/user/bind", { token });
export const getStatus = (f: Fetch, token: string) => call(f, "/v1/iot-service/api/user/print?force=true", { token });
export const getPrints = (f: Fetch, token: string) => call(f, "/v1/user-service/my/tasks?limit=100", { token });
export const getLibrary = (f: Fetch, token: string) => call(f, "/v1/design-user-service/my/filament/v2?offset=0&limit=100", { token });
