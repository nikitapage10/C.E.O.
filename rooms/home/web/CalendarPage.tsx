import { useEffect, useMemo, useState, type MouseEvent, type ReactNode } from "react";
import { useRoomShown } from "@ceo/engine/web/roomReady.ts";
import { freeOf, googleNote, lanesOf, ownOf, useGoogleCalendar, type Bar, type Cat, type Ev } from "./calendar.ts";
import { addEvent, addPlan, changePlan, draftOf, isPlaced, moveEvent, ownEvent, place, taskLength, useHome } from "./data.ts";
import { across, draw, halfAt, hourAt, pickUp, stretch } from "./drag.ts";
import { openCard, REPEAT_WORDS } from "./EventCard.tsx";
import { canChange, findGoogle, googleOf, readFound, spanOf } from "./google.ts";
import { Icon } from "./icons.tsx";
import { AREAS, AREA_IDS, colorOf, sortTasks, type Task } from "./model.ts";
import { readLine } from "./nl.ts";
import { MiniMonth } from "./panels.tsx";
import { AddLine, Card, Chp, css, GoBtn, Seg, Stp, Title } from "./parts.tsx";
import { titleOf } from "./thread.ts";
import { addDays, clock, clockAp, dateOf, dayKey, DAYS, DAYS_LONG, daysTo, dayWord, fullDate, hourOf, lengthWord, momentOf, mondayOf, MONTHS, shortDate, weekday } from "./time.ts";
import { open, pick, say, useUi, type CalView, type Draft } from "./ui.ts";

/**
 * The calendar: a day, three, a week, a month, a year or a list; filtered, searched, and dragged around. What he adds
 * and changes goes to his Google Calendar (google.ts); the times he gave to-dos stay on the Desk.
 */

const KINDS: ReadonlyArray<readonly [Cat, string]> = [["busy", "Busy"], ...AREA_IDS.map((a) => [a, a === "out" ? "Trips" : AREAS[a].n] as const)];
const VIEWS: ReadonlyArray<readonly [CalView, string]> = [["day", "Day"], ["three", "3 days"], ["week", "Week"], ["month", "Month"], ["year", "Year"], ["list", "List"]];

/** What a typed line was read as, in small chips. */
export function ReadChips({ v, dated }: { v: string; dated?: boolean }) {
  const { today } = useHome();
  const l = readLine(v, today);
  return (
    <>
      <span style={css({ "--c": colorOf(l.c) })}>
        <i />
        {AREAS[l.c].n}
      </span>
      {(l.d || dated) && <span>{`${dayWord(l.d ?? today, today)}${l.to ? ` to ${shortDate(l.to)}` : ""}`}</span>}
      {l.all && <span>All day</span>}
      {!l.all && l.a !== null && <span>{clockAp(l.a)}</span>}
      {!l.all && l.len !== null && <span>{lengthWord(l.len)}</span>}
      {l.rep && <span>{REPEAT_WORDS.find((r) => r[0] === l.rep)![1]}</span>}
      {dated && l.where && <span>{l.where}</span>}
      {l.p && <span>{`Priority ${l.p}`}</span>}
    </>
  );
}

export function CalendarPage() {
  const h = useHome();
  const google = useGoogleCalendar((s) => s.state);
  const far = useGoogleCalendar((s) => s.far);
  const { calView, calDay, event, draft } = useUi();
  const shown = useRoomShown();
  const [off, setOff] = useState<ReadonlySet<Cat>>(new Set());
  const [q, setQ] = useState(""), [free, setFree] = useState(false), [holding, setHolding] = useState<string | null>(null);
  const phone = !!h.desk && window.innerWidth < 760;
  const v: CalView = phone && calView === "week" ? "three" : calView;
  const at = calDay ?? h.today;

  const cal = useMemo(() => {
    const ok = (x: { c: Cat }) => !off.has(x.c);
    return { day: (d: string) => h.cal.day(d).filter(ok), bars: (d: string) => h.cal.bars(d).filter(ok) };
  }, [h.cal, off]);
  const [weeks, setWeeks] = useState(3);
  const words = q.trim();

  const days = v === "day" ? [at] : v === "three" ? [0, 1, 2].map((i) => addDays(at, i)) : DAYS.map((_, i) => addDays(mondayOf(at), i));
  const go = (n: number) => {
    if (!n) return pick({ calDay: null });
    if (v === "month" || v === "year") {
      const d = dateOf(at);
      return pick({ calDay: `${new Date(d.getFullYear() + (v === "year" ? n : 0), d.getMonth() + (v === "month" ? n : 0), 1, 12).toLocaleDateString("en-CA")}` });
    }
    pick({ calDay: addDays(at, n * (v === "day" ? 1 : v === "three" ? 3 : 7)) });
  };
  const month = `${MONTHS[dateOf(at).getMonth()]} ${dateOf(at).getFullYear()}`;
  const title = v === "month" ? month : v === "year" ? String(dateOf(at).getFullYear()) : v === "list" ? "Coming up" : v === "day" ? (phone ? `${DAYS[weekday(at)]}, ${shortDate(at)}` : fullDate(at)) : `${shortDate(days[0]!)} to ${shortDate(days.at(-1)!)}`;

  // Whatever he turns to is fetched: Google's days around now are there already.
  const first = v === "year" ? `${at.slice(0, 4)}-01-01` : v === "month" ? mondayOf(`${at.slice(0, 8)}01`) : v === "list" ? at : days[0]!;
  const last = v === "year" ? `${at.slice(0, 4)}-12-31` : v === "month" ? addDays(first, 41) : v === "list" ? addDays(at, weeks * 7 - 1) : days.at(-1)!;
  useEffect(() => useGoogleCalendar.getState().reach(first, last), [first, last, google]);
  useEffect(() => () => useGoogleCalendar.getState().leave(), []);
  useEffect(() => {
    if (!shown) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector("dialog[open]")) return;
      if (e.key === "Escape") return pick({ event: null, draft: null });
      if (e.target instanceof Element && e.target.closest("input, textarea, select, [contenteditable]")) return;
      const n = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : e.key === "t" ? 0 : null;
      if (n === null) return;
      e.preventDefault();
      go(n);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const make = (d: string, a: number, b = Math.min(24, a + 1)) => pick({ event: null, draft: draftOf({ s: momentOf(d, a), f: momentOf(d, b) }) });
  const typed = (x: string) => {
    const l = readLine(x, h.today), d = l.d ?? (v === "day" ? at : h.today);
    if (!l.n) return;
    const more = { n: l.n, ...(x.includes("#") && { c: l.c }), ...(l.where && { where: l.where }), ...(l.rep && { repeat: l.rep }) };
    if (!days.includes(d) || v === "month" || v === "year" || v === "list") pick({ calDay: d });
    if (l.all && canChange()) return pick({ draft: null, event: addPlan({ ...more, s: d, f: l.to ?? d }) });
    const len = l.len ?? 1, a = l.a ?? freeOf(h.cal.day(d), d === h.today ? h.hour + 0.25 : 9, len)[0]?.[0] ?? 18, s = momentOf(d, a);
    // No time said: he sees the one it would get before it goes anywhere.
    if (l.a === null) return pick({ event: null, draft: draftOf({ ...more, s, f: s + len * 3_600_000 }) });
    pick({ draft: null, event: addPlan({ ...more, s, f: s + len * 3_600_000 }) });
  };

  const waiting = sortTasks(h.tasks.filter((t) => !isPlaced(h, t.id)));
  const put = (t: Task, d: string, a: number) => {
    setHolding(null);
    place(t, d, a);
  };
  const fitAll = () => {
    // One after another, each around the ones before it.
    const taken = new Map<string, Ev[]>();
    let n = 0;
    for (const t of waiting) {
      const len = taskLength(t);
      for (let i = 0; i < 8; i++) {
        const d = addDays(h.today, i), evs = [...h.cal.day(d), ...(taken.get(d) ?? [])];
        const f = freeOf(evs, i ? 9 : h.hour + 0.25, len + 0.25)[0];
        if (!f) continue;
        taken.set(d, [...(taken.get(d) ?? []), { id: t.id, d, a: f[0], b: f[0] + len + 0.25, n: t.t, c: t.a }]);
        addEvent({ n: t.t, c: t.a, d, a: f[0], b: f[0] + len, todo: t.id, skip: [] });
        n++;
        break;
      }
    }
    say(n ? `${n} placed` : "No room this week");
  };
  const card = openCard(draft, event, (id) => findEvent(h, id));
  const show = (d: string) => pick({ calView: "day", calDay: d });

  const find = (
    <label className="fnd">
      <Icon n="find" />
      <input value={q} placeholder="Search" aria-label="Search the calendar" onChange={(e) => setQ(e.target.value)} />
    </label>
  );

  return (
    <div className="pg">
      <Title t={title}>
        {!phone && find}
        <Stp less={() => go(-1)} more={() => go(1)} names={["Back", "Forward"]} icons={["left", "right"]}>
          <button type="button" className="td0" onClick={() => go(0)}>
            Today
          </button>
        </Stp>
        <Seg label="View" v={v} opts={phone ? VIEWS.filter((x) => x[0] !== "week") : VIEWS} on={(x) => pick({ calView: x })} />
      </Title>
      <div className="flt s12">
        {phone && find}
        <div className="fls">
          {KINDS.map(([k, n]) => (
            <Chp
              key={k}
              c={colorOf(k)}
              on={!off.has(k)}
              act={() => {
                const next = new Set(off);
                if (!next.delete(k)) next.add(k);
                setOff(next);
              }}
            >
              {n}
            </Chp>
          ))}
        </div>
        <div className="fls">
          <Chp act={() => setOff(new Set())}>Everything</Chp>
          <Chp act={() => setOff(new Set(["busy", "work"]))}>Without work</Chp>
          <Chp act={() => setOff(new Set(KINDS.map((k) => k[0]).filter((k) => k !== "people" && k !== "out")))}>People and trips</Chp>
        </div>
      </div>
      <Card k="wk" cls={`s9 calc v-${v}`}>
        <AddLine
          hint={phone ? "Lunch with Alex Friday 1pm" : "Add anything, like: Lunch with Alex Friday 1pm"}
          label="Add an event"
          read={(x) => <ReadChips v={x} dated />}
          on={typed}
        />
        {googleNote(google) && <p className="mu gnote">{googleNote(google)}</p>}
        {google === "live" && far === "failed" && (
          <p className="mu gnote">
            Google didn’t answer for these days.{" "}
            <button type="button" className="go" onClick={() => useGoogleCalendar.getState().reach(first, last)}>
              Try again
            </button>
          </p>
        )}
        {words.length > 1 ? (
          <Found
            words={words}
            off={off}
            on={(e) => {
              setQ("");
              pick({ calView: v === "month" || v === "year" || v === "list" ? "day" : v, calDay: e.d, event: e.id, draft: null });
            }}
          />
        ) : v === "month" ? (
          <Month cal={cal} at={at} on={show} />
        ) : v === "year" ? (
          <Year cal={cal} at={at} />
        ) : v === "list" ? (
          <Agenda cal={cal} from={at} weeks={weeks} more={() => setWeeks(weeks + 4)} />
        ) : (
          <Grid cal={cal} days={days} wide={days.length === 1 || (days.length < 4 && !phone)} phone={phone} free={free || !!holding} draft={draft} onGo={go} onMake={make} onFree={(d, a) => {
            const t = waiting.find((x) => x.id === holding) ?? waiting[0];
            if (t) put(t, d, a);
          }} />
        )}
      </Card>
      {/* A phone shows the picked event over the days, at the thumb. */}
      {card && phone && <div className="evs">{card}</div>}
      <Card k="un" cls="s3 un2">
        {!phone && card}
        <div className="hd">
          <h2>To place</h2>
          {waiting.length > 0 && (
            <GoBtn icon="wand" on={fitAll}>
              Fit all in
            </GoBtn>
          )}
        </div>
        <p className="mu">{waiting.length ? (phone ? "Tap one, then a free time." : free || holding ? "Drag one onto a day, or tap a free slot." : "Drag one onto a day.") : "Everything has a place."}</p>
        <div className="chs">
          {waiting.slice(0, 12).map((t) => (
            <button
              key={t.id}
              type="button"
              className={`hm-chip ${holding === t.id ? "on" : ""}`}
              title={t.t}
              style={css({ "--c": colorOf(t.a) })}
              onPointerDown={(e) =>
                pickUp(e, e.currentTarget, {
                  over: ".wk .d",
                  drop: (el, to) => el && put(t, el.dataset.d!, hourAt(el, to.top, taskLength(t))),
                })
              }
              onClick={(e) => {
                setHolding(holding === t.id ? null : t.id);
                // On a phone the days are above: up to them, where the free times now show.
                if (phone && holding !== t.id) e.currentTarget.closest(".pg")?.querySelector(".wh7")?.scrollIntoView({ behavior: "smooth", block: "start" });
              }}
            >
              <span>{titleOf(t.t)}</span>
              <em>{`${t.m} min`}</em>
            </button>
          ))}
        </div>
        <button type="button" className="bt q ffb" aria-pressed={free} onClick={() => setFree(!free)}>
          {free ? "Hide my free time" : "Show my free time"}
        </button>
        <MiniMonth day={at} on={show} />
      </Card>
    </div>
  );
}
/** One kept on the Desk, wherever it falls: a weekly one's id names the day. */
function findEvent(h: ReturnType<typeof useHome>, id: string): Ev | undefined {
  const [own, day] = id.slice(2).split("@"), d = day ?? ownEvent(own!)?.d;
  return d ? h.cal.day(d).find((x) => x.id === id) : undefined;
}

interface View {
  day: (d: string) => Ev[];
  bars: (d: string) => Bar[];
}

function Grid({ cal, days, wide, phone, free, draft, onGo, onMake, onFree }: { cal: View; days: string[]; wide: boolean; phone: boolean; free: boolean; draft: Draft | null; onGo: (n: number) => void; onMake: (d: string, a: number, b?: number) => void; onFree: (d: string, a: number) => void }) {
  const h = useHome();
  const picked = useUi((s) => s.event);
  const all = days.flatMap((d) => cal.day(d));
  // A phone starts an hour before now when nothing on these days is earlier, unless he is after free time.
  const from = phone && !free && days[0] === h.today ? Math.min(16, Math.floor(h.hour) - 1) : 8;
  const a = Math.min(Math.max(8, from), ...all.map((e) => Math.floor(e.a))), b = Math.max(22.5, ...all.map((e) => e.b));
  const p = (x: number) => ((x - a) / (b - a)) * 100, n = days.length;
  const block = (e: Ev, lane: [number, number]): ReactNode => (
    <button
      key={e.id}
      type="button"
      className={`ev ${e.c === "busy" ? "b" : ""} ${e.b - e.a < 0.7 ? "one" : ""} ${wide && e.b - e.a < 0.95 ? "sh" : ""} ${picked === e.id ? "sel" : ""} ${e.own ? "own" : ""}`}
      style={css({ "--c": colorOf(e.c), top: `${p(e.a)}%`, height: `calc(${((e.b - e.a) / (b - a)) * 100}% - 3px)`, ...(lane[1] > 1 && { left: `calc(${(lane[0] / lane[1]) * 100}% + 3px)`, right: `calc(${(1 - (lane[0] + 1) / lane[1]) * 100}% + 3px)` }) })}
      onPointerDown={(x) => {
        const g = e.g && !e.lock && !e.rest ? googleOf(e.g) : null;
        if (g) {
          return pickUp(x, x.currentTarget, {
            over: ".wk .d",
            touch: false,
            drop: (el, to) => {
              if (!el) return;
              const at = hourAt(el, to.top, Math.min(e.b - e.a, 1)), start = momentOf(el.dataset.d!, at), [s, f] = spanOf(g);
              if (start !== s) changePlan(g.id, { start, end: start + f - s }, `${titleOf(e.n)}, ${DAYS[weekday(el.dataset.d!)]} ${clock(at)}${e.series ? ", only this one" : ""}`);
            },
          });
        }
        if (!e.own || e.weekly) return;
        pickUp(x, x.currentTarget, {
          over: ".wk .d",
          touch: false,
          drop: (el, to) => {
            if (!el) return;
            const was = ownEvent(e.own!), start = hourAt(el, to.top, e.b - e.a);
            moveEvent(e.own!, { d: el.dataset.d!, a: start, b: start + e.b - e.a });
            say(`${titleOf(e.n)}, ${DAYS[weekday(el.dataset.d!)]} ${clock(start)}`, () => was && moveEvent(e.own!, was));
          },
        });
      }}
      onClick={() => pick({ draft: null, event: picked === e.id ? null : e.id })}
    >
      <b>{titleOf(e.n)}</b>
      {(wide || e.b - e.a >= 0.95) && <span>{wide ? `${clockAp(e.a)} to ${clockAp(e.b)}` : clock(e.a)}</span>}
      {!phone && ((e.own && !e.weekly) || (e.g && !e.lock && !e.rest && e.b < 24)) && (
        <i
          className="hm-foot"
          onPointerDown={(x) =>
            stretch(x, x.currentTarget.closest<HTMLElement>(".d")!, e.a, (end) => {
              const line = `${titleOf(e.n)}, until ${clock(end)}${e.series ? ", only this one" : ""}`;
              if (e.g) return changePlan(e.g, { start: momentOf(e.d, e.a), end: momentOf(e.d, end) }, line);
              const was = ownEvent(e.own!);
              moveEvent(e.own!, { b: end });
              say(line, () => was && moveEvent(e.own!, was));
            })
          }
        />
      )}
    </button>
  );
  const isNew = draft && typeof draft.s === "number" && typeof draft.f === "number" ? { d: dayKey(draft.s), a: hourOf(draft.s), b: Math.min(24, hourOf(draft.s) + (draft.f - draft.s) / 3_600_000) } : null;
  const blank = (x: MouseEvent<HTMLElement>, d: string) => {
    if (x.target !== x.currentTarget) return;
    // With something open, a tap beside it closes it; otherwise it starts a new one there.
    if (picked || draft) return pick({ event: null, draft: null });
    onMake(d, halfAt(x.currentTarget, x.clientY));
  };
  return (
    <div className="hm-span" onPointerDown={(e) => across(e, onGo)}>
      <div className="wh7" style={css({ "--n": n })}>
        <span />
        {days.map((d) => (
          <button key={d} type="button" className={d === h.today ? "now" : ""} onClick={() => pick({ calView: "day", calDay: d })}>
            {n > 3 ? DAYS[weekday(d)] : DAYS_LONG[weekday(d)]}
            <b>{dateOf(d).getDate()}</b>
            <u style={css({ "--l": Math.min(1, cal.day(d).reduce((s, e) => s + e.b - e.a, 0) / 7) })} />
          </button>
        ))}
      </div>
      <div className="ald" style={css({ "--n": n })}>
        <span />
        {days.map((d, i) => (
          <div key={d}>
            {cal.bars(d).map((x) => (
              <button key={x.id} type="button" title={x.n} aria-label={x.n} style={css({ "--c": colorOf(x.c) })} className={`${d > x.from && i ? "mid" : ""} ${picked === x.id ? "sel" : ""}`} onClick={() => (x.trip ? open("trips", { trip: x.trip }) : pick({ draft: null, event: picked === x.id ? null : x.id }))}>
                {d === x.from || !i ? x.n : " "}
              </button>
            ))}
          </div>
        ))}
      </div>
      <div className="wk" style={css({ "--n": n })}>
        {Array.from({ length: Math.ceil(b - a) }, (_, i) => a + i).map((x) => (
          <div key={x} className="hr" style={{ top: `${p(x)}%` }}>{`${((x + 11) % 12) + 1} ${x < 12 ? "AM" : "PM"}`}</div>
        ))}
        <span />
        {days.map((d) => {
          const evs = cal.day(d), lanes = lanesOf(evs);
          return (
            <div key={d} className={`d ${d === h.today ? "now" : ""} ${weekday(d) > 4 ? "we" : ""}`} data-d={d} data-a={a} data-b={b} onPointerDown={(x) => draw(x, (m, n) => onMake(d, m, n))} onClick={(x) => blank(x, d)}>
              {isNew?.d === d && <div className="hm-new" style={{ top: `${p(Math.max(a, isNew.a))}%`, height: `${((Math.min(b, isNew.b) - Math.max(a, isNew.a)) / (b - a)) * 100}%` }} />}
              {free &&
                d >= h.today &&
                freeOf(h.cal.day(d), d === h.today ? h.hour : Math.max(9, a)).map(([x, y]) => (
                  <button key={x} type="button" className="free" style={{ top: `${p(x)}%`, height: `calc(${((y - x) / (b - a)) * 100}% - 3px)` }} onClick={() => onFree(d, x)}>
                    {`${n > 3 ? "" : "Free, "}${clock(x)}`}
                    <em>{lengthWord(y - x)}</em>
                  </button>
                ))}
              {d === h.today && h.hour > a && h.hour < b && <div className="nw" style={{ top: `${p(h.hour)}%` }} />}
              {evs.map((e) => block(e, lanes.get(e.id) ?? [0, 1]))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Month({ cal, at, on }: { cal: View; at: string; on: (d: string) => void }) {
  const { today } = useHome();
  const first = `${at.slice(0, 8)}01`, from = mondayOf(first);
  const len = new Date(Number(at.slice(0, 4)), Number(at.slice(5, 7)), 0).getDate(), rows = Math.ceil((weekday(first) + len) / 7);
  return (
    <>
      <div className="mh">
        {DAYS.map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <div className="mo1" style={css({ "--r": rows })}>
        {Array.from({ length: rows * 7 }, (_, i) => {
          const d = addDays(from, i), evs = cal.day(d), bars = cal.bars(d);
          const show = evs.filter((e) => e.n !== "Busy"), room = bars.length ? 2 : 3, busy = evs.filter((e) => e.n === "Busy").reduce((s, e) => s + e.b - e.a, 0);
          return (
            <button key={d} type="button" className={`${d === today ? "now" : ""} ${d.slice(0, 7) === at.slice(0, 7) ? "" : "o"}`} aria-label={fullDate(d)} onClick={() => on(d)}>
              <b>{dateOf(d).getDate()}</b>
              {bars.slice(0, 2).map((x) => (
                <i key={x.id} className="bar" style={css({ "--c": colorOf(x.c) })}>
                  {d === x.from || weekday(d) === 0 ? x.n : " "}
                </i>
              ))}
              {show.slice(0, room).map((e) => (
                <i key={e.id} style={css({ "--c": colorOf(e.c) })}>
                  <em>{clock(e.a)}</em>
                  {titleOf(e.n)}
                </i>
              ))}
              {show.length + bars.length > room + Math.min(2, bars.length) && <s>{`${show.length + bars.length - Math.min(room, show.length) - Math.min(2, bars.length)} more`}</s>}
              {busy > 0 && <u style={css({ "--l": Math.min(1, busy / 4) })} />}
            </button>
          );
        })}
      </div>
    </>
  );
}

function Year({ cal, at }: { cal: View; at: string }) {
  const { today } = useHome();
  const y = at.slice(0, 4);
  return (
    <div className="yr1">
      {MONTHS.map((m, k) => {
        const first = `${y}-${String(k + 1).padStart(2, "0")}-01`;
        return (
          <button key={m} type="button" onClick={() => pick({ calView: "month", calDay: first })}>
            <b>{m}</b>
            <span>
              {Array.from({ length: weekday(first) }, (_, i) => (
                <i key={`n${i}`} className="n" />
              ))}
              {Array.from({ length: new Date(Number(y), k + 1, 0).getDate() }, (_, i) => {
                const d = addDays(first, i), bar = cal.bars(d)[0], hrs = cal.day(d).reduce((s, e) => s + e.b - e.a, 0);
                return <i key={d} className={d === today ? "now" : ""} style={css({ "--l": bar ? 1 : Math.min(0.8, hrs / 7), "--c": bar ? colorOf(bar.c) : "#e8c480" })} />;
              })}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function Agenda({ cal, from, weeks, more }: { cal: View; from: string; weeks: number; more: () => void }) {
  const { today } = useHome();
  const picked = useUi((s) => s.event);
  const days = Array.from({ length: weeks * 7 }, (_, i) => addDays(from, i)).filter((d) => cal.day(d).length || cal.bars(d).length);
  return (
    <>
      {!days.length && <p className="mu emp">{`Nothing in ${weeks} weeks from here.`}</p>}
      {days.map((d) => {
        let was: number | null = null;
        return (
          <div key={d} className="ag">
            <div className={d === today ? "now" : ""}>
              <b>{dateOf(d).getDate()}</b>
              <span>
                {daysTo(today, d) < 2 && daysTo(today, d) >= 0 ? dayWord(d, today) : DAYS_LONG[weekday(d)]}
                <br />
                {MONTHS[dateOf(d).getMonth()]!.slice(0, 3)}
              </span>
            </div>
            <div>
              {cal.bars(d).map((x) => (
                <button key={x.id} type="button" className={`agr ${picked === x.id ? "sel" : ""}`} style={css({ "--c": colorOf(x.c) })} onClick={() => (x.trip ? open("trips", { trip: x.trip }) : pick({ draft: null, event: picked === x.id ? null : x.id }))}>
                  <i />
                  <b>{x.n}</b>
                  <span>all day</span>
                </button>
              ))}
              {cal.day(d).map((e) => {
                const gap = was !== null && e.a - was >= 1.5 ? e.a - was : 0;
                was = Math.max(was ?? 0, e.b);
                return (
                  <div key={e.id}>
                    {gap > 0 && <div className="gap">{`${lengthWord(gap)} free`}</div>}
                    <button type="button" className={`agr ${picked === e.id ? "sel" : ""}`} style={css({ "--c": colorOf(e.c) })} onClick={() => pick({ draft: null, event: picked === e.id ? null : e.id })}>
                      <i />
                      <b>{titleOf(e.n)}</b>
                      <span>{`${e.a < 12 === e.b < 12 ? clock(e.a) : clockAp(e.a)} to ${clockAp(e.b)}`}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
      <button type="button" className="bt q agm" onClick={more}>
        Four more weeks
      </button>
    </>
  );
}

/** What has those words, a year back and a year ahead: what is still to come first. */
function Found({ words, off, on }: { words: string; off: ReadonlySet<Cat>; on: (e: { id: string; d: string }) => void }) {
  const h = useHome();
  const live = useGoogleCalendar((s) => s.state) === "live";
  const [got, setGot] = useState<{ words: string; hits: Hit[] | null } | null>(null);
  useEffect(() => {
    if (!live) return;
    const stop = new AbortController();
    const id = window.setTimeout(() => {
      void findGoogle(words, stop.signal).then((events) => {
        if (stop.signal.aborted) return;
        const read = events && readFound(events);
        setGot({ words, hits: read && [...read.evs.filter((e) => !e.rest), ...read.bars.map((b) => ({ ...b, d: b.from }))] });
      });
    }, 350);
    return () => {
      window.clearTimeout(id);
      stop.abort();
    };
  }, [words, live]);
  const low = words.toLowerCase();
  const desk = ownOf(h.items).filter((o) => o.n.toLowerCase().includes(low)).map((o): Hit => {
    // A weekly one is found at its next time.
    const d = o.weekly && o.d < h.today ? addDays(h.today, (weekday(o.d) - weekday(h.today) + 7) % 7) : o.d;
    return { id: o.weekly ? `o-${o.id}@${d}` : `o-${o.id}`, d, n: o.n, c: o.c, a: o.a };
  });
  const all = [...desk, ...(got?.words === words ? (got.hits ?? []) : [])].filter((e) => !off.has(e.c));
  const next = all.filter((e) => e.d >= h.today).sort((x, y) => x.d.localeCompare(y.d) || (x.a ?? 0) - (y.a ?? 0)), was = all.filter((e) => e.d < h.today).sort((x, y) => y.d.localeCompare(x.d));
  const reading = live && got?.words !== words;
  const rows = (list: Hit[]) =>
    list.map((e) => (
      <button key={e.id} type="button" className="agr" style={css({ "--c": colorOf(e.c) })} onClick={() => on(e)}>
        <i />
        <b>{titleOf(e.n)}</b>
        <span>{`${fullDate(e.d).replace(/^(\p{L}{3})\p{L}*, (\p{L}{3})\p{L}*/u, "$1, $2")}${e.d.slice(0, 4) === h.today.slice(0, 4) ? "" : ` ${e.d.slice(0, 4)}`}${e.a === undefined ? "" : `, ${clockAp(e.a)}`}`}</span>
      </button>
    ));
  return (
    <div className="hm-found" aria-live="polite">
      {next.length > 0 && <h3>Coming up</h3>}
      {rows(next)}
      {was.length > 0 && <h3>Before</h3>}
      {rows(was)}
      {reading ? <p className="mu emp">Looking a year each way</p> : got?.words === words && !got.hits ? <p className="mu emp">Google didn’t answer. Only what is on the Desk is here.</p> : !all.length && <p className="mu emp">Nothing with those words, a year each way.</p>}
    </div>
  );
}
interface Hit {
  id: string;
  d: string;
  n: string;
  c: Cat;
  a?: number;
}
