import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useOutside } from "@ceo/engine/web/home/outside.ts";
import { mountainHour } from "@ceo/desk/ilyrTime.ts";
import { heldMessage, IdeaCard, ideaTitle, nextCheck, useSetup } from "@ceo/desk/IdeaCard.tsx";
import { ago } from "@ceo/desk/foundryGraph.ts";
import "@ceo/desk/flow/index.ts";
import { SetupAsks } from "@ceo/desk/skippy/SetupAsks.tsx";
import { useHide } from "@ceo/engine/web/hide.ts";
import { useIsPhone } from "@ceo/engine/web/phone.ts";
import { useRoomReady, useRoomShown, useSceneReady } from "@ceo/engine/web/roomReady.ts";
import { useRoomViews } from "@ceo/engine/web/roomViews.ts";
import { useScreenContext } from "@ceo/engine/web/screen.ts";
import { DeskSignIn } from "@ceo/engine/web/SignIn.tsx";
import { ensureSignedIn, useDeskAuth } from "@ceo/engine/web/signin.ts";
import { remarksByIssue, useWorldFeed } from "../../../apps/world/src/chronicle.ts";
import { openIdeas, REPO, useFoundry, withTrails } from "../../../apps/world/src/foundry.ts";
import { useUsage } from "../../../apps/world/src/usage.ts";
import { hallJobs, inOrder, orderAt, replay, STATIONS, usd, type Job, type Station, askedWords, standing } from "../data/hall.ts";
import { useLine } from "../data/line.ts";
import { Changelog } from "./Changelog.tsx";
import type { HallScene, Insets, SceneJob } from "./hall/scene.ts";
import { JobPanel, when } from "./JobPanel.tsx";
import { Propose, SetupNote } from "./Propose.tsx";
import { layTags, type Tag } from "./tags.ts";
import { UsagePanel } from "./UsagePanel.tsx";
import "./foundry.css";

export { heldMessage, IdeaCard, ideaTitle, nextCheck, useSetup };

/**
 * The Foundry (#1372): an AI factory you look into. One 3D hall fills the page (hall/scene.ts); every idea, build and
 * ship is a thing on its belt, moving from Asked to Live, built only as far as its real steps are done, with its usage
 * pouring in from a wall of computers. The strip at the foot walks between the stations and holds what can be done:
 * suggest an idea, read everything that shipped, walk the line job by job, or play the last day again. A tap on a job
 * opens it (JobPanel.tsx). On a phone the hall is above, the station's jobs are a list under the thumb, and the stations
 * open from the Foundry's button in the Desk's own bar, never as a second bar.
 */

const HOUR = 3_600_000, DAY = 24 * HOUR;
/** The last day plays in this long. */
const REPLAY_MS = 50_000;
/** How long the walk stops at each job. */
const WALK_MS = 7_500;
const NUMBER = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"];

/** The morning ideas come at 9:00 Mountain time. */
export function nextIdeas(now: number): number {
  let wait = Math.round((9 - mountainHour(now)) * 60) * 60_000;
  if (wait <= 0) wait += 24 * HOUR;
  return now + wait - (now % 60_000);
}

/** A mark for each station in the phone's bar: a thought, a drawing, an arm, a scanner, a shelf. */
const MARKS = [
  "M12 4a6 6 0 0 0-3.4 10.9V17h6.8v-2.1A6 6 0 0 0 12 4ZM9.6 20h4.8",
  "M4 20h16M6 16 16.2 5.8l2 2L8 18H6v-2ZM14 8l2 2",
  "M5 20h8M9 20v-5M9 15 6.5 9.5 14 5l5 3.5M19 8.5v3M17 11.5h4",
  "M6 20V5h12v15M3.5 12.5h17M9.5 9h5M9.5 16h5",
  "M4.5 4.5h15v15h-15ZM4.5 12h15M12 4.5v15",
].map((d) => (
  <svg key={d} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
));

type Panel = { kind: "job"; id: string } | { kind: "ideas" | "usage" | "log" | "signin" };

const sceneJob = (j: Job): SceneJob => ({ id: j.id, art: j.art, color: j.color, stage: j.stage, progress: j.progress, on: j.on, needs: j.needs !== null, usd: j.usd ?? 0, fable: /fable/i.test(j.model ?? ""), at: orderAt(j) });

export function FoundryPage({ now }: { now: number }) {
  const { connected, data, pending, keptAt } = useFoundry();
  const setup = useSetup(), shown = useRoomShown(), phone = useIsPhone(), hide = useHide((s) => s.on);
  const auth = useDeskAuth((s) => s.auth.status), signedIn = auth === "in";
  const line = useLine(shown), read = line.state === "ready" && signedIn ? line.read : null;
  const world = useWorldFeed(), usage = useUsage();
  useRoomReady(connected);

  /* ── the jobs, now or as they stood ── */
  const changelog = useMemo(() => withTrails(data.changelog, usage.feed?.trails ?? []), [data.changelog, usage.feed]);
  const hall = useMemo(() => hallJobs(data, changelog, pending, usage.feed?.trails ?? null, read, now), [data, changelog, pending, usage.feed, read, now]);
  const [clock, setClock] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const end = useRef(now);
  const jobs = useMemo(() => (clock === null ? hall.jobs : replay(hall.jobs, clock, end.current)), [hall, clock]);
  useEffect(() => {
    if (!playing || !shown) return;
    let last = performance.now();
    const t = window.setInterval(() => {
      const ms = performance.now(), step = ((ms - last) / REPLAY_MS) * DAY;
      last = ms;
      setClock((c) => (c === null || c + step >= end.current ? null : c + step));
    }, 100);
    return () => window.clearInterval(t);
  }, [playing, shown]);
  useEffect(() => {
    if (clock === null) setPlaying(false);
  }, [clock]);

  /* ── where the visitor is ── */
  const [station, setStation] = useState<Station | null>(null);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [walking, setWalking] = useState(false);
  const order = useMemo(() => inOrder(jobs), [jobs]);
  const open = panel?.kind === "job" ? (jobs.find((j) => j.id === panel.id) ?? null) : null;
  const at = open ? order.indexOf(open) : -1;
  // On a phone one station is always in view: the one with the most going on.
  const count = (s: Station) => jobs.filter((j) => j.stage === s);
  const busiest: Station = ([2, 3, 1, 4] as const).find((s) => count(s).length) ?? 0;
  const focus = station ?? (phone ? busiest : null);
  const here = focus === null ? [] : count(focus).sort((a, b) => orderAt(b) - orderAt(a));
  // A crowded station names its jobs on one line each, as the whole hall does.
  const lines = focus === null || (focus !== 4 && here.length > 5);
  const show = useCallback((id: string | null) => {
    setWalking(false);
    setPanel(id ? { kind: "job", id } : null);
  }, []);
  const step = useCallback((by: 1 | -1) => {
    if (order.length) setPanel((p) => {
      const i = p?.kind === "job" ? order.findIndex((j) => j.id === p.id) : -1;
      return { kind: "job", id: order[(i + by + order.length) % order.length]!.id };
    });
  }, [order]);
  const walk = useRef(step);
  walk.current = step;
  useEffect(() => {
    if (!walking || !shown) return;
    const t = window.setInterval(() => walk.current(1), WALK_MS);
    return () => window.clearInterval(t);
  }, [walking, shown]);
  // The walk ends once the last job has had its turn.
  useEffect(() => {
    if (!walking || at !== order.length - 1) return;
    const t = window.setTimeout(() => show(null), WALK_MS - 100);
    return () => window.clearTimeout(t);
  }, [walking, at, order.length, show]);
  const signIn = async () => {
    if ((await ensureSignedIn()) !== "ok") setPanel({ kind: "signin" });
  };
  useEffect(() => {
    if (signedIn) setPanel((p) => (p?.kind === "signin" ? null : p));
  }, [signedIn]);

  /* ── the scene ── */
  const root = useRef<HTMLElement>(null), canvas = useRef<HTMLCanvasElement>(null), aside = useRef<HTMLElement>(null), strip = useRef<HTMLElement>(null), tags = useRef<HTMLDivElement>(null);
  const scene = useRef<HallScene | null>(null);
  const [gl, setGl] = useState<"wait" | "on" | "none">("wait");
  useSceneReady(gl !== "wait");
  const seen = useRef<{ tags: Map<string, boolean>; hover: string | null; overview: boolean }>({ tags: new Map(), hover: null, overview: true });
  seen.current = {
    tags: new Map(jobs.map((j) => [j.id, !phone && !open && (focus === null ? (j.stage > 0 && j.stage < 4) || j.id === hover : j.stage === focus || j.id === hover)])),
    hover,
    overview: lines,
  };
  const refit = useRef(() => {});
  const inset = useRef<Insets>({ l: 0, r: 0, t: 0, b: 0 });
  const lay = useCallback(() => {
    const s = scene.current, c = canvas.current, s0 = seen.current;
    if (!s || !c || !tags.current) return;
    const all: Tag[] = [];
    for (const el of tags.current.children as Iterable<HTMLElement>) all.push({ id: el.dataset.id!, el, show: !!s0.tags.get(el.dataset.id!), dim: s0.hover !== null && s0.hover !== el.dataset.id });
    layTags(s, all, c.clientWidth, c.clientHeight, s0.overview, inset.current.r);
  }, []);
  const pick = useRef(show);
  pick.current = show;
  useEffect(() => {
    let gone = false, ro: ResizeObserver | null = null;
    const fit = () => {
      const r = canvas.current?.getBoundingClientRect(), p = aside.current?.getBoundingClientRect(), f = strip.current?.getBoundingClientRect();
      if (!r) return;
      const beside = !!p && p.width < r.width * 0.75;
      inset.current = { l: 0, r: beside ? Math.max(0, r.right - p.left - 40) : 0, t: r.width > 760 ? 60 : 0, b: f ? Math.max(0, r.bottom - f.top) : 0 };
      scene.current?.insets(inset.current);
    };
    refit.current = fit;
    // A dropped connection gets a second try before the page settles for its lists.
    void import("./hall/scene.ts")
      .catch(() => new Promise((go) => setTimeout(go, 2_500)).then(() => import("./hall/scene.ts")))
      .then(async ({ createHall }) => {
        if (gone || !canvas.current) return;
        const s = (scene.current = createHall(canvas.current, { onPick: (id) => pick.current(id), onHover: setHover, onFrame: lay }));
        ro = new ResizeObserver(fit);
        for (const el of [canvas.current, strip.current]) if (el) ro.observe(el);
        void document.fonts?.ready.then(() => scene.current?.redraw());
        await s.ready;
        if (gone) return;
        setGl("on");
      })
      .catch(() => !gone && setGl("none"));
    return () => {
      gone = true;
      ro?.disconnect();
      scene.current?.dispose();
      scene.current = null;
    };
  }, [lay]);
  const placed = useRef(false);
  useEffect(() => {
    if (!scene.current || !connected) return;
    scene.current.set(jobs.map(sceneJob), !placed.current);
    placed.current = true;
  }, [jobs, gl, connected]);
  const openId = open?.id ?? null;
  useEffect(() => void scene.current?.view({ station: focus, open: openId }), [focus, openId, gl]);
  useEffect(() => void scene.current?.run(shown), [shown, gl]);
  const { look: weather, day, glow } = useOutside(shown);
  useEffect(() => void scene.current?.outside({ look: weather, day, glow }), [weather, day, glow, gl]);
  useEffect(() => void refit.current(), [panel, gl]);
  /* ── the keys: Escape steps back, the arrows step through the jobs once one is open ── */
  useEffect(() => {
    if (!shown || (!panel && station === null && clock === null)) return;
    const key = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement | null)?.closest?.("input:not([type=range]), textarea, select");
      if (e.key === "Escape") {
        if (panel) show(null);
        else if (station !== null) setStation(null);
        else setClock(null);
      } else if (panel?.kind === "job" && !typing && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
        e.preventDefault();
        setWalking(false);
        step(e.key === "ArrowRight" ? 1 : -1);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [shown, panel, station, clock, show, step]);

  /* ── the words ── */
  const works = jobs.filter((j) => j.stage > 0 && j.stage < 4 && !j.needs), needs = clock === null ? hall.jobs.filter((j) => j.needs) : [];
  const spent = works.reduce((s, j) => s + (j.usd ?? 0), 0), busy = works.filter((j) => j.on).length;
  const title = !connected ? "Opening the hall" : works.length ? `${NUMBER[works.length] ?? works.length} in the works` : "All quiet";
  const words = (j: Job) => (hide && !j.issue ? "Private" : j.name);
  const ideas = openIdeas(data.crates, pending);
  useScreenContext(
    shown
      ? {
          room: "foundry",
          tab: panel && panel.kind !== "job" ? { ideas: "Suggest an idea", usage: "Usage", log: "Everything shipped", signin: "Sign in" }[panel.kind] : focus === null ? "The hall" : STATIONS[focus],
          fields: { "in the works": works.length, "being worked on now": busy, "waiting for Nikita": needs.length, "live today": hall.live },
          private: { ...(open && { "open job": [open.name, STATIONS[open.stage], ...open.steps.slice(0, 24).map((s) => `${s.s}: ${s.t}`)] }), jobs: works.slice(0, 16).map((j) => `${j.name} (${STATIONS[j.stage]}, ${Math.round(j.progress * 100)}%)`) },
        }
      : null,
  );
  const stateOf = (j: Job): string => (j.stage === 4 ? when(j.times[4]!, now) : ((j.stage === 0 && j.crate ? null : j.needs) ?? (j.stage === 0 ? (j.crate ? askedWords(j.crate) : "Not started") : j.steps.length ? `${j.steps.filter((s) => s.s === "done").length} of ${j.steps.length}` : j.on ? "Under way" : "Quiet")));
  const toStation = (s: Station) => {
    show(null);
    setStation((cur) => (cur === s && !phone ? null : s));
  };
  // A phone has one bar, the Desk's: its Foundry button opens the stations, and no strip is drawn over it.
  const handed = useRoomViews("foundry", STATIONS.map((n, i) => ({ id: String(i), label: n, icon: MARKS[i], mark: i === 4 && clock === null ? hall.live : standing(jobs, i as Station).going })), String(focus ?? busiest), (id) => toStation(Number(id) as Station));
  const toggle = (kind: "ideas" | "usage" | "log") => {
    setWalking(false);
    setPanel((p) => (p?.kind === kind ? null : { kind }));
  };
  const play = () => {
    show(null);
    if (clock === null) {
      end.current = Date.now();
      setClock(end.current - DAY);
    }
    setPlaying((p) => !p);
  };

  return (
    <div className="wv-page fh-page" data-room="foundry">
      <section ref={root} className="fh-hall" data-gl={gl} data-panel={panel?.kind} data-overview={lines ? "" : undefined} aria-label="The factory hall">
        <canvas ref={canvas} className="fh-cv" role="img" aria-label="The production line, with every job at its station" />

        <header className="fh-head">
          <h1>{title}</h1>
          <p>
            {clock !== null ? (
              `${when(clock, end.current)}. ${busy} on the belt, ${count(4).length} live.`
            ) : needs.length ? (
              <button type="button" className="fh-needs" onClick={() => show(needs[0]!.id)}>
                {needs.length === 1 ? `${words(needs[0]!)}: ${needs[0]!.needs!.charAt(0).toLowerCase()}${needs[0]!.needs!.slice(1)}` : `${NUMBER[needs.length] ?? needs.length} things wait for you`}
              </button>
            ) : connected ? (
              `${busy ? `${busy} being worked on right now. ` : ""}${read ? "Nothing waits for you." : ""}`
            ) : (
              "Connecting to GitHub…"
            )}
          </p>
          {keptAt !== null && <p className="fh-small" role="status">As of {ago(keptAt, now)}, from this device; refreshing.</p>}
        </header>

        {read && clock === null ? (
          <button type="button" className="fh-used" aria-expanded={panel?.kind === "usage"} onClick={() => toggle("usage")}>
            <strong>{usd(spent)}</strong>
            <span>used by these jobs, at list price</span>
            <span className="fh-key">
              <i />
              Opus
              <i data-fable="" />
              Fable
            </span>
          </button>
        ) : (
          auth === "out" && (
            <button type="button" className="fh-used is-out" onClick={() => void signIn()}>
              Sign in for steps and usage
            </button>
          )
        )}

        <div ref={tags} className="fh-tags">
          {jobs.map((j) => (
            <button key={j.id} type="button" data-id={j.id} data-on={j.on || undefined} data-needs={j.needs ? "" : undefined} onClick={() => show(j.id)} onPointerEnter={() => setHover(j.id)} onPointerLeave={() => setHover(null)}>
              <i />
              <span>
                {j.stage > 0 && j.stage < 4 && j.steps.length > 0 && !j.needs && (clock === null || j.log.length > 0) && <b>{Math.round(j.progress * 100)}%</b>}
                <em>{words(j)}</em>
                <small>{j.stage === 4 || (j.stage === 0 && j.crate) ? stateOf(j) : (j.needs ?? (j.usd !== null && clock === null ? usd(j.usd) : j.stage === 0 ? "" : j.on ? "Under way" : "Quiet"))}</small>
              </span>
            </button>
          ))}
        </div>

        <div className="fh-list">
          {handed && focus !== null && (
            <div className="fh-at">
              <button type="button" aria-label={`Back to ${STATIONS[(focus + 4) % 5]}`} onClick={() => toStation(((focus + 4) % 5) as Station)}>‹</button>
              <h2>
                {STATIONS[focus]} <b>{!connected ? "" : focus === 4 && clock === null ? hall.live : here.length}</b>
              </h2>
              <button type="button" aria-label={`On to ${STATIONS[(focus + 1) % 5]}`} onClick={() => toStation(((focus + 1) % 5) as Station)}>›</button>
            </div>
          )}
          {(gl === "none" && !phone ? order : here).map((j) => (
            <button key={j.id} type="button" data-needs={j.needs ? "" : undefined} onClick={() => show(j.id)}>
              {words(j)}
              <span>{stateOf(j)}</span>
            </button>
          ))}
          {phone && here.length === 0 && <p className="fh-small">{connected ? "Nothing here right now." : "Connecting to GitHub…"}</p>}
          {focus === 0 && hall.left.length > 0 && (
            <p className="fh-small">
              Left open, with nobody on it now:{" "}
              {hall.left.map((c, i) => (
                <a key={c.number} href={c.url} target="_blank" rel="noreferrer">
                  {i ? ", " : ""}#{c.number}
                </a>
              ))}
            </p>
          )}
          {phone && (
            <p className="fh-more">
              <button type="button" onClick={() => toggle("ideas")}>Suggest an idea</button>
              <button type="button" onClick={() => toggle("log")}>Everything shipped</button>
              {read && <button type="button" onClick={() => toggle("usage")}>Usage</button>}
              {clock === null && <button type="button" onClick={play}>Replay the day</button>}
            </p>
          )}
        </div>

        {panel && (panel.kind !== "job" || open) && (
          <aside ref={aside} className="fh-panel" data-kind={panel.kind} aria-label={open ? words(open) : undefined}>
            <div className="fh-bar">
              {open && (
                <>
                  <button type="button" onClick={() => (setWalking(false), step(-1))} aria-label="Previous job">‹</button>
                  <span>
                    {at + 1} of {order.length}
                  </span>
                  <button type="button" onClick={() => (setWalking(false), step(1))} aria-label="Next job">›</button>
                </>
              )}
              <button type="button" className="fh-x" onClick={() => show(null)} aria-label="Close">×</button>
            </div>
            <div className="fh-words" key={open?.id ?? panel.kind}>
              {open && <JobPanel job={open} days={read?.days ?? []} now={now} setup={setup} signedIn={signedIn || auth === "off"} onSignIn={() => void signIn()} />}
              {panel.kind === "usage" && read && <UsagePanel read={read} jobs={hall.jobs} now={now} onOpen={show} />}
              {panel.kind === "signin" && <DeskSignIn compact onDone={() => setPanel(null)} onCancel={() => setPanel(null)} />}
              {panel.kind === "ideas" && (
                <>
                  <Propose setup={setup} />
                  {setup !== null && !setup.buttons && <SetupNote />}
                  <SetupAsks room="foundry" />
                  {ideas.length > 0 ? (
                    <section aria-label="Ideas waiting">
                      <h3>Waiting for your pick</h3>
                      <ul className="fh-rows is-jobs">
                        {ideas.map((c) => (
                          <li key={c.number}>
                            <button type="button" onClick={() => show(`i${c.number}`)}>
                              <span>{ideaTitle(c.title)}</span>
                              <b>{askedWords(c)}</b>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </section>
                  ) : (
                    <p className="fh-small">No ideas wait for your pick.{data.shelved > 0 ? ` ${data.shelved} passed for now ${data.shelved === 1 ? "is" : "are"} on GitHub.` : ""}</p>
                  )}
                </>
              )}
              {panel.kind === "log" && (
                <section className="fy-changelog" aria-label="Changelog">
                  <h2>Everything shipped</h2>
                  {changelog.length ? <Changelog changes={changelog} now={now} remarks={remarksByIssue(world.feed?.remarks ?? [])} setup={setup} /> : <p>{connected ? "Nothing shipped yet." : "Connecting to GitHub…"}</p>}
                  <a className="fh-btn" href={`https://github.com/${REPO}/commits/main`} target="_blank" rel="noreferrer">
                    Every change on GitHub
                  </a>
                </section>
              )}
            </div>
          </aside>
        )}

        {(!handed || clock !== null) && <footer ref={strip} className="fh-foot">
          {!handed && <nav className="fh-stations" aria-label="Stations">
            {STATIONS.map((n, i) => (
              <button key={n} type="button" aria-pressed={focus === i} title={i === 4 ? "Live in the last day" : undefined} onClick={() => toStation(i as Station)}>
                <b>{!connected ? "·" : i === 4 && clock === null ? hall.live : standing(jobs, i as Station).going}</b>
                {n}
                {connected && standing(jobs, i as Station).yours > 0 && <small>{standing(jobs, i as Station).yours} for you</small>}
              </button>
            ))}
          </nav>}
          {clock === null ? (
            <div className="fh-acts">
              <button type="button" aria-pressed={panel?.kind === "ideas"} onClick={() => toggle("ideas")}>Suggest an idea</button>
              <button type="button" aria-pressed={panel?.kind === "log"} onClick={() => toggle("log")}>Everything shipped</button>
              <button
                type="button"
                aria-pressed={walking}
                disabled={!order.length}
                onClick={() => {
                  if (walking) return show(null);
                  setPanel({ kind: "job", id: order[0]!.id });
                  setWalking(true);
                }}
              >
                {walking ? "Stop walking" : "Walk the line"}
              </button>
              <button type="button" onClick={play}>Replay the day</button>
            </div>
          ) : (
            <div className="fh-replay">
              <button type="button" onClick={play}>{playing ? "Pause" : "Carry on"}</button>
              <div className="fh-track">
                {hall.jobs.map((j) => (j.times[4] && j.times[4] > end.current - DAY ? <i key={j.id} style={{ left: `${((j.times[4] - end.current + DAY) / DAY) * 100}%` }} /> : null))}
                <input
                  type="range"
                  min={0}
                  max={1000}
                  value={Math.round(((clock - end.current + DAY) / DAY) * 1000)}
                  aria-label="Time"
                  aria-valuetext={when(clock, end.current)}
                  onChange={(e) => {
                    setPlaying(false);
                    setClock(Number(e.target.value) >= 1000 ? null : end.current - DAY + (Number(e.target.value) / 1000) * DAY);
                  }}
                />
              </div>
              <span className="fh-clock">{when(clock, end.current)}</span>
              <button type="button" onClick={() => setClock(null)}>Back to now</button>
            </div>
          )}
        </footer>}
      </section>
    </div>
  );
}
