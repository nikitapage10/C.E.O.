import { useMemo, useState } from "react";
import { useBoilerFeeds } from "./Systems.tsx";
import { Shell } from "./b2/Shell.tsx";
import { Drawer } from "./b2/Drawer.tsx";
import { useInspect } from "./b2/inspect.ts";
import { useScrub } from "./b2/showcase.ts";
import { useGraphCtx } from "./b2/useGraphCtx.ts";
import { agentsOf, zoneName, type GraphCtx } from "../data/graph.ts";
import { AUTONOMY_LONG, AUTONOMY_WORD, roomLabel, type Agent, type Autonomy } from "../data/agents.ts";
import { BOUNDARIES, EVALS } from "../data/model.ts";
import { DECK_GLYPHS } from "@ceo/engine/sigils/deckCanvas.ts";

/**
 * Boiler Room 2.0 > Governance (#1341): C.E.O.'s AI agents as a map, not a table. Agents sit on the left in rows by
 * autonomy (what each may do on its own), and threads run from each to the trust boundaries its calls cross on the
 * right. Selecting an agent lights its threads and opens the shared drawer: what it does, what it reads, its tools,
 * its restrictions and how it is evaluated, each a link to follow into Security and Compliance.
 */

const LEVELS: Autonomy[] = ["build", "act", "suggest", "observe"];

export function Governance({ now }: { now: number }) {
  const { sections, scores } = useBoilerFeeds(now);
  const base = useGraphCtx();
  const ctx: GraphCtx = useMemo(() => ({ ...base, sections }), [base, sections]);
  const open = useInspect((s) => s.open);
  const top = useInspect((s) => s.stack[0]);
  const sc = useScrub();
  const [hover, setHover] = useState<string | null>(null);
  const [showSim, setShowSim] = useState(false);
  const agents = agentsOf(ctx).filter((a) => showSim || a.live);
  const focus = hover ?? (top?.kind === "agent" ? top.id : null);
  const focusAgent = agents.find((a) => a.id === focus) ?? null;
  const usedB = BOUNDARIES.filter((b) => agents.some((a) => a.boundaries.includes(b.id)));
  const evaluated = agents.filter((a) => a.evals.length).length;

  // Geometry for the threads: agents down the left, boundaries down the right, in rows of the same height.
  const ROW = 44;
  const rows: { a: Agent; y: number }[] = [];
  let y = 0;
  const levelY: { k: Autonomy; y: number; n: number }[] = [];
  for (const k of LEVELS) {
    const group = agents.filter((a) => a.autonomy === k);
    if (!group.length) continue;
    levelY.push({ k, y, n: group.length });
    y += 30;
    for (const a of group) {
      rows.push({ a, y: y + ROW / 2 });
      y += ROW;
    }
    y += 14;
  }
  const H = Math.max(y, usedB.length * ROW + 30);
  const bY = (id: string) => 30 + usedB.findIndex((b) => b.id === id) * ((H - 40) / Math.max(1, usedB.length)) + 16;

  return (
    <>
      <Shell
        scores={{ ...scores, governance: { v: String(agents.filter((a) => a.live).length) } }}
        eyebrow={<>Governance · the AI agents</>}
        title={`${agents.filter((a) => a.live).length} agents, each with an owner, a fence and limits.`}
        lede={`Only the Builder writes code, and CI checks every change it makes. Nothing sends, orders or pays without your tap. ${evaluated} agents have automated evaluations, ${EVALS.passing} of ${EVALS.total} cases passing.`}
      >
        <section className="b2-section">
          <div className="b2-sechead">
            <h2 className="b2-h2">Who can do what, and which boundaries their calls cross</h2>
            <button type="button" className="b2-switch" style={{ width: "auto" }} aria-pressed={showSim} onClick={() => setShowSim(!showSim)}>
              Include simulated room leads <span className="b2-toggle" data-on={showSim} aria-hidden="true" />
            </button>
          </div>
          <div className="b2-amap" style={{ height: H }}>
            <svg className="b2-amap-svg" viewBox={`0 0 1000 ${H}`} preserveAspectRatio="none" aria-hidden="true">
              {rows.flatMap(({ a, y: ay }) =>
                a.boundaries
                  .filter((b) => usedB.some((x) => x.id === b))
                  .map((b) => {
                    const by = bY(b);
                    const on = focus === a.id;
                    return <path key={`${a.id}-${b}`} d={`M330 ${ay} C 560 ${ay}, 560 ${by}, 760 ${by}`} className={on ? "is-on" : focus ? "is-dim" : undefined} />;
                  }),
              )}
            </svg>
            {levelY.map((l) => (
              <div key={l.k} className="b2-amap-level" style={{ top: l.y }} title={AUTONOMY_LONG[l.k]}>
                <span className={`b2-glyphs is-${l.k}`}>{DECK_GLYPHS[l.k.length * 3]}</span> {AUTONOMY_WORD[l.k]} · {l.n}
              </div>
            ))}
            {rows.map(({ a, y: ay }) => (
              <button
                key={a.id}
                type="button"
                className={`b2-amap-agent${focus === a.id ? " is-on" : ""}`}
                style={{ top: ay - 18 }}
                onMouseEnter={() => setHover(a.id)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(a.id)}
                onBlur={() => setHover(null)}
                onClick={() => open({ kind: "agent", id: a.id })}
              >
                <i style={{ background: a.colour ?? "var(--b2-acc)" }} />
                <span>
                  {sc(a.name)}
                  <small>{a.runsOn}</small>
                </span>
                {!a.live ? <em>simulated</em> : a.evals.length ? <em className="is-ok">evaluated</em> : null}
              </button>
            ))}
            {usedB.map((b) => (
              <button key={b.id} type="button" className={`b2-amap-b${focusAgent?.boundaries.includes(b.id) ? " is-on" : ""}`} style={{ top: bY(b.id) - 20 }} onClick={() => open({ kind: "boundary", id: b.id })}>
                <span className="b2-mono">{b.id}</span> {sc(b.name)}
                <small>
                  {zoneName(b.from)} → {zoneName(b.to)}
                </small>
              </button>
            ))}
          </div>
          {focusAgent ? (
            <p className="b2-sub" style={{ marginTop: 12 }}>
              {sc(focusAgent.name)}: {AUTONOMY_LONG[focusAgent.autonomy]} Serves {focusAgent.rooms.map(roomLabel).join(", ")}.
            </p>
          ) : (
            <p className="b2-sub" style={{ marginTop: 12 }}>
              Point at an agent to light its threads; select it to see its tools, restrictions and evaluations.
            </p>
          )}
        </section>
      </Shell>
      <Drawer ctx={ctx} />
    </>
  );
}
