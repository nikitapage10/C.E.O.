import { useEffect, useState } from "react";
import { Art, CardsSkeleton } from "./ddbits.tsx";
import type { Call } from "./Order.tsx";
import { money, noteOf, readOrder, readReceipt, readStatus, STATUS_WORDS, type OrderStatus, type PastOrder, type Receipt } from "./order.ts";

/** Every DoorDash order of the last six months: what was in it, its receipt, and Reorder. */
export function Orders({ call, busy, onReorder, onNote }: { call: Call; busy: string | null; onReorder: (o: PastOrder) => void; onNote: (n: string | null) => void }) {
  const [orders, setOrders] = useState<PastOrder[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [detail, setDetail] = useState<{
    status?: OrderStatus | null;
    receipt?: Receipt | null;
    text?: string | null;
  }>({});

  useEffect(() => {
    let live = true;
    void call({ action: "orders" }, "orders").then((r) => {
      if (!live) return;
      if (!r.ok) {
        onNote(noteOf(r));
        setOrders([]);
        return;
      }
      setOrders((Array.isArray(r.data.orders) ? r.data.orders : []).map(readOrder).filter((o): o is PastOrder => o !== null));
    });
    return () => {
      live = false;
    };
  }, [call, onNote]);

  const expand = async (o: PastOrder) => {
    if (open === o.id) return setOpen(null);
    setOpen(o.id);
    setDetail({});
    const recent = o.when ? Date.now() - Date.parse(o.when) < 6 * 3600_000 : false;
    if (recent) {
      const r = await call({ action: "status", orderId: o.id }, "status");
      setDetail((d) => ({ ...d, status: readStatus(r.data.status) }));
    }
  };
  const receipt = async (o: PastOrder) => {
    const r = await call({ action: "receipt", orderId: o.id }, "receipt");
    setDetail((d) => ({
      ...d,
      receipt: readReceipt(r.data.receipt),
      text: r.text ?? (r.ok ? null : noteOf(r)),
    }));
  };

  return (
    <section className="dd-sec dd-orders" aria-label="Your orders">
      <header className="dd-secHead">
        <h4>Your orders</h4>
        <small>The last six months</small>
      </header>
      {orders === null ? (
        <CardsSkeleton n={4} />
      ) : !orders.length ? (
        <p className="hv-note">No DoorDash orders in the last six months.</p>
      ) : (
        <ul className="dd-orderList">
          {orders.map((o) => (
            <li key={o.id} className={open === o.id ? "is-open" : undefined}>
              <button type="button" className="dd-orderRow" aria-expanded={open === o.id} onClick={() => void expand(o)}>
                <Art src={o.image} name={o.store} className="dd-orderPic" />
                <span>
                  <b>{o.store}</b>
                  <small>
                    {[
                      o.when
                        ? new Date(o.when).toLocaleDateString("en-US", {
                            weekday: "short",
                            month: "short",
                            day: "numeric",
                          })
                        : null,
                      o.totalCents !== null ? money(o.totalCents) : null,
                      o.pickup ? "pick-up" : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                </span>
                <i aria-hidden="true">{open === o.id ? "−" : "+"}</i>
              </button>
              {open === o.id ? (
                <div className="dd-orderDetail">
                  {o.items.length ? <p className="hv-note">{o.items.join(", ")}</p> : null}
                  {detail.status ? (
                    <p className="hv-note">
                      {STATUS_WORDS[detail.status.status]}
                      {detail.status.eta ? ` · ${detail.status.eta}` : ""}
                    </p>
                  ) : null}
                  {detail.receipt ? <ReceiptView r={detail.receipt} /> : detail.text ? <p className="hv-note hv-orText">{detail.text}</p> : null}
                  <div className="hv-btns">
                    {o.reorderable ? (
                      <button type="button" className="dd-btn is-pri" disabled={busy !== null} onClick={() => onReorder(o)}>
                        Reorder
                      </button>
                    ) : null}
                    {!detail.receipt ? (
                      <button type="button" className="dd-btn" onClick={() => void receipt(o)}>
                        Receipt
                      </button>
                    ) : null}
                    {detail.status?.link ? (
                      <a className="dd-btn" href={detail.status.link} target="_blank" rel="noopener noreferrer">
                        Open in DoorDash
                      </a>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ReceiptView({ r }: { r: Receipt }) {
  return (
    <div className="hv-or">
      {r.lines.length ? (
        <ul className="hv-orLines is-tight">
          {r.lines.map((l, i) => (
            <li key={`${l.name}-${i}`}>
              <span>
                {l.qty}× {l.name}
              </span>
              {l.price ? <small>{l.price}</small> : null}
            </li>
          ))}
        </ul>
      ) : null}
      <dl className="hv-orBill">
        {r.breakdown.map((b, i) => (
          <div key={`${b.label}-${i}`}>
            <dt>{b.label}</dt>
            <dd>
              {b.minus ? "−" : ""}
              {money(b.cents)}
            </dd>
          </div>
        ))}
        {r.totalCents !== null ? (
          <div className="is-sum">
            <dt>Total</dt>
            <dd>{money(r.totalCents)}</dd>
          </div>
        ) : null}
      </dl>
      {r.last4 ? <p className="hv-note">Charged to the card ending {r.last4}.</p> : null}
    </div>
  );
}
