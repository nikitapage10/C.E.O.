import type { ReactNode } from "react";
import { newTrip, removeItem, saveTrip, useHome } from "./data.ts";
import { Icon, type IconName } from "./icons.tsx";
import { packedOf, spentOf, tripDates, type Tick, type Trip, type TripState } from "./model.ts";
import { WayArc } from "./panels.tsx";
import { AddLine, Bar, Card, css, Field, Go, GoBtn, Head, Row, Seg, Step, Title } from "./parts.tsx";
import { PinButton } from "./PinButton.tsx";
import { addDays, DAYS, daysTo, shortDate, weekday } from "./time.ts";
import { pick, say, useUi } from "./ui.ts";

/** Trips: ideas to weigh, booked ones day by day with bookings, packing and budget, and the ones behind him. */

const flip = (l: Tick[], i: number): Tick[] => l.map((x, j) => (j === i ? [x[0], x[1] ? 0 : 1] : x));
const KITS: Array<[string, string[]]> = [
  ["Basics", ["Passport", "Chargers", "Toothbrush", "Medicine"]],
  ["Dive gear", ["Mask", "Dive computer", "Certification card", "Rash guard"]],
  ["Cold weather", ["Thermals", "Shell jacket", "Hat and gloves", "Wool socks"]],
  ["Beach", ["Swimsuit", "Sunscreen", "Sunglasses", "Sandals"]],
  ["Before you go", ["Cat sitter", "Water the plants", "Hold packages"]],
];
const BOOKED: Array<[string, string, IconName]> = [["fly", "Flight", "trip"], ["stay", "Stay", "bed"], ["car", "Car", "car"], ["do", "Activity", "map"], ["doc", "Other", "doc"]];

const LATEST = 6;

export function TripsPage() {
  const h = useHome();
  const { trip, tripFilter, tripTab } = useUi();
  // The ones behind him go back years (Frontier's journal keeps them): the page starts with the latest few, and Past has them all.
  const behind = h.trips.filter((t) => t.st === "Past"), older = new Set(behind.slice(LATEST));
  const list = h.trips.filter((t) => (tripFilter ? t.st === tripFilter : !older.has(t) || t.id === trip));
  const t = list.find((x) => x.id === trip) ?? list[0];
  return (
    <div className="pg">
      <Title t="Trips" sub={h.trips.length ? "" : "Name somewhere, and plan it here."}>
        {h.trips.length > 1 && <Seg<TripState | ""> label="Which trips" v={tripFilter} opts={[["", "All"], ["Booked", "Booked"], ["Idea", "Ideas"], ["Past", "Past"]]} on={(v) => pick({ tripFilter: v })} />}
      </Title>
      <div className="tps s12">
        {list.map((x) => (
          <button key={x.id} type="button" className={x === t ? "on" : ""} style={css({ "--c": x.c })} onClick={() => pick({ trip: x.id, tripTab: "over" })}>
            <small>{x.st}</small>
            <b>{x.n}</b>
            <span>{tripDates(x)}</span>
          </button>
        ))}
        <AddLine sm hint="Somewhere new" label="New trip" on={(n) => pick({ trip: newTrip(n), tripFilter: "", tripTab: "over" })} />
      </div>
      {t && (
        <>
          <div className="hm-pt cp hm-sub">
            <div>
              <h1>{t.n}</h1>
              <p>{tripDates(t)}</p>
            </div>
            <div className="acts">
              {t.st !== "Past" && <Seg label="Part of the trip" v={tripTab} opts={[["over", "Overview"], ["plan", "Day by day"], ["book", "Bookings"], ["pack", "Packing"], ["bud", "Budget"]]} on={(v) => pick({ tripTab: v })} />}
              <PinButton k={`r:${t.id}`} name={t.n} />
            </div>
          </div>
          <Body key={t.id} t={t} tab={t.st === "Past" ? "over" : tripTab} />
        </>
      )}
    </div>
  );
}

function Body({ t, tab }: { t: Trip; tab: ReturnType<typeof useUi.getState>["tripTab"] }): ReactNode {
  const h = useHome();
  const save = (p: Partial<Trip>) => saveTrip({ ...t, ...p });
  if (tab === "plan") return <Days t={t} save={save} />;
  if (tab === "book")
    return (
      <Card k="tb" cls="s12" a={t.c}>
        <Head t="Bookings" />
        {t.bk.map((b, i) => (
          <div key={i} className="fl" style={css({ "--c": t.c })}>
            <Icon n={BOOKED.find((x) => x[0] === b.k)?.[2] ?? "doc"} />
            <b>{b.n}</b>
            <small>{b.s}</small>
            <button type="button" className={`go ${b.done ? "" : "wrn"}`} onClick={() => save({ bk: t.bk.map((x, j) => (j === i ? { ...x, done: x.done ? 0 : 1 } : x)) })}>
              {b.done ? "Booked" : "Not booked"}
            </button>
            <button type="button" className="rmx" aria-label={`Remove ${b.n}`} onClick={() => save({ bk: t.bk.filter((_, j) => j !== i) })}>
              <Icon n="x" />
            </button>
          </div>
        ))}
        <form
          className="cnt"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const n = String(f.get("n") ?? "").trim();
            if (n) save({ bk: [...t.bk, { k: String(f.get("k")), n, s: String(f.get("s") ?? "").trim(), done: 0 }] });
            e.currentTarget.reset();
          }}
        >
          <label>
            Kind
            <select className="fld" name="k">
              {BOOKED.map(([k, n]) => (
                <option key={k} value={k}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label>
            What
            <input className="fld" name="n" maxLength={80} required placeholder="Flight there" />
          </label>
          <label>
            Details
            <input className="fld" name="s" maxLength={120} placeholder="9 AM, seat 12A" />
          </label>
          <button type="submit" className="bt q">
            Add
          </button>
        </form>
      </Card>
    );
  if (tab === "pack") {
    const [n, m] = packedOf(t), left = KITS.filter((k) => !t.pk.some((p) => p.n === k[0]));
    return (
      <Card k="tk" cls="s12" a={t.c}>
        <Head t="Packing">{m > 0 && <span className="mu">{`${n} of ${m}`}</span>}</Head>
        <div className="pk3">
          {t.pk.map((p, i) => {
            const list = (l: Tick[]) => save({ pk: t.pk.map((x, j) => (j === i ? { ...x, l } : x)).filter((x) => x.l.length) });
            return (
              <div key={p.n}>
                <h6 className="gh6">
                  {p.n}
                  <span>{`${p.l.filter((x) => x[1]).length} of ${p.l.length}`}</span>
                </h6>
                {p.l.map((x, j) => (
                  <Step key={j} c={t.c} done={x[1] === 1} on={() => list(flip(p.l, j))} off={() => list(p.l.filter((_, q) => q !== j))}>
                    {x[0]}
                  </Step>
                ))}
                <AddLine sm hint="Add one" label={`Add to ${p.n}`} on={(v) => list([...p.l, [v, 0]])} />
              </div>
            );
          })}
        </div>
        <div className="acts low">
          {left.map(([name, l]) => (
            <button key={name} type="button" className="bt q" onClick={() => save({ pk: [...t.pk, { n: name, l: l.map((x) => [x, 0]) }] })}>
              <Icon n="plus" />
              {name}
            </button>
          ))}
          <Go to="/haven/closet">Pack from the closet</Go>
        </div>
      </Card>
    );
  }
  if (tab === "bud") {
    const [spent, plan] = spentOf(t);
    const set = (i: number, p: Partial<Trip["bd"][number]>) => save({ bd: t.bd.map((x, j) => (j === i ? { ...x, ...p } : x)) });
    return (
      <Card k="bu" cls="s12" a={t.c}>
        <Head t="Budget">{plan > 0 && <span className="mu">{`$${spent.toLocaleString("en-US")} of $${plan.toLocaleString("en-US")}`}</span>}</Head>
        {t.bd.map((b, i) => (
          <div key={i} className="go1 bdr" style={css({ "--c": t.c })}>
            <b>{b.n}</b>
            <span>
              $<Field type="number" v={String(b.spent)} label={`${b.n}, spent`} on={(v) => set(i, { spent: Math.max(0, Number(v) || 0) })} /> of $<Field type="number" v={String(b.plan)} label={`${b.n}, planned`} on={(v) => set(i, { plan: Math.max(0, Number(v) || 0) })} />
              <button type="button" className="rmx" aria-label={`Remove ${b.n}`} onClick={() => save({ bd: t.bd.filter((_, j) => j !== i) })}>
                <Icon n="x" />
              </button>
            </span>
            <Bar v={b.plan ? b.spent / b.plan : 0} />
          </div>
        ))}
        <div className="acts low">
          {["Flights", "Stay", "Car", "Food", "Things to do"].filter((n) => !t.bd.some((b) => b.n === n)).map((n) => (
            <button key={n} type="button" className="bt q" onClick={() => save({ bd: [...t.bd, { n, spent: 0, plan: 0 }] })}>
              <Icon n="plus" />
              {n}
            </button>
          ))}
        </div>
      </Card>
    );
  }
  const left = t.from ? daysTo(h.today, t.from) : null;
  const [n, m] = packedOf(t), [spent, plan] = spentOf(t), booked = t.bk.filter((b) => b.done).length;
  const glance = ([["Packed", n, m, `${n} of ${m}`, "pack"], ["Spent", spent, plan, `$${spent.toLocaleString("en-US")}`, "bud"], ["Booked", booked, t.bk.length, `${booked} of ${t.bk.length}`, "book"]] as const).filter((x) => x[2] > 0);
  return (
    <>
      <Card k="to" cls="s7 rte" a={t.c}>
        <Head t={left !== null && left > 0 && t.st === "Booked" ? `${left} day${left === 1 ? "" : "s"} to go` : t.st === "Past" ? "You went" : "The plan"} />
        {t.way && <WayArc way={t.way} c={t.c} />}
        <Row t="Status">
          <Seg<TripState> sm label="Status" v={t.st} opts={[["Idea", "Idea"], ["Booked", "Booked"], ["Past", "Past"]]} on={(st) => (st === "Booked" && !t.from ? say("Pick the dates first") : save({ st }))} />
        </Row>
        <Row t="Leaves">
          <Field type="date" v={t.from ?? ""} label="Leaves" on={(from) => save({ from, ...(t.to && t.to < from && { to: from }) })} />
        </Row>
        <Row t="Back">
          <Field type="date" v={t.to ?? ""} label="Back" on={(to) => (t.from && to < t.from ? say("That is before you leave") : save({ to }))} />
        </Row>
        <Row t="From and to">
          <span className="ft">
            <Field v={t.way?.[0] ?? ""} label="From" hint="From" on={(a) => save({ way: [a, t.way?.[1] ?? t.n] })} />
            <Field v={t.way?.[1] ?? ""} label="To" hint="To" on={(b) => save({ way: [t.way?.[0] || "Home", b] })} />
          </span>
        </Row>
        <div className="acr">
          <GoBtn icon="x" on={() => removeItem(`trip:${t.id}`, t.n)}>
            Remove
          </GoBtn>
        </div>
      </Card>
      <div className="s5 colm">
        {glance.length > 0 && (
          <Card k="tq" cls="s12">
            <Head t="At a glance" />
            {glance.map(([name, a, b, s, to]) => (
              <button key={name} type="button" className="glc" style={css({ "--c": t.c })} onClick={() => pick({ tripTab: to })}>
                <b>{name}</b>
                <span>{s}</span>
                <Bar v={a / b} />
              </button>
            ))}
          </Card>
        )}
        {t.st !== "Past" && (
          <Card k="tn" cls="s12" a={t.c}>
            <Head t="Next steps" />
            {t.todo.map((x, i) => (
              <Step key={i} c={t.c} done={x[1] === 1} on={() => save({ todo: flip(t.todo, i) })} off={() => save({ todo: t.todo.filter((_, j) => j !== i) })}>
                {x[0]}
              </Step>
            ))}
            {!t.todo.length && (
              <GoBtn icon="wand" on={() => save({ todo: [["Choose the dates", 0], ["Ask for the time off", 0], ["Watch the flight price", 0], ["Book the first night", 0]] })}>
                Start with the usual four
              </GoBtn>
            )}
            <AddLine sm hint="Add a step" label="Add a step" on={(v) => save({ todo: [...t.todo, [v, 0]] })} />
          </Card>
        )}
        {t.st === "Idea" && (
          <Card k="tw" cls="s12" a={t.c}>
            <Head t="Ways to do it" />
            {t.op.map((x, i) => (
              <Step key={i} c={t.c} done={x[1] === 1} on={() => save({ op: t.op.map((q, j) => [q[0], j === i && !x[1] ? 1 : 0]) })} off={() => save({ op: t.op.filter((_, j) => j !== i) })}>
                {x[0]}
              </Step>
            ))}
            <AddLine sm hint="Add an option, then pick one" label="Add an option" on={(v) => save({ op: [...t.op, [v, 0]] })} />
          </Card>
        )}
      </div>
    </>
  );
}

function Days({ t, save }: { t: Trip; save: (p: Partial<Trip>) => void }) {
  if (!t.from) return (
    <Card cls="s12">
      <p className="mu">Pick the dates on Overview, and every day gets its own line here.</p>
    </Card>
  );
  const n = Math.min(31, daysTo(t.from, t.to ?? t.from) + 1);
  return (
    <Card k="ti" cls="s12 itn" a={t.c}>
      {Array.from({ length: n }, (_, i) => {
        const d = addDays(t.from!, i), day = t.it.find((x) => x.d === d) ?? { d, n: "", l: [] };
        const put = (p: Partial<typeof day>) => save({ it: [...t.it.filter((x) => x.d !== d), { ...day, ...p }].filter((x) => x.n || x.l.length).sort((a, b) => a.d.localeCompare(b.d)) });
        return (
          <div key={d} className="itd">
            <div>
              <b>{`${DAYS[weekday(d)]} ${shortDate(d)}`}</b>
              <Field v={day.n} label={`Name for ${shortDate(d)}`} hint={i ? "Name the day" : "Fly out"} on={(x) => put({ n: x })} />
            </div>
            <div>
              {day.l.map(([time, what], j) => (
                <p key={j}>
                  <em>{time}</em>
                  {what}
                  <button type="button" className="rmx" aria-label={`Remove ${what}`} onClick={() => put({ l: day.l.filter((_, q) => q !== j) })}>
                    <Icon n="x" />
                  </button>
                </p>
              ))}
              <AddLine
                sm
                hint="9:00 Museum"
                label={`Add to ${shortDate(d)}`}
                on={(v) => {
                  const m = /^(\d{1,2}(?::\d{2})?\s?(?:am|pm)?)\s+(.+)$/i.exec(v);
                  put({ l: [...day.l, m ? [m[1]!, m[2]!] : ["", v]] });
                }}
              />
            </div>
          </div>
        );
      })}
    </Card>
  );
}
