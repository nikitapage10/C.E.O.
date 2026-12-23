import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useLite } from "@ceo/engine/web/lite.ts";
import { useIsPhone } from "@ceo/engine/web/phone.ts";
import { useDeskAuth } from "@ceo/engine/web/signin.ts";
import { navigateTo, usePathname } from "../../../../apps/world/src/route.ts";
import { SECTIONS } from "../../sections.ts";
import { systemsPageOf, type SystemsPage } from "../SystemsNav.tsx";
import { useBoilerFeeds } from "../Systems.tsx";
import { useShowcase } from "../b2/showcase.ts";
import { useGraphCtx } from "../b2/useGraphCtx.ts";
import { agentsOf } from "../../data/graph.ts";
import { roomFaults } from "../../data/rooms.ts";
import { BOUNDARIES, OWASP_LLM } from "../../data/model.ts";
import type { UsageSpan } from "../../../../api/_usage/aggregate.ts";
import { monthVerdict, useTokenomics, usd } from "../../data/tokenomics.ts";
import { buildTopology, type Topology } from "../../data/topology.ts";
import type { NetHandle, NetRegion } from "./net.js";
import { mountTopo } from "./topo.js";
import { ComplianceDash, ControlsDash, GovernanceDash, SecurityDash, TokenomicsDash } from "./pages.tsx";
import { CortexDash } from "./Cortex.tsx";
import { useCortex } from "../../data/cortex.ts";
import "./b3.css";

/**
 * Boiler Room 2.0 (#1341): one full-bleed stage for the whole room. The neural boiler network (net.js) lives behind
 * every page: on the Overview it is the page (seven regions tinted by live health, a tag on each, click one to go in);
 * behind an inner page it dims and idles. The Map is the topology with lenses (topo.js). The sections share one quiet
 * tab row at the foot. Every number is read from the live feeds the room already has (useBoilerFeeds, the threat
 * model, the usage ledger); a number the visitor can't see yet (spend, before the passkey) says so instead.
 */

const GOLD = "#e8c480", AMBER = "#f6a23c", RED = "#ff5a46", OFFC = "#3a3a40";
const BASE: Record<NetRegion["id"], string> = { controls: "#d9c49c", map: "#e2c088", security: "#e6c690", governance: "#f0cf8c", compliance: "#e9cf98", tokenomics: "#ecdcae", cortex: "#f2d8a4" };
const toneCol = (id: NetRegion["id"], tone: "ok" | "warn" | "bad") => (tone === "bad" ? "#ff5a3c" : tone === "warn" ? "#f5a845" : BASE[id]);
const ORDER: NetRegion["id"][] = ["controls", "map", "security", "governance", "compliance", "tokenomics", "cortex"];
/** The region a page belongs to on the network; the Overview has none, so the whole network idles. */
const regionOf = (page: SystemsPage) => (page === "overview" ? "" : page);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function B3Hub({ now, inner }: { now: number; inner: (page: SystemsPage) => ReactNode }) {
  const page = systemsPageOf(usePathname());
  const feeds = useBoilerFeeds(now);
  const { sections, failing, reported, alerts, tally, links, model, sec } = feeds;
  const base = useGraphCtx();
  const agents = useMemo(() => agentsOf({ ...base, sections }), [base, sections]);
  const signedIn = useDeskAuth((s) => s.auth.status === "in");
  const phone = useIsPhone(); // its sections open from the Desk's own bar there
  const [saidWeek, setSaidWeek] = useState(0);
  const [span, setSpan] = useState<UsageSpan>("month");
  const usage = useTokenomics(span, signedIn, saidWeek);
  const showcase = useShowcase((s) => s.on);
  const setShowcase = useShowcase((s) => s.set);

  const mind = useCortex((c) => c.mind);
  const topo = useMemo(() => buildTopology(model, links), [model, links]);
  const faults = useMemo(() => roomFaults(sections), [sections]);

  // The seven regions, every number live.
  const regions = useMemo<NetRegion[]>(() => {
    const flow = topo.edges.filter((e) => e.t === "flow");
    const c = { ok: 0, late: 0, leak: 0, off: 0 };
    for (const e of flow) c[e.st] += 1;
    const lv = Object.values(links);
    const lc = { ok: lv.filter((x) => x === "ok").length, slow: lv.filter((x) => x === "slow").length, down: lv.filter((x) => x === "down").length, off: lv.filter((x) => x === "off").length };
    const live = agents.filter((a) => a.live);
    const withEvals = live.filter((a) => a.evals.length).length;
    const report = usage.status === "ready" ? usage.report : null;
    const verdict = report ? monthVerdict(report) : null;
    const tight = report?.caps.length ? Math.max(...report.caps.map((x) => (x.cap ? x.usd / x.cap : 0))) : null;
    const covered = tally.covered + tally.tracked;
    const passing = reported.length - failing.length;
    const abilities = base.tools?.length ?? mind?.tools.length ?? null;
    const R: Record<NetRegion["id"], Omit<NetRegion, "id" | "col"> & { tone: "ok" | "warn" | "bad" }> = {
      controls: {
        name: "Controls", n: Math.max(8, lv.length), tone: lc.down ? "bad" : lc.slow ? "warn" : "ok",
        flags: [[lc.down, 2], [lc.slow, 1], [lc.off, 3]],
        big: String(lc.ok + lc.slow), of: String(lv.length), k: "connections live",
        note: [lc.down && `${lc.down} down`, lc.slow && `${lc.slow} slow`, lc.off && `${lc.off} off`].filter(Boolean).join(" · ") || "all answering",
        parts: [[lc.ok, GOLD], [lc.slow, AMBER], [lc.down, RED], [lc.off, OFFC]],
      },
      map: {
        name: "Map", n: flow.length, tone: c.leak ? "bad" : c.late ? "warn" : "ok",
        flags: [[c.leak, 2], [c.late, 1], [c.off, 3]],
        big: String(c.ok), of: String(flow.length), k: "connections flowing",
        note: [c.leak && `${c.leak} broken`, c.late && `${c.late} late`, c.off && `${c.off} off`].filter(Boolean).join(" · ") || "all flowing",
        parts: [[c.ok, GOLD], [c.late, AMBER], [c.leak, RED], [c.off, OFFC]],
      },
      security: {
        name: "Security", n: BOUNDARIES.length + Math.max(4, reported.length), tone: failing.length ? "bad" : alerts ? "warn" : "ok",
        flags: [[failing.length, 2], [Math.min(alerts ?? 0, 6), 1]],
        big: reported.length ? String(passing) : "–", of: reported.length ? String(reported.length) : undefined, k: reported.length ? "security scans passing" : "scans not read yet",
        note: [failing.length ? plural(failing.length, "scan") + " failing" : reported.length ? "all passing" : "", alerts ? plural(alerts, "open alert") : "", `${BOUNDARIES.length} trust gates`].filter(Boolean).join(" · "),
        parts: reported.length ? [[passing, "#9fd9b0"], [failing.length, RED]] : [[1, OFFC]],
      },
      governance: {
        name: "Governance", n: Math.max(6, agents.length), tone: "ok", flags: [],
        big: String(live.length), k: "agents live, inside their limits", note: `${withEvals} tested by evals`,
        parts: [[withEvals, GOLD], [live.length - withEvals, "#8a7a58"]],
      },
      compliance: {
        name: "Compliance", n: OWASP_LLM.length, tone: tally.open ? "bad" : tally.tracked ? "warn" : "ok",
        flags: [[tally.open, 2], [tally.tracked, 1], [tally.accepted + tally["not-applicable"], 3]],
        big: String(covered), of: String(OWASP_LLM.length), k: "AI risks covered",
        note: [tally.covered && `${tally.covered} covered`, tally.tracked && `${tally.tracked} tracked`, tally.open && `${tally.open} open`].filter(Boolean).join(" · "),
        parts: [[tally.covered, GOLD], [tally.tracked, AMBER], [tally.open, RED], [tally.accepted + tally["not-applicable"], OFFC]],
      },
      tokenomics: {
        name: "Tokenomics", n: 8, tone: verdict?.tone === "over" ? "bad" : verdict?.tone === "warn" ? "warn" : "ok", flags: [],
        big: report ? (showcase ? "$ —" : usd(report.month.usd)) : "–", k: report ? "AI spend this month" : signedIn ? "reading the ledger" : "sign in to see spend",
        note: report ? `${verdict?.word ?? ""}${tight != null ? ` · tightest cap ${Math.round(tight * 100)}%` : ""}` : "behind your passkey",
        parts: tight != null ? [[tight, GOLD], [Math.max(0, 1 - tight), OFFC]] : [[1, OFFC]],
      },
      // Skippy's mind: what he can do is the tools registry; what he knows shows once the Cortex has been read behind the passkey.
      cortex: {
        name: "Cortex", n: Math.max(8, Math.min(40, abilities ?? 8)), tone: "ok", flags: [],
        big: abilities != null ? String(abilities) : "–", k: abilities != null ? "things Skippy can do" : "Skippy's mind",
        note: mind ? `${plural(mind.facts.length, "thing")} known · ${plural(mind.notes.filter((x) => x.kind === "rule").length, "rule")} from you` : "what he knows · your rules",
        parts: mind?.facts.length ? [[mind.facts.filter((f) => f.sure).length, GOLD], [mind.facts.filter((f) => !f.sure).length, "#8a7a58"]] : [[1, GOLD]],
      },
    };
    return ORDER.map((id) => ({ id, ...R[id], col: toneCol(id, R[id].tone) }));
  }, [topo, links, agents, usage, tally, reported, failing, alerts, showcase, signedIn, base.tools, mind]);

  // The headline: the posture in a sentence, and the faults under it as quiet lines.
  const bad = regions.filter((r) => r.col === "#ff5a3c").length;
  const warn = regions.filter((r) => r.col === "#f5a845").length;
  const headA = bad ? "Under pressure." : warn ? "Mostly healthy." : "All healthy.";
  const headB = faults.length ? `${faults.length === 1 ? "One line needs" : `${faults.length} lines need`} you.` : failing.length ? `${plural(failing.length, "scan")} failing.` : "Nothing needs you.";

  const lite = useLite();
  return (
    <div className={`b3${page === "overview" ? " is-ov" : page === "map" ? " is-map" : " is-paged"}`} data-room="boiler">
      {lite ? <StillNet regions={regions} page={page} /> : <Net regions={regions} page={page} />}
      {page === "overview" ? (
        <>
          <header className="b3-head">
            <div className="b3-eb">Boiler Room · under the hood{showcase ? <span className="b3-badge">Showcase · personal details hidden</span> : null}</div>
            <h1>
              {headA}
              <br />
              <em className={faults.length || failing.length ? "is-warn" : undefined}>{headB}</em>
            </h1>
            <p>Every light is a real line, agent, gate, risk or meter. {lite ? "Click a region to go in." : "Drag to turn the network, scroll to lean in, hover a region to isolate it, click to go in."}</p>
          </header>
          {faults.length || failing.length ? (
            <div className="b3-verdict" role="status">
              <div className="b3-vh">
                <i className={faults.some((f) => f.kind === "leak") || failing.length ? "is-bad" : "is-warn"} />
                Needs you
              </div>
              <div className="b3-vl">
                {faults.slice(0, 2).map((f) => (
                  <a key={f.id} href="/boiler/map" onClick={(e) => { e.preventDefault(); navigateTo("/boiler/map?lens=att"); }}>{f.title}<small> · {f.line}</small></a>
                ))}
                {failing.slice(0, 1).map((w) => (
                  <a key={w.name} href="/boiler/security" onClick={(e) => { e.preventDefault(); navigateTo("/boiler/security"); }}>{w.name} is failing<small> · security scan on main</small></a>
                ))}
              </div>
            </div>
          ) : null}
          {!lite && <div className="b3-hint">drag to turn · scroll · WASD to fly · Q/E down/up · H home</div>}
          <div className="b3-plist">
            {regions.map((r) => {
              const path = SECTIONS.find((s) => s.id === r.id)?.path ?? "/boiler";
              return (
                <a key={r.id} href={path} style={{ "--c": r.col } as CSSProperties} onClick={(e) => { e.preventDefault(); navigateTo(path); }}>
                  <small>{r.name}</small>
                  <b>{r.big}{r.of ? <em> / {r.of}</em> : null}</b>
                  <span>{r.k}</span>
                </a>
              );
            })}
          </div>
        </>
      ) : page === "map" ? (
        <MapStage topo={topo} />
      ) : (
        <div className="b3-page">
          {page === "cortex" ? (
            <CortexDash />
          ) : page === "security" ? (
            <SecurityDash sec={sec} failing={failing} reported={reported} agents={agents} legacy={inner(page)} />
          ) : page === "compliance" ? (
            <ComplianceDash legacy={inner(page)} />
          ) : page === "governance" ? (
            <GovernanceDash agents={agents} legacy={inner(page)} />
          ) : page === "controls" ? (
            <ControlsDash sections={sections} links={links} now={now} />
          ) : page === "tokenomics" ? (
            <TokenomicsDash usage={usage} span={span} onSpan={setSpan} onSaid={() => setSaidWeek((n) => n + 1)} showcase={showcase} />
          ) : (
            inner(page)
          )}
        </div>
      )}
      {!phone && <Tabs page={page} regions={regions} />}
      <button type="button" className="b3-scx" aria-pressed={showcase} onClick={() => setShowcase(!showcase)} title="Showcase mode hides personal details and the home's own devices, for showing C.E.O. to someone new">
        Showcase<span data-on={showcase} aria-hidden="true" />
      </button>
    </div>
  );
}

// three.js comes with the network, so the light version never loads it.
const loadNet = () => import("./net.js");
const goTo = (id: string) => navigateTo(SECTIONS.find((s) => s.id === id)?.path ?? "/boiler");

/**
 * The light version's network (packages/engine/src/web/lite.ts): one picture of the real one, every region healthy gold,
 * and where each region's tag stands in it, as a share of the picture. Health comes from the live tags and the tint under
 * them. Take the picture and the places again together when net.js changes (docs/ROOMS.md).
 */
const STILL_AT: Record<NetRegion["id"], readonly [number, number]> = {
  controls: [0.0977, 0.6294],
  map: [0.3295, 0.3836],
  security: [0.5063, 0.2835],
  governance: [0.4522, 0.5329],
  compliance: [0.6876, 0.3444],
  tokenomics: [0.8500, 0.6217],
  cortex: [0.1952, 0.7385],
};
function StillNet({ regions, page }: { regions: NetRegion[]; page: SystemsPage }) {
  return (
    <div className="b3-bg is-still">
      {page === "overview" && (
        <>
          <img className="b3-still" src="/desk/boiler-still.webp" alt="" />
          <div className="b3-tags">
            {regions.map((r) => {
              const tot = r.parts.reduce((s, p) => s + p[0], 0) || 1;
              const [x, y] = STILL_AT[r.id];
              return (
                <button key={r.id} type="button" className={`b3-tag${r.col === "#ff5a3c" || r.col === "#f5a845" ? " is-off" : ""}`} style={{ "--c": r.col, "--x": x, "--y": y } as CSSProperties} onClick={() => goTo(r.id)}>
                  <div className="k">{r.name}</div>
                  <b>
                    {r.big}
                    {r.of ? <small> / {r.of}</small> : null}
                  </b>
                  <div className="n">
                    {r.k}
                    <br />
                    {r.note}
                  </div>
                  <div className="meter">
                    {r.parts.map(([v, c], i) => (
                      <span key={i} style={{ width: `${(v / tot) * 100}%`, background: c }} />
                    ))}
                  </div>
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

/** The network: built once its regions' health settles, rebuilt only when a region's health or faults change. */
function Net({ regions, page }: { regions: NetRegion[]; page: SystemsPage }) {
  const host = useRef<HTMLDivElement>(null);
  const tags = useRef<HTMLDivElement>(null);
  const handle = useRef<NetHandle | null>(null);
  const latest = useRef(regions);
  latest.current = regions;
  // Rebuild on health, not on every number: the tags' text is patched in place below.
  const sig = regions.map((r) => `${r.col}:${r.flags.map((f) => f.join("x")).join(",")}:${r.n}`).join("|");
  const [built, setBuilt] = useState("");
  useEffect(() => void loadNet().catch(() => {}), []);
  useEffect(() => {
    const t = setTimeout(() => setBuilt(sig), built ? 1200 : 500);
    return () => clearTimeout(t);
  }, [sig, built]);
  const pageRef = useRef(page);
  pageRef.current = page;
  useEffect(() => {
    if (!built || !host.current || !tags.current) return;
    // A fresh canvas each build: a disposed renderer loses its context for good.
    const cv = document.createElement("canvas");
    cv.className = "b3-gl";
    cv.setAttribute("aria-label", "The Boiler Room's network: seven regions, each tinted by its health");
    host.current.prepend(cv);
    let h: NetHandle | null = null;
    let gone = false;
    void loadNet()
      .then(({ mountNet }) => {
        if (gone || !host.current || !tags.current) return;
        h = mountNet(host.current, cv, tags.current, latest.current, { onGo: goTo });
        handle.current = h;
        h.go(regionOf(pageRef.current));
      })
      // No WebGL: the pages still work over the plain dark background.
      .catch(() => cv.remove());
    return () => {
      gone = true;
      h?.dispose();
      cv.remove();
      handle.current = null;
    };
  }, [built]);
  useEffect(() => {
    handle.current?.go(regionOf(page));
  }, [page]);
  // Keep the tags' numbers current between rebuilds.
  useEffect(() => {
    const els = tags.current?.querySelectorAll<HTMLElement>(".b3-tag");
    if (!els || els.length !== regions.length) return;
    regions.forEach((r, i) => {
      const b = els[i]?.querySelector("b");
      const n = els[i]?.querySelector(".n");
      if (b) b.innerHTML = `${esc(r.big)}${r.of ? `<small> / ${esc(r.of)}</small>` : ""}`;
      if (n) n.innerHTML = `${esc(r.k)}<br>${esc(r.note)}`;
    });
  }, [regions]);
  return (
    <div className="b3-bg" ref={host}>
      <div className="b3-fog" />
      <div className="b3-haze b3-h1" />
      <div className="b3-haze b3-h2" />
      <div className="b3-vig" />
      <div className="b3-shade" />
      <div className="b3-tags" ref={tags} />
    </div>
  );
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);

/** The Map: the topology with lenses, live. */
function MapStage({ topo }: { topo: Topology }) {
  const root = useRef<HTMLDivElement>(null);
  const handle = useRef<ReturnType<typeof mountTopo> | null>(null);
  const first = useRef(topo);
  useEffect(() => {
    if (!root.current) return;
    const h = mountTopo(root.current, first.current);
    handle.current = h;
    return () => {
      h.dispose();
      handle.current = null;
    };
  }, []);
  useEffect(() => {
    handle.current?.update(topo);
  }, [topo]);
  return (
    <div className="b3-map" ref={root}>
      <canvas id="cv" />
      <div className="eb">Boiler Room · Map</div>
      <div id="cap" />
      <div className="solo" id="solo" />
      <div className="lens" id="lens" />
      <div id="tl">
        <span id="tlplay">Replay 24 h</span>
        <div id="trk" />
        <span id="tlt">Now</span>
      </div>
      <div id="mode" />
      <div id="pstyle" />
      <div id="tip" />
    </div>
  );
}

/** One quiet tab row for the whole room: letter-spaced caps, a hairline, one ink line sliding to the open section. */
function Tabs({ page, regions }: { page: SystemsPage; regions: NetRegion[] }) {
  const nav = useRef<HTMLElement>(null);
  const ink = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const place = () => {
      const a = nav.current?.querySelector<HTMLElement>('[aria-current="page"]');
      if (!a || !ink.current) return;
      ink.current.style.transform = `translateX(${a.offsetLeft + 10}px)`;
      ink.current.style.width = `${Math.max(0, a.offsetWidth - 20)}px`;
    };
    place();
    // Where the row scrolls (a phone, a narrow window), the open section is in view.
    const open = nav.current?.querySelector<HTMLElement>('[aria-current="page"]');
    if (nav.current && open) nav.current.scrollLeft = open.offsetLeft - (nav.current.clientWidth - open.offsetWidth) / 2;
    const ro = new ResizeObserver(place);
    if (nav.current) ro.observe(nav.current);
    document.fonts?.ready.then(place);
    return () => ro.disconnect();
  }, [page]);
  const dot = (id: string) => regions.find((r) => r.id === id)?.col;
  return (
    <nav className="b3-tabs" aria-label="Boiler Room sections" ref={nav}>
      {SECTIONS.map((s) => {
        const c = dot(s.id) ?? GOLD;
        const tone = c === "#ff5a3c" ? RED : c === "#f5a845" ? AMBER : GOLD;
        return (
          <a
            key={s.id}
            href={s.path}
            title={s.hint}
            aria-current={s.id === page ? "page" : undefined}
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
              e.preventDefault();
              navigateTo(s.path);
            }}
          >
            <span>{s.label}</span>
            <i style={{ background: tone, boxShadow: `0 0 8px ${tone}` }} />
          </a>
        );
      })}
      <span className="b3-ink" ref={ink} />
    </nav>
  );
}
