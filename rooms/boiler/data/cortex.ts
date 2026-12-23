import { create } from "zustand";

/**
 * What the Boiler Room's Cortex page reads (2026-12-23): the inside of Skippy's head, behind the passkey. His card, facts
 * and pages (/api/skippy-memory), Nikita's rules and requests, the last answers' steps and every tool
 * (/api/skippy-cortex), and the month's spend (/api/skippy-spend). Nothing is kept in the browser past the page.
 */

export interface MindFact {
  id: string;
  text: string;
  topic: string;
  source: string;
  at: string;
  /** His word; false for one Skippy worked out and nobody confirmed. */
  sure: boolean;
}
export interface MindPage {
  id: string;
  title: string;
  topic: string;
  summary: string;
  source: string;
  at: string;
}
export interface MindNote {
  id: string;
  /** "lesson": a rule suggested from his conversations, waiting for his yes. */
  kind: "rule" | "request" | "lesson";
  text: string;
  at: string;
  state?: "waiting" | "building" | "done";
}
export interface MindStep {
  kind: "prep" | "model" | "tool" | "web";
  name: string;
  ms: number;
  ok: boolean;
}
export interface MindTrace {
  at: string;
  via: "desk" | "phone" | "room" | "call";
  q: string;
  tier: string;
  ms: number;
  usd: number;
  room?: string;
  steps: MindStep[];
}
export interface MindTool {
  name: string;
  title: string;
  room: string;
  effect: string;
  /** Waits for Nikita's Yes. */
  tap: boolean;
}
export interface Mind {
  core: string;
  facts: MindFact[];
  pages: MindPage[];
  /** The last few days in a few sentences, as his notebook keeps them. */
  recent: string;
  /** When the notebook was last tidied after a conversation, or null before the first time. */
  tidiedAt: string | null;
  notes: MindNote[];
  traces: MindTrace[];
  tools: MindTool[];
  spend: { spentUsd: number; capUsd: number; warnUsd: number; state: "ok" | "warn" | "capped"; calls: number } | null;
}

type Status = "idle" | "loading" | "ready" | "signed-out" | "failed";
interface CortexStore {
  status: Status;
  mind: Mind | null;
  /** The last thing that went wrong or was refused, in plain words. */
  said: string;
}
export const useCortex = create<CortexStore>(() => ({ status: "idle", mind: null, said: "" }));

const WHY: Record<string, string> = {
  private: "it looks private",
  money: "it's about money",
  legal: "it's a legal matter",
  skip: "it's on the skip list",
  lists: "it's about the priority or skip list",
  full: "that list is full",
  empty: "there's nothing in it",
};

async function send(path: string, body?: object): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await fetch(path, { credentials: "same-origin", cache: "no-store", ...(body && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) });
  return { status: res.status, body: ((await res.json().catch(() => null)) as Record<string, unknown> | null) ?? {} };
}
const list = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

export async function loadCortex(): Promise<void> {
  if (useCortex.getState().status === "loading") return;
  useCortex.setState((s) => ({ status: s.mind ? s.status : "loading", said: "" }));
  try {
    const [memory, cortex, spend] = await Promise.all([send("/api/skippy-memory"), send("/api/skippy-cortex"), send("/api/skippy-spend").catch(() => null)]);
    if (memory.status === 401 || cortex.status === 401) return useCortex.setState({ status: "signed-out", mind: null });
    if (memory.status !== 200 || cortex.status !== 200) return useCortex.setState({ status: "failed" });
    useCortex.setState({
      status: "ready",
      mind: {
        core: typeof memory.body.core === "string" ? memory.body.core : "",
        facts: list(memory.body.facts),
        pages: list(memory.body.pages),
        recent: typeof memory.body.recent === "string" ? memory.body.recent : "",
        tidiedAt: typeof memory.body.tidiedAt === "string" ? memory.body.tidiedAt : null,
        notes: list(cortex.body.notes),
        traces: list(cortex.body.traces),
        tools: list(cortex.body.tools),
        spend: spend?.status === 200 ? (spend.body as unknown as Mind["spend"]) : null,
      },
    });
  } catch {
    useCortex.setState({ status: "failed" });
  }
}

const patchMind = (fn: (m: Mind) => Partial<Mind>) => useCortex.setState((s) => (s.mind ? { mind: { ...s.mind, ...fn(s.mind) } } : {}));

/** One change: asked of the server, then shown. False, with the reason in plain words, when it didn't take. */
async function change(path: string, body: object, then: (got: Record<string, unknown>, m: Mind) => Partial<Mind>): Promise<boolean> {
  useCortex.setState({ said: "" });
  const got = await send(path, body).catch(() => ({ status: 0, body: {} as Record<string, unknown> }));
  if (got.status === 200 && got.body.ok) {
    patchMind((m) => then(got.body, m));
    return true;
  }
  const why = WHY[String(got.body.why)];
  useCortex.setState({ said: got.status === 401 ? "Sign in again to change this." : why ? `Not kept: ${why}.` : "That didn't save. Try again." });
  return false;
}

const MEMORY = "/api/skippy-memory";
const CORTEX = "/api/skippy-cortex";
const noted = (got: Record<string, unknown>, m: Mind): Partial<Mind> => {
  const note = got.note as MindNote;
  return { notes: m.notes.some((n) => n.id === note.id) ? m.notes.map((n) => (n.id === note.id ? note : n)) : [...m.notes, note] };
};
/** One sparring round (api/_skippy/agent/spar.ts): a sample ask and Skippy's two ways of answering it. */
export interface SparRound {
  ask: string;
  about: string;
  a: { text: string; rule: string };
  b: { text: string; rule: string };
}
const sparSide = (v: unknown): SparRound["a"] | null => {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return typeof o.text === "string" && typeof o.rule === "string" && o.text && o.rule ? { text: o.text, rule: o.rule } : null;
};
/** A round, or why there isn't one, in words. */
export async function sparRound(ask?: string): Promise<SparRound | string> {
  const got = await send(CORTEX, { action: "spar", ...(ask?.trim() && { ask: ask.trim() }) }).catch(() => null);
  const r = (got?.body.round ?? {}) as Record<string, unknown>;
  const a = sparSide(r.a);
  const b = sparSide(r.b);
  if (got?.status === 200 && a && b && typeof r.ask === "string") return { ask: r.ask, about: typeof r.about === "string" ? r.about : "style", a, b };
  return got?.status === 401 ? "Sign in again to spar." : got?.status === 429 ? "Skippy's month is spent, so no sparring until it resets." : "He fumbled that round. Try again.";
}

export const addNote = (kind: MindNote["kind"], text: string) => change(CORTEX, { action: "add", kind, text }, noted);
export const setNoteState = (id: string, state: NonNullable<MindNote["state"]>) => change(CORTEX, { action: "state", id, state }, noted);
export const removeNote = (id: string) => change(CORTEX, { action: "remove", id }, (_g, m) => ({ notes: m.notes.filter((n) => n.id !== id) }));
export const saveCore = (text: string) => change(MEMORY, { action: "core", text }, () => ({ core: text }));
export const settleFact = (id: string, text?: string) =>
  change(MEMORY, { action: "settle", id, ...(text !== undefined && { text }) }, (got, m) => ({ facts: m.facts.map((f) => (f.id === id ? { ...f, ...(got.fact as MindFact), sure: true } : f)) }));
export const forget = (id: string) => change(MEMORY, { action: "forget", id }, (_g, m) => ({ facts: m.facts.filter((f) => f.id !== id), pages: m.pages.filter((p) => p.id !== id) }));
export async function readPage(id: string): Promise<string | null> {
  const got = await send(`${MEMORY}?page=${encodeURIComponent(id)}`).catch(() => null);
  const page = got?.body.page as { body?: string } | undefined;
  return got?.status === 200 && page ? (page.body ?? "") : null;
}

/* ── Reading it ── */

/** The middle answer time, so one slow answer doesn't move it; null with none. */
export function typicalMs(traces: readonly Pick<MindTrace, "ms">[]): number | null {
  const t = traces.map((x) => x.ms).sort((a, b) => a - b);
  return t.length ? (t.length % 2 ? t[(t.length - 1) / 2]! : (t[t.length / 2 - 1]! + t[t.length / 2]!) / 2) : null;
}

export const secs = (ms: number): string => (ms < 950 ? `${Math.max(0.1, Math.round(ms / 100) / 10).toFixed(1)}s` : `${(ms / 1000).toFixed(ms < 9_950 ? 1 : 0)}s`);

/** The answer's steps on one line of time: they run one after another, and what no step accounts for closes it. */
export function timeline(t: Pick<MindTrace, "ms" | "steps">): { step: MindStep; from: number; share: number }[] {
  const total = Math.max(1, t.ms, t.steps.reduce((n, s) => n + s.ms, 0));
  let at = 0;
  return t.steps.map((step) => {
    const from = at / total;
    at += step.ms;
    return { step, from, share: step.ms / total };
  });
}

/** What Nikita said sounds like something to build, or a rule for how to behave. */
export const kindOf = (said: string): MindNote["kind"] => (/\b(?:can you|could you|i wish|i want you to be able|be able to|learn (?:how )?to|build|add a|it would be (?:nice|cool|great)|we should)\b/i.test(said) && !/\b(?:always|never|from now on|stop|don'?t)\b/i.test(said) ? "request" : "rule");
