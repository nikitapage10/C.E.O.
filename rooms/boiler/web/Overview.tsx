import { useMemo, useState } from "react";
import { useDeskAuth } from "@ceo/engine/web/signin.ts";
import { Private } from "@ceo/engine/web/Private.tsx";
import { navigateTo } from "../../../apps/world/src/route.ts";
import { useBoilerFeeds } from "./Systems.tsx";
import { Shell } from "./b2/Shell.tsx";
import { Drawer } from "./b2/Drawer.tsx";
import { Ecosystem, type Cluster } from "./b2/Ecosystem.tsx";
import { useInspect } from "./b2/inspect.ts";
import { useScrub } from "./b2/showcase.ts";
import { useGraphCtx } from "./b2/useGraphCtx.ts";
import { agentsOf, RISK_TONE, type GraphCtx, type Tone } from "../data/graph.ts";
import { AUTONOMY_WORD, type Autonomy } from "../data/agents.ts";
import { roomCounts, roomFaults, ROOM_COLOUR, type RoomSection } from "../data/rooms.ts";
import type { StationState } from "../data/pipes.ts";
import { BOUNDARIES, EVALS, OWASP_LLM, ROADMAP, isShipped, statusOf } from "../data/model.ts";
import { monthVerdict, useTokenomics, usd, pct } from "../data/tokenomics.ts";
import { DECK_GLYPHS } from "@ceo/engine/sigils/deckCanvas.ts";

/**
 * Boiler Room 2.0 > Overview (#1341): the executive briefing and the room's front page. One focal point, the living
 * ecosystem (rooms as sigil swarms around the Kernel, b2/Ecosystem.tsx); a headline that says the posture in a sentence;
 * five areas each with its own small picture (governance, security, reliability, assurance, AI economics); then what
 * needs a decision, what ran lately and the rooms by layer. Every number is read live from the same feeds the Map
 * uses (useBoilerFeeds) and from the threat model; anything that needs the passkey says so. Selecting anything opens
 * the shared drawer, which follows relationships across the whole room.
 */

type Layer = "agents" | "tools" | "pipes" | "bounds";
const LAYERS: { id: Layer; label: string }[] = [
  { id: "agents", label: "Agents" },
  { id: "tools", label: "Tools" },
  { id: "pipes", label: "Pipes" },
  { id: "bounds", label: "Boundaries" },
];

const STATE_TONE: Record<StationState, Cluster["tone"]> = { ok: "ok", late: "warn", shut: "warn", leak: "bad", dry: "off" };
const RANK: Record<StationState, number> = { dry: 0, ok: 1, late: 2, shut: 3, leak: 4 };
const worst = (s: RoomSection): StationState => s.pipes.reduce<StationState>((a, p) => (RANK[p.state] > RANK[a] ? p.state : a), s.pipes.length ? "ok" : "dry");

function timeWord(now: number): string {
  return new Date(now).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });
}

function ago(at: string | null | undefined, now: number): string {
  if (!at) return "";
  const m = Math.max(0, Math.round((now - Date.parse(at)) / 60000));
  return m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
}

export function Overview({ now }: { now: number }) {
  const feeds = useBoilerFeeds(now);
  const { sections, scores, sec, failing, reported, alerts, tally } = feeds;
  const base = useGraphCtx();
  const ctx: GraphCtx = useMemo(() => ({ ...base, sections }), [base, sections]);
  const open = useInspect((s) => s.open);
  const sc = useScrub();
  const signedIn = useDeskAuth((s) => s.auth.status === "in");
  const usage = useTokenomics(30, signedIn);
  const [layer, setLayer] = useState<Layer>("pipes");

  const agents = agentsOf(ctx);
  const counts = roomCounts(sections);
  const faults = roomFaults(sections);
  const flowing = counts.ok;
  const counted = counts.total - counts.dry;
  const covered = tally.covered + tally.tracked;
  const openRoad = ROADMAP.filter((r) => /^R\d/.test(r.id) && !isShipped(r));

  const live = agents.filter((a) => a.live);
  const scanShare = reported.length ? (reported.length - failing.length) / reported.length : null;
  const report = usage.status === "ready" ? usage.report : null;
  const verdict = report ? monthVerdict(report) : null;

  // What needs a decision, worst first.
  type Need = { key: string; tone: Tone; title: string; sub: string; act: string; go: () => void };
  const needs: Need[] = [
    ...faults.slice(0, 4).map((f) => ({ key: f.id, tone: (f.kind === "leak" ? "bad" : "warn") as Tone, title: f.title, sub: `${f.line}${f.since ? ` · ${f.since}` : ""}`, act: f.fix?.label ?? "Trace it", go: () => open({ kind: "pipe", id: f.pipe }) })),
    ...failing.map((w) => ({ key: `scan-${w.name}`, tone: "bad" as Tone, title: `${w.name} is failing`, sub: "Security scan on main", act: "Open Security", go: () => navigateTo("/boiler/security") })),
    ...openRoad.slice(0, 2).map((r) => ({ key: r.id, tone: "warn" as Tone, title: r.item.replace(/\s*\(.*\)$/, ""), sub: `${r.id} · ${r.status}`, act: "Review", go: () => open({ kind: "roadmap", id: r.id }) })),
    ...(report?.flags.filter((f) => f.tone === "warn").slice(0, 1).map((f) => ({ key: `waste-${f.kind}`, tone: "warn" as Tone, title: f.text, sub: `AI spend · ${usd(f.usd)}`, act: "Open Tokenomics", go: () => navigateTo("/boiler/tokenomics") })) ?? []),
  ];

  // The headline: the posture in a sentence.
  const leaks = counts.leak;
  const late = counts.late + counts.shut;
  const headline =
    leaks || failing.length
      ? `Holding, with ${leaks + failing.length === 1 ? "one break" : `${leaks + failing.length} breaks`} to fix${openRoad.length ? " and a gap on the books" : ""}.`
      : late
        ? `Steady. ${late === 1 ? "One line is" : `${late} lines are`} running late${openRoad.length ? ", one gap on the books" : ""}.`
        : `Everything is flowing${openRoad.length ? ", with a tracked gap on the books" : ""}.`;

  // The ecosystem's swarms, one per room on the map.
  const toolsBy = (room: string) => ctx.tools?.filter((t) => t.room === room).length ?? 0;
  const clusters: Cluster[] = sections.map((s) => {
    const n = layer === "agents" ? agents.filter((a) => a.rooms.includes(s.id)).length : layer === "tools" ? toolsBy(s.id) : layer === "pipes" ? s.pipes.length : (ctx.roomThreats?.[s.id] ?? []).filter((t) => t.startsWith("TB")).length;
    const w = worst(s);
    return { id: s.id, name: s.name, n, tone: STATE_TONE[w], colour: ROOM_COLOUR[s.id] ?? s.c ?? "#a8aebc", meta: `${n} ${LAYERS.find((l) => l.id === layer)!.label.toLowerCase()}` };
  });

  // Recent runs: scans and faults, newest first.
  const events = [
    ...(sec?.workflows ?? []).filter((w) => w.at).map((w) => ({ key: w.id, at: w.at!, tone: (w.state === "pass" ? "ok" : w.state === "fail" ? "bad" : "info") as Tone, glyph: w.state === "pass" ? "✓" : w.state === "fail" ? "✕" : "⌁", text: `${w.name} ${w.state === "pass" ? "passed" : w.state === "fail" ? "failed" : "ran"}`, sub: w.scope === "main" ? "on main" : "latest pull request" })),
  ]
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, 6);

  const ladder = (["build", "act", "suggest", "observe"] as Autonomy[]).map((k) => ({ k, n: live.filter((a) => a.autonomy === k).length }));
  
  return (
    <>
      <Shell
        scores={{ ...scores, systems: { v: `${flowing}/${counted}`, warn: counted > flowing }, governance: { v: String(live.length) }, security: scores.security }}
        eyebrow={
          <>
            Executive briefing · <span className="b2-mono">{timeWord(now)}</span>
          </>
        }
        title={headline}
        aside={
          <>
          <div className="b2-hero-viz">
            <div className="b2-viz-head">
              <span className="b2-sub">Every room, live · sized by {LAYERS.find((l) => l.id === layer)!.label.toLowerCase()}</span>
              <div className="b2-seg" role="group" aria-label="Size rooms by">
                {LAYERS.map((l) => (
                  <button key={l.id} type="button" aria-pressed={layer === l.id} onClick={() => setLayer(l.id)}>
                    {l.label}
                  </button>
                ))}
              </div>
            </div>
            <Ecosystem clusters={clusters} onPick={(id) => open({ kind: "room", id })} label={`The rooms by ${layer}, around the Kernel`} />
          </div>
          </>
        }
        actions={
          <>
            <button type="button" className="b2-btn is-primary" onClick={() => navigateTo("/boiler/map")}>
              Open the 3D map
            </button>
            {needs[0] ? (
              <button type="button" className="b2-btn" onClick={needs[0].go}>
                Trace the top issue
              </button>
            ) : null}
          </>
        }
        lede={sc(`${live.length} agents work inside their limits, ${BOUNDARIES.length} trust boundaries carry written controls, and ${EVALS.passing} of ${EVALS.total} injection tests pass. ${flowing} of ${counted} pipes are flowing${report ? `, and AI spend is ${verdict?.word}` : ""}.`)}
      >
        <section className="b2-panels" aria-label="The five areas">
          <button type="button" className="b2-panel" onClick={() => navigateTo("/boiler/governance")}>
            <span className="b2-panel-l">Governance · how much can each agent do?</span>
            <span className="b2-panel-v">{live.length} live agents</span>
            <span className="b2-ladder">
              {ladder.map((r) => (
                <span key={r.k}>
                  <span>{AUTONOMY_WORD[r.k]}</span>
                  <span className={`b2-glyphs is-${r.k}`} aria-hidden="true">
                    {Array.from({ length: r.n }, (_, i) => DECK_GLYPHS[(i * 5 + r.k.length) % DECK_GLYPHS.length]).join("")}
                  </span>
                  <b className="b2-mono">{r.n}</b>
                </span>
              ))}
            </span>
            <span className="b2-panel-n">Sends, orders and payments always wait for your tap.</span>
          </button>
          <button type="button" className="b2-panel" onClick={() => navigateTo("/boiler/security")}>
            <span className="b2-panel-l">Security · are the scans passing?</span>
            <span className="b2-panel-v">{scanShare === null ? "—" : `${reported.length - failing.length} of ${reported.length}`}</span>
            <span className="b2-checks">
              {(sec?.workflows ?? []).filter((w) => w.id !== "e2e").map((w) => (
                <span key={w.id}>
                  <span className={`b2-dot is-${w.state === "pass" ? "ok" : w.state === "fail" ? "bad" : "off"}`} />
                  <span>{w.name}</span>
                  <span className="b2-mono b2-sub">{w.state === "pass" ? "pass" : w.state === "fail" ? "fail" : "—"}</span>
                </span>
              ))}
            </span>
            <span className="b2-panel-n">
              {BOUNDARIES.length} trust boundaries, all with controls{alerts ? ` · ${alerts} open alerts` : ""}
            </span>
          </button>
          <button type="button" className="b2-panel" onClick={() => navigateTo("/boiler/map")}>
            <span className="b2-panel-l">Reliability · is everything connected?</span>
            <span className="b2-panel-v">
              {flowing} of {counted} flowing
            </span>
            <span className="b2-stack" aria-hidden="true">
              {(["ok", "late", "leak", "dry"] as const).map((k) => {
                const n = k === "late" ? counts.late + counts.shut : counts[k];
                return n ? <i key={k} className={`is-${STATE_TONE[k]}`} style={{ flexGrow: n }} /> : null;
              })}
            </span>
            <span className="b2-legend">
              <span><i className="b2-dot is-ok" /> {counts.ok} flowing</span>
              <span><i className="b2-dot is-warn" /> {counts.late + counts.shut} late</span>
              <span><i className="b2-dot is-bad" /> {counts.leak} broken</span>
              <span><i className="b2-dot" /> {counts.dry} not set up</span>
            </span>
          </button>
          <button type="button" className="b2-panel" onClick={() => navigateTo("/boiler/compliance")}>
            <span className="b2-panel-l">Assurance · are the AI risks controlled?</span>
            <span className="b2-panel-v">
              {covered} of {OWASP_LLM.length} risks
            </span>
            <span className="b2-owasp">
              {OWASP_LLM.map((r) => (
                <i key={r.id} className={`is-${RISK_TONE[statusOf(r.controls, r.tracking)]}`} title={`${r.id} ${r.name}`}>
                  {r.id.slice(3)}
                </i>
              ))}
            </span>
            <span className="b2-legend">
              <span><i className="b2-dot is-ok" /> {tally.covered} covered</span>
              <span><i className="b2-dot is-warn" /> {tally.tracked} tracked</span>
              <span><i className="b2-dot is-bad" /> {tally.open} open</span>
              {tally.accepted + tally["not-applicable"] ? <span><i className="b2-dot" /> {tally.accepted + tally["not-applicable"]} accepted or not applicable</span> : null}
            </span>
            <span className="b2-panel-n">OWASP LLM Top 10 · {EVALS.passing} of {EVALS.total} injection tests pass</span>
          </button>
          <button type="button" className="b2-panel" onClick={() => navigateTo("/boiler/tokenomics")}>
            <span className="b2-panel-l">AI economics · are we inside the caps?</span>
            {report ? (
              <>
                <span className="b2-panel-v">
                  <Private>{usd(report.month.usd)}</Private> <small className="b2-sub">this month</small>
                </span>
                <span className="b2-caps">
                  {report.caps.slice(0, 4).map((c) => (
                    <span key={c.id}>
                      <span>{c.label}</span>
                      <span className="b2-bar">
                        <i style={{ width: `${Math.min(100, c.cap ? (c.usd / c.cap) * 100 : 0)}%` }} className={c.cap && c.usd / c.cap >= 1 ? "is-bad" : c.cap && c.usd / c.cap >= 0.8 ? "is-warn" : "is-ok"} />
                      </span>
                      <span className="b2-mono">{c.cap ? pct(c.usd / c.cap) : "—"}</span>
                    </span>
                  ))}
                </span>
                <span className="b2-panel-n">Each bar: this month's spend against that cap. Amber at 80%.</span>
              </>
            ) : (
              <>
                <span className="b2-panel-v">—</span>
                <span className="b2-panel-n">{usage.status === "signed-out" || !signedIn ? "Spend reads in a passkey session." : usage.status === "not-set-up" ? "The usage ledger isn't set up yet." : usage.status === "error" ? "The usage ledger didn't answer." : "Reading the ledger…"}</span>
              </>
            )}
          </button>
        </section>

        <section className="b2-row b2-section">
          <div className="b2-col-wide">
            <div className="b2-sechead">
              <h2 className="b2-h2">Needs a decision</h2>
              <span className="b2-sub">{needs.length ? `${needs.length} open, worst first` : "nothing waiting"}</span>
            </div>
            {needs.length ? (
              needs.map((n) => (
                <div key={n.key} className="b2-need">
                  <span className={`b2-dot is-${n.tone}`} />
                  <div>
                    <div className="b2-item-t">{sc(n.title)}</div>
                    <div className="b2-item-s">{sc(n.sub)}</div>
                  </div>
                  <button type="button" className="b2-btn" onClick={n.go}>
                    {sc(n.act)}
                  </button>
                </div>
              ))
            ) : (
              <p className="b2-empty">Nothing needs you. The Pessimist is suspicious.</p>
            )}
          </div>
          <div className="b2-col-narrow">
            <div className="b2-sechead">
              <h2 className="b2-h2">Latest runs</h2>
              <span className="b2-sub">scans and checks</span>
            </div>
            {events.length ? (
              <ol className="b2-timeline">
                {events.map((e) => (
                  <li key={e.key}>
                    <span className={`b2-tl-g is-${e.tone}`} aria-hidden="true">
                      {e.glyph}
                    </span>
                    <span className="b2-item-t">{e.text}</span>
                    <span className="b2-mono b2-sub">
                      {ago(e.at, now)} · {e.sub}
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="b2-empty">The scans' feed hasn't answered yet.</p>
            )}
          </div>
        </section>

      </Shell>
      <Drawer ctx={ctx} />
    </>
  );
}

