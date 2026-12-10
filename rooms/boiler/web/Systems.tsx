import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { linkOf as homeLinkOf, LINKS as HAVEN_LINKS, startHome, useHome, VENDORS as HOME_VENDORS } from "@ceo/desk/homeDevices.ts";
import { useWorldFeed } from "../../../apps/world/src/chronicle.ts";
import { CREW, crewOf, useFoundry } from "../../../apps/world/src/foundry.ts";
import { useSystems, type LinkState } from "../../../apps/world/src/systems.ts";
import { formatUsd } from "../../../apps/world/src/usage.ts";
import { clockHeadline, clockState, nextLine, useWorldClock } from "../../../apps/world/src/worldClock.ts";
import { foundryGraph } from "@ceo/desk/foundryGraph.ts";
import { nextCheck, useSetup } from "@ceo/desk/IdeaCard.tsx";
import { useSetupStatus } from "@ceo/desk/SetupCard.tsx";
import { JobBoard } from "@ceo/desk/JobBoard.tsx";
import { LatticeTimings } from "@ceo/desk/LatticeTimings.tsx";
import { DeskTimings } from "@ceo/desk/DeskTimings.tsx";
import { TalkTimings } from "@ceo/desk/TalkTimings.tsx";
import { AnswerTimes } from "@ceo/desk/AnswerTimes.tsx";
import { SystemsGraph } from "./SystemsGraph.tsx";
import { pipeRows, systemsModel, type FlowId, type GState } from "../data/systemsGraph.ts";
import type { TabScores } from "./SystemsNav.tsx";
import { emailLine, linkOf, startEmail, useEmail, type EmailLoad, type EmailStatus } from "../../relay/data/email.ts";
import { startInvoices } from "../../spire/data/invoices.ts";
import { startTexts } from "../../relay/data/texts.ts";
import { startPolymarket } from "../../exchange/data/polymarket.ts";
import { startGreen } from "../../green/data/league.ts";
import { roomLink } from "@ceo/desk/hero/roomLink.ts";
import { Private } from "@ceo/engine/web/Private.tsx";
import { Home } from "@ceo/desk/rooms/Home.tsx";
import { SetupAsks } from "@ceo/desk/skippy/SetupAsks.tsx";
import { useSecurityFeed } from "../data/feed.ts";
import { actionableAlerts } from "../data/pages.ts";
import { OWASP_LLM, owaspTally } from "../data/model.ts";
import { ACCENT, Arrow, RoomDetail } from "./Rack.tsx";
import { PipeBoard } from "./PipeBoard.tsx";
import { Shell } from "./b2/Shell.tsx";
import { pipeHeadline, readPipes } from "../data/pipes.ts";
import { roomCounts, roomFaults, roomSections } from "../data/rooms.ts";
import { jobRows } from "@ceo/desk/jobs.ts";
import { useDeskAuth } from "@ceo/engine/web/signin.ts";
import { reducedMotion } from "@ceo/engine/sigils/wvCanvas.ts";
import { UndoneField } from "@ceo/engine/sigils/UndoneField.tsx";
import "@ceo/desk/rooms/rooms.css";
import "./boiler.css";
import "./plates.css";
import { boilerPipes } from "./PipeSigils.ts";
import { describeRun, useVisualQa } from "@ceo/desk/visualqa/feed.ts";

/**
 * The Boiler Room's Map (#732, the B4 schematic; the particle rack of #390 before it): every real link C.E.O. depends
 * on as brass pipes around the boiler (boiler/PipeBoard.tsx, drawn by boiler/pipeScene.ts), each station read from
 * the feeds below (boiler/pipes.ts), with the fault panel walking whatever is broken, one Fix at a time. The tabs open
 * Controls, Security and Compliance. A line's "whole line" opens its flow under the map (SystemsGraph.tsx, or
 * RoomDetail for a room with no flow drawn yet). Under that, the instruments (the world clock, Gmail, the scheduled
 * jobs), the load timings, what's still to build and the house. Counts and states only, signed in or out. Since #936
 * the map fills the screen and everything under it sits on the deck: solid cards with gold hairlines over a gold wire
 * grid that comes undone into sigil nanites toward the sides, the 3D map's edges carried down the page.
 */

/** Rooms whose real systems are still to come, in the order they're likely to be built; each page says what it waits on. */
const PLANNED: { room: string; name: string; what: string; href?: string }[] = [
  { room: "spire", name: "Spire", what: "The idea scout (PayPal invoices are live)", href: "/spire" },
  { room: "exchange", name: "Exchange", what: "Crypto and stock prices (Polymarket's odds and your US positions are live)", href: "/exchange" },
  { room: "green", name: "Green", what: "The weekly take from OpenAI (Sleeper's league and FantasyPros are live)", href: "/green" },
  { room: "workshop", name: "Workshop", what: "Meshy and the Bambu Lab printer", href: "/workshop" },
  { room: "studio", name: "Studio", what: "OpenAI images, ElevenLabs voices, the render job, TikTok and Instagram", href: "/studio" },
  { room: "haven", name: "The house", what: "Google Nest, below" },
  { room: "breakroom", name: "Break Room", what: "Off the clock; shows the Veil countdown" },
];

const FLOWS: FlowId[] = ["foundry", "boiler", "archive", "relay"];
const isFlow = (id: string | null): id is FlowId => FLOWS.includes(id as FlowId);

/** The line to open: `?room=foundry` (any line's id), else none. */
function firstOpen(): string | null {
  try {
    return new URLSearchParams(window.location.search).get("room");
  } catch {
    return null;
  }
}

const VQA_STATE: Record<string, LinkState> = { ok: "ok", slow: "ok", down: "down", off: "off" };

const sinceWord = (at: number | null, now: number) => {
  if (at === null) return "not yet";
  const m = Math.max(0, Math.round((now - at) / 60_000));
  if (m < 1) return "under a minute ago";
  return m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`;
};

/**
 * The Gmail instrument (#322): the email agent's line, live on the Azure copy since 2026-10-23. Built from the public
 * counts only (`EmailStatus`: counts, states, times), so it reads the same signed in or out; the mail stays on Relay.
 */
function EmailCard({ load, status, now, onFlow }: { load: EmailLoad; status: EmailStatus | null; now: number; onFlow: () => void }) {
  const link = linkOf(status);
  const tone: GState = link === "ok" ? "ok" : link === "down" ? "bad" : link === "slow" ? "run" : "wait";
  const head = load === "off" ? "On the Azure copy" : !status ? emailLine(load, status).replace(/^Email:\s*/, "") : link === "ok" ? "Live, read-only" : emailLine(load, status).replace(/^Email(?: agent)?:?\s*/i, "");
  return (
    <section className={`bx-card is-${tone}`} data-room="relay" aria-label="Gmail">
      <p className="bx-eyb">
        <i className={`bx-lampdot is-${tone}`} aria-hidden="true" /> Gmail · Relay's email line
      </p>
      <h2 className="bx-h2">{head.charAt(0).toUpperCase() + head.slice(1)}</h2>
      <dl className="bx-readout">
        <div>
          <dt>Need you</dt>
          <dd>{status ? status.needsYou : "–"}</dd>
        </div>
        <div>
          <dt>New today</dt>
          <dd>{status ? status.newToday : "–"}</dd>
        </div>
        <div>
          <dt>Cap used</dt>
          <dd>{status ? `${status.budgetPct}%` : "–"}</dd>
        </div>
      </dl>
      <details className="bx-fold">
        <summary>More on this line</summary>
        <p className="bx-note">Your inbox, read from the Azure copy every minute with read-only access. Dialtone sorts, Blasto advises; nothing is ever sent. Only these counts leave the passkey.</p>
        <dl className="bx-facts is-tight">
          <div>
            <dt>Last check</dt>
            <dd>{load === "off" ? "–" : sinceWord(status?.lastCheck ?? null, now)}</dd>
          </div>
          <div>
            <dt>Can wait · noise</dt>
            <dd>{status ? `${status.fyi} · ${status.noise}` : "–"}</dd>
          </div>
        </dl>
      </details>
      <button className="bx-go" type="button" onClick={onFlow}>
        Its whole flow
        <Arrow />
      </button>
    </section>
  );
}

/**
 * Every feed the Boiler Room reads, and the pipe map, room sections and tab counts made from them (#1341: lifted out
 * of the Map so the Overview reads the very same states). Starts the feeds while a Boiler page is open.
 */
export function useBoilerFeeds(now: number) {
  // Polymarket's thread is real (#240): read its odds while this page is open, so the thread shows its true state.
  useEffect(() => startPolymarket(), []);
  useEffect(() => startEmail(), []);
  // The texts hub's links (MacBook, Hub, BlueBubbles, Messages, Dialtone, Blasto): without this feed they read "off"
  // here while the Relay was live (Nikita 2026-11-05).
  useEffect(() => startTexts(), []);
  const emailLoad = useEmail((s) => s.load);
  const emailStatus = useEmail((s) => s.status);
  // So are Sleeper and FantasyPros, through the Green's board (#252).
  useEffect(() => startGreen(), []);
  // And PayPal, through the Spire's invoice counts (#279).
  useEffect(() => startInvoices(), []);
  const linkList = useSystems((s) => s.links);
  // The home devices (#632): their vendors' states, merged here only so the 3D Boiler Room grows no new pipes.
  useEffect(() => startHome(), []);
  const homeVendors = useHome((s) => s.pub?.vendors ?? null);
  // And the Haven's other connections (#637): Google Tasks and King Soopers (#664), by state only.
  const havenLinks = useHome((s) => s.pub?.links ?? null);
  const links = useMemo(() => {
    const m = Object.fromEntries(linkList.map((l) => [l.id, l.state])) as Record<string, LinkState>;
    for (const v of HOME_VENDORS) m[v] = homeLinkOf(homeVendors?.[v]);
    for (const v of HAVEN_LINKS) m[v] = homeLinkOf(havenLinks?.[v]);
    return m;
  }, [linkList, homeVendors, havenLinks]);
  const connected = useFoundry((s) => s.connected);
  const data = useFoundry((s) => s.data);
  const setup = useSetup();
  const next = nextCheck(now);
  const fg = useMemo(() => foundryGraph({ now, connected, data, setup: setup ? { direct: setup.direct, shape: setup.shape, images: setup.images } : null, nextCheck: next }), [now, connected, data, setup, next]);
  const reading = useWorldClock((s) => s.reading);
  const status = useWorldClock((s) => s.status);
  const cstate = clockState(reading, status, now);
  const headline = clockHeadline(reading, status, now);
  const world = useWorldFeed().feed;
  const setupList = useSetupStatus();
  const pings = setupList?.pings.vercel === "done" && setupList.pings.actions === "done";
  const vqa = useVisualQa().feed?.latest ?? null;
  const working = data.crates.find((c) => c.state === "working");
  const building = working ? CREW[crewOf(working, data.crates)].name : null;
  const model = systemsModel({ links, foundry: fg, connected, building, clock: { state: cstate, headline }, world, pings, vqa: vqa ? (VQA_STATE[describeRun(vqa).tone] ?? "off") : "off" });

  const rows = pipeRows(model.nodes, model.over, model.flows);
  const hour = reading?.step ?? null;
  const today = world?.recent.filter((e) => new Date(e.at).toDateString() === new Date(now).toDateString()).length ?? 0;

  // The pipe map (#732): every station read from the feeds this page already has.
  const signedIn = useDeskAuth((s) => s.auth.status === "in");
  const jobs = useFoundry((s) => s.data.jobs);
  const jobList = useMemo(() => jobRows(jobs, now), [jobs, now]);
  const sec = useSecurityFeed().feed;
  const problems = useHome((s) => s.view?.problems);
  // The scans' pipe counts the security scans only: the browser tests (E2E) and the checks have gauges of their own,
  // so one red test run lights one gauge, not three (#1084). The Security tab still lists every workflow.
  const reported = sec?.workflows.filter((w) => (w.state === "pass" || w.state === "fail") && w.id !== "e2e" && w.id !== "checks") ?? [];
  const failing = reported.filter((w) => w.state === "fail");
  // Code findings and package alerts only: Scorecard's posture checks never turn the scans' pipe amber (#901).
  const alerts = actionableAlerts(sec?.alerts)?.open ?? null;
  const pipes = readPipes({
    now,
    nodes: model.nodes,
    links,
    jobs: jobList,
    vqa,
    security: sec ? { failing: failing.map((w) => ({ name: w.name, url: w.url })), reported: reported.length, alerts } : null,
    clock: { state: cstate, at: reading?.at ? Date.parse(reading.at) : null },
    problems: signedIn ? problems : undefined,
  });
  // Room by room (#743): every room's own manifold, with when each link last answered and the caps it runs under.
  const clockAt = reading?.at ? Date.parse(reading.at) : null;
  const lastSeen: Record<string, number | null> = { ...Object.fromEntries(linkList.map((l) => [l.id, l.lastSeen])), step: clockAt, clock: clockAt, worldstate: clockAt, gmail: emailStatus?.lastCheck ?? null };
  const story = world?.story;
  const caps: Record<string, number | null> = {
    gmail: emailStatus ? emailStatus.budgetPct / 100 : null,
    ...(world ? { claude: world.spend.budget > 0 ? world.spend.usd / world.spend.budget : null } : {}),
    ...(story ? { speech: story.elevenBudget ? (story.elevenUsd ?? 0) / story.elevenBudget : null } : {}),
  };
  const sections = roomSections({ now, rows, map: pipes, jobs: jobList, lastSeen, caps, signedIn, security: sec ? { failing: failing.length, reported: reported.length, alerts } : null });
  // The tabs' counts: connections live, scans passing, OWASP risks covered. Counts only.
  const linkCount = Object.values(links);
  const liveLinks = linkCount.filter((x) => x === "ok" || x === "slow").length;
  const tally = owaspTally();
  const covered = tally.covered + tally.tracked;
  const scores: TabScores = {
    controls: { v: `${liveLinks}/${linkCount.length}` },
    security: reported.length ? { v: `${reported.length - failing.length}/${reported.length}`, warn: failing.length > 0 } : undefined,
    compliance: { v: `${covered}/${OWASP_LLM.length}`, warn: covered < OWASP_LLM.length },
  };

  return { emailLoad, emailStatus, links, model, rows, hour, today, world, reading, cstate, headline, signedIn, sections, scores, sec, failing, reported, alerts, pipes, jobList, tally };
}

export function Systems({ now }: { now: number }) {
  const [open, setOpen] = useState<string | null>(firstOpen);
  const { emailLoad, emailStatus, model, rows, hour, today, world, reading, cstate, headline, signedIn, sections, scores } = useBoilerFeeds(now);
  const row = rows.find((r) => r.id === open) ?? null;
  const detail = useRef<HTMLDivElement>(null);
  const openLine = (id: string | null) => setOpen(id);
  useEffect(() => {
    if (open && detail.current) detail.current.scrollIntoView({ block: "start", behavior: reducedMotion() ? "auto" : "smooth" });
  }, [open]);
  useEffect(() => {
    if (!open || isFlow(open)) return; // the flow view has its own Esc
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  const ctone: GState = cstate === "ok" ? "ok" : cstate === "down" ? "bad" : cstate === "slow" ? "run" : "wait";

  const faults = roomFaults(sections);
  const head = pipeHeadline(faults);
  const counts = roomCounts(sections);

  return (
    <Shell
      compact
      wide
      scores={scores}
      eyebrow={<>The map · every pipe, live</>}
      title={head.text}
      lede={
        <>
          {sections.length} rooms, {counts.ok} of {counts.total} pipes holding pressure{counts.dry ? `, ${counts.dry} not connected yet` : ""}. Pick a room to fly in, or step through the faults with <kbd>[</kbd> and <kbd>]</kbd>. WASD turns the view.
        </>
      }
    >
    <div className={`systems-page wv-page fl-page bx-page b2-mapwrap${row ? " is-open" : ""}`} data-room="boiler" style={{ "--fl-accent": ACCENT } as CSSProperties}>
      <PipeBoard bare sections={sections} model={model} now={now} signedIn={signedIn} onOpenRoom={openLine} />

      <div className="bx-deck">
        <UndoneField className="bx-deck-sig" under={boilerPipes} />
        {row && (
          <div className="bx-detail fl-below" key={row.id} ref={detail}>
            {isFlow(row.id) ? <SystemsGraph nodes={model.nodes} flows={model.flows} mode={row.id} setMode={(m) => setOpen(m === "overview" ? null : m)} /> : <RoomDetail r={row} onClose={() => setOpen(null)} />}
          </div>
        )}

        <div className="bx-cards fl-below">
          <section className={`bx-card is-${ctone}`} data-room="boiler" aria-label="World clock">
            <p className="bx-eyb">
              <i className={`bx-lampdot is-${ctone}`} aria-hidden="true" /> World clock · Ilyr's hourly step
            </p>
            <h2 className="bx-h2">{hour !== null && cstate !== "off" ? `Hour ${hour}, ${headline.toLowerCase()}` : headline}</h2>
            <dl className="bx-readout">
              <div>
                <dt>Today</dt>
                <dd>{world ? today : "–"}</dd>
              </div>
              <div>
                <dt>Next</dt>
                <dd className="is-sm">{nextLine(reading, now).replace(/^Next step\s*/i, "")}</dd>
              </div>
              <div>
                <dt>This month</dt>
                <dd className="is-sm">{world ? <Private>{formatUsd(world.spend.usd)}</Private> : "–"}</dd>
              </div>
            </dl>
            <details className="bx-fold">
              <summary>More on this line</summary>
              <p className="bx-note">
                The hourly step that moves Ilyr forward. Written by Claude, kept in Azure Blob, read by the Lattice and this Desk.{world ? <> Budget <Private>{formatUsd(world.spend.budget)}</Private> a month.</> : null}
              </p>
            </details>
            <button className="bx-go" type="button" onClick={() => openLine("boiler")}>
              Its whole flow
              <Arrow />
            </button>
          </section>
          <EmailCard load={emailLoad} status={emailStatus} now={now} onFlow={() => openLine("relay")} />
          <JobBoard now={now} />
        </div>

        <div className="bx-folds fl-below">
          <LatticeTimings />
          <DeskTimings />
          <TalkTimings />
          <AnswerTimes />

          <details className="bx-more">
            <summary>
              <span className="bx-eyb">Still to build</span>
              <b>{PLANNED.length} lines not yet laid</b>
            </summary>
            <ul className="bx-tb">
              {PLANNED.map((x) => (
                <li key={x.name} data-room={x.room}>
                  <i className="bx-stub" aria-hidden="true" />
                  {x.href ? (
                    <a href={x.href} onClick={roomLink(x.href)}>
                      <b>{x.name}</b>
                    </a>
                  ) : (
                    <b>{x.name}</b>
                  )}
                  <span>{x.what}</span>
                </li>
              ))}
            </ul>
          </details>

          <details className="bx-more">
            <summary>
              <span className="bx-eyb">The house · comes later</span>
              <b>Heating that follows you, waiting on Google Nest</b>
            </summary>
            <Home />
          </details>

          <SetupAsks room="boiler" />
        </div>
      </div>
    </div>
    </Shell>
  );
}
