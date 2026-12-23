import { create } from "zustand";
import { callIsLive } from "./liveCall.ts";
import type { AskedCard, AskedRoom } from "./asked.ts";
import type { Pending } from "./handoff.ts";
import { texting } from "./rooms.ts";
import { isMoment, type MomentKind } from "./moments.ts";
import { readShow, readStress, type Show } from "./show.ts";
import { announceWrote, readWrote } from "./wrote.ts";
import { screenJSON } from "@ceo/engine/web/screenFacts.ts";

/**
 * Skippy's chat, browser side (#224; the function is api/skippy.ts). The conversation lives only in this tab's
 * memory: the last few turns go with each message so Skippy can follow along. The function keeps each question and
 * answer, without the history, under the room Skippy files it in (#273), for that room's "Asked Skippy" panel
 * (asked.ts), readable only in a Desk session.
 * What he suggests comes back as buttons from a closed set, checked again here (`readActions`), and nothing runs until
 * Nikita taps one: ideas and answers then go through the Desk's own buttons (IdeaCard.tsx), pages open in place.
 */

export type Page = "today" | "relay" | "foundry" | "boiler" | "archive" | "security" | "compliance" | "spire" | "exchange" | "green" | "workshop" | "studio" | "systems" | "chronicle";
export type Room = "foundry" | "spire" | "exchange" | "green" | "relay" | "archive" | "breakroom" | "boiler" | "workshop" | "studio";

export type SkippyAction =
  | { kind: "idea"; label: string; text: string }
  | { kind: "open"; label: string; page: Page }
  | { kind: "lattice"; label: string; room?: Room }
  | { kind: "answer"; label: string; issue: number; text: string }
  /** A text for Blasto to write (#536): the chat shows its card, which starts drafting at once; only a tap sends. */
  | { kind: "text"; label: string; who: string; text: string };

/** How a tapped button went: sending, done, held back by the privacy check, signed out, or failed. */
export type ActionState = "busy" | "done" | "held" | "signed-out" | "failed";

export interface Turn {
  id: number;
  who: "nikita" | "skippy";
  text: string;
  actions?: SkippyAction[];
  /** Each action's state, by index, once tapped. */
  done?: Record<number, ActionState>;
  /** A line from the Desk itself (signed out, held back, too fast), not from Skippy. */
  note?: boolean;
  /** A hand-off still out (#341): the bubble says "Checking with the <submind>…" until the answer replaces it. */
  pending?: Pending;
  /** The submind (or "skippy") whose answer this is, once it came back in place of the pending bubble. */
  from?: string;
  /** The submind that said this line on a call, by room; Skippy's own lines carry nothing. */
  voice?: string;
  /** The answer's card: the numbers side by side, the verdict, what decided it, the sources. */
  card?: AskedCard;
  /** What Skippy shows beside the short line he says (2026-12-23): a list, options, a chart. */
  show?: Show;
  /** The phrases of his line to light up. */
  stress?: string[];
  /** The little animation that goes with it (Moment.tsx), played once as it lands. */
  moment?: MomentKind;
  /** The kept turn a voice call handed to the Kernel (#479), so it is waited on once and its answer can be told to the call. */
  handed?: string;
  /** A text card (#536): its key in the compose store (texts/compose.ts). */
  compose?: string;
  /** What the agent read for this answer (#646): its "looked at" chips. */
  looked?: string[];
  /** What it changed (#646): its "did" chips. */
  did?: string[];
  /** Calls waiting for Nikita's Yes tap (#646), each with how the tap went. */
  confirm?: Confirm[];
  /** The Desk library pages the answer came from (#1153): "from: <title>", linked to the doc on GitHub. */
  sources?: DocSource[];
}

/** A page of the Desk's library an answer used (#1153): its section title and the doc's path in the repo. */
export interface DocSource {
  title: string;
  path: string;
}

/** Only the repo's public docs get a link (the same rule as api/_skippy/desk.ts, checked again here). */
const DOC_PATH = /^(?:(?:docs|lore)\/[A-Za-z0-9._-]+\.md|README\.md|CLAUDE\.md|rooms\/[a-z0-9-]+\/room\.ts|packages\/simulator\/src\/[A-Za-z0-9._-]+\.ts)$/;

/** The doc on GitHub, main branch. */
export const docUrl = (path: string) => `https://github.com/nikitapage10/C.E.O./blob/main/${path}`;

/** The sources the server named, checked again: a title and a public doc path, at most two. */
export function readSources(raw: unknown): DocSource[] {
  const out: DocSource[] = [];
  for (const s of Array.isArray(raw) ? raw : []) {
    const o = s as { title?: unknown; path?: unknown } | null;
    const title = clip(o?.title, 100);
    if (title && typeof o?.path === "string" && DOC_PATH.test(o.path) && !out.some((x) => x.path === o.path && x.title === title)) out.push({ title, path: o.path });
  }
  return out.slice(0, 2);
}

/** A tool call waiting for the tap (#646, POST /api/skippy-act): its id, the Yes button's words and exactly what happens. */
export interface Confirm {
  id: string;
  label: string;
  summary: string;
  /** Set once tapped: running, done (with its chip or its answer), declined, or failed (with why). */
  state?: "busy" | "done" | "declined" | "failed";
  result?: string;
}

/** Skippy's month against his cap (#646), as the chat's answer carries it. */
export interface Spend {
  usd: number;
  cap: number;
  warn: number;
}

/** What Nikita may send at once, and how many turns go with it: the function's own caps (api/_skippy/prompt.ts). */
export const MESSAGE_MAX = 600;
export const HISTORY_TURNS = 8;
/** Turns kept on screen. */
export const KEEP_TURNS = 40;

export const PAGES: Record<Page, string> = {
  today: "/senate",
  relay: "/relay",
  foundry: "/foundry",
  boiler: "/boiler",
  archive: "/archive",
  security: "/boiler/security",
  compliance: "/boiler/compliance",
  spire: "/spire",
  exchange: "/exchange",
  green: "/green",
  workshop: "/workshop",
  studio: "/studio",
  // The rooms' old names (#225), in case a reply still uses them.
  systems: "/boiler/map",
  chronicle: "/archive",
};
const ROOMS: readonly Room[] = ["foundry", "spire", "exchange", "green", "relay", "archive", "breakroom", "boiler", "workshop", "studio"];

const clip = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** The function's actions, checked again: only the closed set, with a label, at most three. */
export function readActions(raw: unknown): SkippyAction[] {
  const out: SkippyAction[] = [];
  for (const a of Array.isArray(raw) ? raw : []) {
    if (!a || typeof a !== "object") continue;
    const r = a as Record<string, unknown>;
    const label = clip(r.label, 40);
    if (!label) continue;
    if (r.kind === "idea" && clip(r.text, 600)) out.push({ kind: "idea", label, text: clip(r.text, 600) });
    else if (r.kind === "answer" && typeof r.issue === "number" && Number.isInteger(r.issue) && r.issue > 0 && clip(r.text, 600)) out.push({ kind: "answer", label, issue: r.issue, text: clip(r.text, 600) });
    else if (r.kind === "open" && typeof r.page === "string" && Object.hasOwn(PAGES, r.page)) out.push({ kind: "open", label, page: r.page as Page });
    else if (r.kind === "lattice") out.push({ kind: "lattice", label, ...(typeof r.room === "string" && (ROOMS as readonly string[]).includes(r.room) && { room: r.room as Room }) });
    else if (r.kind === "text" && clip(r.who, 80) && clip(r.text, 300) && !out.some((x) => x.kind === "text")) out.push({ kind: "text", label, who: clip(r.who, 80), text: clip(r.text, 300) });
    if (out.length === 3) break;
  }
  return out;
}

/** The agent's chips (#646), checked again: plain short lines, at most `max`. */
export function readChips(raw: unknown, max: number): string[] {
  return (Array.isArray(raw) ? raw : []).map((c) => clip(c, 60)).filter(Boolean).slice(0, max);
}

/** The Yes buttons (#646), checked again: a 20-hex id, a label and a summary, at most three. */
export function readConfirms(raw: unknown): Confirm[] {
  const out: Confirm[] = [];
  for (const c of Array.isArray(raw) ? raw : []) {
    const r = (c && typeof c === "object" ? c : {}) as Record<string, unknown>;
    const label = clip(r.label, 40);
    const summary = clip(r.summary, 300);
    if (typeof r.id === "string" && /^[0-9a-f]{20}$/.test(r.id) && label && summary) out.push({ id: r.id, label, summary });
    if (out.length === 3) break;
  }
  return out;
}

/** Skippy's month (#646), checked again; null when it isn't there or doesn't add up. */
export function readSpend(raw: unknown): Spend | null {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
  const usd = n(r.usd);
  const cap = n(r.cap);
  const warn = n(r.warn);
  return usd !== null && cap !== null && warn !== null ? { usd, cap, warn } : null;
}

/** Nikita's tap on a waiting call (#646): Yes runs it once, No drops it. */
export async function tapConfirm(id: string, yes: boolean, doFetch: typeof fetch = fetch): Promise<{ ok: boolean; text: string; did?: string }> {
  try {
    const res = await doFetch("/api/skippy-act", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirm: id, yes }), credentials: "same-origin" });
    const body = (await res.json().catch(() => ({}))) as { ok?: unknown; text?: unknown; did?: unknown; wrote?: unknown };
    if (res.status === 401) return { ok: false, text: ASK_ERROR["signed-out"] };
    // The page showing what the tap changed reads itself again (#698).
    if (res.ok && body.ok === true) announceWrote(readWrote(body));
    return { ok: res.ok && body.ok === true, text: clip(body.text, 300) || (res.ok ? "Done." : "That didn't work."), ...(typeof body.did === "string" && { did: clip(body.did, 60) }) };
  } catch {
    return { ok: false, text: "That didn't work." };
  }
}

/** Where an "open" or "lattice" button goes. */
export function actionPath(a: SkippyAction): string | null {
  if (a.kind === "open") return PAGES[a.page];
  if (a.kind === "lattice") return a.room ? `/lattice?room=${a.room}` : "/lattice";
  return null;
}

/** The turns that go with a message: Skippy's and Nikita's own words only, never the Desk's notes or a pending bubble, the last few. */
export function historyFor(turns: Turn[]): { who: Turn["who"]; text: string }[] {
  return turns
    .filter((t) => !t.note && !t.pending && !(t.compose && !t.text))
    .slice(-HISTORY_TURNS)
    .map((t) => ({ who: t.who, text: t.text.slice(0, MESSAGE_MAX) }));
}

/** A reply as the browser's voice reads it: the attitude stays, the symbols go. */
export function speakable(text: string): string {
  return text
    .replace(/#(\d+)/g, "number $1")
    .replace(/[*_`~<>[\]{}|]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export type Asked =
  | { ok: true; reply: string; actions: SkippyAction[]; capped: boolean; room?: string; needs?: string; turn?: string; looked: string[]; did: string[]; sources: DocSource[]; confirm: Confirm[]; show?: Show; stress?: string[]; moment?: MomentKind; spend?: Spend }
  | { ok: false; error: "signed-out" | "held" | "slow" | "off" | "failed"; message: string };

/** What the Desk says for each way a message can fail. */
export const ASK_ERROR: Record<Exclude<Asked, { ok: true }>["error"], string> = {
  "signed-out": "Sign in on the Desk to talk to Skippy.",
  held: "Held back, nothing was sent: that looks like it has something private in it. Say it another way.",
  slow: "Skippy needs a breather. Try again in a minute.",
  off: "Skippy's chat isn't set up on this site yet.",
  failed: "Skippy didn't answer. Try again.",
};

/**
 * One message to the function, with what Nikita is looking at (#1027, `screen`: the page's metadata, about 2 KB at
 * most). When Skippy asks to look at the screen (`needScreen`), the page is captured here with no prompt, kept
 * privately (/api/foundry-shot) and the same words go again with the shot's id; a capture that fails goes again with
 * `look: false`, on the metadata alone.
 */
export async function askSkippy(message: string, history: { who: Turn["who"]; text: string }[], doFetch: typeof fetch = fetch, page = "", look: { shot?: string; none?: true } = {}): Promise<Asked> {
  try {
    const screen = screenJSON();
    const res = await doFetch("/api/skippy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: message.slice(0, MESSAGE_MAX), history, ...(page && { page }), ...(screen && { screen }), ...(look.shot && { shot: look.shot }), ...(look.none && { look: false }) }),
      credentials: "same-origin",
    });
    const body = (await res.json().catch(() => ({}))) as { reply?: unknown; actions?: unknown; capped?: unknown; held?: unknown; wait?: unknown; room?: unknown; needs?: unknown; turn?: unknown; looked?: unknown; did?: unknown; sources?: unknown; wrote?: unknown; confirm?: unknown; spend?: unknown; show?: unknown; stress?: unknown; moment?: unknown; needScreen?: unknown };
    if (res.ok && body.needScreen === true && !look.shot && !look.none) {
      const shot = await import("@ceo/engine/web/screenshot.ts").then((m) => m.lookAtScreen(doFetch)).catch(() => null);
      return askSkippy(message, history, doFetch, page, shot ? { shot } : { none: true });
    }
    if (res.status === 401) return { ok: false, error: "signed-out", message: ASK_ERROR["signed-out"] };
    if (res.status === 422) {
      const kinds = Array.isArray(body.held) ? body.held.filter((k): k is string => typeof k === "string" && k.length < 60) : [];
      return { ok: false, error: "held", message: kinds.length ? `Held back, nothing was sent: that looks like it has ${kinds.join(" and ")} in it. Say it another way.` : ASK_ERROR.held };
    }
    if (res.status === 429) {
      const s = Number(body.wait);
      return { ok: false, error: "slow", message: Number.isFinite(s) && s > 0 ? `Skippy needs a breather. Try again in ${s < 90 ? `${Math.ceil(s)} s` : `${Math.ceil(s / 60)} min`}.` : ASK_ERROR.slow };
    }
    if (res.status === 503) return { ok: false, error: "off", message: ASK_ERROR.off };
    const reply = clip(body.reply, 700);
    if (!res.ok || !reply) return { ok: false, error: "failed", message: ASK_ERROR.failed };
    // What Skippy's tools changed (#698): the page showing it reads itself again.
    announceWrote(readWrote(body));
    const handed = typeof body.turn === "string" && /^[0-9a-f]{16}$/.test(body.turn) && typeof body.needs === "string" && /^[a-z]{2,12}$/.test(body.needs) && typeof body.room === "string";
    const spend = readSpend(body.spend);
    const show = readShow(body.show);
    const stress = readStress(body.stress, reply);
    return {
      ok: true,
      reply,
      actions: readActions(body.actions),
      capped: body.capped === true,
      looked: readChips(body.looked, 6),
      did: readChips(body.did, 4),
      sources: readSources(body.sources),
      confirm: readConfirms(body.confirm),
      ...(show && { show }),
      ...(stress.length && { stress }),
      ...(isMoment(body.moment) && { moment: body.moment }),
      ...(spend && { spend }),
      ...(handed && { room: body.room as string, needs: body.needs as string, turn: body.turn as string }),
    };
  } catch {
    return { ok: false, error: "failed", message: ASK_ERROR.failed };
  }
}

/* ── The conversation, shared by the avatar, the compact box on Today and the dialogue ── */

/** The rooms whose submind can chime in on an answer; the Kernel and "none" are Skippy himself. */
const CHIME_ROOMS: ReadonlySet<string> = new Set(["green", "exchange", "boiler", "foundry", "relay", "haven", "studio"]);
const VOICE_KEY = "ceo.skippy.voice";

function readVoice(): boolean {
  try {
    return localStorage.getItem(VOICE_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * The round trip's own code (#341, roundtrip.ts: the page's data for the quick take, and waiting on a hand-off) loads
 * on its own, when the chat is first opened or its box focused, so the Desk's first load carries none of it.
 */
type RoundTrip = typeof import("./roundtrip.ts");
let roundTrip: Promise<RoundTrip> | null = null;
export const loadRoundTrip = (): Promise<RoundTrip> => (roundTrip ??= import("./roundtrip.ts"));

interface SkippyStore {
  turns: Turn[];
  busy: boolean;
  open: boolean;
  /** A hand-off's answer came back while the chat was closed: the avatar shows a ping until it opens. */
  unread: boolean;
  /** Read replies aloud with the browser's own voice (remembered in this browser only). */
  voice: boolean;
  /** Skippy's month against his cap (#646), from the last answer; null until one comes. */
  spend: Spend | null;
  /** Taps Yes or No on a waiting call in a turn (#646). */
  tap: (turn: number, id: string, yes: boolean, doFetch?: typeof fetch) => Promise<void>;
  setOpen: (open: boolean) => void;
  setVoice: (on: boolean) => void;
  /** Sends a message, never refused while another is out (#952): queued and answered in order; resolves with its reply turn, or null when it failed (a note says why). */
  send: (text: string, doFetch?: typeof fetch) => Promise<Turn | null>;
  /** Adds a line said on a voice call (#434), or a note from the Desk about it, to the conversation. */
  say: (who: Turn["who"], text: string, note?: boolean, voice?: string) => void;
  /**
   * Waits on a hand-off a voice call made (#479: Skippy's hand_to_kernel), like a typed one: a pending bubble the round
   * trip's timer settles with the answer. Resolves with the bubble's id, or null when it was already waiting or failed.
   */
  wait: (turn: string, room: AskedRoom, needs: string, doFetch?: typeof fetch) => Promise<number | null>;
  /** Marks a tapped button's state on its turn. */
  mark: (turn: number, index: number, state: ActionState) => void;
  /** Puts a text card (#536) in the conversation, by its key in the compose store. */
  addCard: (key: string) => void;
  clear: () => void;
}

let nextId = 1;

/** One queued message (#952): its turn's id, the words, and who waits on its reply. */
interface Queued {
  id: number;
  message: string;
  doFetch?: typeof fetch;
  resolve: (turn: Turn | null) => void;
}

export const useSkippy = create<SkippyStore>((set, get) => {
  /** Messages sent while an earlier one is still out, answered one at a time in the order they were sent (#952). */
  const queued: Queued[] = [];
  let draining = false;

  /** Answers one queued message: the history is what came before it, and its reply goes in right after it. */
  const answerOne = async (q: Queued): Promise<Turn | null> => {
    const turns = get().turns;
    const at = turns.findIndex((t) => t.id === q.id);
    const history = historyFor(at < 0 ? turns : turns.slice(0, at));
    const rt = await loadRoundTrip().catch(() => null);
    const got = await askSkippy(q.message, history, q.doFetch, (await rt?.pageNow()) ?? "");
    // A text to draft (#536): its card starts at once (drafting can't send anything) and sits under the reply. Texting is the Relay's, plugged in by the Desk (rooms.ts).
    const asked = got.ok ? got.actions.find((a) => a.kind === "text") : undefined;
    const compose = asked?.kind === "text" ? await texting()?.start(asked.who, asked.text).catch(() => undefined) : undefined;
    const turn: Turn = got.ok
      ? {
          id: nextId++,
          who: "skippy",
          text: got.reply,
          // A submind chimed in (2026-12-23): the room the answer is about names whose manner it is in; Skippy's own carry nothing.
          ...(CHIME_ROOMS.has(got.room ?? "") && !got.needs && { voice: got.room }),
          actions: got.actions.filter((a) => a.kind !== "text"),
          ...(compose && { compose }),
          ...(got.show && { show: got.show }),
          ...(got.stress && { stress: got.stress }),
          ...(got.moment && { moment: got.moment }),
          ...(got.looked.length && { looked: got.looked }),
          ...(got.did.length && { did: got.did }),
          ...(got.sources.length && { sources: got.sources }),
          ...(got.confirm.length && { confirm: got.confirm }),
        }
      : { id: nextId++, who: "skippy", text: got.message, note: true };
    // A hand-off (#341): Skippy's quick take stays, and a pending bubble waits for the room's answer under it.
    const waits = rt && got.ok && got.turn && got.needs && (rt.WAIT_ROOMS as readonly string[]).includes(got.room ?? "");
    const pending: Turn | null = rt && waits ? { id: nextId++, who: "skippy", text: rt.pendingText(got.needs!, got.turn), pending: { turn: got.turn!, room: got.room as AskedRoom, needs: got.needs!, since: Date.now() } } : null;
    set((s) => ({ turns: placeReply(s.turns, [turn, ...(pending ? [pending] : [])], queued[0]?.id).slice(-KEEP_TURNS), ...(got.ok && got.spend && { spend: got.spend }) }));
    if (got.ok && get().voice) speak(got.reply);
    if (rt && pending) rt.watchHandoffs(q.doFetch);
    return got.ok ? turn : null;
  };

  const drain = async () => {
    if (draining) return;
    draining = true;
    try {
      for (let q = queued.shift(); q; q = queued.shift()) q.resolve(await answerOne(q).catch(() => null));
    } finally {
      draining = false;
      set({ busy: false });
    }
  };

  return {
    turns: [],
    busy: false,
    open: false,
    unread: false,
    voice: readVoice(),
    spend: null,
    setOpen: (open) => {
      if (open) void loadRoundTrip().catch(() => null);
      set(open ? { open, unread: false } : { open });
    },
    setVoice: (voice) => {
      try {
        localStorage.setItem(VOICE_KEY, voice ? "1" : "0");
      } catch {
        /* no storage: the toggle lasts this visit */
      }
      if (!voice) stopSpeaking();
      set({ voice });
    },
    send: (text, doFetch) => {
      const message = text.trim().slice(0, MESSAGE_MAX);
      if (!message) return Promise.resolve(null);
      // Never locked (#952, Nikita 02:22Z): his words show at once and queue; each is answered in turn, in order.
      const id = nextId++;
      set((s) => ({ busy: true, turns: [...s.turns, { id, who: "nikita" as const, text: message }].slice(-KEEP_TURNS) }));
      return new Promise<Turn | null>((resolve) => {
        queued.push({ id, message, doFetch, resolve });
        void drain();
      });
    },
    say: (who, text, note = false, voice) => {
      const words = clip(text, 700);
      if (words) set((s) => ({ turns: [...s.turns, { id: nextId++, who, text: words, ...(note && { note: true }), ...(voice && { voice }) }].slice(-KEEP_TURNS) }));
    },
    wait: async (turn, room, needs, doFetch) => {
      if (!/^[0-9a-f]{16}$/.test(turn) || get().turns.some((t) => t.pending?.turn === turn || t.handed === turn)) return null;
      const rt = await loadRoundTrip().catch(() => null);
      if (!rt || get().turns.some((t) => t.pending?.turn === turn || t.handed === turn)) return null;
      const id = nextId++;
      set((s) => ({ turns: [...s.turns, { id, who: "skippy" as const, text: rt.pendingText(needs, turn), handed: turn, pending: { turn, room, needs, since: Date.now() } }].slice(-KEEP_TURNS) }));
      rt.watchHandoffs(doFetch);
      return id;
    },
    mark: (id, index, state) => set((s) => ({ turns: s.turns.map((t) => (t.id === id ? { ...t, done: { ...t.done, [index]: state } } : t)) })),
    tap: async (turnId, id, yes, doFetch) => {
      const patch = (c: Partial<Confirm>) => set((s) => ({ turns: s.turns.map((t) => (t.id === turnId ? { ...t, confirm: t.confirm?.map((x) => (x.id === id ? { ...x, ...c } : x)) } : t)) }));
      const cur = get().turns.find((t) => t.id === turnId)?.confirm?.find((x) => x.id === id);
      if (!cur || cur.state) return;
      patch({ state: "busy" });
      const got = await tapConfirm(id, yes, doFetch);
      patch(got.ok ? { state: yes ? "done" : "declined", result: got.did ?? got.text } : { state: "failed", result: got.text });
    },
    addCard: (key) => set((s) => ({ turns: [...s.turns, { id: nextId++, who: "skippy" as const, text: "", compose: key }].slice(-KEEP_TURNS) })),
    clear: () => {
      stopSpeaking();
      set({ turns: [], unread: false });
    },
  };
});

/**
 * A reply's place in the conversation (#952): right before the next message still queued (so each answer sits under
 * its own question), or at the end when none is.
 */
export function placeReply(turns: Turn[], reply: Turn[], nextQueued?: number): Turn[] {
  const at = nextQueued === undefined ? -1 : turns.findIndex((t) => t.id === nextQueued);
  return at < 0 ? [...turns, ...reply] : [...turns.slice(0, at), ...reply, ...turns.slice(at)];
}

/* ── Spoken replies: the browser's own speech synthesis, nothing sent anywhere ── */

export const canSpeak = (): boolean => typeof window !== "undefined" && "speechSynthesis" in window && typeof SpeechSynthesisUtterance === "function";

export function speak(text: string): void {
  // Never on a live Talk call (#521): the mic hears this robotic voice, it lands in Nikita's own turn, and the agent
  // then says it again. During a call the answer goes only through the ElevenLabs session (talk.ts, followHandoffs).
  if (callIsLive()) return;
  if (!canSpeak()) return;
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(speakable(text));
    u.rate = 1.05;
    u.pitch = 0.9;
    window.speechSynthesis.speak(u);
  } catch {
    /* no voice here: the reply is on screen anyway */
  }
}

export function stopSpeaking(): void {
  if (!canSpeak()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    /* nothing to stop */
  }
}
