import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { BOUNDARIES, EVALS, EVAL_AREAS, isShipped, NIST_AI_RMF, OWASP_LLM, RISK_STATUS_LABEL, ROADMAP, SAIF, statusOf, ZONES, type RiskStatus } from "../../data/model.ts";
import { AUTONOMY_WORD, type Autonomy } from "../../data/agents.ts";
import type { Agent } from "../../data/agents.ts";
import type { RoomSection } from "../../data/rooms.ts";
import type { SecurityFeed } from "../../../../api/security-feed.ts";
import type { UsageSpan } from "../../../../api/_usage/aggregate.ts";
import { budgetsLeft, capTone, columns, credits, inDays, lasts, leftOf, monthBefore, nextAt, paceOf, paceWords, PROVIDER_NAME, sayClaudeWeek, shortDay, SPAN_NAMES, spanWords, studioNote, usd, type Pace, type UsageState } from "../../data/tokenomics.ts";
import { complianceScore, FLOOR, governanceScore, securityScore } from "../../data/posture.ts";
import { ControlDesk } from "./ControlDesk.tsx";
import { ResonateGraph, type RLink } from "./Resonate.tsx";
import { Al, ago, Burn, Capsule, Dash, DayBars, Donut, Dots, Fig, HBars, HeroRow, Kpi, Legend, Meter, PAL, Pill, Pnl, RED, Rings, Row2, Row3, Seg, Table, Ticks, tip, useCount } from "./ui.tsx";

/**
 * The five inner pages of Boiler Room 2.0 (#1341), on live numbers only: the threat model, the security feed, the
 * agents, the room-by-room pipes and the usage ledger. What a feed hasn't sent yet says so. Controls leads
 * with its own working half (ControlDesk.tsx); the others keep the old page's panels folded in under "Every panel".
 */

/** Under each score: the promise the hourly scan keeps (api/desk-pings.ts). */
const WATCHED = `Checked every hour. You get a ping if it drops under ${FLOOR}.`;
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
const RS_PILL: Record<RiskStatus, string> = { covered: "pass", tracked: "part", open: "fail", accepted: "wait", "not-applicable": "off" };
const RS_COL: Record<RiskStatus, string> = { covered: PAL.teal, tracked: PAL.amber, open: RED, accepted: PAL.slate, "not-applicable": "#4a4740" };
const STATION: Record<string, "ok" | "late" | "leak" | "off"> = { ok: "ok", late: "late", leak: "leak", shut: "late", dry: "off" };

function More({ children, label = "Every panel" }: { children: ReactNode; label?: string }) {
  return (
    <details className="b3-more">
      <summary>
        {label}
        <b>open</b>
      </summary>
      {children}
    </details>
  );
}

/* ================================ SECURITY ================================ */
export function SecurityDash({ sec, failing, reported, agents, legacy }: { sec: SecurityFeed | null; failing: { name: string; url: string | null }[]; reported: { name: string }[]; agents: Agent[]; legacy: ReactNode }) {
  const live = BOUNDARIES.filter((b) => !b.planned);
  const tally = useMemo(() => {
    const t: Record<RiskStatus, number> = { covered: 0, tracked: 0, open: 0, accepted: 0, "not-applicable": 0 };
    for (const r of OWASP_LLM) t[statusOf(r.controls, r.tracking)] += 1;
    return t;
  }, []);
  const code = sec?.alerts.codeScanning ?? null;
  const dep = sec?.alerts.dependabot ?? null;
  const openAlerts = (code?.open ?? 0) + (dep?.open ?? 0);
  const closedAlerts = (code?.fixed ?? 0) + (dep?.fixed ?? 0);
  const score = sec?.scorecard?.score ?? null;
  const passing = reported.length - failing.length;
  const runtime = agents.filter((a) => a.kind === "runtime");
  const tested = runtime.filter((a) => a.evals.length).length;
  const shipped = ROADMAP.filter(isShipped).length;
  const controlled = tally.covered + tally.tracked;
  // The posture: an even blend of the four measured shares below, so it moves only when one of them does.
  const posture = securityScore({ reported: reported.length, failing: failing.length }, score);
  const wf = sec?.workflows ?? [];
  const em = failing.length ? `${failing.length === 1 ? "One scan" : `${failing.length} scans`} red.` : reported.length ? "Every scan green." : "Scans not read yet.";
  return (
    <Dash
      name="Security"
      accent={PAL.teal}
      h={`Threat model. ${live.length} boundaries held.`}
      em={em}
      emTone={failing.length ? RED : PAL.teal}
      sub={`${Object.keys(ZONES).length} trust zones, the ${BOUNDARIES.length} boundaries between them, the threats at each, their controls and the risk left. Scans and injection tests prove it.`}
      updated={sec ? `Scans read ${new Date(sec.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : null}
      kpis={[
        <Kpi key="b" i={0} label="Trust boundaries" value={String(BOUNDARIES.length)} sub={`${live.length} live · ${BOUNDARIES.length - live.length} planned`} c={PAL.teal} mv={<Seg parts={[["live", live.length, PAL.teal], ["planned", BOUNDARIES.length - live.length, PAL.slate]]} />} what="The edges between the trust zones, each with its own controls." now={`${live.length} guarded today.`} />,
        <Kpi key="t" i={1} label="Open threats" value={String(tally.open)} sub={`of ${OWASP_LLM.length} OWASP LLM`} c={PAL.teal} tone={tally.open ? "red" : ""} mv={<Seg parts={[["covered", tally.covered, PAL.teal], ["tracked", tally.tracked, PAL.amber], ["accepted", tally.accepted, PAL.slate], ["n/a", tally["not-applicable"], "#4a4740"]]} />} />,
        <Kpi key="e" i={2} label="Injection tests" value={String(EVALS.passing)} of={String(EVALS.total)} sub={`passing · ${EVAL_AREAS.length} areas`} c={PAL.mint} tone={EVALS.passing < EVALS.total ? "amber" : ""} mv={<Meter n={EVALS.passing} max={EVALS.total || 1} c={PAL.mint} lo="0" hi={`${EVALS.total} cases`} />} />,
        <Kpi key="f" i={3} label="Failing scans" value={reported.length ? String(failing.length) : "–"} sub={reported.length ? `${passing} of ${reported.length} green on main` : "waiting for the feed"} c={PAL.teal} tone={failing.length ? "red" : ""} mv={reported.length ? <Seg parts={[["passing", passing, PAL.teal], ["failing", failing.length, RED]]} /> : null} />,
        <Kpi key="a" i={4} label="Code alerts" value={sec ? String(openAlerts) : "–"} sub={sec ? `open · ${closedAlerts} closed` : "waiting for the feed"} c={PAL.sky} tone={openAlerts ? "amber" : ""} mv={sec ? <Seg parts={[["closed", closedAlerts, PAL.sky], ["open", openAlerts, RED]]} /> : null} />,
        <Kpi key="s" i={5} label="Scorecard" value={score != null ? score.toFixed(1) : "–"} sub="OpenSSF, of 10" c={PAL.violet} mv={score != null ? <Meter n={score} max={10} c={PAL.violet} lo="0" hi="10" mark={7} markTxt="goal 7" /> : null} />,
      ]}
    >
      <HeroRow c={PAL.sky} title="Security posture" value={posture} label="of 100" sub={failing.length ? `${failing.length} red scan holds it back` : undefined} note={`An even blend of boundaries guarded, injection tests passing, scans green and the Scorecard. ${WATCHED}`}>
        <Pnl title="Defences" sub="what holds, right now" a={PAL.sky}>
          <Capsule
            items={[
              ["Boundaries guarded", live.length / BOUNDARIES.length, PAL.teal, `${live.length} of ${BOUNDARIES.length}`],
              ["Injection tests", EVALS.total ? EVALS.passing / EVALS.total : 0, PAL.mint, `${EVALS.passing} of ${EVALS.total}`],
              ["Scans green", reported.length ? passing / reported.length : 0, PAL.sky, reported.length ? `${passing} of ${reported.length}` : "not read"],
              ["Alerts closed", closedAlerts + openAlerts ? closedAlerts / (closedAlerts + openAlerts) : 1, PAL.violet, sec ? `${closedAlerts} of ${closedAlerts + openAlerts}` : "not read"],
              ["Scorecard", score != null ? score / 10 : 0, PAL.amber, score != null ? `${score.toFixed(1)} of 10` : "not read"],
            ]}
          />
        </Pnl>
        <Pnl title="Coverage" sub="share of each area handled" a={PAL.sky}>
          <Rings
            items={[
              ["OWASP LLM controlled", controlled / OWASP_LLM.length, PAL.gold, `${controlled} of ${OWASP_LLM.length}`],
              ["Boundaries guarded", live.length / BOUNDARIES.length, PAL.teal, `${live.length} of ${BOUNDARIES.length}`],
              ["Runtime agents tested", runtime.length ? tested / runtime.length : 0, PAL.violet, `${tested} of ${runtime.length}`],
              ["Roadmap shipped", shipped / ROADMAP.length, PAL.slate, `${shipped} of ${ROADMAP.length}`],
            ]}
            center={`${pct(controlled + live.length + tested + shipped, OWASP_LLM.length + BOUNDARIES.length + runtime.length + ROADMAP.length)}%`}
            sub="covered"
          />
        </Pnl>
      </HeroRow>
      <Row2>
        <Pnl title="Scans on main" sub="the latest run of each, and its recent history" a={PAL.teal} cls="grow">
          {wf.length ? (
            wf.map((w) => (
              <div key={w.id} className="tkr">
                <span>{w.name}</span>
                {w.recent?.length ? <Ticks states={w.recent.map((r) => (r.state === "pass" ? "ok" : r.state === "fail" ? "leak" : "late"))} labels={w.recent.map((r) => new Date(r.at).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }))} /> : <Ticks states={[w.state === "pass" ? "ok" : w.state === "fail" ? "leak" : "off"]} labels={[w.at ?? ""]} />}
                <small>
                  <Pill s={w.state === "pass" ? "pass" : w.state === "fail" ? "fail" : "wait"} label={w.state === "pass" ? "green" : w.state === "fail" ? "red" : w.state === "unreported" ? "not read" : "—"} />
                </small>
              </div>
            ))
          ) : (
            <p className="rs">The security feed hasn't answered yet.</p>
          )}
          <Legend items={[[PAL.teal, "Passed"], [RED, "Failed"], [PAL.amber, "Other"]]} />
        </Pnl>
        <Pnl title="Needs you" sub="red scans and open alerts" a={failing.length || openAlerts ? RED : PAL.teal} cls="side2">
          {failing.map((f) => (
            <Al key={f.name} c={RED} title={`${f.name} is failing`} line="security scan on main" href={f.url} />
          ))}
          {code?.open ? <Al c={PAL.amber} title={`${code.open} code scanning alert${code.open === 1 ? "" : "s"} open`} line="CodeQL and secret scanning" /> : null}
          {dep?.open ? <Al c={PAL.amber} title={`${dep.open} dependency alert${dep.open === 1 ? "" : "s"} open`} line="Dependabot" /> : null}
          {!failing.length && !code?.open && !dep?.open ? <Al c={PAL.teal} title={sec ? "Nothing open" : "Waiting for the feed"} line={sec ? "every scan green, no alerts" : "scans, alerts and the Scorecard"} /> : null}
        </Pnl>
      </Row2>
      <Row2>
        <Pnl title="Injection evals" sub="hostile cases by area, from the eval suite" a={PAL.mint} cls="grow">
          <HBars items={EVALS.areas.map((a) => [EVAL_AREAS.find((x) => x.id === a.id)?.area ?? a.id, a.cases, a.passing === a.cases ? PAL.mint : PAL.amber, `${a.passing} of ${a.cases} passing${a.expectedFail ? ` · ${a.expectedFail} known gaps` : ""}`])} fmt={(n) => `${n} cases`} />
        </Pnl>
        <Pnl title="Scorecard checks" sub="OpenSSF, each out of 10" a={PAL.violet} cls="side2">
          {sec?.scorecard?.checks.length ? <HBars items={[...sec.scorecard.checks].filter((c) => c.score >= 0).sort((a, b) => a.score - b.score).slice(0, 10).map((c) => [c.name, c.score, c.score >= 8 ? PAL.teal : c.score >= 5 ? PAL.amber : RED, c.short])} max={10} fmt={(n) => `${n}`} /> : <p className="rs">No Scorecard run read yet.</p>}
        </Pnl>
      </Row2>
      <Pnl title="Every boundary" sub="what crosses, and how it's guarded" a={PAL.teal}>
        <Table
          cols={["Boundary", "From → to", "What crosses", "Controls"]}
          rows={BOUNDARIES.map((b) => ({
            k: b.id,
            c: [
              <>
                <span className="tbx">{b.id}</span> <b>{b.name}</b>
                {b.planned ? <small>planned</small> : null}
              </>,
              `${ZONES[b.from].name} → ${ZONES[b.to].name}`,
              <span className="rs">{cut(b.crosses, 110)}</span>,
              <span className="rs">{b.controls.split(";").length} controls</span>,
            ],
          }))}
        />
      </Pnl>
      <Pnl title="Threat register" sub="OWASP LLM top ten against the Desk: where it enters, its control, what's left" a={PAL.teal}>
        <div className="tcards">
          {OWASP_LLM.map((o) => {
            const st = statusOf(o.controls, o.tracking);
            return (
              <div key={o.id} className="tcd" style={{ "--c": RS_COL[st] } as React.CSSProperties}>
                <div className="tch">
                  <span className="tbx">{o.id.replace(/:.*/, "")}</span>
                  <Pill s={RS_PILL[st]} label={RISK_STATUS_LABEL[st]} />
                </div>
                <b>{o.name}</b>
                <div className="chain">
                  <span>Enters</span>
                  <p>{cut(o.where.split(";")[0] ?? "", 90)}</p>
                  <span>Control</span>
                  <p>{cut(o.controls.split(/[;(]/)[0] ?? "", 90)}</p>
                  <span>Left</span>
                  <p>{cut(o.residual || "Nothing noted", 90)}</p>
                </div>
              </div>
            );
          })}
        </div>
      </Pnl>
      <More>{legacy}</More>
    </Dash>
  );
}

/** Shortened at a whole word. */
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n + 1).replace(/[\s,;:.(]+\S*$/, "")}…` : s);

/* ================================ COMPLIANCE ================================ */
export function ComplianceDash({ legacy }: { legacy: ReactNode }) {
  const t: Record<RiskStatus, number> = { covered: 0, tracked: 0, open: 0, accepted: 0, "not-applicable": 0 };
  for (const r of OWASP_LLM) t[statusOf(r.controls, r.tracking)] += 1;
  const controlled = t.covered + t.tracked;
  const shipped = ROADMAP.filter(isShipped).length;
  const nist = (["Govern", "Map", "Measure", "Manage"] as const).map((f) => [f, NIST_AI_RMF.filter((n) => n.fn === f).length] as const);
  const exceptions = OWASP_LLM.filter((r) => statusOf(r.controls, r.tracking) === "accepted");
  return (
    <Dash
      name="Compliance"
      accent={PAL.gold}
      h={`AI risk frameworks. ${controlled} of ${OWASP_LLM.length} risks controlled.`}
      em={t.open ? `${t.open} open.` : "None open."}
      emTone={t.open ? RED : PAL.gold}
      sub={`The OWASP LLM top ten, Google's SAIF (${SAIF.length} elements) and the NIST AI RMF (${NIST_AI_RMF.length} practices), mapped to what C.E.O. actually does, from the threat model.`}
      kpis={[
        <Kpi key="c" i={0} label="Controls in place" value={String(controlled)} of={String(OWASP_LLM.length)} sub="OWASP LLM risks" mv={<Dots n={controlled} total={OWASP_LLM.length} c={PAL.gold} lo="controlled" hi={`${OWASP_LLM.length} risks`} />} />,
        <Kpi key="t" i={1} label="More planned" value={String(t.tracked)} sub="covered, roadmap item open" c={PAL.amber} mv={<Seg parts={[["covered", t.covered, PAL.teal], ["more planned", t.tracked, PAL.amber]]} />} />,
        <Kpi key="o" i={2} label="Open gaps" value={String(t.open)} sub="tracked, no control yet" tone={t.open ? "red" : ""} mv={<Seg parts={[["controlled", controlled, PAL.teal], ["accepted", t.accepted, PAL.slate], ["n/a", t["not-applicable"], "#4a4740"], ["open", t.open, RED]]} />} />,
        <Kpi key="x" i={3} label="Accepted" value={String(t.accepted)} sub="risks taken knowingly" c={PAL.slate} mv={<Seg parts={exceptions.map((r) => [r.id.replace(/:.*/, ""), 1, PAL.slate] as [string, number, string])} />} />,
        <Kpi key="r" i={4} label="Roadmap" value={String(shipped)} of={String(ROADMAP.length)} sub="security items shipped" c={PAL.sky} mv={<Meter n={shipped} max={ROADMAP.length} c={PAL.sky} lo="0" hi={`${ROADMAP.length} items`} />} />,
        <Kpi key="e" i={5} label="Tested" value={String(EVALS.passing)} of={String(EVALS.total)} sub="injection cases passing" c={PAL.mint} mv={<Meter n={EVALS.passing} max={EVALS.total || 1} c={PAL.mint} lo="0" hi={`${EVALS.total}`} />} />,
      ]}
    >
      <HeroRow c={PAL.gold} title="OWASP LLM coverage" value={complianceScore()} label="% controlled" sub="of the risks that apply" note={`Share of the applicable OWASP LLM risks with a control in place, read from the threat model. ${WATCHED}`}>
        <Pnl title="By status" sub="the ten risks" a={PAL.gold}>
          <Donut parts={(["covered", "tracked", "open", "accepted", "not-applicable"] as RiskStatus[]).map((s) => [RISK_STATUS_LABEL[s], t[s], RS_COL[s]] as [string, number, string])} center={String(OWASP_LLM.length)} sub="risks" />
        </Pnl>
        <Pnl title="Frameworks" sub="how much of each is mapped" a={PAL.gold}>
          <Rings
            items={[
              ["OWASP LLM", controlled / OWASP_LLM.length, PAL.gold, `${controlled} of ${OWASP_LLM.length} controlled`],
              ["Roadmap", shipped / ROADMAP.length, PAL.sky, `${shipped} of ${ROADMAP.length} shipped`],
              ["Injection evals", EVALS.total ? EVALS.passing / EVALS.total : 0, PAL.mint, `${EVALS.passing} of ${EVALS.total} passing`],
            ]}
            center={`${SAIF.length + NIST_AI_RMF.length}`}
            sub="practices"
          />
        </Pnl>
      </HeroRow>
      <Row2>
        <Pnl title="Roadmap" sub="the security items, shipped or waiting" a={PAL.sky} cls="grow">
          {ROADMAP.map((r) => (
            <Al key={r.id} c={isShipped(r) ? PAL.teal : PAL.amber} title={r.item} line={`${r.id} · closes: ${cut(r.closes, 80)}`} right={<Pill s={isShipped(r) ? "pass" : "wait"} label={isShipped(r) ? "shipped" : "open"} />} />
          ))}
        </Pnl>
        <Pnl title="NIST AI RMF" sub="practices mapped, by function" a={PAL.gold} cls="side2">
          <HBars items={nist.map(([f, n]) => [f, n, PAL.gold])} fmt={(n) => `${n}`} />
          <div className="sub2">Accepted risks</div>
          {exceptions.map((r) => (
            <Al key={r.id} c={PAL.slate} title={r.name} line={cut(r.residual, 90)} />
          ))}
        </Pnl>
      </Row2>
      <Pnl title="Google SAIF" sub="each element, and where it lives in C.E.O." a={PAL.gold}>
        <Table cols={["Element", "In C.E.O."]} rows={SAIF.map((s) => ({ k: s.element, c: [<b>{s.element}</b>, <span className="rs">{cut(s.inCeo, 160)}</span>] }))} />
      </Pnl>
      <More>{legacy}</More>
    </Dash>
  );
}

/* ================================ GOVERNANCE ================================ */
const AUT_COL: Record<Autonomy, string> = { observe: PAL.slate, suggest: PAL.sky, act: PAL.violet, build: PAL.amber };
export function GovernanceDash({ agents, legacy }: { agents: Agent[]; legacy: ReactNode }) {
  const live = agents.filter((a) => a.live);
  const runtime = agents.filter((a) => a.kind === "runtime");
  const leads = agents.filter((a) => a.kind === "lead");
  const tested = runtime.filter((a) => a.evals.length);
  const byAut = (["observe", "suggest", "act", "build"] as Autonomy[]).map((k) => [k, agents.filter((a) => a.autonomy === k).length] as const);
  const limits = agents.reduce((s, a) => s + a.limits.length, 0);
  const acting = agents.filter((a) => a.autonomy === "act" || a.autonomy === "build");
  return (
    <Dash
      name="Governance"
      accent={PAL.violet}
      h={`Agents. ${live.length} live, inside their limits.`}
      em={`${tested.length} of ${runtime.length} tested.`}
      emTone={tested.length === runtime.length ? PAL.violet : PAL.amber}
      sub="Every model call C.E.O. makes and every room lead: how far each may act on its own, what it reads, what stops it and which evals prove it."
      kpis={[
        <Kpi key="a" i={0} label="Agents" value={String(agents.length)} sub={`${runtime.length} runtime · ${leads.length} room leads`} c={PAL.violet} mv={<Seg parts={[["runtime", runtime.length, PAL.violet], ["room leads", leads.length, PAL.slate]]} />} />,
        <Kpi key="l" i={1} label="Live" value={String(live.length)} of={String(agents.length)} sub="running now" c={PAL.violet} mv={<Dots n={live.length} total={agents.length} c={PAL.violet} lo="live" hi={`${agents.length} agents`} />} />,
        <Kpi key="e" i={2} label="Eval coverage" value={String(tested.length)} of={String(runtime.length)} sub="runtime agents tested" c={PAL.mint} tone={tested.length < runtime.length ? "amber" : ""} mv={<Dots n={tested.length} total={runtime.length} c={PAL.mint} lo="tested" hi={`${runtime.length} runtime`} />} />,
        <Kpi key="x" i={3} label="Act on their own" value={String(acting.length)} sub="act within limits or build" c={PAL.amber} mv={<Seg parts={byAut.map(([k, n]) => [AUTONOMY_WORD[k], n, AUT_COL[k]] as [string, number, string])} />} />,
        <Kpi key="m" i={4} label="Limits" value={String(limits)} sub="written stops across agents" c={PAL.violet} />,
      ]}
    >
      <HeroRow c={PAL.violet} title="Governed" value={governanceScore(runtime)} label="% tested" sub={tested.length === runtime.length ? "every runtime agent" : `${runtime.length - tested.length} runtime agent${runtime.length - tested.length === 1 ? "" : "s"} untested`} note={`Share of the runtime agents with an eval suite behind them. ${WATCHED}`}>
        <Pnl title="Autonomy" sub="how far each may go alone" a={PAL.violet}>
          <Donut parts={byAut.map(([k, n]) => [AUTONOMY_WORD[k], n, AUT_COL[k]] as [string, number, string])} center={String(agents.length)} sub="agents" />
        </Pnl>
        <Pnl title="Runtime agents" sub="tested, and how hard" a={PAL.violet}>
          <HBars items={runtime.map((a) => [a.name, a.evals.reduce((s, id) => s + (EVALS.areas.find((x) => x.id === id)?.cases ?? 0), 0), a.evals.length ? PAL.mint : RED, a.evals.length ? `${a.evals.length} eval area${a.evals.length === 1 ? "" : "s"}` : "no evals yet"])} fmt={(n) => `${n} cases`} />
        </Pnl>
      </HeroRow>
      <Pnl title="Agent map" sub="every agent, and the trust boundaries its calls cross" a={PAL.violet}>
        <ResonateGraph
          leftTitle="Agents"
          rightTitle="Trust boundaries"
          left={agents.map((a) => ({ id: a.id, label: a.name, sub: `${AUTONOMY_WORD[a.autonomy].toLowerCase()}${a.live ? "" : " · not live"}` }))}
          right={BOUNDARIES.filter((b) => agents.some((a) => a.boundaries.includes(b.id))).map((b) => ({ id: b.id, label: `${b.id} ${b.name}`, sub: `${ZONES[b.from].name} → ${ZONES[b.to].name}` }))}
          links={agents.flatMap((a) => a.boundaries.map((id): RLink => ({ a: a.id, b: id, st: !a.live || BOUNDARIES.find((b) => b.id === id)?.planned ? "off" : "ok", note: a.limits[0] ? `stops: ${cut(a.limits[0], 90)}` : undefined })))}
          row={30}
          labelW={250}
        />
      </Pnl>
      <Pnl title="Every agent" sub="what it runs on, how far it acts, what stops it" a={PAL.violet}>
        <Table
          cols={["Agent", "Runs on", "Autonomy", "Limits", "Evals"]}
          rows={agents.map((a) => ({
            k: a.id,
            c: [
              <>
                <b>{a.name}</b>
                <small>{cut(a.does, 80)}</small>
              </>,
              <span className="rs">{a.runsOn}</span>,
              <Pill s={a.live ? "pass" : "off"} label={AUTONOMY_WORD[a.autonomy]} />,
              <span className="rs">{a.limits.length ? cut(a.limits[0] ?? "", 70) : "—"}</span>,
              <span className="rs">{a.evals.length ? `${a.evals.length} area${a.evals.length === 1 ? "" : "s"}` : a.kind === "lead" ? "—" : "none yet"}</span>,
            ],
          }))}
        />
      </Pnl>
      <More label="Agent map and every panel">{legacy}</More>
    </Dash>
  );
}

/* ================================ CONTROLS ================================ */
export function ControlsDash({ sections, links, now }: { sections: RoomSection[]; links: Record<string, string>; now: number }) {
  const lv = Object.values(links);
  const lc = { ok: lv.filter((x) => x === "ok").length, slow: lv.filter((x) => x === "slow").length, down: lv.filter((x) => x === "down").length, off: lv.filter((x) => x === "off").length };
  const pipes = sections.flatMap((s) => s.pipes);
  // One line a meter: rooms that share one (the Claude API) each carry its pipe.
  const capRows = [...new Map(pipes.filter((p) => p.cap).map((p) => [`${p.name} ${p.cap}`, p])).values()];
  const near = capRows.filter((p) => /^(At|Near)|([89]\d|1\d\d)% of/.test(p.cap ?? "")).length;
  const seen = pipes.filter((p) => p.lastOk);
  const stale = seen.filter((p) => now - (p.lastOk ?? 0) > 6 * 3600e3).length;
  const bad = pipes.filter((p) => p.state === "leak").length;
  const late = pipes.filter((p) => p.state === "late" || p.state === "shut").length;
  return (
    <Dash
      name="Controls"
      accent={PAL.sand}
      h={`The valves. ${lc.ok + lc.slow} of ${lv.length} connections answering.`}
      em={lc.down ? `${lc.down} down.` : lc.slow ? `${lc.slow} slow.` : lc.off ? `${lc.off} switched off.` : "All answering."}
      emTone={lc.down ? RED : lc.slow ? PAL.amber : PAL.sand}
      sub="Every outside service C.E.O. talks to, room by room: whether it answered, when it last did and how close it runs to its cap. Your switches, keys, phones and accounts come first."
      kpis={[
        <Kpi key="c" i={0} label="Connections" value={String(lc.ok + lc.slow)} of={String(lv.length)} sub="answering now" c={PAL.teal} mv={<Seg parts={[["live", lc.ok, PAL.teal], ["slow", lc.slow, PAL.amber], ["down", lc.down, RED], ["off", lc.off, "#4a4740"]]} />} />,
        <Kpi key="b" i={1} label="Broken" value={String(bad)} sub="pipes leaking" tone={bad ? "red" : ""} mv={<Seg parts={[["flowing", pipes.length - bad - late, PAL.teal], ["late", late, PAL.amber], ["broken", bad, RED]]} />} />,
        <Kpi key="l" i={2} label="Late" value={String(late)} sub="late or valve shut" tone={late ? "amber" : ""} />,
        <Kpi key="s" i={3} label="Quiet 6 h+" value={String(stale)} of={String(seen.length)} sub="last heard over 6 hours ago" c={PAL.sky} />,
        <Kpi key="t" i={4} label="Near a cap" value={String(near)} of={String(capRows.length)} sub="metered connections at 80%+" c={PAL.amber} tone={near ? "amber" : ""} mv={capRows.length ? <Seg parts={[["under", capRows.length - near, PAL.gold], ["near or at", near, PAL.amber]]} /> : null} />,
      ]}
    >
      <ControlDesk now={now} />
      <Row3>
        <div id="cdk-caps" className="cdk-fill"><Pnl title="Caps" sub="each metered connection against its monthly cap" a={PAL.amber}>
          {capRows.map((p) => {
            const share = Number(/(\d+)% of/.exec(p.cap ?? "")?.[1] ?? NaN);
            const c = /^(At|Near)|([89]\d|1\d\d)% of/.test(p.cap ?? "") ? PAL.amber : PAL.gold;
            return (
              <div key={p.id} className="cdk-cap">
                <b>{p.name}</b>
                <small>{Number.isFinite(share) ? `${share}%` : p.cap}</small>
                {Number.isFinite(share) ? <span><i style={{ width: `${Math.min(100, share)}%`, background: c }} /></span> : null}
              </div>
            );
          })}
          {!capRows.length ? <p className="rs">No meter has answered yet.</p> : null}
        </Pnl></div>
        <div id="cdk-needs" className="cdk-fill"><Pnl title="Needs you" sub="broken or late, with the fix" a={bad ? RED : PAL.amber}>
          {pipes.filter((p) => p.state === "leak" || p.state === "late" || p.state === "shut").slice(0, 8).map((p) => (
            <Al key={p.id} c={p.state === "leak" ? RED : PAL.amber} title={p.name} line={`${p.why}${p.needs ? ` · ${p.needs}` : ""}`} />
          ))}
          {!bad && !late ? <Al c={PAL.teal} title="Nothing needs you" line="every pipe flowing or off on purpose" /> : null}
        </Pnl></div>
        <Pnl title="Last heard" sub="the quietest connections" a={PAL.sky}>
          {[...seen].sort((a, b) => (a.lastOk ?? 0) - (b.lastOk ?? 0)).slice(0, 7).map((p) => (
            <Al key={p.id} c={now - (p.lastOk ?? 0) > 6 * 3600e3 ? PAL.amber : PAL.teal} title={p.name} line={p.what} right={<small className="mono">{ago(p.lastOk, now)}</small>} />
          ))}
          {!seen.length ? <p className="rs">No connection has reported a time yet.</p> : null}
        </Pnl>
      </Row3>
      <Pnl title="Room by room" sub="each tick a pipe, coloured by its state" a={PAL.sand}>
        {sections.map((s) => (
          <div key={s.id} className="tkr">
            <span>{s.name}</span>
            <Ticks states={s.pipes.map((p) => STATION[p.state] ?? "off")} labels={s.pipes.map((p) => `${p.name} · ${p.lastOk ? `last ok ${ago(p.lastOk, now)}` : p.why}`)} />
            <small>{s.pipes.filter((p) => p.state === "ok").length}/{s.pipes.length}</small>
          </div>
        ))}
        <Legend items={[[PAL.teal, "Flowing"], [PAL.amber, "Late or shut"], [RED, "Broken"], ["#3a3833", "Off or not connected"]]} />
      </Pnl>
      <Pnl title="Connector graph" sub="every room and the outside services it leans on" a={PAL.sand}>
        <ResonateGraph
          leftTitle="Rooms"
          rightTitle="Connections"
          left={sections.map((s) => ({ id: s.id, label: s.name, sub: `${s.pipes.length} pipes` }))}
          right={[...new Map(pipes.map((p) => [p.name, { id: p.name, label: p.name, sub: p.what }])).values()]}
          links={sections.flatMap((s) => [...new Map(s.pipes.map((p) => [p.name, p])).values()].map((p): RLink => ({ a: s.id, b: p.name, st: STATION[p.state] ?? "off", note: p.lastOk ? `${p.why} · last ok ${ago(p.lastOk, now)}` : p.why })))}
          row={44}
          rowR={22}
          labelW={240}
        />
      </Pnl>
    </Dash>
  );
}

/* ================================ TOKENOMICS ================================ */
const PROV_COL: Record<string, string> = { anthropic: PAL.gold, google: PAL.sky, openai: PAL.mint };
const WEEK = 7 * 86_400_000;
/** Day, week, month or all time: what every figure on the page covers. */
function SpanSwitch({ span, onSpan }: { span: UsageSpan; onSpan: (s: UsageSpan) => void }) {
  return (
    <div className="spsw" role="group" aria-label="Time span" style={{ "--i": SPAN_NAMES.findIndex(([id]) => id === span) } as CSSProperties}>
      {SPAN_NAMES.map(([id, name]) => (
        <button key={id} type="button" aria-pressed={span === id} onClick={() => onSpan(id)}>
          {name}
        </button>
      ))}
    </div>
  );
}

/** One plan or budget: what is left, large, with a bar, whether it lasts and when it resets. The rest folds away. */
function LeftCard({ name, pre, unit, pct, tone, pace, says, line, reset, note, c, open, children }: { name: string; pre?: string; unit: string; pct: number | null; tone: "ok" | "warn" | "over"; pace: Pace | null; says?: string; line: string; reset: string; note?: string; c: string; open?: boolean; children?: ReactNode }) {
  const shown = Math.round(useCount(pct ?? 0));
  const col = tone === "over" ? RED : tone === "warn" ? PAL.amber : c;
  return (
    <section className="cd lft" style={{ "--a": c, "--c": col } as CSSProperties}>
      <h3>{name}</h3>
      <div className="lfv">
        {pct === null ? "–" : `${shown}%`}
        <small>{pct !== null && pre ? `${unit}, ${pre}` : unit}</small>
      </div>
      <div className="lfb" role="img" aria-label={pct === null ? "Not known" : `${Math.round(pct)}% left`}>
        <span><b style={{ width: `${pct ?? 0}%` }} /></span>
        {pct !== null && pace ? <i style={{ left: `${pace.even}%` }} {...tip({ t: "An even pace", foot: `${Math.round(pace.even)}% of the time is left. A bar past this mark lasts.` })} /> : null}
      </div>
      {says ? <p className={`lfs ${pace?.out ? "out" : ""}`}>{says}</p> : null}
      <p className="lfr">{reset}</p>
      <details className="lfd" open={open}>
        <summary>More</summary>
        <p>{line}</p>
        {note ? <p className="lfn">{note}</p> : null}
        {children}
      </details>
    </section>
  );
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const hourName = (h: number) => `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`;

/** The two things only Claude's own page shows: the percent used, and when the week resets. */
function WeekForm({ resetsAt, open, onSaid }: { resetsAt: number | null; open: boolean; onSaid: () => void }) {
  const was = resetsAt ? new Date(resetsAt) : null;
  const [used, setUsed] = useState("");
  const [day, setDay] = useState(was ? was.getDay() : 4);
  const [hour, setHour] = useState(was ? was.getHours() : 9);
  const [state, setState] = useState<"" | "saving" | "failed">("");
  const n = Number(used);
  const ok = used.trim() !== "" && n >= 0 && n <= 100;
  return (
    <details className="wkf" open={open}>
      <summary>{open ? "Tell the Desk where you are" : "Type in a newer number"}</summary>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!ok) return;
          setState("saving");
          void sayClaudeWeek(n, nextAt(day, hour, Date.now())).then((kept) => {
            setState(kept ? "" : "failed");
            if (kept) {
              setUsed("");
              onSaid();
            }
          });
        }}
      >
        <p>
          Claude only shows this on <a href="https://claude.ai/settings/usage" target="_blank" rel="noreferrer">its own usage page</a>. Copy the weekly limit from there.
        </p>
        <label>
          Percent used
          <input type="number" inputMode="numeric" min={0} max={100} value={used} onChange={(e) => setUsed(e.target.value)} />
        </label>
        <label>
          Resets on
          <select value={day} onChange={(e) => setDay(Number(e.target.value))}>
            {WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
          </select>
        </label>
        <label>
          At
          <select value={hour} onChange={(e) => setHour(Number(e.target.value))}>
            {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hourName(h)}</option>)}
          </select>
        </label>
        <button type="submit" disabled={!ok || state === "saving"}>{state === "saving" ? "Saving" : "Save"}</button>
        {state === "failed" ? <p role="alert">That didn&apos;t save. Try again.</p> : null}
      </form>
    </details>
  );
}

export function TokenomicsDash({ usage, span, onSpan, onSaid, showcase }: { usage: UsageState; span: UsageSpan; onSpan: (s: UsageSpan) => void; onSaid: () => void; showcase: boolean }) {
  const r = usage.status === "ready" ? usage.report : null;
  const money = (n: number) => (showcase ? "$ —" : usd(n));
  if (!r) {
    return (
      <Dash name="Tokenomics" accent={PAL.gold} h="AI usage." em={usage.status === "signed-out" ? "Behind your passkey." : usage.status === "error" ? "The ledger didn't answer." : "Reading the ledger."} sub="What you have left on each AI plan, and what you've used." kpis={[]}>
        {null}
      </Dash>
    );
  }
  const tok = r.totals.tokensIn + r.totals.cacheRead + r.totals.cacheWrite;
  const cacheShare = tok ? r.totals.cacheRead / tok : 0;
  const errShare = r.totals.calls ? r.totals.errors / r.totals.calls : 0;
  const when = spanWords(r);
  // UTC days turn over in the evening here, which matters most when the page shows just one.
  const turns = new Date(`${r.to}T00:00:00Z`).toLocaleTimeString("en-US", { hour: "numeric" });
  const chart = r.days > 62 ? "each week" : "each day";
  const unseen = r.truth.filter((t) => (t.gap ?? 0) > 0.005).map((t) => [`${PROVIDER_NAME[t.provider]}, only on its bill`, t.gap ?? 0, PROV_COL[t.provider] ?? PAL.gold, "spent outside the Desk's and the Studio's own counts"] as [string, number, string, string]);

  const week = r.claudeWeek;
  const claudeLeft = week?.left ?? null;
  const plan = r.eleven?.plan ?? null;
  const elevenLeft = plan ? Math.max(0, plan.limit - plan.used) : null;
  const elevenPct = plan && elevenLeft !== null ? (elevenLeft / plan.limit) * 100 : null;
  const budget = budgetsLeft(r);
  const budgetPct = budget.cap ? (budget.left / budget.cap) * 100 : null;
  const known = [["Claude", claudeLeft], ["ElevenLabs", elevenPct], [budget.tight?.label ?? "", budget.tight?.cap ? Math.max(0, 1 - budget.tight.usd / budget.tight.cap) * 100 : null]].filter((x): x is [string, number] => x[1] !== null) as [string, number][];
  const low = known.length ? known.reduce((a, b) => (b[1] < a[1] ? b : a)) : null;
  const lowTone = low ? leftOf(low[1]).tone : "ok";
  const claudePace = week?.resetsAt && week.saidAt && claudeLeft !== null ? paceOf(claudeLeft, week.resetsAt - WEEK, week.resetsAt, week.state === "said" ? week.saidAt : r.now, r.now) : null;
  const elevenReset = plan?.resetAt ? Date.parse(plan.resetAt) : null;
  const elevenPace = elevenReset && elevenPct !== null ? paceOf(elevenPct, monthBefore(elevenReset), elevenReset, r.now, r.now) : null;
  const budgetPace = budgetPct !== null ? paceOf(budgetPct, monthBefore(budget.resetsAt), budget.resetsAt, r.now, r.now) : null;
  const early = claudePace?.out ? "Claude" : elevenPace?.out ? "ElevenLabs" : budgetPace?.out ? "A Desk budget" : null;
  const bands = (["anthropic", "google", "openai"] as const).filter((p) => (r.spent.byProvider[p] ?? 0) > 0);
  const dayName = (at: number) => new Date(at).toLocaleDateString("en-US", { weekday: "long" });
  const day = (at: number) => new Date(at).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
  const utcDay = (at: number) => shortDay(new Date(at).toISOString().slice(0, 10));
  return (
    <Dash
      name="Tokenomics"
      accent={PAL.gold}
      h="AI usage."
      em={!low ? "Nothing read yet." : lowTone === "over" ? `${low[0]} is used up.` : lowTone === "warn" ? `${low[0]} is running low.` : early ? `${early} is on pace to run out early.` : claudeLeft === null ? "Claude's week isn't known yet." : "Everything lasts."}
      emTone={lowTone === "over" ? RED : lowTone === "warn" || early ? PAL.amber : PAL.gold}
      sub="What you have left on each plan, then what you've used."
      kpis={[]}
    >
      <div className="lfg">
        <LeftCard
          name="Claude, this week"
          c={PAL.coral}
          pre={week?.state === "estimate" ? "estimated" : undefined}
          pace={claudePace}
          says={claudePace && week?.resetsAt ? paceWords(claudePace, claudeLeft ?? 0, week.resetsAt, r.now) : undefined}
          open={claudeLeft === null}
          unit={claudeLeft === null ? "not known yet" : "left"}
          pct={claudeLeft}
          tone={claudeLeft === null ? "ok" : leftOf(claudeLeft).tone}
          line={`Your threads used ${money(week?.usd ?? 0)} worth ${week?.resetsAt ? "since the week began" : "in the last 7 days"}. The Max plan covers it.`}
          reset={week?.resetsAt ? `Resets ${day(week.resetsAt)}, ${inDays(week.resetsAt, r.now)}` : "Resets once a week"}
          note={!week?.saidAt || week.state === "ask" ? undefined : week.state === "estimate" ? `An estimate from ${week.from === "pc" ? "your PC's last reading" : "what you entered"} ${ago(week.saidAt, r.now)}.` : week.from === "pc" ? `Claude's own number, read on your PC ${ago(week.saidAt, r.now)}.` : `As you entered it ${ago(week.saidAt, r.now)}.`}
        >
          <WeekForm key={week?.saidAt ?? 0} resetsAt={week?.resetsAt ?? null} open={claudeLeft === null} onSaid={onSaid} />
        </LeftCard>
        <LeftCard
          name="ElevenLabs, this month's plan"
          c={PAL.violet}
          pace={elevenPace}
          says={elevenPace && elevenReset ? paceWords(elevenPace, elevenPct ?? 0, elevenReset, r.now) : undefined}
          unit={elevenPct === null ? "no answer yet" : "left"}
          pct={elevenPct}
          tone={elevenPct === null ? "ok" : leftOf(elevenPct).tone}
          line={plan && elevenLeft !== null ? `${elevenLeft.toLocaleString("en-US")} credits left of ${plan.limit.toLocaleString("en-US")}.` : "ElevenLabs hasn't shared the plan's credits yet."}
          reset={plan?.resetAt ? `Resets ${shortDay(plan.resetAt)}, ${inDays(Date.parse(plan.resetAt), r.now)}` : "Resets once a month"}
          note={r.eleven && elevenLeft !== null && r.eleven.state === "ok" ? lasts(elevenLeft, r.eleven.perDay, plan?.resetAt ?? null, r.now) : undefined}
        />
        <LeftCard
          name="The Desk's AI budgets, this month"
          c={PAL.gold}
          pace={budgetPace}
          says={budgetPace ? paceWords(budgetPace, budgetPct ?? 0, budget.resetsAt, r.now) : undefined}
          unit="left"
          pct={budgetPct}
          tone={budget.tight ? (capTone(budget.tight.usd, budget.tight.cap) === "ok" ? "ok" : capTone(budget.tight.usd, budget.tight.cap)) : "ok"}
          line={`${money(budget.left)} left of ${money(budget.cap)}, about ${money(budget.perWeek)} a week.`}
          reset={`Resets ${utcDay(budget.resetsAt)}, ${inDays(budget.resetsAt, r.now)}`}
          note={budget.tight ? `These are limits you set for Skippy, email and the rest.${budget.tight.usd > 0 ? ` Closest to its limit: ${budget.tight.label}, ${Math.round((budget.tight.cap ? budget.tight.usd / budget.tight.cap : 0) * 100)}% used.` : ""}` : undefined}
        />
      </div>
      {week?.resetsAt && week.readings.length ? (
        <Pnl title="Claude's week" sub={`percent left, ${dayName(week.resetsAt - WEEK)} to ${dayName(week.resetsAt)}`} a={PAL.coral}>
          <Burn start={week.resetsAt - WEEK} end={week.resetsAt} now={r.now} points={week.readings.map((x) => ({ at: x.at, left: 100 - x.used }))} out={claudePace?.out ?? null} c={PAL.coral} />
          <div className="lgd bky">
            <span><i className="k1" />Each reading</span>
            <span><i className="k2" />If the pace holds</span>
            <span><i className="k3" />An even pace</span>
          </div>
        </Pnl>
      ) : null}
      <header className="usd2" aria-busy={r.span !== null && r.span !== span}>
        <div>
          <h2>What you&apos;ve used</h2>
          <p>{when.charAt(0).toUpperCase() + when.slice(1)}{r.span === "day" ? `. A day here starts at ${turns}.` : ""}</p>
        </div>
        <SpanSwitch span={span} onSpan={onSpan} />
      </header>
      <div key={`k${r.span}`} className="kgrid tkk" style={{ "--n": 3 } as CSSProperties}>
        <Kpi i={0} label="Paid by the call" value={money(r.spent.usd)} sub={r.span === "month" ? `real money; on pace for ${money(r.month.projected)}` : "real money, mostly OpenAI images"} />
        <Kpi i={3} label="Claude threads" value={r.claude ? money(r.claude.usd) : "–"} sub={r.claude ? `${r.claude.undated ? "at least, " : ""}at list price; your Max plan covers it` : "no reading yet"} c={PAL.coral} />
        <Kpi i={4} label="ElevenLabs" value={r.eleven ? credits(r.eleven.total) : "–"} sub={r.eleven ? "credits, covered by your plan" : "no reading yet"} c={PAL.violet} />
      </div>
      <Row2 key={`m${r.span}`} cls="even">
        <Pnl title={r.days > 62 ? "Money by week" : "Money by day"} sub={`real dollars, ${when}`} a={PAL.gold} cls="grow">
          {bands.length ? (
            <>
              <DayBars days={columns(r.byDay.map((d) => ({ day: d.day, parts: bands.map((p) => d.usd[p]) })))} bands={bands.map((p) => [PROV_COL[p] ?? PAL.gold, PROVIDER_NAME[p]] as [string, string])} fmt={(n) => (showcase ? "" : usd(n))} axis={(n) => (showcase ? "" : n === 0 || n >= 1 ? `$${Number(n.toFixed(1)).toLocaleString("en-US")}` : usd(n))} />
              <Legend items={bands.map((p) => [PROV_COL[p] ?? PAL.gold, `${PROVIDER_NAME[p]} ${money(r.spent.byProvider[p])}`] as [string, string])} />
            </>
          ) : <p className="rs">Nothing was paid by the call {when}.</p>}
        </Pnl>
        <Pnl title="ElevenLabs credits" sub={`credits ${chart}, ${when}`} a={PAL.violet} cls="grow">
          {r.eleven && r.eleven.total > 0 ? <DayBars days={columns(r.eleven.byDay.map((d) => ({ day: d.day, parts: [d.credits] })))} bands={[[PAL.violet, "Credits"]]} fmt={credits} /> : <p className="rs">{r.eleven?.permission ? "The ElevenLabs key isn't allowed to read usage. Turn on its usage permission at ElevenLabs and the days fill in." : r.eleven?.state === "refused" ? "ElevenLabs didn't share its daily usage last time." : r.eleven ? "No credits spent in this span." : "No reading has come in yet."}</p>}
        </Pnl>
      </Row2>
      <Pnl key={`t${r.span}`} title="Claude threads" sub={`the biggest, ${when}, at list price`} a={PAL.coral} cls="tkt">
        {r.claude?.top.length ? <HBars items={r.claude.top.slice(0, 10).map((t, k) => [showcase ? `Thread ${k + 1}` : t.title, t.usd, PAL.coral, `${shortDay(t.created.slice(0, 10))} to ${shortDay(t.last.slice(0, 10))} · ${fmtTok(t.tokensOut)} written`])} fmt={money} /> : <p className="rs">{r.claude ? "No thread has a reading in this span yet." : "No reading has come in yet."}</p>}
      </Pnl>
      <More label="All the details">
        <div className="body">
          <Row2>
            <Pnl title="Caps" sub="each budget, this month" a={PAL.gold}>
          <Capsule items={r.caps.map((c) => [c.label, c.cap ? c.usd / c.cap : 0, capTone(c.usd, c.cap) === "over" ? RED : capTone(c.usd, c.cap) === "warn" ? PAL.amber : PAL.gold, showcase ? `${Math.round((c.cap ? c.usd / c.cap : 0) * 100)}%` : `${usd(c.usd)} of ${usd(c.cap)}`] as [string, number, string, string])} />
        </Pnl>
            <Pnl title="The bills" sub="what each company says, beside what was counted here" a={PAL.gold} cls="side2">
          {r.truth.filter((t) => t.provider !== "google").map((t) => (
            <Al
              key={t.provider}
              c={t.state === "ok" ? PROV_COL[t.provider] ?? PAL.gold : PAL.slate}
              title={t.provider === "anthropic" ? "Claude API" : PROVIDER_NAME[t.provider]}
              line={t.billed != null ? `${money(t.ledger)} counted here for the same days` : t.state === "failed" ? "its last answer was a refusal" : `needs an admin key; ${money(t.ledger)} counted here`}
              right={<small className="mono">{t.billed != null ? money(t.billed) : "–"}</small>}
            />
          ))}
          {r.eleven?.plan ? <Al c={PAL.violet} title="ElevenLabs plan" line={`${credits(r.eleven.plan.used)} of ${credits(r.eleven.plan.limit)} credits${r.eleven.plan.resetAt ? `, resets ${shortDay(r.eleven.plan.resetAt)}` : ""}`} right={<small className="mono">{r.eleven.plan.tier ?? ""}</small>} /> : null}
          {r.eleven?.byProduct.slice(0, 4).map((p) => <Al key={p.product} c={PAL.violet} title={p.product.replace(/_/g, " ")} line={when} right={<small className="mono">{credits(p.credits)}</small>} />)}
          {r.studio ? <p className="rs">{studioNote(r.studio, r.now)}</p> : null}
        </Pnl>
          </Row2>
          <Row2>
            <Pnl title="By feature" sub={`the biggest spenders, ${when}`} a={PAL.gold} cls="grow">
          <HBars items={[...unseen, ...r.byFeature.map((f) => [f.key, f.usd, PROV_COL[f.provider ?? ""] ?? PAL.gold, `${f.calls.toLocaleString()} calls`] as [string, number, string, string])].sort((a, b) => b[1] - a[1]).slice(0, 10)} fmt={money} />
        </Pnl>
            <Pnl title="All the threads" sub={r.claude ? `read ${ago(r.claude.at, r.now)}` : undefined} a={PAL.coral} cls="side2">
          {r.claude ? (
            <>
              <div className="figs">
                <Fig n={money(r.claude.usd)} label="at list price" c={PAL.coral} />
                <Fig n={r.claude.count.toLocaleString()} label="threads" />
                <Fig n={fmtTok(r.claude.written)} label="written" />
                <Fig n={fmtTok(r.claude.read)} label="read" />
              </div>
              {r.claude.growth.slice(-5).reverse().map((g) => <Al key={g.day} c={PAL.coral} title={shortDay(g.day)} line={`${fmtTok(g.tokens)} tokens more than the reading before`} right={<small className="mono">{money(g.usd)}</small>} />)}
              <p className="rs">The least it can be: work on another Claude account or straight on your computers isn&apos;t in here. Threads only report a running total, so single days start on {shortDay(new Date(r.claude.since).toISOString().slice(0, 10))}.{r.claude.undated ? ` ${r.claude.undated} older ${r.claude.undated === 1 ? "thread" : "threads"} also ran in this span before then; what they used is only in All time.` : ""}</p>
            </>
          ) : null}
        </Pnl>
          </Row2>
          <Row2>
            <Pnl title="By model" sub={when} a={PAL.violet} cls="grow">
          <HBars items={[...r.byModel].sort((a, b) => b.usd - a.usd).slice(0, 8).map((m) => [m.key, m.usd, PROV_COL[m.provider ?? ""] ?? PAL.gold, `${m.calls.toLocaleString()} calls`])} fmt={money} />
        </Pnl>
            <Pnl title="Calls" sub={when} a={PAL.violet} cls="side2">
          <div className="figs">
            <Fig n={r.totals.calls.toLocaleString()} label="calls" />
            <Fig n={String(r.totals.searches)} label="web searches" />
            <Fig n={`${r.totals.errors} (${(errShare * 100).toFixed(1)}%)`} label="failed" c={r.totals.errors ? PAL.rose : undefined} />
            <Fig n={`${Math.round(cacheShare * 100)}%`} label="read from cache" />
          </div>
        </Pnl>
          </Row2>
          <Pnl title="Worth a look" sub="waste the ledger found" a={PAL.amber} cls="side2">
          {r.flags.length ? r.flags.slice(0, 6).map((f, k) => <Al key={k} c={f.tone === "warn" ? PAL.amber : PAL.slate} title={f.feature ?? f.kind} line={f.text} right={f.usd && !showcase ? <small className="mono">{usd(f.usd)}</small> : undefined} />) : <Al c={PAL.teal} title="Nothing flagged" line="no duplicate, uncached or failing calls worth chasing" />}
        </Pnl>
        </div>
      </More>
    </Dash>
  );
}

const fmtTok = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n));
