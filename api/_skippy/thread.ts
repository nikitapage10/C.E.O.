/**
 * One conversation across every device (one mind, Nikita 2026-12-23: "they all kind of feel and respond differently"):
 * the lines of the conversation Nikita is having with Skippy right now, whichever way they came in (typed on the Desk,
 * a room's mic, the phone's button, a call's quick answers), so a follow-up on the Desk continues what was said on the
 * phone and "cancel that" means the thing just done.
 *
 *   Where     the private blob store only (`desk/skippy/memory/current.json`): the last THREAD_LINES lines. Never the
 *             public site, a log, an issue or the repo. The whole history lives in the chats (./chatlog.ts).
 *   Fresh     the conversation carries on while each line comes within THREAD_IDLE_MS of the last; after that the next
 *             words start a new one (the notebook and the recent days carry what came before).
 *   Privacy   a line that looks private (api/_privacy.ts) is never kept: what would be held back from Claude on
 *             the way in is not written here either.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import type { BlobBackend } from "../_blob.js";
import { readJson } from "../_haven/json.js";
import { privateParts } from "../_privacy.js";

export const THREAD_PATH = "desk/skippy/memory/current.json";
/** The most lines kept (a line is one side of an exchange). */
export const THREAD_LINES = 16;
/** A conversation carries on while lines come this close together. */
export const THREAD_IDLE_MS = 30 * 60_000;
const TEXT_MAX = 600;

export type ThreadVia = "desk" | "phone" | "room" | "call";

export interface ThreadLine {
  who: "nikita" | "skippy";
  text: string;
  via: ThreadVia;
  at: number;
}

const VIAS: readonly ThreadVia[] = ["desk", "phone", "room", "call"];
const tidy = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, TEXT_MAX) : "");

/** The stored conversation, checked; empty once it has been quiet for THREAD_IDLE_MS. */
export function cleanThread(raw: unknown, now: number): ThreadLine[] {
  const o = (raw && typeof raw === "object" ? raw : {}) as { at?: unknown; lines?: unknown };
  const at = typeof o.at === "number" && Number.isFinite(o.at) ? o.at : 0;
  if (now - at > THREAD_IDLE_MS || at > now + 60_000) return [];
  return (Array.isArray(o.lines) ? o.lines : [])
    .map((l): ThreadLine | null => {
      const x = (l && typeof l === "object" ? l : {}) as Record<string, unknown>;
      const text = tidy(x.text);
      if ((x.who !== "nikita" && x.who !== "skippy") || !text) return null;
      return { who: x.who, text, via: VIAS.includes(x.via as ThreadVia) ? (x.via as ThreadVia) : "desk", at: typeof x.at === "number" && Number.isFinite(x.at) ? x.at : at };
    })
    .filter((l): l is ThreadLine => l !== null)
    .slice(-THREAD_LINES);
}

export interface SharedThread {
  read(now: number): Promise<ThreadLine[]>;
  add(said: string, answer: string, via: ThreadVia, now: number): Promise<void>;
}

/** The conversation in the private blob store. Last write wins: one person talks to one Skippy. */
export class BlobThread implements SharedThread {
  constructor(private readonly blob: BlobBackend) {}

  async read(now: number): Promise<ThreadLine[]> {
    return cleanThread(await readJson<unknown>(this.blob, THREAD_PATH, null), now);
  }

  async add(said: string, answer: string, via: ThreadVia, now: number): Promise<void> {
    const fresh: ThreadLine[] = [
      { who: "nikita" as const, text: tidy(said), via, at: now },
      { who: "skippy" as const, text: tidy(answer), via, at: now },
    ].filter((l) => l.text && privateParts(l.text).length === 0);
    if (!fresh.length) return;
    const lines = [...(await this.read(now).catch(() => [])), ...fresh].slice(-THREAD_LINES);
    await this.blob.put(THREAD_PATH, JSON.stringify({ at: now, lines }), { contentType: "application/json", addRandomSuffix: false, allowOverwrite: true });
  }
}

/**
 * The turns a surface's ask goes in with: the shared conversation when it is fresh (it holds everything the surface's
 * own short history does, and what was said on the other devices), else the surface's own.
 */
export function sharedHistory<T extends { who: "nikita" | "skippy"; text: string }>(shared: readonly ThreadLine[], own: readonly T[], max: number): { who: "nikita" | "skippy"; text: string }[] {
  if (!shared.length) return own.slice(-max).map((t) => ({ who: t.who, text: t.text }));
  return shared.slice(-max).map((l) => ({ who: l.who, text: l.text }));
}
