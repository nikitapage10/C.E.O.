import { useState } from "react";
import { newGoal, removeItem, saveGoal, useHome } from "./data.ts";
import { AREAS, AREA_IDS, colorOf, goalPct, nextStep, paceOf, rateOf, type Area, type Goal } from "./model.ts";
import { GoalControls, Pace } from "./panels.tsx";
import { AddLine, Card, Chp, css, Field, GoBtn, Ring, Row, Title } from "./parts.tsx";
import { PinButton } from "./PinButton.tsx";
import { isOnHome } from "./layout.ts";
import { shortDate } from "./time.ts";
import { open, pick, useUi } from "./ui.ts";

/** Goals: each with its line toward its date, its steps, and the to-dos and habits that feed it. */
export function GoalsPage() {
  const h = useHome();
  const { area, goal } = useUi();
  const list = h.goals.filter((g) => !area || g.a === area);
  const at = list.find((g) => g.id === goal) ?? list[0];
  return (
    <div className="pg">
      <Title t="Goals" sub={area ? `${AREAS[area].n} only.` : h.goals.length ? `${h.goals.length} on the go.` : "What are you working toward?"} />
      <div className="flt s12">
        <div className="fls">
          <Chp on={!area} act={() => pick({ area: null })}>
            All
          </Chp>
          {AREA_IDS.map((a) => (
            <Chp key={a} c={colorOf(a)} on={area === a} act={() => pick({ area: area === a ? null : a })}>
              {AREAS[a].n}
            </Chp>
          ))}
        </div>
      </div>
      <Card k="gls" cls="s4 gls">
        {list.map((g) => (
          <button key={g.id} type="button" className={`glr ${g === at ? "on" : ""}`} style={css({ "--c": colorOf(g.a) })} onClick={() => pick({ goal: g.id })}>
            <span className="rg2">
              <Ring v={goalPct(g) / 100} s={50} w={3.4} />
              <em>{goalPct(g)}</em>
            </span>
            <span>
              <b>{g.n}</b>
              <small>{`${paceOf(g, h.today)}${isOnHome(h.arranged, `g:${g.id}`) ? ", on Home" : ""}`}</small>
            </span>
          </button>
        ))}
        <AddLine sm hint="Start a new goal" label="Start a new goal" on={(n) => pick({ goal: newGoal(n, area ?? "mind", h.today) })} />
      </Card>
      {at ? (
        <Detail key={at.id} g={at} />
      ) : (
        <Card cls="s8">
          <h2 className="big1">Nothing here yet</h2>
          <p className="mu">Name one on the left. Give it a number to reach, or a few steps, and a date if it has one.</p>
        </Card>
      )}
    </div>
  );
}

function Detail({ g }: { g: Goal }) {
  const h = useHome();
  const [counting, setCounting] = useState(false);
  const c = colorOf(g.a), next = nextStep(g);
  const save = (p: Partial<Goal>) => saveGoal({ ...g, ...p }, h.today);
  const tasks = h.tasks.filter((t) => t.g === g.id), habits = h.habits.filter((x) => x.g === g.id);
  const num = g.num;
  return (
    <Card k="gd" cls="s8 gdt" a={c}>
      <div className="hd">
        <span className="hm-tag" style={css({ "--c": c })}>
          <i />
          {AREAS[g.a].n}
        </span>
        <PinButton k={`g:${g.id}`} name={g.n} />
      </div>
      <Field big v={g.n} label="Goal" on={(n) => n && save({ n })} />
      <Field v={g.q} label="Why it matters" hint="Why it matters" on={(q) => save({ q })} />
      <div className="trio">
        <p>
          <b className="num">{`${goalPct(g)}%`}</b>there
        </p>
        <p>
          <b className="num">{paceOf(g, h.today)}</b>pace
        </p>
        <p>
          <b className="num">{g.by ? shortDate(g.by) : "None"}</b>target date
        </p>
      </div>
      <Pace g={g} today={h.today} />
      <div className="axx">
        <span>{shortDate(g.start)}</span>
        <span>{g.by ? shortDate(g.by) : "Next month"}</span>
      </div>
      {(num || g.ms.length > 0) && <GoalControls g={g} />}
      {!num && <AddLine sm hint="Add a step" label="Add a step" on={(t) => save({ ms: [...g.ms, [t, 0]] })} />}
      {!num && !g.ms.length && !counting && (
        <GoBtn icon="plus" on={() => setCounting(true)}>
          Or count toward a number
        </GoBtn>
      )}
      {(num || counting) && (
        <form
          className="cnt"
          key={`${num?.want}-${num?.unit}-${num?.step}`}
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget), want = Number(f.get("want"));
            if (want > 0) save({ num: { have: num?.have ?? 0, want, unit: String(f.get("unit") ?? "").slice(0, 40), step: Math.max(0.01, Number(f.get("step")) || 1) } });
            setCounting(false);
          }}
        >
          <label>
            Reach
            <input className="fld" name="want" type="number" min="1" step="any" required defaultValue={num?.want ?? ""} />
          </label>
          <label>
            Of what
            <input className="fld" name="unit" maxLength={40} placeholder="sessions" defaultValue={num?.unit ?? ""} />
          </label>
          <label>
            One tap adds
            <input className="fld" name="step" type="number" min="0.01" step="any" defaultValue={num?.step ?? 1} />
          </label>
          <button type="submit" className="bt q">
            Save
          </button>
        </form>
      )}
      <Row t="Target date">
        <Field type="date" v={g.by ?? ""} label="Target date" on={(by) => save({ by })} />
      </Row>
      <Row t="Area">
        <select className="fld" aria-label="Area" value={g.a} onChange={(e) => save({ a: e.target.value as Area })}>
          {AREA_IDS.map((a) => (
            <option key={a} value={a}>
              {AREAS[a].n}
            </option>
          ))}
        </select>
      </Row>
      <div className="g2">
        <div>
          <h6 className="gh6">Next step</h6>
          <p className="nxs">{next ?? tasks[0]?.t ?? (goalPct(g) >= 100 ? "You did it." : "Add the first one.")}</p>
          {tasks.map((t) => (
            <button key={t.id} type="button" className="lnk" style={css({ "--c": colorOf(t.a) })} onClick={() => open("todos", { todo: t.id, todoView: "list", todoFilter: "" })}>
              <i />
              {t.t}
              <em>{`${t.m} min`}</em>
            </button>
          ))}
        </div>
        <div>
          <h6 className="gh6">Habits that feed it</h6>
          {habits.map((x) => (
            <button key={x.id} type="button" className="lnk" style={css({ "--c": colorOf(x.a) })} onClick={() => open("habits", { habit: x.id })}>
              <i />
              {x.n}
              <em>{`${rateOf(h.items, x, h.today) ?? 0}%`}</em>
            </button>
          ))}
          {!habits.length && <p className="mu">None yet. A habit can name its goal.</p>}
        </div>
      </div>
      <div className="acr">
        <GoBtn icon="x" on={() => removeItem(`goal:${g.id}`, g.n)}>
          Remove
        </GoBtn>
      </div>
    </Card>
  );
}
