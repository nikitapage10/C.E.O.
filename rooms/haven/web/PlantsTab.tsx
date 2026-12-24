import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useDeskAuth } from "@ceo/engine/web/signin.ts";
import { useRoomShown } from "@ceo/engine/web/roomReady.ts";
import { navigateTo } from "../../../apps/world/src/route.ts";
import { EVERY_MAX, EVERY_MIN, GROUP_NAME, PLANTS, PLANT_GROUPS, dayKey, dayNumber, daysLeft, dueWord, inGroup, levelOf, repotOf, taleId, type Absent, type PlantId, type PlantState } from "../../../api/_haven/plantShape.ts";
import { loadPlants, sendPlant, type PlantAct, type PlantsLoad } from "./plants.ts";
import { useOutside } from "@ceo/engine/web/home/outside.ts";
import { overheard } from "./plantOverheard.ts";
import { loadOfficeWall } from "@ceo/engine/web/home/officePlan.ts";
import type { Place, PlantScene } from "./plantScene.ts";
import { COURT, COURT_STORY } from "./plantCourt.ts";
import { HOUSE_LOOK, isHouse, type House } from "./plantCrest.ts";
import { PlantFilm } from "./PlantFilm.tsx";
import { TaleText, TellButton, useTale } from "./plantTale.tsx";
import "./plants.css";

/**
 * The plants (#1352): Nikita's lit cabinet and the office pair in 3D (plantScene.ts), what each pot should have left,
 * and one tap to log a fill. A level is an estimate from the last fill and is worded as one; a plant with no fill known
 * asks for it and shows none. Reminders are to-dos on Today (api/_haven/plants.ts).
 */

const DAY = 86_400_000;
const AHEAD_MAX = 60;
const PHONE = 760;
const placeOf = (id: PlantId): Place => (PLANTS[id].group === "office" ? "office" : "cabinet");
const POT = "The pot waters it from a hidden reservoir. The day moves by itself with Denver's sun and with how long this pot lasted before. If the soil still feels damp when it comes, say so and it learns.";
const NOTE: Partial<Record<PlantId, string>> = { humidifier: "Its manual says to change the water at least every 4 days and clean it weekly." };
const dayWord = (ms: number) => new Date(ms).toLocaleDateString("en-US", { timeZone: "America/Denver", weekday: "short", month: "short", day: "numeric" });
const monthWord = (ms: number) => new Date(ms).toLocaleDateString("en-US", { timeZone: "America/Denver", month: "long", year: "numeric" });
/** What says a plant wants a bigger pot (easyplant's help pages and Penn State Extension). One sign alone usually isn't enough. */
const POT_SIGNS = ["New shoots crowding the pot", "Roots coming up out of the soil", "Its water going much faster than it used to", "Wilting again soon after a fill"];
const called = (id: PlantId) => (id === "humidifier" ? "the humidifier" : PLANTS[id].name);

/** The line under the title: what wants water, or what is next. */
export function summaryLine(plants: readonly PlantState[], at: number): string {
  const known = plants.map((p) => ({ p, n: daysLeft(p, at) })).filter((x): x is { p: PlantState; n: number } => x.n !== null);
  if (!known.length) return "Log a fill and the days count from there.";
  const late = known.filter((x) => x.n <= 0);
  const pots = late.filter((x) => x.p.id !== "humidifier").length;
  if (!late.length) {
    const next = known.reduce((a, b) => (b.n < a.n ? b : a));
    return `All good. Next is ${called(next.p.id)}, ${dueWord(next.n)}.`;
  }
  const words = [pots > 0 && `${pots} ${pots === 1 ? "pot needs" : "pots need"} filling`, late.length > pots && "the humidifier wants fresh water"].filter(Boolean).join(" and ");
  return `${words[0]!.toUpperCase()}${words.slice(1)}.`;
}

/** The light in the rooms is set as they are built, so they are built again when he is somewhere else (#1386). */
export function PlantsTab(props: { start?: Place }) {
  return <Plants key={useOutside(false).place} {...props} />;
}

function Plants({ start = "cabinet" }: { start?: Place }) {
  const shown = useRoomShown();
  const [load, setLoad] = useState<PlantsLoad>({ state: "idle" });
  const [now, setNow] = useState(() => Date.now());
  const [ahead, setAhead] = useState(0);
  const [place, setPlace] = useState<Place>(start);
  const [open, setOpen] = useState<PlantId | null>(null);
  // One of the nobles who aren't here, by name: their story opens in the panel, with nothing to show in 3D.
  const [story, setStory] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ text: string; undo?: string } | null>(null);
  const [drawn, setDrawn] = useState<"wait" | "on" | "none">("wait");
  const [phone, setPhone] = useState(false);
  const box = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null), tags = useRef<HTMLDivElement>(null), side = useRef<HTMLElement>(null);
  const scene = useRef<PlantScene | null>(null);
  const at = now + ahead * DAY;
  const plants = load.state === "ready" ? load.plants : null;

  /* ── the plants, read again whenever the page comes back ── */
  const read = useCallback(() => {
    setNow(Date.now());
    void loadPlants().then((l) => {
      if (l.state === "out") return useDeskAuth.getState().lost();
      setLoad((cur) => (l.state !== "ready" && cur.state === "ready" ? cur : l));
    });
  }, []);
  useEffect(() => {
    if (!shown) return;
    read();
    const back = () => document.visibilityState === "visible" && read();
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [shown, read]);

  /* ── the 3D ── */
  const go = useCallback((id: PlantId | null) => {
    setOpen(id);
    setStory(null);
    if (id) setPlace(placeOf(id));
    side.current?.scrollTo({ top: 0 });
  }, []);
  const label = useCallback(() => {
    for (const el of (tags.current?.children ?? []) as Iterable<HTMLElement>) {
      const id = el.dataset.t as PlantId, p = scene.current?.project(id);
      if (p) el.style.transform = `translate(${p.x}px,${p.y + (id === "humidifier" ? -20 : 5)}px) translateX(-50%)`;
    }
  }, []);
  useEffect(() => {
    let gone = false;
    void Promise.all([import("./plantScene.ts"), loadOfficeWall()])
      .then(([{ createPlants }, windows]) => {
        if (gone || !stage.current) return;
        scene.current = createPlants(stage.current, { onPick: go, onFrame: label }, windows);
        setDrawn("on");
      })
      .catch(() => !gone && setDrawn("none"));
    return () => {
      gone = true;
      scene.current?.dispose();
      scene.current = null;
    };
  }, [go, label]);
  useEffect(() => scene.current?.run(shown), [shown, drawn]);
  const { sky, look: outside } = useOutside(shown);
  useEffect(() => scene.current?.weather(outside), [outside, drawn]);
  const absent = load.state === "ready" ? load.absent : [], told = absent.find((a) => a.name === story), fate = told?.fate, species = told?.species ?? "";
  useEffect(() => {
    if (open) scene.current?.focus(open);
    else if (fate) scene.current?.vacant(fate, species);
    else scene.current?.view(place);
  }, [open, fate, species, place, drawn]);
  useEffect(() => {
    for (const p of plants ?? []) scene.current?.level(p.id, levelOf(p, at));
  }, [plants, at, drawn]);
  const teller = open ?? (told ? taleId(told.name) : null), tale = load.state === "ready" && teller ? load.tales[teller] : undefined;
  const telling = useTale(teller, tale, side), acting = telling.state !== "off" && telling.state !== "failed", { clock } = telling;
  const shut = !open && !fate;
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => {
      const { width: w, height: h } = el.getBoundingClientRect(), small = w <= PHONE, wide = w > 1150;
      setPhone(small);
      scene.current?.insets(small ? { l: 10, r: 10, t: shut ? 86 : 6, b: h * (shut ? 0.44 : acting ? 0.36 : 0.56) } : { l: wide ? 120 : 0, r: 380, t: wide ? 16 : 150, b: wide ? 16 : 110 });
    };
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    fit();
    return () => ro.disconnect();
  }, [drawn, shut, acting]);

  // Escape closes the open plant first; the sheet's own Escape has it after that.
  useEffect(() => {
    if (!open && !story) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      go(null);
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [open, story, go]);
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 8_000);
    return () => window.clearTimeout(t);
  }, [toast]);

  // While a tale is read, the stage acts it out.
  useEffect(() => {
    scene.current?.tell(acting && tale ? { key: `${teller}-${tale.at}`, clock, cues: tale.cues, secs: tale.secs } : null);
  }, [acting, tale, teller, clock]);

  /* ── what a tap does ── */
  const act = async (a: PlantAct, say?: (next: PlantState[]) => string) => {
    if (busy) return;
    setBusy(true);
    setAhead(0);
    const got = await sendPlant(a);
    setBusy(false);
    if (!got.ok) {
      if (got.out) useDeskAuth.getState().lost();
      return setToast({ text: "That didn't save. Try again." });
    }
    setNow(Date.now());
    setLoad((cur) => (cur.state === "ready" ? { ...cur, plants: got.plants } : { state: "ready", plants: got.plants, absent: [], journeys: {}, tales: {}, film: [] }));
    if (a.action === "plant-fill" && a.plants.length === 1 && !a.day) scene.current?.pour(a.plants[0]!);
    setToast(say ? { text: say(got.plants), ...(a.action !== "plant-every" && { undo: got.id }) } : null);
  };
  const nextOf = (id: PlantId) => (all: PlantState[]) => dayWord(all.find((p) => p.id === id)!.due!);
  const fill = (ids: PlantId[], day?: string) => void act({ action: "plant-fill", plants: ids, ...(day && { day }) }, (all) => `Next ${ids[0] === "humidifier" ? "change" : "fill"} ${nextOf(ids[0]!)(all)}`);
  const wait = (id: PlantId) => void act({ action: "plant-wait", plants: [id] }, (all) => `I'll ask again ${nextOf(id)(all)}`);

  const by = (id: PlantId) => plants?.find((p) => p.id === id);
  const card = open ? by(open) : undefined;
  const slider = (
    <footer className="pl-ahead">
      <label htmlFor="pl-ahead">
        <span>Look ahead</span>
        <output htmlFor="pl-ahead">{ahead ? dayWord(at) : "Today"}</output>
      </label>
      <input id="pl-ahead" type="range" min={0} max={AHEAD_MAX} value={ahead} onChange={(e) => setAhead(Number(e.target.value))} aria-valuetext={ahead ? dayWord(at) : "Today"} />
    </footer>
  );
  const said = plants && !ahead ? overheard(plants, sky, now) : null;
  let panel: ReactNode;
  if (!plants)
    panel = (
      <p className="pl-note" role="status">
        {load.state === "idle" ? "Reading the dates…" : load.state === "off" ? "The private store isn't set up on this copy of the Desk." : "The dates didn't load."}
        {load.state === "failed" && (
          <button type="button" className="pl-back" onClick={read}>
            Try again
          </button>
        )}
      </p>
    );
  else if (card) panel = <Card p={card} told={!!tale} at={at} now={now} busy={busy} onBack={() => go(null)} onFill={(day) => fill([card.id], day)} onWait={() => wait(card.id)} journey={load.state === "ready" ? load.journeys[card.id] : undefined} onRepot={(day) => void act({ action: "plant-repot", plant: card.id, ...(day && { day }) }, () => `${PLANTS[card.id].name} has a new pot`)} onEvery={(every) => void act({ action: "plant-every", plant: card.id, every })} />;
  else if (told) panel = <Story a={told} told={!!tale} onBack={() => go(null)} />;
  else
    // The room being looked at comes first.
    panel = [said && (
      <button type="button" className="pl-said" key="said" onClick={() => go(said.who)}>
        <span>“{said.text}”</span>
        <small>{PLANTS[said.who].name}, overheard at court</small>
      </button>
    ),
    ...[...PLANT_GROUPS].sort((a, b) => Number(b === place && b === "office") - Number(a === place && a === "office")).map((g) => {
      const ids = inGroup(g), empty = ids.filter((id) => (daysLeft(by(id)!, at) ?? 1) <= 0);
      return (
        <section className="pl-grp" key={g}>
          <div className="pl-gh">
            <h3>{GROUP_NAME[g]}</h3>
            <small>{everyWord(ids.map((id) => by(id)!.every))}</small>
          </div>
          {ids.map((id) => (
            <Row key={id} p={by(id)!} at={at} name={g === "humidifier" ? "Refill it" : PLANTS[id].name} kind={g === "humidifier" ? undefined : PLANTS[id].kind} onOpen={() => go(id)} onNear={(on) => scene.current?.solo(on ? id : null)} />
          ))}
          {empty.length > 1 && !ahead && (
            <button
              type="button"
              className="pl-act"
              disabled={busy}
              onClick={() => {
                setPlace(g as Place);
                fill(empty);
              }}
            >
              {empty.length === ids.length ? `Filled ${ids.length === 3 ? "all three" : "both"}` : `Filled the ${empty.length} due`}
            </button>
          )}
        </section>
      );
    }),
    load.state === "ready" && load.film.length > 0 && <PlantFilm key="film" film={load.film} />,
    absent.length > 0 && (
      <section className="pl-grp" key="absent">
        <div className="pl-gh">
          <h3>Absent from court</h3>
        </div>
        {absent.map((a) => (
          <button
            key={a.name}
            type="button"
            className="pl-row"
            onClick={() => {
              setStory(a.name);
              side.current?.scrollTo({ top: 0 });
            }}
          >
            <span className="pl-n">
              {a.name}
              <small>{a.species}</small>
            </span>
            <span className="pl-d">{a.fate === "gone" ? "in memoriam" : "away"}</span>
          </button>
        ))}
      </section>
    ),
    <section className="pl-about is-lore" key="story">
      <h4>How the court came up</h4>
      {COURT_STORY.map((t) => (
        <p key={t}>{t}</p>
      ))}
    </section>];

  return (
    <div className="pl-root" ref={box} data-open={shut ? undefined : ""} data-acting={acting ? "" : undefined} data-phone={phone || undefined}>
      <div className="pl-stage" ref={stage} role="img" aria-label={`The ${place === "office" ? "office plants" : "plant cabinet"} in 3D. Drag to turn it, tap a plant to open it.`}>
        {drawn !== "on" && <p className="pl-load">{drawn === "none" ? "This browser can't draw the plants in 3D." : "Lighting the cabinet…"}</p>}
      </div>
      <div className="pl-tags" ref={tags} aria-hidden="true">
        {drawn === "on" &&
          (plants ?? []).filter((p) => placeOf(p.id) === place).map((p) => {
            const n = daysLeft(p, at);
            return (
              <span key={p.id} data-t={p.id} className={n !== null && n <= 0 ? "is-due" : undefined}>
                {PLANTS[p.id].name}
                {n !== null && <b>{n <= 0 ? "due" : `${n} ${n === 1 ? "day" : "days"}`}</b>}
              </span>
            );
          })}
      </div>
      <header className="pl-head">
        {!phone && (
          <button type="button" className="pl-back" onClick={() => navigateTo("/haven")}>
            <span aria-hidden="true">‹</span> Haven
          </button>
        )}
        <h2>Plants</h2>
        <p className="pl-court">The royal court of vines and nobles</p>
        <p className="pl-sum">{plants ? summaryLine(plants, at) : ""}</p>
        <div className="pl-places" role="group" aria-label="Where">
          {(["cabinet", "office"] as const).map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={p === place}
              onClick={() => {
                setPlace(p);
                go(null);
              }}
            >
              {GROUP_NAME[p]}
            </button>
          ))}
        </div>
      </header>
      {tale && <TellButton state={telling.state} secs={tale.secs} onTap={telling.toggle} />}
      <aside data-telling={telling.state === "off" || telling.state === "failed" ? undefined : ""} className="pl-side" ref={side} aria-live="polite">
        {panel}
        {phone && !open && !told && plants && slider}
      </aside>
      {!phone && plants && slider}
      <div className={`pl-toast${toast ? " is-on" : ""}`} role="status">
        <span>{toast?.text}</span>
        {toast?.undo && (
          <button type="button" onClick={() => void act({ action: "plant-undo", id: toast.undo! })}>
            Undo
          </button>
        )}
      </div>
    </div>
  );
}

/** How far a date moved itself off the plain count of days. */
function movedWord(p: PlantState): string {
  const by = p.last === null || p.due === null ? 0 : dayNumber(p.due) - dayNumber(p.last) - p.every;
  return by ? `${Math.abs(by)} ${Math.abs(by) === 1 ? "day" : "days"} ${by > 0 ? "later" : "sooner"} than usual. ` : "";
}

const everyWord = (days: number[]) => (new Set(days).size === 1 ? `Every ${days[0]} ${days[0] === 1 ? "day" : "days"}` : `Every ${Math.min(...days)} to ${Math.max(...days)} days`);

function Row({ p, at, name, kind, onOpen, onNear }: { p: PlantState; at: number; name: string; kind?: string; onOpen: () => void; onNear: (on: boolean) => void }) {
  const n = daysLeft(p, at), level = levelOf(p, at), due = n !== null && n <= 0 ? " is-due" : "";
  return (
    <button type="button" className="pl-row" onClick={onOpen} onPointerEnter={(e) => e.pointerType === "mouse" && onNear(true)} onPointerLeave={() => onNear(false)}>
      <span className="pl-n">
        {name}
        {kind && <small>{kind}</small>}
      </span>
      <span className={`pl-d${due}`}>{n === null ? "when was the last?" : dueWord(n)}</span>
      <span className="pl-bar">{level !== null && <i className={due.trim()} style={{ width: `${Math.max(2, level * 100)}%` }} />}</span>
    </button>
  );
}

function Card({ told, p, at, now, busy, journey, onBack, onFill, onWait, onRepot, onEvery }: { told: boolean; p: PlantState; at: number; now: number; busy: boolean; journey?: string[]; onRepot: (day?: string) => void; onBack: () => void; onFill: (day?: string) => void; onWait: () => void; onEvery: (n: number) => void }) {
  const noble = COURT[p.id], { name, title, kind, where } = PLANTS[p.id];
  const hum = p.id === "humidifier", did = hum ? "refilled" : "filled";
  const n = daysLeft(p, at), pct = Math.round((levelOf(p, at) ?? 0) * 20) * 5;
  const line = n === null ? `When was it last ${did}?` : n <= 0 ? (hum ? "Time for fresh water" : "Should be empty. Feel the soil first.") : hum ? `Fresh water ${dueWord(n)}` : pct >= 100 ? "Full" : pct === 0 ? "Should be nearly empty" : `About ${pct}% of its water left`;
  const step = (by: number) => (
    <button type="button" className="pl-step" disabled={busy || p.every + by < EVERY_MIN || p.every + by > EVERY_MAX} aria-label={by < 0 ? "One day less" : "One day more"} onClick={() => onEvery(p.every + by)}>
      {by < 0 ? "−" : "+"}
    </button>
  );
  return (
    <>
      <button type="button" className="pl-back" onClick={onBack}>
        <span aria-hidden="true">‹</span> All plants
      </button>
      <div className="pl-noble">
        {isHouse(p.id) && <Arms id={p.id} house={noble!.house} />}
        <div>
          <h3 className="pl-name">{name}</h3>
          {title && <p className="pl-title">{title}</p>}
        </div>
      </div>
      <p className="pl-sub">
        {noble?.species ?? kind}
        <br />
        {where}
      </p>
      <p className={`pl-big${n !== null && n <= 0 ? " is-due" : ""}`}>{line}</p>
      {p.why && <p className="pl-why">{movedWord(p)}{p.why}</p>}
      <div className="pl-acts">
        <button type="button" className="pl-act is-pri" disabled={busy} onClick={() => onFill()}>
          {hum ? "Refilled it" : "Filled it"}
        </button>
        {!hum && p.last !== null && (
          <button type="button" className="pl-act" disabled={busy} onClick={onWait}>
            Still damp, ask in 3 days
          </button>
        )}
        <label className="pl-other">
          {p.last === null ? "Pick the day" : "It was another day"}
          <input type="date" max={dayKey(now)} disabled={busy} value="" onChange={(e) => e.target.value && e.target.value <= dayKey(now) && onFill(e.target.value)} />
        </label>
      </div>
      <dl>
        {p.last !== null && (
          <>
            <dt>Last {did}</dt>
            <dd>{dayWord(p.last)}</dd>
          </>
        )}
        {p.due !== null && (
          <>
            <dt>Next</dt>
            <dd>{dayWord(p.due)}</dd>
          </>
        )}
        <dt>{hum ? "Every" : "Usually every"}</dt>
        <dd className="pl-every">
          {step(-1)}
          <span>
            {p.every} {p.every === 1 ? "day" : "days"}
          </span>
          {step(1)}
        </dd>
      </dl>
      <p className="pl-note">{NOTE[p.id] ?? POT}</p>
      {!hum && <Repot p={p} at={at} now={now} busy={busy} onRepot={onRepot} />}
      {noble && (
        <>
          <section className="pl-about is-lore">
            <h4>The tale</h4>
            <p className="pl-motto">
              “{noble.motto}”
            </p>
            <TaleText text={journey ?? noble.lore} told={told} />
            <h4>{noble.house}</h4>
            <p>{noble.seat}</p>
          </section>
          <section className="pl-about">
            <h4>The plant</h4>
            <p>{noble.about}</p>
            <h4>Likes</h4>
            <ul>
              {noble.likes.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
            <h4>Doesn&apos;t like</h4>
            <ul>
              {noble.dislikes.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
            <p className="pl-cats">{noble.cats}</p>
          </section>
        </>
      )}
    </>
  );
}

/** When the pot may be too small: a guess from the calendar, and the signs that say it for real. */
function Repot({ p, at, now, busy, onRepot }: { p: PlantState; at: number; now: number; busy: boolean; onRepot: (day?: string) => void }) {
  const r = repotOf(p), time = r !== null && r.look <= at;
  return (
    <section className="pl-about">
      <h4>A bigger pot</h4>
      {r && p.potted !== null ? (
        <p>
          <b className={time ? "is-due" : undefined}>{time ? "Time to look at the roots." : `Look at the roots from ${monthWord(r.look)}.`}</b> In this pot since about {monthWord(p.potted)}. easyplant says to expect at least 18 months from one, so until about {monthWord(r.due)}, and spring is the best time to move a plant. Go sooner if you see a few of these together:
        </p>
      ) : (
        <p>It rarely needs one before 18 months in the same pot, and spring is the best time. These, a few together, say it does:</p>
      )}
      <ul>
        {POT_SIGNS.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
      <div className="pl-acts">
        <button type="button" className="pl-act" disabled={busy} onClick={() => onRepot()}>
          Repotted it
        </button>
        <label className="pl-other">
          It was another day
          <input type="date" aria-label="The day it was repotted" max={dayKey(now)} disabled={busy} value="" onChange={(e) => e.target.value && e.target.value <= dayKey(now) && onRepot(e.target.value)} />
        </label>
      </div>
    </section>
  );
}

/** A house's arms, the same ones its banners carry in 3D. */
function Arms({ id, house }: { id: House; house: string }) {
  return (
    <svg className="pl-arms" viewBox="0 -4 200 272" role="img" aria-label={`The arms of ${house}`} strokeLinejoin="round" strokeLinecap="round">
      {HOUSE_LOOK[id].arms.map((s, i) => (
        <path key={i} d={s.d} fill={s.line ? "none" : s.fill} stroke={s.line ? s.fill : "none"} strokeWidth={s.line} />
      ))}
    </svg>
  );
}

/** A noble who isn't here: who they are, and what became of them. */
function Story({ a, told, onBack }: { a: Absent; told: boolean; onBack: () => void }) {
  return (
    <>
      <button type="button" className="pl-back" onClick={onBack}>
        <span aria-hidden="true">‹</span> All plants
      </button>
      <h3 className="pl-name">{a.name}</h3>
      {a.title && <p className="pl-title">{a.title}</p>}
      <p className="pl-sub">
        {a.species}
        <br />
        {a.fate === "gone" ? "In memoriam" : "Away from court"}
      </p>
      <section className="pl-about is-lore">
        <TaleText text={a.lore} told={told} />
      </section>
    </>
  );
}
