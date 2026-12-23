/**
 * The workout two phones share (#1379): its steps, where it is, and what a tap does to it. Pure, so the server decides
 * and the tests can check it. The phones run the same `seek` (apps/world/public/train/room.js) from the last position
 * the server wrote down, so the counts stay together without anyone sending a clock.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

/** One set, as the page needs it to draw it. No weights, no notes, nothing about the people. */
export interface TrainStep {
  id: string;
  len: number;
  rest: number;
  timed: boolean;
  reps: number;
  hi: number;
  txt: string;
  round: number;
  rounds: number;
  block: string;
  bi: number;
  solo: boolean;
  side: string;
  flip: 1 | -1;
  /** The warm-up's machine ("on a bike"); empty for a set. */
  warm: string;
}

export interface TrainPos {
  i: number;
  /** Seconds into the set, at the set's own pace. */
  t: number;
  rest: number;
  restOf: number;
  /** The countdown before the first move. */
  lead: number;
  /** A joke is on: everything else waits this long. */
  hold: number;
  pace: number;
  paused: boolean;
  done: boolean;
}

export type JokeId = "salute" | "crank" | "kiss";
/** The last joke: who does what, the line, and a number so a phone plays it once. */
export interface TrainJoke {
  n: number;
  bongo: JokeId | null;
  bonga: JokeId | null;
  say: string;
}

export const LASTS: Record<JokeId, number> = { salute: 1.9, crank: 3.5, kiss: 3.1 };
export const STEPS_MAX = 160;

const num = (v: unknown, min: number, max: number): number | null => (typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : null);
/** Plain words only: letters, digits and light punctuation, so nothing in a step can be markup. */
const words = (v: unknown, max: number): string | null => (typeof v === "string" && v.length <= max && /^[\p{L}\p{N} ,.'’–-]*$/u.test(v) ? v : null);

/** The steps a Desk session sent, checked one by one; null when any isn't one. */
export function readSteps(v: unknown): TrainStep[] | null {
  if (!Array.isArray(v) || v.length === 0 || v.length > STEPS_MAX) return null;
  const out: TrainStep[] = [];
  for (const raw of v) {
    if (!raw || typeof raw !== "object") return null;
    const s = raw as Record<string, unknown>;
    const id = typeof s.id === "string" && /^[a-z0-9-]{2,40}$/.test(s.id) ? s.id : null;
    const len = num(s.len, 1, 1200);
    const rest = num(s.rest, 0, 600);
    const reps = num(s.reps, 0, 200);
    const hi = num(s.hi, 0, 200);
    const round = num(s.round, 1, 40);
    const rounds = num(s.rounds, 1, 40);
    const bi = num(s.bi, -1, 40);
    const [txt, block, side, warm] = [words(s.txt, 60), words(s.block, 60), words(s.side, 20), words(s.warm, 40)];
    if (id === null || len === null || rest === null || reps === null || hi === null || round === null || rounds === null || bi === null || txt === null || block === null || side === null || warm === null) return null;
    out.push({ id, len, rest, timed: s.timed === true, reps, hi, txt, round, rounds, block, bi, solo: s.solo === true, side, flip: s.flip === -1 ? -1 : 1, warm });
  }
  return out;
}

export const readName = (v: unknown): string | null => {
  const s = words(v, 40)?.trim();
  return s ? s : null;
};

export const START: TrainPos = { i: 0, t: 0, rest: 0, restOf: 0, lead: 6, hold: 0, pace: 1, paused: false, done: false };

/** Where the workout is, `sec` seconds after `p` was written down. */
export function seek(steps: readonly Pick<TrainStep, "len" | "rest">[], p: TrainPos, sec: number): TrainPos {
  const q = { ...p };
  let d = Math.max(0, sec);
  if (q.paused || q.done) return q;
  for (const k of ["hold", "lead"] as const) {
    const a = Math.min(q[k], d);
    q[k] -= a;
    d -= a;
    if (q[k] > 0) return q;
  }
  while (d > 0 || (q.rest <= 0 && q.t >= steps[q.i]!.len)) {
    if (q.rest > 0) {
      const a = Math.min(q.rest, d);
      q.rest -= a;
      d -= a;
      if (q.rest > 0) return q;
    }
    const left = (steps[q.i]!.len - q.t) / q.pace;
    if (d < left) {
      q.t += d * q.pace;
      return q;
    }
    d -= Math.max(0, left);
    if (q.i + 1 >= steps.length) {
      q.t = steps[q.i]!.len;
      q.done = true;
      return q;
    }
    q.rest = q.restOf = steps[q.i]!.rest;
    q.i += 1;
    q.t = 0;
  }
  return q;
}

export type TrainTap = "pause" | "resume" | "slow" | "rest" | "skip" | "finger" | "behave" | "rude";
export const TAPS: readonly TrainTap[] = ["pause", "resume", "slow", "rest", "skip", "finger", "behave", "rude"];
/** What a guest may do to the shared workout. The pace and the end stay with the one who started it. */
export const GUEST_TAPS: readonly TrainTap[] = ["pause", "resume", "rest", "skip", "finger"];

export interface TrainRun {
  steps: TrainStep[];
  /** The position at `at` (ms). */
  pos: TrainPos;
  at: number;
  joke: TrainJoke;
  /** False once Nikita told them to behave. */
  rude: boolean;
  /** Counts that decide when a joke is due. */
  skips: number;
  lazy: number;
  lazyAt: number;
}

const SKIPPED = ["Fine. Skipped.", "Skipped. Noted.", "Sure. Skip it."];
/** Paused this long, coming back gets a remark. */
const LONG_BREAK_S = 45;

/**
 * One tap, on the workout as it is at `now`. Returns the next run, or null when the tap changes nothing. `who` did it;
 * `rnd` is 0 to 1.
 */
export function tap(run: TrainRun, what: TrainTap, who: "bongo" | "bonga", now: number, rnd: number): TrainRun | null {
  const pos = seek(run.steps, run.pos, (now - run.at) / 1000);
  if (pos.done) return null;
  const next: TrainRun = { ...run, pos, at: now };
  const joke = (say: string) => {
    if (!run.rude) return;
    const n = run.joke.n + 1;
    next.joke = { n, bongo: n % 2 ? "salute" : "crank", bonga: n % 3 === 0 ? "salute" : "kiss", say };
    pos.hold = Math.max(LASTS[next.joke.bongo!], LASTS[next.joke.bonga!]);
  };
  if (what === "pause") {
    if (pos.paused) return null;
    pos.paused = true;
    return next;
  }
  if (what === "resume") {
    if (!pos.paused) return null;
    pos.paused = false;
    if (now - run.at > LONG_BREAK_S * 1000 && pos.hold <= 0 && pos.lead <= 0) joke("Oh, you’re back.");
    return next;
  }
  if (what === "behave" || what === "rude") {
    next.rude = what === "rude";
    if (!next.rude) pos.hold = 0;
    return next;
  }
  // While a joke runs, the workout waits for it.
  if (pos.hold > 0) return null;
  if (what === "finger") {
    // For the other one's phone: it plays over the workout, which doesn't stop for it.
    if (!run.rude) return null;
    next.joke = { n: run.joke.n + 1, bongo: null, bonga: null, say: "", [who]: who === "bonga" ? (rnd < 0.65 ? "kiss" : "salute") : rnd < 0.5 ? "salute" : "crank" };
    return next;
  }
  if (what === "slow") {
    pos.pace = Math.max(0.55, Math.round((pos.pace - 0.15) * 100) / 100);
    return next;
  }
  if (what === "rest") {
    if (pos.lead > 0) return null;
    if (pos.rest > 0) {
      pos.rest = Math.min(600, pos.rest + 20);
      pos.restOf = pos.rest;
      next.lazy = run.lazyAt === pos.i ? run.lazy + 1 : 1;
      next.lazyAt = pos.i;
      if (next.lazy === 2) joke("Take your time.");
    } else {
      pos.rest = pos.restOf = 20;
      pos.t = 0;
    }
    return next;
  }
  // skip: the countdown, the rest, or the set
  if (pos.lead > 0) pos.lead = 0;
  else if (pos.rest > 0) pos.rest = 0;
  else {
    const s = run.steps[pos.i]!;
    if (pos.i + 1 >= run.steps.length) pos.done = true;
    else {
      // Past its middle, the set is finished, not skipped.
      const finished = pos.t >= s.len * 0.5;
      pos.i += 1;
      pos.t = 0;
      pos.rest = pos.restOf = s.rest;
      if (finished) return next;
      next.skips = run.skips + 1;
      if (next.skips === 1 || rnd < 0.5) joke(SKIPPED[(next.skips - 1) % SKIPPED.length]!);
    }
  }
  return next;
}
