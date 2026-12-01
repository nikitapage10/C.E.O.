/**
 * The Studio's Mix Board (#1298): its own corner of the Studio, where a chapter's sound is balanced before the next
 * render (Nikita, 2026-12-01: "a mix board for sound… I could actually change volumes… see a timeline on the volumes
 * of the sound and how it's being built, so I can make edits to the sound volumes"). The Director's thread saves each
 * render's mix: its tracks (voice, music, effects, room tone) with the pieces on each one and how loud each runs over
 * time. Nikita moves a fader, mutes a track or draws a volume curve on it; when he's happy he sends the mix, and the
 * Director's next render takes his curves in. A new render never drops his curves.
 *
 * A curve is relative to the render: 0 dB is the track as it was rendered. Points are [seconds, dB], straight lines
 * between them, held flat before the first and after the last; no points is flat 0 dB. A track's fader adds its own
 * dB on top, and a muted track is silent.
 *
 * Routes (all on /api/studio-desk; api/_studio/desk.ts hands these actions here):
 *   PUT  { action: "mix", mix }                     the feed key: a render's mix (his curves stay). `mix.applied` set
 *                                                   to the `sent` stamp this render took in marks his send as done.
 *   POST { action: "mixes" }                        passkey session: every mix on the board.
 *   POST { action: "mix-lane", episode, track, lane: { gain, mute, pts } }  passkey session: one track's fader, mute
 *                                                   and curve.
 *   POST { action: "mix-send", episode, on? }       passkey session: the curves are ready for the next render (on
 *                                                   false takes the send back while it hasn't been rendered).
 *   GET  (the read key) carries `mixes`: each chapter's curves, whether they're sent, and an ffmpeg volume expression
 *        per track ready to drop on that track's bus.
 *
 * What's kept: the series' mix plans in the private blob store (`studio/mixboard.json`), never personal data.
 * Underscore folder: Vercel never serves it as a function.
 */

import type { BlobBackend } from "../_blob.js";
import { readJson, updateJson } from "../_haven/json.js";
import { isMediaName } from "./kit.js";
import { curveAt, levelAt, type Lane } from "./mixcurve.js";

export { curveAt, levelAt, type Lane };

export const MIX_FILE = "studio/mixboard.json";
const ID = /^[a-z0-9-]{1,40}$/;
const TRACK_ID = /^[a-z0-9-]{1,24}$/;
const MIXES_MAX = 30;
export const KINDS = ["voice", "music", "sfx", "room", "other"] as const;
export type TrackKind = (typeof KINDS)[number];
export const DUR_MAX = 900;
export const TRACKS_MAX = 10;
export const CLIPS_MAX = 400;
export const ENV_MAX = 4_000;
export const PTS_MAX = 80;
/** What a curve point and a fader can reach, in dB from the render. */
export const DB_MIN = -40;
export const DB_MAX = 12;

/** One piece on a track: a line, a cue, a stretch of music. */
export interface Clip {
  at: number;
  len: number;
  label: string;
}

export interface Track {
  id: string;
  label: string;
  kind: TrackKind;
  clips: Clip[];
  /** How loud the track runs as rendered: dBFS every `step` seconds (the picture of how it's built). */
  env?: number[];
  /** The track on its own as a review file (media/<name>), so the board can play his curves before a render. */
  audio?: string;
}

export interface MixPut {
  episode: string;
  title: string;
  /** The render this mix came from ("v4"). */
  render: string;
  dur: number;
  /** Seconds between envelope values (0.25 when not given). */
  step: number;
  /** The rendered mix as a review file (media/<name>). */
  audio?: string;
  /** The whole mix's loudness, dBFS every `step` seconds. */
  env?: number[];
  tracks: Track[];
  /** The `sent` stamp of his curves that this render took in. */
  applied?: number;
}

export interface MixBoard extends Omit<MixPut, "applied"> {
  /** Saves of this chapter's mix: one more for each render the thread sends. */
  v: number;
  at: number;
  lanes: Record<string, Lane>;
  /** When he last changed a lane. */
  edited?: number;
  /** When he sent the curves for the next render. */
  sent?: number;
  /** The sent stamp the newest render took in, and which render that was. */
  applied?: number;
  appliedIn?: string;
}

export interface Mixes {
  mixes: MixBoard[];
}

const EMPTY: Mixes = { mixes: [] };

const isStr = (v: unknown, max: number): v is string => typeof v === "string" && v.length <= max && v.trim().length > 0;
const isNum = (v: unknown, lo: number, hi: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const only = (o: Record<string, unknown>, keys: string[]) => Object.keys(o).every((k) => keys.includes(k));
const r3 = (n: number) => Math.round(n * 1000) / 1000;
const r1 = (n: number) => Math.round(n * 10) / 10;

function readEnv(v: unknown, dur: number, step: number): number[] | null {
  if (!Array.isArray(v) || v.length > ENV_MAX || v.length > Math.ceil(dur / step) + 2) return null;
  if (!v.every((x) => isNum(x, -120, 12))) return null;
  return (v as number[]).map(r1);
}

/** A render's mix as the thread sends it, or null when it doesn't fit exactly. */
export function readMix(v: unknown): MixPut | null {
  if (!isObj(v) || !only(v, ["episode", "title", "render", "dur", "step", "audio", "env", "tracks", "applied"])) return null;
  if (typeof v.episode !== "string" || !ID.test(v.episode) || !isStr(v.title, 200) || !isStr(v.render, 40)) return null;
  if (!isNum(v.dur, 1, DUR_MAX)) return null;
  const dur = v.dur;
  const step = v.step === undefined ? 0.25 : v.step;
  if (!isNum(step, 0.05, 5)) return null;
  if (v.audio !== undefined && !isMediaName(v.audio)) return null;
  let env: number[] | undefined;
  if (v.env !== undefined) {
    const got = readEnv(v.env, dur, step);
    if (!got) return null;
    env = got;
  }
  if (v.applied !== undefined && !isNum(v.applied, 0, 1e14)) return null;
  if (!Array.isArray(v.tracks) || v.tracks.length < 1 || v.tracks.length > TRACKS_MAX) return null;
  const tracks: Track[] = [];
  for (const t of v.tracks) {
    if (!isObj(t) || !only(t, ["id", "label", "kind", "clips", "env", "audio"])) return null;
    if (typeof t.id !== "string" || !TRACK_ID.test(t.id) || !isStr(t.label, 60) || !(KINDS as readonly unknown[]).includes(t.kind)) return null;
    if (!Array.isArray(t.clips) || t.clips.length > CLIPS_MAX) return null;
    const clips: Clip[] = [];
    for (const c of t.clips) {
      if (!isObj(c) || !only(c, ["at", "len", "label"]) || !isNum(c.at, 0, dur) || !isNum(c.len, 0, DUR_MAX) || !isStr(c.label, 120)) return null;
      clips.push({ at: r3(c.at), len: r3(Math.min(c.len, dur - c.at)), label: c.label.trim() });
    }
    let tenv: number[] | undefined;
    if (t.env !== undefined) {
      const got = readEnv(t.env, dur, step);
      if (!got) return null;
      tenv = got;
    }
    if (t.audio !== undefined && !isMediaName(t.audio)) return null;
    tracks.push({ id: t.id, label: t.label.trim(), kind: t.kind as TrackKind, clips: clips.sort((a, b) => a.at - b.at), ...(tenv ? { env: tenv } : {}), ...(typeof t.audio === "string" ? { audio: t.audio } : {}) });
  }
  if (new Set(tracks.map((t) => t.id)).size !== tracks.length) return null;
  return {
    episode: v.episode,
    title: v.title.trim(),
    render: v.render.trim(),
    dur: r3(dur),
    step,
    ...(typeof v.audio === "string" ? { audio: v.audio } : {}),
    ...(env ? { env } : {}),
    tracks,
    ...(typeof v.applied === "number" ? { applied: v.applied } : {}),
  };
}

/** One lane as the page sends it, or null when it doesn't fit: points in time order inside the mix, dB in range. */
export function readLane(v: unknown, dur: number): Lane | null {
  if (!isObj(v) || !only(v, ["gain", "mute", "pts"])) return null;
  if (!isNum(v.gain, DB_MIN, DB_MAX) || typeof v.mute !== "boolean") return null;
  if (!Array.isArray(v.pts) || v.pts.length > PTS_MAX) return null;
  const pts: [number, number][] = [];
  for (const p of v.pts) {
    if (!Array.isArray(p) || p.length !== 2 || !isNum(p[0], 0, dur) || !isNum(p[1], DB_MIN, DB_MAX)) return null;
    pts.push([r3(p[0]), r1(p[1])]);
  }
  pts.sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < pts.length; i++) if (pts[i]![0] === pts[i - 1]![0]) return null;
  return { gain: r1(v.gain), mute: v.mute, pts };
}

/** A new render on top of what's kept: his lanes stay for every track that's still there, his points kept inside the new length. */
export function mergeMix(old: MixBoard | undefined, put: MixPut, now: number): MixBoard {
  const ids = new Set(put.tracks.map((t) => t.id));
  const lanes: Record<string, Lane> = {};
  for (const [id, l] of Object.entries(old?.lanes ?? {})) if (ids.has(id)) lanes[id] = { ...l, pts: l.pts.filter(([t]) => t <= put.dur) };
  const took = put.applied !== undefined && old?.sent !== undefined && put.applied === old.sent;
  const { applied: _drop, ...rest } = put;
  return {
    ...rest,
    v: (old?.v ?? 0) + 1,
    at: now,
    lanes,
    ...(old?.edited ? { edited: old.edited } : {}),
    ...(old?.sent ? { sent: old.sent } : {}),
    ...(took ? { applied: put.applied, appliedIn: put.render } : old?.applied ? { applied: old.applied, ...(old.appliedIn ? { appliedIn: old.appliedIn } : {}) } : {}),
  };
}

const num = (n: number) => String(r3(n));

/**
 * The lane as an ffmpeg `volume` expression (use with `:eval=frame`): a linear gain over t, so the Director can drop
 * it on that track's bus as it is. "1" when the lane changes nothing; "0" when it's muted.
 */
export function volumeExpr(l: Lane | undefined): string {
  if (!l) return "1";
  if (l.mute) return "0";
  if (!l.pts.length) return l.gain === 0 ? "1" : num(10 ** (l.gain / 20));
  const db = (i: number) => num(l.pts[i]![1] + l.gain);
  let expr = db(l.pts.length - 1);
  for (let i = l.pts.length - 1; i >= 1; i--) {
    const [t0, d0] = l.pts[i - 1]!;
    const [t1, d1] = l.pts[i]!;
    const seg = t1 === t0 ? db(i) : `${num(d0 + l.gain)}+${num(d1 - d0)}*(t-${num(t0)})/${num(t1 - t0)}`;
    expr = `if(lt(t,${num(t1)}),${seg},${expr})`;
  }
  expr = `if(lt(t,${num(l.pts[0]![0])}),${db(0)},${expr})`;
  return `pow(10,(${expr})/20)`;
}

/** What the read key sees of each mix: his lanes and the expressions, not the clips the thread already has. */
export function mixesForThread(m: Mixes) {
  return m.mixes.map((x) => ({
    episode: x.episode,
    title: x.title,
    render: x.render,
    v: x.v,
    at: x.at,
    ...(x.edited ? { edited: x.edited } : {}),
    ...(x.sent ? { sent: x.sent } : {}),
    ...(x.applied ? { applied: x.applied, ...(x.appliedIn ? { appliedIn: x.appliedIn } : {}) } : {}),
    /** His curves are waiting for a render: sent, and not yet taken in by one. */
    waiting: !!x.sent && x.sent !== x.applied,
    tracks: x.tracks.map((t) => {
      const l = x.lanes[t.id];
      return { id: t.id, label: t.label, gain: l?.gain ?? 0, mute: l?.mute ?? false, pts: l?.pts ?? [], volume: volumeExpr(l) };
    }),
  }));
}

export async function readMixes(blob: BlobBackend): Promise<Mixes> {
  const got = await readJson<Mixes>(blob, MIX_FILE, EMPTY);
  return { ...EMPTY, ...(isObj(got) ? got : {}) };
}

const change = (blob: BlobBackend, fn: (m: Mixes) => Mixes | null) =>
  updateJson<Mixes, Mixes | null>(blob, MIX_FILE, EMPTY, (cur) => {
    const next = fn({ ...EMPTY, ...(isObj(cur) ? cur : {}) });
    return { next, result: next };
  });

export type Answer = { status: number; body: unknown };

/** PUT { action: "mix" }, the feed key (desk.ts has checked it). */
export async function mixPut(blob: BlobBackend, b: Record<string, unknown>, now: number): Promise<Answer> {
  const put = readMix(b.mix);
  if (!put) return { status: 400, body: { error: "bad-mix" } };
  let kept: MixBoard | null = null;
  await change(blob, (m) => {
    const old = m.mixes.find((x) => x.episode === put.episode);
    kept = mergeMix(old, put, now);
    return { mixes: [...m.mixes.filter((x) => x.episode !== put.episode), kept].slice(-MIXES_MAX) };
  });
  const k = kept as MixBoard | null;
  return { status: 200, body: { ok: true, v: k?.v, lanes: Object.keys(k?.lanes ?? {}).length, applied: k?.applied === put.applied && put.applied !== undefined } };
}

const SESSION_ACTIONS = ["mixes", "mix-lane", "mix-send"];
export const isMixAction = (a: unknown) => typeof a === "string" && SESSION_ACTIONS.includes(a);

/** POST, a passkey session (desk.ts has checked it): the Mix Board reading and changing. */
export async function mixPost(blob: BlobBackend, b: Record<string, unknown>, now: number): Promise<Answer> {
  if (b.action === "mixes") {
    const m = await readMixes(blob);
    return { status: 200, body: { mixes: m.mixes } };
  }
  if (typeof b.episode !== "string" || !ID.test(b.episode)) return { status: 400, body: { error: "bad-request" } };
  const ep = b.episode;
  if (b.action === "mix-lane") {
    const track = b.track;
    if (typeof track !== "string" || !TRACK_ID.test(track)) return { status: 400, body: { error: "bad-request" } };
    return touch(blob, ep, (x) => {
      if (!x.tracks.some((t) => t.id === track)) return null;
      const lane = readLane(b.lane, x.dur);
      if (!lane) return "bad-lane";
      return { ...x, lanes: { ...x.lanes, [track]: { ...lane, at: now } }, edited: now };
    });
  }
  if (b.action === "mix-send") {
    if (b.on !== undefined && typeof b.on !== "boolean") return { status: 400, body: { error: "bad-request" } };
    const on = b.on !== false;
    return touch(blob, ep, (x) => {
      if (on) return { ...x, sent: now };
      if (!x.sent || x.sent === x.applied) return "rendered";
      const { sent: _s, ...rest } = x;
      return rest;
    });
  }
  return { status: 400, body: { error: "bad-request" } };
}

/** One change to one mix; a string names why it was turned down. */
async function touch(blob: BlobBackend, ep: string, fn: (x: MixBoard) => MixBoard | string | null): Promise<Answer> {
  let found = false;
  let out: MixBoard | string | null = null;
  await change(blob, (m) => {
    const x = m.mixes.find((y) => y.episode === ep);
    if (!x) return null;
    found = true;
    out = fn(x);
    return out && typeof out !== "string" ? { mixes: m.mixes.map((y) => (y.episode === ep ? (out as MixBoard) : y)) } : null;
  });
  if (!found) return { status: 404, body: { error: "gone" } };
  if (out === null) return { status: 409, body: { error: "not-there" } };
  if (typeof out === "string") return { status: out === "bad-lane" ? 400 : 409, body: { error: out } };
  return { status: 200, body: { ok: true, mix: out } };
}
