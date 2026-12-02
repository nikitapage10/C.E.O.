/**
 * The Studio's audio line (#311, part of the render line): Skippy's voice, music and sound effects from ElevenLabs,
 * for the Director's thread to put under a test episode. Azure only, like every ElevenLabs call: the key lives only in
 * this Function App's Key Vault (`elevenlabs`), and the thread never sees it.
 *
 *   POST /api/studio-audio { mode: "tts", text, voice?, speed?, stability?, style? } → { id, status: "working" } (202)
 *   POST /api/studio-audio { mode: "music", prompt, length_ms }        → the same; length 10 s to 3 minutes
 *   POST /api/studio-audio { mode: "sfx", text, duration_seconds? }    → the same; 0.5 to 30 seconds
 *   POST /api/studio-audio { mode: "sts", media, voice }               → the same; ElevenLabs speech-to-speech (voice
 *        changer) on a clip already uploaded to the kit (`studio/kit/media/<media>`, mp3/m4a/wav, <= 20 MB), keeping its
 *        timing and melody. Ch 14's sung jingle: one good take re-voiced phrase by phrase into four singers (#1330).
 *   POST /api/studio-audio { mode: "isolate", media }                  → the same; ElevenLabs voice isolation (vocals out
 *        of a mix) on a kit clip.
 *   POST /api/studio-audio { fetch: "<id>" }                           → { status: "working" } (202),
 *        { status: "done", mime: "audio/mpeg", audio_base64, alignment? } (200), { status: "failed", error } (502),
 *        or { error: "gone" } (404)
 *
 * Why a job and a fetch: a three-minute piece of music takes longer than the Static Web App's ~45-second cut, so the
 * first call answers at once and the work carries on (waitUntil); the thread asks again until it is done.
 *
 * Who: the feed key only (SUBMIND_FEED_TOKEN, a POST with no query, api/_site/roomkeys.ts), checked by the gate and
 * again here. What it can do: spend ElevenLabs plan credits on audio made from the words in the request, with no cap of
 * its own (Nikita, 2026-11-13 and 2026-11-24: no internal ElevenLabs limits; his plan's credits are the limit). What it reads back: only the audio it made for that request. Nothing private goes in or comes
 * out, and nothing is public: each result sits in the private blob store (`studio/audio/<id>.json`) for KEEP_MS,
 * then is deleted by a later job.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import { randomBytes } from "node:crypto";
import type { BlobBackend } from "../_blob.js";
import { pickBlob } from "../_blob.js";
import { roomKeyOf } from "../_site/roomkeys.js";
import { waitUntil } from "../_waitUntil.js";
import { ELEVEN_MODEL, elevenFromEnv, type ElevenConfig } from "../_world/story.js";
import { readJson, updateJson } from "../_haven/json.js";
import { isMediaName } from "./kit.js";

export { STUDIO_AUDIO_PATH } from "../_site/roomkeys.js";
/** How long a finished result can still be fetched. */
export const KEEP_MS = 24 * 60 * 60_000;
export const TEXT_MAX = 5_000;
export const PROMPT_MAX = 2_000;
export const MUSIC_MIN_MS = 10_000;
export const MUSIC_MAX_MS = 180_000;
export const SFX_MIN_S = 0.5;
export const SFX_MAX_S = 30;
/** The largest kit clip a voice-changer or isolation job will send to ElevenLabs. */
export const CLIP_MAX = 20 * 1024 * 1024;
const STS_MODEL = "eleven_multilingual_sts_v2";
const API = "https://api.elevenlabs.io/v1";
const FORMAT = "mp3_44100_128";
const ID = /^[A-Za-z0-9_-]{16}$/;
const VOICE = /^[A-Za-z0-9]{10,40}$/;
const BODY_MAX = 16_000;
/** ElevenLabs' own ranges for the voice settings a tts job may set; a value outside is clamped into them. */
export const TTS_RANGES = { speed: [0.7, 1.2], stability: [0, 1], style: [0, 1] } as const;

export type AudioJob =
  | { mode: "tts"; text: string; voice?: string; speed?: number; stability?: number; style?: number }
  | { mode: "music"; prompt: string; length_ms: number }
  | { mode: "sfx"; text: string; duration_seconds?: number }
  | { mode: "sts"; media: string; voice: string }
  | { mode: "isolate"; media: string };

export interface Alignment {
  characters: string[];
  character_start_times_seconds: number[];
  character_end_times_seconds: number[];
}

type Stored =
  | { status: "working"; at: number }
  | { status: "done"; at: number; mime: "audio/mpeg"; audio_base64: string; alignment?: Alignment }
  | { status: "failed"; at: number; error: string };

export interface StudioAudioDeps {
  blob: BlobBackend | null;
  eleven: ElevenConfig | null;
  env: Record<string, string | undefined>;
  now: number;
  fetcher?: typeof fetch;
  /** Defaults to waitUntil; tests await the work instead. */
  later?: (work: Promise<unknown>) => void;
}

const jobPath = (id: string) => `studio/audio/${id}.json`;
const INDEX_FILE = "studio/audio/index.json";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}

const isText = (v: unknown, max: number): v is string => typeof v === "string" && v.trim().length > 0 && v.length <= max;

/** The job a body asks for, or null when it doesn't fit exactly. */
export function parseJob(body: unknown): AudioJob | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;
  const keys = Object.keys(b);
  const only = (...allowed: string[]) => keys.every((k) => allowed.includes(k));
  if (b.mode === "tts" && only("mode", "text", "voice", "speed", "stability", "style") && isText(b.text, TEXT_MAX)) {
    const job: AudioJob & { mode: "tts" } = { mode: "tts", text: b.text };
    if (b.voice !== undefined) {
      if (typeof b.voice !== "string" || !VOICE.test(b.voice)) return null;
      job.voice = b.voice;
    }
    for (const [k, [lo, hi]] of Object.entries(TTS_RANGES) as [keyof typeof TTS_RANGES, [number, number]][]) {
      const v = b[k];
      if (v === undefined) continue;
      if (typeof v !== "number" || !Number.isFinite(v)) return null;
      job[k] = Math.min(hi, Math.max(lo, v));
    }
    return job;
  }
  if (b.mode === "music" && only("mode", "prompt", "length_ms") && isText(b.prompt, PROMPT_MAX)) {
    const ms = b.length_ms;
    return typeof ms === "number" && Number.isInteger(ms) && ms >= MUSIC_MIN_MS && ms <= MUSIC_MAX_MS ? { mode: "music", prompt: b.prompt, length_ms: ms } : null;
  }
  if (b.mode === "sts" && only("mode", "media", "voice") && isMediaName(b.media) && typeof b.voice === "string" && VOICE.test(b.voice)) {
    return { mode: "sts", media: b.media, voice: b.voice };
  }
  if (b.mode === "isolate" && only("mode", "media") && isMediaName(b.media)) return { mode: "isolate", media: b.media };
  if (b.mode === "sfx" && only("mode", "text", "duration_seconds") && isText(b.text, PROMPT_MAX)) {
    const d = b.duration_seconds;
    if (d === undefined) return { mode: "sfx", text: b.text };
    return typeof d === "number" && Number.isFinite(d) && d >= SFX_MIN_S && d <= SFX_MAX_S ? { mode: "sfx", text: b.text, duration_seconds: d } : null;
  }
  return null;
}

const base64 = (buf: ArrayBuffer) => Buffer.from(buf).toString("base64");

/** One ElevenLabs call. The key goes only in the header, never in a URL, a log or an error. */
/** A kit clip's bytes, or null when it is missing or too big. */
async function clip(blob: BlobBackend | null, name: string): Promise<ArrayBuffer | null> {
  const got = blob ? await blob.get(`studio/kit/media/${name}`) : null;
  if (!got) return null;
  const buf = await new Response(got.stream).arrayBuffer();
  return buf.byteLength > 0 && buf.byteLength <= CLIP_MAX ? buf : null;
}

export async function makeAudio(job: AudioJob, eleven: ElevenConfig, fetcher: typeof fetch, blob: BlobBackend | null = null): Promise<Stored> {
  if (job.mode === "sts" || job.mode === "isolate") {
    const bytes = await clip(blob, job.media);
    if (!bytes) return { status: "failed", at: 0, error: "no-clip" };
    const form = new FormData();
    form.append("audio", new Blob([bytes]), job.media);
    if (job.mode === "sts") form.append("model_id", STS_MODEL);
    const url = job.mode === "sts" ? `${API}/speech-to-speech/${encodeURIComponent(job.voice)}?output_format=${FORMAT}` : `${API}/audio-isolation`;
    const r = await fetcher(url, { method: "POST", headers: { "xi-api-key": eleven.key }, body: form, signal: AbortSignal.timeout(300_000) });
    if (!r.ok) return { status: "failed", at: 0, error: `elevenlabs-${r.status}` };
    const out = await r.arrayBuffer();
    return out.byteLength ? { status: "done", at: 0, mime: "audio/mpeg", audio_base64: base64(out) } : { status: "failed", at: 0, error: "no-audio" };
  }
  const headers = { "Content-Type": "application/json", "xi-api-key": eleven.key };
  const signal = AbortSignal.timeout(300_000);
  let res: Response;
  if (job.mode === "tts") {
    res = await fetcher(`${API}/text-to-speech/${encodeURIComponent(job.voice ?? eleven.voice)}/with-timestamps?output_format=${FORMAT}`, {
      method: "POST",
      headers,
      body: JSON.stringify({ text: job.text, model_id: ELEVEN_MODEL, voice_settings: { stability: job.stability ?? 0.4, similarity_boost: 0.75, style: job.style ?? 0.35, use_speaker_boost: true, ...(job.speed !== undefined ? { speed: job.speed } : {}) } }),
      signal,
    });
    if (!res.ok) return { status: "failed", at: 0, error: `elevenlabs-${res.status}` };
    const out = (await res.json().catch(() => null)) as { audio_base64?: unknown; alignment?: Alignment } | null;
    if (!out || typeof out.audio_base64 !== "string" || !out.audio_base64) return { status: "failed", at: 0, error: "no-audio" };
    return { status: "done", at: 0, mime: "audio/mpeg", audio_base64: out.audio_base64, ...(out.alignment ? { alignment: out.alignment } : {}) };
  }
  if (job.mode === "music") {
    res = await fetcher(`${API}/music?output_format=${FORMAT}`, { method: "POST", headers, body: JSON.stringify({ prompt: job.prompt, music_length_ms: job.length_ms }), signal });
  } else {
    res = await fetcher(`${API}/sound-generation?output_format=${FORMAT}`, {
      method: "POST",
      headers,
      body: JSON.stringify({ text: job.text, ...(job.duration_seconds !== undefined ? { duration_seconds: job.duration_seconds } : {}) }),
      signal,
    });
  }
  if (!res.ok) return { status: "failed", at: 0, error: `elevenlabs-${res.status}` };
  const buf = await res.arrayBuffer();
  if (buf.byteLength === 0) return { status: "failed", at: 0, error: "no-audio" };
  return { status: "done", at: 0, mime: "audio/mpeg", audio_base64: base64(buf) };
}

/** Records a new job and deletes results older than KEEP_MS. */
async function track(blob: BlobBackend, id: string, now: number): Promise<void> {
  const stale = await updateJson(blob, INDEX_FILE, [] as { id: string; at: number }[], (cur) => {
    const list = Array.isArray(cur) ? cur.filter((e) => e && typeof e.id === "string" && ID.test(e.id) && typeof e.at === "number") : [];
    return { next: [...list.filter((e) => now - e.at < KEEP_MS), { id, at: now }].slice(-200), result: list.filter((e) => now - e.at >= KEEP_MS) };
  });
  await Promise.all(stale.map((e) => blob.del(jobPath(e.id)).catch(() => undefined)));
}

const save = (blob: BlobBackend, id: string, value: Stored) =>
  blob.put(jobPath(id), JSON.stringify(value), { contentType: "application/json", addRandomSuffix: false, allowOverwrite: true });

/** POST /api/studio-audio: the feed key only. */
export async function studioAudio(request: Request, deps: StudioAudioDeps): Promise<Response> {
  if (request.method !== "POST") return json({ error: "method" }, 405);
  if (new URL(request.url).search !== "") return json({ error: "bad-request" }, 400);
  if (roomKeyOf(request, deps.env) !== "feed") return json({ error: "unauthorized" }, 401);
  if (!deps.blob || !deps.eleven) return json({ error: "not-set-up" }, 503);
  const raw = await request.text();
  if (raw.length > BODY_MAX) return json({ error: "too-big" }, 413);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: "bad-request" }, 400);
  }
  const blob = deps.blob;

  if (body && typeof body === "object" && !Array.isArray(body) && "fetch" in body) {
    const id = (body as { fetch: unknown }).fetch;
    if (Object.keys(body).length !== 1 || typeof id !== "string" || !ID.test(id)) return json({ error: "bad-request" }, 400);
    const found = await readJson<Stored | null>(blob, jobPath(id), null);
    if (!found || deps.now - found.at >= KEEP_MS) return json({ error: "gone" }, 404);
    if (found.status === "working") return json({ status: "working" }, 202);
    if (found.status === "failed") return json({ status: "failed", error: found.error }, 502);
    return json({ status: "done", mime: found.mime, audio_base64: found.audio_base64, ...(found.alignment ? { alignment: found.alignment } : {}) });
  }

  const job = parseJob(body);
  if (!job) return json({ error: "bad-request" }, 400);
  const id = randomBytes(12).toString("base64url");
  const at = deps.now;
  await save(blob, id, { status: "working", at });
  await track(blob, id, at).catch(() => undefined);
  const work = makeAudio(job, deps.eleven, deps.fetcher ?? fetch, blob)
    .catch(() => ({ status: "failed", at: 0, error: "elevenlabs-down" }) as Stored)
    .then((done) => save(blob, id, { ...done, at }))
    .catch(() => undefined);
  (deps.later ?? waitUntil)(work);
  return json({ id, status: "working" }, 202);
}

export function POST(request: Request): Promise<Response> {
  return studioAudio(request, { blob: pickBlob(), eleven: elevenFromEnv(), env: process.env, now: Date.now() });
}
