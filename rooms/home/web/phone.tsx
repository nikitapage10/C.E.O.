import { googleNote, useGoogleCalendar, type Ev } from "./calendar.ts";
import { logHabit, place, useHome } from "./data.ts";
import { Icon } from "./icons.tsx";
import { colorOf, logged, type Habit, type Task } from "./model.ts";
import { Card, css, Go, Head } from "./parts.tsx";
import { addDays, clock, dateOf, DAYS, DAYS_LONG, dayWord, weekday } from "./time.ts";
import { open, pathOf } from "./ui.ts";

/**
 * Home's panels as a phone draws them (#1360). A phone has a thumb's width and a moment's look, so the tall grids of a
 * computer become short lists: the week in one row, what comes next under it, and water as one line.
 */

export function PhoneDay({ cls, start, offers }: { cls: string; start: string; offers: ReadonlyArray<{ t: Task; a: number }> }) {
  const h = useHome();
  const google = googleNote(useGoogleCalendar((s) => s.state));
  const live = start === h.today;
  const coming = h.cal.day(start).filter((e) => !live || e.b > h.hour);
  // Nothing left today: the next day with something on it, this week.
  const later = coming.length ? null : (Array.from({ length: 6 }, (_, i) => h.cal.day(addDays(start, i + 1))[0]).find(Boolean) ?? null);
  const row = (e: Ev, day?: string) => (
    <button key={e.id} type="button" className={`ag ${live && !day && e.a <= h.hour ? "on" : ""}`} style={css({ "--c": colorOf(e.c) })} onClick={() => open("calendar", { calView: "day", calDay: e.d, event: e.id })}>
      <em>{day ?? clock(e.a)}</em>
      <b>{e.n}</b>
      <span>{day ? clock(e.a) : live && e.a <= h.hour ? `until ${clock(e.b)}` : ""}</span>
    </button>
  );
  const offer = offers[0];
  const plan = offer && (
    <button key="offer" type="button" className="ag of" style={css({ "--c": colorOf(offer.t.a) })} onClick={() => place(offer.t, start, offer.a)}>
      <em>{clock(offer.a)}</em>
      <b>{offer.t.t}</b>
      <span>
        <Icon n="plus" />
        Plan it
      </span>
    </button>
  );
  const before = offer ? coming.slice(0, 3).filter((e) => e.a <= offer.a).length : 0;
  return (
    <Card k="day" cls={`${cls} pday`}>
      <Head t={live ? "Today" : DAYS_LONG[weekday(start)]}>
        <Go to={pathOf("calendar")}>Calendar</Go>
      </Head>
      <div className="wks">
        {Array.from({ length: 7 }, (_, i) => {
          const d = addDays(start, i), n = h.cal.day(d).length + h.cal.bars(d).length;
          return (
            <button key={d} type="button" className={d === h.today ? "t" : ""} aria-label={`${DAYS_LONG[weekday(d)]} ${dateOf(d).getDate()}, ${n || "nothing"} planned`} onClick={() => open("calendar", { calView: "day", calDay: d })}>
              <span>{DAYS[weekday(d)]}</span>
              <b>{dateOf(d).getDate()}</b>
              <i>
                {Array.from({ length: Math.min(3, n) }, (_, k) => (
                  <u key={k} />
                ))}
              </i>
            </button>
          );
        })}
      </div>
      {coming.slice(0, before).map((e) => row(e))}
      {plan}
      {coming.slice(before, 3).map((e) => row(e))}
      {later && row(later, dayWord(later.d, h.today))}
      {!coming.length && !later && <p className="mu">{google ?? "Nothing booked this week."}</p>}
    </Card>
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
