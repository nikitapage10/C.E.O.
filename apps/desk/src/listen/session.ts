/**
 * The Listen page's run (/listen, 2026-12-23): what the iPhone's Action Button opens, already listening. Nikita: "it
 * shouldn't be the call feature. It should just be like kind of opens up and listening."
 *
 * Turn by turn: it listens, a pause sends the words to Skippy's one mind (POST /api/skippy-room as "listen"), the answer
 * shows and plays in his voice, and it listens again for the follow-up. A quiet stretch stops it; a tap starts it again.
 * It never listens while Skippy talks, so he can't hear himself. The conversation is the one every surface shares, kept
 * on the server; the page holds only the lines on screen.
 *
 * Answers are spoken unless he turned the voice off, which this browser remembers. The browser may refuse what no tap
 * asked for: the microphone (then one tap on the button starts it) or the sound (./player.ts gets round that; where it
 * can't, the answer shows, and one tap plays it and unlocks the rest).
 */

import { create } from "zustand";
import { hush, play, unlock, wake } from "./player.ts";
import { listen, waitLine, type Heard, type Listener } from "../roomvoice/roomVoice.ts";

export type ListenPhase = "idle" | "listening" | "thinking" | "speaking";

/** This much quiet after the last words sends them. */
export const QUIET_MS = 1_400;
/** With nothing said at all: the first listen waits longer than the ones after an answer. */
export const FIRST_EMPTY_MS = 12_000;
export const NEXT_EMPTY_MS = 8_000;
/** The waiting line shows only when the answer takes longer than this. */
export const WAIT_LINE_MS = 1_500;
/** The longest words sent (api/_skippy/roomroute.ts LISTEN_TEXT_MAX). */
export const TEXT_MAX = 600;
const LINES_KEEP = 40;
const HISTORY = 6;

export interface Line {
  id: number;
  who: "nikita" | "skippy";
  text: string;
  /** The room whose submind said it; Skippy himself carries none. */
  voice?: string;
  failed?: boolean;
}

export interface ListenStore {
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
}

const VOICE_KEY = "skippy.listen.voice";
const savedVoice = (): boolean => {
  try {
    return localStorage.getItem(VOICE_KEY) !== "off";
  } catch {
    return true;
  }
};

export const useListen = create<ListenStore>(() => ({ voice: savedVoice(), phase: "idle", lines: [], heard: "", waiting: null, note: "", soundTap: false, signedOut: false }));
const patch = (p: Partial<ListenStore>) => useListen.setState(p);

/** What the page runs on: the browser's own, or fakes in the tests. */
export interface ListenDeps {
  listen: (onWords: (words: string) => void, onOver: () => void) => Listener;
  fetch: typeof fetch;
  /** Plays an answer (base64 MP3); resolves when it ends, rejects when the browser holds it back. */
  play: (audio: string) => Promise<void>;
  /** Inside a tap: lets later answers play without one. */
  unlock: () => void;
  /** Without a tap: gets the sound ready while the answer is on its way. */
  wake: () => Promise<void>;
  hush: () => void;
}

export const browserDeps: ListenDeps = { listen, fetch: (input, init) => fetch(input, init), play, unlock, wake, hush };

let deps: ListenDeps = browserDeps;
export const setDeps = (d: ListenDeps) => void (deps = d);

let listener: Listener | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
/** Which turn is current: a tap, a new turn or leaving the page makes whatever was on its way stale. */
let turn = 0;
let lineId = 1;
let held: string | null = null;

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
  patch({ phase: "idle", heard: "", waiting: null, note });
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
  patch({ phase: "listening" });
  const end = () => turn === n && void finish(tapped);
  listener = deps.listen((words) => {
    if (turn !== n) return;
    patch({ heard: words });
    clear();
    timer = setTimeout(end, QUIET_MS);
  }, end);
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
  const got: Heard = await l.finish();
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
  if (text) add({ who: "nikita", text });
  patch({ heard: "" });
  const { voice: aloud } = useListen.getState();
  if (aloud) void deps.wake().catch(() => undefined);
  timer = setTimeout(() => turn === n && patch({ waiting: waitLine(text) }), WAIT_LINE_MS);
  let say = "That didn't go through. Try again.";
  let ok = false;
  let voice: string | undefined;
  let sound: string | undefined;
  try {
    const res = await deps.fetch(`/api/skippy-room${text ? "" : "?room=listen"}`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "clip" in got ? got.clip.type || "audio/webm" : "application/json" },
      body: "clip" in got ? got.clip : JSON.stringify({ room: "listen", text, history, ...(!aloud && { mute: true }) }),
    });
    const body = (await res.json().catch(() => ({}))) as { say?: unknown; voice?: unknown; audio?: unknown };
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
    if (typeof body.audio === "string" && /^[A-Za-z0-9+/=]{100,}$/.test(body.audio)) sound = body.audio;
  } catch {
    /* the line above says it */
  }
  if (turn !== n) return;
  clear();
  add({ who: "skippy", text: say, ...(voice && { voice }), ...(!ok && { failed: true }) });
  patch({ waiting: null });
  if (sound && useListen.getState().voice) {
    patch({ phase: "speaking" });
    try {
      await deps.play(sound);
    } catch {
      if (turn !== n) return;
      held = sound;
      patch({ soundTap: true });
    }
    if (turn !== n) return;
  }
  // Straight on to the follow-up.
  start({ empty: NEXT_EMPTY_MS });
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
  patch({ lines: [], soundTap: false, signedOut: false, note: "" });
}
