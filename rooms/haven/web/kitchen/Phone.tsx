import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import { navigateTo } from "../../../../apps/world/src/route.ts";
import { DAY_NAME, mealKey, portionsOf, type Course, type Meal, type MealsFile } from "../meals.ts";
import { orderInHref } from "../orderIn.ts";
import { KITCHEN_SHOP } from "./paths.ts";
import { low } from "./cooking.js";
import { eveningOf } from "./evening.ts";
import { EATEN, placeKey, places } from "./places.ts";
import { Find, FILTERS, pick } from "./find.tsx";
import { Plate } from "./Plate.tsx";
import { Sheet } from "./Sheet.tsx";
import { DAY3, dishesOf, nightOptions, PlateSlot, setDown, type Look } from "./Table.tsx";
import { Timers } from "./Timers.tsx";
import { useDrag, type PlaceAt } from "./useDrag.ts";
import type { Meals } from "./useMeals.ts";
import { AWAY, dateOf, eaters, fillOf, missingOf, plateOf, repeatOf, startAt, type Put } from "./week.ts";

/**
 * The kitchen on a phone: tonight first, with the way into cooking under his thumb, then the days to come as a list.
 * A tap on a place opens a sheet with every dish; a plate held for a moment lifts, and can be carried to another day.
 */
export function PhoneKitchen({ f, meals, today, title, weeks, buy, halves, foot, hold, onHeld, onOpen }: { f: MealsFile; meals: Meals; today: number; title: string; weeks: ReactNode; buy: ReactNode; halves: ReactNode; foot: ReactNode; hold: string | null; onHeld: () => void; onOpen: (l: Look, from?: DOMRect) => void }) {
  const w = f.week!;
  const root = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<(PlaceAt & { pick?: boolean }) | null>(null);
  const place = useCallback((meal: string, to: PlaceAt | null, from?: PlaceAt) => setDown(f, meals, meal, to, from), [f, meals]);
  useDrag(root, place);
  const deal = (put: Put[], words: string, none: string) => {
    if (!put.length) return meals.say(none);
    const label = `${put.length} ${put.length === 1 ? "meal" : "meals"} ${words}`;
    meals.edit({ op: "table", put, only: "open", label }, label);
  };
  const from = Math.max(0, today);
  const later = w.slots.map((s, i) => ({ s, i })).filter(({ i }) => i > today);
  // An empty stretch ahead: filling it comes before the list of empty plates.
  const bare = later.filter(({ s }) => plateOf(f, s, "dinner").kind === "open").length > 1;
  // Nothing open, nothing to fill: the buttons only stand here when they can do something.
  const gaps = useMemo(() => fillOf(f, from), [f, from]);
  const fill = !gaps.length ? null : (
    <div className="kph-fill">
      <button type="button" className={bare ? "gold" : "line"} onClick={() => deal(gaps, "added, leaning on what's in the house", "Every meal is already planned")}>
        Fill my week
      </button>
      {f.last?.some((d) => d.dinner || d.lunch) ? (
        <button type="button" className="line" onClick={() => deal(repeatOf(f, from), "brought over from last week", "Nothing open that last week had a dish for")}>
          Repeat last week
        </button>
      ) : null}
    </div>
  );
  const close = useCallback(() => setAt(null), []);
  const tap = (i: number, course: Course) => setAt({ i, course });

  return (
    <div className="kph" ref={root}>
      <Timers />
      {halves}
      <header className="kph-top">
        <h1>{title}</h1>
        {buy}
      </header>
      {today >= 0 && today < 7 ? <Tonight f={f} i={today} onOpen={onOpen} onTap={tap} onPut={(meal) => place(meal, { i: today, course: "dinner" })} /> : null}
      <section className="kph-week" aria-label="The week">
        <div className="kph-h">
          <h2>{today >= 0 ? "Next up" : "Dinners"}</h2>
          {weeks}
        </div>
        {bare ? fill : null}
        {later.length ? (
          later.map(({ s, i }) => {
            const p = plateOf(f, s, "dinner");
            const l = plateOf(f, s, "lunch");
            const extra = (portionsOf(w)[i] ?? 1) > eaters(s);
            return (
              <div key={s.day} className="kph-row" data-row>
                <div className="kph-d">
                  <b>{DAY3[i]}</b>
                  {dateOf(w.start, i).getUTCDate()}
                </div>
                <PlateSlot f={f} s={s} i={i} course="dinner" p={p} today={false} past={false} wait={undefined} onSlot={tap} />
                <button type="button" className="kph-n" tabIndex={-1} aria-hidden="true" onClick={() => tap(i, "dinner")}>
                  {p.kind === "dish" ? p.name : p.kind === "away" ? AWAY[p.why] : <i>Pick a dinner</i>}
                  <small>{p.kind === "dish" ? `${p.meal.minutes} min${extra ? ", and the next lunch" : ""}` : p.kind === "away" && p.why === "order" ? "Order in" : ""}</small>
                </button>
                <div className="kph-l">
                  <PlateSlot f={f} s={s} i={i} course="lunch" p={l} today={false} past={false} wait={undefined} onSlot={tap} />
                  <small>Lunch</small>
                </div>
              </div>
            );
          })
        ) : (
          <p className="hint">That's the last day of this week. Go on to the next one to plan ahead.</p>
        )}
        {bare ? null : fill}
        <p className="hint">Hold a plate for a moment to carry it to another day.</p>
      </section>
      <div className="kph-foot">{foot}</div>
      {at ? <PlaceSheet key={`${at.i}${at.course}`} f={f} at={at} meals={meals} today={from} onClose={close} onOpen={onOpen} /> : null}
      {hold ? (
        <Sheet title="Which day?" onClose={onHeld}>
          <Days
            f={f}
            from={from}
            onPick={(to) => {
              onHeld();
              place(hold, to);
            }}
          />
        </Sheet>
      ) : null}
    </div>
  );
}

const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);

function Tonight({ f, i, onOpen, onTap, onPut }: { f: MealsFile; i: number; onOpen: (l: Look, from?: DOMRect) => void; onTap: (i: number, c: Course) => void; onPut: (meal: string) => void }) {
  const s = f.week!.slots[i]!;
  const p = plateOf(f, s, "dinner");
  const l = plateOf(f, s, "lunch");
  const box = useRef<HTMLElement>(null);
  const near = useMemo(
    () =>
      p.kind === "dish"
        ? []
        : dishesOf(f)
            .filter((m) => m.course === "dinner" && !f.week!.slots.some((x) => x.meal === m.id))
            .map((m) => ({ m, n: missingOf(f, m).length }))
            .sort((a, b) => a.n - b.n || a.m.minutes - b.m.minutes)
            .slice(0, 3),
    [f, p.kind],
  );
  const step = p.kind === "dish" ? (places.get(placeKey(f.week!.start, { i, course: "dinner" }, p.meal.id)) ?? 0) : 0;
  const eaten = step === EATEN;
  const n = portionsOf(f.week!)[i] ?? 1;
  const evening = useMemo(() => eveningOf(f, i), [f, i]);
  const { thaw } = evening;
  const buy = eaten ? [] : evening.buy;
  const rect = () => box.current?.querySelector(".din .pl")?.getBoundingClientRect();
  return (
    <section className="kph-now" ref={box} aria-label="Tonight" data-row>
      {p.kind === "dish" ? (
        <>
          <PlateSlot f={f} s={s} i={i} course="dinner" p={p} today past={false} wait={undefined} onSlot={() => onOpen({ i, course: "dinner" }, rect())} />
          <h2>{p.name}</h2>
          <p>
            {eaten ? "Cooked and eaten." : `${p.meal.minutes} min, ${n === 1 ? "one portion" : `${n} portions`}. Start at ${startAt(p.meal.minutes)} to eat at 7.`}
          </p>
          <div className="kph-go">
            <button type="button" className={eaten ? "line" : "gold"} onClick={() => onOpen({ i, course: "dinner", cook: true }, rect())}>
              {eaten ? "Cook it again" : step ? `Carry on from step ${step}` : "Cook tonight"}
            </button>
            <button type="button" className="line" aria-label="Change tonight" onClick={() => onTap(i, "dinner")}>
              Change
            </button>
          </div>
        </>
      ) : (
        <>
          <h2>{p.kind === "away" ? AWAY[p.why] : "Nothing planned yet"}</h2>
          {p.kind === "away" && p.why === "order" ? (
            <div className="kph-go">
              <button type="button" className="dd" onClick={() => navigateTo(orderInHref(s.day, "dinner", f.week!.start, f.profile.orderIn.stores[mealKey(s.day, "dinner")]))}>
                Order now
              </button>
            </div>
          ) : null}
          <p>{p.kind === "away" ? "Or cook one of these." : "These need the least shopping."}</p>
          <div className="kph-near">
            {near.map(({ m, n: k }) => (
              <button key={m.id} type="button" onClick={() => onPut(m.id)}>
                <Plate meal={m} />
                {m.name}
                <small className={k ? "" : "ok"}>{k ? `${k} to buy` : "You have it all"}</small>
              </button>
            ))}
          </div>
          <div className="kph-go">
            <button type="button" className={p.kind === "away" ? "line" : "gold"} onClick={() => onTap(i, "dinner")}>
              See every dish
            </button>
          </div>
        </>
      )}
      {buy.length || thaw ? (
        <ul className="kph-told">
          {buy.length ? (
            <li>
              <button type="button" onClick={() => navigateTo(KITCHEN_SHOP)}>
                <small>Still to buy for tonight</small>
                {buy.length > 4 ? `${buy.length} things` : cap(buy.map((l) => low(l.now)).join(", "))}
              </button>
            </li>
          ) : null}
          {thaw ? (
            <li>
              <small>Thaw for tomorrow</small>
              {cap(low(thaw.now))}
            </li>
          ) : null}
        </ul>
      ) : null}
      <div className="kph-lun">
        <PlateSlot f={f} s={s} i={i} course="lunch" p={l} today={false} past={false} wait={undefined} onSlot={onTap} />
        <span>
          <small>Lunch today</small>
          {l.kind === "dish" || l.kind === "left" ? l.name : l.kind === "note" ? l.text : l.kind === "away" ? AWAY[l.why] : "Nothing yet"}
        </span>
      </div>
    </section>
  );
}

function Days({ f, from, not, onPick }: { f: MealsFile; from: number; not?: PlaceAt; onPick: (to: PlaceAt) => void }) {
  return (
    <div className="opts">
      {f.week!.slots.map((s, i) => {
        if (i < from) return null;
        const names = (["dinner", "lunch"] as const).map((c) => {
          const p = plateOf(f, s, c);
          return p.kind === "dish" || p.kind === "left" ? p.name : p.kind === "away" ? AWAY[p.why] : p.kind === "note" ? p.text : "Open";
        });
        return (
          <div key={s.day} className="kph-day">
            <b>{i === from ? "Today" : DAY_NAME[s.day]}</b>
            {(["dinner", "lunch"] as const).map((course, k) => (
              <button key={course} type="button" disabled={not?.i === i && not.course === course} aria-label={`${DAY_NAME[s.day]} ${course}: ${names[k]}`} onClick={() => onPick({ i, course })}>
                <small>{course === "dinner" ? "Dinner" : "Lunch"}</small>
                <span>{names[k]}</span>
              </button>
            ))}
          </div>
        );
      })}
    </div>
  );
}

/** One place: the dish on it and what can be done with it, or every dish to choose from. */
function PlaceSheet({ f, at, meals, today, onClose, onOpen }: { f: MealsFile; at: PlaceAt; meals: Meals; today: number; onClose: () => void; onOpen: (l: Look, from?: DOMRect) => void }) {
  const s = f.week!.slots[at.i]!;
  const p = plateOf(f, s, at.course);
  const [mode, setMode] = useState<"dish" | "pick" | "move">(p.kind === "dish" ? "dish" : "pick");
  const [filter, setFilter] = useState("All");
  const [find, setFind] = useState("");
  const [away, setAway] = useState(false);
  const title = `${at.i === today ? "Today's" : `${DAY_NAME[s.day]}'s`} ${at.course}`;
  const shown = useMemo(() => {
    const first = (m: Meal) => (m.course === at.course ? 0 : 1);
    return pick(f, dishesOf(f), filter, find).sort((a, b) => first(a) - first(b));
  }, [f, filter, find, at.course]);
  const done = (go: () => void) => () => {
    onClose();
    go();
  };
  const night = at.course === "dinner" ? nightOptions(f, s, meals) : p.kind === "open" ? [] : [["Clear it", () => meals.edit({ op: "night", day: s.day, skipLunch: "skip" }, `${DAY_NAME[s.day]} changed`)] as [string, () => void]];
  const options = night.map(([word, go]) => (
    <button key={word} type="button" className="o" onClick={done(go)}>
      {word}
    </button>
  ));
  if (mode === "dish" && p.kind === "dish")
    return (
      <Sheet title={title} onClose={onClose}>
        <div className="kph-dish">
          <Plate meal={p.meal} />
          <div>
            <h3>{p.name}</h3>
            <p>
              {p.meal.minutes} min, {p.meal.macros.protein} g protein
            </p>
          </div>
        </div>
        <button type="button" className="gold" onClick={done(() => onOpen(at))}>
          See the dish
        </button>
        <div className="opts">
          <button type="button" className="o" onClick={() => setMode("pick")}>
            Choose another dish
          </button>
          <button type="button" className="o" onClick={() => setMode("move")}>
            Move it to another day
          </button>
          {options}
        </div>
      </Sheet>
    );
  if (mode === "move" && p.kind === "dish")
    return (
      <Sheet title={`Move ${low(p.name)}`} onClose={onClose}>
        <Days f={f} from={today} not={at} onPick={(to) => done(() => setDown(f, meals, p.meal.id, to, at))()} />
      </Sheet>
    );
  return (
    <Sheet title={title} tall onClose={onClose}>
      <div className="kph-find">
        <Find value={find} onChange={setFind} />
        {options.length ? (
          <button type="button" aria-expanded={away} onClick={() => setAway(!away)}>
            Not cooking
          </button>
        ) : null}
      </div>
      {away ? <div className="opts is-top">{options}</div> : null}
      <div className="filters" role="group" aria-label="Filter dishes">
        {FILTERS.map(([n]) => (
          <button
            key={n}
            type="button"
            aria-pressed={n === filter && !find}
            onClick={() => {
              setFilter(n);
              setFind("");
            }}
          >
            {n}
          </button>
        ))}
      </div>
      {p.kind === "left" ? <p className="hint">Right now it's what's left of {low(p.name)}.</p> : null}
      <div className="kph-grid">
        {shown.map((m) => {
          const k = missingOf(f, m).length;
          return (
            <button key={m.id} type="button" onClick={done(() => setDown(f, meals, m.id, at))}>
              <Plate meal={m} />
              {m.name}
              <small>
                {m.minutes} min, {m.macros.protein} g{k ? "" : <b> have it all</b>}
              </small>
            </button>
          );
        })}
      </div>
      {shown.length ? null : <p className="hint">{find ? `No dish with "${find.trim()}" in it.` : "Nothing fits that right now."}</p>}
    </Sheet>
  );
}
