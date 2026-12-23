import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { TEXT_MAX } from "../../../api/_today/parse.ts";
import { addLine, finish, firstFit, isPlaced, place, putBack, putOff, removeTask, reword, setDue, setTask, startFocus, taskLength, useHome } from "./data.ts";
import { pickUp } from "./drag.ts";
import { Icon } from "./icons.tsx";
import { AREAS, AREA_IDS, colorOf, sortTasks, WHENS, type Area, type Repeat, type Task, type When } from "./model.ts";
import { ReadChips } from "./CalendarPage.tsx";
import { dueWord, EnergyPanel } from "./panels.tsx";
import { AddLine, Card, Chp, css, Field, GoBtn, Ring, Row, Seg, Step, Stp, Title } from "./parts.tsx";
import { PinButton } from "./PinButton.tsx";
import { swipe } from "./swipe.ts";
import { TITLE, titleOf } from "./thread.ts";
import { lengthWord } from "./time.ts";
import { open, pick, say, useFocus, useUi } from "./ui.ts";

/** To-dos: as a list, a board or a matrix, with each one's steps, length, date and timer beside them. */

const WHEN_IDS = Object.keys(WHENS) as When[];
const SORTS = [["smart", "By energy"], ["prio", "Priority"], ["short", "Shortest"], ["area", "Area"]] as const;
const PRIO = ["High", "Medium", "Low"];

export function TodosPage() {
  const h = useHome();
  const { todo, todoView, todoSort, todoFilter } = useUi();
  const list = h.tasks.filter((t) => !todoFilter || (todoFilter === "top" ? t.p === 1 : todoFilter === "quick" ? t.m <= 15 : todoFilter === "due" ? !!t.due : t.a === todoFilter));
  const sorted = (f: (t: Task) => boolean) => sortTasks(list.filter(f), todoSort, h.facts.energy);
  // A phone opens a to-do in its own row, only when he taps one; a computer keeps one open at the side.
  const phone = !!h.desk && window.innerWidth < 760, inRow = phone && todoView === "list";
  const at = h.tasks.find((t) => t.id === todo) ?? sorted((t) => t.w === "now")[0] ?? list[0];
  const chip = (k: string, n: string, c?: string) => (
    <Chp key={k} on={todoFilter === k} {...(c && { c })} act={() => pick({ todoFilter: k })}>
      {n}
    </Chp>
  );
  return (
    <div className="pg">
      <Title t="To do" sub={`${h.tasks.length} left, ${h.done.length} done today.`}>
        <Seg label="View" v={todoView} opts={[["list", "List"], ["board", "Board"], ["matrix", "Matrix"]]} on={(v) => pick({ todoView: v })} />
      </Title>
      <div className="flt s12">
        <div className="fls">
          {chip("", "All")}
          {chip("top", "High priority")}
          {chip("quick", "Under 15 min")}
          {chip("due", "With a date")}
          {AREA_IDS.filter((a) => h.tasks.some((t) => t.a === a)).map((a) => chip(a, AREAS[a].n, colorOf(a)))}
        </div>
        <div className="fls srt">
          <span>Sort</span>
          {phone ? (
            <select className="fld" aria-label="Sort" value={todoSort} onChange={(e) => pick({ todoSort: e.target.value as typeof todoSort })}>
              {SORTS.map(([k, n]) => (
                <option key={k} value={k}>
                  {n}
                </option>
              ))}
            </select>
          ) : (
            <Seg sm label="Sort" v={todoSort} opts={SORTS} on={(v) => pick({ todoSort: v })} />
          )}
        </div>
      </div>
      <Focus />
      <div className="s8 colm">
        {todoView === "list" ? (
          <Card k="tl" cls="s8">
            <AddLine hint={phone ? "Add: call the vet tomorrow" : "Add a to-do, like: Call the vet tomorrow 10 min !1 #home"} label="Add a to-do" read={(v) => <ReadChips v={v} />} on={(v) => pick({ todo: addLine(h, v) })} />
            {WHEN_IDS.map((w) => {
              const l = sorted((t) => t.w === w);
              if (!l.length && (w !== "now" || todoFilter)) return null;
              return (
                <div key={w}>
                  <h6 className="gh6">
                    {WHENS[w]}
                    <span>{l.length ? lengthWord(l.reduce((s, t) => s + t.m, 0) / 60) : ""}</span>
                  </h6>
                  {l.map((t) => (
                    <Fragment key={t.id}>
                      <TaskLine t={t} phone={phone} on={(inRow ? todo : at?.id) === t.id} act={() => pick({ todo: inRow && todo === t.id ? null : t.id })} />
                      {inRow && todo === t.id && <Detail t={t} />}
                    </Fragment>
                  ))}
                  {!l.length && <p className="mu">Clear.</p>}
                </div>
              );
            })}
            {h.done.length > 0 && (
              <>
                <h6 className="gh6">
                  Done today<span>{h.done.length}</span>
                </h6>
                <div className="dnl">
                  {h.done.map((d) => (
                    <button type="button" key={d.id} title="Put it back on the list" aria-label={`Not done yet: ${titleOf(d.t)}`} style={css({ "--c": d.c })} onClick={() => putBack(d.id)}>
                      <Icon n="check" />
                      {titleOf(d.t)}
                    </button>
                  ))}
                </div>
              </>
            )}
          </Card>
        ) : todoView === "board" ? (
          <div className="bd">
            {WHEN_IDS.map((w) => (
              <Bin key={w} t={WHENS[w]} s={String(sorted((t) => t.w === w).length)} at={w} list={sorted((t) => t.w === w)} />
            ))}
          </div>
        ) : (
          <div className="mx">
            {([["11", "Do first", "Soon and important", "#ec7a55"], ["01", "Make time", "Important, not soon", "#e8c480"], ["10", "Be quick", "Soon, less important", "#7fa8e8"], ["00", "Later", "Neither one", "#8a90a4"]] as const).map(([k, n, s, c]) => (
              <Bin key={k} t={n} s={s} a={c} at={k} list={sorted((t) => `${t.w === "now" || t.w === "eve" ? 1 : 0}${t.p < 3 ? 1 : 0}` === k)} />
            ))}
          </div>
        )}
        <EnergyPanel cls="s8" />
      </div>
      {inRow ? null : at ? <Detail key={at.id} t={at} /> : <Card cls="s4"><p className="mu">Pick a to-do to see its steps.</p></Card>}
    </div>
  );
}

const Tick = ({ t }: { t: Task }) => (
  <button type="button" className="ck" aria-label={`Done: ${titleOf(t.t)}`} onClick={() => finish(t)}>
    <i className="hm-bx">
      <Icon n="check" />
    </i>
  </button>
);
const Flag = ({ p }: { p: number }) =>
  p < 3 ? (
    <span className={`fg p${p}`} title={`${PRIO[p - 1]} priority`}>
      <Icon n="flag" />
    </span>
  ) : null;

function TaskLine({ t, on, act, phone }: { t: Task; on: boolean; act: () => void; phone: boolean }) {
  const h = useHome();
  const goal = h.goals.find((g) => g.id === t.g), left = t.st.filter((s) => s[1]).length;
  // A phone gives the words the whole row, so the length goes with the small ones.
  const facts = [phone && lengthWord(t.m / 60), AREAS[t.a].n, t.due && `due ${dueWord(t, h.today)}`, t.rep && `every ${t.rep}`, t.st.length && `${left} of ${t.st.length} steps`, goal && `for ${goal.n}`, isPlaced(h, t.id) && "on the calendar"].filter(Boolean);
  const row = (
    <div className={`tw ${on ? "on" : ""}`} style={css({ "--c": colorOf(t.a) })} onPointerDown={phone ? (e) => swipe(e, { right: () => finish(t), left: () => putOff(t, h.today) }) : undefined}>
      <Tick t={t} />
      <button type="button" className="tb" title={t.t} aria-expanded={on} onClick={act}>
        <b>{titleOf(t.t)}</b>
        <small>{facts.join(", ")}</small>
      </button>
      <Flag p={t.p} />
      {!phone && <em>{lengthWord(t.m / 60)}</em>}
      <button type="button" className="ply" aria-label="Start a timer" onClick={() => startFocus(t)}>
        <Icon n="play" />
      </button>
    </div>
  );
  return phone ? <div className="swh">{row}</div> : row;
}

/** One column of the board, or one corner of the matrix: a to-do dropped on it takes its place in time and weight. */
function Bin({ t, s, at, a, list }: { t: string; s: string; at: string; a?: string; list: Task[] }) {
  const move = (x: Task, to: string) =>
    to in WHENS ? setTask(x.id, { w: to as When }) : setTask(x.id, { w: to[0] === "1" ? (x.w === "eve" ? "eve" : "now") : x.w === "some" ? "some" : "week", p: to[1] === "1" ? (Math.min(2, x.p) as 1 | 2) : 3 });
  return (
    <Card cls="bcol" {...(a && { a })}>
      <div className="hd">
        <h2>{t}</h2>
        <small>{s}</small>
      </div>
      <div className="bz" data-at={at}>
        {list.map((x) => (
          <div
            key={x.id}
            className="tcd"
            style={css({ "--c": colorOf(x.a) })}
            onPointerDown={(e) => {
              if ((e.target as HTMLElement).closest(".ck")) return;
              pickUp(e, e.currentTarget, { over: ".bz", drop: (el) => el?.dataset.at && el.dataset.at !== at && move(x, el.dataset.at) });
            }}
          >
            <Tick t={x} />
            <button type="button" className="tb" onClick={() => pick({ todo: x.id })}>
              <b>{titleOf(x.t)}</b>
              <small>{`${AREAS[x.a].n}, ${lengthWord(x.m / 60)}`}</small>
            </button>
            <Flag p={x.p} />
          </div>
        ))}
      </div>
    </Card>
  );
}

function Detail({ t }: { t: Task }) {
  const h = useHome();
  const c = colorOf(t.a);
  const find = () => {
    const f = firstFit(h, taskLength(t));
    if (!f) return say("No room this week");
    place(t, f[0], f[1]);
  };
  const local = t.due ? new Date(t.due - new Date(t.due).getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : "";
  return (
    <Card k="tdt" cls="s4 tdt" a={c}>
      <div className="hd">
        <span className="hm-tag" style={css({ "--c": c })}>
          <i />
          {AREAS[t.a].n}
        </span>
        <PinButton k={`t:${t.id}`} name={t.t} />
      </div>
      <Words t={t} />
      <div className="sts1">
        {t.st.map((s, i) => (
          <Step key={i} c={c} done={s[1] === 1} on={() => setTask(t.id, { st: t.st.map((x, j) => (j === i ? [x[0], x[1] ? 0 : 1] : x)) })} off={() => setTask(t.id, { st: t.st.filter((_, j) => j !== i) })}>
            {s[0]}
          </Step>
        ))}
        <AddLine sm hint="Add a step" label="Add a step" on={(v) => setTask(t.id, { st: [...t.st, [v, 0]] })} />
      </div>
      <Row t="When">
        <Seg sm label="When" v={t.w} opts={[["now", "Now"], ["eve", "Evening"], ["week", "Week"], ["some", "Someday"]]} on={(w) => setTask(t.id, { w })} />
      </Row>
      <Row t="Due">
        <Field type="datetime-local" v={local} label="Due" on={(v) => v && setDue(t.id, new Date(v).getTime())} />
      </Row>
      <Row t="Priority">
        <Seg sm label="Priority" v={String(t.p) as "1" | "2" | "3"} opts={[["1", "High"], ["2", "Medium"], ["3", "Low"]]} on={(p) => setTask(t.id, { p: Number(p) as 1 | 2 | 3 })} />
      </Row>
      <Row t="Length">
        <Stp less={() => setTask(t.id, { m: Math.max(5, t.m - (t.m > 60 ? 15 : 5)) })} more={() => setTask(t.id, { m: Math.min(480, t.m + (t.m >= 60 ? 15 : 5)) })}>
          {lengthWord(t.m / 60)}
        </Stp>
      </Row>
      <Row t="Repeats">
        <Seg sm label="Repeats" v={t.rep ?? ""} opts={[["", "Never"], ["day", "Day"], ["week", "Week"], ["month", "Month"]]} on={(r) => setTask(t.id, { rep: (r || undefined) as Repeat | undefined })} />
      </Row>
      <Row t="Area">
        <select className="fld" aria-label="Area" value={t.a} onChange={(e) => setTask(t.id, { a: e.target.value as Area })}>
          {AREA_IDS.map((a) => (
            <option key={a} value={a}>
              {AREAS[a].n}
            </option>
          ))}
        </select>
      </Row>
      {h.goals.length > 0 && (
        <Row t="Goal">
          <select className="fld" aria-label="Goal" value={t.g ?? ""} onChange={(e) => setTask(t.id, { g: e.target.value || undefined })}>
            <option value="">None</option>
            {h.goals.map((g) => (
              <option key={g.id} value={g.id}>
                {g.n}
              </option>
            ))}
          </select>
        </Row>
      )}
      <div className="acts low">
        <button type="button" className="bt" onClick={() => startFocus(t)}>
          <Icon n="play" />
          Start
        </button>
        {isPlaced(h, t.id) ? (
          <GoBtn on={() => open("calendar", {})}>On the calendar</GoBtn>
        ) : (
          <button type="button" className="bt q" onClick={find}>
            <Icon n="cal" />
            Find a time
          </button>
        )}
        <GoBtn icon="x" on={() => removeTask(t)}>
          Delete
        </GoBtn>
      </div>
    </Card>
  );
}

/** Everything it says, there to be put right: a tap and he can type. */
function Words({ t }: { t: Task }) {
  const [v, set] = useState(t.t);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => set(t.t), [t.t]);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [v]);
  return (
    <textarea
      ref={box}
      className={`wds ${v.length > TITLE ? "lg" : "big1"}`}
      rows={1}
      value={v}
      maxLength={TEXT_MAX}
      aria-label="What it says"
      onChange={(e) => set(e.target.value)}
      onKeyDown={(e) => {
        if (e.key !== "Enter") return;
        e.preventDefault();
        e.currentTarget.blur();
      }}
      onBlur={() => (v.trim() ? reword(t.id, v) : set(t.t))}
    />
  );
}

/** The timer of the to-do he is on. It keeps time while he looks at other pages. */
export function Focus() {
  const on = useFocus((s) => s.on);
  const t = useHome().tasks.find((x) => x.id === on?.id);
  const [now, tick] = useState(() => Date.now());
  const running = !!on?.ends;
  useEffect(() => {
    if (!running) return;
    tick(Date.now());
    const id = window.setInterval(() => tick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [running, on?.id]);
  const left = on ? Math.max(0, on.ends ? on.ends - now : on.left) : 0;
  useEffect(() => {
    if (on?.ends && left <= 0) {
      useFocus.setState({ on: null });
      say("Time is up. Nice work.");
    }
  }, [on, left]);
  if (!on || !t) return null;
  const s = Math.ceil(left / 1000);
  return (
    <div className="s12">
      <div className="foc" style={css({ "--c": colorOf(t.a) })}>
        <div>
          <Ring v={1 - left / on.total} s={96} w={4} />
          <span className="num">{`${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`}</span>
        </div>
        <div>
          <small>Focus</small>
          <b>{titleOf(t.t)}</b>
          <span className="acr">
            <button type="button" className="bt q" onClick={() => useFocus.setState({ on: on.ends ? { ...on, ends: null, left } : { ...on, ends: Date.now() + on.left } })}>
              {on.ends ? "Pause" : "Resume"}
            </button>
            <GoBtn icon="check" on={() => finish(t)}>
              Done
            </GoBtn>
            <GoBtn icon="x" on={() => useFocus.setState({ on: null })}>
              End
            </GoBtn>
          </span>
        </div>
      </div>
    </div>
  );
}
