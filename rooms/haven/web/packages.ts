import type { AccountStatus, Cleared, Hold, Inside, Spot, Trip, Vacation } from "../../../api/_haven/packageShape.ts";

export * from "../../../api/_haven/packageShape.ts";

/**
 * The package shelf, browser side (#1353; api/_haven/packages.ts): reads what waits in the building's lockers and says
 * what was picked up, on the passkey session. Codes stay in memory: nothing here is kept in the browser.
 */

const PATH = "/api/haven-packages";
const isJson = (res: Response) => (res.headers.get("content-type") ?? "").includes("json");

/** A package as the page gets it: no code once it is picked up, and `undo` while it can come back. */
export interface ShelfPackage {
  id: string;
  kiosk: string;
  spot: Spot | null;
  code: string | null;
  undo: boolean;
  carrier: string;
  deliveredAt: number;
  freeDays: number;
  fee: number | null;
  /** What each day past the free ones costs, in dollars. */
  rate?: number;
  /** Vacation mode is keeping it free. */
  hold?: Hold;
  cleared: Cleared | null;
  seenAt: number | null;
  /** What is probably in it, from the shop's delivery mail of the same time. */
  inside?: Inside;
}

export interface ShelfView {
  packages: ShelfPackage[];
  /** What the shops' own mail says is coming, the soonest first. */
  onWay: Trip[];
  account: AccountStatus;
  /** The past month of parcel mail has been read. */
  ready: boolean;
  /** The lockers' vacation mode, now or planned, and whether the account could be asked about it. */
  vacation?: Vacation | null;
  vacationRead?: "ok" | "failed" | null;
}

export type ShelfLoad = { state: "idle" } | { state: "ready"; view: ShelfView } | { state: "out" } | { state: "off" } | { state: "failed" };

const viewOf = (got: unknown): ShelfView | null => (got && typeof got === "object" && Array.isArray((got as ShelfView).packages) && (got as ShelfView).account ? { ...(got as ShelfView), onWay: (got as Partial<ShelfView>).onWay ?? [] } : null);

export async function loadPackages(f: typeof fetch = fetch): Promise<ShelfLoad> {
  try {
    const res = await f(PATH, { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } });
    if (res.status === 401) return { state: "out" };
    if (res.status === 404 || res.status === 405 || res.status === 503 || !isJson(res)) return { state: "off" };
    const view = res.ok ? viewOf(await res.json().catch(() => null)) : null;
    return view ? { state: "ready", view } : { state: "failed" };
  } catch {
    return { state: "failed" };
  }
}

export type ShelfSent = { ok: true; view: ShelfView } | { ok: false; error: string };

export async function sendPackages(body: { action: "picked" | "undo" | "opened"; ids: string[] } | { action: "signin"; login: string; password: string } | { action: "signout" } | { action: "vacation"; on: boolean }, f: typeof fetch = fetch): Promise<ShelfSent> {
  try {
    const res = await f(PATH, { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body) });
    const got: unknown = isJson(res) ? await res.json().catch(() => null) : null;
    const view = res.ok ? viewOf(got) : null;
    if (view) return { ok: true, view };
    const error = (got as { error?: unknown } | null)?.error;
    return { ok: false, error: res.status === 401 ? "out" : typeof error === "string" ? error : "failed" };
  } catch {
    return { ok: false, error: "failed" };
  }
}
