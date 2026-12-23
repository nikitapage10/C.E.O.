import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { DAY_NAME, dayProtein, statusOf, type Course, type Day, type Meal, type MealsFile, type Slot } from "../meals.ts";
import { navigateTo } from "../../../../apps/world/src/route.ts";
import { orderInHref } from "../orderIn.ts";
import { low } from "./cooking.js";
import { isStill, Plate } from "./Plate.tsx";
import { useDrag, type PlaceAt } from "./useDrag.ts";
import type { Meals } from "./useMeals.ts";
import { AWAY, ROUND, dateOf, eaters, fillOf, missingOf, plateOf, repeatOf, type Plate as OnPlate, type Put } from "./week.ts";
import { mealKey, portionsOf } from "../meals.ts";

/** A dish to open: a place on the table or a dish from the book. `cook` goes straight to the step he's on, or the first. */
export type Look = { i: number; course: Course; cook?: true } | { meal: string };

export const DAY3 = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const meat = (m: Meal) => m.parts.find((p) => p.role === "protein")?.option ?? "";
export const FILTERS: Array<[string, (m: Meal, f: MealsFile) => boolean]> = [
  ["All", () => true],
  ["20 min", (m) => m.minutes <= 20],
  ["Beef", (m) => /beef|sirloin|steak|picanha|ribeye/i.test(meat(m) + m.name)],
  ["Chicken", (m) => /chicken/i.test(meat(m) + m.name)],
  ["Shellfish", (m) => /shrimp|lobster|surf/i.test(meat(m) + m.name)],
  ["Most protein", (m) => m.macros.protein >= 84],
  ["New to you", (m) => m.timesHad === 0],
  ["Have it all", (m, f) => missingOf(f, m).length === 0],
];

const SHORT_AWAY: Partial<Record<keyof typeof AWAY, [string, string]>> = { order: ["Door", "Dash"], hellofresh: ["Hello", "Fresh"], out: ["Out", ""], leftovers: ["Left", "overs"] };

export const dishesOf = (f: MealsFile): Meal[] => f.catalog.filter((m) => !m.passed && statusOf(f, m) !== "avoid");

/** A dish put down on a place, carried from one place to another (they trade), or taken off (no place). */
export function setDown(f: MealsFile, meals: Meals, meal: string, to: PlaceAt | null, from?: PlaceAt): void {
  const day = (p: PlaceAt): Day => f.week!.slots[p.i]!.day;
  const name = f.catalog.find((m) => m.id === meal)?.name ?? "That dish";
  if (!to) {
    if (from) meals.edit({ op: "night", day: day(from), ...(from.course === "dinner" ? { skipDinner: "skip" as const } : { skipLunch: "skip" as const }) }, `${name} is off the table`);
  } else if (!from) meals.edit({ op: "table", put: [{ day: day(to), course: to.course, meal }] }, `${name}, ${DAY_NAME[day(to)]} ${to.course}`);
  else if (from.i !== to.i || from.course !== to.course) {
    const there = plateOf(f, f.week!.slots[to.i]!, to.course).kind === "dish";
    meals.edit({ op: "move", from: { day: day(from), course: from.course }, to: { day: day(to), course: to.course } }, there ? "Swapped" : `Moved to ${DAY_NAME[day(to)]}`);
  }
}

export function Table({ f, meals, today, onOpen, hold, foot }: { f: MealsFile; meals: Meals; today: number; hold: { meal: string } | null; foot: ReactNode; onOpen: (l: Look, from?: DOMRect) => void }) {
  const w = f.week!;
  const root = useRef<HTMLElement>(null);
  const days = useRef<HTMLDivElement>(null);
  const rack = useRef<HTMLDivElement>(null);
  const [filter, setFilter] = useState("All");
  const [held, setHeld] = useState<string | null>(hold?.meal ?? null);
  const [mid, setMid] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ i: number; x: number; y: number } | null>(null);
  const [landed, setLanded] = useState<ReadonlyMap<string, number>>(new Map());
  const past = (i: number) => i < today;
  const [seen, setSeen] = useState(hold);
  if (hold !== seen) {
    setSeen(hold);
    setHeld(hold?.meal ?? null);
  }

  const dishes = useMemo(() => dishesOf(f), [f]);
  const shown = useMemo(() => dishes.filter((m) => FILTERS.find((x) => x[0] === filter)![1](m, f)), [dishes, filter, f]);

  const place = useCallback(
    (meal: string, to: PlaceAt | null, from?: PlaceAt) => {
      setHeld(null);
      if (to) setLanded(new Map([[`${to.i}${to.course}`, 0], ...(from ? [[`${from.i}${from.course}`, 60] as const] : [])]));
      setDown(f, meals, meal, to, from);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [f, meals.edit],
  );
  useDrag(root, place);

  const deal = (put: Put[], words: (n: string) => string, none: string) => {
    if (!put.length) return meals.say(none);
    setLanded(new Map(put.map((p, k) => [`${w.slots.findIndex((s) => s.day === p.day)}${p.course}`, k * 90])));
    meals.edit({ op: "table", put, only: "open", label: words(`${put.length} ${put.length === 1 ? "meal" : "meals"}`) }, words(`${put.length} ${put.length === 1 ? "meal" : "meals"}`));
  };

  /* The rack: a row of plates that turn to face him as they pass the middle. */
  const turn = useCallback(() => {
    const r = rack.current;
    if (!r) return;
    const c = r.scrollLeft + r.clientWidth / 2;
    let best = Infinity;
    let who: string | null = null;
    for (const e of r.children as HTMLCollectionOf<HTMLElement>) {
      const wide = e.offsetWidth;
      const d = (e.offsetLeft + wide / 2 - c) / wide;
      const a = Math.abs(d);
      if (a < best) {
        best = a;
        who = e.dataset.d ?? null;
      }
      const k = Math.min(1, a);
      (e.firstChild as HTMLElement).style.transform = `perspective(900px) translateX(${Math.sign(d) * k * wide * 0.34}px) translateZ(${80 * (1 - k) - Math.min(a, 7) * 9}px) rotateY(${-Math.sign(d) * k * 57}deg)`;
      e.style.zIndex = String(99 - Math.round(a * 4));
    }
    setMid(who);
  }, []);
  const ids = shown.map((m) => m.id).join();
  useLayoutEffect(() => {
    const r = rack.current;
    const e = r?.children[Math.min(5, (r.children.length - 1) >> 1)] as HTMLElement | undefined;
    if (r && e) r.scrollLeft = e.offsetLeft - r.clientWidth / 2 + e.offsetWidth / 2;
    turn();
  }, [ids, turn]);
  useEffect(() => {
    const r = rack.current;
    if (!r) return;
    const wheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      e.preventDefault();
      r.scrollLeft += e.deltaY;
    };
    const o = new ResizeObserver(turn);
    o.observe(r);
    r.addEventListener("wheel", wheel, { passive: false });
    return () => {
      o.disconnect();
      r.removeEventListener("wheel", wheel);
    };
  }, [turn]);
  // On a phone the week is a list: it opens on today.
  useEffect(() => {
    const d = days.current;
    const t = d?.querySelector<HTMLElement>(".today");
    if (d && t && d.scrollHeight > d.clientHeight) d.scrollTop = t.offsetTop - d.offsetTop - 6;
  }, [w.start]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || (!menu && !held)) return;
      e.stopPropagation();
      setMenu(null);
      setHeld(null);
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [menu, held]);

  const tapSlot = (i: number, course: Course, el: HTMLElement) => {
    if (held && !past(i)) return place(held, { i, course });
    const p = plateOf(f, w.slots[i]!, course);
    const from = el.querySelector(".pl")?.getBoundingClientRect();
    if (p.kind === "left") return onOpen({ i: i - 1, course: "dinner" }, from);
    if (p.kind === "dish") return onOpen({ i, course }, from);
    if (past(i)) return;
    if (course === "dinner") openMenu(i, el);
    else meals.say("Drag a dish here, or cook one extra the night before");
  };
  const openMenu = (i: number, el: HTMLElement) => {
    const b = el.getBoundingClientRect();
    setMenu({ i, x: Math.max(12, Math.min(window.innerWidth - 242, b.left - 90)), y: b.bottom + 4 });
  };
  const tapDish = (m: Meal, el: HTMLElement) => {
    setHeld((h) => (h === m.id ? null : m.id));
    rack.current?.scrollTo({ left: el.offsetLeft + el.offsetWidth / 2 - rack.current.clientWidth / 2, behavior: isStill() ? "auto" : "smooth" });
  };

  const at = Math.max(0, today);
  const head = dishes.find((m) => m.id === (held ?? mid));
  return (
    <section className={`kt-week${held ? " can" : ""}`} ref={root} aria-label="The week">
      <div className="table" ref={days} style={{ ["--cols" as string]: w.slots.map((_, i) => (i === today ? "1.42fr" : "1fr")).join(" "), ["--lx" as string]: today < 0 ? "50%" : `${((today + 0.71) / 7.42) * 100}%` } as CSSProperties}>
        {w.slots.map((s, i) => (
          <DayCol key={s.day} f={f} s={s} i={i} today={i === today} past={past(i)} start={w.start} landed={landed} onSlot={tapSlot} onMore={openMenu} onCook={(el) => onOpen({ i, course: "dinner", cook: true }, el?.getBoundingClientRect())} />
        ))}
        <div className="foot in-list">{foot}</div>
      </div>
      <div className="rackwrap">
        <div className="rackbar">
          <div className="filters" role="group" aria-label="Filter dishes">
            {FILTERS.map(([n]) => (
              <button
                key={n}
                type="button"
                aria-pressed={n === filter}
                onClick={() => {
                  setFilter(n);
                  setHeld(null);
                }}
              >
                {n}
              </button>
            ))}
          </div>
          <div className="acts">
            {f.last?.some((d) => d.dinner || d.lunch) ? (
              <button type="button" className="line repeat" onClick={() => deal(repeatOf(f, at), (n) => `${n} brought over from last week`, "Nothing open that last week had a dish for")}>
                Repeat last week
              </button>
            ) : null}
            <button type="button" className="gold" onClick={() => deal(fillOf(f, at), (n) => `${n} added, leaning on what's in the house`, "Every meal is already planned")}>
              Fill my week
            </button>
          </div>
        </div>
        <div className="rack" ref={rack} onScroll={turn} role="group" aria-label="Your dishes. Drag one onto a day, or tap one and then a day.">
          {shown.map((m) => (
            <button key={m.id} type="button" className={`ri${held === m.id ? " sel" : ""}`} data-d={m.id} aria-label={m.name} aria-pressed={held === m.id} onClick={(e) => tapDish(m, e.currentTarget)}>
              <Plate meal={m} />
            </button>
          ))}
        </div>
        <div className="held" aria-live="polite">
          {!shown.length ? (
            <p className="is-none">Nothing fits that right now. Shopping shows what's missing.</p>
          ) : head ? (
            <>
              <div>
                <h2>{head.name}</h2>
                <p>{held ? "Now tap a day" : `${head.cuisine}, ${head.minutes} min, ${head.macros.protein} g protein`}</p>
              </div>
              <button type="button" onClick={() => onOpen({ meal: head.id }, rack.current?.querySelector(`[data-d="${head.id}"] .pl`)?.getBoundingClientRect())}>
                See the dish
              </button>
            </>
          ) : null}
        </div>
      </div>
      {menu ? <Menu f={f} s={w.slots[menu.i]!} at={menu} meals={meals} onClose={() => setMenu(null)} onLook={() => onOpen({ i: menu.i, course: "dinner" })} /> : null}
    </section>
  );
}

export function PlateSlot({ f, s, i, course, p, today, past, wait, onSlot }: { f: MealsFile; s: Slot; i: number; course: Course; p: OnPlate; today: boolean; past: boolean; wait: number | undefined; onSlot: (i: number, c: Course, el: HTMLElement) => void }) {
  const what = p.kind === "dish" || p.kind === "left" ? p.name : p.kind === "away" ? AWAY[p.why] : p.kind === "note" ? p.text : "empty";
  const word = p.kind === "away" ? SHORT_AWAY[p.why] : null;
  const share = Math.min(1, dayProtein(f, s).total / Math.max(1, f.profile.proteinGoal));
  return (
    <button
      type="button"
      className={`slot ${course === "dinner" ? "din" : "lun"}${past ? " shut" : ""}${wait !== undefined ? " land" : ""}`}
      style={wait ? ({ ["--w" as string]: `${wait}ms` } as CSSProperties) : undefined}
      data-i={i}
      data-m={course === "dinner" ? "din" : "lun"}
      data-d={p.kind === "dish" && !past ? p.meal.id : undefined}
      aria-label={`${DAY_NAME[s.day]} ${course}: ${what}`}
      onClick={(e) => onSlot(i, course, e.currentTarget)}
    >
      {course === "dinner" ? (
        <svg className="ring" viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r="49" />
          {p.kind !== "open" ? <circle className="v" cx="50" cy="50" r="49" strokeDasharray={ROUND} strokeDashoffset={ROUND * (1 - share)} /> : null}
        </svg>
      ) : null}
      {p.kind === "dish" || p.kind === "left" ? (
        <Plate key={p.meal.id} meal={p.meal} big={today && course === "dinner"} />
      ) : p.kind === "open" ? (
        <span className="none">
          <i>{past ? "" : "+"}</i>
        </span>
      ) : (
        <span className="none kind">
          {word ? (
            <>
              {word[0]}
              {word[1] ? <br /> : null}
              {word[1]}
            </>
          ) : p.kind === "note" ? (
            "Own"
          ) : (
            what
          )}
        </span>
      )}
    </button>
  );
}

function DayCol({ f, s, i, today, past, start, landed, onSlot, onMore, onCook }: { f: MealsFile; s: Slot; i: number; today: boolean; past: boolean; start: string; landed: ReadonlyMap<string, number>; onSlot: (i: number, c: Course, el: HTMLElement) => void; onMore: (i: number, el: HTMLElement) => void; onCook: (el: Element | null) => void }) {
  const din = plateOf(f, s, "dinner");
  const lun = plateOf(f, s, "lunch");
  const col = useRef<HTMLDivElement>(null);
  const extra = (portionsOf(f.week!)[i] ?? 1) > eaters(s);
  const min = din.kind === "dish" ? din.meal.minutes : 0;
  const note = past ? "Cooked" : `${[s.forTwo ? "For two" : "", extra ? "with tomorrow's lunch" : ""].filter(Boolean).join(", ")}`;
  return (
    <div ref={col} className={`day${today ? " today" : ""}${past ? " past" : ""}`}>
      <div className="when">
        <b>{today ? "Today" : DAY3[i]}</b> {dateOf(start, i).getUTCDate()}
        {past ? null : (
          <button type="button" className="more" aria-label={`Options for ${DAY_NAME[s.day]}`} onClick={(e) => onMore(i, e.currentTarget)}>
            …
          </button>
        )}
      </div>
      <PlateSlot f={f} s={s} i={i} course="dinner" p={din} today={today} past={past} wait={landed.get(`${i}dinner`)} onSlot={onSlot} />
      <div className="inf">
        {din.kind === "dish" ? (
          <>
            <span className="nm">{din.name}</span>
            <small>{past ? note : `${note ? `${note[0]!.toUpperCase()}${note.slice(1)}, ` : ""}${min} min`}</small>
          </>
        ) : din.kind === "away" ? (
          <>
            <span className="nm">{AWAY[din.why]}</span>
            <small>{din.why === "order" ? "Order in" : "Nothing to cook"}</small>
          </>
        ) : (
          <span className="nm is-none">{past ? "Nothing planned" : "Nothing yet"}</span>
        )}
        {today && din.kind === "dish" ? (
          <button type="button" className="gold" onClick={() => onCook(col.current?.querySelector(".din .pl") ?? null)}>
            Cook tonight
          </button>
        ) : today && din.kind === "away" && din.why === "order" ? (
          <button type="button" className="dd" onClick={() => navigateTo(orderInHref(s.day, "dinner", start, f.profile.orderIn.stores[mealKey(s.day, "dinner")]))}>
            Order now
          </button>
        ) : null}
      </div>
      <div className="lrow">
        <PlateSlot f={f} s={s} i={i} course="lunch" p={lun} today={today} past={past} wait={landed.get(`${i}lunch`)} onSlot={onSlot} />
        <small>{lun.kind === "left" ? `Lunch, left from ${DAY3[i - 1]}` : lun.kind === "dish" ? `Lunch, ${low(lun.name)}` : lun.kind === "note" ? `Lunch, ${low(lun.text)}` : lun.kind === "away" ? `Lunch, ${low(AWAY[lun.why])}` : past ? "" : "Lunch"}</small>
      </div>
    </div>
  );
}

function Menu({ f, s, at, meals, onClose, onLook }: { f: MealsFile; s: Slot; at: { x: number; y: number }; meals: Meals; onClose: () => void; onLook: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [y, setY] = useState(at.y);
  useLayoutEffect(() => {
    setY(Math.min(window.innerHeight - (box.current?.offsetHeight ?? 0) - 12, at.y));
    box.current?.querySelector("button")?.focus({ preventScroll: true });
  }, [at.y]);
  useEffect(() => {
    const away = (e: PointerEvent) => void (!box.current?.contains(e.target as Node) && onClose());
    window.addEventListener("pointerdown", away, true);
    return () => window.removeEventListener("pointerdown", away, true);
  }, [onClose]);
  const day = DAY_NAME[s.day];
  const rows = nightOptions(f, s, meals, onLook);
  return (
    <div className="menu" ref={box} role="menu" aria-label={`${day}'s dinner`} style={{ left: at.x, top: y }}>
      {rows.map(([w, go]) => (
        <button
          key={w}
          type="button"
          role="menuitem"
          onClick={() => {
            onClose();
            go();
          }}
        >
          {w}
        </button>
      ))}
    </div>
  );
}

/** What a night can be besides the dish on it. */
export function nightOptions(f: MealsFile, s: Slot, meals: Meals, onLook?: () => void): Array<[string, () => void]> {
  const p = plateOf(f, s, "dinner");
  const day = DAY_NAME[s.day];
  const said = `${day} changed`;
  const store = f.profile.orderIn.stores[mealKey(s.day, "dinner")];
  return [
    ...(p.kind === "dish" && onLook ? [["See the dish", onLook] as [string, () => void]] : []),
    ...(p.kind === "away" && p.why === "order" ? [[store ? `Order from ${store.name}` : "Order now", () => navigateTo(orderInHref(s.day, "dinner", f.week?.start ?? null, store))] as [string, () => void]] : []),
    [s.forTwo ? "Just me" : "Make it for two", () => meals.edit([{ op: "night", day: s.day, forTwo: !s.forTwo }, ...(s.custom.n ? [{ op: "customize" as const, day: s.day, n: Math.max(1, Math.min(6, s.custom.n + (s.forTwo ? -1 : 1))) }] : [])], said, !s.custom.n)],
    ...(p.kind === "away" && p.why === "hellofresh" ? [] : [["HelloFresh", () => meals.edit({ op: "night", day: s.day, helloFresh: true, skipDinner: null }, said)] as [string, () => void]]),
    ...(p.kind === "away" && p.why === "order" ? [] : [["Order in on DoorDash", () => meals.edit({ op: "night", day: s.day, helloFresh: false, skipDinner: "order" }, said)] as [string, () => void]]),
    ...(p.kind === "away" && p.why === "out" ? [] : [["Eating out", () => meals.edit({ op: "night", day: s.day, helloFresh: false, skipDinner: "out" }, said)] as [string, () => void]]),
    ...(p.kind === "open" ? [] : [["Clear it", () => meals.edit({ op: "night", day: s.day, helloFresh: false, skipDinner: "skip" }, said)] as [string, () => void]]),
  ];
}
