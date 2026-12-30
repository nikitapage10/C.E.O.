import { lazy, Suspense, useState } from "react";
import { Private } from "@ceo/engine/web/Private.tsx";
import { useDeskAuth } from "@ceo/engine/web/signin.ts";
import { useOutside } from "@ceo/engine/web/home/outside.ts";
import { useAround } from "@ceo/desk/home/around.ts";
import { navigateTo } from "../../../../apps/world/src/route.ts";
import { feeAt } from "../../../../api/_haven/packageShape.ts";
import { useTodos } from "@ceo/desk/todos/todos.ts";
import { useGoogleCalendar } from "../calendar.ts";
import { addLine, finish, noteUse, putOff, useHome } from "../data.ts";
import { pickUp } from "../drag.ts";
import type { Task } from "../model.ts";
import { dueWord, useNeeds } from "../panels.tsx";
import { onApple, wayTo } from "../plans.ts";
import { titleOf } from "../thread.ts";
import { clock, dayKey, daysTo, dayWord, fullDate, hourOf } from "../time.ts";
import { css } from "../parts.tsx";
import { open } from "../ui.ts";
import { headOf, shelfOf, span, wearOf } from "./day.ts";
import { pulse, Stage } from "./Stage.tsx";

/**
 * The top of Home on a computer (#1360; "Current", picked by Nikita 2026-12-30): his day as one stream of fine gold
 * light, tight where something is booked, and under it what he has to do. One thing leads, the rest are plain lines.
 * Nothing here is in a box.
 */

const KitchenNow = lazy(() => import("@ceo/desk/home/KitchenNow.tsx")), CarrierMark = lazy(() => import("@ceo/desk/home/CarrierMark.tsx"));

/** What the top already shows, so no panel under it says it again. */
export const ON_TOP: ReadonlySet<string> = new Set(["todo", "day", "need", "meal"]);
/** To-dos in the list beside the one that leads, so that the add box under them still shows on a laptop. */
const rows = () => (window.innerHeight < 960 ? 4 : 6);

export function Current() {
  return (
    <div className="hm-cur">
      <Stage>
        <Head />
        <Around />
      </Stage>
      <Todos />
    </div>
  );
}

/** The date, the sky, and the one thing to know. */
export function Head() {
  const h = useHome(), { sky } = useOutside();
  // Until the calendar has answered, nobody can say the day is free.
  const reading = useGoogleCalendar((g) => g.state) === "idle" && useDeskAuth.getState().auth.status === "in" && !h.cal.day(h.today).length;
  const lead = reading ? { big: "One moment", small: "Reading your calendar", way: "" } : headOf(h), wear = sky ? wearOf(sky) : "";
  return (
    <section className="hm-head" data-keep="" aria-label="Now">
      <p className="hm-date">
        {fullDate(h.today)}
        {sky && <span>{`${sky.temp != null ? `${Math.round(sky.temp)}°, ` : ""}${sky.words.toLowerCase()}${wear ? `, ${wear}` : ""}`}</span>}
      </p>
      <h1>
        <Private>{lead.big}</Private>
      </h1>
      <p className="hm-then">
        <Private>{lead.small}</Private>
        {lead.way && (
          <a href={wayTo(lead.way, onApple())} target="_blank" rel="noreferrer" aria-label={`Directions to ${lead.way}`}>
            Directions
          </a>
        )}
      </p>
    </section>
  );
}

/** What waits elsewhere, a line each: a parcel, the kitchen, someone's answer. */
function Around() {
  const signedIn = useDeskAuth((s) => s.auth.status) === "in", needs = useNeeds();
  return (
    <aside className="hm-arnd" data-keep="">
      <Parcel />
      <button type="button" className="hm-bit" aria-label="Kitchen" onClick={() => navigateTo("/haven/kitchen")}>
        <b>Kitchen</b>
        <span>
          <Suspense fallback={null}>{signedIn && <KitchenNow />}</Suspense>
        </span>
      </button>
      {needs.map((x) => (
        <button key={x.t} type="button" className="hm-bit" onClick={() => navigateTo(x.to)}>
          <b>{x.t === "To answer" ? (x.n === 1 ? "One message to answer" : `${x.n} messages to answer`) : x.n > 1 ? `${x.n} decisions` : "A decision"}</b>
          <span>
            <Private>{titleOf(x.s, 34)}</Private>
          </span>
        </button>
      ))}
    </aside>
  );
}

function Parcel() {
  const h = useHome(), packages = useAround((s) => s.packages);
  const waiting = (packages?.packages ?? []).filter((p) => !p.cleared).sort((a, b) => feeAt(a) - feeAt(b)), first = waiting[0], next = packages?.onWay[0];
  if (!first && !next) return null;
  const word = (d: string) => dayWord(d, h.today).replace(/^(Today|Tomorrow)$/, (w) => w.toLowerCase());
  const until = first ? feeAt(first) : 0;
  return (
    <button type="button" className="hm-bit" aria-label="Packages" onClick={() => navigateTo("/haven/packages")}>
      {first && (
        <i>
          <Suspense fallback={null}>
            <CarrierMark name={first.carrier} />
          </Suspense>
        </i>
      )}
      <b>{first ? (waiting.length > 1 ? `${waiting.length} packages downstairs` : first.spot?.kind === "box" ? `In locker ${first.spot.box}` : "A package downstairs") : "On the way"}</b>
      <span>
        {first ? (
          `${waiting.length > 1 && first.spot?.kind === "box" ? `Locker ${first.spot.box}. ` : ""}${until <= h.now ? "A fee is running" : daysTo(h.today, dayKey(until)) < 7 ? `Free until ${word(dayKey(until))}` : ""}`
        ) : (
          <Private>{`${next!.shop}${next!.what ? `, ${titleOf(next!.what, 24).toLowerCase()}` : ""}${next!.stage === "out" ? ", out for delivery" : next!.due ? `, ${word(next!.due)}` : ""}`}</Private>
        )}
      </span>
    </button>
  );
}

function Todos() {
  const h = useHome(), reading = useTodos((s) => s.status) === "idle";
  const { on: shown, more } = shelfOf(h.tasks, rows() + 1), [lead, ...rest] = shown;
  const [going, setGoing] = useState<string | null>(null);
  const did = (t: Task) => {
    if (going) return;
    setGoing(t.id);
    noteUse("todo");
    pulse();
    window.setTimeout(() => {
      finish(t);
      setGoing(null);
    }, 420);
  };
  const under = (t: Task) => (t.due ? (t.due < h.now ? (dayKey(t.due) === h.today ? `Late, was due ${clock(hourOf(t.due))}` : `Late, was due ${dueWord(t, h.today)}`) : `Due ${dueWord(t, h.today)}`) : t.w === "eve" ? "Tonight" : t.w === "week" ? "This week" : h.items[`task:${t.id}`]?.v?.m ? (t.m < 60 ? `${t.m} minutes` : span(t.m / 60)) : "");
  const soon = (t: Task) => !!t.due && dayKey(t.due) <= h.today;
  const see = (t: Task) => open("todos", { todo: t.id, todoView: "list", todoFilter: "" });
  const carry = (t: Task) => (e: React.PointerEvent<HTMLElement>) => pickUp(e, e.currentTarget, { over: ".hm-cs", drop: (el, at) => el?.dispatchEvent(new CustomEvent("hm-place", { detail: { t, x: at.x } })) });
  return (
    <section className="hm-do" aria-label="To do">
      <div className={`hm-lead ${lead && going === lead.id ? "x" : ""}`}>
        {lead ? (
          <div key={lead.id} onPointerDown={carry(lead)}>
            <button type="button" className="hm-lw" title={lead.t} onClick={() => see(lead)}>
              <Private>{titleOf(lead.t, 86)}</Private>
            </button>
            {under(lead) && <p className={soon(lead) ? "soon" : ""}>{under(lead)}</p>}
            <div className="hm-acts">
              <button type="button" className="hm-done" aria-label={`Done: ${titleOf(lead.t)}`} onClick={() => did(lead)}>
                Done
              </button>
              <button type="button" className="hm-put" onClick={() => putOff(lead, h.today)}>
                Tomorrow
              </button>
            </div>
          </div>
        ) : (
          <>
            <p className="hm-lw">{reading ? "One moment" : h.done.length ? "All done for today" : "Nothing waiting on you"}</p>
            {h.done.length > 0 && <p>{h.done.length === 1 ? "One thing finished" : `${h.done.length} things finished`}</p>}
          </>
        )}
      </div>
      <div className="hm-rows">
        <ul>
          {rest.map((t, i) => (
            <li key={t.id} style={css({ "--i": i })} className={going === t.id ? "x" : ""} onPointerDown={carry(t)}>
              <button type="button" className="hm-tick" aria-label={`Done: ${titleOf(t.t)}`} onClick={() => did(t)}>
                <i />
              </button>
              <button type="button" className="hm-tw" title={t.t} onClick={() => see(t)}>
                <Private>{titleOf(t.t, 92)}</Private>
              </button>
              {under(t) && <small className={soon(t) ? "soon" : ""}>{under(t)}</small>}
            </li>
          ))}
        </ul>
        <button type="button" className="hm-more" onClick={() => open("todos")}>
          {more ? `${more} more to do` : "All to-dos"}
        </button>
        <Say />
      </div>
    </section>
  );
}

function Say() {
  const h = useHome(), [v, set] = useState("");
  return (
    <form
      className="hm-say"
      onSubmit={(e) => {
        e.preventDefault();
        if (!v.trim()) return;
        addLine(h, v.trim(), { events: true });
        pulse();
        set("");
      }}
    >
      <input value={v} maxLength={200} aria-label="Add anything" placeholder="Add anything, like lunch with Sam Friday at 1" onChange={(e) => set(e.target.value)} />
      {v.trim() && <button type="submit">Add</button>}
    </form>
  );
}
