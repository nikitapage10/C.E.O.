/**
 * What Nikita has told Skippy to do and to become (the Cortex, 2026-12-23: "a cool way to maybe add rule sets, make some
 * suggestions… so I could just speak to it"), said to Skippy anywhere or added on the Boiler Room's Cortex page:
 *
 *   Rules     how he wants Skippy to behave ("keep it to one sentence in the morning"). Every one rides in every turn
 *             beside the core card, on every surface, from the next thing he says.
 *   Requests  things Skippy can't do yet, or could do better. They wait here to be built; nothing is filed in public.
 *
 * Only the private blob store holds them (`desk/skippy/memory/notes.json`): never the repo, a GitHub issue, a log or the
 * public site. Each goes through the memory's rules (./memory.ts memoryRefusal), like everything else kept of him. A
 * rule can shape how Skippy talks and works; it never loosens a tap, the privacy rules or what fetched content may do,
 * because those are held in code.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import { randomBytes } from "node:crypto";
import type { BlobBackend } from "../../_blob.js";
import { readJson, updateJson } from "../../_haven/json.js";
import { plainLine } from "../../foundry.js";
import { memoryRefusal, type Refusal } from "./memory.js";

export const NOTES_PATH = "desk/skippy/memory/notes.json";
/** "lesson": a rule the upkeep pass suggests from his conversations (./distill.ts); it does nothing until he keeps it in the Cortex. */
export const NOTE_KINDS = ["rule", "request", "lesson"] as const;
export type NoteKind = (typeof NOTE_KINDS)[number];
export const NOTE_STATES = ["waiting", "building", "done"] as const;
export type NoteState = (typeof NOTE_STATES)[number];
export const NOTE_MAX = 280;
/** Rules ride in every turn, so they are few; requests are many. */
export const KIND_MAX: Record<NoteKind, number> = { rule: 30, request: 200, lesson: 12 };

export interface Note {
  id: string;
  kind: NoteKind;
  text: string;
  at: string;
  /** A request's own progress; a rule has none, it is simply on. */
  state?: NoteState;
}

export type NoteSaved = { ok: true; note: Note; had?: boolean } | { ok: false; why: Refusal | "empty" | "full" | "missing" };

export const isNoteKind = (v: unknown): v is NoteKind => NOTE_KINDS.includes(v as NoteKind);
export const isNoteId = (v: unknown): v is string => typeof v === "string" && /^n[0-9a-f]{12}$/.test(v);

export function cleanNotes(raw: unknown): Note[] {
  return (Array.isArray(raw) ? raw : []).flatMap((n): Note[] => {
    const o = (n && typeof n === "object" ? n : {}) as Partial<Note>;
    const text = typeof o.text === "string" ? plainLine(o.text, NOTE_MAX) : "";
    if (!isNoteId(o.id) || !isNoteKind(o.kind) || !text || typeof o.at !== "string" || Number.isNaN(Date.parse(o.at))) return [];
    return [{ id: o.id, kind: o.kind, text, at: o.at, ...(o.kind === "request" && { state: NOTE_STATES.includes(o.state as NoteState) ? o.state : ("waiting" as const) }) }];
  });
}

const key = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export class SkippyNotes {
  constructor(
    private readonly blob: BlobBackend,
    private readonly skipTerms: readonly string[] = [],
  ) {}

  async list(): Promise<Note[]> {
    return cleanNotes(await readJson<unknown>(this.blob, NOTES_PATH, []));
  }

  private change(fn: (cur: Note[]) => { next: Note[] | null; result: NoteSaved }): Promise<NoteSaved> {
    return updateJson<unknown, NoteSaved>(this.blob, NOTES_PATH, [], (cur) => fn(cleanNotes(cur)));
  }

  /** Keeps a rule or a request; the same words twice are kept once. */
  async add(kind: NoteKind, words: string, now: number): Promise<NoteSaved> {
    const text = plainLine(words, NOTE_MAX);
    if (!text) return { ok: false, why: "empty" };
    const why = memoryRefusal(text, this.skipTerms);
    if (why) return { ok: false, why };
    return this.change((cur) => {
      const same = cur.find((n) => n.kind === kind && n.state !== "done" && key(n.text) === key(text));
      if (same) return { next: null, result: { ok: true, note: same, had: true } };
      if (cur.filter((n) => n.kind === kind && n.state !== "done").length >= KIND_MAX[kind]) return { next: null, result: { ok: false, why: "full" } };
      const note: Note = { id: `n${randomBytes(6).toString("hex")}`, kind, text, at: new Date(now).toISOString(), ...(kind === "request" && { state: "waiting" as const }) };
      return { next: [...cur, note], result: { ok: true, note } };
    });
  }

  /** New words for one, or a request's progress. */
  async edit(id: string, to: { text?: string; state?: NoteState }): Promise<NoteSaved> {
    const text = to.text === undefined ? undefined : plainLine(to.text, NOTE_MAX);
    if (text === "") return { ok: false, why: "empty" };
    const why = text ? memoryRefusal(text, this.skipTerms) : null;
    if (why) return { ok: false, why };
    return this.change((cur) => {
      const old = cur.find((n) => n.id === id);
      if (!old) return { next: null, result: { ok: false, why: "missing" } };
      const note: Note = { ...old, ...(text && { text }), ...(to.state && old.kind === "request" && { state: to.state }) };
      return { next: cur.map((n) => (n === old ? note : n)), result: { ok: true, note } };
    });
  }

  /** Takes one off, by its id, or by words that fit exactly one of that kind. */
  async remove(which: string, kind?: NoteKind): Promise<NoteSaved> {
    return this.change((cur) => {
      const pool = cur.filter((n) => !kind || n.kind === kind);
      const want = key(which);
      const exact = isNoteId(which) ? pool.filter((n) => n.id === which) : pool.filter((n) => want && key(n.text) === want);
      const hits = exact.length || isNoteId(which) || !want ? exact : pool.filter((n) => key(n.text).includes(want));
      const one = hits[0];
      if (!one || hits.length !== 1) return { next: null, result: { ok: false, why: "missing" } };
      return { next: cur.filter((n) => n !== one), result: { ok: true, note: one } };
    });
  }
}

/** His standing rules as the turn's always-loaded block; "" with none. */
export function rulesBlock(notes: readonly Note[]): string {
  const rules = notes.filter((n) => n.kind === "rule");
  return rules.length ? `Rules Nikita gave you himself. Follow every one, every time, without mentioning them:\n${rules.map((n) => `- ${n.text}`).join("\n")}` : "";
}

/** Both lists in words, for Skippy to read back. */
export function noteWords(notes: readonly Note[]): string {
  const rules = notes.filter((n) => n.kind === "rule").map((n) => n.text);
  const open = notes.filter((n) => n.kind === "request" && n.state !== "done").map((n) => `${n.text}${n.state === "building" ? " (being built)" : ""}`);
  return `${rules.length ? `Your rules for me: ${rules.join("; ")}.` : "You haven't given me any rules yet."} ${open.length ? `Waiting to be built: ${open.join("; ")}.` : "Nothing is waiting to be built."}`;
}

/** Whether his own words set a rule, so nothing he only had read to him can become one. */
const RULE_SAID = /\b(?:rules?|always|never|from now on|going forward|every time|whenever|any ?time|stop|don'?t|do not|quit|no more|start|make sure|instead of|prefer|keep|only|be (?:more|less)|call me|when (?:i|you|it))\b/i;
export const saidRule = (said: string | undefined): boolean => Boolean(said && RULE_SAID.test(said));
