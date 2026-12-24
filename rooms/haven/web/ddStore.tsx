import { useEffect, useRef, useState } from "react";
import { Art, Layer, Skel } from "./ddbits.tsx";
import { rememberStore, storeFacts, type Slot } from "./ddtab.ts";
import type { Call } from "./Order.tsx";
import { money, noteOf, picksOk, readDetails, type ChoiceGroup, type Item, type ItemDetails, type Menu, type Store } from "./order.ts";

/** A restaurant's page: its picture, its menu with a one-tap add, and a dish's choices in a sheet. */

export function StorePage({
  menu,
  failed,
  info,
  slot,
  store,
  busy,
  adding,
  onItem,
  onQuick,
  onBack,
}: {
  menu: Menu | null;
  failed: string | null;
  /** What a store list knew of it, so its name and picture show before the menu is read. */
  info: Store | null;
  slot: Slot | null;
  store: string;
  busy: string | null;
  adding: string | null;
  onItem: (item: Item) => void;
  onQuick: (item: Item) => void;
  onBack: () => void;
}) {
  const secRefs = useRef<(HTMLElement | null)[]>([]);
  const name = menu?.storeName ?? info?.name ?? "";
  const cover = menu?.image ?? info?.image ?? null;
  const facts = [info?.cuisine, ...(info ? storeFacts(info) : [])].filter(Boolean);
  return (
    <div className="dd-storePage">
      <button type="button" className="dd-text dd-back" onClick={onBack}>
        ‹ All places
      </button>
      <header className={`dd-cover${cover ? "" : " is-bare"}`}>
        {cover ? <Art src={cover} name={name || "DoorDash"} className="dd-coverPic" /> : null}
        <div className="dd-coverText">
          {name ? <h2>{name}</h2> : <Skel className="is-title" />}
          {facts.length ? <p className="dd-facts">{facts.join(" · ")}</p> : null}
        </div>
      </header>
      {slot && name ? <Remember slot={slot} store={{ id: store, name }} /> : null}
      {menu?.nextOpen ? <p className="dd-said">Closed now. It opens {new Date(menu.nextOpen).toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit" })}, and you can schedule for then.</p> : null}
      {menu?.deals.length ? (
        <ul className="dd-deals" aria-label="Deals">
          {menu.deals.map((d, i) => (
            <li key={`${d.title}-${i}`}>
              {d.title}
              {d.code ? <code>{d.code}</code> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {failed ? <p className="dd-said">{failed}</p> : null}
      {!menu && !failed ? (
        <ul className="dd-menu" aria-hidden="true">
          {Array.from({ length: 6 }, (_, i) => (
            <li key={i} className="dd-dish">
              <span className="dd-dishText">
                <Skel className="is-line" />
                <Skel className="is-line is-short" />
              </span>
              <Skel className="is-thumb" />
            </li>
          ))}
        </ul>
      ) : null}
      {menu ? (
        <>
          <div className="dd-chips dd-secs" role="group" aria-label="Menu sections">
            {menu.sections.map((s, i) => (
              <button key={s.name} type="button" onClick={() => secRefs.current[i]?.scrollIntoView({ behavior: "smooth", block: "start" })}>
                {s.name}
              </button>
            ))}
          </div>
          {menu.sections.map((s, i) => (
            <section key={s.name} className="dd-menuSec" ref={(el) => void (secRefs.current[i] = el)} aria-label={s.name}>
              <h3>{s.name}</h3>
              <ul className="dd-menu">
                {s.items.map((it) => (
                  <li key={it.id} className={`dd-dish${it.orderable === "no" ? " is-off" : ""}`}>
                    <button type="button" className="dd-dishMain" disabled={it.orderable === "no"} onClick={() => onItem(it)}>
                      <span className="dd-dishText">
                        <b>{it.name}</b>
                        {it.desc ? <small>{it.desc}</small> : null}
                        <em>
                          {it.priceCents !== null ? money(it.priceCents) : ""}
                          {it.orderable === "no" ? " · unavailable" : it.orderable === "later" ? " · schedule ahead" : ""}
                        </em>
                      </span>
                      {it.image ? <Art src={it.image} name={it.name} className="dd-thumb" /> : null}
                    </button>
                    {it.orderable !== "no" ? (
                      <button type="button" className="dd-plus" aria-label={`Add ${it.name}`} disabled={busy !== null || adding !== null} onClick={() => onQuick(it)}>
                        {adding === it.id ? "…" : "+"}
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      ) : null}
    </div>
  );
}

/** "Remember for Saturday dinners": this store for that meal in the meal plan, so its Order opens here next time. */
function Remember({ slot, store }: { slot: Slot; store: { id: string; name: string } }) {
  const [state, setState] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const meals = `${slot.words}s`;
  const save = async (s: { id: string; name: string } | null) => {
    setState("saving");
    const ok = await rememberStore(slot, s);
    setState(ok ? (s ? "saved" : "idle") : "failed");
  };
  return (
    <div className="dd-remember">
      {state === "saved" ? (
        <>
          <span>Remembered for {meals}.</span>
          <button type="button" className="dd-text" onClick={() => void save(null)}>
            Forget
          </button>
        </>
      ) : (
        <>
          <button type="button" className="dd-btn" disabled={state === "saving"} onClick={() => void save(store)}>
            {state === "saving" ? "Saving…" : `Remember for ${meals}`}
          </button>
          {state === "failed" ? <span className="dd-muted">The meal plan couldn&apos;t keep it just now.</span> : null}
        </>
      )}
    </div>
  );
}

export function ItemSheet({
  item,
  preload,
  store,
  menuId,
  call,
  busy,
  onClose,
  onAdd,
}: {
  item: Item;
  preload: ItemDetails | null;
  store: string;
  menuId: string;
  call: Call;
  busy: string | null;
  onClose: () => void;
  onAdd: (qty: number, options: { id: string; name: string }[]) => void;
}) {
  const [details, setDetails] = useState<ItemDetails | null>(preload);
  const [said, setSaid] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [picks, setPicks] = useState<Record<string, string[]>>({});

  useEffect(() => {
    if (preload) return;
    let live = true;
    void call({ action: "item", storeId: store, menuId, itemId: item.id }, "item").then((r) => {
      if (!live) return;
      const d = r.ok ? readDetails(r.data.item) : null;
      setDetails(d);
      if (!d) setSaid(r.text ?? (r.ok ? "DoorDash sent no choices for this; it can still be added." : noteOf(r)));
    });
    return () => {
      live = false;
    };
  }, [call, item.id, menuId, store, preload]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && (e.stopPropagation(), onClose());
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [onClose]);

  const groups = details?.groups ?? [];
  const toggle = (g: ChoiceGroup, id: string) =>
    setPicks((p) => {
      const had = p[g.id] ?? [];
      if (had.includes(id)) return { ...p, [g.id]: had.filter((x) => x !== id) };
      if (g.max === 1) return { ...p, [g.id]: [id] };
      return had.length >= g.max ? p : { ...p, [g.id]: [...had, id] };
    });
  const chosen = groups.flatMap((g) => g.options.filter((o) => picks[g.id]?.includes(o.id)));
  const each = (details?.priceCents ?? item.priceCents ?? 0) + chosen.reduce((s, o) => s + (o.priceCents ?? 0), 0);
  const ok = picksOk(groups, picks);
  const image = details?.image ?? item.image;
  return (
    <Layer>
      <div className="dd-scrim" onClick={(e) => e.target === e.currentTarget && onClose()}>
        <div className="dd-sheet" role="dialog" aria-modal="true" aria-label={item.name}>
          {image ? <Art src={image} name={item.name} className="dd-sheetPic" /> : null}
          <div className="dd-sheetIn">
            <header className="dd-sheetHead">
              <h4>{item.name}</h4>
              <button type="button" className="dd-x" aria-label="Close" onClick={onClose}>
                ×
              </button>
            </header>
            {(details?.desc ?? item.desc) ? <p className="hv-note">{details?.desc ?? item.desc}</p> : null}
            {item.priceCents !== null ? <p className="dd-price">{money(item.priceCents)}</p> : null}
            {!details && !said ? <Skel className="is-line" /> : null}
            {said ? <p className="hv-note hv-orText">{said}</p> : null}
            {groups.map((g) => (
              <fieldset key={g.id} className="dd-group">
                <legend>
                  {g.name} <small>{g.min ? (g.min === g.max ? `Pick ${g.min}` : `Pick ${g.min} to ${g.max}`) : g.max === 1 ? "Optional" : `Optional, up to ${g.max}`}</small>
                </legend>
                {g.options.map((o) => (
                  <label key={o.id}>
                    <input type={g.max === 1 ? "radio" : "checkbox"} name={`g-${g.id}`} checked={picks[g.id]?.includes(o.id) ?? false} onChange={() => toggle(g, o.id)} />
                    <span>{o.name}</span>
                    {o.priceCents ? <em>+{money(o.priceCents)}</em> : null}
                  </label>
                ))}
              </fieldset>
            ))}
          </div>
          <footer className="dd-sheetFoot">
            <div className="dd-qty">
              <button type="button" aria-label="One fewer" disabled={qty <= 1} onClick={() => setQty((n) => Math.max(1, n - 1))}>
                −
              </button>
              <b aria-live="polite">{qty}</b>
              <button type="button" aria-label="One more" disabled={qty >= 20} onClick={() => setQty((n) => Math.min(20, n + 1))}>
                +
              </button>
            </div>
            <button
              type="button"
              className="dd-btn is-pri is-big"
              disabled={busy !== null || !ok || (!details && !said)}
              onClick={() =>
                onAdd(
                  qty,
                  chosen.map((o) => ({ id: o.id, name: o.name })),
                )
              }
            >
              {ok ? `Add to cart${each ? ` · ${money(each * qty)}` : ""}` : "Pick the required choices"}
            </button>
          </footer>
        </div>
      </div>
    </Layer>
  );
}

