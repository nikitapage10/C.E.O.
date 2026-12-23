import { useMemo } from "react";
import { logHabit, newHabit, removeItem, saveHabit, tapHabit, useHome } from "./data.ts";
import { Icon, type IconName } from "./icons.tsx";
import { AREAS, AREA_IDS, bestOf, colorOf, isDone, logged, meantFor, PARTS, rateOf, streakOf, type Area, type Habit, type Part } from "./model.ts";
import { AddLine, Card, Chp, css, Field, GoBtn, Head, Ring, Row, Seg, Stp, Title } from "./parts.tsx";
import { PinButton } from "./PinButton.tsx";
import { addDays, DAYS, DAYS_LONG, mondayOf, weekday } from "./time.ts";
import { open, pick, say, useUi } from "./ui.ts";

/** Habits: the week at a glance, a tap to log, and one habit's whole story beside it. */

const IDEAS: Array<Partial<Habit> & { n: string; a: Area; i: IconName }> = [
  { n: "Water", a: "body", i: "drop", m: 8, s: "glasses" },
  { n: "Vitamins", a: "body", i: "pill", part: "am" },
  { n: "Ten-minute walk", a: "body", i: "walk" },
  { n: "Stretch", a: "body", i: "gym", part: "am" },
  { n: "No phone in bed", a: "mind", i: "moon", part: "pm" },
  { n: "Read", a: "mind", i: "book", part: "pm" },
  { n: "Make music", a: "mind", i: "spark", part: "pm" },
  { n: "Tidy for five", a: "home", i: "home", part: "pm" },
  { n: "Text a friend", a: "people", i: "phone" },
  { n: "Call home", a: "people", i: "phone", part: "week", rep: [0, 0, 0, 0, 0, 0, 1] },
  { n: "Practice a language", a: "out", i: "book" },
];
const PICTURES: IconName[] = ["leaf", "drop", "gym", "moon", "meal", "book", "paw", "pill", "phone", "spark", "pot", "walk", "sun", "coin", "code", "home"];

export function HabitsPage() {
  const h = useHome();
  const pickd = useUi((s) => s.habit);
  const at = h.habits.find((x) => x.id === pickd) ?? h.habits[0];
  const due = h.habits.filter((x) => meantFor(x, h.today) || isDone(h.items, x, h.today));
  const done = due.filter((x) => isDone(h.items, x, h.today)).length;
  const mon = mondayOf(h.today);
  const rates = useMemo(() => h.habits.map((x) => [x, rateOf(h.items, x, h.today)] as const).filter((x): x is readonly [Habit, number] => x[1] !== null).sort((a, b) => b[1] - a[1]), [h.habits, h.items, h.today]);
  const ideas = IDEAS.filter((i) => !h.habits.some((x) => x.n.toLowerCase() === i.n.toLowerCase()));
  const add = (v: Partial<Habit> & { n: string }) => {
    pick({ habit: newHabit(v) });
    say(`${v.n} added`);
  };
  return (
    <div className="pg">
      <Title
        t={
          <>
            Habits. <i>{h.habits.length ? `${done} of ${due.length} done.` : "Start with one."}</i>
          </>
        }
        sub="Tap a ring to log it. Tap a day to fix it."
      >
        {rates.length > 1 && (
          <>
            <div className="hm-stat">
              <b className="num">{rates[0]![0].n}</b>
              <span>{`steadiest, ${rates[0]![1]}%`}</span>
            </div>
            <div className="hm-stat">
              <b className="num">{rates.at(-1)![0].n}</b>
              <span>{`needs help, ${rates.at(-1)![1]}%`}</span>
            </div>
          </>
        )}
      </Title>
      {h.habits.length > 0 && (
        <Card k="ht" cls="s8 hta">
          <div className="hrw hh1">
            <span />
            <span />
            <div className="w7c">
              {DAYS.map((d, i) => (
                <span key={d} className={i === weekday(h.today) ? "now" : ""}>
                  {d}
                </span>
              ))}
            </div>
            <span />
          </div>
          {(Object.keys(PARTS) as Part[]).map((p) => {
            const l = h.habits.filter((x) => x.part === p);
            return l.length ? (
              <div key={p}>
                <h6 className="gh6">
                  {PARTS[p]}
                  <span>{`${l.filter((x) => isDone(h.items, x, h.today)).length} of ${l.length}`}</span>
                </h6>
                {l.map((x) => (
                  <HabitRow key={x.id} x={x} mon={mon} on={x === at} />
                ))}
              </div>
            ) : null;
          })}
        </Card>
      )}
      <div className={h.habits.length ? "s4 colm" : "s12 colm"}>
        {at && <Detail key={at.id} x={at} />}
        <Card k="hn" cls="s12">
          <Head t="Start a new one" />
          <AddLine sm hint="Name a habit" label="Name a habit" on={(n) => add({ n })} />
          <div className="fls ideas">
            {ideas.map((i) => (
              <Chp key={i.n} c={colorOf(i.a)} icon="plus" act={() => add(i)}>
                {i.n}
              </Chp>
            ))}
          </div>
        </Card>
      </div>
      {at && (
        <Card k="yr1" cls="s12">
          <Head
            t={
              <>
                {at.n}, <i>the last year</i>
              </>
            }
          />
          <YearDots x={at} />
        </Card>
      )}
    </div>
  );
}
function YearDots({ x }: { x: Habit }) {
  const { items, today } = useHome();
  const from = addDays(mondayOf(today), -51 * 7);
  return (
    <div className="ygw">
      <div className="yg" style={css({ "--c": colorOf(x.a) })}>
        {Array.from({ length: 364 }, (_, i) => {
          const d = addDays(from, i), v = d > today ? 0 : logged(items, x, d);
          return <i key={d} title={d} className={v >= x.m ? "on" : v > 0 ? "h" : ""} />;
        })}
      </div>
    </div>
  );
}

function HabitRow({ x, mon, on }: { x: Habit; mon: string; on: boolean }) {
  const h = useHome();
  const v = logged(h.items, x, h.today);
  return (
    <div className={`hrw ${on ? "on" : ""}`} style={css({ "--c": colorOf(x.a) })}>
      <button type="button" className="rg" aria-label={`Log ${x.n}`} aria-pressed={v >= x.m} onClick={() => tapHabit(h.items, x, h.today)}>
        <Ring v={v / x.m} s={44} w={2.6} />
        <Icon n={x.i} />
      </button>
      <button type="button" className="tb" onClick={() => pick({ habit: x.id })}>
        <b>{x.n}</b>
        <small>{x.m > 1 ? `${v.toLocaleString("en-US")} of ${x.m.toLocaleString("en-US")} ${x.s}` : v >= x.m ? "Done" : x.s || AREAS[x.a].n}</small>
      </button>
      <div className="w7c">
        {DAYS.map((d, i) => {
          const k = addDays(mon, i), did = isDone(h.items, x, k), ahead = k > h.today;
          return (
            <button key={d} type="button" disabled={ahead} aria-label={`${x.n}, ${DAYS_LONG[i]}`} aria-pressed={did} className={`${did ? "on" : ""} ${x.rep[i] ? "" : "rest"} ${k === h.today ? "now" : ""} ${ahead ? "fu" : ""}`} onClick={() => logHabit(x, k, did ? 0 : x.m)}>
              {did ? <Icon n="check" /> : x.rep[i] ? "" : "·"}
            </button>
          );
        })}
      </div>
      <span className="stk">
        <Icon n="flame" />
        <b>{streakOf(h.items, x, h.today)}</b>
      </span>
    </div>
  );
}

function Detail({ x }: { x: Habit }) {
  const h = useHome();
  const c = colorOf(x.a), rate = rateOf(h.items, x, h.today), goal = h.goals.find((g) => g.id === x.g);
  const weeks = Array.from({ length: 12 }, (_, w) => {
    const from = addDays(mondayOf(h.today), (w - 11) * 7), meant = x.rep.filter(Boolean).length || 1;
    return Math.min(1, DAYS.filter((_, i) => isDone(h.items, x, addDays(from, i))).length / meant);
  });
  const save = (p: Partial<Habit>) => saveHabit({ ...x, ...p });
  return (
    <Card k="hd" cls="s12 hdt" a={c}>
      <div className="hd">
        <span className="hm-tag" style={css({ "--c": c })}>
          <i />
          {AREAS[x.a].n}
        </span>
        <PinButton k={`h:${x.id}`} name={x.n} />
      </div>
      <Field big v={x.n} label="Name" on={(n) => n && save({ n })} />
      <div className="trio">
        <p>
          <b className="num">{streakOf(h.items, x, h.today)}</b>in a row
        </p>
        <p>
          <b className="num">{bestOf(h.items, x, h.today)}</b>best run
        </p>
        <p>
          <b className="num">{rate === null ? "New" : `${rate}%`}</b>last 30 days
        </p>
      </div>
      <p className="mu cpt">Last 12 weeks</p>
      <div className="wkb" style={css({ "--c": c })}>
        {weeks.map((v, i) => (
          <i key={i} style={css({ "--v": 0.06 + v * 0.94 })} />
        ))}
      </div>
      <Row t="Repeats">
        <div className="dyw">
          {DAYS.map((d, i) => (
            <button key={d} type="button" className={x.rep[i] ? "on" : ""} aria-pressed={!!x.rep[i]} aria-label={d} style={css({ "--c": c })} onClick={() => save({ rep: x.rep.map((v, j) => (j === i ? 1 - v : v)) })}>
              {d[0]}
            </button>
          ))}
        </div>
      </Row>
      <Row t="When">
        <Seg sm label="When" v={x.part} opts={[["am", "AM"], ["day", "Day"], ["pm", "PM"], ["week", "Weekly"]]} on={(part) => save({ part })} />
      </Row>
      <Row t="Daily goal">
        <Stp less={() => save({ m: Math.max(1, x.m - (x.m > 100 ? 10 : x.m > 20 ? 5 : 1)) })} more={() => save({ m: x.m + (x.m >= 100 ? 10 : x.m >= 20 ? 5 : 1) })}>
          {x.m === 1 ? "Once" : String(x.m)}
        </Stp>
      </Row>
      {x.m > 1 && (
        <Row t="Counted in">
          <Field v={x.s} label="Counted in" hint="glasses" on={(s) => save({ s })} />
        </Row>
      )}
      <Row t="Area">
        <select className="fld" aria-label="Area" value={x.a} onChange={(e) => save({ a: e.target.value as Area })}>
          {AREA_IDS.map((a) => (
            <option key={a} value={a}>
              {AREAS[a].n}
            </option>
          ))}
        </select>
      </Row>
      {h.goals.length > 0 && (
        <Row t="Feeds">
          <select className="fld" aria-label="Goal" value={x.g ?? ""} onChange={(e) => save({ g: e.target.value || undefined })}>
            <option value="">No goal</option>
            {h.goals.map((g) => (
              <option key={g.id} value={g.id}>
                {g.n}
              </option>
            ))}
          </select>
        </Row>
      )}
      <div className="pics" style={css({ "--c": c })}>
        {PICTURES.map((i) => (
          <button key={i} type="button" aria-label={i} aria-pressed={x.i === i} className={x.i === i ? "on" : ""} onClick={() => save({ i })}>
            <Icon n={i} />
          </button>
        ))}
      </div>
      <div className="acr">
        {goal && <GoBtn on={() => open("goals", { goal: goal.id, area: null })}>{goal.n}</GoBtn>}
        <GoBtn icon="x" on={() => removeItem(`habit:${x.id}`, x.n)}>
          Remove
        </GoBtn>
      </div>
    </Card>
  );
}
