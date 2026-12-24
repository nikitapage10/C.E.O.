/**
 * DoorDash, phase 1: Order (#1195, docs/HOME-DEVICES.md, "DoorDash"). The Kitchen's Order tab finds a dinner, builds a
 * cart, prices it and places it through DoorDash's own CLI (./cli.ts), on Nikita's passkey session only. Azure only.
 *
 *   POST /api/haven/doordash/order   passkey session only (a phone key or bearer is refused); { action, … }:
 *     home                      the Usuals (from `order history`), the open cart, the address's label and the
 *                               orders placed from the Desk in the last 3 hours (the DoorDash tab's Active order)
 *     search   { query }        `search` from the default address → stores
 *     nearby                    `find-nearby-stores` → stores (the DoorDash tab's Nearby; kept 20 minutes)
 *     menu     { storeId }      `menu` → sections and items
 *     item     { storeId, menuId, itemId }   `restaurant-item-details` → choices
 *     add      { storeId, menuId?, storeName, item:{id,name,qty,options[]}, for?, open? }   `cart add-items` (`item-details`
 *                               first when a shop's item comes without its menu; `for`: the Kitchen list line it covers)
 *     qty      { lineId, qty }  more of a line (added to it) or fewer (taken out and put back with its choices)
 *     cart / remove { lineId } / clear / promo { code }   `cart show` / `cart remove-item` / `cart delete` / `promo apply`
 *     preview  { fulfillment?, at?, priority? }   `order preview` → the breakdown, the card's name, the ETA
 *     place    { previewId, key, tipCents, totalCents }   `order submit` (the rules below)
 *     orders / status { orderId } / receipt { orderId } / reorder { orderId, open? }
 *   The Shop step's DoorDash switch (phase 3), the same preview and Place after:
 *     grocery-home { week }     the week's store (else the last one picked) and how many Kitchen items are open
 *     grocery-stores            `find-nearby-stores --vertical grocery` → stores
 *     grocery-pick { storeId, storeName, week }   remembers the store for that week (and as the last one)
 *     shop-find { storeId, query }   `find-items` at any store, for what isn't on the list
 *     grocery-build { week }    `build-grocery-list` over the open Kitchen list (read here, not sent by the browser)
 *     grocery-find { query }    `find-items` at that store, to swap in a line it couldn't find
 *     grocery-add { lines:[{id,name,qty,for?}], open? }   `cart add-items` with the reviewed lines → the cart; `for` is
 *                               the Kitchen list lines each one covers, ticked off when the order is placed
 *
 * Money rules. Placing takes a preview the server made in the last 5 minutes for the cart as it is now (any change to
 * the cart drops its previews), and the total Nikita saw (the preview's total before tip, plus his tip). The server
 * prices the cart again and refuses if the total or the card changed, refuses any total over $1,000, and takes a lease
 * so two taps can't run at once. Each placement has a one-time key from the browser: a second request with it gets the
 * first one's outcome, never a second order. The preview and the key are marked spent in the private store before
 * `order submit` runs, and submit gets the previewed card (`--card-id`, ASAP only), the same time, mode and Priority,
 * the tip in cents and `--yes`. When submit may or may not have gone through (exit 5, a timeout, a service error) it is
 * never retried: the server reads `order history` once, says what it found, and holds that cart until Start over.
 *
 * Privacy. The token, a card's id, the full address and the CLI's raw output never reach the browser (./parse.ts reads
 * every answer as untrusted data). The cart, previews, placements and a short cache of the history live sealed in the
 * private store (`haven/devices/doordash-order.json`); the public status says nothing about orders. Logs carry the
 * command's name and exit code only (./cli.ts).
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import { randomBytes } from "node:crypto";
import { requireSession, withCookie } from "../../_desk/session.js";
import { PHONE_KEY_HEADER } from "../links.js";
import { KitchenList } from "../list.js";
import { boughtForWeek } from "../meals.js";
import type { DdResult } from "./cli.js";
import { picksOf } from "./picks.js";
import { amountOf, amountText, askName, packsFor, weightFor } from "./packs.js";
import {
  cartOf,
  cartsOf,
  defaultAddressOf,
  defaultCardOf,
  failureOf,
  FINAL_STATUSES,
  foundItemsOf,
  groceryListOf,
  historyOf,
  idOf,
  itemDetailsOf,
  itemErrorsOf,
  itemIdOf,
  menuIdOf,
  menuOf,
  ORDER_CAP_CENTS,
  previewOf,
  promoOf,
  receiptOf,
  statusOf,
  storeIdOf,
  storesOf,
  str,
  submitOf,
  textOf,
  usualsOf,
  uuidOf,
  type DdCart,
  type DdPastOrder,
  type DdPreviewView,
  type DdStore,
  type Fulfillment,
} from "./parse.js";
import { doordashToken, stateOf, type DoorDashDeps, type StoredDoorDash } from "./route.js";

/** A preview counts for placing this long. */
export const PREVIEW_MS = 5 * 60_000;
/** How long one placement holds the lease (the re-preview and submit together stay well inside it). */
export const PLACE_LEASE_MS = 2 * 60_000;
/** The default address's id is read again after this. */
const ADDRESS_MS = 12 * 60 * 60_000;
/** The history cache (for Reorder's store and its dropped-item check). */
const HISTORY_MS = 60 * 60_000;
/** The Nearby cache (the DoorDash tab opens on it). */
const NEARBY_MS = 20 * 60_000;
/** An order placed from the Desk counts as active (the DoorDash tab follows it) this long. */
const ACTIVE_MS = 3 * 60 * 60_000;
const BODY_MAX = 8 * 1024;
const TIP_MAX = 50_000;

/** Short, honest goals for DoorDash (`--intent`). */
export const INTENT = {
  browse: 'Summary: Nikita choosing a meal to order for himself from his home dashboard. user prompt/purpose: "Order dinner from the Kitchen"',
  cart: 'Summary: Nikita building his own DoorDash order on his home dashboard. user prompt/purpose: "Order dinner from the Kitchen"',
  checkout: 'Summary: Nikita checking out a DoorDash order he chose on his home dashboard, after seeing the price and card. user prompt/purpose: "Place my order"',
  orders: 'Summary: Nikita reviewing or repeating his own past DoorDash orders on his home dashboard. user prompt/purpose: "My DoorDash orders"',
  account: 'Summary: Nikita ordering delivery to his own default address from his home dashboard. user prompt/purpose: "Order dinner from the Kitchen"',
  grocery: 'Summary: Nikita getting the groceries for his own week of planned meals delivered from a store he picked, from his home dashboard. user prompt/purpose: "Shop my Kitchen list on DoorDash"',
} as const;

/** The most Kitchen items one grocery build sends, and the most lines one add takes. */
export const GROCERY_MAX = 60;
const WEEK = /^\d{4}-\d{2}-\d{2}$/;

/* ── What the private store keeps ── */

export interface StoredPreview {
  id: string;
  at: number;
  cartUuid: string;
  /** The flags it was priced with, passed again to the re-preview and to submit. */
  opts: { fulfillment: Fulfillment | null; at: string | null; priority: boolean };
  netCents: number;
  cardId: string | null;
  pickup: boolean;
  spent?: boolean;
}

export type PlacementStatus = "submitting" | "placed" | "failed" | "maybe";

/** The Kitchen list line an item is surely for, when DoorDash didn't say: every word of it is in the item's name. */
export function listNameFor(item: string, names: readonly string[]): string | null {
  const words = (s: string) => (s.toLowerCase().replace(/\([^)]*\)/g, " ").match(/[a-z]{3,}/g) ?? []).map((w) => w.replace(/s$/, ""));
  const has = new Set(words(item));
  const fits = names.map((name) => ({ name, w: words(name) })).filter((n) => n.w.length && n.w.every((w) => has.has(w)));
  const most = Math.max(0, ...fits.map((n) => n.w.length));
  const best = fits.filter((n) => n.w.length === most);
  return best.length === 1 ? best[0]!.name : null;
}

export interface Placement {
  at: number;
  previewId: string;
  status: PlacementStatus;
  orderUuid?: string | null;
  /** A short reason for a failure, our own words or DoorDash's closed set. */
  error?: string;
  totalCents: number;
  /** How many Kitchen list lines it ticked off. */
  ticked?: number;
}

/** One chosen option, as `cart add-items` takes it. */
interface Nested {
  id: string;
  name: string;
  quantity: number;
}

export interface StoredCart {
  uuid: string;
  storeId: string | null;
  storeName: string | null;
  menuId: string | null;
  /** From a reorder: the old order's item names, to spot what fell off. */
  expected?: string[];
  /** Groceries: which Kitchen list lines each item in it is for, so they can be ticked off once it's ordered. */
  listed?: { itemId: string; names: string[] }[];
  /** What was added from here, with its choices, so a line's quantity can change without losing them. */
  made?: { itemId: string; name: string; options: Nested[] }[];
  /** Submit may have gone through on this cart: no more placing from it until Start over. */
  maybeSpentAt?: number;
}

export interface OrderState {
  address?: { id: string; label: string | null; at: number } | null;
  cart?: StoredCart | null;
  previews?: StoredPreview[];
  placements?: Record<string, Placement>;
  history?: { at: number; orders: DdPastOrder[] };
  /** Orders placed from the Desk, newest first, so Orders can follow them. */
  placed?: { id: string; at: number }[];
  /** The DoorDash tab's Nearby stores, read at most every 20 minutes. */
  nearby?: { at: number; stores: DdStore[] };
  /** The shops nearby (groceries and the like), read as seldom. */
  shops?: { at: number; stores: DdStore[] };
  /** The Shop step's DoorDash store (phase 3): the last one picked, each week's, and the last build's menu id. */
  shop?: { last?: ShopStore | null; byWeek?: Record<string, ShopStore>; menuId?: string | null; menuStore?: string | null };
}

export interface ShopStore {
  id: string;
  name: string;
}

/* ── Plumbing ── */

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store" } });
}

async function bodyOf(request: Request): Promise<Record<string, unknown> | null> {
  if (Number(request.headers.get("content-length") ?? 0) > BODY_MAX) return null;
  const raw = await request.text().catch(() => "");
  if (raw.length > BODY_MAX) return null;
  try {
    const got: unknown = JSON.parse(raw);
    return got && typeof got === "object" && !Array.isArray(got) ? (got as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** What a failed CLI call means to the Order tab, by the CLI's own exit codes. */
export function errorOf(r: DdResult): { error: string; status: number } {
  switch (r.kind) {
    case "auth":
      return { error: "expired", status: 401 };
    case "gated":
      return { error: "gated", status: 403 };
    case "temporary":
    case "timeout":
      return { error: "busy", status: 503 };
    case "rejected":
      return { error: "rejected", status: 422 };
    default:
      return { error: "vendor", status: 502 };
  }
}

const newId = () => randomBytes(8).toString("hex");

/** The idempotency key the browser makes for one placement. */
const KEY_SHAPE = /^[A-Za-z0-9-]{16,64}$/;

const isoAhead = (v: unknown, now: number): string | null => {
  if (typeof v !== "string" || v.length > 40) return null;
  const t = Date.parse(v);
  // A delivery window: from now to a week out, sent to the CLI in UTC with its Z.
  return Number.isFinite(t) && t > now - 60_000 && t < now + 8 * 86_400_000 ? new Date(t).toISOString().replace(/\.\d{3}Z$/, "Z") : null;
};

/** Keeps the store small: the last few previews, a day of placements, ten placed orders. */
export function pruned(s: OrderState, now: number): OrderState {
  const placements = Object.fromEntries(
    Object.entries(s.placements ?? {})
      .filter(([, p]) => now - p.at < 86_400_000)
      .slice(-30),
  );
  const byWeek = Object.fromEntries(
    Object.entries(s.shop?.byWeek ?? {})
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .slice(-8),
  );
  return { ...s, previews: (s.previews ?? []).filter((p) => now - p.at < 30 * 60_000).slice(-5), placements, placed: (s.placed ?? []).slice(0, 10), ...(s.shop ? { shop: { ...s.shop, byWeek } } : {}) };
}

/** Adds to what's known of how a cart was made: the same item with the same choices counts once. */
function withMade(had: StoredCart["made"], added: NonNullable<StoredCart["made"]>): NonNullable<StoredCart["made"]> {
  const key = (m: { itemId: string; options: Nested[] }) => `${m.itemId}|${m.options.map((o) => o.id).sort().join(",")}`;
  return [...new Map([...(had ?? []), ...added].map((m) => [key(m), m])).values()].slice(-100);
}

/* ── The route ── */

export interface OrderDeps extends DoorDashDeps {
  /** Waits between status reads after a maybe-placed submit (tests pass 0). */
  pauseMs?: number;
}

/** POST /api/haven/doordash/order: passkey session only. */
export async function doordashOrderPost(request: Request, deps: OrderDeps): Promise<Response> {
  if (!(request.headers.get("content-type") ?? "").startsWith("application/json")) return json({ error: "bad-request" }, 415);
  if ((request.headers.get("authorization") ?? "").startsWith("Bearer ") || request.headers.has(PHONE_KEY_HEADER)) return json({ error: "unauthorized" }, 401);
  const signed = await requireSession(request, deps.desk);
  if (!signed.ok) return signed.response;
  const reply = (body: unknown, status = 200) => withCookie(json(body, status), signed);
  const body = await bodyOf(request);
  if (!body || typeof body.action !== "string") return reply({ error: "bad-request" }, 400);
  if (!deps.blob || !deps.vault || !deps.cli.ready) return reply({ error: "not-set-up", state: "not-set-up" }, 503);
  const token = await doordashToken(deps);
  if (!token) {
    const got = await deps.vault.read<StoredDoorDash>("doordash").catch(() => null);
    return reply({ error: "signed-out", state: stateOf(true, got && typeof got.token === "string" ? got : null, deps.now) }, 401);
  }
  const o = new Orders(deps, token);
  try {
    return reply(...(await o.handle(body)));
  } catch {
    deps.log("doordash: order action failed");
    return reply({ error: "failed" }, 500);
  }
}

/** An action's answer: the JSON body and its HTTP status (200 when left out). */
export type Out = [unknown, number?];

/** What one placement came to (`placeCore`), with the Order tab's answer for it in `out`. */
export type PlaceOutcome =
  /** A submit ran (placed, failed or maybe placed), or the same key had already run: its placement. */
  | { kind: "placement"; placement: Placement; message?: string | null; out: Out }
  /** Priced again, the total or the card had changed: nothing placed, and the new preview (already stored). */
  | { kind: "changed"; preview: PreviewOut; out: Out }
  /** Refused before submit (stale, spent, over the cap, the lease taken, a failed re-preview…): nothing placed. */
  | { kind: "refused"; out: Out };

/** A preview as the Order tab (and Skippy's read-back) gets it. */
export type PreviewOut = DdPreviewView & {
  id: string;
  until: string;
  card: string | null;
  cardNote: string | null;
  address: string;
  storeName: string | null;
  scheduled: string | null;
  priority: boolean;
  pickup: boolean;
  dropped: string[];
  capCents: number;
};

/** The Orders for a signed-in DoorDash token (Skippy's tools, ./voice.ts); null when DoorDash isn't set up or signed in. */
export async function ordersFor(deps: OrderDeps): Promise<Orders | null> {
  if (!deps.blob || !deps.vault || !deps.cli.ready) return null;
  const token = await doordashToken(deps);
  return token ? new Orders(deps, token) : null;
}

export class Orders {
  private state: OrderState | null = null;
  private readonly vault;
  private readonly now: number;

  constructor(
    private readonly deps: OrderDeps,
    private readonly token: string,
  ) {
    this.vault = deps.vault!;
    this.now = deps.now;
  }

  private run(cmd: string[], intent: string, timeoutMs?: number) {
    return this.deps.cli.run(cmd, { token: this.token, intent, ...(timeoutMs ? { timeoutMs } : {}) });
  }

  private async load(): Promise<OrderState> {
    this.state ??= (await this.vault.read<OrderState>("doordash-order").catch(() => null)) ?? {};
    return this.state;
  }

  /** What the private store holds now (Skippy's tools read the cart and the placed orders from it). */
  async snapshot(): Promise<OrderState> {
    return this.load();
  }

  private async save(next: OrderState): Promise<void> {
    this.state = pruned(next, this.now);
    await this.vault.write("doordash-order", this.state);
  }

  /** A failed call's answer; exit 3 also marks the sign-in expired, so the Kitchen shows Sign in. */
  private async fail(r: DdResult, extra: Record<string, unknown> = {}): Promise<Out> {
    const e = errorOf(r);
    if (e.error === "expired") {
      const got = await this.vault.read<StoredDoorDash>("doordash").catch(() => null);
      if (got) await this.vault.write("doordash", { ...got, expiresAt: new Date(this.now).toISOString() } satisfies StoredDoorDash);
      return [{ error: "expired", state: "expired" }, 401];
    }
    const message = failureOf(r.json) ?? textOf(r.json, 300);
    return [{ error: e.error, ...(message ? { message } : {}), ...extra }, e.status];
  }

  async handle(b: Record<string, unknown>): Promise<Out> {
    switch (b.action) {
      case "home":
        return this.home();
      case "search":
        return this.search(b.query);
      case "nearby":
        return this.nearby();
      case "menu":
        return this.menu(b.storeId);
      case "item":
        return this.item(b.storeId, b.menuId, b.itemId);
      case "add":
        return this.add(b);
      case "cart":
        return this.cart();
      case "qty":
        return this.qty(b.lineId, b.qty);
      case "remove":
        return this.remove(b.lineId);
      case "clear":
        return this.clear();
      case "promo":
        return this.promo(b.code);
      case "preview":
        return this.preview(b);
      case "place":
        return this.place(b);
      case "orders":
        return this.orders();
      case "status":
        return this.status(b.orderId);
      case "receipt":
        return this.receipt(b.orderId);
      case "reorder":
        return this.reorder(b.orderId, b.open, b.priced !== false);
      case "grocery-home":
        return this.groceryHome(b.week);
      case "grocery-stores":
        return this.groceryStores();
      case "shop-find":
        return this.shopFind(b.storeId, b.query);
      case "grocery-pick":
        return this.groceryPick(b);
      case "grocery-build":
        return this.groceryBuild(b.week);
      case "grocery-find":
        return this.groceryFind(b.query);
      case "grocery-add":
        return this.groceryAdd(b.lines, b.open);
      default:
        return [{ error: "bad-request" }, 400];
    }
  }

  /* ── Reads ── */

  /** The default address: its id for `search` (server only), its label for the screen. */
  private async address(): Promise<{ id: string; label: string | null } | null> {
    const s = await this.load();
    if (s.address && this.now - s.address.at < ADDRESS_MS) return s.address;
    const r = await this.run(["address", "list"], INTENT.account);
    const got = r.code === 0 ? defaultAddressOf(r.json) : null;
    if (got) await this.save({ ...s, address: { ...got, at: this.now } });
    return got;
  }

  private async history(fresh = false): Promise<{ orders: DdPastOrder[] } | DdResult> {
    const s = await this.load();
    if (!fresh && s.history && this.now - s.history.at < HISTORY_MS) return s.history;
    const r = await this.run(["order", "history", "--max", "40", "--days", "180"], INTENT.orders);
    if (r.code !== 0) return r;
    const orders = historyOf(r.json, 40);
    await this.save({ ...(await this.load()), history: { at: this.now, orders } });
    return { orders };
  }

  private cartView(c: StoredCart | null | undefined, live?: DdCart | null) {
    if (!c) return null;
    return { storeId: c.storeId, storeName: live?.storeName ?? c.storeName, lines: (live?.lines ?? []).map((l) => ({ ...l, canChange: !l.unit && this.madeOf(c, l.itemId) !== null })), maybeSpent: Boolean(c.maybeSpentAt) };
  }

  /** How an item was added from here, when that's known and it was only one way. */
  private madeOf(c: StoredCart, itemId: string | null) {
    const hits = (c.made ?? []).filter((m) => m.itemId === itemId);
    return c.menuId && hits.length === 1 ? hits[0]! : null;
  }

  private async home(): Promise<Out> {
    const [addr, h] = [await this.address(), await this.history()];
    const s = await this.load();
    const orders = "orders" in h ? h.orders : [];
    const active = (s.placed ?? []).filter((p) => this.now - p.at < ACTIVE_MS).map((p) => p.id);
    // The open cart with its lines read live (#1207), so the DoorDash tab shows what Skippy put in it the moment it
    // opens; when DoorDash can't be read just now, the cart as kept (its store, no lines).
    const live = s.cart ? await this.cart().catch(() => null) : null;
    const cart = live && (live[1] ?? 200) < 400 ? (live[0] as { cart: ReturnType<Orders["cartView"]> }).cart : this.cartView((await this.load()).cart);
    return [{ ok: true, address: addr ? { label: addr.label } : null, usuals: usualsOf(orders), recent: orders.slice(0, 5), picks: picksOf(orders, this.now), been: [...new Set(orders.map((o) => o.storeId).filter(Boolean))], cart, active, ...("orders" in h ? {} : { historyError: errorOf(h).error }) }];
  }

  /** The DoorDash tab's Nearby: `find-nearby-stores`, kept 20 minutes so opening the tab doesn't call DoorDash each time. */
  private async nearby(): Promise<Out> {
    const s = await this.load();
    if (s.nearby && this.now - s.nearby.at < NEARBY_MS && this.now >= s.nearby.at) return [{ ok: true, stores: s.nearby.stores }];
    const r = await this.run(["find-nearby-stores", "--max", "16"], INTENT.browse);
    if (r.code !== 0) return this.fail(r);
    const stores = storesOf(r.json, 16);
    await this.save({ ...(await this.load()), nearby: { at: this.now, stores } });
    return [{ ok: true, stores, ...(stores.length ? {} : { text: textOf(r.json) }) }];
  }

  private async search(q: unknown): Promise<Out> {
    const query = str(q, 60);
    if (!query) return [{ error: "bad-request" }, 400];
    const addr = await this.address();
    // Without an address the CLI falls back to a default location far away: refuse instead.
    if (!addr) return [{ error: "no-address" }, 409];
    const r = await this.run(["search", "-q", query, "--limit", "12", "--address-id", addr.id], INTENT.browse);
    if (r.code !== 0) return this.fail(r);
    const stores = storesOf(r.json, 12);
    return [{ ok: true, stores, ...(stores.length ? {} : { text: textOf(r.json) }) }];
  }

  private async menu(raw: unknown): Promise<Out> {
    const storeId = storeIdOf(raw);
    if (!storeId) return [{ error: "bad-request" }, 400];
    const r = await this.run(["menu", "--store-id", storeId], INTENT.browse);
    if (r.code !== 0) return this.fail(r);
    const menu = menuOf(r.json, storeId);
    return menu ? [{ ok: true, menu }] : [{ ok: true, menu: null, text: textOf(r.json) ?? "DoorDash sent a menu this page can't read." }];
  }

  private async item(rawStore: unknown, rawMenu: unknown, rawItem: unknown): Promise<Out> {
    const storeId = storeIdOf(rawStore);
    const menuId = idOf(rawMenu);
    const itemId = itemIdOf(rawItem);
    if (!storeId || !menuId || !itemId) return [{ error: "bad-request" }, 400];
    const r = await this.run(["restaurant-item-details", "--store-id", storeId, "--menu-id", menuId, "--item-id", itemId], INTENT.browse);
    if (r.code !== 0) return this.fail(r);
    const item = itemDetailsOf(r.json);
    return item ? [{ ok: true, item }] : [{ ok: true, item: null, text: textOf(r.json) ?? "DoorDash sent details this page can't read." }];
  }

  /* ── The cart ── */

  /** Items to add: one item, its quantity and its chosen options (ids from the item's details). */
  private itemOf(raw: unknown): { id: string; name: string; qty: number; options: Nested[] } | null {
    const i = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
    const id = itemIdOf(i.id);
    const name = str(i.name, 90);
    const qty = typeof i.qty === "number" && Number.isInteger(i.qty) && i.qty >= 1 && i.qty <= 20 ? i.qty : null;
    if (!id || !name || !qty) return null;
    const opts = Array.isArray(i.options) ? i.options.slice(0, 30) : [];
    const options: Nested[] = [];
    for (const raw of opts) {
      const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
      const oid = idOf(o.id);
      const oname = str(o.name, 80);
      if (!oid || !oname) return null;
      options.push({ id: oid, name: oname, quantity: 1 });
    }
    return { id, name, qty, options };
  }

  private addCmd(at: { storeId: string; menuId: string; uuid: string | null }, i: { id: string; name: string; qty: number; options: Nested[] }): string[] {
    const items = JSON.stringify([{ item_id: i.id, item_name: i.name, quantity: i.qty, ...(i.options.length ? { nested_options: i.options } : {}) }]);
    return ["cart", "add-items", "--store-id", at.storeId, "--menu-id", at.menuId, "--items-json", items, ...(at.uuid ? ["--cart-uuid", at.uuid] : [])];
  }

  /** The menu a shop's item is on: `find-items` doesn't say, `item-details` does. */
  private async menuFor(storeId: string, itemId: string): Promise<string | Out> {
    const d = await this.run(["item-details", "--store-id", storeId, "--item-id", itemId], INTENT.grocery);
    return (d.code === 0 ? menuIdOf(d.json) : null) ?? (d.code === 0 ? [{ error: "vendor" }, 502] : this.fail(d));
  }

  /**
   * One open cart per store at DoorDash: before the first add at a store, `cart list` checks for one Nikita may have
   * forgotten. `open: "use"` adds to it, `open: "fresh"` deletes it first; without either the answer asks.
   */
  private async openCartAt(storeId: string, open: unknown): Promise<{ uuid: string | null } | Out> {
    const r = await this.run(["cart", "list", "--store-id", storeId], INTENT.cart);
    if (r.code !== 0) return this.fail(r);
    const found = cartsOf(r.json).find((c) => !c.storeId || c.storeId === storeId);
    if (!found) return { uuid: null };
    if (open === "use") return { uuid: found.uuid };
    if (open === "fresh") {
      const d = await this.run(["cart", "delete", "--cart-uuid", found.uuid], INTENT.cart);
      if (d.code !== 0) return this.fail(d);
      return { uuid: null };
    }
    return [{ error: "open-cart", count: found.count }, 409];
  }

  private async add(b: Record<string, unknown>): Promise<Out> {
    const storeId = storeIdOf(b.storeId);
    const item = this.itemOf(b.item);
    if (!storeId || !item) return [{ error: "bad-request" }, 400];
    const menuId = idOf(b.menuId) ?? (await this.menuFor(storeId, item.id));
    if (Array.isArray(menuId)) return menuId;
    const s = await this.load();
    let uuid = s.cart && s.cart.storeId === storeId && !s.cart.maybeSpentAt ? s.cart.uuid : null;
    if (!uuid) {
      const got = await this.openCartAt(storeId, b.open);
      if (Array.isArray(got)) return got;
      uuid = got.uuid;
    }
    const r = await this.run(this.addCmd({ storeId, menuId, uuid }, item), INTENT.cart);
    const errors = r.json ? itemErrorsOf(r.json) : [];
    if (r.code !== 0) return this.fail(r, errors.length ? { errors } : {});
    const cart = cartOf(r.json);
    const nextUuid = cart?.uuid ?? uuid;
    if (!nextUuid) return [{ error: errors.length ? "rejected" : "vendor", errors, message: failureOf(r.json) ?? textOf(r.json, 300) }, errors.length ? 422 : 502];
    const stored: StoredCart = { uuid: nextUuid, storeId, storeName: cart?.storeName ?? str(b.storeName, 80) ?? s.cart?.storeName ?? null, menuId };
    const same = s.cart?.uuid === nextUuid ? s.cart : null;
    const line = str(b.for, 60);
    const listed = [...(same?.listed ?? []), ...(line && !errors.length ? [{ itemId: item.id, names: [line] }] : [])];
    const made = errors.length ? (same?.made ?? []) : withMade(same?.made, [{ itemId: item.id, name: item.name, options: item.options }]);
    if (listed.length) stored.listed = listed;
    if (made.length) stored.made = made;
    await this.save({ ...s, cart: stored, previews: [] });
    return [{ ok: !errors.length, errors, cart: this.cartView(stored, cart) }];
  }

  private async cart(): Promise<Out> {
    const s = await this.load();
    if (!s.cart) return [{ ok: true, cart: null }];
    const r = await this.run(["cart", "show", "--cart-uuid", s.cart.uuid], INTENT.cart);
    if (r.code !== 0) {
      // A cart DoorDash no longer has (submitted elsewhere, or abandoned) is let go.
      if (r.kind === "rejected") {
        await this.save({ ...s, cart: null, previews: [] });
        return [{ ok: true, cart: null, note: "gone" }];
      }
      return this.fail(r);
    }
    return [{ ok: true, cart: this.cartView(s.cart, cartOf(r.json)) }];
  }

  /**
   * A line's quantity. Whether DoorDash folds a second add into the first line isn't documented, so more is an add of
   * the difference (right either way), and fewer takes the line out first, then adds what's left of it.
   */
  private async qty(rawLine: unknown, want: unknown): Promise<Out> {
    const lineId = idOf(rawLine);
    const s = await this.load();
    const c = s.cart;
    if (!lineId || !c || c.maybeSpentAt || typeof want !== "number" || !Number.isInteger(want) || want < 1 || want > 20) return [{ error: "bad-request" }, 400];
    const shown = await this.run(["cart", "show", "--cart-uuid", c.uuid], INTENT.cart);
    if (shown.code !== 0) return this.fail(shown);
    const now = cartOf(shown.json);
    const line = now?.lines.find((l) => l.id === lineId);
    const made = line && !line.unit ? this.madeOf(c, line.itemId) : null;
    if (!line || !made || !c.storeId || !c.menuId) return [{ error: "cant-change", cart: this.cartView(c, now) }, 409];
    if (want === line.qty) return [{ ok: true, cart: this.cartView(c, now) }];
    await this.save({ ...s, previews: [] });
    const fewer = want < line.qty;
    if (fewer) {
      const out = await this.run(["cart", "remove-item", "--cart-uuid", c.uuid, "--cart-item-id", lineId], INTENT.cart);
      if (out.code !== 0) return this.fail(out);
    }
    const r = await this.run(this.addCmd({ storeId: c.storeId, menuId: c.menuId, uuid: c.uuid }, { id: made.itemId, name: made.name, qty: fewer ? want : want - line.qty, options: made.options }), INTENT.cart);
    const bad = r.code !== 0 || itemErrorsOf(r.json).length > 0;
    // A cart whose last line was taken out may come back as a new one.
    const uuid = (!bad && cartOf(r.json)?.uuid) || c.uuid;
    const next = { ...c, uuid };
    // Out of the cart and not back in: it isn't ordered, so it isn't ticked off either.
    if (bad && fewer && next.listed) next.listed = next.listed.filter((l) => l.itemId !== made.itemId);
    await this.save({ ...(await this.load()), cart: next, previews: [] });
    if (!bad) return [{ ok: true, cart: this.cartView(next, cartOf(r.json)) }];
    const after = (await this.cart())[0] as Record<string, unknown>;
    return [{ ok: false, error: fewer ? "fell-out" : "cant-change", name: made.name, ...("cart" in after && { cart: after.cart }) }];
  }

  private async remove(raw: unknown): Promise<Out> {
    const lineId = idOf(raw);
    const s = await this.load();
    if (!lineId || !s.cart) return [{ error: "bad-request" }, 400];
    const r = await this.run(["cart", "remove-item", "--cart-uuid", s.cart.uuid, "--cart-item-id", lineId], INTENT.cart);
    if (r.code !== 0) return this.fail(r);
    const cart = cartOf(r.json);
    // Only what's surely still in the cart gets ticked off later.
    const left = new Set(cart?.lines.map((l) => l.itemId));
    await this.save({ ...s, cart: { ...s.cart, ...(s.cart.listed && { listed: s.cart.listed.filter((l) => left.has(l.itemId)) }) }, previews: [] });
    return [{ ok: true, cart: this.cartView(s.cart, cart) }];
  }

  /** Start over: the cart is deleted at DoorDash (unless it may already be an order) and forgotten here. */
  private async clear(): Promise<Out> {
    const s = await this.load();
    if (s.cart && !s.cart.maybeSpentAt) {
      const r = await this.run(["cart", "delete", "--cart-uuid", s.cart.uuid], INTENT.cart);
      if (r.code !== 0 && r.kind !== "rejected") return this.fail(r);
    }
    await this.save({ ...s, cart: null, previews: [] });
    return [{ ok: true, cart: null }];
  }

  private async promo(raw: unknown): Promise<Out> {
    const code = typeof raw === "string" && /^[A-Za-z0-9_-]{2,30}$/.test(raw.trim()) ? raw.trim() : null;
    const s = await this.load();
    if (!code || !s.cart) return [{ error: "bad-request" }, 400];
    const r = await this.run(["promo", "apply", "--cart-uuid", s.cart.uuid, "--promo-code", code], INTENT.cart);
    if (r.code !== 0 && !r.json) return this.fail(r);
    const p = promoOf(r.json);
    await this.save({ ...s, previews: [] });
    return [{ ok: p.ok, discountCents: p.discountCents, message: p.message ?? (p.ok ? null : "DoorDash didn't take that code.") }];
  }

  /* ── Preview and place ── */

  private previewArgs(uuid: string, opts: StoredPreview["opts"], cardId?: string | null): string[] {
    return ["order", "preview", "--cart-uuid", uuid, ...(opts.fulfillment ? ["--fulfillment", opts.fulfillment] : []), ...(opts.at ? ["--scheduled-time", opts.at] : []), ...(opts.priority ? ["--priority"] : []), ...(cardId && !opts.at ? ["--card-id", cardId] : [])];
  }

  /** The card a preview will charge, by name only: the previewed card (ASAP), else the default card. */
  private async cardName(view: DdPreviewView, opts: StoredPreview["opts"]): Promise<string | null> {
    if (view.card && !opts.at) return view.card;
    const r = await this.run(["payment-method", "list"], INTENT.checkout);
    return r.code === 0 ? defaultCardOf(r.json) : null;
  }

  private async preview(b: Record<string, unknown>): Promise<Out> {
    const s = await this.load();
    if (!s.cart) return [{ error: "no-cart" }, 409];
    if (s.cart.maybeSpentAt) return [{ error: "maybe-placed" }, 409];
    const fulfillment: Fulfillment | null = b.fulfillment === "delivery" || b.fulfillment === "pickup" ? b.fulfillment : null;
    const at = b.at === undefined || b.at === null || b.at === "asap" ? null : isoAhead(b.at, this.now);
    if (b.at && b.at !== "asap" && !at) return [{ error: "bad-time" }, 400];
    // Priority is ASAP delivery only.
    const priority = b.priority === true && !at && fulfillment !== "pickup";
    const opts = { fulfillment, at, priority };
    const r = await this.run(this.previewArgs(s.cart.uuid, opts), INTENT.checkout);
    if (r.code !== 0) return this.fail(r);
    const parsed = previewOf(r.json);
    if (!parsed) return [{ ok: false, error: "unreadable", text: failureOf(r.json) ?? textOf(r.json) ?? "DoorDash didn't price this cart." }];
    const card = await this.cardName(parsed.view, opts);
    // The address's label for the screen (its id stays here); read once, then kept half a day.
    await this.address();
    const pickup = (parsed.view.fulfillment ?? fulfillment) === "pickup";
    const stored: StoredPreview = { id: newId(), at: this.now, cartUuid: s.cart.uuid, opts, netCents: parsed.view.netCents, cardId: at ? null : parsed.cardId, pickup };
    const fresh = await this.load();
    await this.save({ ...fresh, previews: [...(fresh.previews ?? []), stored] });
    return [{ ok: true, preview: this.previewOut(stored, parsed.view, card, await this.load()) }];
  }

  private previewOut(p: StoredPreview, view: DdPreviewView, card: string | null, s: OrderState): PreviewOut {
    const have = new Set(view.lines.map((l) => l.name.toLowerCase()));
    const dropped = (s.cart?.expected ?? []).filter((n) => !have.has(n.replace(/^\d+(\.\d+)?× /, "").toLowerCase())).slice(0, 20);
    return {
      id: p.id,
      until: new Date(p.at + PREVIEW_MS).toISOString(),
      ...view,
      card,
      cardNote: card ? null : "DoorDash will charge your default payment method on file.",
      address: s.address ? (s.address.label ?? "your default address") : "your default address",
      storeName: s.cart?.storeName ?? null,
      scheduled: p.opts.at,
      priority: p.opts.priority,
      pickup: p.pickup,
      dropped,
      capCents: ORDER_CAP_CENTS,
    };
  }

  private async place(b: Record<string, unknown>): Promise<Out> {
    const key = typeof b.key === "string" && KEY_SHAPE.test(b.key) ? b.key : null;
    const previewId = typeof b.previewId === "string" && /^[0-9a-f]{16}$/.test(b.previewId) ? b.previewId : null;
    const tip = typeof b.tipCents === "number" && Number.isInteger(b.tipCents) && b.tipCents >= 0 && b.tipCents <= TIP_MAX ? b.tipCents : null;
    const total = typeof b.totalCents === "number" && Number.isInteger(b.totalCents) && b.totalCents > 0 ? b.totalCents : null;
    if (!key || !previewId || tip === null || total === null) return [{ error: "bad-request" }, 400];
    return (await this.placeCore({ key, previewId, tipCents: tip, totalCents: total })).out;
  }

  /**
   * The one placement path (#1195): the Order tab's Place and Skippy's spoken confirm (./voice.ts) both come here, so
   * both get the same rules. The key is the one-time idempotency key; the preview, tip and total are what Nikita saw
   * (or heard). Priced again before submit; refused if the total or the card changed (with the new preview), over the
   * cap, without the lease, or on a spent or stale preview; an unclear submit is never retried.
   */
  async placeCore(a: { key: string; previewId: string; tipCents: number; totalCents: number }): Promise<PlaceOutcome> {
    const { key, previewId } = a;
    const tip = a.tipCents;
    const total = a.totalCents;
    const refused = (out: Out): PlaceOutcome => ({ kind: "refused", out });
    if (!KEY_SHAPE.test(key) || !/^[0-9a-f]{16}$/.test(previewId) || !Number.isInteger(tip) || tip < 0 || tip > TIP_MAX || !Number.isInteger(total) || total <= 0) return refused([{ error: "bad-request" }, 400]);

    // The same key again: the first outcome, never a second order.
    const before = await this.load();
    const had = before.placements?.[key];
    if (had) return { kind: "placement", placement: had, out: [this.placementOut(had), had.status === "placed" ? 200 : 409] };

    if (!(await this.vault.lease("doordash-place", PLACE_LEASE_MS, this.now))) return refused([{ error: "placing" }, 409]);
    try {
      const s = await this.load();
      const dup = s.placements?.[key];
      if (dup) return { kind: "placement", placement: dup, out: [this.placementOut(dup), 409] };
      if (s.cart?.maybeSpentAt) return refused([{ error: "maybe-placed" }, 409]);
      const p = (s.previews ?? []).find((x) => x.id === previewId);
      if (!s.cart || !p || p.cartUuid !== s.cart.uuid) return refused([{ error: "stale" }, 409]);
      if (p.spent) return refused([{ error: "spent" }, 409]);
      if (this.now - p.at > PREVIEW_MS || p.at > this.now + 60_000) return refused([{ error: "stale" }, 409]);
      if (p.pickup && tip !== 0) return refused([{ error: "bad-request" }, 400]);
      if (p.netCents + tip !== total) return refused([{ error: "total-mismatch" }, 409]);
      if (total > ORDER_CAP_CENTS) return refused([{ error: "over-cap", capCents: ORDER_CAP_CENTS }, 422]);

      // Priced again, now: the same flags and card, or nothing is placed.
      const again = await this.run(this.previewArgs(s.cart.uuid, p.opts, p.cardId), INTENT.checkout);
      if (again.code !== 0) return refused(await this.fail(again));
      const parsed = previewOf(again.json);
      if (!parsed) return refused([{ error: "unreadable", text: failureOf(again.json) ?? textOf(again.json) ?? "DoorDash didn't price this cart." }, 502]);
      const cardNow = p.opts.at ? null : parsed.cardId;
      if (parsed.view.netCents !== p.netCents || (p.cardId && cardNow !== p.cardId)) {
        const fresh: StoredPreview = { id: newId(), at: this.now, cartUuid: s.cart.uuid, opts: p.opts, netCents: parsed.view.netCents, cardId: cardNow, pickup: p.pickup };
        await this.save({ ...s, previews: [...(s.previews ?? []).map((x) => (x.id === p.id ? { ...x, spent: true } : x)), fresh] });
        const card = await this.cardName(parsed.view, p.opts);
        const preview = this.previewOut(fresh, parsed.view, card, s);
        return { kind: "changed", preview, out: [{ error: "changed", preview }, 409] };
      }
      if (parsed.view.netCents + tip > ORDER_CAP_CENTS) return refused([{ error: "over-cap", capCents: ORDER_CAP_CENTS }, 422]);

      // Spent before submit runs: a retry of any kind finds this, not a fresh chance to order.
      const placing: Placement = { at: this.now, previewId: p.id, status: "submitting", totalCents: total };
      await this.save({ ...s, previews: (s.previews ?? []).map((x) => (x.id === p.id ? { ...x, spent: true } : x)), placements: { ...s.placements, [key]: placing } });

      const cmd = [
        "order",
        "submit",
        "--cart-uuid",
        s.cart.uuid,
        "--tip-cents",
        String(tip),
        ...(p.opts.fulfillment ? ["--fulfillment", p.opts.fulfillment] : []),
        ...(p.opts.at ? ["--scheduled-time", p.opts.at] : []),
        ...(p.opts.priority ? ["--priority"] : []),
        ...(p.cardId && !p.opts.at ? ["--card-id", p.cardId] : []),
        "--yes",
      ];
      const r = await this.run(cmd, INTENT.checkout, 45_000);
      return await this.settle(key, placing, r);
    } finally {
      await this.vault.release("doordash-place");
    }
  }

  /** What submit's exit means: placed, refused (nothing ordered), or maybe placed (never retried). */
  private async settle(key: string, placing: Placement, r: DdResult): Promise<PlaceOutcome> {
    const s = await this.load();
    const sub = r.json ? submitOf(r.json) : { orderUuid: null, restricted: false, failure: null };
    const definite = r.kind === "spawn" || r.kind === "usage" || r.kind === "auth" || r.kind === "gated" || r.kind === "rejected";
    let done: Placement;
    let next: OrderState = s;
    if (r.code === 0 && sub.orderUuid && !sub.failure) {
      done = { ...placing, status: "placed", orderUuid: sub.orderUuid };
      next = { ...s, cart: null, previews: [], placed: [{ id: sub.orderUuid, at: this.now }, ...(s.placed ?? [])] };
    } else if ((r.code === 0 && sub.failure) || definite) {
      done = { ...placing, status: "failed", error: sub.restricted ? "restricted" : r.kind === "auth" ? "expired" : r.kind === "gated" ? "gated" : "refused" };
    } else {
      // Exit 5, a timeout, a service error, or a success with no order id: it may have gone through. Look once.
      const found = await this.recentOrderAt(s.cart?.storeId ?? null, placing.at);
      done = { ...placing, status: found ? "placed" : "maybe", orderUuid: found };
      next = found ? { ...s, cart: null, previews: [], placed: [{ id: found, at: this.now }, ...(s.placed ?? [])] } : { ...s, cart: s.cart ? { ...s.cart, maybeSpentAt: this.now } : null, previews: [] };
    }
    await this.save({ ...next, placements: { ...next.placements, [key]: done } });
    this.deps.log(`doordash: placement ${done.status}`);
    // The order stands whatever happens here: at worst he ticks the list himself.
    if (done.status === "placed" && s.cart?.listed?.length) {
      const ticked = await this.tickListed(s.cart.listed.flatMap((l) => l.names)).catch(() => 0);
      if (ticked) done = { ...done, ticked };
    }
    const message = done.status === "failed" ? (sub.failure ?? null) : null;
    return { kind: "placement", placement: done, message, out: [{ ...this.placementOut(done), ...(message ? { message } : {}) }, done.status === "placed" ? 200 : done.status === "maybe" ? 202 : 422] };
  }

  /** What was ordered is off the Kitchen list, and what the week needed counts as in the house. */
  private async tickListed(names: string[]): Promise<number> {
    const want = new Set(names.map((n) => askName(n).toLowerCase()));
    const hit = await new KitchenList(this.deps.blob!).tickWhere((n) => want.has(askName(n).toLowerCase()), this.now);
    if (hit.length) await boughtForWeek(this.deps.blob!, hit, true).catch(() => undefined);
    return hit.length;
  }

  /** After an unclear submit: an order at the same store in `order history`, started no earlier than the tap. */
  private async recentOrderAt(storeId: string | null, since: number): Promise<string | null> {
    const r = await this.run(["order", "history", "--max", "5", "--days", "1"], INTENT.orders);
    if (r.code !== 0) return null;
    const hit = historyOf(r.json, 5).find((o) => (!storeId || o.storeId === storeId) && o.when && Date.parse(o.when) >= since - 2 * 60_000);
    return hit?.id ?? null;
  }

  private placementOut(p: Placement) {
    return { ok: p.status === "placed", placement: { status: p.status, orderId: p.orderUuid ?? null, error: p.error ?? null, totalCents: p.totalCents, ...(p.ticked && { ticked: p.ticked }) } };
  }

  /* ── Orders ── */

  private async orders(): Promise<Out> {
    const h = await this.history(true);
    if (!("orders" in h)) return this.fail(h);
    const s = await this.load();
    return [{ ok: true, orders: h.orders.slice(0, 25), placed: (s.placed ?? []).map((p) => p.id) }];
  }

  private async status(raw: unknown): Promise<Out> {
    const id = uuidOf(raw);
    if (!id) return [{ error: "bad-request" }, 400];
    const r = await this.run(["order", "status", "--order-uuid", id], INTENT.orders);
    if (r.code !== 0) return this.fail(r);
    const st = statusOf(r.json);
    return [{ ok: true, status: { ...st, final: FINAL_STATUSES.includes(st.status) } }];
  }

  private async receipt(raw: unknown): Promise<Out> {
    const id = uuidOf(raw);
    if (!id) return [{ error: "bad-request" }, 400];
    const r = await this.run(["order", "receipt", "--order-uuid", id], INTENT.orders);
    if (r.code !== 0) return this.fail(r);
    const receipt = receiptOf(r.json);
    return [{ ok: true, receipt, ...(receipt ? {} : { text: textOf(r.json) ?? "DoorDash sent a receipt this page can't read." }) }];
  }

  /**
   * One tap: the old order's cart again (asking first about an open cart at that store), then its preview. `priced`
   * false (Skippy's doordash_add_to_cart, #1207) stops at the cart: no preview, so nothing is priced or placeable yet.
   */
  private async reorder(raw: unknown, open: unknown, priced = true): Promise<Out> {
    const id = uuidOf(raw);
    if (!id) return [{ error: "bad-request" }, 400];
    const h = await this.history();
    const past = "orders" in h ? h.orders.find((o) => o.id === id) : undefined;
    if (past?.storeId) {
      const got = await this.openCartAt(past.storeId, open === "fresh" ? "fresh" : open === "use" ? "use" : undefined);
      if (Array.isArray(got)) return got;
      if (got.uuid) {
        // Keep the open cart instead of reordering.
        const s = await this.load();
        const kept: StoredCart = { uuid: got.uuid, storeId: past.storeId, storeName: past.store, menuId: null };
        await this.save({ ...s, cart: kept, previews: [] });
        return priced ? this.preview({}) : [{ ok: true, kept: true, cart: this.cartView(kept) }];
      }
    }
    const r = await this.run(["order", "reorder", "--order-uuid", id], INTENT.orders);
    if (r.code !== 0) return this.fail(r);
    const failure = failureOf(r.json);
    const cart = cartOf(r.json);
    if (failure || !cart?.uuid) return [{ error: "rejected", message: failure ?? textOf(r.json, 300) ?? "That order can't be repeated." }, 422];
    const s = await this.load();
    const stored: StoredCart = { uuid: cart.uuid, storeId: cart.storeId ?? past?.storeId ?? null, storeName: cart.storeName ?? past?.store ?? null, menuId: null, expected: past?.items.slice(0, 30) };
    await this.save({ ...s, cart: stored, previews: [] });
    return priced ? this.preview({}) : [{ ok: true, cart: this.cartView(stored, cart) }];
  }

  /* ── Groceries: the Shop step's DoorDash switch (phase 3) ── */

  /** The week's store, else the last one picked. */
  private shopStore(s: OrderState, week: unknown): ShopStore | null {
    const w = typeof week === "string" && WEEK.test(week) ? week : null;
    return (w ? s.shop?.byWeek?.[w] : undefined) ?? s.shop?.last ?? null;
  }

  /** The open Kitchen lines, by what DoorDash is asked for (`packs.ts`): two lines of butter are one thing to find. */
  private async kitchenOpen(): Promise<Map<string, string[]>> {
    const items = await new KitchenList(this.deps.blob!).items(this.now).catch(() => []);
    const out = new Map<string, string[]>();
    for (const i of items) {
      const line = i.done ? null : str(i.name, 60);
      if (!line) continue;
      const ask = askName(line);
      const key = [...out.keys()].find((k) => k.toLowerCase() === ask.toLowerCase());
      if (key) out.get(key)!.push(line);
      else if (out.size < GROCERY_MAX) out.set(ask, [line]);
    }
    return out;
  }

  /** An item with enough of it for the lines it's for, and what they asked for ("1½ lb"). */
  private enough<T extends { name: string }>(lines: string[] | undefined, item: T, had = 1, unit: string | null = null): T & { qty: number; need: string | null } {
    const amounts = [...new Set(lines ?? [])].map(amountOf).filter((a) => a !== null);
    const sum = (unit: string) => ({ unit, qty: amounts.reduce((n, a) => n + (a.unit === unit ? a.qty : 0), 0) });
    const needs = [...new Set(amounts.map((a) => a.unit))].map(sum);
    const qty = unit ? Math.max(had, ...needs.map((n) => weightFor(n, had, unit) ?? had)) : Math.max(had, ...needs.map((n) => packsFor(n, item.name)));
    const need = [...new Set(lines ?? [])].map(amountText).filter(Boolean).join(" + ");
    return { ...item, qty, need: need || null };
  }

  private async groceryHome(week: unknown): Promise<Out> {
    const s = await this.load();
    const open = await this.kitchenOpen();
    return [{ ok: true, store: this.shopStore(s, week), open: open.size, cart: this.cartView(s.cart) }];
  }

  private async groceryStores(): Promise<Out> {
    const s = await this.load();
    if (s.shops && this.now - s.shops.at < NEARBY_MS && this.now >= s.shops.at) return [{ ok: true, stores: s.shops.stores }];
    const r = await this.run(["find-nearby-stores", "--vertical", "grocery", "--max", "12"], INTENT.grocery);
    if (r.code !== 0) return this.fail(r);
    const stores = storesOf(r.json, 12);
    if (stores.length) await this.save({ ...(await this.load()), shops: { at: this.now, stores } });
    return [{ ok: true, stores, ...(stores.length ? {} : { text: textOf(r.json) }) }];
  }

  private async groceryPick(b: Record<string, unknown>): Promise<Out> {
    const id = storeIdOf(b.storeId);
    const name = str(b.storeName, 80);
    const week = typeof b.week === "string" && WEEK.test(b.week) ? b.week : null;
    if (!id || !name || !week) return [{ error: "bad-request" }, 400];
    const s = await this.load();
    const store = { id, name };
    await this.save({ ...s, shop: { ...s.shop, last: store, byWeek: { ...s.shop?.byWeek, [week]: store }, menuId: null, menuStore: null } });
    return [{ ok: true, store }];
  }

  /** The open Kitchen list matched at the week's store in one call; what it couldn't find comes back to review. */
  private async groceryBuild(week: unknown): Promise<Out> {
    const s = await this.load();
    const store = this.shopStore(s, week);
    if (!store) return [{ error: "no-store" }, 409];
    const open = await this.kitchenOpen();
    const names = [...open.keys()];
    if (!names.length) return [{ error: "empty-list" }, 409];
    const items = JSON.stringify(names.map((name) => ({ name })));
    const r = await this.run(["build-grocery-list", "--items-json", items, "--store-id", store.id], INTENT.grocery, 90_000);
    if (r.code !== 0) return this.fail(r);
    const list = groceryListOf(r.json);
    if (!list) return [{ ok: false, error: "unreadable", text: failureOf(r.json) ?? textOf(r.json) ?? "DoorDash couldn't build that list." }];
    // The store it really used (it can differ when the picked one can't take the list).
    const used = list.storeId && list.storeId !== store.id ? { id: list.storeId, name: list.storeName ?? store.name } : store;
    const fresh = await this.load();
    await this.save({ ...fresh, shop: { ...fresh.shop, menuId: list.menuId, menuStore: used.id } });
    const lines = list.lines.map((l) => {
      const forName = l.forName ?? listNameFor(l.name, names);
      const on = names.find((n) => n.toLowerCase() === forName?.toLowerCase());
      const asked = on ? open.get(on) : undefined;
      return { ...this.enough(asked, l, l.qty, l.unit), forName, subs: l.subs.map((s) => this.enough(asked, s)) };
    });
    const found = new Set(list.lines.map((l) => (l.forName ?? "").toLowerCase()).filter(Boolean));
    const missing = list.missing.length ? list.missing : list.lines.some((l) => l.forName) ? names.filter((n) => !found.has(n.toLowerCase())) : [];
    return [{ ok: true, store: used, asked: names, lines, missing: missing.slice(0, GROCERY_MAX), message: list.message }];
  }

  /** Anything at any shop, on the list or not. */
  private async shopFind(rawStore: unknown, q: unknown): Promise<Out> {
    const storeId = storeIdOf(rawStore);
    const query = str(q, 60);
    if (!storeId || !query) return [{ error: "bad-request" }, 400];
    const r = await this.run(["find-items", "--store-id", storeId, "-q", query], INTENT.browse);
    if (r.code !== 0) return this.fail(r);
    const items = foundItemsOf(r.json, query, 24);
    return [{ ok: true, items, ...(items.length ? {} : { text: textOf(r.json) }) }];
  }

  private async groceryFind(q: unknown): Promise<Out> {
    const query = str(q, 60);
    const s = await this.load();
    const store = s.shop?.menuStore ? { id: s.shop.menuStore } : this.shopStore(s, null);
    if (!query) return [{ error: "bad-request" }, 400];
    if (!store) return [{ error: "no-store" }, 409];
    const r = await this.run(["find-items", "--store-id", store.id, "-q", query], INTENT.grocery);
    if (r.code !== 0) return this.fail(r);
    const open = await this.kitchenOpen();
    const asked = [...open].find(([name]) => name.toLowerCase() === query.toLowerCase())?.[1];
    return [{ ok: true, items: foundItemsOf(r.json, query).map((i) => this.enough(asked, i)) }];
  }

  /** The reviewed lines into one DoorDash cart at the week's store (asking first about a cart already open there). */
  private async groceryAdd(raw: unknown, open: unknown): Promise<Out> {
    const s = await this.load();
    const storeId = s.shop?.menuStore ?? this.shopStore(s, null)?.id ?? null;
    if (!storeId || !Array.isArray(raw) || !raw.length || raw.length > GROCERY_MAX) return [{ error: "bad-request" }, 400];
    const lines: { item_id: string; item_name: string; quantity: number }[] = [];
    const listed: { itemId: string; name: string; names: string[] }[] = [];
    for (const l of raw) {
      const o = l && typeof l === "object" ? (l as Record<string, unknown>) : {};
      const id = itemIdOf(o.id);
      const name = str(o.name, 90);
      const qty = typeof o.qty === "number" && o.qty > 0 && o.qty <= 99 && Math.round(o.qty * 100) === o.qty * 100 ? o.qty : null;
      if (!id || !name || qty === null) return [{ error: "bad-request" }, 400];
      lines.push({ item_id: id, item_name: name, quantity: qty });
      const names = Array.isArray(o.for) ? o.for.slice(0, 10).flatMap((n) => str(n, 60) ?? []) : [];
      if (names.length) listed.push({ itemId: id, name, names });
    }
    let menuId = s.shop?.menuStore === storeId ? (s.shop?.menuId ?? null) : null;
    if (!menuId) {
      const got = await this.menuFor(storeId, lines[0]!.item_id);
      if (Array.isArray(got)) return got;
      menuId = got;
    }
    let uuid = s.cart && s.cart.storeId === storeId && !s.cart.maybeSpentAt ? s.cart.uuid : null;
    if (!uuid) {
      const got = await this.openCartAt(storeId, open);
      if (Array.isArray(got)) return got;
      uuid = got.uuid;
    }
    const cmd = ["cart", "add-items", "--store-id", storeId, "--menu-id", menuId, "--items-json", JSON.stringify(lines), ...(uuid ? ["--cart-uuid", uuid] : [])];
    const r = await this.run(cmd, INTENT.grocery);
    const errors = r.json ? itemErrorsOf(r.json) : [];
    if (r.code !== 0) return this.fail(r, errors.length ? { errors } : {});
    const cart = cartOf(r.json);
    const nextUuid = cart?.uuid ?? uuid;
    if (!nextUuid) return [{ error: errors.length ? "rejected" : "vendor", errors, message: failureOf(r.json) ?? textOf(r.json, 300) }, errors.length ? 422 : 502];
    const storeName = cart?.storeName ?? s.shop?.last?.name ?? null;
    const fresh = await this.load();
    // Added in two goes: the first ones are still in it. One DoorDash turned down isn't.
    const refused = new Set(errors.map((e) => e.name.toLowerCase()));
    const kept = [...(fresh.cart?.uuid === nextUuid ? (fresh.cart.listed ?? []) : []), ...listed.filter((l) => !refused.has(l.name.toLowerCase())).map(({ itemId, names }) => ({ itemId, names }))];
    const whole = lines.filter((l) => Number.isInteger(l.quantity) && !refused.has(l.item_name.toLowerCase()));
    const made = withMade(fresh.cart?.uuid === nextUuid ? fresh.cart.made : [], whole.map((l) => ({ itemId: l.item_id, name: l.item_name, options: [] })));
    const stored: StoredCart = { uuid: nextUuid, storeId, storeName, menuId, made, ...(kept.length && !refused.has("an item") && { listed: kept }) };
    await this.save({ ...fresh, cart: stored, previews: [] });
    return [{ ok: !errors.length, errors, cart: this.cartView(stored, cart) }];
  }
}
