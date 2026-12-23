/**
 * GET and POST /api/skippy-cortex: the Boiler Room's Cortex page (2026-12-23), the inside of Skippy's head that isn't his
 * memory (that is /api/skippy-memory), in the Desk's passkey session only (requireSession before anything is read or a
 * body is taken: 401 signed out, 403 cross-site, 503 not set up).
 *
 *   GET   → { traces: Trace[], notes: Note[], tools: [{ name, title, room, effect, tap }] }: how his last answers came
 *         together (../trace.ts), Nikita's rules and requests (./notes.ts), and every tool Skippy has.
 *   POST  { action: "add", kind: "rule" | "request", text } | { action: "edit", id, text } |
 *         { action: "state", id, state } | { action: "remove", id } → { ok, note } or why not; a refused text is never
 *         echoed.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import { needsConfirm } from "@ceo/engine/tools";
import { pickBlob } from "../../_blob.js";
import { requireSession, withCookie, type DeskDeps } from "../../_desk/session.js";
import { pickAuthStore } from "../../_desk/store.js";
import { skipTermsFrom } from "../../_email/filter.js";
import { BlobTraces, type TraceLog } from "../trace.js";
import { isNoteId, isNoteKind, NOTE_STATES, SkippyNotes, type NoteSaved, type NoteState } from "./notes.js";
import { bodyOf } from "./routes.js";
import { ALL_TOOLS } from "./tools.js";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store" } });

export interface CortexDeps {
  desk: DeskDeps;
  notes: SkippyNotes | null;
  traces: Pick<TraceLog, "list"> | null;
}

export async function cortexGet(request: Request, deps: CortexDeps): Promise<Response> {
  const signed = await requireSession(request, deps.desk);
  if (!signed.ok) return signed.response;
  if (!deps.notes || !deps.traces) return withCookie(json({ error: "not-set-up" }, 503), signed);
  try {
    const [notes, traces] = await Promise.all([deps.notes.list(), deps.traces.list()]);
    const tools = ALL_TOOLS.map((t) => ({ name: t.name, title: t.title, room: t.room, effect: t.effect, tap: needsConfirm(t) }));
    return withCookie(json({ traces, notes, tools }), signed);
  } catch {
    return withCookie(json({ error: "unreadable" }, 502), signed);
  }
}

export async function cortexPost(request: Request, deps: CortexDeps): Promise<Response> {
  const signed = await requireSession(request, deps.desk);
  if (!signed.ok) return signed.response;
  const send = (body: unknown, status = 200) => withCookie(json(body, status), signed);
  if (!deps.notes) return send({ error: "not-set-up" }, 503);
  const body = await bodyOf(request);
  if (body === "too-big") return send({ error: "too-big" }, 413);
  if (body === "bad") return send({ error: "bad-request" }, 400);
  const answer = (got: NoteSaved) => (got.ok ? send({ ok: true, note: got.note }) : send({ error: got.why === "missing" ? "missing" : "refused", why: got.why }, got.why === "missing" ? 404 : 422));
  if (body.action === "add" && isNoteKind(body.kind) && typeof body.text === "string") return answer(await deps.notes.add(body.kind, body.text, deps.desk.now));
  if (!isNoteId(body.id)) return send({ error: "bad-request" }, 400);
  if (body.action === "edit" && typeof body.text === "string") return answer(await deps.notes.edit(body.id, { text: body.text }));
  if (body.action === "state" && NOTE_STATES.includes(body.state as NoteState)) return answer(await deps.notes.edit(body.id, { state: body.state as NoteState }));
  if (body.action === "remove") return answer(await deps.notes.remove(body.id));
  return send({ error: "bad-request" }, 400);
}

const liveDeps = (): CortexDeps => {
  const env = process.env;
  const blob = pickBlob(env);
  const terms = skipTermsFrom(env.EMAIL_SKIP_TERMS);
  return { desk: { deskKey: env.FOUNDRY_DESK_KEY ?? "", store: pickAuthStore(env), now: Date.now() }, notes: blob ? new SkippyNotes(blob, terms) : null, traces: blob ? new BlobTraces(blob, terms) : null };
};

export const cortexRoute = {
  GET: (request: Request) => cortexGet(request, liveDeps()),
  POST: (request: Request) => cortexPost(request, liveDeps()),
};
