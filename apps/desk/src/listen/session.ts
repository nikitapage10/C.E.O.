/**
 * The Listen page's run (/listen, 2026-12-23): what the iPhone's Action Button opens, already listening. Nikita: "it
 * shouldn't be the call feature. It should just be like kind of opens up and listening."
 *
 * Turn by turn: it listens, a pause sends the words to Skippy's one mind (POST /api/skippy-room as "listen"), the answer
 * shows and plays in his voice, and it listens again for the follow-up. A quiet stretch stops it; a tap starts it again.
 * While Skippy talks it keeps an ear open so Nikita can talk over him ("I should be able to interrupt him as he's
 * speaking. It should be conversational"): words that aren't Skippy's own coming back from the speaker cut the answer
 * and become the next ask. It is always on (he asked for no switch). The conversation is the one every surface shares, kept
 * on the server; the page holds only the lines on screen.
 *
 * Answers are spoken unless he turned the voice off, which this browser remembers. The browser may refuse what no tap
 * asked for: the microphone (then one tap on the button starts it) or the sound (./player.ts gets round that; where it
 * can't, the answer shows, and one tap plays it and unlocks the rest).
 */

import { create } from "zustand";
import { isMoment, type MomentKind } from "../skippy/moments.ts";
import { readShow, readStress, type Show } from "../skippy/show.ts";
import { hush, play, unlock, wake } from "./player.ts";
import { tidySaid } from "../tidySaid.ts";
import { listen, micSupported, waitLine, type Heard, type Listener } from "../roomvoice/roomVoice.ts";

export type ListenPhase = "idle" | "listening" | "thinking" | "speaking";

/** This much quiet after the last words sends them: room to breathe mid-sentence (Nikita: "give me a little bit of time"). */
export const QUIET_MS = 2_200;
/** When the words stop mid-thought ("and", "because", "um"), he is still thinking: wait this long instead. */
export const THINKING_MS = 4_000;
/** The longest an answer may take to come back before the turn is given up and it listens again. */
export const ANSWER_MAX_MS = 60_000;
/** The longest an answer may play: past it something stuck, and it listens again. */
export const SPEAK_MAX_MS = 120_000;
/** With nothing said at all: the first listen waits longer than the ones after an answer. */
export const FIRST_EMPTY_MS = 12_000;
export const NEXT_EMPTY_MS = 8_000;
/** The waiting line shows only when the answer takes longer than this. */
export const WAIT_LINE_MS = 1_500;
/** The longest words sent (api/_skippy/roomroute.ts LISTEN_TEXT_MAX). */
export const TEXT_MAX = 1_500;
const LINES_KEEP = 40;
const HISTORY = 6;

export interface Line {
  id: number;
  who: "nikita" | "skippy";
  text: string;
  /** The room whose submind said it; Skippy himself carries none. */
  voice?: string;
  failed?: boolean;
  /** The answer's card (api/_skippy/show.ts): a list, options, states or a note, shown under the line. */
  show?: Show;
  /** The phrases of the line to light up, and the little animation it calls for. */
  stress?: string[];
  moment?: MomentKind;
}

/** Something Skippy is still digging out after he answered, or that just came back (api/_skippy/agent/errand.ts). */
export interface Dig {
  id: string;
  /** out: being looked for. late: still out past three minutes. back: found. empty: never found. */
  state: "out" | "late" | "back" | "empty";
  what: string;
  since: number;
  line?: string;
  link?: string;
}
/** How often the page asks while something is out. */
export const DIG_EVERY_MS = 5_000;

export interface ListenStore {
  /** What is being dug out in the background, and what came back lately. */
  digs: Dig[];
  phase: ListenPhase;
  lines: Line[];
  /** The words as they come. */
  heard: string;
  waiting: string | null;
  /** Why it isn't listening, when there is a reason worth saying. */
  note: string;
  /** The browser held the sound back: one tap plays the answer and unlocks the ones after. */
  soundTap: boolean;
  /** Answers out loud: on unless he turned it off. */
  voice: boolean;
  /** The server says nobody is signed in on this browser. */
  signedOut: boolean;
  /** The microphone is really open. Until it is, the page says it is getting ready, not that it is listening. */
  ready: boolean;
}

const VOICE_KEY = "skippy.listen.voice";
const savedVoice = (): boolean => {
  try {
    return localStorage.getItem(VOICE_KEY) !== "off";
  } catch {
    return true;
  }
};

/** An iPhone or iPad: it turns the sound down whenever the microphone is open, so an answer there is played louder. */
const quietPhone = (): boolean => {
  try {
    return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  } catch {
    return false;
  }
};
/** A microphone that never says it opened is taken as open after this long, so the page can't sit getting ready. */
export const READY_MAX_MS = 4_000;

export const useListen = create<ListenStore>(() => ({ digs: [], ready: false, voice: savedVoice(), phase: "idle", lines: [], heard: "", waiting: null, note: "", soundTap: false, signedOut: false }));
const patch = (p: Partial<ListenStore>) => useListen.setState(p);

/** What the page runs on: the browser's own, or fakes in the tests. */
export interface ListenDeps {
  listen: (onWords: (words: string) => void, onOver: () => void, onReady?: () => void) => Listener;
  fetch: typeof fetch;
  /** Plays an answer (base64 MP3), louder when asked; resolves when it ends, rejects when the browser holds it back. */
  play: (audio: string, loud?: boolean) => Promise<void>;
  /** Inside a tap: lets later answers play without one. */
  unlock: () => void;
  /** Without a tap: gets the sound ready while the answer is on its way. */
  wake: () => Promise<void>;
  hush: () => void;
  /** An ear kept open while an answer plays, where the browser gives words as they come; absent or null where it can't. */
  overhear?: ((onWords: (words: string) => void, onOver: () => void) => Listener) | null;
}

const wordsIn = (t: string): string[] => t.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? [];
/** Words that cut in on their own, however few. */
const HALT = /^(?:hey |ok(?:ay)? |no |skippy |wait |hold on |stop )*(?:stop|wait|hold on|skippy|shut up|quiet|enough|never ?mind|actually)\b/i;
/**
 * Whether what the microphone caught over an answer is Nikita cutting in, not the answer coming back from the speaker:
 * a word that halts, or at least two words Skippy isn't saying.
 */
export function cutsIn(heard: string, saying: string): boolean {
  const said = wordsIn(heard);
  if (!said.length) return false;
  const own = new Set(wordsIn(saying));
  const fresh = said.filter((w) => !own.has(w));
  if (HALT.test(heard.trim()) && said.length <= 4 && fresh.length) return true;
  return fresh.length >= 2 && fresh.length / said.length >= 0.4;
}

const TRAILING = /(?:^|\s)(?:and|but|so|or|because|cause|if|when|then|that|which|like|um+|uh+|er+|the|a|an|to|of|with|for|my|is|was|in|on|at|from|about|maybe|also|plus|well)[,.…]*$/i;
/** How long a pause sends these words: longer when they trail off mid-thought. */
export const quietFor = (words: string): number => (TRAILING.test(words.trim()) ? THINKING_MS : QUIET_MS);
const within = <T,>(p: Promise<T>, ms: number): Promise<T | "late"> => Promise.race([p, new Promise<"late">((r) => setTimeout(() => r("late"), ms))]);

const hasWords = (): boolean => typeof window !== "undefined" && ("SpeechRecognition" in window || "webkitSpeechRecognition" in window) && micSupported();
export const browserDeps: ListenDeps = { listen, fetch: (input, init) => fetch(input, init), play, unlock, wake, hush, overhear: (w, o) => listen(w, o) };

let deps: ListenDeps = browserDeps;
export const setDeps = (d: ListenDeps) => void (deps = d);

let listener: Listener | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
/** Which turn is current: a tap, a new turn or leaving the page makes whatever was on its way stale. */
let turn = 0;
let lineId = 1;
let held: string | null = null;
let readying: ReturnType<typeof setTimeout> | null = null;

const clear = () => {
  if (timer) clearTimeout(timer);
  timer = null;
};
const add = (line: Omit<Line, "id">) => useListen.setState((s) => ({ lines: [...s.lines, { id: lineId++, ...line }].slice(-LINES_KEEP) }));

/** Stop everything: the page went to the background, or he tapped to stop. */
export function stop(note = ""): void {
  turn++;
  clear();
  listener?.cancel();
  listener = null;
  deps.hush();
  if (readying) clearTimeout(readying);
  readying = null;
  patch({ phase: "idle", heard: "", waiting: null, note, ready: false });
}

/** Start a listen. `tapped` is a real tap, which also unlocks the sound. */
export function start({ tapped = false, empty = FIRST_EMPTY_MS } = {}): void {
  if (useListen.getState().signedOut) return;
  stop();
  if (tapped) {
    held = null;
    deps.unlock();
    patch({ soundTap: false });
  }
  const n = turn;
  patch({ phase: "listening", ready: false });
  const end = () => turn === n && void finish(tapped);
  const open = () => turn === n && !useListen.getState().ready && patch({ ready: true });
  readying = setTimeout(open, READY_MAX_MS);
  let warmed = false;
  try {
    listener = deps.listen((words) => {
      if (turn !== n) return;
      patch({ heard: words, ready: true });
      clear();
      timer = setTimeout(end, quietFor(words));
      // His first words: wake the server and the sound now, so the answer has less to wait for once he stops.
      if (warmed) return;
      warmed = true;
      void deps.fetch("/api/desk-auth", { credentials: "same-origin" }).catch(() => undefined);
      if (useListen.getState().voice) void deps.wake().catch(() => undefined);
    }, end, open);
  } catch {
    return patch({ phase: "idle", note: "Tap to talk." });
  }
  timer = setTimeout(end, empty);
}

/** The words are in (a pause, a tap, or the browser ended the listen itself). */
export async function finish(tapped = true): Promise<void> {
  const l = listener;
  if (!l) return;
  listener = null;
  clear();
  const n = ++turn;
  patch({ phase: "thinking" });
  // The browser's listen can go quiet without ever saying it ended: the words on screen are then the words.
  const heard = useListen.getState().heard.trim();
  const fin = await within(l.finish().catch((): Heard => ({ none: true })), 3_000);
  if (fin === "late") l.cancel();
  const got: Heard = fin === "late" ? (heard ? { text: heard } : { none: true }) : fin;
  if (turn !== n) return;
  // Refused with no tap behind it: the browser only wants one, so ask for that rather than call it broken.
  if ("error" in got) return patch({ phase: "idle", heard: "", note: tapped ? `${got.error} Allow it for this site in Safari's settings, then tap again.` : "Tap to talk." });
  if ("none" in got) return patch({ phase: "idle", heard: "", note: "" });
  if ("text" in got && isGoodbye(got.text)) return patch({ phase: "idle", heard: "", note: "" });
  await ask(got, n);
}

/** Words that end it rather than ask something. */
export const isGoodbye = (text: string) => /^(?:ok(?:ay)?,? |thanks,? |thank you,? |no,? )*(?:stop(?: listening)?|never ?mind|that'?s (?:all|it)|good ?bye|bye)[,.! ]*(?:skippy)?[.!]*$/i.test(text.trim());

async function ask(got: { text: string } | { clip: Blob }, n: number): Promise<void> {
  const text = "text" in got ? got.text.slice(0, TEXT_MAX) : "";
  const history = useListen.getState().lines.filter((l) => !l.failed).slice(-HISTORY).map(({ who, text: t }) => ({ who, text: t }));
  // His line is shown cleaned up (no ums, repeats or false starts); Skippy still gets the words as heard.
  const saidId = text ? lineId : undefined;
  if (text) add({ who: "nikita", text: tidySaid(text, true) || text });
  patch({ heard: "" });
  const { voice: aloud } = useListen.getState();
  timer = setTimeout(() => turn === n && patch({ waiting: waitLine(text) }), WAIT_LINE_MS);
  let say = "That didn't go through. Try again.";
  let ok = false;
  let voice: string | undefined;
  let sound: string | undefined;
  let show: Show | undefined;
  let stress: string[] = [];
  let moment: MomentKind | undefined;
  const gone = typeof AbortController === "undefined" ? null : new AbortController();
  const late = setTimeout(() => gone?.abort(), ANSWER_MAX_MS);
  try {
    const res = await deps.fetch(`/api/skippy-room${text ? "" : "?room=listen"}`, {
      method: "POST",
      ...(gone && { signal: gone.signal }),
      credentials: "same-origin",
      headers: { "Content-Type": "clip" in got ? got.clip.type || "audio/webm" : "application/json" },
      body: "clip" in got ? got.clip : JSON.stringify({ room: "listen", text, history, ...(!aloud && { mute: true }) }),
    });
    const body = (await res.json().catch(() => ({}))) as { say?: unknown; voice?: unknown; audio?: unknown; show?: unknown; stress?: unknown; moment?: unknown; heard?: unknown };
    if (turn !== n) return;
    if (res.status === 401) {
      clear();
      return patch({ phase: "idle", waiting: null, signedOut: true });
    }
    if (typeof body.say === "string" && body.say.trim()) {
      say = body.say.trim();
      ok = res.ok;
    }
    if (typeof body.voice === "string") voice = body.voice;
    if (res.ok) {
      show = readShow(body.show);
      stress = readStress(body.stress, say);
      if (isMoment(body.moment)) moment = body.moment;
      // His words set right by Skippy, who knows the names: they take the place of the line as it was heard.
      if (typeof body.heard === "string" && body.heard.trim() && saidId !== undefined) {
        const clean = body.heard.trim().slice(0, TEXT_MAX + 300);
        useListen.setState((s) => ({ lines: s.lines.map((x) => (x.id === saidId ? { ...x, text: clean } : x)) }));
      }
    }
    if (typeof body.audio === "string" && /^[A-Za-z0-9+/=]{100,}$/.test(body.audio)) sound = body.audio;
  } catch {
    /* the line above says it */
  } finally {
    clearTimeout(late);
  }
  if (turn !== n) return;
  clear();
  add({ who: "skippy", text: say, ...(voice && { voice }), ...(show && { show }), ...(stress.length && { stress }), ...(moment && { moment }), ...(!ok && { failed: true }) });
  patch({ waiting: null });
  if (sound && useListen.getState().voice) {
    patch({ phase: "speaking" });
    // With the ear open an iPhone plays everything quieter (WebKit bug 236219, still open), so the answer is turned up
    // to make up for it. Nikita: "I can talk over him, but just don't suppress the volume."
    const loud = overhear(say, n) && quietPhone();
    try {
      // A sound that never says it ended must not hold the page: past the longest answer, it is let go.
      if ((await within(deps.play(sound, loud), SPEAK_MAX_MS)) === "late") deps.hush();
    } catch {
      if (turn !== n) return;
      held = sound;
      patch({ soundTap: true });
    }
    if (turn !== n) return;
  }
  // Anything he set off digging shows now, and is asked after until it lands.
  if (ok) void checkDigs();
  // Straight on to the follow-up.
  start({ empty: NEXT_EMPTY_MS });
}

/**
 * The ear kept open while turn `n`'s answer plays. When Nikita talks over it the answer stops and this same listen
 * carries on as his next ask, so the words that cut in aren't lost.
 */
function overhear(saying: string, n: number): boolean {
  if (!deps.overhear || (deps === browserDeps && !hasWords())) return false;
  let cut = false;
  let mine = 0;
  const end = () => cut && turn === mine && void finish(false);
  try {
    listener = deps.overhear((words) => {
      if (cut) {
        if (turn !== mine) return;
        patch({ heard: words });
        clear();
        timer = setTimeout(end, quietFor(words));
        return;
      }
      if (turn !== n || !cutsIn(words, saying)) return;
      cut = true;
      mine = ++turn;
      deps.hush();
      clear();
      patch({ phase: "listening", heard: words, waiting: null, ready: true });
      timer = setTimeout(end, quietFor(words));
    }, end);
    return true;
  } catch {
    listener = null;
    return false;
  }
}

const DIG_STATES: readonly string[] = ["out", "late", "back", "empty"];
/** The server's list, read with care: anything that isn't the shape is dropped. */
export function readDigs(v: unknown): Dig[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((d): Dig[] => {
    const o = (d ?? {}) as Record<string, unknown>;
    if (typeof o.id !== "string" || typeof o.state !== "string" || !DIG_STATES.includes(o.state) || typeof o.what !== "string" || typeof o.since !== "number") return [];
    return [{ id: o.id, state: o.state as Dig["state"], what: o.what.slice(0, 80), since: o.since, ...(typeof o.line === "string" && { line: o.line.slice(0, 400) }), ...(typeof o.link === "string" && /^https:\/\//.test(o.link) && { link: o.link }) }];
  }).slice(-6);
}

let digTimer: ReturnType<typeof setTimeout> | null = null;
/** The ones already said on this page. */
const digSaid = new Set<string>();

/** Asks what is out and what came back; keeps asking while something is out, and says each return once as it lands. */
export async function checkDigs(): Promise<void> {
  if (digTimer) clearTimeout(digTimer);
  digTimer = null;
  let digs: Dig[];
  try {
    const res = await deps.fetch("/api/skippy-room", { credentials: "same-origin" });
    if (!res.ok) return;
    digs = readDigs(((await res.json().catch(() => ({}))) as { errands?: unknown }).errands);
  } catch {
    return;
  }
  const was = useListen.getState().digs;
  patch({ digs });
  for (const d of digs) {
    if ((d.state !== "back" && d.state !== "empty") || !d.line || digSaid.has(d.id)) continue;
    digSaid.add(d.id);
    // Only what this page watched go out is said aloud: one that was already back when the page opened just shows.
    if (was.some((w) => w.id === d.id && (w.state === "out" || w.state === "late"))) void landed(d.line);
  }
  if (digs.some((d) => d.state === "out" || d.state === "late")) digTimer = setTimeout(() => void checkDigs(), DIG_EVERY_MS);
}

/** What came back, as Skippy's own line, spoken when he isn't in the middle of something. */
async function landed(line: string): Promise<void> {
  add({ who: "skippy", text: line });
  const { phase, heard, voice } = useListen.getState();
  if (!voice || !(phase === "idle" || (phase === "listening" && !heard))) return;
  const resume = phase === "listening";
  stop();
  const n = turn;
  patch({ phase: "speaking" });
  try {
    const res = await deps.fetch("/api/skippy-room", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ room: "listen", speak: line }) });
    const body = (await res.json().catch(() => ({}))) as { audio?: unknown };
    if (turn !== n) return;
    if (typeof body.audio === "string" && /^[A-Za-z0-9+/=]{100,}$/.test(body.audio) && (await within(deps.play(body.audio, quietPhone()), SPEAK_MAX_MS)) === "late") deps.hush();
  } catch {
    /* the line is on the page either way */
  }
  if (turn !== n) return;
  if (resume) start({ empty: NEXT_EMPTY_MS });
  else patch({ phase: "idle" });
}

/** The big button: talk, send what's been said, or cut in on the answer. */
export function press(): void {
  const { phase, heard } = useListen.getState();
  if (phase === "listening") return heard ? void finish(true) : stop();
  if (phase === "thinking") return stop();
  start({ tapped: true });
}

/** The held-back answer, played from a tap; then it listens again. */
export async function hear(): Promise<void> {
  const sound = held;
  held = null;
  stop();
  patch({ soundTap: false });
  if (!sound) return;
  const n = turn;
  patch({ phase: "speaking" });
  await deps.play(sound).catch(() => undefined);
  if (turn === n) start({ empty: NEXT_EMPTY_MS });
}

/** The voice switch: off hushes what he is saying and sends the next asks for words only. */
export function setVoice(on: boolean): void {
  try {
    localStorage.setItem(VOICE_KEY, on ? "on" : "off");
  } catch {
    /* it holds for this visit */
  }
  patch({ voice: on, ...(!on && { soundTap: false }) });
  if (on) return deps.unlock();
  held = null;
  deps.hush();
}

export function signedIn(): void {
  patch({ signedOut: false, note: "" });
  start({ tapped: false });
}

/** For the tests: everything back to a fresh page. */
export function reset(): void {
  stop();
  held = null;
  if (digTimer) clearTimeout(digTimer);
  digTimer = null;
  digSaid.clear();
  patch({ lines: [], digs: [], soundTap: false, signedOut: false, note: "" });
}
