import { lazy, Suspense, useLayoutEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { addOn, type KitchenItem } from "@ceo/desk/haven.ts";
import { ShopWeek } from "../shopWeek.ts";
import { needsOf, shopLine, statusOf, type MealsFile, type Need, type StockLevel } from "../meals.ts";
import { inPlace, needKey, useBasket } from "./basket.ts";
import { amount, low } from "./cooking.js";
import { useHandheld } from "./handheld.ts";
import { isStill, Plate, useStone } from "./Plate.tsx";
import { Sheet } from "./Sheet.tsx";
import type { Meals } from "./useMeals.ts";
import { AISLE_ORDER, aisleOf, houseOf, missingOf, roomFor } from "./week.ts";

const DoorDashShop = lazy(() => import("../DoorDashShop.tsx"));

/** The week's needs from today on, and whatever else is waiting on the Kitchen list. */
export function toBuy(f: MealsFile, items: KitchenItem[] | null, today: number): { needs: Need[]; others: KitchenItem[] } {
  const needs = needsOf(f, Math.max(0, today));
  // Garlic for Thursday and garlic he added himself is one thing to pick up.
  const has = new Set(needs.map((n) => n.item.toLowerCase()));
  return { needs, others: (items ?? []).filter((i) => !i.done && i.source !== "meals" && !has.has(i.name.toLowerCase())) };
}

/** The lines on the Kitchen list that a need stands for: the week's own, and one he wrote himself. */
const linesOf = (items: KitchenItem[] | null, n: Need): KitchenItem[] =>
  (items ?? []).filter((i) => !i.done && (i.name.toLowerCase() === n.item.toLowerCase() || (i.source === "meals" && i.name.toLowerCase().startsWith(n.item.toLowerCase()))));

/** As a shop sells it: garlic comes by the head, about ten cloves each. */
export const toPick = (n: Need): string => {
  if (!/^garlic$/i.test(n.item) || !/^cloves?$/i.test(n.unit)) return amount(n.qty, n.unit);
  const heads = Math.max(1, Math.ceil(n.qty / 10));
  return `${heads} ${heads === 1 ? "head" : "heads"}`;
};

const Level = ({ l }: { l: StockLevel }) => (
  <svg viewBox="0 0 8 24" aria-hidden="true">
    <rect x=".5" y=".5" width="7" height="23" rx="3.5" fill="none" stroke="currentColor" opacity=".45" />
    {l ? <rect x="2" y={l > 1 ? 4 : 16} width="4" height={l > 1 ? 18 : 6} rx="2" fill="currentColor" /> : null}
  </svg>
);

/** Shopping: what the rest of the week needs, what's in the house, and what could be cooked with it right now. */
export function Shop({ f, meals, items, today, onTick, onReread, onLook, kingSoopers }: { f: MealsFile; meals: Meals; items: KitchenItem[] | null; today: number; onTick: (i: KitchenItem) => void; onReread: () => void; onLook: (meal: string, from?: DOMRect) => void; kingSoopers: ReactNode }) {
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

  /* ── on a phone, in the shop: a ticked thing keeps its place ── */
  const phone = useHandheld();
  const basket = useBasket();
  const [seen] = useState<string[]>([]);
  const inIt = phone ? basket.picked : [];
  const needRows = inPlace(seen, needs, inIt.flatMap((p) => ("need" in p ? [p.need] : [])), needKey);
  const otherRows = inPlace(seen, others, inIt.flatMap((p) => ("item" in p ? [p.item] : [])), (i) => i.id);
  const have = [...needRows, ...otherRows].filter((r) => r.got).length;
  const again = (key: string) => {
    const p = basket.picked.find((x) => x.key === key);
    basket.back(key);
    if (!p) return;
    if ("item" in p) return onTick({ ...p.item, done: true });
    for (const i of items ?? []) if (p.lines.includes(i.id) && i.done) onTick(i);
    meals.edit({ op: "stock", set: { [p.need.item.toLowerCase()]: p.need.low ? 1 : 0 } });
  };
  const tap = (i: KitchenItem, got: boolean) => {
    if (got) return again(i.id);
    if (!phone) return leave(i.id, () => onTick(i));
    basket.pick({ key: i.id, at: Date.now(), item: i });
    onTick(i);
  };

  /* ── adding by hand ── */
  const [adding, setAdding] = useState(false);
  const add = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const box = e.currentTarget.elements.namedItem("thing") as HTMLInputElement;
    const text = box.value.trim();
    if (!text || adding) return;
    setAdding(true);
    const r = await addOn("kitchen", text);
    setAdding(false);
    if (!r.ok) return meals.say("That didn't go through. Try again.");
    // What he wrote stays if it failed. Now it's on the list, the line is ready for the next thing.
    box.value = "";
    onReread();
    const { added, already } = r.data;
    meals.say(added.length ? `${added.join(", ")} added` : `${already.join(", ")} ${already.length === 1 ? "is" : "are"} already on the list`);
  };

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
  const got = (n: Need) => {
    const go = () => {
      // Its line on the Kitchen list goes with it, so the phone and the store's cart agree.
      const lines = linesOf(items, n);
      lines.forEach(onTick);
      if (phone) basket.pick({ key: needKey(n), at: Date.now(), need: n, lines: lines.map((i) => i.id) });
      // On a phone the line through it says so, right where he tapped.
      meals.edit({ op: "stock", set: { [n.item.toLowerCase()]: 2 } }, phone ? null : `${n.item} is in the ${roomFor(n.item).toLowerCase()}`);
    };
    if (phone) go();
    else leave(n.item + n.unit, go);
  };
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
            <h2>{total ? `${total} ${total === 1 ? "thing" : "things"} ${have ? "to go" : "to buy"}` : have ? "That's everything" : "Nothing to buy"}</h2>
            {total ? (
              <button type="button" className="dd" disabled={busy} onClick={() => void order()}>
                {busy ? "Getting the list ready…" : "Order it on DoorDash"}
              </button>
            ) : null}
          </div>
          <p className="hint">{total ? (have ? `${have} in the basket. Tap one again to put it back.` : "Everything the rest of the week needs, less what's in the house. Tap a thing once you have it.") : have ? "It's all in the house now, and the plan knows." : "Plan a dinner and what it needs shows up here."}</p>
          <form className="ask addit" onSubmit={(e) => void add(e)}>
            <input name="thing" autoComplete="off" enterKeyHint="done" aria-label="Add something to the list" placeholder="Add paper towels, coffee…" />
            <button type="submit" disabled={adding}>
              Add
            </button>
          </form>
          {AISLE_ORDER.map((a) => {
            const rows = needRows.filter(({ x }) => aisleOf(x.item) === a);
            return rows.length ? (
              <div key={a}>
                <h3>{a}</h3>
                {rows.map(({ x, got: on }) => (
                  <button key={x.item + x.unit} type="button" className={`it${on ? " in" : ""}${going.has(x.item + x.unit) ? " gone" : ""}`} aria-label={on ? `Put ${x.item} back` : `Got ${shopLine(x)}`} onClick={() => (on ? again(needKey(x)) : got(x))}>
                    <i />
                    <span>{toPick(x)}</span>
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
          {otherRows.length ? (
            <div>
              <h3>Also on the list</h3>
              {otherRows.map(({ x: i, got: on }) => (
                <button key={i.id} type="button" className={`it is-plain${on ? " in" : ""}${going.has(i.id) ? " gone" : ""}`} aria-label={on ? `Put ${i.name} back` : `Got ${i.name}`} onClick={() => tap(i, on)}>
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
              <DoorDashShop listCount={(items ?? []).filter((i) => !i.done).length} start />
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
