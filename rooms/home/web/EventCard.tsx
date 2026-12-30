import { useState, type ReactNode } from "react";
import { guess, useGoogleCalendar, type Cat, type Ev, type GoogleEvent } from "./calendar.ts";
import { addPlan, changeAll, changePlan, dropEvent, moveEvent, ownEvent, removePlan, toGoogle, useHome } from "./data.ts";
import { googleOf, spanOf, type Change, type RepeatWord } from "./google.ts";
import { Icon } from "./icons.tsx";
import { AREAS, AREA_IDS, colorOf } from "./model.ts";
import { css, Go, GoBtn, Row, Seg } from "./parts.tsx";
import { onApple, placeOf, plansOf, wayTo } from "./plans.ts";
import { titleOf } from "./thread.ts";
import { addDays, clock, clockAp, dayKey, daysTo, dayWord, fullDate, hourOf, lengthWord, momentOf, shortDate } from "./time.ts";
import { open, pick, type Draft } from "./ui.ts";

/** One plan opened on the calendar (#1395): what it says, then the form that changes it, and the same form for a new one. */

export const REPEAT_WORDS: ReadonlyArray<readonly [RepeatWord, string]> = [["day", "Every day"], ["workdays", "Every weekday"], ["week", "Every week"], ["two", "Every two weeks"], ["month", "Every month"], ["year", "Every year"]];
const ALERTS: ReadonlyArray<readonly [string, string]> = [["", "Calendar’s usual"], ["-1", "None"], ["0", "At the start"], ["10", "10 min before"], ["30", "30 min before"], ["60", "1 hour before"], ["1440", "1 day before"]];
const CATS: readonly Cat[] = ["busy", ...AREA_IDS];
const GYM = /\b(gym|workout|work out|lifting|training)\b/i;
const nameOf = (c: Cat) => (c === "busy" ? "Busy" : AREAS[c].n);

const hhmm = (at: number) => new Date(at).toTimeString().slice(0, 5);
const toHour = (v: string) => Number(v.slice(0, 2)) + Number(v.slice(3, 5)) / 60;
const isDay = (v: string) => /^2\d{3}-\d{2}-\d{2}$/.test(v);

/** What is being filled in. Both kinds of time are kept, so switching to a whole day and back loses nothing. */
interface Fields {
  n: string;
  c: Cat | null;
  whole: boolean;
  s: number;
  f: number;
  d: string;
  d2: string;
  where: string;
  notes: string;
  alert: number | null;
  repeat: RepeatWord | "";
}
const timesOf = (s: number | string, f: number | string): Pick<Fields, "whole" | "s" | "f" | "d" | "d2"> =>
  typeof s === "string" || typeof f === "string" ? { whole: true, s: momentOf(String(s), 9), f: momentOf(String(s), 10), d: String(s), d2: String(f) } : { whole: false, s, f, d: dayKey(s), d2: dayKey(f) };

interface Can {
  /** Whole days, a place, notes and an alert: only Google holds them. */
  google: boolean;
  repeat: boolean;
  /** Notes with links or pictures in them stay as they are. */
  rich?: boolean;
  /** A money or legal one: only its time. */
  hidden?: boolean;
  series?: boolean;
}

function PlanForm({ first, can, word, id, onSave, onClose }: { first: Fields; can: Can; word: string; id?: string; onSave: (f: Fields, all: boolean) => void; onClose: () => void }) {
  const h = useHome();
  const [f, set] = useState(first), [all, setAll] = useState(false);
  const to = (p: Partial<Fields>) => set((x) => ({ ...x, ...p }));
  const start = (d: string, at: number) => {
    const s = momentOf(d, at);
    to({ s, f: s + (f.f - f.s), d, d2: dayKey(s + (f.f - f.s)) });
  };
  const end = (d: string, at: number) => {
    let e = momentOf(d, at);
    if (e <= f.s) e = momentOf(addDays(dayKey(f.s), at > hourOf(f.s) ? 0 : 1), at);
    to({ f: e, d2: dayKey(e) });
  };
  const long = f.f - f.s > 24 * 3_600_000;
  const kind = f.c ?? guess(f.n);
  const beside = f.whole || all ? [] : clashes(h.cal.day(dayKey(f.s)), hourOf(f.s), Math.min(24, hourOf(f.s) + (f.f - f.s) / 3_600_000), id, first.n);
  const bad = !f.n.trim() || (f.whole && f.d2 < f.d);
  return (
    <form
      className="evf"
      onSubmit={(e) => {
        e.preventDefault();
        if (!bad) onSave({ ...f, n: f.n.trim(), where: f.where.trim(), notes: f.notes.trim() }, all);
      }}
    >
      {can.series && <Seg sm label="Which ones" v={all ? "all" : "one"} opts={[["one", "Only this one"], ["all", "Every one"]]} on={(x) => (setAll(x === "all"), to({ ...pickTimes(first) }))} />}
      {!can.hidden && <input className="fld big1" autoFocus={!h.desk || window.innerWidth >= 760} value={f.n} maxLength={120} placeholder="What is it" aria-label="Name" onChange={(e) => to({ n: e.target.value })} />}
      {can.google && !all && (
        <Row t="Whole day">
          <button type="button" className="sw" aria-label="Whole day" aria-pressed={f.whole} onClick={() => to(f.whole ? { whole: false, s: momentOf(f.d, hourOf(f.s)), f: momentOf(f.d, hourOf(f.s)) + Math.min(f.f - f.s, 23 * 3_600_000) } : { whole: true, d: dayKey(f.s), d2: dayKey(f.f - 1) })}>
            <i />
          </button>
        </Row>
      )}
      {f.whole ? (
        !all && (
          <>
            <Row t="From">
              <input className="fld" type="date" aria-label="First day" value={f.d} onChange={(e) => isDay(e.target.value) && to({ d: e.target.value, d2: addDays(e.target.value, Math.max(0, daysTo(f.d, f.d2))) })} />
            </Row>
            <Row t="To">
              <input className="fld" type="date" aria-label="Last day" value={f.d2} min={f.d} onChange={(e) => isDay(e.target.value) && to({ d2: e.target.value })} />
            </Row>
          </>
        )
      ) : (
        <>
          {!all && (
            <Row t="Day">
              <input className="fld" type="date" aria-label="Day" value={dayKey(f.s)} onChange={(e) => isDay(e.target.value) && start(e.target.value, hourOf(f.s))} />
            </Row>
          )}
          <Row t="Starts">
            <input className="fld" type="time" aria-label="Starts" value={hhmm(f.s)} onChange={(e) => e.target.value && start(dayKey(f.s), toHour(e.target.value))} />
          </Row>
          {long && (
            <Row t="Last day">
              <input className="fld" type="date" aria-label="Last day" value={dayKey(f.f)} onChange={(e) => isDay(e.target.value) && end(e.target.value, hourOf(f.f))} />
            </Row>
          )}
          <Row t="Ends">
            <span className="evl">
              <em>{lengthWord((f.f - f.s) / 3_600_000)}</em>
              <input className="fld" type="time" aria-label="Ends" value={hhmm(f.f)} onChange={(e) => e.target.value && end(long ? dayKey(f.f) : dayKey(f.s), toHour(e.target.value))} />
            </span>
          </Row>
        </>
      )}
      {beside.length > 0 && <p className="mu evb">{besideWords(beside)}</p>}
      {can.repeat && (
        <Row t="Repeats">
          <select className="fld" aria-label="Repeats" value={f.repeat} onChange={(e) => to({ repeat: e.target.value as RepeatWord | "" })}>
            <option value="">No</option>
            {REPEAT_WORDS.filter((r) => can.google || r[0] === "week").map(([k, n]) => (
              <option key={k} value={k}>
                {n}
              </option>
            ))}
          </select>
        </Row>
      )}
      {can.google && !can.hidden && (
        <>
          <Row t="Alert">
            <select className="fld" aria-label="Alert" value={f.alert === null ? "" : String(f.alert)} onChange={(e) => to({ alert: e.target.value === "" ? null : Number(e.target.value) })}>
              {(ALERTS.some((x) => x[0] === String(f.alert ?? "")) ? ALERTS : [...ALERTS, [String(f.alert), `${lengthWord(f.alert! / 60)} before`] as const]).map(([k, n]) => (
                <option key={k} value={k}>
                  {n}
                </option>
              ))}
            </select>
          </Row>
          <input className="fld evp" value={f.where} maxLength={160} placeholder="Place" aria-label="Place" onChange={(e) => to({ where: e.target.value })} />
          {!can.rich && <textarea className="fld evp" rows={2} value={f.notes} maxLength={2000} placeholder="Notes" aria-label="Notes" onChange={(e) => to({ notes: e.target.value })} />}
        </>
      )}
      {!can.hidden && <Kinds c={kind} on={(c) => to({ c })} />}
      <div className="acr">
        <button type="submit" className="bt" disabled={bad}>
          {word}
        </button>
        <button type="button" className="bt q" onClick={onClose}>
          Cancel
        </button>
      </div>
    </form>
  );
}
const pickTimes = ({ whole, s, f, d, d2 }: Fields) => ({ whole, s, f, d, d2 });

const Kinds = ({ c, on }: { c: Cat; on: (c: Cat) => void }) => (
  <div className="fls kinds">
    {CATS.map((k) => (
      <button key={k} type="button" className={c === k ? "on" : ""} aria-label={nameOf(k)} title={nameOf(k)} aria-pressed={c === k} style={css({ "--c": colorOf(k) })} onClick={() => on(k)} />
    ))}
    <span className="mu">{nameOf(c)}</span>
  </div>
);

/** What else is on at that time: not itself, not its own drives, not somebody else's flight. */
export function clashes(day: readonly Ev[], a: number, b: number, id?: string, n = ""): Ev[] {
  const own = new Set([`drive to ${n}`.toLowerCase(), `drive back from ${n}`.toLowerCase()]);
  const theirs = new Set(plansOf(day).filter((p) => p.theirs).map((p) => p.e.id));
  return day.filter((e) => e.id !== id && !theirs.has(e.id) && !own.has(e.n.toLowerCase()) && e.a < b - 0.01 && e.b > a + 0.01);
}
const besideWords = (evs: Ev[]) => `At the same time: ${evs.slice(0, 2).map((e) => `${titleOf(e.n)}, ${clock(e.a)} to ${clockAp(e.b)}`).join(". ")}${evs.length > 2 ? `, and ${evs.length - 2} more` : ""}`;

function Shell({ c, n, children }: { c: Cat; n: string; children: ReactNode }) {
  return (
    <div className="evd" style={css({ "--c": colorOf(c) })}>
      <div className="hd">
        <h2>{n}</h2>
        <button type="button" className="xb" aria-label="Close" onClick={() => pick({ event: null, draft: null })}>
          <Icon n="x" />
        </button>
      </div>
      {children}
    </div>
  );
}

const whenDay = (d: string, today: string) => (dayWord(d, today) === shortDate(d) ? fullDate(d) : `${dayWord(d, today)}, ${shortDate(d)}`);

export function DraftCard({ draft }: { draft: Draft }) {
  const google = useGoogleCalendar((s) => s.state) === "live";
  const first: Fields = { n: draft.n, c: draft.c ?? null, ...timesOf(draft.s, draft.f), where: draft.where ?? "", notes: draft.notes ?? "", alert: draft.alert ?? null, repeat: draft.repeat ?? "" };
  return (
    <Shell c={draft.c ?? guess(draft.n)} n="New">
      <PlanForm
        first={first}
        can={{ google: google || first.whole, repeat: true }}
        word="Add"
        onClose={() => pick({ draft: null })}
        onSave={(f) => {
          const id = addPlan({ n: f.n, ...(f.c && { c: f.c }), ...(f.whole ? { s: f.d, f: f.d2 } : { s: f.s, f: f.f }), ...(f.where && { where: f.where }), ...(f.notes && { notes: f.notes }), ...(f.alert !== null && { alert: f.alert }), ...(f.repeat && { repeat: f.repeat }) });
          if (id) pick({ draft: null, event: id });
        }}
      />
    </Shell>
  );
}

function GoogleCard({ g, id }: { g: GoogleEvent; id: string }) {
  const h = useHome();
  const [edit, setEdit] = useState(false);
  const [s, f] = spanOf(g), d = dayKey(s), n = g.title.trim() || "Busy";
  const c: Cat = (g.kind as Cat | undefined) ?? (n === "Busy" ? "busy" : guess(n));
  if (edit) {
    const first: Fields = { n, c, ...(g.allDay ? timesOf(dayKey(s), dayKey(f)) : timesOf(s, f)), where: g.where ?? "", notes: g.notes ?? "", alert: g.alert ?? null, repeat: "" };
    return (
      <Shell c={c} n="Change it">
        <PlanForm
          id={id}
          first={first}
          can={{ google: true, repeat: !g.series, series: !!g.series, ...(g.rich && { rich: true }), ...(g.hidden && { hidden: true }) }}
          word="Save"
          onClose={() => setEdit(false)}
          onSave={(x, all) => {
            setEdit(false);
            const moved = x.whole !== first.whole || (x.whole ? x.d !== first.d || x.d2 !== first.d2 : x.s !== first.s || x.f !== first.f);
            const words: Change = {
              ...(x.n !== n && { title: x.n }),
              ...(x.where !== first.where && { where: x.where }),
              ...(x.notes !== first.notes && { notes: x.notes }),
              ...(x.c && x.c !== c && { kind: x.c }),
              ...(x.alert !== first.alert && { alert: x.alert }),
            };
            if (all) {
              const shift = Math.round((x.s - first.s) / 60_000), minutes = Math.round((x.f - x.s) / 60_000);
              const what: Change = { ...words, ...(!x.whole && shift !== 0 && { shift }), ...(!x.whole && minutes !== Math.round((first.f - first.s) / 60_000) && { minutes }) };
              if (Object.keys(what).length) changeAll(g.id, what);
              return;
            }
            // A repeat counts from its start, so that goes with it.
            const what: Change = { ...words, ...((moved || x.repeat) && (x.whole ? { start: x.d, end: x.d2 } : { start: x.s, end: x.f })), ...(x.repeat && { repeat: x.repeat }) };
            if (!Object.keys(what).length) return;
            changePlan(g.id, what);
            if (moved) pick({ calDay: x.whole ? x.d : dayKey(x.s) });
          }}
        />
      </Shell>
    );
  }
  const plan = plansOf(h.cal.day(d)).find((p) => p.e.g === g.id), beside = g.allDay || g.lock === "google" ? [] : clashes(h.cal.day(d), hourOf(s), hourOf(s) + (f - s) / 3_600_000, id, n);
  const place = placeOf({ n, ...(g.where && { where: g.where }) }), d2 = dayKey(f);
  return (
    <Shell c={c} n={titleOf(n)}>
      {titleOf(n) !== n && <p className="fw1">{n}</p>}
      <p>
        {whenDay(d, h.today)}
        {d2 !== d && (g.allDay || f - s > 24 * 3_600_000) && ` to ${shortDate(d2)}`}
        <br />
        {g.allDay ? "All day" : `${clockAp(hourOf(s))} to ${clockAp(hourOf(f))}`}
        {g.series && ", repeats"}
        {g.where && (
          <>
            <br />
            {g.where}
          </>
        )}
      </p>
      {plan?.leave != null && <p>{`Leave by ${clockAp(plan.leave)}`}</p>}
      {beside.length > 0 && <p className="mu evb">{besideWords(beside)}</p>}
      {g.notes && <p className="evn">{g.notes}</p>}
      {g.hidden && <p className="mu evb">Money and legal words stay in Google. Its time can be changed here.</p>}
      <div className="acr">
        {g.join && (
          <a className="bt" href={g.join} target="_blank" rel="noreferrer">
            Join the call
          </a>
        )}
        {!g.lock && (
          <button type="button" className="bt q" onClick={() => setEdit(true)}>
            Change
          </button>
        )}
        {place && (
          <a className="go" href={wayTo(place, onApple())} target="_blank" rel="noreferrer">
            Directions
            <Icon n="go" />
          </a>
        )}
        {GYM.test(n) && <Go to="/haven/gym">Open the gym</Go>}
      </div>
      {g.lock ? (
        <p className="mu evb">
          {g.lock === "others" ? "Other people are on this one, so it’s changed in Google. " : "Google keeps this one itself. "}
          {g.link && (
            <a className="go" href={g.link} target="_blank" rel="noreferrer">
              Open it there
              <Icon n="ext" />
            </a>
          )}
        </p>
      ) : (
        <div className="acr evr">
          <GoBtn icon="x" on={() => (removePlan(g.id), pick({ event: null }))}>{g.series ? "Remove this one" : "Remove"}</GoBtn>
          {g.series && <GoBtn icon="x" on={() => (removePlan(g.id, true), pick({ event: null }))}>This and later</GoBtn>}
        </div>
      )}
    </Shell>
  );
}

function OwnCard({ e }: { e: Ev }) {
  const h = useHome();
  const live = useGoogleCalendar((s) => s.state) === "live";
  const [edit, setEdit] = useState(false);
  const own = ownEvent(e.own!);
  if (!own) return null;
  if (edit) {
    return (
      <Shell c={own.c} n="Change it">
        <PlanForm
          id={e.id}
          first={{ n: own.n, c: own.c, ...timesOf(momentOf(e.d, own.a), momentOf(e.d, own.b)), where: "", notes: "", alert: null, repeat: own.weekly ? "week" : "" }}
          can={{ google: false, repeat: true }}
          word="Save"
          onClose={() => setEdit(false)}
          onSave={(f) => {
            setEdit(false);
            const d = dayKey(f.s), a = hourOf(f.s), b = Math.min(24, a + (f.f - f.s) / 3_600_000), weekly = f.repeat === "week";
            // A weekly one keeps its first day unless its weekday was changed.
            const first = own.weekly && weekly && d === e.d ? own.d : d;
            moveEvent(own.id, { n: f.n, c: f.c ?? own.c, d: first, a, b, weekly });
            pick({ event: weekly ? `o-${own.id}@${d}` : `o-${own.id}`, calDay: d });
          }}
        />
      </Shell>
    );
  }
  const beside = clashes(h.cal.day(e.d), e.a, e.b, e.id, e.n);
  return (
    <Shell c={e.c} n={titleOf(e.n)}>
      {titleOf(e.n) !== e.n && <p className="fw1">{e.n}</p>}
      <p>
        {whenDay(e.d, h.today)}
        <br />
        {`${clockAp(e.a)} to ${clockAp(e.b)}`}
        {own.weekly && ", every week"}
      </p>
      {beside.length > 0 && <p className="mu evb">{besideWords(beside)}</p>}
      <p className="mu evb">{own.todo ? "Time for a to-do. Only on the Desk." : "Only on the Desk."}</p>
      <div className="acr">
        <button type="button" className="bt q" onClick={() => setEdit(true)}>
          Change
        </button>
        {own.todo && h.tasks.some((t) => t.id === own.todo) && <GoBtn on={() => open("todos", { todo: own.todo! })}>The to-do</GoBtn>}
        {!own.todo && live && !own.skip.length && <GoBtn icon="cal" on={() => (toGoogle(own.id), pick({ event: null }))}>Put it on Google</GoBtn>}
        {GYM.test(own.n) && <Go to="/haven/gym">Open the gym</Go>}
      </div>
      <div className="acr evr">
        {own.weekly && <GoBtn icon="x" on={() => (dropEvent(own.id, e.d), pick({ event: null }))}>Skip this one</GoBtn>}
        <GoBtn icon="x" on={() => (dropEvent(own.id), pick({ event: null }))}>{own.weekly ? "Remove all" : "Remove"}</GoBtn>
      </div>
    </Shell>
  );
}

/** The card for what is picked: a new plan, one of Google's, or one kept on the Desk. Null when it is on no day. */
export function openCard(draft: Draft | null, event: string | null, find: (id: string) => Ev | undefined): ReactNode {
  if (draft) return <DraftCard key={draft.key} draft={draft} />;
  if (!event) return null;
  if (event.startsWith("o-")) {
    const e = find(event);
    return e ? <OwnCard key={event} e={e} /> : null;
  }
  const gid = googleIdOf(event), g = gid ? googleOf(gid) : null;
  return g ? <GoogleCard key={g.id} g={g} id={event} /> : null;
}
/** Google's own id from the Desk's: "g-abc", or "g-abc-1" for its second day. */
function googleIdOf(event: string): string | null {
  const id = event.slice(2);
  return googleOf(id) ? id : googleOf(id.replace(/-\d+$/, "")) ? id.replace(/-\d+$/, "") : null;
}
