import { useState } from "react";
import { dayNumber, daysLeft, levelOf, PLANTS, type PlantId } from "../../../../api/_haven/plantShape.ts";
import { logGym, nextSession, unlogGym } from "../../../../rooms/haven/web/gym.ts";
import { dayProtein } from "../../../../rooms/haven/web/meals.ts";
import { postLights } from "../../../../rooms/haven/web/lights.ts";
import { sendPlant } from "../../../../rooms/haven/web/plants.ts";
import { Plate } from "../../../../rooms/haven/web/kitchen/Plate.tsx";
import { useMeals } from "../../../../rooms/haven/web/kitchen/useMeals.ts";
import { AWAY, fillOf, plateOf, todayIn } from "../../../../rooms/haven/web/kitchen/week.ts";
import { useAround } from "./around.ts";
import { useHome } from "../../../../rooms/home/web/data.ts";
import { Icon } from "../../../../rooms/home/web/icons.tsx";
import { Card, css, Go, Head } from "../../../../rooms/home/web/parts.tsx";
import { DAYS_LONG } from "../../../../rooms/home/web/time.ts";
import { say } from "../../../../rooms/home/web/ui.ts";

/** The Haven's panels on Home (rooms/home): quick here, and the full thing a tap away. The Desk holds them, since a room never imports another. */

export default function AroundPanel({ k, cls }: { k: string; cls: string }) {
  return k === "meal" ? <Food cls={cls} /> : k === "gym" ? <Gym cls={cls} /> : k === "pla" ? <Plants cls={cls} /> : <Lights cls={cls} />;
}

const none = () => {};
function Food({ cls }: { cls: string }) {
  const h = useHome();
  const meals = useMeals(none);
  const f = meals.view, at = f?.week ? todayIn(f.week.start, new Date(h.now)) : -1;
  const slot = f?.week?.slots[at];
  const course = h.hour >= 14.5 ? "dinner" : "lunch";
  const p = f && slot ? plateOf(f, slot, course) : null;
  const got = f && slot ? dayProtein(f, slot) : null, goal = f?.profile.proteinGoal ?? 0;
  const name = !p || p.kind === "open" ? "Not picked yet" : p.kind === "away" ? AWAY[p.why] : p.kind === "note" ? p.text : p.kind === "left" ? `Leftover ${p.name}` : p.name;
  const pick = () => {
    if (!f || !slot) return;
    const best = fillOf(f, at).find((x) => x.day === slot.day && x.course === course);
    if (best) meals.edit({ op: "table", put: [best], only: "open" });
    say(best ? "Picked. Change it in the kitchen." : "Nothing in the recipes fits today", best ? () => meals.edit({ op: "undo" }) : undefined);
  };
  return (
    <Card k="meal" cls={`${cls} fo1`} a="#5fb8a0">
      <Head t="Food">
        <Go to="/haven/kitchen">Kitchen</Go>
      </Head>
      {f?.week && slot ? (
        <div className="fo3">
          <div>
            <span className="mu">{course === "dinner" ? "Dinner" : "Lunch"}</span>
            <h3>{name}</h3>
            {got && got.total > 0 && (
              <p>
                <b className="num">{got.total}</b>
                <span>{goal ? `of ${goal} g protein` : "g protein"}</span>
              </p>
            )}
            <span className="acr">
              {p?.kind === "open" && (
                <button type="button" className="bt q" onClick={pick}>
                  <Icon n="wand" />
                  Pick for me
                </button>
              )}
              {p?.kind === "away" && p.why !== "hellofresh" ? (
                <button type="button" className="bt q" onClick={() => meals.edit({ op: "night", day: slot.day, [course === "dinner" ? "skipDinner" : "skipLunch"]: null })}>
                  Eat in
                </button>
              ) : (
                <button
                  type="button"
                  className="bt q"
                  onClick={() => {
                    meals.edit({ op: "night", day: slot.day, [course === "dinner" ? "skipDinner" : "skipLunch"]: "out" });
                    say("Eating out", () => meals.edit({ op: "undo" }));
                  }}
                >
                  Eat out
                </button>
              )}
            </span>
          </div>
          <div className="pw">
            <svg className="prg" viewBox="0 0 200 200" fill="none" aria-hidden="true">
              {Array.from({ length: 60 }, (_, i) => {
                const a = -Math.PI / 2 + (i / 60) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
                return <path key={i} d={`M${100 + c * 90} ${100 + s * 90}L${100 + c * 97} ${100 + s * 97}`} stroke={goal && i / 60 < (got?.total ?? 0) / goal ? "#7fdcc0" : "#ffffff24"} strokeWidth="2" strokeLinecap="round" />;
              })}
            </svg>
            {p && (p.kind === "dish" || p.kind === "left") ? (
              <Plate meal={p.meal} cls="hm-pl" />
            ) : (
              <Go to="/haven/kitchen" cls="hm-pl em" icon={null} title="Pick a dish">
                <Icon n="plus" />
              </Go>
            )}
          </div>
        </div>
      ) : (
        <p className="mu">{meals.load === "idle" ? "Setting the table." : meals.load === "ready" ? "No week planned yet." : "The kitchen isn’t answering right now."}</p>
      )}
    </Card>
  );
}

function Gym({ cls }: { cls: string }) {
  const h = useHome();
  const view = useAround((s) => s.gym);
  if (!view) return null;
  const wd = new Date(h.now).getDay();
  const s = nextSession(view.plan, view.week.done, wd), today = s.day === wd;
  const log = async () => {
    const r = await logGym(s.id);
    if (!r.ok) return say("That didn’t go through. Try again.");
    useAround.setState({ gym: r.view });
    say(
      "Logged",
      r.entry
        ? () =>
            void unlogGym(r.entry!.id).then((u) => {
              if (u.ok) useAround.setState({ gym: u.view });
            })
        : undefined,
    );
  };
  return (
    <Card k="gym" cls={`${cls} gy`} a="#ec7a55">
      <Head t="Gym">
        <Go to="/haven/gym">Full gym</Go>
      </Head>
      <h2 className="big1">{s.name}</h2>
      <p className="mu">{`${today ? "Today" : DAYS_LONG[(s.day + 6) % 7]}, about ${s.minutes} minutes. ${view.week.done.length} of ${view.plan.sessions.length} done this week.`}</p>
      {s.exercises.slice(0, 4).map((e) => (
        <p key={e.name} className="rw">
          <span>{e.name}</span>
          <b>{`${e.sets} sets`}</b>
        </p>
      ))}
      <button type="button" className="bt low" onClick={() => void log()}>
        Log it as done
      </button>
    </Card>
  );
}

const dueSay = (n: number | null) => (n === null ? "Not set" : n < 0 ? "Late" : n === 0 ? "Today" : n === 1 ? "1 day" : `${n} days`);
const shortName = (id: PlantId) => PLANTS[id].name.replace(/^(Archduke) /, "").replace(/ (the|O'|Magree).*$/, "");
function Plants({ cls }: { cls: string }) {
  const h = useHome();
  const plants = useAround((s) => s.plants);
  const [busy, set] = useState(false);
  if (!plants) return null;
  const soon = [...plants].sort((a, b) => (a.due ?? Infinity) - (b.due ?? Infinity)).slice(0, 5);
  const due = plants.filter((p) => (daysLeft(p, h.now) ?? 1) <= 0);
  const next = soon[0]?.due ?? null;
  const fill = async () => {
    set(true);
    const r = await sendPlant({ action: "plant-fill", plants: due.map((p) => p.id) });
    set(false);
    if (!r.ok) return say("That didn’t go through. Try again.");
    useAround.setState({ plants: r.plants });
    say("Watered", () =>
      void sendPlant({ action: "plant-undo", id: r.id }).then((u) => {
        if (u.ok) useAround.setState({ plants: u.plants });
      }),
    );
  };
  return (
    <Card k="pla" cls={cls} a="#5fb8a0">
      <Head t="Plants">
        <Go to="/haven/plants">Haven</Go>
      </Head>
      <div className="caps tall">
        {soon.map((p) => (
          <div key={p.id} className={due.includes(p) ? "now" : ""} title={PLANTS[p.id].name}>
            <b>{dueSay(daysLeft(p, h.now))}</b>
            <u>
              <i style={{ height: `${Math.max(4, (levelOf(p, h.now) ?? 0) * 100)}%` }} />
            </u>
            {shortName(p.id)}
          </div>
        ))}
      </div>
      {due.length ? (
        <button type="button" className="bt" disabled={busy} onClick={() => void fill()}>
          {due.length === 1 ? `Filled ${shortName(due[0]!.id)}` : `Filled all ${due.length}`}
        </button>
      ) : (
        <p className="mu">{next ? `Nothing to water for ${dayNumber(next) - dayNumber(h.now)} days.` : "No fill logged yet."}</p>
      )}
    </Card>
  );
}

function Lights({ cls }: { cls: string }) {
  const lights = useAround((s) => s.lights);
  if (!lights) return null;
  const flip = async (id: string, on: boolean) => {
    const to = (v: boolean) => useAround.setState((s) => ({ lights: s.lights?.map((l) => (l.id === id ? { ...l, on: v } : l)) ?? null }));
    to(on);
    const r = await postLights({ op: "set", id, on });
    if (r.ok) return;
    to(!on);
    say(r.say || "That light didn’t answer");
  };
  const top = [...lights].filter((l) => l.online !== false).sort((a, b) => Number(b.on ?? 0) - Number(a.on ?? 0)).slice(0, 8);
  return (
    <Card k="home" cls={`${cls} hs`}>
      <Head t="Lights">
        <Go to="/haven">{`${lights.filter((l) => l.on).length} on`}</Go>
      </Head>
      <div className="lm">
        {top.map((l) => (
          <button key={l.id} type="button" className={l.on ? "on" : ""} aria-pressed={!!l.on} style={css({ "--c": "#ffcf8a" })} onClick={() => void flip(l.id, !l.on)}>
            <i />
            {l.name}
          </button>
        ))}
      </div>
    </Card>
  );
}
