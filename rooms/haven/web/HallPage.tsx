import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Private } from "@ceo/engine/web/Private.tsx";
import { useRoomShown } from "@ceo/engine/web/roomReady.ts";
import { useHome, type DeviceReading } from "@ceo/desk/homeDevices.ts";
import type { HavenPlan, PlanLoad, PlanRoom } from "./data.ts";
import { chipsBeside, VacuumModes, type Suction, type Water } from "./DevicePops.tsx";
import { homeRooms, isCleaning, vacuumLine } from "./floorPlace.ts";
import type { FloorInsets, FloorStage } from "./floorStage.ts";
import { HallLive } from "./LiveRun.tsx";
import { useLiveMap } from "./liveRun.ts";
import { RoomMap, vacuumName } from "./RoomMap.tsx";
import { Said } from "./Said.tsx";
import { pct } from "./say.ts";
import { matchVacuumRooms } from "./vacuumMatch.ts";
import { cleanedAt, cleanWeek, feet, lastWay, nextClean, PART_NAME, roomsDone, useVacuumLog, type CleanDay } from "./vacuumLog.ts";
import { runOnPlan } from "./vacuumPlace.ts";
import "./sheetfull.css";
import "./hall.css";

/**
 * The Hall page: the vacuum, on the home's own floors (floorStage.ts). The floors are the control: pick rooms on them
 * and they come up polished, then send it. While it is out it is drawn where its own map says it is; home again, the way
 * it last drove lies on the floor and can be watched once more.
 */
const reduce = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

/** Its past seven days: a brass bar a day, as tall as the floor it cleaned. */
function CleanWeek({ days }: { days: readonly CleanDay[] }) {
  const top = Math.max(...days.map((d) => d.m2 ?? 0));
  return (
    <section className="hl-week" aria-label="Its week of cleaning">
      <h4>Past week</h4>
      <ol>
        {days.map((d, i) => (
          <li key={i} data-short={d.short || undefined} aria-label={`${d.name}: ${d.m2 === null ? "not known" : d.m2 ? `${feet(d.m2)} square feet in ${d.minutes} minutes${d.short ? ", cut short" : ""}` : "no clean"}`}>
            <b aria-hidden="true">{d.m2 ? feet(d.m2) : ""}</b>
            <i aria-hidden="true" style={{ height: `${((d.m2 ?? 0) / top) * 64}px`, animationDelay: `${i * 60}ms` }} />
            <small aria-hidden="true">{d.name}</small>
          </li>
        ))}
      </ol>
      <p>Square feet cleaned a day.{days.some((d) => d.short) ? " Striped was cut short." : ""}</p>
    </section>
  );
}

export function HallPage({ devices, asking = false, connected, room, plan, planState = "ready" }: { devices: DeviceReading[] | null; asking?: boolean; connected: boolean; room?: PlanRoom; plan: HavenPlan | null; planState?: PlanLoad["state"] }) {
  const act = useHome((s) => s.act);
  const busy = useHome((s) => s.busy);
  const shown = useRoomShown();
  const v = devices?.find((d) => d.kind === "vacuum") ?? null;
  const names = useMemo(() => v?.rooms ?? [], [v]);
  // Opened from a room of its own, that room starts picked (#718).
  const [pick, setPick] = useState<string[]>(() => {
    const own = v && room ? vacuumName(names, room, plan ? homeRooms(plan) : undefined) : null;
    return own ? [own] : [];
  });
  const [suction, setSuction] = useState<Suction>("");
  const [water, setWater] = useState<Water>("");
  const rooms = useMemo(() => (plan ? homeRooms(plan) : []), [plan]);
  /** The vacuum's name for each plan room it knows. */
  const matched = useMemo(() => matchVacuumRooms(names, rooms), [names, rooms]);
  const off = !v?.online || busy !== null;
  const cleaning = !!v && isCleaning(v.state, v.online);
  const live = useLiveMap(v?.id ?? null, cleaning && shown);
  const run = useMemo(() => (plan && live?.kind === "map" ? runOnPlan(plan, live.map) : null), [plan, live]);
  const log = useVacuumLog(v?.id ?? null, !!v?.online && !cleaning && shown);
  const last = useMemo(() => (plan && log?.map && !cleaning ? lastWay(plan, log.map) : null), [plan, log, cleaning]);
  const did = useMemo(() => (log?.map ? roomsDone(log.map) : null), [log]);
  const week = useMemo(() => (log?.week ? cleanWeek(log.week, Date.now()) : null), [log]);
  const [replay, setReplay] = useState(false);
  const done = useMemo(() => new Map(live?.kind === "map" ? live.map.rooms.map((r) => [r.name, r]) : []), [live]);
  const toggle = useCallback((n: string) => setPick((p) => (p.includes(n) ? p.filter((x) => x !== n) : [...p, n])), []);
  const tap = useRef<(id: string) => void>(() => undefined);
  tap.current = (id) => {
    const n = matched.get(id);
    if (n && !off) toggle(n);
  };

  /* ── the stage ── */
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const stage = useRef<FloorStage | null>(null);
  const labels = useRef(new Map<string, HTMLElement>());
  const [near, setNear] = useState(false);
  const [gl, setGl] = useState<"idle" | "on" | "none">("idle");
  const insets = useCallback((): FloorInsets => {
    const r = root.current?.getBoundingClientRect(), p = panel.current?.getBoundingClientRect();
    if (!r || !p) return { top: 0, right: 0, bottom: 0, left: 0 };
    return p.width < r.width * 0.7 ? { top: 18, right: r.right - p.left, bottom: 18, left: 12 } : { top: 6, right: 4, bottom: 48, left: 4 };
  }, []);
  // Nothing is drawn while the plan is on its way: a floor with no rooms on it says nothing.
  const coming = !plan && planState === "idle";
  useEffect(() => {
    if (coming) return;
    let gone = false, ro: ResizeObserver | null = null;
    void import("./floorStage.ts")
      .then((m) => {
        if (gone || !canvas.current) return;
        const s = new m.FloorStage(canvas.current, plan, { onToggle: (id) => tap.current(id), onMachine: () => setNear((n) => !n), onReplayed: () => setReplay(false) }, reduce());
        stage.current = s;
        s.setInsets(insets());
        s.setLabels(labels.current);
        ro = new ResizeObserver(() => s.setInsets(insets()));
        if (root.current) ro.observe(root.current);
        setGl("on");
      })
      .catch(() => !gone && setGl("none"));
    return () => {
      gone = true;
      ro?.disconnect();
      stage.current?.dispose();
      stage.current = null;
    };
  }, [insets, plan, coming]);
  useEffect(() => stage.current?.setShown(shown), [shown, gl, plan]);
  useEffect(() => stage.current?.setNear(near), [near, gl, plan]);
  useEffect(() => stage.current?.replay(replay), [replay, gl, plan]);
  useEffect(() => {
    stage.current?.set({
      picked: rooms.filter((r) => pick.includes(matched.get(r.id) ?? "\0")).map((r) => r.id),
      known: rooms.filter((r) => matched.has(r.id)).map((r) => r.id),
      online: !!v?.online,
      cleaning,
      alert: (v?.alerts.length ?? 0) > 0,
      run,
      last,
    });
  }, [rooms, matched, pick, v, cleaning, run, last, gl]);

  const { chips } = chipsBeside(names, plan);
  const mode = { ...(suction && { suction }), ...(water && { water }) };
  const order = live?.kind === "map" ? live.map.rooms.filter((r) => r.order !== null).sort((a, b) => a.order! - b.order!) : [];
  return (
    <div className="hl" ref={root} data-gl={gl}>
      <div className="hl-stage">
        <canvas ref={canvas} className="hl-gl" aria-hidden="true" />
        {gl !== "none" && rooms.length > 0 && (
          <div className="hl-tags" role="group" aria-label="Rooms on the floor plan">
            {rooms.map((r) => {
              const n = matched.get(r.id), on = !!n && pick.includes(n), at = n ? done.get(n) : undefined;
              const keep = (el: HTMLElement | null) => void (el ? labels.current.set(r.id, el) : labels.current.delete(r.id));
              return n ? (
                <button key={r.id} ref={keep} type="button" className="hl-tag" role="checkbox" aria-checked={on} aria-label={`Clean ${r.name}`} disabled={off} onClick={() => toggle(n)}>
                  <span>
                    {r.name}
                    {cleaning && at?.pct != null && <small>{at.pct}%</small>}
                  </span>
                </button>
              ) : (
                <span key={r.id} ref={keep} className="hl-tag is-off">
                  <span>{r.name}</span>
                </span>
              );
            })}
          </div>
        )}
        {!plan && !coming && <p className="hl-noplan">{planState === "waiting" ? "Add your floor plan on the House page and your rooms show here." : "Your floor plan didn't load, so the rooms can't be shown. Reload the page to try again."}</p>}
        {gl === "on" && plan && v && (
          <div className="hl-near">
            <button type="button" onClick={() => setNear((n) => !n)}>
              {near ? "Back to the floor" : "See it up close"}
            </button>
            {last && !near && !reduce() && (
              <button
                type="button"
                onClick={() => {
                  setPick([]);
                  setReplay((r) => !r);
                }}
              >
                {replay ? "Stop the replay" : "Replay last clean"}
              </button>
            )}
          </div>
        )}
        {gl === "none" && plan && <RoomMap plan={plan} names={names} picked={pick} onToggle={toggle} cleaning={cleaning} disabled={off} />}
      </div>
      <section className="hl-panel" data-picking={pick.length > 0 || undefined} ref={panel} aria-label="Vacuum">
        {!v && asking ? (
          <h3 role="status">Asking the vacuum…</h3>
        ) : !v ? (
          <>
            <h3>Not connected yet</h3>
            <p className="hl-note">{connected ? "Roborock is connected but sent no vacuum." : "Waiting for Roborock: connect it from Today → Home with the emailed code."}</p>
          </>
        ) : (
          <>
            <h3>{vacuumLine(v, run?.room ?? null)}</h3>
            <p className={`hl-charge${(v.battery ?? 100) < 15 ? " is-warn" : ""}`}>
              <i aria-hidden="true">
                <i style={{ width: `${Math.max(0, Math.min(100, v.battery ?? 0))}%` }} />
              </i>
              <b>{pct(v.battery)}%</b> battery
            </p>
            {v.alerts.length > 0 && <p className="hl-note is-warn">{v.alerts.join(", ")}</p>}
            {!cleaning && v.online && (v.schedule || log?.last) && (
              <dl className="hl-when">
                {v.schedule && (
                  <div>
                    <dt>Next clean</dt>
                    <dd>{nextClean(v.schedule, Date.now())}</dd>
                  </div>
                )}
                {log?.last && (
                  <div>
                    <dt>{log.last.whole ? "Last clean" : "Last clean, cut short"}</dt>
                    <dd>
                      {cleanedAt(log.last.at, Date.now())}
                      <small>
                        {log.last.minutes} min, {feet(log.last.m2)} sq ft
                      </small>
                      {did && <small>{did}</small>}
                    </dd>
                  </div>
                )}
              </dl>
            )}
            {cleaning && order.length > 0 && (
              <ol className="hl-run">
                {order.map((r) => (
                  <li key={r.segment} data-state={r.state}>
                    <span>{r.name}</span>
                    <b>{r.state === "done" ? "Done" : r.pct !== null ? `${r.pct}%` : "Next"}</b>
                  </li>
                ))}
              </ol>
            )}
            {/* Its map couldn't be laid over the plan: its own drawing of the run instead. */}
            {cleaning && live !== null && !run && <HallLive device={v.id} battery={v.battery} />}
            {names.length === 0 && <p className="hl-note">The vacuum hasn't sent its map's room names yet.</p>}
            {chips.length > 0 && (
              <div className="hl-chips" role="group" aria-label={plan ? "More rooms on the vacuum's map" : "Rooms on the vacuum's map"}>
                {chips.map((r) => (
                  <button key={r} type="button" aria-pressed={pick.includes(r)} disabled={off} onClick={() => toggle(r)}>
                    {r}
                  </button>
                ))}
              </div>
            )}
            <VacuumModes suction={suction} water={water} onSuction={setSuction} onWater={setWater} />
            {names.length > 0 && (
              <button type="button" className="hl-go" disabled={off || !pick.length} onClick={() => void act("vacuum.rooms", v.id, pick, mode).then((ok) => ok && setPick([]))}>
                {pick.length ? `Clean ${pick.join(", ")}` : plan ? "Pick rooms on the floor" : "Pick rooms above"}
              </button>
            )}
            <div className="hl-more">
              <button type="button" disabled={off} onClick={() => void act("vacuum.start", v.id, undefined, mode)}>
                Clean everywhere
              </button>
              {/* On its dock there is nothing to pause or send home. */}
              {!/^(docked|charging)/.test(v.state) && (
                <>
                  <button type="button" disabled={off} onClick={() => void act("vacuum.pause", v.id)}>
                    Pause
                  </button>
                  <button type="button" disabled={off} onClick={() => void act("vacuum.dock", v.id)}>
                    Dock
                  </button>
                </>
              )}
            </div>
            <Said />
            {!cleaning && week && <CleanWeek days={week} />}
            {!cleaning && log && log.parts.length > 0 && (
              <ul className="hl-parts" aria-label="Life left in its parts">
                {log.parts.map((p) => (
                  <li key={p.id} data-due={p.left <= 5 || undefined}>
                    <span>{PART_NAME[p.id]}</span>
                    <i aria-hidden="true">
                      <i style={{ width: `${p.left}%` }} />
                    </i>
                    <b>{p.left === 0 ? "Due" : `${p.left}%`}</b>
                  </li>
                ))}
              </ul>
            )}
            {!cleaning && log?.totals && (
              <p className="hl-note">
                {log.totals.count.toLocaleString("en-US")} cleans and {feet(log.totals.m2)} sq ft so far.
              </p>
            )}
            <p className="hl-model">
              <Private>{v.model || "Roborock"}</Private>
            </p>
          </>
        )}
      </section>
    </div>
  );
}
