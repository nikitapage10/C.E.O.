/**
 * The Studio's Writer's Desk (#1297): where a chapter's script is workshopped before it is voiced. The Director's thread
 * saves each chapter's takes (the same lines written several ways, one row per beat, with the scene options and the
 * fact notes); Nikita picks a take for each beat, locks the ones he's sure of, asks for a rewrite of a row, leaves a
 * note on a line and picks the A/B/C staging of each scene. His picks keep their own words, so a new round of takes
 * never drops one. The Director reads them back as a Mix: the picked lines in beat order, ready to voice.
 *
 * The desk also shows the three files the Director keeps (the Rulebook, the topic backlog and the Standing Schedule),
 * read-only, as the thread last saved them.
 *
 * Routes (all on /api/studio-desk, api/_studio/desk.ts hands these actions here):
 *   PUT  { action: "script", script }                 the feed key: a chapter's takes (a new round keeps his picks).
 *   PUT  { action: "doc", doc: { id, title, markdown } } the feed key: the Rulebook, Backlog or Schedule as markdown.
 *   POST { action: "writers" }                         passkey session: every script and doc, for the Writer's Desk.
 *   POST { action: "script-pick", episode, key, n }    passkey session: picks take n for a beat (or option n for a
 *                                                      scene, key "scene:<label>"); n null clears it.
 *   POST { action: "script-lock", episode, key, on }   passkey session: a picked line is settled (or not).
 *   POST { action: "script-revise", episode, key, on, text? }  passkey session: asks for a rewrite of that row.
 *   POST { action: "script-note", episode, key, text } passkey session: his note on a line or scene ("" drops it).
 *   POST { action: "script-off", episode, off }        passkey session: the takes he has turned off.
 *   GET  (the read key) carries `scripts`: each chapter's picks, locks, rewrite asks, notes and its Mix.
 *
 * What's kept: the series' scripts and production notes in the private blob store (`studio/writers.json`), never
 * personal data. Underscore folder: Vercel never serves it as a function.
 */

import type { BlobBackend } from "../_blob.js";
import { readJson, updateJson } from "../_haven/json.js";

export const WRITERS_FILE = "studio/writers.json";
const ID = /^[a-z0-9-]{1,40}$/;
const SCRIPTS_MAX = 30;
const KEY_MAX = 200;
export const DOC_IDS = ["rules", "backlog", "schedule"] as const;
export type DocId = (typeof DOC_IDS)[number];
export const DOC_MAX = 160_000;

export interface Take {
  n: number;
  /** What sets this take apart ("tighter", "jokiest"). */
  note?: string;
  /** One line per beat, in beat order. */
  lines: string[];
}

export interface Scene {
  /** The beat it plays before (0 is before the first line; the beat count is after the last). */
  before: number;
  label: string;
  text: string;
  /** The A/B/C stagings; `text` is the first when there are none. */
  options?: string[];
}

/** His pick: the take's number (or a scene option's), and its words as they were when he picked it. */
export interface Pick {
  n: number | string;
  text: string;
  at?: number;
}

export interface Revise {
  text?: string;
  at: number;
}

export interface Script {
  episode: string;
  title: string;
  /** The round of takes: 1 for the first save, one more for each new round. */
  v: number;
  at: number;
  beats: string[];
  takes: Take[];
  facts: string[];
  scenes: Scene[];
  runtime?: string;
  picks: Record<string, Pick>;
  locks: string[];
  revise: Record<string, Revise>;
  notes: Record<string, string>;
  off: number[];
}

export interface WriterDoc {
  id: DocId;
  title: string;
  markdown: string;
  at: number;
}

export interface Writers {
  scripts: Script[];
  docs: WriterDoc[];
}

const EMPTY: Writers = { scripts: [], docs: [] };

const isStr = (v: unknown, max: number, empty = false): v is string => typeof v === "string" && v.length <= max && (empty || v.trim().length > 0);
const isInt = (v: unknown, lo: number, hi: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const only = (o: Record<string, unknown>, keys: string[]) => Object.keys(o).every((k) => keys.includes(k));

/** A pick as it comes from a seed (the old takes pages): a take number or an extra ("X1"), with its words. */
function readPick(v: unknown): Pick | null {
  if (!isObj(v)) return null;
  const n = v.n;
  if (!(isInt(n, 1, 99) || (typeof n === "string" && /^[A-Z]?\d{1,2}$/.test(n)))) return null;
  if (!isStr(v.text, 4_000, true)) return null;
  return { n, text: v.text };
}

/** What the thread seeds a script with: picks, notes and takes turned off carried over from an older page. */
function readSeed(v: unknown): ScriptPut["seed"] | null {
  if (!isObj(v) || !only(v, ["picks", "notes", "off"])) return null;
  const picks: Record<string, Pick> = {};
  const notes: Record<string, string> = {};
  let off: number[] = [];
  if (v.picks !== undefined) {
    if (!isObj(v.picks) || Object.keys(v.picks).length > 150) return null;
    for (const [k, p] of Object.entries(v.picks)) {
      const got = readPick(p);
      if (!got || k.length > KEY_MAX) return null;
      picks[k] = got;
    }
  }
  if (v.notes !== undefined) {
    if (!isObj(v.notes) || Object.keys(v.notes).length > 150) return null;
    for (const [k, t] of Object.entries(v.notes)) {
      if (!isStr(t, 2_000) || k.length > KEY_MAX) return null;
      notes[k] = t;
    }
  }
  if (v.off !== undefined) {
    // The old pages kept `{ "3": true }`; a list of numbers works too.
    if (Array.isArray(v.off)) {
      if (!v.off.every((n) => isInt(n, 1, 20))) return null;
      off = v.off as number[];
    } else if (isObj(v.off)) {
      off = Object.entries(v.off)
        .filter(([, on]) => on === true)
        .map(([k]) => Number(k))
        .filter((n) => isInt(n, 1, 20));
    } else return null;
  }
  return { picks, notes, off };
}

export interface ScriptPut {
  episode: string;
  title: string;
  beats: string[];
  takes: Take[];
  facts: string[];
  scenes: Scene[];
  runtime?: string;
  seed?: { picks: Record<string, Pick>; notes: Record<string, string>; off: number[] };
  /** Rows the new round rewrote, so their rewrite asks are done. */
  revised?: string[];
}

/** A chapter's takes as the thread sends them, or null when they don't fit exactly. */
export function readScript(v: unknown): ScriptPut | null {
  if (!isObj(v) || !only(v, ["episode", "title", "beats", "takes", "facts", "scenes", "runtime", "seed", "revised"])) return null;
  if (typeof v.episode !== "string" || !ID.test(v.episode) || !isStr(v.title, 200)) return null;
  const beats = v.beats;
  if (!Array.isArray(beats) || beats.length < 1 || beats.length > 40 || !beats.every((b) => isStr(b, 160)) || new Set(beats).size !== beats.length) return null;
  if (beats.some((b) => (b as string).startsWith("scene:"))) return null;
  const takes: Take[] = [];
  if (!Array.isArray(v.takes) || v.takes.length < 1 || v.takes.length > 8) return null;
  for (const t of v.takes) {
    if (!isObj(t) || !only(t, ["n", "note", "lines"]) || !isInt(t.n, 1, 20)) return null;
    if (t.note !== undefined && !isStr(t.note, 300, true)) return null;
    if (!Array.isArray(t.lines) || t.lines.length !== beats.length || !t.lines.every((l) => isStr(l, 3_000, true))) return null;
    takes.push({ n: t.n, ...(t.note ? { note: t.note as string } : {}), lines: t.lines as string[] });
  }
  if (new Set(takes.map((t) => t.n)).size !== takes.length) return null;
  const facts = v.facts ?? [];
  if (!Array.isArray(facts) || facts.length > 60 || !facts.every((f) => isStr(f, 3_000))) return null;
  const scenes: Scene[] = [];
  const sc = v.scenes ?? [];
  if (!Array.isArray(sc) || sc.length > 40) return null;
  for (const s of sc) {
    if (!isObj(s) || !only(s, ["before", "label", "text", "options"]) || !isInt(s.before, 0, beats.length) || !isStr(s.label, 160) || !isStr(s.text, 4_000)) return null;
    if (s.options !== undefined && (!Array.isArray(s.options) || s.options.length > 6 || !s.options.every((o) => isStr(o, 4_000)))) return null;
    scenes.push({ before: s.before, label: s.label, text: s.text, ...(Array.isArray(s.options) && s.options.length ? { options: s.options as string[] } : {}) });
  }
  if (new Set(scenes.map((s) => s.label)).size !== scenes.length) return null;
  if (v.runtime !== undefined && !isStr(v.runtime, 600)) return null;
  let seed: ScriptPut["seed"];
  if (v.seed !== undefined) {
    const got = readSeed(v.seed);
    if (!got) return null;
    seed = got;
  }
  if (v.revised !== undefined && (!Array.isArray(v.revised) || v.revised.length > 80 || !v.revised.every((k) => isStr(k, KEY_MAX)))) return null;
  return {
    episode: v.episode,
    title: v.title.trim(),
    beats: beats as string[],
    takes,
    facts: facts as string[],
    scenes,
    ...(typeof v.runtime === "string" ? { runtime: v.runtime } : {}),
    ...(seed ? { seed } : {}),
    ...(Array.isArray(v.revised) ? { revised: v.revised as string[] } : {}),
  };
}

/** A new round of takes on top of what's kept: his picks, notes, locks and turned-off takes always stay. */
export function mergeScript(old: Script | undefined, put: ScriptPut, now: number): Script {
  const seed = put.seed;
  const picks: Record<string, Pick> = { ...(seed?.picks ?? {}), ...(old?.picks ?? {}) };
  const notes: Record<string, string> = { ...(seed?.notes ?? {}), ...(old?.notes ?? {}) };
  const done = new Set(put.revised ?? []);
  const revise = Object.fromEntries(Object.entries(old?.revise ?? {}).filter(([k]) => !done.has(k)));
  const takes = new Set(put.takes.map((t) => t.n));
  const off = (old?.off ?? seed?.off ?? []).filter((n) => takes.has(n));
  return {
    episode: put.episode,
    title: put.title,
    v: (old?.v ?? 0) + 1,
    at: now,
    beats: put.beats,
    takes: put.takes,
    facts: put.facts,
    scenes: put.scenes,
    ...(put.runtime ? { runtime: put.runtime } : {}),
    picks,
    locks: old?.locks ?? [],
    revise,
    notes,
    off: off.length >= takes.size ? [] : off,
  };
}

/** Whether a key names a row of this script: a beat, or a scene as "scene:<label>". */
export function isRowKey(s: Script, key: string): boolean {
  return key.startsWith("scene:") ? s.scenes.some((x) => `scene:${x.label}` === key) : s.beats.includes(key);
}

/** The words of take (or scene option) n on a row, or null when there is no such take. */
export function rowText(s: Script, key: string, n: number): string | null {
  if (key.startsWith("scene:")) {
    const sc = s.scenes.find((x) => `scene:${x.label}` === key);
    const opts = sc?.options ?? (sc ? [sc.text] : []);
    return opts[n - 1] ?? null;
  }
  const i = s.beats.indexOf(key);
  const t = s.takes.find((x) => x.n === n);
  return i < 0 || !t ? null : (t.lines[i] ?? null);
}

export interface MixLine {
  beat: string;
  /** The take picked, or null while the beat has no pick. */
  n: number | string | null;
  text: string | null;
  locked?: boolean;
  revise?: string | true;
  note?: string;
}

export interface Mix {
  picked: number;
  of: number;
  lines: MixLine[];
  scenes: { label: string; n: number | string | null; text: string | null; note?: string }[];
  /** The whole mix as plain text: what the Director reads to voice it. */
  text: string;
}

const letter = (n: number | string) => (typeof n === "number" ? String.fromCharCode(64 + n) : n);

/** The script as Nikita has picked it so far, beats in order. */
export function mixOf(s: Script): Mix {
  const lines: MixLine[] = s.beats.map((beat) => {
    const p = s.picks[beat];
    const r = s.revise[beat];
    return {
      beat,
      n: p?.n ?? null,
      text: p?.text ?? null,
      ...(s.locks.includes(beat) ? { locked: true } : {}),
      ...(r ? { revise: r.text ?? (true as const) } : {}),
      ...(s.notes[beat] ? { note: s.notes[beat] } : {}),
    };
  });
  const scenes = s.scenes.map((x) => {
    const k = `scene:${x.label}`;
    const p = s.picks[k];
    return { label: x.label, n: p?.n ?? null, text: p?.text ?? null, ...(s.notes[k] ? { note: s.notes[k] } : {}) };
  });
  const out: string[] = [`${s.title}: round ${s.v}, ${lines.filter((l) => l.n !== null).length} of ${lines.length} lines picked`];
  s.beats.forEach((beat, i) => {
    for (const sc of s.scenes.filter((x) => x.before === i)) {
      const m = scenes.find((x) => x.label === sc.label)!;
      out.push(`[Scene: ${sc.label}] ${m.n !== null ? `option ${letter(m.n)}: ${m.text}` : "(not picked)"}${m.note ? ` NOTE: ${m.note}` : ""}`);
    }
    const l = lines[i]!;
    const tag = l.n === null ? "" : typeof l.n === "number" ? `T${l.n}` : l.n;
    out.push(`${i + 1}. ${beat}${tag ? ` [${tag}${l.locked ? ", locked" : ""}]` : ""}: ${l.text ?? "(not picked)"}${l.note ? ` NOTE: ${l.note}` : ""}${l.revise ? ` REWRITE${typeof l.revise === "string" ? `: ${l.revise}` : ""}` : ""}`);
  });
  for (const sc of s.scenes.filter((x) => x.before >= s.beats.length)) {
    const m = scenes.find((x) => x.label === sc.label)!;
    out.push(`[Scene: ${sc.label}] ${m.n !== null ? `option ${letter(m.n)}: ${m.text}` : "(not picked)"}${m.note ? ` NOTE: ${m.note}` : ""}`);
  }
  return { picked: lines.filter((l) => l.n !== null).length, of: lines.length, lines, scenes, text: out.join("\n") };
}

/** What the read key sees of each script: his side and the Mix, not the takes the thread already has. */
export function scriptsForThread(w: Writers) {
  return w.scripts.map((s) => ({ episode: s.episode, title: s.title, v: s.v, at: s.at, picks: s.picks, locks: s.locks, revise: s.revise, notes: s.notes, off: s.off, mix: mixOf(s) }));
}

export async function readWriters(blob: BlobBackend): Promise<Writers> {
  const got = await readJson<Writers>(blob, WRITERS_FILE, EMPTY);
  return { ...EMPTY, ...(isObj(got) ? got : {}) };
}

const change = (blob: BlobBackend, fn: (w: Writers) => Writers | null) =>
  updateJson<Writers, Writers | null>(blob, WRITERS_FILE, EMPTY, (cur) => {
    const next = fn({ ...EMPTY, ...(isObj(cur) ? cur : {}) });
    return { next, result: next };
  });

export type Answer = { status: number; body: unknown };

/** PUT { action: "script" | "doc" }, the feed key (desk.ts has checked it). */
export async function writersPut(blob: BlobBackend, b: Record<string, unknown>, now: number): Promise<Answer> {
  if (b.action === "script") {
    const put = readScript(b.script);
    if (!put) return { status: 400, body: { error: "bad-script" } };
    let v = 0;
    let picks = 0;
    await change(blob, (w) => {
      const old = w.scripts.find((s) => s.episode === put.episode);
      const next = mergeScript(old, put, now);
      v = next.v;
      picks = Object.keys(next.picks).length;
      return { ...w, scripts: [...w.scripts.filter((s) => s.episode !== put.episode), next].slice(-SCRIPTS_MAX) };
    });
    return { status: 200, body: { ok: true, v, picks } };
  }
  if (b.action === "doc") {
    const d = b.doc;
    if (!isObj(d) || !only(d, ["id", "title", "markdown"]) || !(DOC_IDS as readonly unknown[]).includes(d.id) || !isStr(d.title, 120) || !isStr(d.markdown, DOC_MAX)) return { status: 400, body: { error: "bad-doc" } };
    const doc: WriterDoc = { id: d.id as DocId, title: d.title.trim(), markdown: d.markdown, at: now };
    await change(blob, (w) => ({ ...w, docs: [...w.docs.filter((x) => x.id !== doc.id), doc] }));
    return { status: 200, body: { ok: true, bytes: doc.markdown.length } };
  }
  return { status: 400, body: { error: "bad-request" } };
}

const SESSION_ACTIONS = ["writers", "script-pick", "script-lock", "script-revise", "script-note", "script-off"];
export const isWritersAction = (a: unknown) => typeof a === "string" && SESSION_ACTIONS.includes(a);

/** POST, a passkey session (desk.ts has checked it): the Writer's Desk reading and marking. */
export async function writersPost(blob: BlobBackend, b: Record<string, unknown>, now: number): Promise<Answer> {
  if (b.action === "writers") {
    const w = await readWriters(blob);
    return { status: 200, body: { scripts: w.scripts, docs: w.docs } };
  }
  if (typeof b.episode !== "string" || !ID.test(b.episode)) return { status: 400, body: { error: "bad-request" } };
  const ep = b.episode;
  if (b.action === "script-off") {
    const off = b.off;
    if (!Array.isArray(off) || off.length > 20 || !off.every((n) => isInt(n, 1, 20))) return { status: 400, body: { error: "bad-request" } };
    return mark(blob, ep, (s) => {
      const list = [...new Set(off as number[])].filter((n) => s.takes.some((t) => t.n === n));
      return list.length >= s.takes.length ? null : { ...s, off: list };
    });
  }
  const key = b.key;
  if (typeof key !== "string" || key.length > KEY_MAX) return { status: 400, body: { error: "bad-request" } };
  if (b.action === "script-pick") {
    const n = b.n;
    if (n !== null && !isInt(n, 1, 20)) return { status: 400, body: { error: "bad-request" } };
    return mark(blob, ep, (s) => {
      if (!isRowKey(s, key) || s.locks.includes(key)) return null;
      const picks = { ...s.picks };
      if (n === null) delete picks[key];
      else {
        const text = rowText(s, key, n);
        if (text === null) return null;
        picks[key] = { n, text, at: now };
      }
      return { ...s, picks };
    }, "locked");
  }
  if (b.action === "script-lock") {
    if (typeof b.on !== "boolean") return { status: 400, body: { error: "bad-request" } };
    const on = b.on;
    return mark(blob, ep, (s) => {
      if (!isRowKey(s, key) || (on && !s.picks[key])) return null;
      const locks = s.locks.filter((k) => k !== key);
      return { ...s, locks: on ? [...locks, key] : locks };
    });
  }
  if (b.action === "script-revise") {
    if (typeof b.on !== "boolean" || (b.text !== undefined && !isStr(b.text, 1_000, true))) return { status: 400, body: { error: "bad-request" } };
    const on = b.on;
    const text = typeof b.text === "string" && b.text.trim() ? b.text.trim() : undefined;
    return mark(blob, ep, (s) => {
      if (!isRowKey(s, key)) return null;
      const revise = { ...s.revise };
      if (on) revise[key] = { at: now, ...(text ? { text } : {}) };
      else delete revise[key];
      return { ...s, revise };
    });
  }
  if (b.action === "script-note") {
    if (!isStr(b.text, 2_000, true)) return { status: 400, body: { error: "bad-request" } };
    const text = b.text.trim();
    return mark(blob, ep, (s) => {
      if (!isRowKey(s, key)) return null;
      const notes = { ...s.notes };
      if (text) notes[key] = text;
      else delete notes[key];
      return { ...s, notes };
    });
  }
  return { status: 400, body: { error: "bad-request" } };
}

/** One change to one script; `why` names the refusal when the change is turned down. */
async function mark(blob: BlobBackend, ep: string, fn: (s: Script) => Script | null, why = "not-there"): Promise<Answer> {
  let script: Script | null = null;
  let found = false;
  await change(blob, (w) => {
    const s = w.scripts.find((x) => x.episode === ep);
    if (!s) return null;
    found = true;
    script = fn(s);
    return script ? { ...w, scripts: w.scripts.map((x) => (x.episode === ep ? script! : x)) } : null;
  });
  if (!found) return { status: 404, body: { error: "gone" } };
  if (!script) return { status: 409, body: { error: why } };
  return { status: 200, body: { ok: true, script } };
}
