import { lazy, Suspense, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { KitchenItem } from "@ceo/desk/haven.ts";
import { ShopWeek } from "../shopWeek.ts";
import { needsOf, shopLine, statusOf, type MealsFile, type Need, type StockLevel } from "../meals.ts";
import { amount, low } from "./cooking.js";
import { useHandheld } from "./handheld.ts";
import { isStill, Plate, useStone } from "./Plate.tsx";
import { Sheet } from "./Sheet.tsx";
import type { Meals } from "./useMeals.ts";
import { AISLE_ORDER, aisleOf, houseOf, missingOf, roomFor } from "./week.ts";

const DoorDashShop = lazy(() => import("../DoorDashShop.tsx"));

/** The week's needs from today on, and whatever else is waiting on the Kitchen list. */
export function toBuy(f: MealsFile, items: KitchenItem[] | null, today: number): { needs: Need[]; others: KitchenItem[] } {
  return { needs: needsOf(f, Math.max(0, today)), others: (items ?? []).filter((i) => !i.done && i.source !== "meals") };
}

const Level = ({ l }: { l: StockLevel }) => (
  <svg viewBox="0 0 8 24" aria-hidden="true">
    <rect x=".5" y=".5" width="7" height="23" rx="3.5" fill="none" stroke="currentColor" opacity=".45" />
    {l ? <rect x="2" y={l > 1 ? 4 : 16} width="4" height={l > 1 ? 18 : 6} rx="2" fill="currentColor" /> : null}
  </svg>
);

/** Shopping: what the rest of the week needs, what's in the house, and what could be cooked with it right now. */
export function Shop({ f, meals, items, today, onTick, onLook, kingSoopers }: { f: MealsFile; meals: Meals; items: KitchenItem[] | null; today: number; onTick: (i: KitchenItem) => void; onLook: (meal: string, from?: DOMRect) => void; kingSoopers: ReactNode }) {
  const { needs, others } = useMemo(() => toBuy(f, items, today), [f, items, today]);
  const house = useMemo(() => houseOf(f), [f]);
  const now = useMemo(
    () =>
      f.catalog
        .filter((m) => !m.passed && statusOf(f, m) !== "avoid")
        .map((m) => ({ m, miss: missingOf(f, m) }))
        .sort((a, b) => a.miss.length - b.miss.length || b.m.macros.protein - a.m.macros.protein)
        .slice(0, 8),
    [f],
  );
  const [going, setGoing] = useState<ReadonlySet<string>>(new Set());
  const [drawer, setDrawer] = useState<"doordash" | "soopers" | null>(null);
  const [busy, setBusy] = useState(false);
  const total = needs.length + others.length;

  const leave = (key: string, then: () => void) => {
    setGoing((g) => new Set([...g, key]));
    window.setTimeout(
      () => {
        then();
        setGoing((g) => new Set([...g].filter((k) => k !== key)));
      },
      isStill() ? 0 : 320,
    );
  };
  const got = (n: Need) =>
    leave(n.item + n.unit, () => {
      // Its line on the Kitchen list goes with it, so the phone and the store's cart agree.
      const line = (items ?? []).find((i) => !i.done && i.source === "meals" && i.name.toLowerCase().startsWith(n.item.toLowerCase()));
      if (line) onTick(line);
      meals.edit({ op: "stock", set: { [n.item.toLowerCase()]: 2 } }, `${n.item} is in the ${roomFor(n.item).toLowerCase()}`);
    });
  const order = async () => {
    setBusy(true);
    const ok = await meals.send();
    setBusy(false);
    if (ok) setDrawer("doordash");
  };
  return (
    <section className="kt-shop" aria-label="Shopping">
      <div className="sh">
        <div>
          <div className="hd">
            <h2>{total ? `${total} ${total === 1 ? "thing" : "things"} to buy` : "Nothing to buy"}</h2>
            {total ? (
              <button type="button" className="dd" disabled={busy} onClick={() => void order()}>
                {busy ? "Getting the list ready…" : "Order it on DoorDash"}
              </button>
            ) : null}
          </div>
          <p className="hint">{total ? "Everything the rest of the week needs, less what's in the house. Tap a thing once you have it." : "Plan a dinner and what it needs shows up here."}</p>
          {AISLE_ORDER.map((a) => {
            const rows = needs.filter((x) => aisleOf(x.item) === a);
            return rows.length ? (
              <div key={a}>
                <h3>{a}</h3>
                {rows.map((x) => (
                  <button key={x.item + x.unit} type="button" className={`it${going.has(x.item + x.unit) ? " gone" : ""}`} aria-label={`Got ${shopLine(x)}`} onClick={() => got(x)}>
                    <i />
                    <span>{amount(x.qty, x.unit)}</span>
                    <span>
                      {x.item}
                      {x.low ? <small> running low</small> : null}
                    </span>
                    <span className="for">
                      {x.meals.slice(0, 3).map((id) => {
                        const m = f.catalog.find((y) => y.id === id);
                        return m ? <Plate key={id} meal={m} /> : null;
                      })}
                    </span>
                  </button>
                ))}
              </div>
            ) : null;
          })}
          {others.length ? (
            <div>
              <h3>Also on the list</h3>
              {others.map((i) => (
                <button key={i.id} type="button" className={`it is-plain${going.has(i.id) ? " gone" : ""}`} aria-label={`Got ${i.name}`} onClick={() => leave(i.id, () => onTick(i))}>
                  <i />
                  <span>{i.name}</span>
                </button>
              ))}
            </div>
          ) : null}
          <button type="button" className="quiet" onClick={() => setDrawer("soopers")}>
            Shop at King Soopers instead
          </button>
        </div>
        <div>
          <h2>Cook with what's here</h2>
          <div className="can2">
            {now.map(({ m, miss }) => (
              <button key={m.id} type="button" onClick={(e) => onLook(m.id, e.currentTarget.querySelector(".pl")?.getBoundingClientRect())}>
                <Plate meal={m} />
                {m.name}
                <small className={miss.length ? "" : "ok"}>{miss.length ? `Missing ${miss.length === 1 ? low(miss[0]!.item) : miss.length}` : "You have it all"}</small>
              </button>
            ))}
          </div>
          <h2 className="house">In the house</h2>
          <p className="hint">Tap anything that's running low or gone. It goes on the list if this week needs it.</p>
          {["Fridge", "Freezer", "Pantry"].map((r) => {
            const on = house.shelf.filter((x) => roomFor(x.item) === r);
            return on.length ? (
              <div key={r}>
                <h3>{r}</h3>
                <div className="shelf">
                  {on.map((x) => (
                    <button key={x.item} type="button" className="st" data-l={x.level} aria-label={`${x.item}: ${["out", "running low", "plenty"][x.level]}`} onClick={() => meals.edit({ op: "stock", set: { [x.item.toLowerCase()]: ((x.level + 2) % 3) as StockLevel } })}>
                      <Level l={x.level} />
                      {x.item}
                    </button>
                  ))}
                </div>
              </div>
            ) : null;
          })}
        </div>
      </div>
      {drawer === "doordash" ? (
        <Drawer title="DoorDash" onClose={() => setDrawer(null)}>
          <ShopWeek.Provider value={f.week?.start ?? null}>
            <Suspense fallback={<p className="hint">Opening DoorDash…</p>}>
              <DoorDashShop listCount={(items ?? []).filter((i) => !i.done).length} />
            </Suspense>
          </ShopWeek.Provider>
        </Drawer>
      ) : null}
      {drawer === "soopers" ? (
        <Drawer title="King Soopers" onClose={() => setDrawer(null)}>
          <ShopWeek.Provider value={f.week?.start ?? null}>{kingSoopers}</ShopWeek.Provider>
        </Drawer>
      ) : null}
    </section>
  );
}

/** A panel from the right, over the page. On a phone, a sheet. */
export function Drawer({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const stone = useStone();
  const phone = useHandheld();
  // Before the first paint: an Escape right after it opens must close this, not the kitchen behind it.
  useLayoutEffect(() => {
    if (phone) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [onClose, phone]);
  if (phone)
    return (
      <Sheet title={title} tall onClose={onClose}>
        <div className="ddp is-in">{children}</div>
      </Sheet>
    );
  return createPortal(
    <div data-room="haven" className="kt kt-over kt-drawer" style={{ ["--stone" as string]: stone }} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="ddp" role="dialog" aria-modal="true" aria-label={title}>
        <button type="button" className="x" onClick={onClose}>
          Close
        </button>
        <h2>{title}</h2>
        {children}
      </div>
    </div>,
    document.body,
  );
}
