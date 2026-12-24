import "@fontsource-variable/bodoni-moda";
import "@fontsource-variable/jost";
import { createPortal } from "react-dom";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { KitchenItem } from "@ceo/desk/haven.ts";
import { useScreenContext } from "@ceo/engine/web/screen.ts";
import { navigateTo, usePathname } from "../../../../apps/world/src/route.ts";
import { MEALS_NOTE, mealsAction, weekStage, type MealsFile } from "../meals.ts";
import { KITCHEN_DOORDASH, kitchenModeOf } from "../orderIn.ts";
import { Cook } from "./Cook.tsx";
import { Likes } from "./Likes.tsx";
import { useHandheld } from "./handheld.ts";
import { KITCHEN_SHOP } from "./paths.ts";
import { stove } from "./places.ts";
import { PhoneKitchen } from "./Phone.tsx";
import { useStone } from "./Plate.tsx";
import { Screen } from "./Screen.tsx";
import { Shop, toBuy } from "./Shop.tsx";
import { dropStage, warmTonight } from "./stage.ts";
import { Table, type Look } from "./Table.tsx";
import { useMeals } from "./useMeals.ts";
import { dateOf, plateOf, sumOf, todayIn } from "./week.ts";
import "./kitchen.css";

/**
 * The kitchen (#1357): the week as plates on a dark table, with every dish in a rack under it to drag up onto a day.
 * DoorDash is its other half (../DoorDashTab.tsx), one word away in the title and never waiting on the plan.
 * No menu of its own: the week is the page, "to buy" opens Shopping, a dish opens the cook view, and
 * /haven/kitchen/screen is the tablet on the counter. Rules and the plan itself live in api/_haven/mealShape.ts.
 */

const DoorDash = lazy(() => import("../DoorDashTab.tsx"));

export const KITCHEN = "/haven/kitchen";
export const KITCHEN_SCREEN = "/haven/kitchen/screen";

const span = (start: string) => {
  const d = (i: number) => dateOf(start, i).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
  return `${d(0)} to ${d(6)}`;
};

export default function KitchenPage({ items, onTick, onReread, kingSoopers }: { items: KitchenItem[] | null; onTick: (i: KitchenItem) => void; onReread: () => void; kingSoopers: ReactNode }) {
  const path = usePathname().replace(/\/+$/, "");
  const ordering = kitchenModeOf(path) === "doordash";
  /** Where DoorDash puts its own ways (Orders, the cart) in the header. */
  const [ways, setWays] = useState<HTMLElement | null>(null);
  const page = path === KITCHEN_SHOP ? "shop" : path === KITCHEN_SCREEN ? "screen" : "week";
  const meals = useMeals(onReread);
  const { view: f, file } = meals;
  const [open, setOpen] = useState<{ look: Look; from?: DOMRect } | null>(null);
  /** A dish picked up in the cook view ("Put it on a day"): the table waits for the day. */
  const [hold, setHold] = useState<{ meal: string } | null>(null);
  const [likes, setLikes] = useState(false);
  const stone = useStone();
  const phone = useHandheld();
  // Midnight moves "today" along on a page that stays open.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(t);
  }, []);
  const w = f?.week ?? null;
  const today = w ? todayIn(w.start, now) : -1;
  // The 3D dish is fetched while he's looking at the week, with tonight's first step ready to play, so it opens at once.
  const tonight = useRef<() => Promise<void>>(async () => undefined);
  tonight.current = async () => {
    if (f) await warmTonight(f, w?.slots[today]);
  };
  const read = !!f;
  useEffect(() => {
    if (!read) return;
    const t = window.setTimeout(() => void tonight.current().catch(() => undefined), 900);
    return () => window.clearTimeout(t);
  }, [read]);
  useEffect(() => dropStage, []);
  const count = useMemo(() => (f?.week ? toBuy(f, items, today) : null), [f, items, today]);
  const n = count ? count.needs.length + count.others.length : 0;
  const sum = f ? sumOf(f, today) : null;
  const look = useCallback((l: Look, from?: DOMRect) => setOpen({ look: l, from }), []);
  const close = useCallback(() => {
    stove.set(null);
    setOpen(null);
  }, []);
  // Something is on the stove: the kitchen opens on that step, not on the week.
  const start = w?.start;
  const resumed = useRef(false);
  useEffect(() => {
    if (!start || resumed.current) return;
    resumed.current = true;
    const on = page === "week" ? stove.get(start) : null;
    if (on) setOpen({ look: { ...on, cook: true } });
  }, [start, page]);

  useScreenContext(
    f && w && !open
      ? {
          room: "haven",
          tab: "Kitchen",
          item: page === "shop" ? "Shopping" : "The week's meal plan",
          stage: weekStage(w),
          fields: { week: w.start, page },
          private: { nights: w.slots.map((s) => { const p = plateOf(f, s, "dinner"); return `${s.day}: ${p.kind === "dish" ? p.name : p.kind === "away" ? p.why : "nothing"}`; }) },
        }
      : null,
  );

  const weeks = file?.week ? [file.week.start, ...file.ahead.map((x) => x.start)] : [];
  const k = w ? weeks.indexOf(w.start) : -1;
  const later = () => {
    if (k < weeks.length - 1) return meals.show(weeks[k + 1]!);
    meals.edit({ op: "plan-ahead", empty: true });
    const last = weeks[weeks.length - 1]!;
    meals.show(dateOf(last, 7).toISOString().slice(0, 10));
  };

  const pager = w ? (
    <span className="wk">
      <button type="button" aria-label="The week before" disabled={k <= 0} onClick={() => meals.show(k > 1 ? weeks[k - 1]! : null)}>
        ‹
      </button>
      <span>{k === 0 ? "This week" : k === 1 ? "Next week" : span(w.start)}</span>
      <button type="button" aria-label="The week after" disabled={k >= 3} onClick={later}>
        ›
      </button>
    </span>
  ) : null;
  const buy = (
    <button type="button" onClick={() => navigateTo(KITCHEN_SHOP)}>
      {items || n ? (
        <>
          <b>{n || "Nothing"}</b> to buy
        </>
      ) : (
        "Shopping"
      )}
    </button>
  );
  /** The kitchen's two halves, as its title. */
  const halves = (
    <div className="kt-two" role="group" aria-label="The kitchen">
      <button type="button" aria-pressed={!ordering} onClick={() => navigateTo(KITCHEN)}>
        Meal prep
      </button>
      <button type="button" aria-pressed={ordering} onClick={() => navigateTo(KITCHEN_DOORDASH)}>
        DoorDash
      </button>
    </div>
  );
  if (ordering)
    return (
      <div className={`kt kt-page is-dd${phone ? " is-ph" : ""}`} style={{ ["--stone" as string]: stone }}>
        <header className="top">
          {halves}
          <div className="ways" ref={setWays} />
        </header>
        <main>
          <Suspense fallback={<p className="hint">Opening DoorDash…</p>}>
            <DoorDash items={items} ways={ways} />
          </Suspense>
        </main>
      </div>
    );
  const foot = (
    <>
      <button type="button" onClick={() => setLikes(true)}>
        What you like
      </button>
      {phone ? null : (
        <button type="button" onClick={() => navigateTo(KITCHEN_SCREEN)}>
          Kitchen screen
        </button>
      )}
    </>
  );
  return (
    <div className={`kt kt-page${phone ? " is-ph" : ""}`} style={{ ["--stone" as string]: stone }}>
      {!f || !w ? (
        <div className="kt-none">
          {meals.load === "ready" && !file ? <Seed onSeeded={meals.seeded} /> : <p>{meals.load === "failed" || meals.load === "off" ? "The plan isn't answering. It tries again when you come back. Your list is here." : "Setting the table…"}</p>}
          {/* The list never waits on the plan. */}
          {meals.load === "idle" || (meals.load === "ready" && file) ? null : <div className="kt-list">{kingSoopers}</div>}
        </div>
      ) : (
        <>
          {phone && page !== "shop" ? null : <header className="top">
            {page === "shop" ? <h1>Shopping</h1> : halves}
            <div className="sum">
              {page === "shop" ? null : pager}
              {sum && page !== "shop" ? (
                <span className="count">
                  <b>{sum.cook}</b> <i>{sum.cook === 1 ? "dinner " : "dinners "}</i>to cook{sum.cook ? <>, <b>{sum.protein} g</b> protein<i> a day</i></> : null}
                </span>
              ) : null}
            </div>
            <div className="ways">
              {page === "shop" ? (
                <button type="button" onClick={() => navigateTo(KITCHEN)}>
                  {phone ? "‹ Kitchen" : "Back to the week"}
                </button>
              ) : (
                buy
              )}
            </div>
          </header>}
          <main>
            {page === "shop" ? (
              <Shop f={f} meals={meals} items={items} today={today} onTick={onTick} onReread={onReread} onLook={(meal, from) => look({ meal }, from)} kingSoopers={kingSoopers} />
            ) : phone ? (
              <PhoneKitchen key={w.start} f={f} meals={meals} today={today} title={today >= 0 && today < 7 ? "Tonight" : k === 1 ? "Next week" : span(w.start)} weeks={pager} buy={buy} halves={halves} foot={foot} hold={hold?.meal ?? null} onHeld={() => setHold(null)} onOpen={look} />
            ) : (
              <>
                <Table key={w.start} f={f} meals={meals} today={today} onOpen={look} hold={hold} foot={foot} />
                <div className="foot">{foot}</div>
              </>
            )}
          </main>
          {page === "screen" ? <Screen f={f} today={today} onOpen={look} onLeave={() => navigateTo(KITCHEN)} /> : null}
          {open ? (
            <Cook
              f={f}
              look={open.look}
              from={open.from}
              meals={meals}
              onClose={close}
              onPlan={(meal) => {
                close();
                setHold({ meal });
                if (page !== "week") navigateTo(KITCHEN);
              }}
            />
          ) : null}
          {likes ? <Likes f={f} meals={meals} onClose={() => setLikes(false)} /> : null}
          {createPortal(
            <div data-room="haven" className="kt kt-toastHost">
              <div role="status">
                {meals.said ? (
                  <div key={meals.said.id} className={`kt-toast${open || page === "screen" ? " is-up" : ""}`}>
                    <span>{meals.said.text}</span>
                    {meals.said.undo ? (
                      <button type="button" onClick={meals.undo}>
                        Undo
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </div>,
            document.body,
          )}
        </>
      )}
    </div>
  );
}

/** Nothing planned yet: the private planner file is loaded once, by hand. */
function Seed({ onSeeded }: { onSeeded: (f: MealsFile) => void }) {
  const [note, setNote] = useState("The meal planner isn't loaded yet. Its file is private, so it never comes with the site.");
  return (
    <>
      <p>{note}</p>
      <label className="gold">
        Load a planner file
        <input
          type="file"
          accept="application/json,.json"
          hidden
          onChange={async (e) => {
            const got = e.target.files?.[0];
            if (!got || got.size > 600_000) return setNote(MEALS_NOTE["bad-meals"]!);
            const meals = await got
              .text()
              .then((t) => JSON.parse(t) as unknown)
              .catch(() => null);
            const r = await mealsAction({ action: "seed", meals });
            if (r.ok && r.file) onSeeded(r.file);
            else setNote(MEALS_NOTE[r.error ?? "failed"] ?? MEALS_NOTE.failed!);
          }}
        />
      </label>
    </>
  );
}
