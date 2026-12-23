import type { CSSProperties } from "react";
import type { DeviceReading, PetHabit, PetMeal } from "@ceo/desk/homeDevices.ts";
import { amount, BOWL_WORD, clock, drinkSay, due, duration, nextOf, noPlanSay, ounces, shapeSay, statusWord, trayBowls } from "@ceo/desk/petDay.ts";
import "./petday.css";

/**
 * The Petlibro day on the Haven's Pets cards (#685): what the Petlibro app shows for each device, read only. The
 * fountain's intake, visits and average visit, and when the filter and the clean are due (overdue in ember); the wet
 * feeder's visits, eating time and today's bowls; the dry feeder's amount today, its feeds and today's schedule with
 * the next meal. A number Petlibro didn't send is left out, never shown as zero.
 */

function Stat({ v, unit, k }: { v: string | number; unit?: string; k: string }) {
  return (
    <div className="pd-stat">
      <b>
        {v}
        {unit && <small>{unit}</small>}
      </b>
      <span>{k}</span>
    </div>
  );
}

function Stats({ items }: { items: ({ v: string | number; unit?: string; k: string } | null)[] }) {
  const shown = items.filter((x): x is { v: string | number; unit?: string; k: string } => x !== null);
  if (!shown.length) return null;
  return (
    <div className="pd-stats">
      {shown.map((s) => (
        <Stat key={s.k} {...s} />
      ))}
    </div>
  );
}

const has = (n: number | undefined): n is number => typeof n === "number";

const WEEKDAY = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short" });
/**
 * His week at the fountain (#1369): a glass a day, filled to what he drank, with a line at what a day usually comes to.
 * Today's is still filling. A day that wasn't read is an empty outline, not a zero.
 */
export function DrinkWeek({ d, habit }: { d: DeviceReading; habit: PetHabit }) {
  const last = habit.week.length - 1;
  const days = habit.week.map((x, i) => ({ ...x, ml: i === last && has(d.drankMl) ? Math.max(d.drankMl, x.ml ?? 0) : x.ml }));
  const top = Math.max(...days.map((x) => x.ml ?? 0), habit.full ?? 0) * 1.12;
  if (days.filter((x) => x.ml !== null).length < 2 || top <= 0) return null;
  const say = drinkSay(d.drankMl, habit.usual), known = days.filter((x) => x.ml !== null);
  return (
    <section className="pd-week" aria-label="His week of drinking">
      <p className="pd-k">
        This week
        {say && <span className={`pd-next${say.low ? " is-low" : ""}`}>{say.text}</span>}
      </p>
      <ol style={habit.full ? ({ "--usual": habit.full / top } as CSSProperties) : undefined} data-usual={habit.full ? "" : undefined}>
        {days.map((x, i) => {
          const name = i === last ? "Today" : WEEKDAY.format(new Date(`${x.day}T12:00:00Z`));
          return (
            <li key={x.day} data-none={x.ml === null || undefined} data-today={i === last || undefined} aria-label={x.ml === null ? `${name}: not read` : `${name}: ${ounces(x.ml)} ounces`}>
              <span className="pd-glass">
                <i style={{ height: `${((x.ml ?? 0) / top) * 100}%`, animationDelay: `${i * 70}ms` }} />
              </span>
              <b aria-hidden="true">{x.ml === null ? "–" : ounces(x.ml)}</b>
              <small aria-hidden="true">{name}</small>
            </li>
          );
        })}
      </ol>
      <p className="pd-none">{habit.full ? `Ounces a day. The line is his usual, ${ounces(habit.full)}.` : `Ounces a day. His usual shows after five days, ${known.length} so far.`}</p>
    </section>
  );
}

export function FountainDay({ d, habit = null }: { d: DeviceReading; habit?: PetHabit | null }) {
  const dues = [has(d.filterDays) ? { k: "Filter", ...due(d.filterDays) } : null, has(d.cleanDays) ? { k: "Cleaning", ...due(d.cleanDays) } : null].filter((x) => x !== null);
  return (
    <>
      <Stats
        items={[
          has(d.drankMl) ? { v: ounces(d.drankMl), unit: "oz", k: "drunk today" } : null,
          has(d.visits) ? { v: d.visits, k: d.visits === 1 ? "visit" : "visits" } : null,
          has(d.avgSec) ? { v: duration(d.avgSec), k: "avg visit" } : null,
        ]}
      />
      {habit && <DrinkWeek d={d} habit={habit} />}
      {dues.length > 0 && (
        <ul className="pd-due">
          {dues.map((x) => (
            <li key={x.k} className={x.over ? "is-over" : undefined}>
              <span>{x.k}</span>
              <b>{x.text}</b>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Meals({ meals, wet, unit }: { meals: PetMeal[]; wet: boolean; unit?: DeviceReading["feedUnit"] }) {
  return (
    <ol className="pd-meals">
      {meals.map((m, i) => {
        const word = statusWord(m.status, wet);
        return (
          <li key={`${m.time}-${i}`} className={`pd-meal${m.status ? ` is-${m.status}` : ""}${m.on === false ? " is-off" : ""}`}>
            {wet && <span className="pd-bowl" aria-label={m.plate ? `Bowl ${m.plate}` : "Bowl"}>{m.plate ?? "·"}</span>}
            <span className="pd-when">
              {clock(m.time)}
              {m.end && <> – {clock(m.end)}</>}
            </span>
            {!wet && m.portions !== undefined && <span className="pd-amt">{amount(m.portions, unit)}</span>}
            {!wet && m.on !== undefined && <span className={`pd-sw${m.on ? " is-on" : ""}`}>{m.on ? "On" : "Off"}</span>}
            {word && <em>{word}</em>}
          </li>
        );
      })}
    </ol>
  );
}

export function WetDay({ d }: { d: DeviceReading }) {
  return (
    <>
      <Stats
        items={[has(d.visits) ? { v: d.visits, k: d.visits === 1 ? "visit today" : "visits today" } : null, has(d.visitSec) ? { v: duration(d.visitSec), k: "eating time" } : null]}
      />
      <WetTray d={d} />
    </>
  );
}

/**
 * The tray's three bowls, always: which one is in front (realInfo.platePosition) and each bowl's meal from the plan
 * (served, open now, next or later, with its window and name). Without a plan it says so plainly, and the plan read's
 * shape (counts and key names, never a value) sits folded underneath for the signed-in Desk.
 */
export function WetTray({ d }: { d: DeviceReading }) {
  const bowls = trayBowls(d);
  const meals = d.meals ?? [];
  const loose = meals.filter((m) => !m.plate);
  return (
    <>
      <p className="pd-k">
        Today's bowls
        <span className="pd-next">{d.plate ? `bowl ${d.plate} in front` : "bowl in front unknown"}</span>
      </p>
      <ol className="pd-tray" aria-label="The wet feeder's three bowls">
        {bowls.map((b) => (
          <li key={b.n} className={`pd-tbowl is-${b.state}${b.front ? " is-front" : ""}`} aria-current={b.front ? "true" : undefined}>
            <span className="pd-bowl" aria-hidden="true">
              {b.n}
            </span>
            <b>{BOWL_WORD[b.state]}</b>
            {b.time && (
              <span className="pd-when">
                {clock(b.time)}
                {b.end && <> – {clock(b.end)}</>}
              </span>
            )}
            {b.label && <span className="pd-label">{b.label}</span>}
            {b.front && <em>In front</em>}
          </li>
        ))}
      </ol>
      {loose.length > 0 && <Meals meals={loose} wet />}
      {meals.length === 0 && <p className="pd-none">{noPlanSay(d)}</p>}
      {d.heads && <p className="pd-heads">{d.heads}</p>}
      {d.wetPlanShape && (
        <details className="pd-diag">
          <summary>Plan read</summary>
          <p>{shapeSay(d.wetPlanShape)}</p>
        </details>
      )}
    </>
  );
}

export function DryDay({ d }: { d: DeviceReading }) {
  const next = nextOf(d.plan);
  return (
    <>
      <Stats
        items={[
          has(d.fedPortions) ? { v: amount(d.fedPortions, d.feedUnit), k: "fed today" } : null,
          has(d.feeds) ? { v: d.feeds, k: d.feeds === 1 ? "feeding" : "feedings" } : null,
        ]}
      />
      {d.plan && d.plan.length > 0 && (
        <>
          <p className="pd-k">
            Today's schedule
            {next && (
              <span className="pd-next">
                next {clock(next.time)}
                {next.portions !== undefined && <> · {amount(next.portions, d.feedUnit)}</>}
              </span>
            )}
          </p>
          <Meals meals={d.plan} wet={false} unit={d.feedUnit} />
        </>
      )}
    </>
  );
}
