import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type { MealsFile } from "../meals.ts";
import { portionsOf } from "../meals.ts";
import { servedOf } from "./book.ts";
import { lines, low } from "./cooking.js";
import { Plate, useStone } from "./Plate.tsx";
import type { Look } from "./Table.tsx";
import { clockWords, useTimers } from "./timers.ts";
import { useWakeLock } from "./useWakeLock.ts";
import { AWAY, eaters, houseOf, plateOf, roomFor, startAt } from "./week.ts";

/** The tablet on the counter, at rest: the time, tonight's dish, and what to do about tomorrow. A tap starts cooking. */
export function Screen({ f, today, onOpen, onLeave }: { f: MealsFile; today: number; onOpen: (l: Look, from?: DOMRect) => void; onLeave: () => void }) {
  const stone = useStone();
  const [now, setNow] = useState(() => new Date());
  const timers = useTimers();
  useWakeLock();
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 5000);
    return () => window.clearInterval(t);
  }, []);
  const slots = f.week?.slots ?? [];
  const s = slots[today];
  const p = s ? plateOf(f, s, "dinner") : null;
  const next = slots[today + 1];
  const q = next ? plateOf(f, next, "dinner") : null;
  const house = useMemo(() => houseOf(f), [f]);
  const needs = (slot: typeof s) => {
    const v = slot ? servedOf(f, slot, "dinner") : null;
    return v ? lines(v.recipe, v.plan).filter((l) => !l.out) : [];
  };
  const buy = p?.kind === "dish" ? needs(s).filter((l) => house.level(l.now) === 0) : [];
  const thaw = q?.kind === "dish" ? needs(next).find((l) => roomFor(l.now) === "Freezer" && house.level(l.now) > 0) : undefined;
  const extra = s && (portionsOf(f.week!)[today] ?? 1) > eaters(s);
  const open = (e: { currentTarget: HTMLElement }) => onOpen({ i: today, course: "dinner", ...(e.currentTarget.closest(".go") && { cook: true as const }) }, e.currentTarget.closest(".idle")?.querySelector(".pl")?.getBoundingClientRect());
  return createPortal(
    <div data-room="haven" className="kt kt-over kt-screen" style={{ ["--stone" as string]: stone }}>
      <div className="idle">
        {p?.kind === "dish" ? (
          <button type="button" className="big" aria-label={`Open ${p.name}`} onClick={open}>
            <Plate meal={p.meal} big />
          </button>
        ) : (
          <span className="none">{p?.kind === "away" ? AWAY[p.why] : "Nothing planned"}</span>
        )}
        <div className="told">
          <div>
            <p className="clock">{now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }).replace(/ ?[AP]M/i, "")}</p>
            {timers.map((t) => (
              <p key={t.id} className="due">
                {t.rung ? `${t.what} is ready` : `${t.what}, ${clockWords(t.end - Date.now())}`}
              </p>
            ))}
          </div>
          <div>
            <h2>{p?.kind === "dish" ? p.name : p?.kind === "away" ? AWAY[p.why] : "Nothing tonight"}</h2>
            <p>{p?.kind === "dish" ? `Start at ${startAt(p.meal.minutes)} to eat at 7${extra ? ", with tomorrow's lunch" : ""}` : p?.kind === "away" ? "Nothing to cook" : "Put a dish on today from the week"}</p>
          </div>
          <ul>
            {p?.kind === "dish" ? (
              <li>
                <span>{buy.length ? "Still to buy" : "Everything's in the house"}</span>
                <span>{buy.length > 4 ? `${buy.length} things` : buy.map((l) => low(l.now)).join(", ")}</span>
              </li>
            ) : null}
            <li>
              <span>Tomorrow</span>
              <span>{q?.kind === "dish" ? q.name : q?.kind === "away" ? AWAY[q.why] : "Nothing yet"}</span>
            </li>
            {thaw ? (
              <li>
                <span>Thaw tonight</span>
                <span>{low(thaw.now)}</span>
              </li>
            ) : null}
          </ul>
          <div className="go">
            <button type="button" className="line" onClick={onLeave}>
              The week
            </button>
            {p?.kind === "dish" ? (
              <button type="button" className="gold" onClick={open}>
                Start cooking
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
