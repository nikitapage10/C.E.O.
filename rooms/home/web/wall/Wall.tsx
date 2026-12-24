import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { Private } from "@ceo/engine/web/Private.tsx";
import { useDeskAuth } from "@ceo/engine/web/signin.ts";
import { useOutside } from "@ceo/engine/web/home/outside.ts";
import { dayLevel, glowLevel } from "@ceo/engine/web/home/daylight.ts";
import { isLite } from "@ceo/engine/web/lite.ts";
import { useAround } from "@ceo/desk/home/around.ts";
import { navigateTo } from "../../../../apps/world/src/route.ts";
import { feeAt } from "../../../../api/_haven/packageShape.ts";
import { addLine, finish, place, taskLength, useHome } from "../data.ts";
import { pickUp } from "../drag.ts";
import { put } from "../homeStore.ts";
import { goalPct, type Task } from "../model.ts";
import { dueWord, useNeeds } from "../panels.tsx";
import { css } from "../parts.tsx";
import { onApple, placeOf, plansOf, wayTo } from "../plans.ts";
import { titleOf } from "../thread.ts";
import { addDays, clock, dayKey, daysTo, dayWord, fullDate, hourOf } from "../time.ts";
import { open, say } from "../ui.ts";
import { H, on, W } from "./place.ts";
import { dayTitle, hourOn, leadOf, scheduleOf, shelfOf, span, wearOf } from "./wallDay.ts";
import { startLight, type Light, type Rush } from "./wallLight.ts";
import "./wall.css";

/**
 * The top of Home on a computer (#1360; "Threads", picked by Nikita 2026-12-24): a dark stone wall with lit alcoves, each
 * holding one part of his day. The wall is a finished picture (rooms/home/art), one for day, dusk and night by the real
 * sun; this lays the live words on it, and wallLight.ts the weather in the window and the light in the gold lines.
 */

const WallKitchen = lazy(() => import("@ceo/desk/home/WallKitchen.tsx")), WallCarrier = lazy(() => import("@ceo/desk/home/WallCarrier.tsx"));

/** Changes when the pictures do, so nobody keeps an old one. */
const V = "1";
export const pic = (name: string) => `/desk/home/${name}.webp?v=${V}`;
/** Where the parcel's own picture sits in the wall's. */
const BOX = { left: "66%", top: "50%", width: "16%", height: "30%" } as const;
const BARS = [0, 1, 2, 3, 4, 5] as const, LAMPS = [0, 1, 2, 3, 4] as const, TUBES = [0, 1, 2] as const;
export const FEEL = ["Running on empty", "A bit low", "Steady", "Good", "On fire"] as const;

/** An alcove, laid flat on its place in the picture. */
function At({ n, cls = "", children, label }: { n: Parameters<typeof on>[0]; cls?: string; children?: ReactNode; label?: string }) {
  return (
    <section className={`hm-q ${cls}`} style={on(n).style} aria-label={label}>
      {children}
    </section>
  );
}

/** Which picture the real sun calls for. */
export const moodAt = (alt: number) => (glowLevel(alt) > 0.22 ? "dusk" : dayLevel(alt) > 0.5 ? "day" : "night");
/** How he is today, and the lamp he touches to say it. */
export function useFeel() {
  const h = useHome(), mood = h.facts.mood;
  return {
    mood,
    feel: (i: number) => {
      put(`day:${h.today}`, { mood: i });
      say(`${FEEL[i]}. Noted`, () => put(`day:${h.today}`, { mood: mood ?? null }));
    },
  };
}

export function Wall() {
  const { alt, look, sky } = useOutside();
  const root = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null), air = useRef<HTMLCanvasElement>(null), lines = useRef<HTMLCanvasElement>(null), light = useRef<Light | null>(null);
  const mood = moodAt(alt);
  const packages = useAround((s) => s.packages), waiting = (packages?.packages ?? []).filter((p) => !p.cleared).sort((a, b) => feeAt(a) - feeAt(b));

  useLayoutEffect(() => {
    const el = root.current!, st = stage.current!;
    const fit = () => {
      // As wide as the page, unless that would push the box he types in off the screen.
      const w = el.clientWidth, k = Math.min(w / W, Math.max(0.6, (window.innerHeight - 4) / 905)), up = Math.min(60, 58 * k);
      st.style.transform = `translate(${(w - W * k) / 2}px,${-up}px) scale(${k})`;
      el.style.height = `${H * k - up}px`;
      el.toggleAttribute("data-in", W * k < w - 2);
    };
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    window.addEventListener("resize", fit);
    fit();
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, []);
  useEffect(() => {
    const l = (light.current = startLight(air.current!, lines.current!));
    return () => l.stop();
  }, []);
  useEffect(() => light.current?.sky(), [look, sky, mood]);

  // The wall leans a little toward the pointer.
  useEffect(() => {
    if (isLite() || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let a = 0, b = 0, x = 0, y = 0, id = 0;
    const step = () => {
      x += (a - x) * 0.07;
      y += (b - y) * 0.07;
      if (stage.current) stage.current.style.translate = `${x * -7}px ${y * -4}px`;
      id = Math.abs(a - x) + Math.abs(b - y) > 0.002 ? requestAnimationFrame(step) : 0;
    };
    const move = (e: globalThis.PointerEvent) => {
      if (e.pointerType === "touch") return;
      a = (e.clientX / window.innerWidth) * 2 - 1;
      b = (e.clientY / window.innerHeight) * 2 - 1;
      id ||= requestAnimationFrame(step);
    };
    const el = root.current!;
    el.addEventListener("pointermove", move);
    return () => {
      el.removeEventListener("pointermove", move);
      cancelAnimationFrame(id);
    };
  }, []);

  const rush = (r: Rush) => light.current?.rush(r);
  return (
    <div className="hm-wall" ref={root} data-mood={mood}>
      <div className="hm-stage" ref={stage}>
        <img className="hm-pic" key={mood} src={pic(`wall-${mood}`)} alt="" draggable={false} />
        {waiting.length > 0 && <img className="hm-pic" key={`box-${mood}`} src={pic(`parcel-${mood}`)} style={BOX} alt="" draggable={false} />}
        <canvas ref={air} className="hm-air" aria-hidden="true" />
        <canvas ref={lines} aria-hidden="true" />
        <Todos rush={rush} />
        <Window />
        <Day rush={rush} />
        <Feel rush={rush} />
        <Goals />
        <Parcel waiting={waiting} onWay={packages?.onWay ?? []} known={!!packages} />
        <Kitchen />
        <Needs />
        <Say rush={rush} />
      </div>
    </div>
  );
}

function Window() {
  const h = useHome();
  const { sky } = useOutside();
  const lead = leadOf(h), wear = sky ? wearOf(sky) : "";
  return (
    <At n="sky" cls="hm-sky" label="Now">
      <div className="hm-wx">
        {sky?.temp != null && <b>{`${Math.round(sky.temp)}°`}</b>}
        <p>
          {fullDate(h.today)}
          {sky && <span>{`${sky.words}${wear ? `, ${wear}` : ""}`}</span>}
        </p>
      </div>
      <div className="hm-lead">
        <div>
          <h1>{lead.big}</h1>
          <p>{lead.small}</p>
        </div>
        {lead.way && (
          <a className="hm-pill" href={wayTo(lead.way, onApple())} target="_blank" rel="noreferrer" aria-label={`Directions to ${lead.way}`}>
            Directions
          </a>
        )}
      </div>
    </At>
  );
}

function Todos({ rush }: { rush: (r: Rush) => void }) {
  const h = useHome();
  const { on: shown, open: all, more } = shelfOf(h.tasks, h.facts.energy, BARS.length);
  const [going, setGoing] = useState<string | null>(null);
  const soon = h.tasks.filter((t) => t.due && dayKey(t.due) <= h.today).length;
  const tick = (t: Task) => {
    if (going) return;
    setGoing(t.id);
    rush("done");
    window.setTimeout(() => {
      finish(t);
      setGoing(null);
    }, 420);
  };
  const under = (t: Task) => (t.due ? (t.due < h.now ? dayKey(t.due) === h.today ? `Late, was due ${clock(hourOf(t.due))}` : `Late, was due ${dueWord(t, h.today)}` : dueWord(t, h.today).replace(/^./, (c) => c.toUpperCase())) : t.w === "eve" ? "Tonight" : t.w === "week" ? "This week" : h.items[`task:${t.id}`]?.v?.m ? (t.m < 60 ? `${t.m} minutes` : span(t.m / 60)) : "");
  return (
    <>
      <At n="todo" cls="hm-tds" label="To do">
        <h2>
          <button type="button" onClick={() => open("todos")}>{all ? `${all} to do` : h.done.length ? "All done" : "To do"}</button>
        </h2>
        <p>{more > 0 ? <button type="button" onClick={() => open("todos")}>{`${more} more`}</button> : soon ? `${soon} due today` : h.done.length ? `${h.done.length} done today` : ""}</p>
      </At>
      {BARS.map((i) => {
        const t = shown[i];
        if (!t)
          return (
            <div key={i} className="hm-q hm-bar hm-no" style={on(`todo${i}` as "todo0").style}>
              {!i && <p className="hm-none">Nothing waiting on you</p>}
            </div>
          );
        const name = titleOf(t.t), late = !!t.due && dayKey(t.due) <= h.today;
        return (
          <div key={t.id} className={`hm-q hm-bar ${going === t.id ? "x" : ""} ${late ? "due" : ""}`} style={on(`todo${i}` as "todo0").style} onPointerDown={(e: PointerEvent<HTMLElement>) => pickUp(e, e.currentTarget, { over: ".hm-hrs", drop: (el, at) => el?.dispatchEvent(new CustomEvent("hm-place", { detail: { t, y: at.y } })) })}>
            <button type="button" className="hm-tick" aria-label={`Done: ${titleOf(t.t)}`} onClick={() => tick(t)}>
              <u />
            </button>
            <button type="button" className="hm-words" title={t.t} onClick={() => open("todos", { todo: t.id, todoView: "list", todoFilter: "" })}>
              <span className={name.length > 27 ? "hm-long" : ""}>{name}</span>
              {under(t) && <small>{under(t)}</small>}
            </button>
          </div>
        );
      })}
    </>
  );
}

function Day({ rush }: { rush: (r: Rush) => void }) {
  const h = useHome();
  const today = useMemo(() => plansOf(h.cal.day(h.today)), [h.cal, h.today]);
  const next = addDays(h.today, 1), tomorrow = useMemo(() => plansOf(h.cal.day(next), h.cal.day(h.today)), [h.cal, h.today, next]);
  const left = today.some((p) => p.e.b > h.hour);
  // With nothing left today, it opens on tomorrow.
  const [picked, pickDay] = useState<0 | 1 | null>(null), which = picked ?? (!left && tomorrow.length ? 1 : 0);
  const plans = which ? tomorrow : today, key = which ? next : h.today;
  const { h: tall, style } = on("hours");
  const early = which ? Math.min(9, ...tomorrow.map((p) => p.leave ?? p.e.a)) : h.hour;
  const list = scheduleOf(plans, early, tall - 8), bars = h.cal.bars(key);
  const box = useRef<HTMLElement>(null), at = useRef({ list, early, key });
  at.current = { list, early, key };
  useEffect(() => {
    const el = box.current!;
    const drop = (e: Event) => {
      const { t, y } = (e as CustomEvent<{ t: Task; y: number }>).detail, r = el.getBoundingClientRect(), now = at.current;
      place(t, now.key, Math.min(24 - taskLength(t), hourOn(now.list, ((y - r.top) / r.height) * tall, now.early)));
      rush("plan");
    };
    el.addEventListener("hm-place", drop);
    return () => el.removeEventListener("hm-place", drop);
  }, [tall]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <At n="day" cls="hm-day" label="Schedule">
        <div className="hm-dh">
          <h2>
            <button type="button" onClick={() => open("calendar", { calDay: key, calView: "day" })}>{dayTitle(plans, h.hour, !which)}</button>
          </h2>
          <span role="group" aria-label="Which day">
            {(["Today", "Tomorrow"] as const).map((n, i) => (
              <button key={n} type="button" aria-pressed={which === i} onClick={() => pickDay(i as 0 | 1)}>
                {n}
              </button>
            ))}
          </span>
        </div>
        {bars.length > 0 && <p className="hm-all">{bars.map((b) => titleOf(b.n)).join(", ")}</p>}
      </At>
      <section ref={box} className="hm-q hm-hrs" style={style}>
        {list.map((x, i) => {
          const top = `${x.y}px`, mid = `${x.y + x.h / 2}px`, id = `${x.k}-${x.p?.e.id ?? x.a}`;
          const first = !i && !which;
          if (x.k === "free")
            return (
              <div key={id}>
                {first && <Hour top={8} t={clock(h.hour)} cls="is-now" />}
                <span className="hm-fr" style={{ top: first ? `${Math.max(x.y + 8, x.y + x.h / 2 - 8)}px` : mid }}>{which && !i ? "Slow start" : `${span(x.b - x.a)} free`}</span>
              </div>
            );
          if (x.k === "more")
            return (
              <button key={id} type="button" className="hm-fr hm-mr" style={{ top: mid }} onClick={() => open("calendar", { calDay: key, calView: "day" })}>
                {`${x.n} more after that`}
              </button>
            );
          if (x.k === "drive")
            return (
              <div key={id}>
                <Hour top={x.y + x.h / 2} t={clock(x.a)} cls={first ? "is-now" : "is-go"} />
                <span className="hm-dr" style={{ top: mid }}>{`Leave, ${span(x.b - x.a)} drive`}</span>
              </div>
            );
          const { e, theirs } = x.p!, where = placeOf(e);
          return (
            <div key={id}>
              <Hour top={x.y + Math.min(x.h / 2, 24)} t={first && e.a <= h.hour ? "Now" : clock(e.a)} cls={first ? "is-now" : ""} bare={!first} />
              <button type="button" className={`hm-ev ${theirs ? "hm-th" : ""}`} style={{ top, height: `${x.h - 4}px` }} title={e.n} onClick={() => open("calendar", { event: e.id, calDay: key, calView: "day" })}>
                <b>{titleOf(e.n, 32)}</b>
                {x.h > 54 && <i>{`${clock(e.a)} to ${clock(e.b)}${where ? `, ${titleOf(where.split(",")[0]!, 22)}` : ""}`}</i>}
              </button>
            </div>
          );
        })}
        {!list.length && (
          <div>
            {!which && <Hour top={8} t={clock(h.hour)} cls="is-now" />}
            <span className="hm-fr" style={{ top: "8px" }}>Nothing planned</span>
            <span className="hm-fr" style={{ top: "36px" }}>Carry a to-do here to give it an hour</span>
          </div>
        )}
      </section>
    </>
  );
}
function Hour({ top, t, cls = "", bare }: { top: number; t: string; cls?: string; bare?: boolean }) {
  return (
    <>
      <span className={`hm-hr ${cls}`} style={{ top: `${top}px` }}>
        {t}
      </span>
      {!bare && <i className={`hm-pt0 ${cls}`} style={{ top: `${top}px` }} />}
    </>
  );
}

function Feel({ rush }: { rush: (r: Rush) => void }) {
  const { mood, feel } = useFeel();
  return (
    <>
      <At n="mood" cls="hm-feel" label="How are you?">
        <h2>How are you?</h2>
        <p>{mood === undefined ? "Touch the light that fits" : FEEL[mood]}</p>
      </At>
      {LAMPS.map((i) => (
        <button
          key={i}
          type="button"
          className={`hm-q hm-lamp ${mood === undefined ? "" : mood === i ? "sel" : "dim"}`}
          style={on(`orb${i}` as "orb0").style}
          aria-label={FEEL[i]}
          aria-pressed={mood === i}
          title={FEEL[i]}
          onClick={() => {
            feel(i);
            rush("mood");
          }}
        >
          <span />
        </button>
      ))}
    </>
  );
}

function Goals() {
  const h = useHome(), list = h.goals.slice(0, TUBES.length);
  return (
    <>
      <At n="goals" cls="hm-gls" label="Goals">
        <h3>
          <button type="button" onClick={() => open("goals", { goal: null, area: null })}>Goals</button>
        </h3>
        {list.length ? null : (
          <p>
            <button type="button" onClick={() => open("goals")}>Set the first one</button>
          </p>
        )}
        <div className="hm-gn">
          {list.map((g) => (
            <button key={g.id} type="button" title={g.n} aria-label={`${g.n}, ${goalPct(g)}%`} onClick={() => open("goals", { goal: g.id, area: null })}>
              <b>{`${goalPct(g)}%`}</b>
              <span>{g.n}</span>
            </button>
          ))}
        </div>
      </At>
      {list.map((g, i) => (
        <div key={g.id} className="hm-q hm-tube" style={on(`fill${i}` as "fill0").style} aria-hidden="true">
          <i style={css({ "--v": Math.max(0.02, goalPct(g) / 100) })} />
        </div>
      ))}
    </>
  );
}

type Shelf = NonNullable<ReturnType<typeof useAround.getState>["packages"]>;
function Parcel({ waiting, onWay, known }: { waiting: Shelf["packages"]; onWay: Shelf["onWay"]; known: boolean }) {
  const h = useHome(), first = waiting[0], next = onWay[0];
  const room = () => navigateTo("/haven/packages");
  if (first) {
    const until = feeAt(first), late = until <= h.now, spot = first.spot?.kind === "box" ? `Box ${first.spot.box}. ` : "Downstairs. ";
    const day = dayWord(dayKey(until), h.today).toLowerCase();
    return (
      <>
        <At n="box" cls="hm-alc" label="Packages">
          <button type="button" onClick={room}>
            <h3>{waiting.length > 1 ? `${waiting.length} packages` : "Package"}</h3>
            <p>
              {spot}
              {late ? "A fee is running" : daysTo(h.today, dayKey(until)) < 7 ? `Free until ${/^(today|tomorrow)$/.test(day) ? day : day[0]!.toUpperCase() + day.slice(1)}` : ""}
            </p>
          </button>
        </At>
        <div className="hm-q hm-mark" style={on("label").style}>
          <Suspense fallback={null}>
            <WallCarrier name={first.carrier} />
          </Suspense>
        </div>
      </>
    );
  }
  return (
    <At n="box" cls="hm-alc" label="Packages">
      <button type="button" onClick={room}>
        <h3>{next ? "On the way" : "Packages"}</h3>
        <p>{next ? <Private>{`${next.shop}${next.what ? `, ${next.what.toLowerCase()}` : ""}${next.stage === "out" ? ", out for delivery" : next.due ? `, ${dayWord(next.due, h.today).toLowerCase().replace(/^(?!today|tomorrow)./, (c) => c.toUpperCase())}` : ""}`}</Private> : known ? "Nothing to pick up" : ""}</p>
      </button>
    </At>
  );
}

function Kitchen() {
  const signedIn = useDeskAuth((s) => s.auth.status) === "in";
  return (
    <At n="food" cls="hm-alc hm-eat" label="Kitchen">
      <button type="button" onClick={() => navigateTo("/haven/kitchen")}>
        <h3>Kitchen</h3>
        <p>
          <Suspense fallback={null}>{signedIn && <WallKitchen />}</Suspense>
        </p>
      </button>
    </At>
  );
}

function Needs() {
  const needs = useNeeds();
  return (
    <div className="hm-need">
      <p>{needs.length ? "Needs your answer" : "Nobody is waiting on you"}</p>
      {needs.map((x) => (
        <button key={x.t} type="button" onClick={() => navigateTo(x.to)}>
          {x.t === "To answer" ? `${x.n === 1 ? "One message" : `${x.n} messages`}` : x.n > 1 ? `${x.n} decisions` : <Private>{x.s}</Private>}
        </button>
      ))}
    </div>
  );
}

function Say({ rush }: { rush: (r: Rush) => void }) {
  const h = useHome();
  const [v, set] = useState("");
  return (
    <form
      className="hm-say"
      onSubmit={(e) => {
        e.preventDefault();
        if (!v.trim()) return;
        addLine(h, v.trim(), { events: true });
        rush("add");
        set("");
      }}
    >
      <input value={v} maxLength={200} aria-label="Add anything" placeholder="Add anything, like lunch with Sam Friday at 1" onChange={(e) => set(e.target.value)} />
      <button type="submit">Add</button>
    </form>
  );
}
