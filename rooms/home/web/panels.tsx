import { useEffect, useState, type PointerEvent } from "react";
import { Private } from "@ceo/engine/web/Private.tsx";
import { useIsPhone } from "@ceo/engine/web/phone.ts";
import { useMailWaiting } from "@ceo/desk/home/around.ts";
import { navigateTo } from "../../../apps/world/src/route.ts";
import { freeOf, googleNote, lanesOf, useGoogleCalendar } from "./calendar.ts";
import { addLine, finish, isPlaced, logHabit, place, setTask, tapHabit, useHome, saveGoal, saveTrip, startFocus, taskLength } from "./data.ts";
import { hourAt, pickUp } from "./drag.ts";
import { put } from "./homeStore.ts";
import { Icon, type IconName } from "./icons.tsx";
import { AREAS, AREA_IDS, colorOf, FOLDERS, goalPct, goalsOf, isDone, logged, meantFor, nextStep, packedOf, paceOf, sortTasks, sourceOf, spentOf, streakOf, tripDates, type Goal, type Habit, type Paper, type Task } from "./model.ts";
import { PhoneWater } from "./phone.tsx";
import { AddLine, Card, css, Go, GoBtn, Head, Ring, Step, Stp, TagHead } from "./parts.tsx";
import { nextOf, plansOf, startOf, type Plan } from "./plans.ts";
import { titleOf } from "./thread.ts";
import { addDays, clock, dateOf, DAYS, DAYS_LONG, daysTo, dayWord, lengthLong, lengthWord, mondayOf, MONTHS, weekday } from "./time.ts";
import { open, pathOf } from "./ui.ts";

/** Home's panels. Each is given its width by the page; each stands on real data only. */

const lenWord = (m: number) => (m < 60 ? `${m} min` : lengthWord(m / 60));

const openTask = (t: Task) => open("todos", { todo: t.id, todoView: "list", todoFilter: "" });
/** Dragged from the list onto a day of the calendar beside it, it gets that hour. */
const toDay = (e: PointerEvent<HTMLElement>, t: Task) =>
  pickUp(e, e.currentTarget, { over: ".cb .cl[data-d]", drop: (el, to) => el && place(t, el.dataset.d!, hourAt(el, to.top, taskLength(t))) });

/** The ring finishes it; its words open it. */
export function TaskRow({ t }: { t: Task }) {
  const [going, go] = useState(false);
  return (
    <div className={`tk two2 ${going ? "done" : ""}`} style={css({ "--c": colorOf(t.a), "--m": `${Math.min(100, (t.m / 45) * 100)}%` })} onPointerDown={(e) => toDay(e, t)}>
      <button
        type="button"
        className="dn2"
        aria-label={`Done: ${titleOf(t.t)}`}
        onClick={() => {
          if (going) return;
          go(true);
          window.setTimeout(() => finish(t), 260);
        }}
      >
        <i className="hm-bx">
          <Icon n="check" />
        </i>
      </button>
      <button type="button" className="wd2" title={t.t} onClick={() => openTask(t)}>
        <span>{titleOf(t.t)}</span>
        <em>{lenWord(t.m)}</em>
      </button>
    </div>
  );
}

export function TodoPanel({ cls }: { cls: string }) {
  const h = useHome();
  const by = (w: Task["w"]) => sortTasks(h.tasks.filter((t) => t.w === w), "smart", h.facts.energy);
  const now = by("now"), eve = by("eve"), week = by("week");
  const lead = now[0] ?? eve[0];
  const next = nextOf(plansOf(h.cal.day(h.today)), h.hour), free = next ? startOf(next) - h.hour : 0;
  const fits = lead && next && lead.m / 60 <= free && free < 3;
  const many = now.filter((t) => t !== lead).length > 6;
  return (
    <Card k="todo" cls={`${cls} hm-td`}>
      <Head t="To do">
        <Go to={pathOf("todos")}>{h.done.length ? `${h.done.length} done` : "All"}</Go>
      </Head>
      {h.done.length + now.length + eve.length > 0 && (
        <div className="sgm" role="img" aria-label={`${h.done.length} of ${h.done.length + now.length + eve.length} done today`}>
          {h.done.map((d) => (
            <i key={d.id} className="d" style={css({ "--c": "var(--g)" })} />
          ))}
          {[...now, ...eve].slice(0, 24).map((t) => (
            <i key={t.id} style={css({ "--c": colorOf(t.a) })} />
          ))}
        </div>
      )}
      {lead ? (
        <div key={lead.id} className="tk lead two2" style={css({ "--c": colorOf(lead.a) })} onPointerDown={(e) => toDay(e, lead)}>
          <button type="button" className="dn2" aria-label={`Done: ${titleOf(lead.t)}`} onClick={() => finish(lead)}>
            <i className="hm-bx">
              <Icon n="check" />
            </i>
          </button>
          <button type="button" className="wd2" title={lead.t} onClick={() => openTask(lead)}>
            <span>
            <b>{titleOf(lead.t)}</b>
            <small>
              {lengthLong(lead.m / 60)}
              {fits ? `, fits before ${titleOf(next.e.n, 20)}` : lead.due ? `, due ${dueWord(lead, h.today)}` : ""}
            </small>
            </span>
          </button>
        </div>
      ) : (
        <p className="mu clr">{h.done.length ? "Clear for today." : "Nothing on your list."}</p>
      )}
      {now.filter((t) => t !== lead).slice(0, 6).map((t) => (
        <TaskRow key={t.id} t={t} />
      ))}
      {many && <GoBtn on={() => open("todos")}>{`${now.filter((t) => t !== lead).length - 6} more`}</GoBtn>}
      {eve.some((t) => t !== lead) && <h6>This evening</h6>}
      {eve.filter((t) => t !== lead).slice(0, 4).map((t) => (
        <TaskRow key={t.id} t={t} />
      ))}
      {week.length > 0 && <h6>Later this week</h6>}
      {week.slice(0, 4).map((t) => (
        <TaskRow key={t.id} t={t} />
      ))}
      <AddLine hint="Add a to-do" label="Add a to-do" on={(v) => addLine(h, v)} />
    </Card>
  );
}
export function dueWord(t: Pick<Task, "due">, today: string): string {
  if (!t.due) return "";
  const d = new Date(t.due), k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const hr = d.getHours() + d.getMinutes() / 60, w = dayWord(k, today);
  return `${/^(Tod|Tom|Yes)/.test(w) ? w.toLowerCase() : w}${hr === 9 ? "" : `, ${clock(hr)}`}`;
}

/** Four days side by side, today the widest, with the evening's to-dos offered where they fit. */
export function DayPanel({ cls }: { cls: string }) {
  const h = useHome();
  const google = useGoogleCalendar((s) => s.state);
  const start = h.part === "night" && h.hour > 12 ? addDays(h.today, 1) : h.today;
  const days = [0, 1, 2, 3].map((i) => addDays(start, i));
  const live = start === h.today;
  const plans = days.map((d, i) => plansOf(h.cal.day(d), i || !live ? h.cal.day(addDays(d, -1)) : undefined).map((x): Plan => ({ ...x, e: { ...x.e, a: startOf(x), b: x.home ?? x.e.b } })));
  const evs = plans.flatMap((l) => l.map((x) => x.e));
  // The narrow days have no room for lanes; today does.
  const lanes = lanesOf(plans[0]!.map((x) => ({ ...x.e, b: Math.max(x.e.b, x.e.a + 0.75) })));
  const a = Math.min(9, ...evs.map((e) => Math.floor(e.a))), b = Math.max(21, ...evs.map((e) => Math.ceil(e.b)));
  const p = (x: number) => ((x - a) / (b - a)) * 100;
  const ghosts: Array<{ t: Task; a: number }> = [];
  if (live) {
    const waiting = sortTasks(h.tasks.filter((t) => (t.w === "now" || t.w === "eve") && !isPlaced(h, t.id)), "smart", h.facts.energy);
    // The first one is offered as something to do right now when it fits before what comes next (TodoPanel).
    const soon = nextOf(plansOf(h.cal.day(start)), h.hour), gap = soon ? startOf(soon) - h.hour : 0, now = waiting[0]?.w === "now" && soon && waiting[0].m / 60 <= gap && gap < 3 ? 1 : 0;
    // A short event is drawn taller than it lasts, so an offer keeps clear of that.
    const drawn = h.cal.day(start).map((e) => ({ ...e, b: Math.max(e.b, e.a + 0.75) }));
    let from = h.hour + 0.4;
    for (const t of waiting.slice(now, now + 3)) {
      if (t.w === "eve") from = Math.max(from, 17);
      const f = freeOf(drawn, from, Math.max(0.6, taskLength(t)))[0];
      if (!f) break;
      ghosts.push({ t, a: f[0] });
      from = f[0] + Math.max(0.6, taskLength(t)) + 0.25;
    }
  }
  const next = nextOf(plansOf(h.cal.day(start), live ? undefined : h.cal.day(h.today)), live ? h.hour : -1);
  const block = ({ e, leave }: Plan, big: boolean, [lane, of]: [number, number] = [0, 1]) => (
    <button key={e.id} type="button" className={`ev2 ${e.c === "busy" ? "w" : ""} ${e.b - e.a < 1 ? "sm" : ""} ${of > 1 ? "hm-ln" : ""}`} title={e.n} style={css({ "--c": colorOf(e.c), top: `${p(e.a)}%`, height: `calc(${((e.b - e.a) / (b - a)) * 100}% - 3px)`, ...(of > 1 && { left: `calc(${(lane / of) * 100}% + 4px)`, width: `calc(${100 / of}% - 6px)` }) })} onClick={() => open("calendar", { calView: "day", calDay: e.d, event: e.id })}>
      <b>{titleOf(e.n)}</b>
      <em>{leave !== null ? `Leave ${clock(leave)}` : big && of === 1 && e.b - e.a >= 1.4 ? `${clock(e.a)} to ${clock(e.b)}` : clock(e.a)}</em>
    </button>
  );
  return (
    <Card k="day" cls={cls}>
      <Head
        t={
          <>
            {DAYS_LONG[weekday(start)]}
            {next && <span className="why">{`${titleOf(next.e.n, 30)} at ${clock(next.e.a)}`}</span>}
          </>
        }
      >
        <Go to={pathOf("calendar")}>Week</Go>
      </Head>
      <div className="cg">
        <div className="ch">
          <span />
          {days.map((d, i) => (
            <button type="button" key={d} className={i ? "" : "t"} onClick={() => open("calendar", { calView: "day", calDay: d })}>
              <b>{dateOf(d).getDate()}</b>
              <span>{DAYS[weekday(d)]}</span>
            </button>
          ))}
        </div>
        {days.some((d) => h.cal.bars(d).length) && (
          <div className="cbr">
            <span />
            {days.map((d, i) => (
              <div key={d}>
                {h.cal.bars(d).slice(0, 2).map((x) => (
                  <i key={x.id} style={css({ "--c": colorOf(x.c) })} title={x.n}>
                    {!i || x.from === d ? x.n : " "}
                  </i>
                ))}
              </div>
            ))}
          </div>
        )}
        <div className="cb">
          {Array.from({ length: Math.ceil((b - a) / 2) }, (_, i) => a + i * 2).filter((x) => !live || Math.abs(x - h.hour) > (b - a) / 26).map((x) => (
            <div key={x} className="ln" style={{ top: `${p(x)}%` }}>
              <span>{`${((x + 11) % 12) + 1} ${x < 12 || x === 24 ? "AM" : "PM"}`}</span>
            </div>
          ))}
          {days.map((d, i) => (
            <div key={d} className={`cl ${i ? "" : "t"}`} data-d={d} data-a={a} data-b={b} style={{ gridColumn: i + 2 }}>
              {!i && live && <div className="pst" style={{ height: `${Math.min(100, Math.max(0, p(h.hour)))}%` }} />}
              {plans[i]!.map((x) => block(x, !i, i ? undefined : lanes.get(x.e.id)))}
              {!i &&
                ghosts.map(({ t, a: at }) => (
                  <button key={t.id} type="button" className="gh2" title={`Put it at ${clock(at)}: ${t.t}`} style={css({ "--c": colorOf(t.a), top: `${p(at)}%`, height: `calc(${(Math.max(0.6, taskLength(t)) / (b - a)) * 100}% - 3px)` })} onClick={() => place(t, d, at)}>
                    <Icon n="plus" />
                    <b>{titleOf(t.t)}</b>
                    <em>{clock(at)}</em>
                  </button>
                ))}
            </div>
          ))}
          {live && h.hour > a && h.hour < b && (
            <div className="now2" style={{ top: `${p(h.hour)}%` }}>
              <b>{clock(h.hour)}</b>
            </div>
          )}
        </div>
      </div>
      {googleNote(google) && <p className="mu gnote">{googleNote(google)}</p>}
    </Card>
  );
}

/** The first day: Home has no goals or habits of his yet, so one slim row offers to start them. */
export function StartRow() {
  return (
    <section className="c hm-gl s12 str1" aria-label="Start with">
      <h2>Start with</h2>
      <div>
        {([["goals", "A goal", "goal"], ["habits", "A habit", "leaf"], ["trips", "A trip", "trip"]] as const).map(([to, t, i]) => (
          <button key={to} type="button" className="bt q" onClick={() => open(to)}>
            <Icon n={i} />
            {t}
          </button>
        ))}
      </div>
    </section>
  );
}

export function HabitStrip({ cls }: { cls: string }) {
  const h = useHome();
  const due = h.habits.filter((x) => meantFor(x, h.today) || isDone(h.items, x, h.today));
  const done = due.filter((x) => isDone(h.items, x, h.today)).length;
  return (
    <Card k="hab" cls={`${cls} hs1`}>
      <h2>Habits</h2>
      <div className="hr1">
        {due.slice(0, 9).map((x) => {
          const on = isDone(h.items, x, h.today);
          return (
            <button key={x.id} type="button" className={`hc ${on ? "on" : ""}`} aria-pressed={on} title={x.n} style={css({ "--c": colorOf(x.a) })} onClick={() => tapHabit(h.items, x, h.today)}>
              <span className="rg">
                <Ring v={logged(h.items, x, h.today) / x.m} />
                <Icon n={x.i} />
              </span>
              {x.n}
            </button>
          );
        })}
      </div>
      <Head t="">
        <Go to={pathOf("habits")}>{`${done} of ${due.length}`}</Go>
      </Head>
    </Card>
  );
}

export const waterHabit = (hs: readonly Habit[]) => hs.find((x) => x.id === "water" || /^water\b/i.test(x.n));
const arcOf = (i: number, n: number) => {
  const gap = Math.min(0.09, 1 / n), step = (Math.PI * 2) / n, a = -Math.PI / 2 + i * step + gap, b = a + step - gap * 2;
  const at = (t: number) => `${(100 + Math.cos(t) * 85).toFixed(2)} ${(100 + Math.sin(t) * 85).toFixed(2)}`;
  return `M${at(a)}A85 85 0 ${b - a > Math.PI ? 1 : 0} 1 ${at(b)}`;
};
export function WaterPanel({ cls }: { cls: string }) {
  const h = useHome();
  const w = waterHabit(h.habits), phone = useIsPhone();
  if (!w) return null;
  if (phone) return <PhoneWater cls={cls} w={w} />;
  const v = logged(h.items, w, h.today), n = Math.min(16, Math.max(2, Math.round(w.m)));
  const set = (to: number) => logHabit(w, h.today, to);
  return (
    <Card k="wat" cls={`${cls} wt`} a="#7fa8e8">
      <Head t="Water" />
      <div className="dl2">
        <svg viewBox="0 0 200 200" fill="none">
          <defs>
            <linearGradient id="hm-wg" x1="0" y1="1" x2="1" y2="0">
              <stop stopColor="#3f6fc0" />
              <stop offset="1" stopColor="#a8c9fb" />
            </linearGradient>
          </defs>
          {Array.from({ length: n }, (_, i) => (
            <path key={i} className={`sg ${i < v ? "on" : ""}`} d={arcOf(i, n)} strokeWidth="13" strokeLinecap="round" role="button" aria-label={`${i + 1} of ${n}`} onClick={() => set(v === i + 1 ? i : i + 1)} />
          ))}
        </svg>
        <p>
          <b className="num">{v}</b>
          <span>{` of ${w.m}`}</span>
        </p>
      </div>
      <button type="button" className="bt q" onClick={() => set(v + 1)}>
        Pour one
      </button>
    </Card>
  );
}

const MOODS = ["Rough", "Low", "Okay", "Good", "Great"];
/** A soft curve through values 0 to 1. */
export function curve(v: readonly number[], h = 90, w = 320): string {
  const x = (i: number) => (i * w) / Math.max(1, v.length - 1), y = (k: number) => h - 6 - k * (h - 16);
  return v.map((k, i) => (i ? `C${(x(i) + x(i - 1)) / 2} ${y(v[i - 1]!)} ${(x(i) + x(i - 1)) / 2} ${y(k)} ${x(i)} ${y(k)}` : `M0 ${y(k)}`)).join("");
}
function Wave({ id, v, c, at, h = 90 }: { id: string; v: number[]; c: string; at: number; h?: number }) {
  return (
    <div className="ar1" style={css({ "--c": c, height: `${h}px` })}>
      <svg viewBox={`0 0 320 ${h}`} preserveAspectRatio="none" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id={id} x2="0" y2="1">
            <stop stopColor={c} stopOpacity=".42" />
            <stop offset="1" stopColor={c} stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={`${curve(v, h)}V${h}H0Z`} fill={`url(#${id})`} />
        <path d={curve(v, h)} stroke={c} strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
      <b style={{ left: `${(at / Math.max(1, v.length - 1)) * 100}%`, top: `${((h - 6 - v[at]! * (h - 16)) / h) * 100}%` }} />
    </div>
  );
}
export function MoodPanel({ cls }: { cls: string }) {
  const h = useHome();
  const past = Array.from({ length: 14 }, (_, i) => h.items[`day:${addDays(h.today, i - 13)}`]?.v?.mood).filter((x): x is number => typeof x === "number");
  return (
    <Card k="mood" cls={`${cls} hm-mo`} a="#9b86d9">
      <Head t="How are you?" />
      <div className="md">
        {MOODS.map((m, i) => (
          <button key={m} type="button" className={h.facts.mood === i ? "on" : ""} aria-pressed={h.facts.mood === i} onClick={() => put(`day:${h.today}`, { mood: i })}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="9.6" />
              <path d={`M8.800 9.600v.5M15.200 9.600v.5M8 ${[16.2, 15.6, 14.8, 14.2, 13.8][i]}q4 ${[-3.6, -1.8, 0, 2.6, 4.6][i]} 8 0`} />
            </svg>
            {m}
          </button>
        ))}
      </div>
      {past.length > 2 && (
        <>
          <Wave id="hm-mood" v={past.map((x) => 0.1 + x * 0.21)} c="#b39cf0" at={past.length - 1} h={84} />
          <div className="axx">
            <span>Two weeks</span>
            <span>Now</span>
          </div>
        </>
      )}
    </Card>
  );
}
const ENERGY: Array<[number, string]> = [[45, "Short things first."], [75, "The usual order."], [101, "A good time for the long one."]];
export function EnergyPanel({ cls }: { cls: string }) {
  const h = useHome();
  const kept = h.facts.energy ?? 60;
  const [v, set] = useState(kept);
  useEffect(() => set(kept), [kept]);
  const save = () => v !== kept && put(`day:${h.today}`, { energy: v });
  return (
    <Card k="en" cls={`${cls} en`}>
      <Head t="Energy">
        <span className="num enn">{`${v}%`}</span>
      </Head>
      <label className="tr">
        {Array.from({ length: 26 }, (_, i) => (
          <i key={i} className={i * 4 <= v ? "on" : ""} />
        ))}
        <b style={{ left: `${v}%` }} />
        <input type="range" min="0" max="100" step="4" value={v} aria-label="Energy" onChange={(e) => set(Number(e.target.value))} onPointerUp={save} onKeyUp={save} onBlur={save} />
      </label>
      <p>{`${ENERGY.find((e) => v < e[0])![1]} It sorts your to-dos.`}</p>
    </Card>
  );
}

/** What waits on him elsewhere on the Desk: only what is really there. */
export function useNeeds(): Array<{ n: number; t: string; s: string; to: string; i: IconName; c: string }> {
  const { data } = useHome().desk;
  const items = useMailWaiting();
  const now = data.actions.filter((a) => a.when === "now");
  return [
    { n: items.length + data.owed.length, t: "To answer", s: items[0] ? items[0].from : (data.owed[0]?.name ?? ""), to: "/relay", i: "mail" as const, c: "#7fa8e8" },
    { n: now.length, t: now.length === 1 ? "Decision" : "Decisions", s: now[0]?.title ?? "", to: "/senate", i: "spark" as const, c: "#e8c480" },
  ].filter((x) => x.n > 0);
}
export function NeedPanel({ cls }: { cls: string }) {
  return (
    <Card k="need" cls={cls}>
      <Head t="Needs you" />
      {useNeeds().map((x) => (
        <button key={x.t} type="button" className="nd" style={css({ "--c": x.c })} onClick={() => navigateTo(x.to)}>
          <span className="nic">
            <Icon n={x.i} />
          </span>
          <span>
            <b>{x.t}</b>
            <span>
              <Private>{x.s}</Private>
            </span>
          </span>
          <span className="num">{x.n}</span>
        </button>
      ))}
    </Card>
  );
}

/** The week's days as stacks of what got done, by the part of life each was for. */
export function WeekPanel({ cls }: { cls: string }) {
  const h = useHome();
  const mon = mondayOf(h.today);
  const days = DAYS.map((_, i) => {
    const k = addDays(mon, i);
    const hs = h.habits.filter((x) => meantFor(x, k)).map((x) => ({ c: colorOf(x.a), on: isDone(h.items, x, k) }));
    const ts = k === h.today ? h.done.map((d) => ({ c: d.c, on: true })) : [];
    return [...ts, ...hs].sort((a, b) => Number(b.on) - Number(a.on)).slice(0, 14);
  });
  const past = days.slice(0, weekday(h.today) + 1).flat();
  return (
    <Card k="week" cls={cls}>
      <Head t="This week">
        <span className="mu">
          <b className="num wkn">{past.filter((x) => x.on).length}</b>
          {` of ${past.length} done`}
        </span>
      </Head>
      <div className="un1">
        {days.map((l, i) => (
          <div key={DAYS[i]} className={i === weekday(h.today) ? "now" : ""}>
            <p>
              {l.map((x, k) => (
                <i key={k} className={x.on ? "on" : ""} style={css({ "--c": x.c })} />
              ))}
            </p>
            {DAYS[i]}
          </div>
        ))}
      </div>
    </Card>
  );
}

export function GoalsPanel({ cls }: { cls: string }) {
  const { goals } = useHome();
  const top = goals.filter((g) => goalPct(g) < 100).concat(goals.filter((g) => goalPct(g) >= 100)).slice(0, 4);
  return (
    <Card k="goals" cls={cls} a="#ec7a55">
      <Head t="Goals">
        <Go to={pathOf("goals")}>{goals.length > 4 ? `All ${goals.length}` : "Open"}</Go>
      </Head>
      <div className="rn">
        <svg viewBox="0 0 180 180" fill="none" strokeLinecap="round" aria-hidden="true">
          {top.map((g, i) => {
            const r = 82 - i * 15, q = Math.PI * 2 * r, v = goalPct(g) / 100, a = v * Math.PI * 2 - Math.PI / 2;
            return (
              <g key={g.id} stroke={colorOf(g.a)} strokeWidth="10">
                <circle cx="90" cy="90" r={r} strokeOpacity=".13" />
                {v > 0 && <circle cx="90" cy="90" r={r} transform="rotate(-90 90 90)" strokeDasharray={`${q * v} ${q}`} />}
                <circle cx={90 + Math.cos(a) * r} cy={90 + Math.sin(a) * r} r="2.6" fill="#fff" stroke="none" />
              </g>
            );
          })}
        </svg>
        <div>
          {top.map((g) => (
            <button key={g.id} type="button" style={css({ "--c": colorOf(g.a) })} onClick={() => open("goals", { goal: g.id, area: null })}>
              {g.n}
              <em>{`${goalPct(g)}%`}</em>
            </button>
          ))}
        </div>
      </div>
    </Card>
  );
}

/** How much each part of his life got lately: what was done in it, against the most done in any. */
export function BalancePanel({ cls }: { cls: string }) {
  const h = useHome();
  const n = Object.fromEntries(AREA_IDS.map((a) => [a, 0])) as Record<(typeof AREA_IDS)[number], number>;
  for (let i = 0; i < 30; i++) for (const x of h.habits) if (isDone(h.items, x, addDays(h.today, -i))) n[x.a]++;
  for (const t of h.tasks) n[t.a] += t.st.filter((s) => s[1]).length;
  const top = Math.max(1, ...Object.values(n));
  return (
    <Card k="bal" cls={cls}>
      <Head t="Balance">
        <span className="mu">last 30 days</span>
      </Head>
      <div className="caps tall">
        {AREA_IDS.map((a) => (
          <div key={a} className="lit" style={css({ "--g": colorOf(a) })}>
            <b>{n[a]}</b>
            <u>
              <i style={{ height: `${Math.max(3, (n[a] / top) * 100)}%` }} />
            </u>
            {AREAS[a].n}
          </div>
        ))}
      </div>
    </Card>
  );
}

export function FileRow({ p }: { p: Paper }) {
  const f = FOLDERS.find((x) => x[0] === p.f);
  return (
    <div className="flr">
      <button type="button" className={`str ${p.star ? "on" : ""}`} aria-label={`Star ${p.n}`} aria-pressed={p.star} onClick={() => put(`paper:${p.id}`, { n: p.n, url: p.url, f: p.f, at: p.at, star: p.star ? 0 : 1 })}>
        <Icon n="star" />
      </button>
      <a className="fl" href={p.url} target="_blank" rel="noopener noreferrer" style={css({ "--c": colorOf(f?.[1] ?? "work") })}>
        <Icon n={f?.[2] ?? "doc"} />
        <b>{p.n}</b>
        <span>{sourceOf(p.url)}</span>
      </a>
    </div>
  );
}
export function PapersPanel({ cls }: { cls: string }) {
  const { papers } = useHome();
  const top = [...papers].sort((a, b) => Number(b.star) - Number(a.star)).slice(0, 4);
  return (
    <Card k="pap" cls={cls}>
      <Head t="Papers">
        <Go to={pathOf("papers")}>All</Go>
      </Head>
      {top.map((p) => (
        <FileRow key={p.id} p={p} />
      ))}
    </Card>
  );
}

export function MiniMonth({ day, on }: { day: string; on: (d: string) => void }) {
  const h = useHome();
  const first = `${day.slice(0, 8)}01`, len = new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)), 0).getDate();
  return (
    <div className="mini">
      {DAYS.map((d) => (
        <span key={d}>{d[0]}</span>
      ))}
      {Array.from({ length: weekday(first) }, (_, i) => (
        <i key={i} />
      ))}
      {Array.from({ length: len }, (_, i) => {
        const d = addDays(first, i);
        return (
          <button key={d} type="button" aria-label={d} className={`${d === h.today ? "now" : ""} ${h.cal.bars(d).length ? "t" : h.cal.day(d).length ? "h" : ""}`} onClick={() => on(d)}>
            {i + 1}
          </button>
        );
      })}
    </div>
  );
}
export function MonthPanel({ cls }: { cls: string }) {
  const { today } = useHome();
  return (
    <Card k="mon" cls={cls}>
      <Head t={MONTHS[dateOf(today).getMonth()]}>
        <Go to={pathOf("calendar")}>Calendar</Go>
      </Head>
      <MiniMonth day={today} on={(d) => open("calendar", { calView: "day", calDay: d })} />
    </Card>
  );
}

/** The way from one place to another, drawn. */
export function WayArc({ way, c }: { way: [string, string]; c: string }) {
  return (
    <>
      <svg className="arc" viewBox="0 0 600 170" fill="none" aria-hidden="true">
        {Array.from({ length: 9 }, (_, i) => (
          <path key={i} d={`M40 ${140 + i * 1.5}Q300 ${-70 + i * 22} 560 ${110 + i * 2}`} stroke={c} strokeOpacity={0.05 + 0.015 * i} />
        ))}
        <path d="M40 140Q300 -70 560 110" stroke={c} strokeWidth="2.2" />
        <circle cx="40" cy="140" r="5" fill={c} />
        <circle cx="560" cy="110" r="6" fill="#fff" />
        <circle cx="560" cy="110" r="13" stroke="#fff" strokeOpacity=".4" />
      </svg>
      <div className="arl">
        <span>
          <b>{way[0]}</b>
        </span>
        <span>
          <b>{way[1]}</b>
        </span>
      </div>
    </>
  );
}
export function TripPanel({ id, cls, k }: { id?: string; cls: string; k: string }) {
  const h = useHome();
  const t = id ? h.trips.find((x) => x.id === id) : (h.trips.find((x) => x.st === "Booked") ?? h.trips.find((x) => x.st === "Idea"));
  if (!t) return null;
  const [n, m] = packedOf(t), [spent, plan] = spentOf(t), left = t.from ? daysTo(h.today, t.from) : null;
  return (
    <Card k={k} cls={`${cls} rte`} a={t.c}>
      <TagHead c={t.c} t={t.st === "Booked" && left !== null && left > 0 ? `In ${left} day${left === 1 ? "" : "s"}` : t.st}>
        <GoBtn on={() => open("trips", { trip: t.id, tripTab: "over", tripFilter: "" })}>Open</GoBtn>
      </TagHead>
      <h2 className="big1">{t.n}</h2>
      <p className="mu">{tripDates(t)}</p>
      {t.way && <WayArc way={t.way} c={t.c} />}
      {t.st === "Idea" && t.op.length > 0 && (
        <div className="mss">
          {t.op.slice(0, 4).map((o, i) => (
            <Step key={i} c={t.c} done={o[1] === 1} on={() => saveTrip({ ...t, op: t.op.map((x, j) => [x[0], j === i && !o[1] ? 1 : 0]) })}>
              {o[0]}
            </Step>
          ))}
        </div>
      )}
      {(m > 0 || plan > 0) && (
        <div className="tr2">
          {m > 0 && (
            <>
              <span>Packed</span>
              <u>
                <i style={{ width: `${(n / m) * 100}%` }} />
              </u>
              <b>{`${n} of ${m}`}</b>
            </>
          )}
          {plan > 0 && (
            <>
              <span>Spent</span>
              <u>
                <i style={{ width: `${Math.min(100, (spent / plan) * 100)}%` }} />
              </u>
              <b>{`$${spent.toLocaleString("en-US")}`}</b>
            </>
          )}
        </div>
      )}
    </Card>
  );
}

/** A goal's line over time, against the straight way to its date. */
export function Pace({ g, today, h = 190 }: { g: Goal; today: string; h?: number }) {
  const w = 600, end = g.by && g.by > today ? g.by : addDays(today, 30), span = Math.max(1, daysTo(g.start, end)), pct = goalPct(g);
  const x = (d: string) => Math.min(1, Math.max(0, daysTo(g.start, d) / span)) * w, y = (q: number) => h - 22 - (q * (h - 40)) / 100;
  const pts: Array<[string, number]> = [...(g.log[0]?.[0] === g.start ? [] : [[g.start, 0] as [string, number]]), ...g.log.filter((l) => l[0] >= g.start && l[0] < today), [today, pct]];
  const d = pts.map(([k, v], i) => `${i ? "L" : "M"}${x(k)} ${y(v)}`).join(""), tx = x(today), c = colorOf(g.a), id = `hm-p-${g.id}-${h}`;
  return (
    <div className="pch" style={css({ height: `${h}px`, "--c": c })}>
      <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id={id} x2="0" y2="1">
            <stop stopColor={c} stopOpacity=".45" />
            <stop offset="1" stopColor={c} stopOpacity="0" />
          </linearGradient>
        </defs>
        {[25, 50, 75, 100].map((q) => (
          <path key={q} d={`M0 ${y(q)}H${w}`} stroke="#ffecd01a" vectorEffect="non-scaling-stroke" />
        ))}
        {g.by && <path d={`M0 ${y(0)}L${w} ${y(100)}`} stroke="#fff6" strokeDasharray="3 5" vectorEffect="non-scaling-stroke" />}
        <path d={`${d}V${y(0)}H0Z`} fill={`url(#${id})`} />
        <path d={d} stroke={c} strokeWidth="2.4" vectorEffect="non-scaling-stroke" />
      </svg>
      <b style={{ left: `${(tx / w) * 100}%`, top: `${(y(pct) / h) * 100}%` }} />
      <em style={{ left: `${Math.min(92, (tx / w) * 100)}%`, top: `${(y(pct) / h) * 100}%` }}>{`${pct}%`}</em>
    </div>
  );
}
export function GoalControls({ g, few }: { g: Goal; few?: boolean }) {
  const { today } = useHome();
  if (g.num) {
    const { have, want, unit, step } = g.num;
    const to = (v: number) => saveGoal({ ...g, num: { ...g.num!, have: Math.max(0, Math.round(v * 100) / 100) } }, today);
    return (
      <div className="gnm">
        <span>
          <b className="num">{have.toLocaleString("en-US")}</b>
          {` of ${want.toLocaleString("en-US")} ${unit}`}
        </span>
        <Stp less={() => to(have - step)} more={() => to(have + step)}>
          {null}
        </Stp>
      </div>
    );
  }
  const list = g.ms.map((m, i) => [m, i] as const).filter(([m]) => !few || !m[1]);
  return (
    <div className="mss" style={css({ "--c": colorOf(g.a) })}>
      {(few ? list.slice(0, 2) : list).map(([m, i]) => (
        <Step key={i} done={m[1] === 1} on={() => saveGoal({ ...g, ms: g.ms.map((x, j) => (j === i ? [x[0], x[1] ? 0 : 1] : x)) }, today)} {...(!few && { off: () => saveGoal({ ...g, ms: g.ms.filter((_, j) => j !== i) }, today) })}>
          {m[0]}
        </Step>
      ))}
      {!list.length && <p className="mu">{g.ms.length ? "All done." : "No steps yet."}</p>}
    </div>
  );
}

/* ── One thing, pinned ── */

function PinnedGoal({ id, cls }: { id: string; cls: string }) {
  const h = useHome();
  const g = goalsOf(h.items).find((x) => x.id === id);
  if (!g) return null;
  const next = nextStep(g);
  return (
    <Card k={`g:${id}`} cls={`${cls} pg1`} a={colorOf(g.a)}>
      <TagHead c={colorOf(g.a)} t="Goal">
        <GoBtn on={() => open("goals", { goal: id, area: null })}>Open</GoBtn>
      </TagHead>
      <div className="pg2">
        <div>
          <h2 className="big1">{g.n}</h2>
          <p className="mu">{`${paceOf(g, h.today)}.${next ? ` Next: ${next}.` : ""}`}</p>
          <GoalControls g={g} few />
        </div>
        <Pace g={g} today={h.today} h={150} />
      </div>
    </Card>
  );
}
function PinnedHabit({ id, cls }: { id: string; cls: string }) {
  const h = useHome();
  const x = h.habits.find((q) => q.id === id);
  if (!x) return null;
  const on = isDone(h.items, x, h.today), run = streakOf(h.items, x, h.today);
  return (
    <Card k={`h:${id}`} cls={cls} a={colorOf(x.a)}>
      <TagHead c={colorOf(x.a)} t="Habit">
        <GoBtn on={() => open("habits", { habit: id })}>Open</GoBtn>
      </TagHead>
      <div className="ph1" style={css({ "--c": colorOf(x.a) })}>
        <button type="button" className="rg" aria-label={`Log ${x.n}`} aria-pressed={on} onClick={() => tapHabit(h.items, x, h.today)}>
          <Ring v={logged(h.items, x, h.today) / x.m} s={74} w={3.6} />
          <Icon n={x.i} />
        </button>
        <div>
          <h2 className="big1">{x.n}</h2>
          <p className="mu">{`${run} in a row${x.m > 1 ? `, ${logged(h.items, x, h.today)} of ${x.m} today` : on ? ", done today" : ""}`}</p>
        </div>
      </div>
      <div className="d30" style={css({ "--c": colorOf(x.a) })}>
        {Array.from({ length: 30 }, (_, i) => (
          <i key={i} className={isDone(h.items, x, addDays(h.today, i - 29)) ? "on" : ""} />
        ))}
      </div>
    </Card>
  );
}
function PinnedTask({ id, cls }: { id: string; cls: string }) {
  const t = useHome().tasks.find((x) => x.id === id);
  if (!t) return null;
  return (
    <Card k={`t:${id}`} cls={cls} a={colorOf(t.a)}>
      <TagHead c={colorOf(t.a)} t="To-do">
        <GoBtn on={() => open("todos", { todo: id, todoView: "list", todoFilter: "" })}>Open</GoBtn>
      </TagHead>
      <TaskRow t={t} />
      {t.st.map((s, i) => (
        <Step key={i} c={colorOf(t.a)} done={s[1] === 1} on={() => setTask(t.id, { st: t.st.map((x, j) => (j === i ? [x[0], x[1] ? 0 : 1] : x)) })}>
          {s[0]}
        </Step>
      ))}
      <button type="button" className="bt q low" onClick={() => startFocus(t)}>
        <Icon n="play" />
        {`Start ${lenWord(t.m)}`}
      </button>
    </Card>
  );
}
function PinnedFolder({ id, cls }: { id: string; cls: string }) {
  const list = useHome().papers.filter((p) => p.f === id);
  return (
    <Card k={`f:${id}`} cls={cls}>
      <TagHead c="#e8c480" t="Papers">
        <GoBtn on={() => open("papers", { folder: id })}>Open</GoBtn>
      </TagHead>
      <h2 className="big1">{id}</h2>
      {list.slice(0, 4).map((p) => (
        <FileRow key={p.id} p={p} />
      ))}
    </Card>
  );
}
export function Pinned({ k, cls }: { k: string; cls: string }) {
  const id = k.slice(2);
  return k[0] === "g" ? <PinnedGoal id={id} cls={cls} /> : k[0] === "h" ? <PinnedHabit id={id} cls={cls} /> : k[0] === "t" ? <PinnedTask id={id} cls={cls} /> : k[0] === "r" ? <TripPanel id={id} k={k} cls={cls} /> : <PinnedFolder id={id} cls={cls} />;
}
