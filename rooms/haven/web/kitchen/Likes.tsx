import { useState } from "react";
import type { MealsFile } from "../meals.ts";
import { low } from "./cooking.js";
import { Drawer } from "./Shop.tsx";
import type { Meals } from "./useMeals.ts";

/** What the planner goes by: the protein goal, what he won't eat, weekends, and the dishes he's passed on. */
export function Likes({ f, meals, onClose }: { f: MealsFile; meals: Meals; onClose: () => void }) {
  const [term, setTerm] = useState("");
  const goal = f.profile.proteinGoal;
  const passed = f.catalog.filter((m) => m.passed);
  return (
    <Drawer title="What you like" onClose={onClose}>
      <h3>Protein goal</h3>
      <div className="step">
        <button type="button" aria-label="Lower the protein goal" disabled={goal <= 40} onClick={() => meals.edit({ op: "goal", protein: goal - 10 })}>
          −
        </button>
        <b>{goal}</b>
        <button type="button" aria-label="Raise the protein goal" disabled={goal >= 400} onClick={() => meals.edit({ op: "goal", protein: goal + 10 })}>
          +
        </button>
        <span className="hint">grams a day, with {low(f.profile.topUp.text)}</span>
      </div>
      <h3>Weekends</h3>
      <button type="button" className="o" aria-pressed={f.profile.orderIn.weekends} onClick={() => meals.edit({ op: "order-in", weekends: !f.profile.orderIn.weekends })}>
        <span>Order in on Saturday and Sunday</span>
        <small>{f.profile.orderIn.weekends ? "Yes" : "No"}</small>
      </button>
      <h3>Never plan</h3>
      {f.profile.avoid.map((a) => (
        <button key={a.term} type="button" className="o" onClick={() => meals.edit({ op: "unavoid", term: a.term }, `${a.term} is allowed again`)}>
          <span>
            {a.term}
            {a.unless ? <small> unless there's {a.unless}</small> : null}
          </span>
          <small>Allow it</small>
        </button>
      ))}
      <form
        className="ask"
        onSubmit={(e) => {
          e.preventDefault();
          const t = term.trim().toLowerCase();
          if (t.length < 2) return;
          meals.edit({ op: "avoid", term: t }, `No more ${t}`);
          setTerm("");
        }}
      >
        <input value={term} maxLength={40} aria-label="Something you won't eat" placeholder="Something you won't eat" onChange={(e) => setTerm(e.target.value)} />
        <button type="submit">Add</button>
      </form>
      {passed.length ? (
        <>
          <h3>Dishes you passed on</h3>
          {passed.map((m) => (
            <button key={m.id} type="button" className="o" onClick={() => meals.edit({ op: "pass", meal: m.id, passed: false }, `${m.name} is back in the rack`)}>
              <span>{m.name}</span>
              <small>Bring it back</small>
            </button>
          ))}
        </>
      ) : null}
    </Drawer>
  );
}
