import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Layer } from "./ddbits.tsx";
import { cartCents, goesWith } from "./ddtab.ts";
import type { Call } from "./Order.tsx";
import { money, noteOf, readCart, type Cart, type CartLine, type Item, type Menu } from "./order.ts";

/**
 * The cart: beside the page on a computer, in a drawer on a phone. Every line goes up, down or out, and under them is
 * what goes with it: what he had from there before, the place's own favourites, or what's still on the Kitchen list.
 */

export interface CartProps {
  cart: Cart | null;
  /** False until DoorDash has said what's in it. */
  read: boolean;
  call: Call;
  busy: string | null;
  menu: Menu | null;
  /** What he ordered from this place before, by name. */
  had: string[];
  /** What's open on the Kitchen list, when the cart is from a shop. */
  list: string[];
  onCart: (c: Cart | null) => void;
  onNote: (n: string | null) => void;
  onReview: () => void;
  onOrders: () => void;
  onAdd: (item: Item) => void;
  onLook: (line: string) => void;
  onMore: () => void;
}

export function CartPanel({ cart, read, call, busy, menu, had, list, onCart, onNote, onReview, onOrders, onAdd, onLook, onMore }: CartProps) {
  const lines = cart?.lines ?? [];
  const act = async (body: Record<string, unknown>, label: string) => {
    const r = await call(body, label);
    if ("cart" in r.data) onCart(readCart(r.data.cart));
    if (r.ok) return;
    const name = typeof r.data.name === "string" ? r.data.name.slice(0, 90) : "That";
    onNote(r.error === "fell-out" ? `${name} came out of the cart and wouldn't go back in. Add it again if you still want it.` : r.error === "cant-change" ? `${name} can't be changed from here. Take it out and add it again.` : noteOf(r));
  };
  const change = (l: CartLine, qty: number) => void act(qty < 1 ? { action: "remove", lineId: l.id } : { action: "qty", lineId: l.id, qty }, qty < 1 ? "remove" : "qty");
  const more = useMemo(() => (menu && menu.storeId === cart?.storeId ? goesWith(menu, had, cart) : []), [menu, had, cart]);
  const total = cartCents(cart);

  if (!lines.length)
    return (
      <div className="dd-cartEmpty">
        <p>{cart?.maybeSpent ? "The last order on this cart may have gone through. Check your orders before anything else." : !read ? "Reading your cart…" : "Nothing in it yet."}</p>
        {cart?.maybeSpent ? (
          <button type="button" className="gold" onClick={onOrders}>
            Check your orders
          </button>
        ) : null}
        {cart?.maybeSpent ? (
          <button type="button" className="dd-text" disabled={busy !== null} onClick={() => void act({ action: "clear" }, "clear")}>
            Start over
          </button>
        ) : null}
      </div>
    );
  return (
    <>
      <div className="dd-cartBody">
        {cart?.maybeSpent ? <p className="dd-said is-warn">The last order on this cart may have gone through. Check your orders, then start over. It won&apos;t be placed again from here.</p> : null}
        <ul className="dd-lines">
          {lines.map((l, i) => (
            <li key={l.id ?? `${l.name}-${i}`}>
              <span className="dd-lineName">
                <b>{l.name}</b>
                <small>
                  {l.unit || !l.canChange ? `${l.qty}${l.unit ? ` ${l.unit}` : ""}${l.priceCents !== null ? " at " : ""}` : ""}
                  {l.priceCents !== null ? `${money(l.priceCents)}${l.unit ? ` a ${l.unit}` : l.qty > 1 ? " each" : ""}` : ""}
                </small>
              </span>
              {l.id && !cart?.maybeSpent ? (
                l.canChange ? (
                  <span className="dd-qty">
                    <button type="button" aria-label={l.qty > 1 ? `One fewer ${l.name}` : `Take out ${l.name}`} disabled={busy !== null} onClick={() => change(l, l.qty - 1)}>
                      {l.qty > 1 ? "−" : "×"}
                    </button>
                    <b>{l.qty}</b>
                    <button type="button" aria-label={`One more ${l.name}`} disabled={busy !== null || l.qty >= 20} onClick={() => change(l, l.qty + 1)}>
                      +
                    </button>
                  </span>
                ) : (
                  <button type="button" className="dd-text" aria-label={`Take out ${l.name}`} disabled={busy !== null} onClick={() => change(l, 0)}>
                    Take out
                  </button>
                )
              ) : null}
            </li>
          ))}
        </ul>
        <button type="button" className="dd-text" onClick={onMore}>
          Add more from {cart?.storeName ?? "here"}
        </button>
        {more.length ? (
          <section className="dd-with" aria-label="Goes with it">
            <h3>Goes with it</h3>
            <ul>
              {more.map(({ item, why }) => (
                <li key={item.id}>
                  <span className="dd-lineName">
                    <b>{item.name}</b>
                    <small>{[why, item.priceCents !== null ? money(item.priceCents) : null].filter(Boolean).join(" · ")}</small>
                  </span>
                  <button type="button" className="dd-plus" aria-label={`Add ${item.name}`} disabled={busy !== null} onClick={() => onAdd(item)}>
                    +
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {list.length ? (
          <section className="dd-with" aria-label="Still on your list">
            <h3>Still on your list</h3>
            <div className="dd-chips">
              {list.slice(0, 12).map((n) => (
                <button key={n} type="button" onClick={() => onLook(n)}>
                  {n}
                </button>
              ))}
            </div>
          </section>
        ) : null}
        <Promo call={call} busy={busy} off={cart?.maybeSpent === true} />
      </div>
      <footer className="dd-cartFoot">
        <p>
          <span>Before fees and tip</span>
          <b>{total !== null ? money(total) : "On the next step"}</b>
        </p>
        <button type="button" className="gold" disabled={busy !== null || cart?.maybeSpent} onClick={onReview}>
          See the full price
        </button>
        <button type="button" className="dd-text" disabled={busy !== null} onClick={() => void act({ action: "clear" }, "clear")}>
          Empty the cart
        </button>
      </footer>
    </>
  );
}

function Promo({ call, busy, off }: { call: Call; busy: string | null; off: boolean }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [said, setSaid] = useState<string | null>(null);
  const apply = async (e: FormEvent) => {
    e.preventDefault();
    const r = await call({ action: "promo", code: code.trim() }, "promo");
    const cut = typeof r.data.discountCents === "number" ? r.data.discountCents : null;
    setSaid(r.ok ? `Applied${cut ? `, ${money(cut)} off` : ""}. It shows in the full price.` : (r.message ?? noteOf(r)));
  };
  if (!open)
    return (
      <button type="button" className="dd-text" onClick={() => setOpen(true)}>
        I have a promo code
      </button>
    );
  return (
    <form className="dd-promo" onSubmit={(e) => void apply(e)}>
      <input type="text" value={code} maxLength={30} autoFocus autoCapitalize="characters" autoComplete="off" spellCheck={false} aria-label="Promo code" placeholder="Promo code" onChange={(e) => setCode(e.target.value.replace(/[^A-Za-z0-9_-]/g, ""))} />
      <button type="submit" className="line" disabled={busy !== null || off || code.trim().length < 2}>
        Apply
      </button>
      {said ? <p className="dd-said">{said}</p> : null}
    </form>
  );
}

export function CartDrawer({ onClose, ...rest }: CartProps & { onClose: () => void }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && (e.stopPropagation(), onClose());
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [onClose]);
  return (
    <Layer>
      <div className="dd-scrim is-side" onClick={(e) => e.target === e.currentTarget && onClose()}>
        <aside className="dd-drawer dd-cart" role="dialog" aria-modal="true" aria-label="Your cart">
          <CartHead cart={rest.cart}>
            <button type="button" className="dd-x" aria-label="Close the cart" onClick={onClose}>
              ×
            </button>
          </CartHead>
          <CartPanel {...rest} />
        </aside>
      </div>
    </Layer>
  );
}

export function CartHead({ cart, children }: { cart: Cart | null; children?: React.ReactNode }) {
  return (
    <header className="dd-cartHead">
      <div>
        <h2>Your cart</h2>
        {cart?.storeName && cart.lines.length ? <small>{cart.storeName}</small> : null}
      </div>
      {children}
    </header>
  );
}
