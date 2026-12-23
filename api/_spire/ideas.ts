/**
 * The Spire's ideas floor (#1374): Nikita's business ideas, for /spire and for Skippy.
 *
 *   GET  /api/spire-ideas     passkey session: { ideas: Idea[] } (./shape.ts)
 *   POST /api/spire-ideas     passkey session, each answers the same:
 *          { action: "add", idea }   { action: "edit", id, idea }   { action: "remove", id }
 *
 * Kept sealed in the private store (spire/ideas.json) under HOME_TOKEN_KEY. Nothing about an idea is ever logged or
 * shown on the public site.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import { randomBytes } from "node:crypto";
import { pickBlob, type BlobBackend } from "../_blob.js";
import { requireSession, withCookie, type DeskDeps } from "../_desk/session.js";
import { pickAuthStore } from "../_desk/store.js";
import { seal, unseal } from "../_email/seal.js";
import { homeKey } from "../_haven/devices/vault.js";
import { readJson, updateJson } from "../_haven/json.js";
import { answered, firstIdeas, IDEA_ID, IDEAS_MAX, readIdea, type Idea, type IdeaFields, type Ideas } from "./shape.js";

export const IDEAS_PATH = "spire/ideas.json";
const BODY_MAX = 8_000;
type Env = Record<string, string | undefined>;

export class IdeaStore {
  constructor(
    private readonly blob: BlobBackend,
    private readonly key: Buffer,
  ) {}
  private open(sealed: unknown): Ideas {
    if (!sealed) return firstIdeas();
    const got = unseal(this.key, sealed) as Partial<Ideas> | null;
    // One it can't open is an error, never an empty floor that the next save would keep.
    if (got?.v !== 1 || !Array.isArray(got.ideas)) throw new Error("ideas: unreadable");
    return { v: 1, ideas: got.ideas };
  }
  async read(): Promise<Idea[]> {
    return this.open(await readJson<unknown>(this.blob, IDEAS_PATH, null)).ideas;
  }
  /** `change` returns the next list, or null to write nothing. The answer is the list as it then stands. */
  async update(change: (ideas: Idea[]) => Idea[] | null): Promise<Idea[]> {
    return updateJson<unknown, Idea[]>(this.blob, IDEAS_PATH, null, (raw) => {
      const cur = this.open(raw).ideas, next = change(cur);
      return { next: next ? seal(this.key, { v: 1, ideas: next } satisfies Ideas) : null, result: next ?? cur };
    });
  }
}

export function ideasFromEnv(env: Env = process.env): IdeaStore | null {
  const blob = pickBlob(env), key = homeKey(env.HOME_TOKEN_KEY, "seal");
  return blob && key ? new IdeaStore(blob, key) : null;
}

const made = (f: IdeaFields, now: number): Idea => ({ title: "", pitch: "", cost: "", first: "", kill: "", stage: "spark", ...f, id: `i${randomBytes(6).toString("hex")}`, addedAt: now, movedAt: now });
const edited = (i: Idea, f: IdeaFields, now: number): Idea => ({ ...i, ...f, movedAt: f.stage && f.stage !== i.stage ? now : i.movedAt });

/* ── for Skippy ── */

const STAGE_WORDS = { spark: "an idea", test: "being tried", run: "running", shelf: "set aside" } as const;
/** The floor in words: titles and answers are Nikita's own notes, quoted. */
export function ideasText(ideas: readonly Idea[]): string {
  if (!ideas.length) return "The Spire has no business ideas on it.";
  const line = (i: Idea) =>
    `"${i.title}" (${STAGE_WORDS[i.stage]}${i.stage === "spark" ? `, ${answered(i)} of 3 questions answered` : ""})${i.pitch ? `: ${i.pitch}` : ""}${i.cost ? ` Cost to try: ${i.cost}.` : ""}${i.first ? ` First step: ${i.first}.` : ""}${i.kill ? ` What would end it: ${i.kill}.` : ""}`;
  return `Business ideas in the Spire:\n${ideas.map(line).join("\n")}`;
}
const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
/** Adds an idea, or fills in the one that already has that title. Null when it couldn't. */
export async function noteIdea(store: IdeaStore, raw: unknown, now: number): Promise<{ title: string; new: boolean; answered: number } | null> {
  const f = readIdea(raw);
  if (!f?.title) return null;
  // Only what he said this time: an empty answer never wipes one he gave before.
  const said = Object.fromEntries(Object.entries(f).filter(([, v]) => v)) as IdeaFields;
  let out: { title: string; new: boolean; answered: number } | null = null;
  await store.update((ideas) => {
    const had = ideas.find((i) => plain(i.title) === plain(f.title!));
    if (!had && ideas.length >= IDEAS_MAX) return (out = null);
    const idea = had ? edited(had, { ...said, title: had.title }, now) : made(said, now);
    out = { title: idea.title, new: !had, answered: answered(idea) };
    return had ? ideas.map((i) => (i.id === had.id ? idea : i)) : [idea, ...ideas];
  });
  return out;
}

/* ── the endpoint ── */

export interface RouteDeps {
  desk: DeskDeps;
  store: IdeaStore | null;
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store" } });

export async function ideasGet(request: Request, deps: RouteDeps): Promise<Response> {
  const signed = await requireSession(request, deps.desk);
  if (!signed.ok) return signed.response;
  if (!deps.store) return withCookie(json({ error: "not-set-up" }, 503), signed);
  try {
    return withCookie(json({ ideas: await deps.store.read() }), signed);
  } catch {
    return withCookie(json({ error: "store" }, 502), signed);
  }
}

export async function ideasPost(request: Request, deps: RouteDeps): Promise<Response> {
  if (!(request.headers.get("content-type") ?? "").startsWith("application/json")) return json({ error: "bad-request" }, 415);
  const signed = await requireSession(request, deps.desk);
  if (!signed.ok) return signed.response;
  const reply = (body: unknown, status = 200) => withCookie(json(body, status), signed);
  const { store } = deps, { now } = deps.desk;
  if (!store) return reply({ error: "not-set-up" }, 503);
  const raw = await request.text().catch(() => "");
  let body: Record<string, unknown> = {};
  try {
    const got: unknown = raw.length <= BODY_MAX ? JSON.parse(raw) : null;
    if (got && typeof got === "object" && !Array.isArray(got)) body = got as Record<string, unknown>;
  } catch {
    // Not JSON: refused below.
  }
  const id = typeof body.id === "string" && IDEA_ID.test(body.id) ? body.id : null;
  const idea = readIdea(body.idea);
  let change: ((ideas: Idea[]) => Idea[] | null) | null = null, full = false;
  if (body.action === "add" && idea?.title)
    change = (ideas) => {
      full = ideas.length >= IDEAS_MAX;
      return full ? null : [made(idea, now), ...ideas];
    };
  else if (body.action === "edit" && id && idea) change = (ideas) => (ideas.some((i) => i.id === id) ? ideas.map((i) => (i.id === id ? edited(i, idea, now) : i)) : null);
  else if (body.action === "remove" && id) change = (ideas) => ideas.filter((i) => i.id !== id);
  if (!change) return reply({ error: "bad-request" }, 400);
  try {
    const ideas = await store.update(change);
    return full ? reply({ error: "full" }, 409) : reply({ ideas });
  } catch {
    return reply({ error: "store" }, 502);
  }
}

const liveDeps = (env: Env = process.env): RouteDeps => ({ desk: { deskKey: env.FOUNDRY_DESK_KEY ?? "", store: pickAuthStore(env), now: Date.now() }, store: ideasFromEnv(env) });
export const ideasRoute = {
  GET: (request: Request) => ideasGet(request, liveDeps()),
  POST: (request: Request) => ideasPost(request, liveDeps()),
};
