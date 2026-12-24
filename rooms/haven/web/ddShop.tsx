import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { amountOf, askName, packsFor } from "../../../api/_haven/doordash/packs.ts";
import { Art, CardsSkeleton, Skel } from "./ddbits.tsx";
import { AISLES, storeFacts } from "./ddtab.ts";
import type { Call } from "./Order.tsx";
import { money, noteOf, readFound, readStore, type Cart, type Found, type Store } from "./order.ts";

/**
 * Shopping for anything, with or without a meal plan: pick a shop, look for paper towels or ice cream, and it goes into
 * the same cart. What's open on the Kitchen list is one tap each, in the right amount, and is ticked off once ordered.
 */
export function Anything({
  shop,
  look,
  list,
  cart,
  call,
  busy,
  adding,
  onShop,
  onAdd,
  onNote,
  onShops,
}: {
  /** The shop in the address, or null for the last one used. */
  shop: string | null;
  /** Something to look for as it opens (from the cart's "Still on your list"). */
  look: { q: string; n: number } | null;
  /** The open Kitchen list lines, as written there. */
  list: string[];
  cart: Cart | null;
  call: Call;
  busy: string | null;
  adding: string | null;
  onShop: (id: string) => void;
  onAdd: (store: { id: string; name: string }, item: Found, line: string | null) => void;
  onNote: (n: string | null) => void;
  onShops: (stores: Store[]) => void;
}) {
  const [shops, setShops] = useState<Store[] | null>(null);
  const [last, setLast] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [found, setFound] = useState<{ q: string; items: Found[] | null; said: string | null } | null>(null);
  const nth = useRef(0);

  useEffect(() => {
    let live = true;
    void Promise.all([call({ action: "grocery-stores" }, "stores"), call({ action: "grocery-home" }, "home")]).then(([r, h]) => {
      if (!live) return;
      const stores = (Array.isArray(r.data.stores) ? r.data.stores : []).map(readStore).filter((s): s is Store => s !== null);
      const mine = readStore(h.data.store);
      // The shop the week's groceries come from leads, also when DoorDash didn't list it just now.
      const all = mine && !stores.some((s) => s.id === mine.id) ? [mine, ...stores] : stores;
      setLast(mine?.id ?? null);
      setShops(all);
      onShops(all);
      if (!r.ok && !all.length) onNote(noteOf(r));
    });
    return () => {
      live = false;
    };
  }, [call, onNote, onShops]);

  const at = shop ?? last ?? shops?.[0]?.id ?? null;
  const here = shops?.find((s) => s.id === at) ?? null;
  const name = here?.name ?? (cart?.storeId === at ? cart?.storeName : null) ?? "This shop";
  const asks = useMemo(() => new Map(list.map((l) => [askName(l).toLowerCase(), l])), [list]);

  const find = async (words: string) => {
    const query = words.trim().slice(0, 60);
    if (!query || !at) return;
    const mine = ++nth.current;
    setQ(query);
    setFound({ q: query, items: null, said: null });
    const r = await call({ action: "shop-find", storeId: at, query }, "find");
    if (mine !== nth.current) return;
    const items = (Array.isArray(r.data.items) ? r.data.items : []).map(readFound).filter((f): f is Found => f !== null);
    setFound({ q: query, items, said: items.length ? null : r.ok ? `${name} has nothing under that name.` : noteOf(r) });
  };
  const seek = useRef(find);
  seek.current = find;
  // Another shop: the same words, looked for there. The cart's list asks here too.
  const words = look?.q ?? null;
  useEffect(() => {
    if (!at) return;
    if (words) void seek.current(words);
  }, [at, words, look?.n]);
  const pick = (id: string) => {
    onShop(id);
    setFound(null);
  };
  useEffect(() => {
    if (at && q && !found) void seek.current(q);
    // Only when the shop changes under words already typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at]);

  const line = found ? (asks.get(found.q.toLowerCase()) ?? null) : null;
  const inCart = (id: string) => (cart?.storeId === at ? (cart?.lines.find((l) => l.itemId === id)?.qty ?? 0) : 0);
  return (
    <div className="dd-any">
      <section className="dd-sec" aria-label="Shops">
        {shops === null ? (
          <div className="dd-shops">
            {[0, 1, 2, 3].map((i) => (
              <Skel key={i} className="is-shop" />
            ))}
          </div>
        ) : shops.length ? (
          <div className="dd-shops" role="group" aria-label="Pick a shop">
            {shops.map((s) => (
              <button key={s.id} type="button" aria-pressed={s.id === at} onClick={() => pick(s.id)}>
                <Art src={s.logo ?? s.image} name={s.name} className="dd-shopPic" />
                <span>
                  <b>{s.name}</b>
                  <small>{storeFacts(s).slice(0, 2).join(" · ") || "Open"}</small>
                </span>
              </button>
            ))}
          </div>
        ) : (
          <p className="dd-said">DoorDash didn&apos;t list any shops nearby just now.</p>
        )}
      </section>
      <form
        className="dd-search"
        role="search"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          void find(q);
        }}
      >
        <input type="search" value={q} maxLength={60} onChange={(e) => setQ(e.target.value)} placeholder={here ? `Look for anything at ${here.name}` : "Look for anything"} aria-label="Search the shop" enterKeyHint="search" />
        <button type="submit" disabled={!q.trim() || !at}>
          Search
        </button>
      </form>
      {list.length ? (
        <section className="dd-sec" aria-label="On your list">
          <h3>On your list</h3>
          <div className="dd-chips">
            {[...asks].map(([ask, l]) => (
              <button key={ask} type="button" aria-pressed={found?.q.toLowerCase() === ask} disabled={!at} onClick={() => void find(askName(l))}>
                {l}
              </button>
            ))}
          </div>
        </section>
      ) : null}
      <section className="dd-sec" aria-label="Aisles">
        <h3>Or walk the aisles</h3>
        <div className="dd-chips">
          {AISLES.map((a) => (
            <button key={a.query} type="button" aria-pressed={found?.q === a.query} disabled={!at} onClick={() => void find(a.query)}>
              {a.label}
            </button>
          ))}
        </div>
      </section>
      {found ? (
        <section className="dd-sec" aria-label={`Results for ${found.q}`} aria-live="polite">
          <h3>
            {found.q[0]!.toUpperCase() + found.q.slice(1)}
            {here ? ` at ${here.name}` : ""}
          </h3>
          {found.items === null ? (
            <CardsSkeleton n={8} />
          ) : found.items.length ? (
            <ul className="dd-goods">
              {found.items.map((f) => {
                const n = inCart(f.id);
                const qty = line ? packsFor(amountOf(line), f.name) : 1;
                return (
                  <li key={f.id}>
                    <Art src={f.image} name={f.name} className="dd-goodPic" />
                    <b>{f.name}</b>
                    <small>
                      {f.priceCents !== null ? money(f.priceCents) : "Price in the cart"}
                      {n ? ` · ${n} in the cart` : ""}
                    </small>
                    <button type="button" className="line" disabled={busy !== null || adding !== null || !at} aria-label={`Add ${f.name}`} onClick={() => at && onAdd({ id: at, name }, { ...f, qty }, line)}>
                      {adding === f.id ? "Adding…" : qty > 1 ? `Add ${qty}` : n ? "Add another" : "Add"}
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="dd-said">{found.said}</p>
          )}
        </section>
      ) : null}
    </div>
  );
}
