import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useDeskAuth } from "@ceo/engine/web/signin.ts";
import { useIsPhone } from "@ceo/engine/web/phone.ts";
import { useAround, useAroundSync } from "@ceo/desk/home/around.ts";
import { QuickRow } from "@ceo/desk/quick/QuickRow.tsx";
import { noteUse, pin, saveLayout, saveLearned, snooze, useHome, wake, type HomeData } from "./data.ts";
import { pickUp } from "./drag.ts";
import { Icon } from "./icons.tsx";
import { fillRows, isOnHome, isPanel, pageOf, PANELS, WIDTHS, type Arranged, type Placed, type SnoozeFor } from "./layout.ts";
import { openOf, useLists } from "./lists.ts";
import { ListsPanel } from "./ListsPanel.tsx";
import { BalancePanel, DayPanel, EnergyPanel, GoalsPanel, HabitStrip, MonthPanel, MoodPanel, NeedPanel, PapersPanel, Pinned, StartRow, TodoPanel, TripPanel, useNeeds, waterHabit, WaterPanel, WeekPanel } from "./panels.tsx";
import { Chp, PanelExtra } from "./parts.tsx";
import { useHomeItems } from "./homeStore.ts";
import { PhoneHome } from "./phone.tsx";
import { Tide } from "./Tide.tsx";
import { useWide, ON_WALL } from "./wall/wide.ts";
import { Wall } from "./wall/Wall.tsx";
import { clockAp, dayKey, dayWord, hourOf } from "./time.ts";
import { pick, say, useUi } from "./ui.ts";

/**
 * The Desk's first page (#1360): on a computer the wall (wall/Wall.tsx), which holds his day, and under it the panels for
 * the rest; in a narrow window the day as a sea of light over all of them; on a phone, phone.tsx.
 * Any panel can be snoozed for a while, moved, widened, taken off or pinned; and the page learns which ones he uses
 * and which he puts off (layout.ts).
 */

const AroundPanel = lazy(() => import("@ceo/desk/home/AroundPanels.tsx"));

/** A pinned thing's own name. */
export function nameOf(k: string, h: HomeData): string {
  if (isPanel(k)) return PANELS[k];
  const id = k.slice(2);
  return (k[0] === "g" ? h.goals.find((g) => g.id === id)?.n : k[0] === "h" ? h.habits.find((x) => x.id === id)?.n : k[0] === "t" ? h.tasks.find((t) => t.id === id)?.t : k[0] === "r" ? h.trips.find((t) => t.id === id)?.n : id) ?? "Panel";
}

function Body({ k, w }: { k: string; w: number }): ReactNode {
  const cls = `s${w}`;
  switch (k) {
    case "todo": return <TodoPanel cls={cls} />;
    case "day": return <DayPanel cls={cls} />;
    case "list": return <ListsPanel cls={cls} />;
    case "need": return <NeedPanel cls={cls} />;
    case "goals": return <GoalsPanel cls={cls} />;
    case "week": return <WeekPanel cls={cls} />;
    case "wat": return <WaterPanel cls={cls} />;
    case "trip": return <TripPanel k="trip" cls={cls} />;
    case "bal": return <BalancePanel cls={cls} />;
    case "pap": return <PapersPanel cls={cls} />;
    case "mon": return <MonthPanel cls={cls} />;
    case "en": return <EnergyPanel cls={cls} />;
    case "mood": return <MoodPanel cls={cls} />;
    case "hab": return <HabitStrip cls={cls} />;
    case "meal": case "gym": case "pla": case "home":
      return (
        <Suspense fallback={<section className={`c hm-gl ${cls}`} />}>
          <AroundPanel k={k} cls={cls} />
        </Suspense>
      );
    default: return <Pinned k={k} cls={cls} />;
  }
}

const SNOOZES: ReadonlyArray<readonly [SnoozeFor, string]> = [["later", "Later today"], ["tomorrow", "Until tomorrow"], ["week", "For a week"]];
/** The small moon on a panel: puts it away for a while. */
function Snooze({ k, name }: { k: string; name: string }) {
  const [on, set] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!on) return;
    const away = (e: Event) => (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) && set(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", away);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", away);
    };
  }, [on]);
  return (
    <span className="snz" ref={box} data-open={on || undefined}>
      <button type="button" aria-label={`Snooze ${name}`} title="Snooze this panel" aria-expanded={on} onClick={() => set(!on)}>
        <Icon n="moon" />
      </button>
      {on && (
        <span className="snm" role="menu" aria-label={`Snooze ${name}`}>
          {SNOOZES.map(([f, t]) => (
            <button key={f} type="button" role="menuitem" onClick={() => snooze(k, name, f)}>
              {t}
            </button>
          ))}
        </span>
      )}
    </span>
  );
}

/** Panels glide to their new places when the order changes; new ones rise in. */
function useGlide(root: React.RefObject<HTMLDivElement | null>, order: string) {
  const was = useRef(new Map<string, DOMRect>());
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const now = new Map<string, DOMRect>();
    const top = el.getBoundingClientRect().top;
    for (const c of el.querySelectorAll<HTMLElement>(":scope > [data-k]")) {
      const r = c.firstElementChild?.getBoundingClientRect() ?? c.getBoundingClientRect();
      const b = new DOMRect(r.x, r.y - top, r.width, r.height), a = was.current.get(c.dataset.k!);
      now.set(c.dataset.k!, b);
      const card = c.firstElementChild as HTMLElement | null;
      if (still || !card || !was.current.size) continue;
      if (!a) card.animate([{ opacity: 0, transform: "translateY(18px)" }, { opacity: 1, transform: "none" }], { duration: 420, easing: "cubic-bezier(.2,.9,.2,1)" });
      else if (Math.abs(a.x - b.x) + Math.abs(a.y - b.y) > 2) card.animate([{ transform: `translate(${a.x - b.x}px,${a.y - b.y}px)` }, { transform: "none" }], { duration: 480, easing: "cubic-bezier(.2,.9,.2,1)" });
    }
    was.current = now;
  }, [root, order]);
}

export function HomePage() {
  const h = useHome();
  useAroundSync();
  const signedIn = useDeskAuth((s) => s.auth.status) === "in";
  const { gym, plants, lights } = useAround();
  const phone = useIsPhone(), wall = useWide() && !phone;
  const lists = useLists((s) => (phone ? !!s.lists?.some((l) => l.id !== "groceries" && openOf(l).length) : !!s.lists?.length));
  const needs = useNeeds().length;
  const edit = useUi((s) => s.edit), adding = useUi((s) => s.adding);
  const loaded = useHomeItems((s) => s.status === "live" || s.status === "local");
  const [more, setMore] = useState(false);
  const grid = useRef<HTMLDivElement>(null);

  // The gym panel is for days with nothing of that kind on the calendar already.
  const trained = h.cal.day(h.today).some((e) => e.c === "body");
  const has = (k: string): boolean => {
    // A phone has these on its line of light, or in its quick row; only while he arranges the page are they panels.
    if (phone && !edit && (k === "todo" || k === "day" || k === "need")) return false;
    if (wall && ON_WALL.has(k)) return false;
    switch (k) {
      case "need": return needs > 0;
      case "list": return lists;
      case "goals": return h.goals.length > 0;
      case "hab": return h.habits.length > 0;
      case "week": case "bal": return h.habits.length > 1;
      case "wat": return !!waterHabit(h.habits);
      case "trip": return h.trips.some((t) => t.st !== "Past");
      case "pap": return h.papers.length > 0;
      case "meal": return signedIn;
      case "gym": return !!gym && !trained && !gym.bars.done.includes(new Date(h.now).toLocaleDateString("en-CA")) && gym.bars.done.length < (gym.bars.brief?.w ?? 1);
      case "pla": return !!plants;
      case "home": return !phone && !!lights?.length; // a phone has them in its quick row
      default: break;
    }
    const id = k.slice(2);
    if (k.startsWith("g:")) return h.goals.some((g) => g.id === id);
    if (k.startsWith("h:")) return h.habits.some((x) => x.id === id);
    if (k.startsWith("t:")) return h.tasks.some((t) => t.id === id);
    if (k.startsWith("r:")) return h.trips.some((t) => t.id === id);
    return true;
  };
  const there = [...Object.keys(PANELS), ...h.arranged.pins, ...(h.arranged.lay ?? []).map((p) => p.k)].filter(has).join();
  // What it learned while he is here waits for the next hour or visit: nothing moves under his hand.
  const asleep = Object.entries(h.learned).filter(([, x]) => (x.z ?? 0) > h.now).map((x) => x[0]).join();
  const key = [h.part, there, asleep, JSON.stringify(h.arranged), phone, wall, phone && edit].join("|");
  const page = useMemo(() => pageOf(h.arranged, h.learned, h.part, h.now, has, phone ? 4 : undefined), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useGlide(grid, page.shown.map((p) => p.k + p.w).join() + more);

  const panel = (p: Placed) => {
    const name = nameOf(p.k, h);
    return (
      <div key={p.k} className={`pn s${p.w}`} data-k={p.k} onClickCapture={(e) => (e.target as HTMLElement).closest("button,a,input") && !(e.target as HTMLElement).closest(".snz,.edt") && noteUse(p.k)}>
        <PanelExtra.Provider value={edit ? null : <Snooze k={p.k} name={name} />}>
          <Body k={p.k} w={p.w} />
        </PanelExtra.Provider>
        {edit && <EditCover p={p} name={name} shown={page.shown} />}
      </div>
    );
  };
  return (
    <>
    {wall && <Wall />}
    <div className="pg" ref={grid} data-edit={edit || undefined}>
      {wall ? null : !phone ? (
        <Tide>
          {!edit && (
            <button type="button" className="edh" aria-label="Edit Home" title="Edit Home" onClick={() => pick({ edit: true })}>
              <Icon n="tune" />
            </button>
          )}
        </Tide>
      ) : (
        !edit && (
          <PhoneHome>
            <QuickRow />
          </PhoneHome>
        )
      )}
      {edit && (
        <div className="edb s12 hm-gl">
          <b>Edit Home</b>
          <div className="acts">
            <button type="button" className="bt" onClick={() => pick({ adding: true })}>
              <Icon n="plus" />
              Add a panel
            </button>
            {h.arranged.lay && (
              <button
                type="button"
                className="bt q"
                onClick={() => {
                  const was = h.arranged;
                  saveLayout({ ...was, lay: null });
                  say("Panels move with your day again", () => saveLayout(was));
                }}
              >
                Back to automatic
              </button>
            )}
            {Object.keys(h.learned).length > 0 && (
              <button
                type="button"
                className="bt q"
                onClick={() => {
                  const was = h.learned;
                  saveLearned({});
                  say("It starts learning again from today", () => saveLearned(was));
                }}
              >
                Forget my habits here
              </button>
            )}
            <button type="button" className="bt q" onClick={() => pick({ edit: false, adding: false })}>
              Done
            </button>
          </div>
        </div>
      )}
      {page.shown.map(panel)}
      {loaded && !edit && (!phone || more) && !h.goals.length && !h.habits.length && <StartRow />}
      {(page.more.length > 0 || page.asleep.length > 0) && (
        <div className="mrw s12">
          {page.more.length > 0 && (
            <button type="button" className="mr" aria-expanded={more} onClick={() => setMore(!more)}>
              <span>{more ? "Less" : "More"}</span>
              <small>{page.more.map((k) => nameOf(k, h)).join(", ")}</small>
              <Icon n="go" />
            </button>
          )}
          {page.asleep.length > 0 && (
            <div className="slp">
              {page.asleep.map((k) => (
                <button key={k} type="button" onClick={() => wake(k)} title="Bring it back now">
                  <Icon n="moon" />
                  {nameOf(k, h)}
                  <small>{backWord(h.learned[k]?.z ?? 0, h.today)}</small>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {more && fillRows(page.more.map((k) => ({ k, w: 4 }))).map(panel)}
      {wall && !edit && (
        <button type="button" className="hm-arr s12" onClick={() => pick({ edit: true })}>
          <Icon n="tune" />
          Arrange these panels
        </button>
      )}
      {adding && <Library shown={page.shown} wall={wall} />}
    </div>
    </>
  );
}
const backWord = (at: number, today: string) => {
  const d = dayWord(dayKey(at), today);
  return `back ${d === "Today" ? clockAp(hourOf(at)) : d.toLowerCase() === "tomorrow" ? "tomorrow" : d}`;
};

/** Off Home, and the rest stays as it stands now. */
function takeOff(was: Arranged, shown: Placed[], k: string, name: string) {
  saveLayout({ pins: was.pins.filter((x) => x !== k), lay: shown.filter((x) => x.k !== k) });
  say(`${name} is off Home`, () => saveLayout(was));
}

/** While Home is being edited, a cover over each panel: drag it, widen it, take it off. */
function EditCover({ p, name, shown }: { p: Placed; name: string; shown: Placed[] }) {
  const h = useHome();
  const now = useRef(shown);
  now.current = shown;
  const save = (lay: Placed[]) => saveLayout({ ...h.arranged, lay });
  return (
    <div
      className="edt"
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest("button")) return;
        const card = e.currentTarget.closest<HTMLElement>(".pn")!;
        let last = 0;
        pickUp(e, card, {
          over: ".pn",
          touch: true,
          enter: (el) => {
            if (!el?.dataset.k || e.timeStamp < last || performance.now() - last < 350) return;
            last = performance.now();
            const l = now.current.map((x) => ({ ...x })), a = l.findIndex((x) => x.k === p.k), b = l.findIndex((x) => x.k === el.dataset.k);
            if (a < 0 || b < 0) return;
            l.splice(b, 0, l.splice(a, 1)[0]!);
            save(l);
          },
          drop: () => {},
        });
      }}
    >
      <span>
        <Icon n="grip" />
      </span>
      <b>{name}</b>
      <button type="button" aria-label={`Change the width of ${name}`} title="Width" onClick={() => save(shown.map((x) => (x.k === p.k ? { ...x, w: WIDTHS[(WIDTHS.indexOf(x.w as 4) + 1) % WIDTHS.length]! } : { ...x })))}>
        <Icon n="swap" />
      </button>
      <button
        type="button"
        aria-label={`Take ${name} off Home`}
        title="Take it off"
        onClick={() => takeOff(h.arranged, shown, p.k, name)}
      >
        <Icon n="x" />
      </button>
    </div>
  );
}

/** Everything that can stand on Home. */
function Library({ shown, wall }: { shown: Placed[]; wall: boolean }) {
  const h = useHome();
  const groups: Array<[string, string[]]> = [
    ["Everyday", Object.keys(PANELS).filter((k) => !wall || !ON_WALL.has(k))],
    ["Goals", h.goals.map((g) => `g:${g.id}`)],
    ["Habits", h.habits.map((x) => `h:${x.id}`)],
    ["To-dos", h.tasks.slice(0, 20).map((t) => `t:${t.id}`)],
    ["Trips", h.trips.filter((t) => t.st !== "Past").map((t) => `r:${t.id}`)],
    ["Papers", [...new Set(h.papers.flatMap((p) => (p.f ? [`f:${p.f}`] : [])))]],
  ];
  return (
    <aside className="drw on" aria-label="Add to Home">
      <div className="hd">
        <h2>Add to Home</h2>
        <button type="button" className="xb" aria-label="Close" onClick={() => pick({ adding: false })}>
          <Icon n="x" />
        </button>
      </div>
      {groups.map(([n, l]) =>
        l.length ? (
          <div key={n}>
            <h6 className="gh6">{n}</h6>
            <div className="fls">
              {l.map((k) => {
                const mine = isOnHome(h.arranged, k), on = mine || shown.some((p) => p.k === k);
                return (
                  <Chp key={k} on={on} icon={on ? "check" : "plus"} act={() => (on && !mine ? takeOff(h.arranged, shown, k, nameOf(k, h)) : pin(k, nameOf(k, h)))}>
                    {nameOf(k, h)}
                  </Chp>
                );
              })}
            </div>
          </div>
        ) : null,
      )}
    </aside>
  );
}
