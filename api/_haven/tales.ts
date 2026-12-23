/**
 * The plants' tales read aloud (#1352): one MP3 a noble in the private blob store (`haven/tales/<id>.mp3`) and, in
 * `haven/tales.json`, when each word is said, so the page can follow along. A recording is made with the Studio's audio
 * line (api/_studio/audio.ts), then filed here with the feed key: by its job id, or as a finished mix (pauses set, sounds under it) with the
 * times its words and the story's turns come. The tales can name people, so a
 * recording is as private as its text: played only in a Desk passkey session.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import type { BlobBackend } from "../_blob.js";
import { readJson, updateJson } from "./json.js";
import { taleId, wordsOf, type Absent, type Journeys, type Tale, type Tales } from "./plantShape.js";

export const TALES_PATH = "haven/tales.json";
const audioPath = (id: string) => `haven/tales/${id}.mp3`;
const TALE_ID = /^[a-z0-9-]{2,60}$/;
const JOB_ID = /^[A-Za-z0-9_-]{16}$/;
/** A function's answer is capped at 4.5 MB; a tale at 128 kbps is about 1 MB a minute. */
export const TALE_BYTES_MAX = 4_000_000;

/** Kept with the text it was read from: a tale that has changed since isn't offered with its old recording. */
type Kept = Record<string, Tale & { text: string }>;

interface Alignment {
  characters?: unknown;
  character_start_times_seconds?: unknown;
  character_end_times_seconds?: unknown;
}

/** When each word starts, from ElevenLabs' character times. Pause tags (`<break …/>`) aren't words. */
export function wordStarts(a: Alignment): { starts: number[]; secs: number } | null {
  const { characters: ch, character_start_times_seconds: from, character_end_times_seconds: to } = a;
  if (!Array.isArray(ch) || !Array.isArray(from) || !Array.isArray(to) || !ch.length || from.length !== ch.length || to.length !== ch.length) return null;
  const starts: number[] = [];
  let tag = false, word = false;
  for (const [i, c] of ch.entries()) {
    if (c === "<") tag = true;
    const said = !tag && !/^\s*$/.test(String(c));
    if (said && !word) starts.push(Math.round(Number(from[i]) * 100) / 100);
    word = said;
    if (c === ">") tag = false;
  }
  const secs = Math.round(Number(to[to.length - 1]) * 10) / 10;
  return starts.length && [...starts, secs].every(Number.isFinite) ? { starts, secs } : null;
}

/** Every tale there is now, by id. */
const textsOf = (absent: readonly Absent[], journeys: Journeys): Record<string, string> =>
  Object.fromEntries([...Object.entries(journeys), ...absent.map((a) => [taleId(a.name), a.lore] as const)].map(([id, t]) => [id, (t ?? []).join("\n")]));

/** The recordings that still match their tale. */
export async function talesFor(blob: BlobBackend, absent: readonly Absent[], journeys: Journeys): Promise<Tales> {
  const kept = await readJson<Kept>(blob, TALES_PATH, {}), texts = textsOf(absent, journeys);
  return Object.fromEntries(Object.entries(kept).filter(([id, t]) => t.text === texts[id]).map(([id, { at, secs, starts, cues }]) => [id, { at, secs, starts, ...(cues && { cues }) }]));
}

const sound = (v: unknown, max: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= max;
/** A finished mix sent whole: the MP3 in base64, when each word is said, and when the story's turns come. */
function mixOf({ audio, starts, secs, cues }: Record<string, unknown>): { mp3: Buffer; heard: Omit<Tale, "at"> } | null {
  if (typeof audio !== "string" || !/^[A-Za-z0-9+/]+={0,2}$/.test(audio) || !sound(secs, 900) || !Array.isArray(starts) || !starts.every((t, i) => sound(t, secs) && (!i || t >= starts[i - 1]))) return null;
  const turns = Object.entries(cues && typeof cues === "object" && !Array.isArray(cues) ? cues : {});
  if (turns.length > 40 || !turns.every(([k, t]) => /^[a-z]{2,16}$/.test(k) && sound(t, secs))) return null;
  return { mp3: Buffer.from(audio, "base64"), heard: { starts: starts as number[], secs, ...(turns.length && { cues: Object.fromEntries(turns) as Record<string, number> }) } };
}

/** Files a recording under its tale, by the job that made it or as a finished mix; its words must number the same as the tale's. */
export async function keepTale(blob: BlobBackend, v: unknown, now: number, absent: readonly Absent[], journeys: Journeys): Promise<{ ok: true; words: number } | { ok: false; error: "bad-request" | "not-found" | "no-match" }> {
  const sent = (v && typeof v === "object" ? v : {}) as Record<string, unknown>, { id, job } = sent, whole = "audio" in sent, mix = whole ? mixOf(sent) : null;
  if (typeof id !== "string" || !TALE_ID.test(id) || (whole ? !mix : typeof job !== "string" || !JOB_ID.test(job))) return { ok: false, error: "bad-request" };
  const texts = textsOf(absent, journeys), text = Object.hasOwn(texts, id) ? texts[id]! : null;
  if (!text) return { ok: false, error: "not-found" };
  let got = mix;
  if (!got) {
    const made = await readJson<{ status?: unknown; audio_base64?: unknown; alignment?: Alignment } | null>(blob, `studio/audio/${job as string}.json`, null);
    if (made?.status !== "done" || typeof made.audio_base64 !== "string") return { ok: false, error: "not-found" };
    const heard = wordStarts(made.alignment ?? {});
    got = heard && { mp3: Buffer.from(made.audio_base64, "base64"), heard };
  }
  if (!got || got.heard.starts.length !== wordsOf(text).length || !got.mp3.length || got.mp3.length > TALE_BYTES_MAX) return { ok: false, error: "no-match" };
  const { mp3, heard } = got;
  await blob.put(audioPath(id), new Uint8Array(mp3), { contentType: "audio/mpeg", addRandomSuffix: false, allowOverwrite: true });
  await updateJson<Kept, null>(blob, TALES_PATH, {}, (cur) => ({ next: { ...cur, [id]: { at: now, ...heard, text } }, result: null }));
  return { ok: true, words: heard.starts.length };
}

/** The recording, whole or the part asked for: a phone's player only plays what answers ranges. */
export async function taleAudio(blob: BlobBackend, id: string | null, range: string | null): Promise<Response | null> {
  const found = id && TALE_ID.test(id) ? await blob.get(audioPath(id)) : null;
  if (!found) return null;
  const all = new Uint8Array(await new Response(found.stream).arrayBuffer()), total = all.length;
  const head = { "Content-Type": "audio/mpeg", "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" };
  const m = /^bytes=(\d*)-(\d*)$/.exec(range ?? "");
  if (!m || (!m[1] && !m[2])) return new Response(all, { status: 200, headers: { ...head, "Content-Length": String(total) } });
  const start = m[1] ? Number(m[1]) : Math.max(0, total - Number(m[2])), end = m[1] && m[2] ? Math.min(Number(m[2]), total - 1) : total - 1;
  if (start > end) return new Response(null, { status: 416, headers: { ...head, "Content-Range": `bytes */${total}` } });
  return new Response(all.slice(start, end + 1), { status: 206, headers: { ...head, "Content-Range": `bytes ${start}-${end}/${total}`, "Content-Length": String(end - start + 1) } });
}
