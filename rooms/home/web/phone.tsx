import { useMemo, useState, type ReactNode } from "react";
import { Private } from "@ceo/engine/web/Private.tsx";
import { useTodos } from "@ceo/desk/todos/todos.ts";
import { googleNote, useGoogleCalendar } from "./calendar.ts";
import { finish, logHabit, noteUse, putBack, putOff, useHome } from "./data.ts";
import { Icon } from "./icons.tsx";
import { useHomeItems } from "./homeStore.ts";
import { colorOf, logged, sortTasks, type Habit, type Task } from "./model.ts";
import { dueWord, useNeeds } from "./panels.tsx";
import { Card, css, Go } from "./parts.tsx";
import { onApple, wayTo } from "./plans.ts";
import { swipe } from "./swipe.ts";
import { threadOf, titleOf, type Stop } from "./thread.ts";
import { useSea } from "./Tide.tsx";
import { clock, DAYS_LONG, dayWord, longDate, weekday } from "./time.ts";
import { open, pathOf, pick } from "./ui.ts";

/**
 * Home as a phone opens it (#1360, Nikita, 2026-12-23: "the home page on the phone still looks really bad"): one line of
 * light from now down to what comes next. The to-dos hang on it where they fit, today's plans and the next days stand on
 * it, and a slim band of the Tide at the top falls into it at now. Nothing empty is drawn, no title takes more than two
 * lines, and a tap on a to-do opens all it says.
 */

/** Where the line of light stands across the screen: the sea's own "now" falls into it (phone.css, .hm-th). */
const NOW_AT = 0.205;

/** The last few finished today stay in sight, crossed out: one ticked off by a slip of the thumb is a tap from coming back. */
const DONE = 4;

/** `children` stand between today and the days after it: what he reaches for most is on the first screen. */
export function PhoneHome({ children }: { children: ReactNode }) {
  const h = useHome();
  const google = useGoogleCalendar((s) => s.state);
  const [items, todos] = [useHomeItems((s) => s.status), useTodos((s) => s.status)];
  const reading = items === "idle" || todos === "idle";
  const by = (w: Task["w"]) => sortTasks(h.tasks.filter((t) => t.w === w), "smart", h.facts.energy);
  const line = threadOf({ today: h.today, hour: h.hour, now: by("now"), eve: by("eve"), later: h.tasks.filter((t) => t.w === "week" || t.w === "some").length, cal: h.cal, due: (t) => (t.due ? dueWord(t, h.today) : "") });
  const [today, ...later] = line;
  const note = googleNote(google);
  const booked = line.some((s) => s.stops.some((x) => x.k === "ev" || x.k === "all"));
  const quiet = reading ? "One moment" : today!.stops.length ? null : h.done.length ? "All done for today" : "Nothing waiting on you";

  const ahead = line.flatMap((s) => s.stops.flatMap((x) => (x.k === "ev" && !x.on ? [colorOf(x.e.c)] : []))).slice(0, 3).join();
  const sea = useMemo(() => ({ now: NOW_AT, next: 0.47, swells: (ahead ? ahead.split(",") : ["#e8c480", "#e8c480"]).map((color, i) => ({ x: [0.47, 0.72, 0.92][i]!, size: [0.68, 0.45, 0.36][i]!, color })) }), [ahead]);
  const { canvas, tries } = useSea(sea);

  const row = (s: Stop, i: number) => <Row key={s.k === "ev" ? s.e.id : s.k === "todo" ? s.t.id : s.k === "all" ? s.b.id : `more-${i}`} s={s} />;
  return (
    <section className="hm-th s12" aria-label="Your day">
      {tries < 3 && <canvas key={tries} ref={canvas} aria-hidden="true" />}
      <header>
        <h1>{DAYS_LONG[weekday(h.today)]}</h1>
        <p>{longDate(h.today)}</p>
        <button type="button" aria-label="Quick add" onClick={() => pick({ quick: true })}>
          <Icon n="plus" />
        </button>
        <button type="button" aria-label="Edit Home" onClick={() => pick({ edit: true })}>
          <Icon n="tune" />
        </button>
      </header>
      <ol>
        <li className="nw1">
          <time>{clock(h.hour)}</time>
          <i />
          <b>{quiet ?? "Now"}</b>
        </li>
        {today!.stops.map(row)}
        {h.done.slice(0, DONE).map((d) => (
          <li key={`done-${d.id}`} className="hm-dn" style={css({ "--c": d.c })}>
            <button type="button" aria-label={`Not done yet: ${titleOf(d.t)}`} onClick={() => putBack(d.id)}>
              <i>
                <Icon n="check" />
              </i>
              <s>
                <Private>{titleOf(d.t)}</Private>
              </s>
              <small>Put back</small>
            </button>
          </li>
        ))}
      </ol>
      <Needs />
      {children}
      <ol className="ltr">
        {later.map((s) => [
          <li key={s.day} className="dy1">
            <b>{dayWord(s.day, h.today)}</b>
          </li>,
          ...s.stops.map(row),
        ])}
        <li className="end1">
          <span>
            {google === "idle" ? "Reading your calendar" : (note ?? (booked ? "" : "Nothing booked this week"))}
            {google === "failed" && (
              <button type="button" onClick={() => void useGoogleCalendar.getState().read()}>
                Try again
              </button>
            )}
            {(google === "not-connected" || google === "refused") && <a href="/connect">Connect</a>}
          </span>
          <Go to={pathOf("calendar")}>Calendar</Go>
        </li>
      </ol>
    </section>
  );
}

function Row({ s }: { s: Stop }) {
  const h = useHome();
  if (s.k === "todo") return <TodoStop t={s.t} n={s.n} s={s.s} />;
  if (s.k === "more")
    return (
      <li className="mr1">
        <button type="button" onClick={() => open("todos")}>
          {`${s.n} more to do`}
          <Icon n="go" />
        </button>
      </li>
    );
  if (s.k === "all")
    return (
      <li style={css({ "--c": colorOf(s.b.c) })} className="al1">
        <time>All day</time>
        <i />
        <button type="button" onClick={() => open("calendar", { calView: "day", calDay: s.b.from < h.today ? h.today : s.b.from })}>
          <b>
            <Private>{s.n}</Private>
          </b>
        </button>
      </li>
    );
  return (
    <li style={css({ "--c": colorOf(s.e.c) })} className={s.on ? "on" : s.next ? `nx1 ${s.s.startsWith("Leave") ? "hm-lv" : ""}` : ""}>
      <time>{clock(s.e.a)}</time>
      <i />
      <button type="button" onClick={() => open("calendar", { calView: "day", calDay: s.e.d, event: s.e.id })}>
        <b>
          <Private>{s.n}</Private>
        </b>
        {s.s && <small>{s.s}</small>}
      </button>
      {s.way && (
        <a className="hm-way" href={wayTo(s.way, onApple())} target="_blank" rel="noreferrer" aria-label={`Directions to ${s.way}`}>
          <Icon n="trip" />
        </a>
      )}
    </li>
  );
}

let lastDone = -800;
/** A to-do on the line: a tap on the ring finishes it, a tap on its words opens everything it says. */
function TodoStop({ t, n, s }: { t: Task; n: string; s: string }) {
  const h = useHome();
  const [full, show] = useState(false), [going, go] = useState(false);
  const tomorrow = () => putOff(t, h.today);
  const did = () => {
    // The row below slides up under the thumb as this one closes: a second tap there is not meant for it.
    if (going || performance.now() - lastDone < 800) return;
    lastDone = performance.now();
    go(true);
    noteUse("todo");
    window.setTimeout(() => finish(t), 460);
  };
  return (
    <li className={`td1 ${going ? "done" : ""}`} style={css({ "--c": colorOf(t.a) })}>
      <div onPointerDown={(e) => swipe(e, { right: did, left: tomorrow })}>
        <button type="button" className="ck1" aria-label={`Done: ${n}`} onClick={did}>
          <i>
            <Icon n="check" />
          </i>
        </button>
        <button type="button" className="wd1" aria-expanded={full} onClick={() => show(!full)}>
          <b>
            <Private>{n}</Private>
          </b>
          {s && <small>{s}</small>}
        </button>
        {full && (
          <div className="fu1">
            {t.t !== n && (
              <p>
                <Private>{t.t}</Private>
              </p>
            )}
            <button type="button" onClick={tomorrow}>
              Tomorrow
            </button>
            <button type="button" onClick={() => open("todos", { todo: t.id })}>
              Change it
            </button>
          </div>
        )}
      </div>
    </li>
  );
}

/** Mail and decisions waiting on him, a line each; nothing when there are none. */
function Needs() {
  const needs = useNeeds();
  if (!needs.length) return null;
  return (
    <div className="nds">
      {needs.map((x) => (
        <Go key={x.t} to={x.to} cls="nd1">
          <span style={css({ "--c": x.c })}>
            <Icon n={x.i} />
          </span>
          <b>{`${x.n} ${x.t.toLowerCase()}`}</b>
          <small>
            <Private>{titleOf(x.s)}</Private>
          </small>
        </Go>
      ))}
    </div>
  );
}

export function PhoneWater({ cls, w }: { cls: string; w: Habit }) {
  const h = useHome();
  const v = logged(h.items, w, h.today), n = Math.min(12, Math.max(2, Math.round(w.m)));
  return (
    <Card k="wat" cls={`${cls} pwat`} a="#7fa8e8">
      <h2>Water</h2>
      <div className="wbr" role="img" aria-label={`${v} of ${w.m} today`}>
        {Array.from({ length: n }, (_, i) => (
          <i key={i} className={i < (v / w.m) * n ? "on" : ""} />
        ))}
      </div>
      <span className="num">{`${v} of ${w.m}`}</span>
      <button type="button" className="pls" aria-label="One more water" onClick={() => logHabit(w, h.today, v + 1)}>
        <Icon n="plus" />
      </button>
    </Card>
  );
}
