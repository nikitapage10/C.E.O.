import { CONNECTIONS, type Connection } from "./connections.ts";
import { STATE_SAY, type RoomSection } from "./rooms.ts";
import type { StationState } from "./pipes.ts";
import { allAgents, AUTONOMY_LONG, AUTONOMY_WORD, roomLabel, type Agent } from "./agents.ts";
import { BOUNDARIES, EVAL_AREAS, EVALS, NIST_AI_RMF, OWASP_LLM, partsOf, RISK_STATUS_LABEL, ROADMAP, SAIF, statusOf, ZONES, isShipped, type Boundary, type EvalAreaId, type LlmRisk, type RiskStatus, type ZoneId } from "./model.ts";

/**
 * Boiler Room 2.0 (#1341): every entity the Boiler Room's pages show, and how they connect, so one detail drawer can
 * open any of them and follow a link to the next without losing the way back (agent → tool → integration → trust
 * boundary → threat → control → evidence). Built only from data the room already holds: the threat model (model.ts,
 * word for word from docs/THREAT-MODEL.md), the connections (connections.ts), the agents (agents.ts), the eval counts
 * (evals.json) and, when a page has them, the live tools registry and the rooms' manifests. Pure, so it is tested
 * (graph.test.ts).
 */

export type EntityKind = "agent" | "room" | "pipe" | "tool" | "integration" | "zone" | "boundary" | "risk" | "roadmap" | "framework" | "eval" | "evidence";
export interface Ref {
  kind: EntityKind;
  id: string;
}
export const refKey = (r: Ref) => `${r.kind}:${r.id}`;

export type Tone = "ok" | "warn" | "bad" | "off" | "info";

export interface Item {
  label: string;
  sub?: string;
  ref?: Ref;
  href?: string;
  tone?: Tone;
  mono?: boolean;
}

export interface Entity {
  ref: Ref;
  kicker: string;
  title: string;
  summary: string;
  tone?: Tone;
  facts: { k: string; v: string; mono?: boolean }[];
  sections: { title: string; items: Item[] }[];
}

/** What a page can add: the live tools registry and the rooms' threat lists, both loaded on demand. */
export interface GraphCtx {
  tools?: readonly { name: string; room: string; title: string; effect: string; confirm?: boolean }[];
  roomThreats?: Record<string, readonly string[]>;
  roomAgents?: Record<string, readonly { name: string; use: string }[]>;
  /** The live pipe map, room by room (rooms.ts), when the page reads the feeds. */
  sections?: readonly RoomSection[];
}

export const PIPE_TONE: Record<StationState, Tone> = { ok: "ok", late: "warn", shut: "warn", leak: "bad", dry: "off" };

export const REPO = "https://github.com/nikitapage10/C.E.O.";
export const fileHref = (path: string) => `${REPO}/blob/main/${path}`;
export const issueHref = (n: string) => `${REPO}/issues/${n.replace("#", "")}`;

export const RISK_TONE: Record<RiskStatus, Tone> = { covered: "ok", tracked: "warn", open: "bad", accepted: "info", "not-applicable": "off" };

/** File paths and issue numbers named in a cell (in backticks or as #n), as evidence links. */
export function evidenceIn(text: string): Item[] {
  const out: Item[] = [];
  const seen = new Set<string>();
  for (const m of text.matchAll(/`([^`]+)`/g)) {
    const t = m[1]!;
    if (/^[\w./-]+\.(ts|tsx|mjs|js|json|yml|md|sh|py)$/.test(t) && !seen.has(t)) {
      seen.add(t);
      out.push({ label: t, ref: { kind: "evidence", id: t }, mono: true });
    }
  }
  for (const m of text.matchAll(/#(\d+)/g)) {
    const t = `#${m[1]}`;
    if (!seen.has(t)) {
      seen.add(t);
      out.push({ label: `Issue ${t}`, href: issueHref(t), mono: true });
    }
  }
  return out;
}

/** Plain text: a cell without its backticks. */
export const plain = (s: string) => s.replace(/`/g, "");

/** Which eval areas validate which OWASP risk: the suite's own "proves" lines name what each defends. */
export const RISK_EVALS: Record<string, EvalAreaId[]> = {
  LLM01: ["rivet-prompt", "world-step", "builder-input", "skippy-chat"],
  LLM02: ["world-step"],
  LLM05: ["rivet-answer"],
  LLM06: ["desk-write", "builder-input"],
  LLM07: ["rivet-prompt", "skippy-chat"],
};

/** Which agents a boundary's calls carry (from agents.ts), for the reverse link. */
export function agentsAcross(boundary: string, agents: readonly Agent[]): Agent[] {
  return agents.filter((a) => a.boundaries.includes(boundary));
}

export const zoneName = (id: ZoneId) => ZONES[id]?.name ?? id;

function threatsFor(ctx: GraphCtx): (room: string) => string[] {
  return (room) => [...(ctx.roomThreats?.[room] ?? [])];
}

export function agentsOf(ctx: GraphCtx = {}): Agent[] {
  return allAgents(threatsFor(ctx));
}

function toolsOf(agent: Agent, ctx: GraphCtx) {
  if (!agent.toolsRoom || !ctx.tools) return null;
  return agent.toolsRoom === "*" ? ctx.tools : ctx.tools.filter((t) => t.room === agent.toolsRoom);
}

const toolKind = (t: { effect: string; confirm?: boolean }) => (t.confirm || t.effect === "send" || t.effect === "spend" || t.effect === "delete" ? "asks first" : t.effect === "read" ? "reads" : "changes");

function agentEntity(a: Agent, ctx: GraphCtx): Entity {
  const tools = toolsOf(a, ctx);
  const evalItems = a.evals.map((id) => {
    const area = EVAL_AREAS.find((e) => e.id === id)!;
    const c = EVALS.areas.find((x) => x.id === id);
    return { label: area.area, sub: c ? `${c.passing} of ${c.cases} passing` : undefined, ref: { kind: "eval" as const, id }, tone: (c && c.passing === c.cases ? "ok" : "warn") as Tone };
  });
  return {
    ref: { kind: "agent", id: a.id },
    kicker: a.kind === "lead" ? "Agent · room lead" : "Agent",
    title: a.name,
    summary: a.does,
    tone: a.live ? "ok" : "off",
    facts: [
      { k: "Runs on", v: a.runsOn },
      { k: "Autonomy", v: AUTONOMY_WORD[a.autonomy] },
      { k: "Lives in", v: zoneName(a.zone) },
      { k: "Serves", v: a.rooms.map(roomLabel).join(", ") },
      { k: "State", v: a.live ? "Live" : "Simulated" },
    ],
    sections: [
      { title: "What it can read", items: a.reads.map((label) => ({ label })) },
      {
        title: tools ? `Tools · ${tools.length}` : "What it can do",
        items: tools ? tools.map((t) => ({ label: t.title, sub: toolKind(t), ref: { kind: "tool" as const, id: t.name }, tone: (toolKind(t) === "reads" ? "ok" : toolKind(t) === "asks first" ? "warn" : "info") as Tone })) : a.actions.map((label) => ({ label })),
      },
      { title: "Restrictions", items: [{ label: AUTONOMY_LONG[a.autonomy] }, ...a.limits.map((label) => ({ label }))] },
      { title: "Trust boundaries crossed", items: a.boundaries.map((id) => boundaryItem(id)).filter((x): x is Item => !!x) },
      { title: "How it's evaluated", items: evalItems.length ? evalItems : [{ label: "No automated eval suite yet", tone: "off" }] },
    ],
  };
}

function boundaryItem(id: string): Item | null {
  const b = BOUNDARIES.find((x) => x.id === id);
  return b ? { label: `${b.id} · ${b.name}`, sub: `${zoneName(b.from)} → ${zoneName(b.to)}`, ref: { kind: "boundary", id }, mono: false } : null;
}

function boundaryEntity(b: Boundary, ctx: GraphCtx): Entity {
  const agents = agentsAcross(b.id, agentsOf(ctx));
  const rooms = Object.entries(ctx.roomThreats ?? {}).filter(([, t]) => t.includes(b.id)).map(([r]) => r);
  return {
    ref: { kind: "boundary", id: b.id },
    kicker: `Trust boundary · ${b.id}`,
    title: b.name,
    summary: `Crosses from ${zoneName(b.from)} to ${zoneName(b.to)}.`,
    tone: b.planned ? "off" : "ok",
    facts: [
      { k: "From", v: zoneName(b.from) },
      { k: "To", v: zoneName(b.to) },
      { k: "Controls", v: String(partsOf(b.controls).length) },
      ...(b.planned ? [{ k: "State", v: "Planned" }] : []),
    ],
    sections: [
      { title: "What crosses it", items: [{ label: plain(b.crosses) }] },
      { title: "Zones", items: [{ label: zoneName(b.from), sub: ZONES[b.from].trust, ref: { kind: "zone", id: b.from } }, { label: zoneName(b.to), sub: ZONES[b.to].trust, ref: { kind: "zone", id: b.to } }] },
      { title: "Agents whose calls cross it", items: agents.map((a) => ({ label: a.name, sub: AUTONOMY_WORD[a.autonomy], ref: { kind: "agent" as const, id: a.id } })) },
      ...(rooms.length ? [{ title: "Rooms that rely on it", items: rooms.map((r) => ({ label: roomLabel(r), ref: { kind: "room" as const, id: r } })) }] : []),
      { title: "Controls", items: partsOf(b.controls).map((c) => ({ label: plain(c), tone: "ok" as Tone })) },
      { title: "Evidence", items: evidenceIn(b.controls) },
    ],
  };
}

function riskEntity(r: LlmRisk): Entity {
  const st = statusOf(r.controls, r.tracking);
  const evals = (RISK_EVALS[r.id] ?? []).map((id) => {
    const a = EVAL_AREAS.find((e) => e.id === id)!;
    const c = EVALS.areas.find((x) => x.id === id);
    return { label: a.area, sub: c ? `${c.passing} of ${c.cases} passing · ${a.file}` : a.file, ref: { kind: "eval" as const, id }, tone: "ok" as Tone };
  });
  const roadmap = [...r.tracking.matchAll(/\bR\d\b/g)].map((m) => m[0]).map((id) => ({ label: `${id} · ${ROADMAP.find((x) => x.id === id)?.item ?? ""}`, ref: { kind: "roadmap" as const, id } }));
  return {
    ref: { kind: "risk", id: r.id },
    kicker: `OWASP LLM Top 10 · ${r.id}`,
    title: r.name,
    summary: plain(r.where),
    tone: RISK_TONE[st],
    facts: [
      { k: "Status", v: RISK_STATUS_LABEL[st] },
      { k: "Controls", v: String(partsOf(r.controls).length) },
      { k: "Validated by", v: evals.length ? `${evals.length} eval areas` : "Scans and review" },
    ],
    sections: [
      { title: "Control objective → implementation", items: partsOf(r.controls).map((c) => ({ label: plain(c), tone: "ok" as Tone })) },
      { title: "Validation", items: evals.length ? evals : [{ label: "No dedicated eval; covered by checks, scans and review", tone: "off" }] },
      { title: "Residual risk", items: [{ label: plain(r.residual), tone: "warn" }] },
      { title: "Tracking", items: [{ label: plain(r.tracking) }, ...roadmap] },
      { title: "Evidence", items: evidenceIn(`${r.controls} ${r.tracking}`) },
    ],
  };
}

function roadmapEntity(r: (typeof ROADMAP)[number]): Entity {
  const risks = OWASP_LLM.filter((x) => new RegExp(`\\b${r.id}\\b`).test(x.tracking));
  return {
    ref: { kind: "roadmap", id: r.id },
    kicker: `Roadmap · ${r.id}`,
    title: r.item,
    summary: `Closes: ${r.closes}.`,
    tone: isShipped(r) ? "ok" : "warn",
    facts: [{ k: "Status", v: r.status }],
    sections: [
      { title: "Risks it closes", items: risks.map((x) => ({ label: `${x.id} · ${x.name}`, ref: { kind: "risk" as const, id: x.id } })) },
      { title: "Evidence", items: evidenceIn(r.status) },
    ],
  };
}

function evalEntity(id: EvalAreaId, ctx: GraphCtx): Entity {
  const a = EVAL_AREAS.find((e) => e.id === id)!;
  const c = EVALS.areas.find((x) => x.id === id);
  const risks = Object.entries(RISK_EVALS).filter(([, ids]) => ids.includes(id)).map(([rid]) => OWASP_LLM.find((x) => x.id === rid)!);
  const agents = agentsOf(ctx).filter((x) => x.evals.includes(id));
  return {
    ref: { kind: "eval", id },
    kicker: "Evaluation",
    title: a.area,
    summary: plain(a.proves),
    tone: c && c.passing === c.cases ? "ok" : "warn",
    facts: [
      { k: "Cases", v: String(c?.cases ?? "—") },
      { k: "Passing", v: String(c?.passing ?? "—") },
      { k: "Expected to fail", v: String(c?.expectedFail ?? 0) },
      { k: "Suite", v: a.file, mono: true },
    ],
    sections: [
      { title: "Agents it tests", items: agents.map((x) => ({ label: x.name, ref: { kind: "agent" as const, id: x.id } })) },
      { title: "Risks it validates", items: risks.map((r) => ({ label: `${r.id} · ${r.name}`, ref: { kind: "risk" as const, id: r.id } })) },
      { title: "Evidence", items: [{ label: `api/_security/${a.file}`, href: fileHref(`api/_security/${a.file}`), mono: true }, { label: "rooms/boiler/data/evals.json", href: fileHref("rooms/boiler/data/evals.json"), mono: true }] },
    ],
  };
}

function zoneEntity(id: ZoneId, ctx: GraphCtx): Entity {
  const z = ZONES[id];
  const bs = BOUNDARIES.filter((b) => b.from === id || b.to === id);
  return {
    ref: { kind: "zone", id },
    kicker: "Trust zone",
    title: z.name,
    summary: `Trust: ${z.trust}.`,
    tone: z.planned ? "off" : undefined,
    facts: [{ k: "Trust", v: z.trust }, { k: "Boundaries", v: String(bs.length) }],
    sections: [
      { title: "What lives here", items: z.holds.map((label) => ({ label: plain(label) })) },
      { title: "Boundaries", items: bs.map((b) => boundaryItem(b.id)!) },
      { title: "Agents here", items: agentsOf(ctx).filter((a) => a.zone === id && a.kind === "runtime").map((a) => ({ label: a.name, ref: { kind: "agent" as const, id: a.id } })) },
    ],
  };
}

function integrationEntity(c: Connection): Entity {
  return {
    ref: { kind: "integration", id: c.id },
    kicker: `Integration · ${c.kinds.join(", ")}`,
    title: c.name,
    summary: c.serves,
    tone: c.status === "live" ? "ok" : "off",
    facts: [
      { k: "Room", v: roomLabel(c.room) },
      { k: "State", v: c.status === "live" ? "Live" : c.status === "off" ? "Turned off" : "Planned" },
      { k: "How often", v: c.when },
    ],
    sections: [
      { title: "How it works", items: [{ label: plain(c.how) }] },
      { title: "Authentication", items: [{ label: plain(c.auth) }] },
      { title: "Room", items: [{ label: roomLabel(c.room), ref: { kind: "room", id: c.room } }] },
    ],
  };
}

function roomEntity(id: string, ctx: GraphCtx): Entity {
  const agents = agentsOf(ctx).filter((a) => a.rooms.includes(id));
  const conns = CONNECTIONS.filter((c) => c.room === id);
  const threat = ctx.roomThreats?.[id] ?? [];
  return {
    ref: { kind: "room", id },
    kicker: "Room",
    title: roomLabel(id),
    summary: `${agents.length} agents, ${conns.length} documented connections.`,
    facts: [{ k: "Connections", v: String(conns.length) }, { k: "Boundaries", v: String(threat.filter((t) => t.startsWith("TB")).length) }],
    sections: [
      { title: "Agents", items: agents.map((a) => ({ label: a.name, sub: AUTONOMY_WORD[a.autonomy], ref: { kind: "agent" as const, id: a.id } })) },
      { title: "Pipes, live", items: (ctx.sections?.find((x) => x.id === id)?.pipes ?? []).map((p) => ({ label: p.name, sub: `${STATE_SAY[p.state]}${p.since ? ` · ${p.since}` : ""}`, ref: { kind: "pipe" as const, id: p.id }, tone: PIPE_TONE[p.state] })) },
      { title: "Connections", items: conns.map((c) => ({ label: c.name, sub: c.serves, ref: { kind: "integration" as const, id: c.id }, tone: (c.status === "live" ? "ok" : "off") as Tone })) },
      { title: "Outside services it uses", items: (ctx.roomAgents?.[id] ?? []).map((x) => ({ label: x.name, sub: x.use })) },
      { title: "Threat model", items: threat.map((t) => (t.startsWith("TB") ? boundaryItem(t) : { label: `${t} · ${ROADMAP.find((r) => r.id === t)?.item ?? ""}`, ref: { kind: "roadmap" as const, id: t } })).filter((x): x is Item => !!x) },
    ],
  };
}

function toolEntity(name: string, ctx: GraphCtx): Entity | null {
  const t = ctx.tools?.find((x) => x.name === name);
  if (!t) return null;
  const k = toolKind(t);
  return {
    ref: { kind: "tool", id: name },
    kicker: "Tool",
    title: t.title,
    summary: k === "reads" ? "Reads only. Changes nothing." : k === "asks first" ? "Waits for Nikita's Yes tap before it runs." : "Changes C.E.O.'s own lists and state.",
    tone: k === "reads" ? "ok" : k === "asks first" ? "warn" : "info",
    facts: [{ k: "Name", v: t.name, mono: true }, { k: "Room", v: roomLabel(t.room) }, { k: "Effect", v: k }],
    sections: [
      { title: "Held by", items: [{ label: "Skippy", ref: { kind: "agent", id: "skippy-chat" } }, { label: `Skippy's ${roomLabel(t.room)} lead`, ref: { kind: "agent", id: `lead-${t.room}` } }] },
      { title: "Evidence", items: [{ label: "api/_skippy/agent/tools.ts", href: fileHref("api/_skippy/agent/tools.ts"), mono: true }] },
    ],
  };
}

function frameworkEntity(id: string): Entity | null {
  const [fw, key] = id.split(":") as [string, string];
  if (fw === "nist") {
    const n = NIST_AI_RMF.find((x) => x.fn === key);
    return n ? { ref: { kind: "framework", id }, kicker: "NIST AI RMF", title: n.fn, summary: plain(n.inCeo), facts: [], sections: [{ title: "Evidence", items: evidenceIn(n.inCeo) }] } : null;
  }
  if (fw === "saif") {
    const s = SAIF.find((x) => x.element === key);
    return s ? { ref: { kind: "framework", id }, kicker: "Google SAIF", title: s.element, summary: plain(s.inCeo), facts: [], sections: [{ title: "Evidence", items: evidenceIn(s.inCeo) }] } : null;
  }
  return null;
}

function evidenceEntity(path: string): Entity {
  return {
    ref: { kind: "evidence", id: path },
    kicker: "Evidence · source",
    title: path,
    summary: "Opens the file on GitHub at the version on main.",
    facts: [],
    sections: [{ title: "Open", items: [{ label: "View on GitHub", href: fileHref(path), mono: true }] }],
  };
}


function pipeEntity(id: string, ctx: GraphCtx): Entity | null {
  for (const s of ctx.sections ?? []) {
    const p = s.pipes.find((x) => x.id === id);
    if (!p) continue;
    const conn = CONNECTIONS.find((c) => p.id.endsWith(`:${c.id}`));
    return {
      ref: { kind: "pipe", id },
      kicker: `Pipe · ${s.name}`,
      title: p.name,
      summary: p.state === "ok" ? p.what : `${p.why}${p.body ? ` ${p.body}` : ""}`,
      tone: PIPE_TONE[p.state],
      facts: [
        { k: "State", v: STATE_SAY[p.state] },
        ...(p.since ? [{ k: "Since", v: p.since }] : []),
        ...(p.cap ? [{ k: "Cap", v: p.cap }] : []),
        { k: "Kind", v: p.kind },
      ],
      sections: [
        ...(p.needs ? [{ title: "Needs", items: [{ label: p.needs, tone: "warn" as Tone }] }] : []),
        ...(p.steps.length ? [{ title: "How it gets fixed", items: p.steps.map((label) => ({ label })) }] : []),
        ...(p.facts ? [{ title: "How it works", items: [{ label: plain(p.facts.how) }, { label: plain(p.facts.auth), sub: "Authentication" }, { label: p.facts.when, sub: "How often" }] }] : []),
        { title: "Belongs to", items: [{ label: s.name, ref: { kind: "room" as const, id: s.id } }, ...(conn ? [{ label: conn.name, sub: "Integration", ref: { kind: "integration" as const, id: conn.id } }] : [])] },
      ],
    };
  }
  return null;
}

/** Any entity by its ref, or null when it doesn't exist (a tool before the registry loads, say). */
export function entityOf(ref: Ref, ctx: GraphCtx = {}): Entity | null {
  switch (ref.kind) {
    case "agent": {
      const a = agentsOf(ctx).find((x) => x.id === ref.id);
      return a ? agentEntity(a, ctx) : null;
    }
    case "boundary": {
      const b = BOUNDARIES.find((x) => x.id === ref.id);
      return b ? boundaryEntity(b, ctx) : null;
    }
    case "risk": {
      const r = OWASP_LLM.find((x) => x.id === ref.id);
      return r ? riskEntity(r) : null;
    }
    case "roadmap": {
      const r = ROADMAP.find((x) => x.id === ref.id);
      return r ? roadmapEntity(r) : null;
    }
    case "eval":
      return EVAL_AREAS.some((e) => e.id === ref.id) ? evalEntity(ref.id as EvalAreaId, ctx) : null;
    case "zone":
      return ref.id in ZONES ? zoneEntity(ref.id as ZoneId, ctx) : null;
    case "integration": {
      const c = CONNECTIONS.find((x) => x.id === ref.id);
      return c ? integrationEntity(c) : null;
    }
    case "room":
      return roomEntity(ref.id, ctx);
    case "pipe":
      return pipeEntity(ref.id, ctx);
    case "tool":
      return toolEntity(ref.id, ctx);
    case "framework":
      return frameworkEntity(ref.id);
    case "evidence":
      return evidenceEntity(ref.id);
  }
}
