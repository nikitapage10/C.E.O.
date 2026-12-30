import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useSkippy } from "@ceo/desk/skippy/chat.ts";
import { useScreenContext } from "@ceo/engine/web/screen.ts";
import { DAY_NAME, dayProtein, type Course, type MealEdit, type MealsFile } from "../meals.ts";
import { heatEdit, looseOf, portionsEdit, servedOf, shopName, sizeEdit, subEdits, SIZES } from "./book.ts";
import { amount, bowlOf, drawn, groupsOf, HOTTEN, lines, low, macros, picsOf, say, standIns, type Line, type Plan, type StandIn } from "./cooking.js";
import type { Rect } from "./dish3d.js";
import { hear } from "./hear.ts";
import { isStill, Plate, useStone } from "./Plate.tsx";
import { dishStage, scenesOf } from "./stage.ts";
import { useHandheld } from "./handheld.ts";
import { EATEN, placeKey, places, stove } from "./places.ts";
import { Sheet } from "./Sheet.tsx";
import type { Look } from "./Table.tsx";
import { Timers } from "./Timers.tsx";
import { clockWords, hush, running, startTimer, stopTimer, useTimers } from "./timers.ts";
import { useEar } from "./useEar.ts";
import type { Meals } from "./useMeals.ts";
import { useWakeLock } from "./useWakeLock.ts";
import { eaters, houseOf, usedUp } from "./week.ts";

/**
 * One view from "what's in it" to "Eat." The left side acts the step out (dish3d.js), numbered like the lines beside
 * it. Portions, size, heat and any ingredient can change at any point: the plan changes with it, and every amount,
 * line and scene from there on is written again.
 */

const HEAT = ["Mild", "Medium", "Hot"];
const SHOW = ["base", "prot", "sides", "egg", "gar"];
const EASE = "cubic-bezier(.16,1,.3,1)";

export function Cook({ f, look, from, meals, onClose, onPlan }: { f: MealsFile; look: Look; from?: DOMRect; meals: Meals; onClose: () => void; onPlan: (meal: string) => void }) {
  const placed = "i" in look ? look : null;
  const slot = placed ? f.week?.slots[placed.i] : undefined;
  const [loose, setLoose] = useState<Plan | null>(null);
  const served = useMemo(() => {
    if (placed) return slot ? servedOf(f, slot, placed.course) : null;
    const meal = f.catalog.find((m) => m.id === (look as { meal: string }).meal);
    if (!meal) return null;
    const s = looseOf(f, meal);
    return loose ? { ...s, plan: loose } : s;
  }, [f, look, placed, slot, loose]);
  // The dish went away while it was open (Skippy cleared the night, or Undo did): back to the table.
  const gone = !served;
  useEffect(() => {
    if (gone) onClose();
  }, [gone, onClose]);
  return served ? <Cooking key={served.recipe.id} f={f} look={look} from={from} meals={meals} onClose={onClose} onPlan={onPlan} recipe={served.recipe} plan={served.plan} setLoose={setLoose} /> : null;
}

function Cooking({ f, look, from, meals, onClose, onPlan, recipe: r, plan, setLoose }: { f: MealsFile; look: Look; from?: DOMRect; meals: Meals; onClose: () => void; onPlan: (meal: string) => void; recipe: NonNullable<ReturnType<typeof servedOf>>["recipe"]; plan: Plan; setLoose: (p: Plan) => void }) {
  const placed = "i" in look ? look : null;
  const slot = placed ? f.week!.slots[placed.i]! : null;
  const course = placed?.course ?? "dinner";
  const place = placeKey(f.week?.start, placed, r.id);
  const phone = useHandheld();
  /** On a phone everything that can change sits in one sheet, so the step keeps the screen. */
  const [adjust, setAdjust] = useState(false);
  const groups = useMemo(() => groupsOf(r, plan), [r, plan]);
  const n = groups.length;
  const [step, setStep] = useState(() => Math.max(placed?.cook ? 1 : 0, places.get(place) ?? 0));
  const at = Math.min(step, n + 1);
  const g = groups[at - 1];
  const [swap, setSwap] = useState<string | null>(null);
  const [kept, setKept] = useState(false);
  /** The one line that's playing alone, or null for the whole step. */
  const [solo, setSolo] = useState<number | null>(null);
  const L = useMemo(() => lines(r, plan), [r, plan]);
  const M = useMemo(() => macros(r, plan), [r, plan]);
  const house = useMemo(() => houseOf(f), [f]);
  const meal = f.catalog.find((m) => m.id === r.id)!;
  const cooking = at > 0;
  // The phone may drop the page while the pan is on. Opening the kitchen again lands right back here.
  const on = cooking && at <= n && placed && f.week ? `${f.week.start}|${placed.i}|${placed.course}` : null;
  useEffect(() => {
    const [week, i, c] = on?.split("|") ?? [];
    if (week) stove.set({ week, i: Number(i), course: c as Course });
    else stove.set(null);
  }, [on, at]);
  const stone = useStone();
  useWakeLock();

  /** A wet thumb often lands twice. The big button waits a moment after each press, so no step goes by unseen. */
  const pressed = useRef(0);
  const press = () => {
    const now = performance.now();
    if (now - pressed.current < 350) return;
    pressed.current = now;
    if (at > n) finish();
    else go(at + 1);
  };
  const go = useCallback(
    (to: number) => {
      const k = Math.max(0, Math.min(n + 1, to));
      places.set(place, k);
      setStep(k);
      setSwap(null);
      setSolo(null);
    },
    [n, place],
  );

  useScreenContext({
    room: "haven",
    tab: "Kitchen",
    item: slot ? `${DAY_NAME[slot.day]}'s ${course}` : "A dish",
    stage: at === 0 ? "what's in it" : at > n ? "cook mode, done" : `cook mode, step ${at} of ${n}`,
    fields: { week: f.week?.start ?? "", ...(slot && { day: slot.day, course }), step: String(at) },
    private: { meal: r.name, portions: String(plan.n), ingredients: L.filter((l) => !l.out).map((l) => `${l.text} ${l.now}`), ...(g && { now: g.lines.map((x) => plain(x.t, L)) }) },
  });

  /* ── changes ── */
  const edit = (edits: MealEdit | MealEdit[]) => meals.edit(edits);
  const setN = (k: number) => {
    const v = Math.max(1, Math.min(6, k));
    if (slot) edit(portionsEdit(slot.day, course, v, cooking));
    else setLoose({ ...plan, n: v });
  };
  const setSize = (v: number) => (slot ? edit(sizeEdit(slot.day, course, v, cooking)) : setLoose({ ...plan, size: v }));
  const setHeat = (v: number) => (slot ? edit(heatEdit(slot.day, course, v, cooking)) : setLoose({ ...plan, heat: v }));
  const setSub = (name: string, to: StandIn | "out" | null) => {
    const l = L.find((x) => x.name === name)!;
    if (slot) {
      const all = subEdits(f, slot, course, name, to, cooking);
      // Out of it, halfway through cooking: then it's out of the house too.
      if (to === "out" && cooking && house.level(l.now) > 0) all.push({ op: "stock", set: { [shopName(l.now).toLowerCase()]: 0 } });
      edit(all);
    } else {
      const sub = { ...plan.sub };
      if (to) sub[name] = to;
      else delete sub[name];
      setLoose({ ...plan, sub });
    }
    setSwap(null);
    meals.say(to === "out" ? `No ${low(l.name)}. The steps and amounts are updated` : to ? `${to.to} instead of ${low(l.name)}` : `Back to ${low(l.name)}`);
  };
  const told = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const input = e.currentTarget.elements.namedItem("said") as HTMLInputElement;
    const text = input.value.trim();
    if (!text) return;
    input.value = "";
    input.blur();
    setAdjust(false);
    tell(text, () => {
      // Past what the counter knows: Skippy hears the whole thing, with the step on screen for context.
      useSkippy.getState().setOpen(true);
      void useSkippy.getState().send(text);
    });
  };
  /** Something said about this dish, typed or out loud. What the counter can't do itself goes on. */
  const tell = (text: string, beyond: () => void) => {
    const h = hear(text, L, plan.heat);
    if (h.go) return go(at + h.go);
    if (!h.did.length) return beyond();
    if (h.timer) startTimer("Timer", h.timer);
    if (slot) {
      const all: MealEdit[] = [...h.subs.flatMap((x) => subEdits(f, slot, course, x.name, x.to, cooking))];
      if (h.n) all.push(portionsEdit(slot.day, course, h.n, cooking));
      if (h.heat !== undefined) all.push(heatEdit(slot.day, course, h.heat, cooking));
      if (all.length) edit(all);
    } else setLoose({ ...plan, ...(h.n && { n: h.n }), ...(h.heat !== undefined && { heat: h.heat }), sub: { ...plan.sub, ...Object.fromEntries(h.subs.map((x) => [x.name, x.to])) } });
    meals.say(`Done: ${h.did.join(", ")}`);
  };
  /** One tap after eating, and the planner knows: a dish he liked comes first next time, one he didn't stays away. */
  const term = r.name.toLowerCase();
  const loves = f.profile.likes.includes(term);
  const was = meal.passed ? "no" : loves ? "yes" : null;
  const [again, setAgain] = useState<"yes" | "no" | null>(was);
  const rate = (v: "yes" | "no") => setAgain((a) => (a === v ? null : v));
  const verdict = (): MealEdit[] => {
    if (again === was) return [];
    return [
      ...((again === "yes") !== loves ? [{ op: "like" as const, term, liked: again === "yes" }] : []),
      ...((again === "no") !== meal.passed ? [{ op: "pass" as const, meal: r.id, passed: again === "no", ...(slot && again === "no" && { eaten: { day: slot.day, course } }) }] : []),
    ];
  };
  const finish = () => {
    if (slot) {
      const used = usedUp(f, slot.day, course);
      if (Object.keys(used).length) edit({ op: "stock", set: used });
    }
    const told = verdict();
    if (told.length) {
      edit(told);
      meals.say(again === "yes" ? "It comes first next time" : again === "no" ? "It won't be planned again. What you like brings it back" : "Noted");
    }
    if (slot) places.set(place, EATEN);
    else places.delete(place);
    onClose();
  };

  /* ── hands-free ── */
  const ear = useEar((o) => {
    if (o.do === "next") return at > n ? finish() : go(at + 1);
    if (o.do === "back") return go(at - 1);
    if (o.do === "tell") return tell(o.text, () => void ear.ask(o.text));
    if (o.do === "hush") return void hush();
    if (o.do === "read") return void ear.say(g ? g.lines.map((x) => plain(x.t, L)).join(" ") : at === 0 ? `${r.name}. ${r.min} minutes. Say next to start.` : "Eat.");
    if (o.do === "left") {
      const t = running()[0];
      const s = t ? Math.max(0, Math.round((t.end - Date.now()) / 1000)) : 0;
      return void ear.say(!t ? "Nothing is on the timer." : s < 60 ? `${s} seconds left on ${low(t.what)}.` : `${Math.round(s / 60)} ${Math.round(s / 60) === 1 ? "minute" : "minutes"} left on ${low(t.what)}.`);
    }
    if ("minutes" in o) return startTimer("Timer", o.minutes);
    // "Start the timer" is the first one on this step that isn't running yet.
    const [what, m] = g?.lines.flatMap((x) => x.timers).find(([w]) => !running().some((t) => t.what === w)) ?? [];
    if (what && m) startTimer(what, m);
    else void ear.say("This step has no timer. Say how many minutes.");
  });

  /* ── keys ── */
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (/input|textarea/i.test((e.target as HTMLElement).tagName)) return;
      if (e.key === "Escape") {
        e.stopPropagation();
        if (swap) setSwap(null);
        else if (adjust) setAdjust(false);
        else onClose();
      }
      if (!swap && e.key === "ArrowRight") go(at + 1);
      if (!swap && e.key === "ArrowLeft") go(at - 1);
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [swap, adjust, at, go, onClose]);

  const hot = L.some((l) => !l.out && (HOTTEN.has(l.now) || /chil|chipotle|sriracha/i.test(l.now)));
  const hint = low(L.find((l) => l.role === "side" && !l.out)?.now ?? L.find((l) => l.role === "more" && !l.out)?.now ?? "garlic");
  const next = groups[at];
  const chips = (t: string): ReactNode[] =>
    t
      .split(/(\{[^}]+\}[.,]?)/)
      .filter(Boolean)
      .map((x, k) => {
        const m = /^\{([^}~]+)(~?)\}([.,]?)$/.exec(x);
        const l = m ? L.find((y) => y.name === m[1]) : undefined;
        if (!m) return <span key={k}>{x}</span>;
        if (!l) return <span key={k}>{low(m[1]!) + m[3]}</span>;
        const w = m[2] ? low(l.now) : say(l);
        const word = (
          <button key={k} type="button" className={l.was ? "new" : ""} onClick={() => setSwap(l.name)}>
            {k ? w : w[0]!.toUpperCase() + w.slice(1)}
          </button>
        );
        // A comma or a full stop stays with its word, never at the start of a line.
        return m[3] ? (
          <span key={k} className="ends">
            {word}
            {m[3]}
          </span>
        ) : (
          word
        );
      });

  const ask = (
    <form className="ask" onSubmit={told}>
      <input name="said" autoComplete="off" aria-label="Tell Skippy what changed" placeholder={`Tell Skippy: no ${hint}, make it for 3`} />
      <button type="submit">Tell</button>
    </form>
  );
  const changed = Object.keys(plan.sub);
  const scr = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!scr.current) return;
    scr.current.scrollTop = 0;
    if (!isStill()) scr.current.firstElementChild?.animate([{ opacity: 0, transform: "translateY(14px)" }, { opacity: 1, transform: "none" }], { duration: 420, easing: EASE });
  }, [at]);
  /* A phone on the counter is read from a step back: the lines are as large as this step allows with its picture. */
  const ck = useRef<HTMLDivElement>(null);
  const timers = useTimers();
  const clocks = timers.length;
  useLayoutEffect(() => {
    const el = ck.current;
    if (!el) return;
    const fit = () => {
      el.style.removeProperty("--do");
      el.toggleAttribute("data-big", false);
      const list = scr.current;
      if (!phone || !g || !list) return;
      el.toggleAttribute("data-big", true);
      for (const px of [30, 28, 26, 24, 22]) {
        el.style.setProperty("--do", `${px}px`);
        // Its own height, not scrollHeight: the lines are still sliding in, and that counts as overflow.
        if ((list.firstElementChild as HTMLElement).offsetHeight + 12 <= list.clientHeight) return;
      }
      el.style.removeProperty("--do");
      el.toggleAttribute("data-big", false);
    };
    fit();
    void document.fonts?.ready.then(fit);
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [phone, g, clocks, L]);

  /* A swipe turns the page. The very edges are left to the phone's own back gesture. */
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const dial = (
    <>
      <div>
        <small>Portions</small>
        <span className="step">
          <button type="button" aria-label="One fewer" disabled={plan.n < 2} onClick={() => setN(plan.n - 1)}>
            −
          </button>
          <b>{plan.n}</b>
          <button type="button" aria-label="One more" disabled={plan.n > 5} onClick={() => setN(plan.n + 1)}>
            +
          </button>
        </span>
      </div>
      <div>
        <small>Each one</small>
        <span className="seg">
          {SIZES.map(([v, w]) => (
            <button key={v} type="button" aria-pressed={plan.size === v} onClick={() => setSize(v)}>
              {w}
            </button>
          ))}
        </span>
      </div>
      {hot ? (
        <div>
          <small>Heat</small>
          <span className="seg">
            {HEAT.map((w, k) => (
              <button key={w} type="button" aria-pressed={plan.heat === k} onClick={() => setHeat(k)}>
                {w}
              </button>
            ))}
          </span>
        </div>
      ) : null}
    </>
  );
  const ingredients = (
    <ul className="ings">
      {L.map((l) => {
        const st = house.level(l.now);
        return (
          <li key={l.name}>
            <button type="button" className={l.out ? "out" : st === 0 ? "miss" : ""} onClick={() => setSwap(l.name)}>
              <span>{l.out ? "" : l.text}</span>
              <span>{l.now}</span>
              <small>{l.out ? "left out" : st === 0 ? "to buy" : l.was ? `for ${low(l.was)}` : st === 1 ? "low" : ""}</small>
            </button>
          </li>
        );
      })}
    </ul>
  );
  const swapped = swap ? L.find((l) => l.name === swap) : undefined;

  return createPortal(
    <div data-room="haven" className="kt kt-over" style={{ ["--stone" as string]: stone }}>
      <div className="cook" role="dialog" aria-modal="true" aria-label={`Cooking ${r.name}`}>
        <div
          className="ck"
          ref={ck}
          onTouchStart={(e) => {
            const t = e.touches[0]!;
            swipe.current = phone && !swap && !adjust && e.touches.length === 1 && t.clientX > 28 && t.clientX < window.innerWidth - 28 ? { x: t.clientX, y: t.clientY } : null;
          }}
          onTouchEnd={(e) => {
            const from = swipe.current;
            swipe.current = null;
            if (!from) return;
            const dx = e.changedTouches[0]!.clientX - from.x;
            if (Math.abs(dx) > 64 && Math.abs(dx) > 2 * Math.abs(e.changedTouches[0]!.clientY - from.y)) go(at + (dx < 0 ? 1 : -1));
          }}
        >
          <div className="ckt">
            <button type="button" className="x" onClick={onClose}>
              Close
            </button>
            <div className="prog">
              {[...Array(n + 1).keys()].map((k) => (
                <button key={k} type="button" className={k === at ? "at" : k < at ? "did" : ""} aria-label={k ? `Step ${k}` : "What's in it"} aria-current={k === at ? "step" : undefined} onClick={() => go(k)} />
              ))}
            </div>
            {phone ? (
              at <= n ? (
                <button type="button" className="x adj" aria-haspopup="dialog" onClick={() => setAdjust(true)}>
                  Adjust
                </button>
              ) : null
            ) : (
              <span className="eat">{slot ? `${DAY_NAME[slot.day]} ${course}` : ""}</span>
            )}
          </div>
          <Stage
            meal={meal}
            from={from}
            recipe={r}
            plan={plan}
            at={at}
            solo={solo}
            onSolo={setSolo}
            dial={phone ? null : dial}
          />
          {ear.line ? (
            <button type="button" className={`earline is-${ear.line.from}`} role="status" onClick={ear.hide}>
              {ear.line.text}
            </button>
          ) : null}
          <div className="side">
            <div className="scr" ref={scr}>
              {at === 0 ? (
                <div className="mid">
                  <h2>{r.name}</h2>
                  <Facts min={r.min} M={M} />
                  <p className="blurb">{r.say}</p>
                  {phone ? (
                    <div className="serves">
                      <small>Portions</small>
                      <span className="step">
                        <button type="button" aria-label="One fewer" disabled={plan.n < 2} onClick={() => setN(plan.n - 1)}>
                          −
                        </button>
                        <b>{plan.n}</b>
                        <button type="button" aria-label="One more" disabled={plan.n > 5} onClick={() => setN(plan.n + 1)}>
                          +
                        </button>
                      </span>
                    </div>
                  ) : null}
                  {ingredients}
                </div>
              ) : g ? (
                <div className="mid">
                  <p className="num">
                    Step {at} of {n}
                  </p>
                  {g.title ? <h2 className="ttl">{g.title}</h2> : null}
                  <ol className="do">
                    {g.lines.map((x, k) => (
                      <li
                        key={k}
                        data-l={k}
                        onClick={(e) => {
                          if (!(e.target as HTMLElement).closest("button")) setSolo((s) => (s === k ? null : k));
                        }}
                      >
                        <i>{k + 1}</i>
                        <div>
                          <p>{chips(x.t)}</p>
                          {x.cue ? <small>{x.cue}</small> : null}
                        </div>
                        {x.timers.map(([w, m]) => {
                          // Its own countdown once it's going, so a second tap can't start another.
                          const t = timers.find((y) => y.what === w && y.min === m && !y.off);
                          const going = !!t && !t.rung;
                          return (
                            <button
                              key={w + m}
                              type="button"
                              className={`tb${going ? " is-on" : ""}`}
                              aria-label={going ? `${w} timer is running` : `Start ${low(w)} timer, ${m} minutes`}
                              onClick={() => {
                                if (going) return;
                                if (t) stopTimer(t.id);
                                startTimer(w, m);
                              }}
                            >
                              {going ? clockWords(t.end - Date.now()) : m < 1 ? "30 sec" : `${String(m).replace(".5", "½")} min`}
                            </button>
                          );
                        })}
                      </li>
                    ))}
                  </ol>
                </div>
              ) : (
                <div className="mid">
                  <h2>Eat.</h2>
                  <div className="facts">
                    <span>
                      <b>{M.p}</b>g protein in this one
                    </span>
                    {slot ? (
                      <span>
                        <b>{dayProtein(f, slot).total}</b>of {f.profile.proteinGoal} g for the day
                      </span>
                    ) : null}
                  </div>
                  <p className="cue">{plan.n > (slot && course === "dinner" ? eaters(slot) : 1) ? "The extra portion is tomorrow's lunch, and it's already on the table for you." : "Nothing left over, so tomorrow's lunch is still yours to pick."}</p>
                  <div className="again">
                    <button type="button" aria-pressed={again === "yes"} onClick={() => rate("yes")}>
                      Make it again
                    </button>
                    <button type="button" aria-pressed={again === "no"} onClick={() => rate("no")}>
                      Not for me
                    </button>
                  </div>
                  {slot && changed.length && !kept ? (
                    <>
                      <p className="cue">You changed {changed.map((c) => low(c)).join(", ")}. Keep it that way next time?</p>
                      <div className="tms">
                        <button
                          type="button"
                          onClick={() => {
                            setKept(true);
                            meals.edit({ op: "keep", day: slot.day, course, on: true }, "Saved as your version", false);
                          }}
                        >
                          Keep it
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setKept(true);
                            meals.say("The original stays the recipe");
                          }}
                        >
                          Just this once
                        </button>
                      </div>
                    </>
                  ) : null}
                </div>
              )}
            </div>
            {at <= n && !phone ? ask : null}
            <div className="go">
              {at === 0 && !slot ? (
                <button type="button" className="line" onClick={() => onPlan(r.id)}>
                  Put it on a day
                </button>
              ) : at > 0 && at <= n ? (
                <button type="button" className="line" onClick={() => go(at - 1)}>
                  Back
                </button>
              ) : null}
              {ear.can ? (
                <button type="button" className={`ear${ear.on ? " is-on" : ""}`} aria-pressed={ear.on} aria-label="Hands-free" title="Hands-free: say next, back, read it, start the timer, or Skippy and anything else" onClick={ear.toggle}>
                  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
                    <rect x="9" y="3" width="6" height="11" rx="3" />
                    <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" />
                  </svg>
                </button>
              ) : null}
              <button type="button" className="gold" onClick={press}>
                {at === 0 ? "Start cooking" : at > n ? "Done" : next ? (next.title ? `Next: ${low(next.title)}` : "Next step") : "It's on the table"}
              </button>
            </div>
            {swapped && !phone ? <Swap l={swapped} plan={plan} has={house.level} onPick={(to) => setSub(swapped.name, to)} onClose={() => setSwap(null)} /> : null}
          </div>
          <Timers />
        </div>
        {adjust && !swapped ? (
          <Sheet title="Adjust" onClose={() => setAdjust(false)}>
            <div className="adjust">
              <div className="dial">{dial}</div>
              {ask}
              <h3>What's in it</h3>
              <p className="hint">Tap anything to swap it or leave it out.</p>
              {ingredients}
            </div>
          </Sheet>
        ) : null}
        {phone && swapped ? (
          <Sheet title={`Instead of ${low(swapped.name)}`} onClose={() => setSwap(null)}>
            <Swap l={swapped} plan={plan} has={house.level} onPick={(to) => setSub(swapped.name, to)} />
          </Sheet>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}

const plain = (t: string, L: Line[]): string =>
  t.replace(/\{([^}~]+)(~?)\}/g, (_, name: string, bare: string) => {
    const l = L.find((x) => x.name === name);
    return l ? (bare ? low(l.now) : say(l)) : low(name);
  });

const Facts = ({ min, M }: { min: number; M: { p: number; c: number; k: number } }) => (
  <div className="facts">
    <span>
      <b>{min}</b>min
    </span>
    <span>
      <b>{M.p}</b>g protein
    </span>
    <span>
      <b>{M.c}</b>g carbs
    </span>
    <span>
      <b>{M.k}</b>kcal each
    </span>
  </div>
);

function Swap({ l, plan, has, onPick, onClose }: { l: Line; plan: Plan; has: (name: string) => number; onPick: (to: StandIn | "out" | null) => void; onClose?: () => void }) {
  const cur = plan.sub[l.name];
  return (
    <div className={onClose ? "swap" : "opts"} role={onClose ? "dialog" : undefined} aria-label={onClose ? `Change ${l.name}` : undefined}>
      {onClose ? (
        <>
          <button type="button" className="x" onClick={onClose}>
            Close
          </button>
          <h3>Instead of {low(l.name)}</h3>
        </>
      ) : null}
      {cur ? (
        <button type="button" className="o" onClick={() => onPick(null)}>
          <span>Back to {low(l.name)}</span>
        </button>
      ) : null}
      {standIns(l.name, l.role).map((o) => {
        const q = o.qty === null ? "" : amount(o.qty * plan.n * (l.role === "carb" ? plan.size : 1), o.unit ?? l.unit);
        const note = [q, q ? low(o.note || " ").trim() : o.note].filter(Boolean).join(", ");
        return (
          <button key={o.to} type="button" className="o" aria-pressed={typeof cur === "object" && cur.to === o.to} onClick={() => onPick(o)}>
            <span>{o.to}</span>
            <small>
              {note}
              {has(o.to) ? `${note ? ". " : ""}You have it` : ""}
            </small>
          </button>
        );
      })}
      <button type="button" className="o" aria-pressed={cur === "out"} onClick={() => onPick("out")}>
        <span>Leave it out</span>
        <small>The steps skip it</small>
      </button>
    </div>
  );
}

/** The left side: the dish before and after, and the step acted out in between, each scene wearing its lines' numbers. */
function Stage({ meal, from, recipe: r, plan, at, solo, onSolo, dial }: { meal: { id: string; name: string; photo: string | null }; from?: DOMRect; recipe: Parameters<typeof groupsOf>[0]; plan: Plan; at: number; solo: number | null; onSolo: (l: number | null) => void; dial: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const photo = useRef<HTMLDivElement>(null);
  const [s3, setS3] = useState<Awaited<ReturnType<typeof dishStage>> | null>(null);
  /** Its first picture is up. Until then the photo stays, so there's never an empty stone. */
  const [up, setUp] = useState(false);
  const [tell, setTell] = useState<{ rects: (Rect | null)[]; big: number; ks: number[] }>({ rects: [], big: -1, ks: [] });
  const groups = useMemo(() => groupsOf(r, plan), [r, plan]);
  const g = groups[at - 1];
  const bowl = drawn(r.id) && !r.written;
  const pics = useMemo(() => {
    if (!g) return [{ on: [] as number[], plays: [{ on: [] as number[], act: null }] }];
    const alone = solo !== null ? g.lines[solo] : undefined;
    return alone ? [{ on: [solo!], plays: [{ on: [solo!], act: alone.act }] }] : picsOf(g);
  }, [g, solo]);

  useLayoutEffect(() => {
    const p = photo.current;
    if (!p || !from?.width || isStill()) return;
    const z = p.getBoundingClientRect();
    p.animate([{ transform: `translate(calc(-50% + ${from.left + from.width / 2 - z.left - z.width / 2}px),calc(-50% + ${from.top + from.height / 2 - z.top - z.height / 2}px)) scale(${from.width / z.width})` }, { transform: "translate(-50%,-50%)" }], { duration: 620, easing: EASE });
    // Only as it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // The room round the food: the dial's when it's there, the numbers' on a phone. A phone can be turned halfway through.
  const dialled = !!dial;
  useEffect(() => {
    if (!s3) return;
    const fit = () => {
      const st = box.current;
      if (st) s3.scene.insets(0, dialled ? 0 : 26, st.parentElement!.clientWidth < 760 ? 0 : st.clientWidth * 0.16, dialled ? 84 : 20);
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [s3, dialled]);
  useEffect(() => {
    let live = true;
    let canvas: HTMLCanvasElement | null = null;
    // The plate lands first. The time the canvas took to load counts towards it.
    const lands = performance.now() + (from?.width && !isStill() ? 560 : 0);
    void dishStage()
      .then((s) => {
        window.setTimeout(
          () => {
            const st = box.current;
            if (!live || !st) return;
            canvas = s.canvas;
            st.prepend(canvas);
            s.scene.watch(() => live && setUp(true));
            setS3(s);
          },
          Math.max(0, lands - performance.now()),
        );
      })
      .catch(() => undefined);
    return () => {
      live = false;
      canvas?.remove();
    };
    // Only as it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (s3 && bowl) s3.scene.set(bowlOf(r, plan, SHOW, at > groups.length));
  }, [s3, bowl, r, plan, at, groups.length]);
  const acts = JSON.stringify(pics.map((p) => p.plays.map((x) => x.act)));
  const was = useRef(at);
  useEffect(() => {
    if (!s3) return;
    s3.scene.act(JSON.parse(acts) as Parameters<typeof s3.scene.act>[0], (rects, big, ks) => setTell({ rects: [...rects], big, ks: [...ks] }));
    if (was.current !== at && !isStill()) s3.canvas.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 380 });
    was.current = at;
  }, [s3, acts, at]);
  useEffect(() => {
    s3?.canvas.setAttribute("aria-label", g ? g.title || `Step ${at}` : r.name);
    s3?.canvas.classList.toggle("off", !bowl && !pics.some((p) => p.plays.some((x) => x.act)));
  }, [s3, g, at, r.name, bowl, pics]);

  // The next step's scenes get ready while he does this one.
  const next = groups[at];
  const ahead = next ? JSON.stringify(scenesOf(next)) : "";
  useEffect(() => {
    if (!s3 || !up || !ahead) return;
    const t = window.setTimeout(() => void s3.scene.warm(JSON.parse(ahead) as ReturnType<typeof scenesOf>), 1200);
    return () => window.clearTimeout(t);
  }, [s3, up, ahead]);

  // Tap a scene to see it alone, and again for all of them.
  useEffect(() => {
    if (!s3) return;
    const { canvas, scene } = s3;
    let x = 0;
    let y = 0;
    const down = (e: PointerEvent) => {
      x = e.clientX;
      y = e.clientY;
    };
    const up = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - x, e.clientY - y) > 6) return;
      if (solo !== null) return onSolo(null);
      const b = canvas.getBoundingClientRect();
      const k = scene.at(e.clientX - b.left, e.clientY - b.top);
      if (k >= 0 && pics.length > 1) scene.focus(k);
    };
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointerup", up);
    return () => {
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointerup", up);
    };
  }, [s3, pics, solo, onSolo]);

  /* The lines that are playing light up in the list, wherever it is. */
  useEffect(() => {
    const list = box.current?.parentElement?.querySelectorAll<HTMLElement>(".do li");
    const lit = new Set(solo !== null ? [solo] : tell.big >= 0 ? (pics[tell.big]?.on ?? []) : []);
    list?.forEach((li) => li.classList.toggle("on", lit.has(Number(li.dataset.l))));
  }, [tell, pics, solo, at]);

  const many = tell.big < 0 && pics.length > 1;
  // A dish with no 3D bowl shows its photo, where the scene would put the dish.
  const k = s3 ? pics.findIndex((p, i) => !p.plays[tell.ks[i] ?? 0]?.act) : -1;
  const at3 = k >= 0 ? tell.rects[k] : null;
  const shown = !up || (!bowl && !!at3);
  const size = at3 ? Math.min(at3[2] * 0.76, at3[3] * 0.82) : 0;
  return (
    <div className="kstage" ref={box}>
      <div className="photo" ref={photo} style={{ opacity: shown ? 1 : 0, ...(s3 && !bowl && at3 && { left: at3[0] + at3[2] / 2, top: at3[1] + at3[3] / 2, width: size, height: size }) }}>
        <Plate meal={meal} big />
      </div>
      {g && g.lines.length > 1 ? (
        <div className="tags" aria-hidden="true">
          {pics.map((p, i) => {
            const b = tell.rects[i];
            if (!b) return null;
            const now = p.plays[tell.ks[i] ?? 0]?.on ?? [];
            return (
              <b key={i} style={{ left: Math.max(12, b[0] + b[2] * (many ? 0.15 : 0.03)), top: Math.max(8, b[1] + b[3] * (many ? 0.3 : 0.03)) }}>
                {p.on.map((l, j) => (
                  <span key={l} className={now.includes(l) ? "is-now" : ""}>
                    {j ? ", " : ""}
                    {l + 1}
                  </span>
                ))}
              </b>
            );
          })}
        </div>
      ) : null}
      {dial ? <div className="dial">{dial}</div> : null}
    </div>
  );
}
