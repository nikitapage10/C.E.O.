import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { HOME, hourIn } from "@ceo/engine/web/home/outside.ts";
import { useDeskAuth } from "@ceo/engine/web/signin.ts";
import type { KitchenItem } from "@ceo/desk/haven.ts";
import { navigateTo, usePathname, useSearch } from "../../../apps/world/src/route.ts";
import { Art, CardsSkeleton } from "./ddbits.tsx";
import { CartDrawer, CartHead, CartPanel } from "./ddCart.tsx";
import { Orders } from "./ddOrders.tsx";
import { Anything } from "./ddShop.tsx";
import { ItemSheet, StorePage } from "./ddStore.tsx";
import {
  ACTIVE_STEPS,
  activeOrderOf,
  cartCents,
  cartCount,
  CUISINES,
  newPlaces,
  shopParam,
  slotParam,
  stepOf,
  storeFacts,
  storeParam,
  withShop,
  withStore,
  withStoreInfo,
} from "./ddtab.ts";
import { useHandheld } from "./kitchen/handheld.ts";
import { onOrdered } from "./groceries.ts";
import { BUSY, DoorDashGate, Placed, PreviewView, type Call } from "./Order.tsx";
import {
  money,
  noteOf,
  orderCall,
  readCart,
  readDetails,
  readMenu,
  readOrder,
  readPreview,
  readStatus,
  readStore,
  readSuggested,
  STATUS_WORDS,
  type Cart,
  type Item,
  type ItemDetails,
  type Menu,
  type OrderReply,
  type OrderStatus,
  type PastOrder,
  type Placement,
  type Preview,
  type Store,
  type Suggested,
} from "./order.ts";
import "./ddtab.css";

/**
 * DoorDash in the kitchen (#1195, /haven/kitchen/doordash), beside meal prep and never tied to it: a meal from anywhere,
 * or anything from a shop (`?shop=`), one cart that can be changed, and suggestions from what he's had and what's near.
 * Placing is the same priced preview and Place as always (Order.tsx; the server's rules are in
 * api/_haven/doordash/order.ts). `?store=<id>` opens a restaurant; the meal plan's order-in meals link here with
 * `?slot=sat-dinner&week=<Monday>`, and its page then offers to remember it for that meal. Pictures are DoorDash's own
 * (parse.ts takes https on its hosts only). Real data only.
 */

type Screen = { k: "browse" } | { k: "preview" } | { k: "placed"; placement: Placement; message: string | null } | { k: "orders" };

/** Something to settle first: a cart already open there, or one at another place. */
interface Asking {
  words: string;
  choices: [label: string, go: () => void][];
}

/** One add: the place, its menu when known, the item and its choices, and the Kitchen list line it covers. */
interface Add {
  store: { id: string; name: string };
  menuId: string | null;
  item: { id: string; name: string };
  qty: number;
  options: { id: string; name: string }[];
  line?: string | null;
}

/** The calls that change something: they hold the buttons while they run. Reads run beside each other. */
const WRITES = new Set(["add", "qty", "remove", "clear", "promo", "preview", "place", "reorder"]);

const listOf = <T,>(v: unknown, read: (x: unknown) => T | null): T[] => (Array.isArray(v) ? v : []).map(read).filter((x): x is T => x !== null);

export default function DoorDashTab({ items, ways }: { items: KitchenItem[] | null; ways: HTMLElement | null }) {
  return (
    <div className="dd-root">
      <DoorDashGate intro="Order a meal or shop for anything here." loading={<Waiting />}>
        {(onExpired) => <Dash onExpired={onExpired} items={items} ways={ways} />}
      </DoorDashGate>
    </div>
  );
}

const Waiting = () => (
  <div className="dd-page" aria-busy="true" aria-label="Loading DoorDash">
    <CardsSkeleton n={8} />
  </div>
);

function Dash({ onExpired, items, ways }: { onExpired: () => void; items: KitchenItem[] | null; ways: HTMLElement | null }) {
  const pathname = usePathname();
  const search = useSearch();
  const storeId = storeParam(search);
  const shop = storeId ? null : shopParam(search);
  const slot = slotParam(search);
  const phone = useHandheld();
  const [screen, setScreen] = useState<Screen>({ k: "browse" });
  const [cart, setCart] = useState<Cart | null>(null);
  const [read, setRead] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [asking, setAsking] = useState<Asking | null>(null);
  const [drawer, setDrawer] = useState(false);
  // What the home read gave: past orders in three cuts, the address's label, and orders placed in the last hours.
  const [picks, setPicks] = useState<Suggested[] | null>(null);
  const [usuals, setUsuals] = useState<PastOrder[]>([]);
  const [recent, setRecent] = useState<PastOrder[]>([]);
  const [been, setBeen] = useState<string[]>([]);
  const [address, setAddress] = useState<string | null>(null);
  const [activeIds, setActiveIds] = useState<string[]>([]);
  const [placedId, setPlacedId] = useState<string | null>(null);
  const [nearby, setNearby] = useState<Store[] | null>(null);
  const [nearbyNote, setNearbyNote] = useState<string | null>(null);
  const [results, setResults] = useState<{ query: string; stores: Store[] | null; said: string | null } | null>(null);
  const [shops, setShops] = useState<Store[]>([]);
  const [look, setLook] = useState<{ q: string; n: number } | null>(null);
  // A store opened from a card: its name and picture show at once, before its menu is read.
  const [hint, setHint] = useState<Store | null>(null);
  const [menus, setMenus] = useState<Record<string, { menu: Menu | null; failed: string | null }>>({});
  const [sheet, setSheet] = useState<{ store: { id: string; name: string }; menuId: string; item: Item; details: ItemDetails | null } | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [added, setAdded] = useState<{ n: number; name: string } | null>(null);

  const call: Call = useCallback(
    async (body, label) => {
      const write = WRITES.has(label);
      if (write) {
        setBusy(label);
        setNote(null);
        setAdded(null);
      }
      const r = await orderCall(body);
      if (write) setBusy(null);
      if (r.status === 401 && r.error === "unauthorized") useDeskAuth.getState().lost();
      else if (r.error === "expired" || r.error === "signed-out") onExpired();
      return r;
    },
    [onExpired],
  );

  const readHome = useCallback(async () => {
    const r = await call({ action: "home" }, "home");
    setRead(true);
    if (!r.ok) {
      setNote(noteOf(r));
      setPicks([]);
      return;
    }
    setPicks(listOf(r.data.picks, readSuggested));
    setUsuals(listOf(r.data.usuals, readOrder));
    setRecent(listOf(r.data.recent, readOrder));
    setBeen((Array.isArray(r.data.been) ? r.data.been : []).filter((x): x is string => typeof x === "string").slice(0, 60));
    setActiveIds((Array.isArray(r.data.active) ? r.data.active : []).filter((x): x is string => typeof x === "string" && /^[0-9a-fA-F-]{8,64}$/.test(x)).slice(0, 3));
    const a = r.data.address as { label?: unknown } | null;
    setAddress(a ? (typeof a.label === "string" ? a.label.slice(0, 30) : "your default address") : null);
    setCart(readCart(r.data.cart));
  }, [call]);
  useEffect(() => {
    void readHome();
    void call({ action: "nearby" }, "nearby").then((r) => {
      const stores = r.ok ? listOf(r.data.stores, readStore) : [];
      setNearby(stores);
      if (!r.ok) setNearbyNote(noteOf(r));
      else if (!stores.length) setNearbyNote(r.text ?? "DoorDash didn't list any places nearby just now.");
    });
  }, [call, readHome]);
  // A grocery order from the week's list was placed in here too: what's left of the cart is read again.
  useEffect(() => onOrdered(() => void readHome()), [readHome]);

  // Everything a store list has read, by id: past orders and a store's page borrow its picture, rating and fee.
  const known = useMemo(() => {
    const m = new Map<string, Store>();
    for (const s of [...(nearby ?? []), ...(results?.stores ?? []), ...shops]) if (!m.has(s.id)) m.set(s.id, s);
    if (hint && !m.has(hint.id)) m.set(hint.id, hint);
    return m;
  }, [nearby, results, shops, hint]);

  /* ── menus: the open restaurant's, and the cart's, for what goes with it ── */
  const asked = useRef(new Set<string>());
  const readMenuOf = useCallback(
    async (id: string) => {
      if (asked.current.has(id)) return;
      asked.current.add(id);
      const r = await call({ action: "menu", storeId: id }, "menu");
      const menu = r.ok ? readMenu(r.data.menu) : null;
      if (!r.ok) asked.current.delete(id);
      setMenus((m) => ({ ...m, [id]: { menu, failed: menu ? null : r.ok ? "" : noteOf(r) } }));
    },
    [call],
  );
  useEffect(() => {
    if (storeId) void readMenuOf(storeId);
  }, [storeId, readMenuOf]);
  const fromShop = !!cart?.storeId && (shops.some((s) => s.id === cart.storeId) || (menus[cart.storeId]?.menu === null && menus[cart.storeId]?.failed === ""));
  const cartOpen = drawer || !phone;
  useEffect(() => {
    if (cartOpen && cart?.storeId && cart.lines.length && !fromShop) void readMenuOf(cart.storeId);
  }, [cartOpen, cart, fromShop, readMenuOf]);
  // A place with no menu to read is a shop: it opens on the shopping side.
  const opened = storeId ? menus[storeId] : undefined;
  useEffect(() => {
    if (storeId && opened && !opened.menu && opened.failed === "") navigateTo(withShop(pathname, search, storeId));
  }, [storeId, opened, pathname, search]);

  const runSearch = async (query: string) => {
    const q = query.trim().slice(0, 60);
    if (!q) return;
    setResults({ query: q, stores: null, said: null });
    const r = await call({ action: "search", query: q }, "search");
    if (!r.ok) {
      setResults(null);
      return setNote(noteOf(r));
    }
    setResults({ query: q, stores: listOf(r.data.stores, readStore), said: r.text });
  };

  const browse = (to: string) => {
    setScreen({ k: "browse" });
    setNote(null);
    navigateTo(to);
  };
  const openStore = (s: { id: string; name: string; image?: string | null }) => {
    setHint({ eta: null, pickup: null, miles: null, rating: null, logo: null, fee: null, cuisine: null, ...s, image: s.image ?? null });
    browse(withStore(pathname, search, s.id));
  };

  const priced = (r: OrderReply) => {
    const p = readPreview(r.data.preview);
    if (!p) return setNote(r.text ?? noteOf(r));
    setPreview(p);
    setDrawer(false);
    setScreen({ k: "preview" });
  };

  const oldOrFresh = (count: number, go: (open: "use" | "fresh") => void): Asking => ({
    words: `You already have a cart open there with ${count} ${count === 1 ? "thing" : "things"} in it.`,
    choices: [
      ["Add to it", () => go("use")],
      ["Start fresh", () => go("fresh")],
    ],
  });

  const reorder = async (o: PastOrder, open?: "use" | "fresh") => {
    setAsking(null);
    const r = await call({ action: "reorder", orderId: o.id, ...(open && { open }) }, "reorder");
    if (r.error === "open-cart") return setAsking(oldOrFresh(Number(r.data.count) || 0, (choice) => void reorder(o, choice)));
    if (!r.ok && !r.data.preview) return setNote(noteOf(r));
    priced(r);
    void call({ action: "cart" }, "cart").then((c) => c.ok && setCart(readCart(c.data.cart)));
  };

  const add = async (a: Add, open?: "use" | "fresh", elsewhere = false) => {
    setAsking(null);
    if (!elsewhere && cart?.lines.length && cart.storeId && cart.storeId !== a.store.id)
      return setAsking({
        words: `Your cart is at ${cart.storeName ?? "another place"}. Starting one at ${a.store.name} leaves it open in DoorDash for later.`,
        choices: [[`Start one at ${a.store.name}`, () => void add(a, open, true)]],
      });
    setAdding(a.item.id);
    const r = await call({ action: "add", storeId: a.store.id, ...(a.menuId && { menuId: a.menuId }), storeName: a.store.name, item: { id: a.item.id, name: a.item.name, qty: a.qty, options: a.options }, ...(a.line && { for: a.line }), ...(open && { open }) }, "add");
    setAdding(null);
    if (r.error === "open-cart") return setAsking(oldOrFresh(Number(r.data.count) || 0, (choice) => void add(a, choice, true)));
    if ("cart" in r.data) setCart(readCart(r.data.cart));
    const errors = Array.isArray(r.data.errors) ? (r.data.errors as { name?: unknown; why?: unknown }[]) : [];
    if (errors.length) return setNote(errors.map((e) => `${String(e.name ?? "An item").slice(0, 60)}: ${String(e.why ?? "couldn't be added").slice(0, 120)}`).join(". "));
    if (!r.ok) return setNote(noteOf(r));
    setSheet(null);
    setAdded((was) => ({ n: (was?.n ?? 0) + 1, name: a.item.name }));
  };
  useEffect(() => {
    if (!added) return;
    const t = window.setTimeout(() => setAdded(null), 2600);
    return () => window.clearTimeout(t);
  }, [added]);

  // One tap on +. A dish with a choice to make opens its sheet instead. One without goes straight in.
  const quick = async (store: { id: string; name: string }, menuId: string, item: Item) => {
    setAdding(item.id);
    const r = await call({ action: "item", storeId: store.id, menuId, itemId: item.id }, "item");
    setAdding(null);
    const d = r.ok ? readDetails(r.data.item) : null;
    if (d && !d.groups.some((g) => g.min > 0)) return void add({ store, menuId, item, qty: 1, options: [] });
    setDrawer(false);
    setSheet({ store, menuId, item, details: d });
  };

  const open = useMemo(() => [...new Set((items ?? []).filter((i) => !i.done).map((i) => i.name))], [items]);
  const count = cartCount(cart);
  const total = cartCents(cart);
  const activeId = placedId ?? activeOrderOf(activeIds, recent, Date.now());
  const cartMenu = cart?.storeId ? (menus[cart.storeId]?.menu ?? null) : null;
  const cartProps = {
    cart,
    read,
    call,
    busy,
    menu: cartMenu,
    had: [...usuals, ...recent, ...(picks ?? [])].filter((o) => o.storeId === cart?.storeId).flatMap((o) => o.items),
    list: fromShop ? open : [],
    onCart: setCart,
    onNote: setNote,
    onReview: () => void call({ action: "preview" }, "preview").then(priced),
    onOrders: () => (setDrawer(false), setScreen({ k: "orders" })),
    onAdd: (item: Item) => cart?.storeId && cartMenu && void quick({ id: cart.storeId, name: cart.storeName ?? "there" }, cartMenu.menuId, item),
    onLook: (line: string) => {
      setDrawer(false);
      setLook((l) => ({ q: line, n: (l?.n ?? 0) + 1 }));
      browse(withShop(pathname, search, cart?.storeId ?? ""));
    },
    onMore: () => {
      if (!cart?.storeId) return;
      setDrawer(false);
      if (fromShop) browse(withShop(pathname, search, cart.storeId));
      else openStore({ id: cart.storeId, name: cart.storeName ?? "" });
    },
  };
  const browsing = screen.k === "browse";
  const here = storeId ? { id: storeId, name: opened?.menu?.storeName ?? known.get(storeId)?.name ?? "there" } : null;

  return (
    <section className={`dd-dash${browsing || screen.k === "orders" ? "" : " is-wide"}`} aria-label="Order from DoorDash">
      {ways
        ? createPortal(
            <button type="button" aria-pressed={screen.k === "orders"} onClick={() => setScreen(screen.k === "orders" ? { k: "browse" } : { k: "orders" })}>
              Orders
            </button>,
            ways,
          )
        : null}
      <div className="dd-page">
        {activeId && screen.k !== "placed" ? <ActiveOrder key={activeId} orderId={activeId} /> : null}
        {asking ? (
          <div className="dd-ask" role="alertdialog" aria-label="Before that goes in">
            <p>{asking.words}</p>
            <div>
              {asking.choices.map(([label, go], i) => (
                <button key={label} type="button" className={i ? "line" : "gold"} disabled={busy !== null} onClick={go}>
                  {label}
                </button>
              ))}
              <button type="button" className="dd-text" onClick={() => setAsking(null)}>
                Never mind
              </button>
            </div>
          </div>
        ) : null}
        {note ? (
          <p className="dd-said is-warn" role="status">
            {note}
          </p>
        ) : null}

        {screen.k === "preview" && preview ? (
          <div className="dd-panel hv-or">
            <PreviewView
              key={preview.id}
              preview={preview}
              call={call}
              busy={busy}
              onPriced={priced}
              onNote={setNote}
              onPlaced={(placement, message) => {
                if (placement.status === "placed") {
                  setCart(null);
                  if (placement.orderId) setPlacedId(placement.orderId);
                }
                setScreen({ k: "placed", placement, message });
              }}
              onBack={() => (setScreen({ k: "browse" }), phone && setDrawer(true))}
            />
          </div>
        ) : screen.k === "placed" ? (
          <div className="dd-panel hv-or">
            <Placed placement={screen.placement} message={screen.message} onOrders={() => setScreen({ k: "orders" })} onCart={() => (setScreen({ k: "browse" }), phone && setDrawer(true))} />
          </div>
        ) : screen.k === "orders" ? (
          <>
            <button type="button" className="dd-text dd-back" onClick={() => setScreen({ k: "browse" })}>
              ‹ Back
            </button>
            <Orders call={call} busy={busy} onReorder={(o) => void reorder(o)} onNote={setNote} />
          </>
        ) : here ? (
          <StorePage
            key={here.id}
            store={here.id}
            menu={opened?.menu ?? null}
            failed={opened?.failed || null}
            info={known.get(here.id) ?? null}
            slot={slot}
            busy={busy}
            adding={adding}
            onItem={(item) => opened?.menu && setSheet({ store: here, menuId: opened.menu.menuId, item, details: null })}
            onQuick={(item) => opened?.menu && void quick(here, opened.menu.menuId, item)}
            onBack={() => browse(withStore(pathname, search, null))}
          />
        ) : (
          <>
            <div className="dd-two" role="group" aria-label="What are you after?">
              <button type="button" aria-pressed={shop === null} onClick={() => browse(withStore(pathname, search, null))}>
                A meal
              </button>
              <button type="button" aria-pressed={shop !== null} onClick={() => browse(withShop(pathname, search, ""))}>
                Anything else
              </button>
              {address ? <small>To {address}</small> : null}
            </div>
            {shop !== null ? (
              <Anything
                shop={shop || null}
                look={look}
                list={open}
                cart={cart}
                call={call}
                busy={busy}
                adding={adding}
                onShop={(id) => navigateTo(withShop(pathname, search, id))}
                onAdd={(store, f, line) => void add({ store, menuId: null, item: f, qty: f.qty, options: [], line })}
                onNote={setNote}
                onShops={setShops}
              />
            ) : (
              <Meals
                slot={slot?.words ?? null}
                picks={picks}
                usuals={usuals}
                recent={recent}
                been={been}
                nearby={nearby}
                nearbyNote={nearbyNote}
                results={results}
                known={known}
                busy={busy}
                onSearch={(q) => void runSearch(q)}
                onClear={() => setResults(null)}
                onStore={openStore}
                onReorder={(o) => void reorder(o)}
              />
            )}
          </>
        )}
      </div>
      {!phone && (browsing || screen.k === "orders") ? (
        <aside className="dd-side dd-cart" aria-label="Your cart">
          <CartHead cart={cart} />
          <CartPanel {...cartProps} />
        </aside>
      ) : null}
      {phone && count && !drawer && (browsing || screen.k === "orders") ? (
        <button type="button" className="dd-cartBar" onClick={() => setDrawer(true)}>
          <span>
            <b>Your cart</b>
            <small>
              {count} {count === 1 ? "thing" : "things"}
              {cart?.storeName ? ` from ${cart.storeName}` : ""}
            </small>
          </span>
          <em>{total !== null ? money(total) : "Open"}</em>
        </button>
      ) : null}
      {drawer && phone ? <CartDrawer {...cartProps} onClose={() => setDrawer(false)} /> : null}
      {sheet ? (
        <ItemSheet
          item={sheet.item}
          preload={sheet.details}
          store={sheet.store.id}
          menuId={sheet.menuId}
          call={call}
          busy={busy}
          onClose={() => setSheet(null)}
          onAdd={(qty, options) => void add({ store: sheet.store, menuId: sheet.menuId, item: sheet.item, qty, options })}
        />
      ) : null}
      <p className={`dd-busy${busy || added ? " is-on" : ""}`} role="status" aria-live="polite">
        {busy ? (BUSY[busy] ?? "Asking DoorDash…") : added ? `${added.name} is in the cart` : ""}
      </p>
    </section>
  );
}

/* ── The Active order strip ── */

function ActiveOrder({ orderId }: { orderId: string }) {
  const [status, setStatus] = useState<OrderStatus | null>(null);
  useEffect(() => {
    let live = true;
    let tries = 0;
    let timer: number | undefined;
    const read = () =>
      void orderCall({ action: "status", orderId }).then((r) => {
        if (!live) return;
        const s = readStatus(r.data.status);
        if (s) setStatus(s);
        tries++;
        // Every 15 s while it's processing, then every minute, for half an hour at most, and only while on screen.
        if (r.ok && !s?.final && tries < 40) timer = window.setTimeout(read, s && s.status !== "pending" ? 60_000 : 15_000);
      });
    read();
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [orderId]);

  if (!status || status.status === "completed" || status.status === "cancelled" || status.status === "not_found") return null;
  const step = stepOf(status.status);
  const warn = step < 0;
  return (
    <section className={`dd-active${warn ? " is-warn" : ""}`} aria-label="Active order" aria-live="polite">
      <span className="dd-activeDot" aria-hidden="true" />
      <div className="dd-activeText">
        <small>Active order</small>
        <b>{STATUS_WORDS[status.status]}</b>
        {status.eta ? <span>{status.eta}</span> : null}
      </div>
      {!warn ? (
        <ol className="dd-steps" aria-label={`Step ${step + 1} of ${ACTIVE_STEPS.length}`}>
          {ACTIVE_STEPS.map((s, i) => (
            <li key={s} className={i < step ? "is-done" : i === step ? "is-now" : undefined}>
              {s}
            </li>
          ))}
        </ol>
      ) : null}
      {status.link ? (
        <a className="dd-activeLink" href={status.link} target="_blank" rel="noopener noreferrer">
          Track in DoorDash
        </a>
      ) : null}
    </section>
  );
}

/* ── A meal: what to order now, new places, everywhere else ── */

function Meals({
  slot,
  picks,
  usuals,
  recent,
  been,
  nearby,
  nearbyNote,
  results,
  known,
  busy,
  onSearch,
  onClear,
  onStore,
  onReorder,
}: {
  /** The planned meal this is for ("Saturday dinner"), or null. */
  slot: string | null;
  picks: Suggested[] | null;
  usuals: PastOrder[];
  recent: PastOrder[];
  been: string[];
  nearby: Store[] | null;
  nearbyNote: string | null;
  results: { query: string; stores: Store[] | null; said: string | null } | null;
  known: ReadonlyMap<string, Store>;
  busy: string | null;
  onSearch: (q: string) => void;
  onClear: () => void;
  onStore: (s: { id: string; name: string; image?: string | null }) => void;
  onReorder: (o: PastOrder) => void;
}) {
  const [q, setQ] = useState("");
  // The places he orders from that aren't already suggested above.
  const again = useMemo(() => {
    const shown = new Set((picks ?? []).map((p) => p.storeId ?? p.store));
    return [...usuals, ...recent].filter((o) => o.reorderable && !shown.has(o.storeId ?? o.store) && shown.add(o.storeId ?? o.store));
  }, [picks, usuals, recent]);
  const fresh = useMemo(() => newPlaces(nearby ?? [], been), [nearby, been]);
  const hour = hourIn(HOME.zone, new Date());
  const when = hour >= 5 && hour < 11 ? "this morning" : hour >= 11 && hour < 16 ? "for lunch" : "tonight";
  return (
    <>
      <form
        className="dd-search"
        role="search"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          onSearch(q);
        }}
      >
        <input type="search" value={q} maxLength={60} onChange={(e) => setQ(e.target.value)} placeholder="Ramen, tacos, a place's name" aria-label="Search DoorDash" enterKeyHint="search" />
        <button type="submit" disabled={!q.trim()}>
          Search
        </button>
      </form>
      <div className="dd-chips" role="group" aria-label="Cuisines">
        {CUISINES.map((c) => (
          <button
            key={c.query}
            type="button"
            aria-pressed={results?.query === c.query}
            onClick={() => {
              setQ(c.label);
              onSearch(c.query);
            }}
          >
            {c.label}
          </button>
        ))}
      </div>
      {results ? (
        <section className="dd-sec" aria-label={`Results for ${results.query}`}>
          <header>
            <h3>{results.query[0]!.toUpperCase() + results.query.slice(1)}</h3>
            <button type="button" className="dd-text" onClick={onClear}>
              Clear
            </button>
          </header>
          {results.stores === null ? <CardsSkeleton n={8} /> : results.stores.length ? <StoreGrid stores={results.stores} onStore={onStore} /> : <p className="dd-said">{results.said ?? "Nothing came up. Try another word, or the place's name."}</p>}
        </section>
      ) : null}
      {picks === null || picks.length ? (
        <section className="dd-sec" aria-label="Suggested">
          <h3>{slot ? `For ${slot}` : `Good ${when}`}</h3>
          {picks === null ? (
            <CardsSkeleton n={4} rail />
          ) : (
            <ul className="dd-rail">
              {picks.map((o) => (
                <PastCard key={o.id} o={o} why={o.why} known={known} busy={busy} onReorder={onReorder} onStore={onStore} />
              ))}
            </ul>
          )}
        </section>
      ) : null}
      {fresh.length ? (
        <section className="dd-sec" aria-label="New to you">
          <h3>New to you, and well liked</h3>
          <StoreGrid stores={fresh} onStore={onStore} />
        </section>
      ) : null}
      {again.length ? (
        <section className="dd-sec" aria-label="Order again">
          <h3>Order again</h3>
          <ul className="dd-rail">
            {again.map((o) => (
              <PastCard key={o.id} o={o} known={known} busy={busy} onReorder={onReorder} onStore={onStore} />
            ))}
          </ul>
        </section>
      ) : null}
      <section className="dd-sec" aria-label="Nearby">
        <h3>Everywhere nearby</h3>
        {nearby === null ? <CardsSkeleton n={8} /> : nearby.length ? <StoreGrid stores={nearby.filter((s) => !fresh.includes(s))} onStore={onStore} /> : <p className="dd-said">{nearbyNote ?? "Nothing nearby just now."}</p>}
      </section>
    </>
  );
}

/** A past order to have again: why now, what was in it, and one tap to price it. */
function PastCard({ o, why, known, busy, onReorder, onStore }: { o: PastOrder; why?: string; known: ReadonlyMap<string, Store>; busy: string | null; onReorder: (o: PastOrder) => void; onStore: (s: { id: string; name: string; image?: string | null }) => void }) {
  const info = withStoreInfo(o, known);
  const day = o.when ? new Date(o.when).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : null;
  return (
    <li className="dd-past">
      <Art src={info.image} name={o.store} className="dd-pastPic" />
      <div>
        <small className="dd-why">{why ?? [day, o.totalCents !== null ? money(o.totalCents) : null].filter(Boolean).join(" · ")}</small>
        <b>{o.store}</b>
        <p>{`${o.items.slice(0, 3).join(", ") || "Your last order"}${o.items.length > 3 ? ` and ${o.items.length - 3} more` : ""}`}</p>
        <div>
          <button type="button" className="gold" disabled={busy !== null || !o.reorderable} aria-label={`Order it again from ${o.store}`} onClick={() => onReorder(o)}>
            Have it again
          </button>
          {o.storeId ? (
            <button type="button" className="dd-text" aria-label={`The menu at ${o.store}`} onClick={() => onStore({ id: o.storeId!, name: o.store, image: info.image })}>
              Menu
            </button>
          ) : null}
        </div>
      </div>
    </li>
  );
}

function StoreGrid({ stores, onStore }: { stores: Store[]; onStore: (s: Store) => void }) {
  return (
    <ul className="dd-grid">
      {stores.map((s) => (
        <li key={s.id} className="dd-store">
          <button type="button" onClick={() => onStore(s)}>
            <span className="dd-storePic">
              <Art src={s.image ?? s.logo} name={s.name} />
              {s.logo && s.image ? <img className="dd-logo" src={s.logo} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" /> : null}
            </span>
            <b className="dd-name">{s.name}</b>
            <small className="dd-facts">{storeFacts(s).join(" · ") || s.cuisine || "Open the menu"}</small>
            {s.cuisine && storeFacts(s).length ? <small className="dd-cuisine">{s.cuisine}</small> : null}
          </button>
        </li>
      ))}
    </ul>
  );
}
