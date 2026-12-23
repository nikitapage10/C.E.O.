/**
 * How each answer came together (the Cortex, 2026-12-23): the steps of Skippy's last answers with the time each took, so
 * the Boiler Room can show where an answer's seconds went and what he looked at on the way.
 *
 *   Where     the private blob store only (`desk/skippy/memory/traces.json`): the last TRACES_MAX answers.
 *   What      the time, the surface, the tier and model, the steps (a model's name or a tool's title, never what went in
 *             or came out), the total and the cost. Nikita's words are kept only when the chats could keep them
 *             (./agent/memory.ts chatRefusal), trimmed.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import type { BlobBackend } from "../_blob.js";
import { readJson, updateJson } from "../_haven/json.js";
import { plainLine } from "../foundry.js";
import { chatRefusal } from "./agent/memory.js";

export const TRACES_PATH = "desk/skippy/memory/traces.json";
export const TRACES_MAX = 60;
const STEPS_MAX = 24;
const Q_MAX = 160;

export const STEP_KINDS = ["prep", "model", "tool", "web"] as const;
export type StepKind = (typeof STEP_KINDS)[number];

export interface TraceStep {
  kind: StepKind;
  /** The model's plain name, or the tool's title. */
  name: string;
  ms: number;
  /** False when it failed. */
  ok: boolean;
}

export interface Trace {
  at: string;
  via: "desk" | "phone" | "room" | "call";
  /** His words, or "" when they stay out of what is kept. */
  q: string;
  /** Which tier answered: "rules" (no model), "fast", "talk", "hard", "world", "world_deep". */
  tier: string;
  ms: number;
  usd: number;
  /** Whose room it was, when one chimed in. */
  room?: string;
  steps: TraceStep[];
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : 0);
const word = (v: unknown, max: number) => (typeof v === "string" ? plainLine(v, max) : "");

export function cleanTraces(raw: unknown): Trace[] {
  return (Array.isArray(raw) ? raw : [])
    .flatMap((t): Trace[] => {
      const o = (t && typeof t === "object" ? t : {}) as Partial<Trace>;
      if (typeof o.at !== "string" || Number.isNaN(Date.parse(o.at)) || !["desk", "phone", "room", "call"].includes(o.via as string)) return [];
      const steps = (Array.isArray(o.steps) ? o.steps : [])
        .filter((s): s is TraceStep => !!s && typeof s === "object" && STEP_KINDS.includes((s as TraceStep).kind))
        .map((s) => ({ kind: s.kind, name: word(s.name, 60), ms: Math.round(num(s.ms)), ok: s.ok !== false }))
        .slice(0, STEPS_MAX);
      return [{ at: o.at, via: o.via!, q: word(o.q, Q_MAX), tier: word(o.tier, 20), ms: Math.round(num(o.ms)), usd: num(o.usd), ...(o.room && { room: word(o.room, 20) }), steps }];
    })
    .slice(-TRACES_MAX);
}

export interface TraceLog {
  add(trace: Trace): Promise<void>;
  /** Newest first. */
  list(): Promise<Trace[]>;
}

export class BlobTraces implements TraceLog {
  constructor(
    private readonly blob: BlobBackend,
    private readonly skipTerms: readonly string[] = [],
  ) {}

  async add(trace: Trace): Promise<void> {
    const [clean] = cleanTraces([{ ...trace, q: trace.q && chatRefusal(trace.q, this.skipTerms) ? "" : trace.q }]);
    if (clean) await updateJson<unknown, null>(this.blob, TRACES_PATH, [], (cur) => ({ next: [...cleanTraces(cur), clean].slice(-TRACES_MAX), result: null }));
  }

  async list(): Promise<Trace[]> {
    return cleanTraces(await readJson<unknown>(this.blob, TRACES_PATH, [])).reverse();
  }
}

/** A model's plain name for a step. */
export function modelName(id: string): string {
  const m = /(haiku|sonnet|opus|fable)-(\d+)(?:-(\d{1,2}))?(?!\d)/.exec(id);
  if (m) return `${m[1]![0]!.toUpperCase()}${m[1]!.slice(1)} ${m[2]}${m[3] ? `.${m[3]}` : ""}`;
  return /gemini/i.test(id) ? "Gemini" : plainLine(id, 40);
}
