import type { Clip, MixBoard, Track, TrackKind } from "../../../api/_studio/mix.ts";
import { curveAt, levelAt, type Lane } from "../../../api/_studio/mixcurve.ts";

/**
 * The Mix Board's data on the page (#1298): each chapter's mix as the Director rendered it (its tracks, the pieces on
 * each and how loud they run) with Nikita's faders, mutes and curves. Read with POST { action: "mixes" } (a passkey
 * session); each change answers with the mix as kept, so the page shows exactly what the server holds. Pure but for
 * the fetches.
 */

export type { Clip, Lane, MixBoard, Track, TrackKind };
export { curveAt, levelAt };

/** What a curve point can reach on the board, in dB from the render (the server takes a little more). */
export const DB_TOP = 12;
export const DB_BOT = -30;
export const FLAT: Lane = { gain: 0, mute: false, pts: [] };

export type MixLoad = { state: "ready"; mixes: MixBoard[] } | { state: "out" } | { state: "down" };

const post = (body: unknown) => fetch("/api/studio-desk", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, credentials: "same-origin", cache: "no-store", body: JSON.stringify(body) });

export async function loadMixes(): Promise<MixLoad> {
  try {
    const res = await post({ action: "mixes" });
    if (res.status === 401 || res.status === 403) return { state: "out" };
    if (!res.ok) return { state: "down" };
    const got = (await res.json()) as { mixes?: MixBoard[] };
    return { state: "ready", mixes: got.mixes ?? [] };
  } catch {
    return { state: "down" };
  }
}

const WHY: Record<string, string> = {
  "bad-lane": "That curve didn't fit. The page reloads it.",
  "not-there": "That track isn't in this render any more. The page reloads it.",
  rendered: "Those curves are already in a render.",
  gone: "That chapter's mix isn't on the board any more.",
};

export type MixChange = { action: "mix-lane"; episode: string; track: string; lane: Lane } | { action: "mix-send"; episode: string; on: boolean };

/** One change: the mix as the server now keeps it, or a line on why not. */
export async function change(body: MixChange): Promise<{ mix: MixBoard } | { why: string }> {
  try {
    const send = body.action === "mix-lane" ? { ...body, lane: { gain: body.lane.gain, mute: body.lane.mute, pts: body.lane.pts } } : body;
    const res = await post(send);
    if (res.status === 401) return { why: "Sign in again to do that." };
    const got = (await res.json().catch(() => ({}))) as { mix?: MixBoard; error?: string };
    if (res.ok && got.mix) return { mix: got.mix };
    return { why: (got.error && WHY[got.error]) || "The board didn't take that. Try again in a moment." };
  } catch {
    return { why: "The board is out of reach right now." };
  }
}

export const laneOf = (m: MixBoard, id: string): Lane => m.lanes[id] ?? FLAT;

/** Whether a lane changes anything at all. */
export const isFlat = (l: Lane) => !l.mute && l.gain === 0 && l.pts.every(([, d]) => d === 0);

/** Where his curves stand: not touched, changed but not sent, sent and waiting for a render, or in a render. */
export type SendState = { s: "none" } | { s: "draft" } | { s: "waiting"; at: number } | { s: "rendered"; render: string };
export function sendState(m: MixBoard): SendState {
  const edited = m.edited ?? 0;
  if (edited && (!m.sent || edited > m.sent)) return { s: "draft" };
  if (m.sent && m.sent !== m.applied) return { s: "waiting", at: m.sent };
  if (m.sent && m.sent === m.applied) return { s: "rendered", render: m.appliedIn ?? m.render };
  return { s: "none" };
}

const RAMP = 1.5;

/** A point added, or one moved: points stay in time order, at least a twentieth of a second apart. */
export function placePoint(pts: [number, number][], i: number | null, t: number, db: number, dur: number): { pts: [number, number][]; i: number } {
  const d = Math.round(Math.max(DB_BOT, Math.min(DB_TOP, db)) * 10) / 10;
  if (i === null) {
    const tt = Math.round(Math.max(0, Math.min(dur, t)) * 1000) / 1000;
    // The first point on a flat track shapes just that moment: it ramps from 0 dB a second and a half either side.
    if (!pts.length) {
      const out: [number, number][] = [];
      if (tt - RAMP >= 0) out.push([Math.round((tt - RAMP) * 1000) / 1000, 0]);
      out.push([tt, d]);
      if (tt + RAMP <= dur) out.push([Math.round((tt + RAMP) * 1000) / 1000, 0]);
      return { pts: out, i: out.findIndex(([x]) => x === tt) };
    }
    if (pts.some(([x]) => Math.abs(x - tt) < 0.05)) {
      const k = pts.findIndex(([x]) => Math.abs(x - tt) < 0.05);
      return { pts: pts.map((p, j) => (j === k ? [p[0], d] : p)), i: k };
    }
    const next = [...pts, [tt, d] as [number, number]].sort((a, b) => a[0] - b[0]);
    return { pts: next, i: next.findIndex(([x]) => x === tt) };
  }
  const lo = i > 0 ? pts[i - 1]![0] + 0.05 : 0;
  const hi = i < pts.length - 1 ? pts[i + 1]![0] - 0.05 : dur;
  const tt = Math.round(Math.max(lo, Math.min(hi, t)) * 1000) / 1000;
  return { pts: pts.map((p, j) => (j === i ? [tt, d] : p)), i };
}

/** "1:23.4" */
export function clock(s: number, tenths = true): string {
  const t = Math.max(0, s);
  const m = Math.floor(t / 60);
  const sec = t - m * 60;
  return `${m}:${(tenths ? sec.toFixed(1) : String(Math.floor(sec))).padStart(tenths ? 4 : 2, "0")}`;
}

/** "+3.0 dB", "−6.5 dB", "0 dB", "off". */
export function dbText(d: number): string {
  if (d === -Infinity) return "off";
  if (Math.abs(d) < 0.05) return "0 dB";
  return `${d > 0 ? "+" : "−"}${Math.abs(d).toFixed(1)} dB`;
}

/** A dB change as a gain a player can use. */
export const gainOf = (db: number) => (db === -Infinity ? 0 : 10 ** (db / 20));

/** The ruler's ticks for a length: every 5, 10 or 30 seconds, as it fits. */
export function ticks(dur: number, px: number): number[] {
  const every = [1, 2, 5, 10, 15, 30, 60].find((s) => (px / dur) * s >= 48) ?? 60;
  const out: number[] = [];
  for (let t = 0; t <= dur + 1e-6; t += every) out.push(Math.round(t * 1000) / 1000);
  return out;
}

/** An envelope (dBFS every `step` s) as an SVG area path across w × h: -60 dBFS at the bottom, 0 at the top, shifted by a lane. */
export function envPath(env: number[], step: number, dur: number, w: number, h: number, lane?: Lane): string {
  if (!env.length) return "";
  const y = (db: number) => h - (Math.max(0, Math.min(60, db + 60)) / 60) * h;
  let d = `M0 ${h}`;
  env.forEach((v, i) => {
    const t = i * step;
    const shift = lane ? levelAt(lane, t) : 0;
    d += ` L${((t / dur) * w).toFixed(1)} ${y(v + (shift === -Infinity ? -120 : shift)).toFixed(1)}`;
  });
  d += ` L${(((env.length - 1) * step) / dur) * w} ${h} Z`;
  return d;
}

const KIND_ORDER: TrackKind[] = ["voice", "music", "sfx", "room", "other"];
export const byKind = (a: Track, b: Track) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind);

/** A review file's Desk link (the passkey session's player link). */
export const mediaUrl = (name: string) => `/api/studio-kit?m=${encodeURIComponent(name)}`;

/** Every track has its own file, so the board can play his curves before a render. */
export const hasStems = (m: MixBoard) => m.tracks.length > 0 && m.tracks.every((t) => !!t.audio);
