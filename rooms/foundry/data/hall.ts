import { openIdeas, type Change, type Crate, type FoundryData, type Landing, type OpenPr } from "../../../apps/world/src/foundry.ts";
import type { Trail } from "../../../apps/world/src/usage.ts";
import type { HallRead, HallThread, LineStep } from "../../../api/_foundry/line.ts";
import type { Art } from "../web/hall/models.ts";
import { forgeLanes, type Stage } from "./forge.ts";
import { assignedTimes, MILESTONES, MILESTONE_WORDS, progressMap } from "./progress.ts";

/**
 * The jobs in the factory hall (#1372): every idea, build and ship as one thing on a belt with five stations. Two real
 * sources, joined: GitHub's issues, pull requests and changelog (apps/world/src/foundry.ts), and what each Claude thread
 * says it is doing with its model and usage (GET /api/foundry-line, passkey only; api/_foundry/line.ts). Signed out, the
 * belt shows GitHub's half. Nothing is made up: a job with no steps sent is built as far as GitHub's own milestones say,
 * and one with no usage read says nothing about it. No DOM here, so it is unit tested (hall.test.ts).
 */

export const STATIONS = ["Asked", "Designing", "Building", "Checking", "Live"] as const;
export type Station = 0 | 1 | 2 | 3 | 4;

const HOUR = 3_600_000, DAY = 24 * HOUR;
/**
 * Work said to be going on with no word for this long isn't being worked on, whatever its label or its last checklist
 * says: it leaves the belt, and an issue is listed as left open.
 */
export const QUIET_MS = 2 * HOUR;
/** Someone is on it now only if there was word this recently; until QUIET_MS it stands still on the belt. */
export const ON_MS = 0.75 * HOUR;
/** Work that landed on main, with nothing said since for this long, has shipped. */
export const SETTLE_MS = HOUR / 2;
/** A job asked for, or waiting for Nikita, with no word for this long leaves the belt too. */
export const LEFT_MS = 7 * DAY;
/** What the shelf holds: everything live in the last day, and at least the newest nine. */
export const SHELF = 9;

export interface Job {
  id: string;
  name: string;
  art: Art;
  color: string;
  stage: Station;
  /** Someone is on it now. */
  on: boolean;
  /** What it waits for Nikita to do, in a few words; null when it doesn't. */
  needs: string | null;
  steps: LineStep[];
  /** Where the steps came from: the thread's own list, or GitHub's milestones. */
  stepsBy: "thread" | "github" | null;
  /** 0 to 1. */
  progress: number;
  model: string | null;
  /** Usage at list price, in dollars; null when it isn't known. */
  usd: number | null;
  tokens: number | null;
  usdAt: number | null;
  /** When it reached each station; null when it skipped one or nothing says. */
  times: (number | null)[];
  issue: { number: number; url: string } | null;
  pr: OpenPr | null;
  /** The thread it is worked on in, and its address when it sends its steps. */
  thread: string;
  threadUrl: string | null;
  crate: Crate | null;
  change: Change | null;
  /** The code on main that shipped it, when no issue's label says so yet. */
  landed?: Landing;
  /** The last word on it. */
  heard: number;
  /** How many steps were done when, from the thread's own updates. */
  log: HallThread["log"];
}

/* ── what each job looks like ── */

/** The first line a job's words match decides its model; the order goes from the particular to the general. */
const LOOKS: readonly [RegExp, Art, string][] = [
  [/monkey|workout|gym|bongo/, "bell", "#f0c987"],
  [/closet|outfit|wardrobe/, "closet", "#d98fb0"],
  [/plant|garden/, "plants", "#8fd07f"],
  [/package|parcel|delivery|shelf/, "parcel", "#d8a96a"],
  [/kitchen|recipe|cook|meal|doordash|grocer/, "pot", "#e58a5c"],
  [/island|counter|projector table/, "island", "#6fb7d8"],
  [/movie|projector|cinema/, "projector", "#b48ad8"],
  [/vacuum|litter|feeder|\bpets?\b|\bcat\b/, "vacuum", "#7fc4b8"],
  [/3d ?print|printer|workshop|filament/, "printer", "#e3c98d"],
  [/token(?:omic)?s?\b|usage|budget|\bcost|spend|billing/, "coins", "#e7b95a"],
  [/quest|topside|\bmap\b/, "map", "#8fb7e8"],
  [/exchange|market|polymarket|stock|trading/, "ticker", "#8fd07f"],
  [/\bgreen\b|football|fantasy|sleeper/, "football", "#acc872"],
  [/alert|\balarm|remind|notification|ping/, "alarm", "#e8806f"],
  [/voice|\baudio|music|\bsound|elevenlabs|\bmix\b/, "microphone", "#c7a0f0"],
  [/chat|\bwords\b|\bname\b|\bsay|conversation|messages?\b|\btexts?\b|relay/, "speech", "#8fc4ff"],
  [/skippy|submind|magnificent/, "can", "#f0c987"],
  [/episode|\bch(?:apter)?s? ?\d|floor \d|video|studio|director|carousel|halcyon|film/, "clapper", "#e8a06a"],
  [/secur|complian|passkey|\bkeys?\b|backup|\block|eval/, "shield", "#7fb5e8"],
  [/thermostat|climate|controls?\b|settings/, "thermostat", "#f0c987"],
  [/boiler/, "boiler", "#e4985e"],
  [/phone|mobile|iphone/, "phone", "#9fb8ea"],
  [/home|dashboard|desk'?s? (?:first|home)|calendar|to-?dos?/, "desk", "#e8c98f"],
  [/haven|apartment|house|lights?\b|living/, "house", "#f0c987"],
  [/speed|faster|slow|light version|performance|loading/, "laptop", "#8fd0ff"],
  [/analytic|chart|graph|report/, "chart", "#8fb0ff"],
  [/spire|annex|tower|business|invoice/, "skyscraper", "#c8b0f0"],
  [/archive|rule|playbook|\bdocs?\b|lore|guide|document/, "book", "#d9b28a"],
  [/research|audit|review|watch|find/, "binoculars", "#8fb7e8"],
  [/foundry|factory|belt/, "works", "#e4985e"],
];
/** With no such word, its kind of work: gears for a build, and the shield for a fix. */
export function lookOf(words: string, fix = false): { art: Art; color: string } {
  const w = words.toLowerCase();
  for (const [re, art, color] of LOOKS) if (re.test(w)) return { art, color };
  return fix ? { art: "shield", color: "#f09a7a" } : { art: "gears", color: "#e4985e" };
}

/* ── joining the two halves ── */

const tidy = (s: string) => s.toLowerCase().replace(/…$/, "").replace(/[^a-z0-9]+/g, " ").trim();
/** Whether an issue's **Thread:** line (which the Desk cuts short) names this thread. */
export function sameThread(line: string | undefined, title: string): boolean {
  const a = tidy(line ?? ""), b = tidy(title);
  return a.length >= 8 && (a === b || (line!.endsWith("…") && b.startsWith(a)));
}
/** "Haven: the living apartment (real weather…)" → "The living apartment": the name a job goes by. */
export function nameOf(c: { title: string }): string {
  let t = c.title.replace(/^idea:\s*/i, "").replace(/\s*\([^)]*\)\s*$/, "").trim();
  t = /^[^:]{2,24}:\s+(\S.*)$/.exec(t)?.[1] ?? t;
  // A long title says its first part; the rest is in the job's own panel, through its issue.
  if (t.length > 40) t = (/^(.{12,40}?)[,;.] /.exec(t)?.[1] ?? t).trim();
  t = t.replace(/[.!]+$/, "");
  return t.charAt(0).toUpperCase() + t.slice(1);
}
/** "claude-opus-5-6" → "Opus 5.6". */
export function modelWords(id: string | null): string | null {
  if (!id) return null;
  const m = /(?:claude-)?(fable|opus|sonnet|haiku)-?(\d+)?(?:-(\d{1,2})(?!\d))?/i.exec(id);
  if (!m) return id;
  const v = m[2] ? ` ${m[2]}${m[3] ? `.${m[3]}` : ""}` : "";
  return m[1]!.charAt(0).toUpperCase() + m[1]!.slice(1).toLowerCase() + v;
}

const CHECK = /\b(?:check|test|verif|review|deploy|ship|push|publish|live|proof|qa)\w*/i;
/** A thread's current step is one of the last kind: checking it, or sending it out. */
const isChecking = (steps: readonly LineStep[]) => {
  const at = steps.findIndex((s) => s.s === "now");
  return at > 0 && at >= steps.length / 2 && CHECK.test(steps[at]!.t);
};
/** Where something under Asked came from, in a few words. */
export function askedWords(c: Pick<Crate, "asked" | "createdAt">): string {
  const who = { skippy: "You asked Skippy", desk: "You sent it from the Desk", chat: "You asked in a chat", foundry: "The Foundry's own idea", check: "From a failed check or upkeep" }[c.asked ?? "foundry"];
  return c.createdAt ? `${who}, ${new Date(c.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}` : who;
}
/** What stands at a station: what is really being worked on or checked there, and what only waits for Nikita. */
export function standing(jobs: readonly Job[], s: Station): { going: number; yours: number } {
  const here = jobs.filter((j) => j.stage === s), yours = s > 0 && s < 4 ? here.filter((j) => j.needs).length : 0;
  return { going: here.length - yours, yours };
}
/** Every step is ticked: nothing is being built any more. */
const allDone = (steps: readonly LineStep[]) => steps.length > 0 && steps.every((s) => s.s === "done");
/** The thread has nothing more to do, by its own word. */
const finished = (t: HallThread | null) => !!t && (t.state === "done" || (t.state === "working" && allDone(t.steps)));
/** A sign of work this long after the thread's last word is a new round, not the end of the old one. */
const ROUND_MS = HOUR / 6;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/**
 * A thread at work in the repo is working, whatever its last checklist says: its signs of work (scripts/foundry-beat.mjs)
 * count as word from it. A round it has sent no steps for has none; with no title known, it goes by its rooms.
 */
function heardAtWork(t: HallThread): HallThread {
  const title = t.title || (t.beat?.rooms.length ? `Work on the ${t.beat.rooms.map(cap).join(" and the ")}` : "A thread at work");
  if (!t.beat || t.beat.at <= (t.at ?? 0)) return { ...t, title };
  const over = t.at === null || t.state !== "working" || allDone(t.steps) || t.beat.at - t.at > QUIET_MS;
  if (!over) return { ...t, title, at: t.beat.at };
  return t.at !== null && t.beat.at - t.at < ROUND_MS ? { ...t, title } : { ...t, title, state: "working", steps: [], log: [], at: t.beat.at };
}
/** Its work is on main and nobody has said a thing since: it shipped, with or without a pull request or a label. */
const hasShipped = (land: Landing | undefined, t: HallThread | null, now: number): boolean =>
  !!land && t?.state !== "waiting" && (finished(t) || now - Math.max(land.at, t?.at ?? 0) > ((t?.at ?? 0) <= land.at ? SETTLE_MS : QUIET_MS));
const share = (steps: readonly LineStep[]) => (steps.length ? steps.reduce((s, x) => s + (x.s === "done" ? 1 : x.s === "now" ? 0.5 : 0), 0) / steps.length : 0);
const urlOf = (id: string) => `https://claude.ai/code/session_${id}`;

const LANE_STATION: Record<Stage, Station> = { waiting: 2, paused: 2, building: 2, stuck: 2, pr: 3, checks: 3, red: 3, green: 3, ready: 3 };

export interface Hall {
  jobs: Job[];
  /** Everything live in the last day (the shelf shows the newest nine). */
  live: number;
  /** Jobs left open that nobody is on, off the belt. */
  left: Crate[];
}

/** Everything in the hall right now. */
export function hallJobs(data: Pick<FoundryData, "crates" | "prs" | "branches" | "timings" | "landings">, changelog: readonly Change[], pending: readonly Crate[], trails: readonly Trail[] | null, read: HallRead | null, now: number): Hall {
  const threads = (read?.threads ?? []).map(heardAtWork), taken = new Set<string>();
  const threadFor = (issue: number, line: string | undefined) => {
    return threads.find((x) => x.issue === issue) ?? threads.find((x) => !x.issue && sameThread(line, x.title)) ?? null;
  };
  const usage = (t: HallThread | null) => ({ model: t?.model ?? null, usd: t?.usd ?? null, tokens: t?.tokens ?? null, usdAt: t?.usdAt ?? null, threadUrl: t ? urlOf(t.id) : null, log: t?.log ?? [] });
  const jobs: Job[] = [], left: Crate[] = [], landings = data.landings ?? [];

  /* shipped: the changelog's word, never the checklist's */
  const shipped = changelog.filter((c) => c.issue).sort((a, b) => b.at - a.at);
  const day = shipped.filter((c) => now - c.at < DAY);
  for (const c of day.length > SHELF ? day : shipped.slice(0, SHELF)) {
    const t = threadFor(c.issue!.number, c.thread);
    // A thread that shipped this and is on to its next round stands on the belt with its new steps; this keeps none of them.
    const onward = !!t && !finished(t) && (t.at ?? 0) > c.at, own = onward ? null : t;
    if (own) taken.add(own.id);
    jobs.push({
      id: `i${c.issue!.number}`, name: nameOf(c), ...lookOf(`${c.title} ${c.short}`, c.kind === "fix"), stage: 4, on: false, needs: null,
      steps: own?.steps ?? [], stepsBy: own?.steps.length ? "thread" : null, progress: 1, ...usage(t), log: own?.log ?? [],
      times: [null, null, c.openedAt ?? null, null, c.at], issue: c.issue, pr: null, thread: t?.title ?? c.thread ?? "", crate: null, change: c, heard: c.at,
    });
  }
  const isLive = new Set(jobs.map((j) => j.issue!.number));

  /* in hand, and asked for */
  const { lanes, more } = forgeLanes(data.crates, data.prs ?? []);
  const lane = new Map([...lanes, ...more].map((l) => [l.crate.number, l]));
  const milestones = progressMap([...lane.values()], trails, data.timings ?? [], data.branches ?? [], now);
  const assigned = assignedTimes(trails ?? []);
  const ideas = new Set(openIdeas([...data.crates], [...pending]).map((c) => c.number));
  for (const c of [...pending, ...data.crates.filter((x) => !pending.some((p) => p.number === x.number))]) {
    if (c.state === "shipped" || isLive.has(c.number)) continue;
    const l = lane.get(c.number), t = threadFor(c.number, c.thread), steps = t?.steps ?? [];
    if (t) taken.add(t.id);
    const land = landings.find((x) => x.issues.includes(c.number) || (!!t && x.thread === t.id));
    const heard = Math.max(c.updatedAt, t?.at ?? 0, land?.at ?? 0), said = t?.state === "working" && !finished(t) && now - (t.at ?? 0) < QUIET_MS;
    const held = c.paused || c.asking || c.state === "ready" || c.state === "stuck" || t?.state === "waiting" || !!l?.pr;
    if ((l || t) && !held) {
      if (land && hasShipped(land, t, now)) {
        jobs.push({
          id: `i${c.number}`, name: t?.steps.length ? t.title : nameOf(c), ...lookOf(`${c.title} ${c.short ?? ""} ${c.thread ?? ""}`, c.kind === "fix"), stage: 4, on: false, needs: null,
          steps: t?.steps ?? [], stepsBy: t?.steps.length ? "thread" : null, progress: 1, ...usage(t), model: t?.model ?? c.model ?? null,
          times: [null, null, assigned.get(c.number) ?? c.createdAt ?? null, null, land.at], issue: { number: c.number, url: c.url }, pr: null, thread: t?.title ?? c.thread ?? "", crate: null, change: null, landed: land, heard: land.at,
        });
        continue;
      }
      if (l && (finished(t) || now - heard > QUIET_MS)) {
        left.push(c);
        continue;
      }
    }
    if (now - heard > LEFT_MS && !ideas.has(c.number)) {
      left.push(c);
      continue;
    }
    // A thread at work on a queued issue is building it: its label is only late. One gone silent leaves it asked for.
    const late = isChecking(steps) || allDone(steps);
    const stage: Station = l ? (late ? 3 : LANE_STATION[l.stage]) : said || (t?.state === "waiting" && steps.some((s) => s.s !== "todo")) ? (late ? 3 : 2) : 0;
    const p = milestones.get(c.number);
    const github: LineStep[] = p ? MILESTONES.map((m, i) => ({ s: i < p.step ? "done" : i === p.step ? "now" : "todo", t: MILESTONE_WORDS[m].replace(/^./, (x) => x.toUpperCase()) })) : [];
    const own = steps.length > 0, words = `${c.title} ${c.short ?? ""} ${c.thread ?? ""}`;
    const needs = c.asking && c.question && !c.revising ? "Has a question for you" : ideas.has(c.number) && !c.revising && c.number > 0 ? "Waiting for your pick" : c.state === "ready" ? "Waiting for your OK" : c.state === "stuck" ? "Stuck, needs a look" : t?.state === "waiting" ? "Waiting for you" : null;
    jobs.push({
      // A thread's own title is the name Nikita knows it by, in his list of threads.
      id: `i${c.number}`, name: own ? t!.title : nameOf(c), ...lookOf(words, c.kind === "fix"), stage, needs,
      on: stage > 0 && !c.paused && t?.state !== "waiting" && t?.state !== "done" && now - heard < ON_MS && (said || c.state === "working"),
      steps: own ? steps : stage > 0 ? github : [], stepsBy: own ? "thread" : stage > 0 && github.length ? "github" : null,
      progress: own ? share(steps) : p ? (p.pct / 100) * 0.92 : stage > 0 ? 0.08 : 0, ...usage(t), model: t?.model ?? c.model ?? null,
      times: [stage === 0 || c.kind === "idea" ? (c.createdAt ?? null) : null, null, stage > 0 ? (assigned.get(c.number) ?? c.createdAt ?? null) : null, stage === 3 ? (l?.pr?.at ?? t?.at ?? null) : null, null],
      issue: c.number > 0 ? { number: c.number, url: c.url } : null, pr: l?.pr ?? null, thread: t?.title ?? c.thread ?? "", crate: c, change: null, heard,
    });
  }

  /* threads with no issue: designing while under half their steps are done, then building, then checking */
  for (const t of threads) {
    if (taken.has(t.id) || t.at === null || (!t.steps.length && !t.beat) || now - t.at > LEFT_MS) continue;
    const land = landings.find((x) => x.thread === t.id);
    if (land && hasShipped(land, t, now)) {
      // Its shipped issues already stand on the shelf; without one, what it pushed does.
      if (now - land.at < DAY && !jobs.some((j) => j.stage === 4 && (j.thread === t.title || (t.issue !== null && j.issue?.number === t.issue))))
        jobs.push({
          id: `t${t.id}`, name: t.title, ...lookOf(t.title), stage: 4, on: false, needs: null, steps: t.steps, stepsBy: "thread", progress: 1, ...usage(t),
          times: [null, t.started, null, null, land.at], issue: null, pr: null, thread: t.title, crate: null, change: null, landed: land, heard: land.at,
        });
      continue;
    }
    // Silence isn't work: a thread that stopped sending its steps isn't building anything any more.
    if (finished(t) || (t.state === "working" && now - Math.max(t.at, land?.at ?? 0) > QUIET_MS)) continue;
    const half = (done: number, of: number) => of > 0 && done >= of / 2;
    const stage: Station = !t.steps.length ? 2 : isChecking(t.steps) || allDone(t.steps) ? 3 : half(t.steps.filter((s) => s.s === "done").length, t.steps.length) ? 2 : 1;
    const built = stage > 1 ? (t.log.find(([, done, of]) => half(done, of))?.[0] ?? t.at) : null;
    jobs.push({
      id: `t${t.id}`, name: t.title, ...lookOf(t.title), stage, on: t.state === "working" && now - Math.max(t.at, land?.at ?? 0) < ON_MS, needs: t.state === "waiting" ? "Waiting for you" : null,
      steps: t.steps, stepsBy: t.steps.length ? "thread" : null, progress: t.steps.length ? share(t.steps) : 0.08, ...usage(t), times: [null, t.started, built, stage === 3 ? t.at : null, null], issue: null, pr: null, thread: t.title, crate: null, change: null, heard: t.at,
    });
  }
  return { jobs, live: jobs.filter((j) => j.stage === 4 && now - j.heard < DAY).length, left };
}

/* ── the last day, played again ── */

/** Where a job stood at a minute, or null when nobody had asked for it yet. */
export function stationAt(j: Job, t: number): Station | null {
  let s: Station | null = null;
  j.times.forEach((x, i) => {
    if (x !== null && x <= t) s = i as Station;
  });
  return s;
}
/** How far along it was: its own steps where it sent them, else straight between its first and last word. */
export function progressAt(j: Job, t: number, now: number): number {
  const s = stationAt(j, t);
  if (s === 4) return 1;
  if (s === null || s === 0) return 0;
  const from = j.times[1] ?? j.times[2] ?? j.times[3] ?? t, end = j.times[4] ?? now, top = j.times[4] ? 1 : j.progress;
  let kept: number | null = null;
  for (const [at, done, of] of j.log) if (at <= t && of) kept = done / of;
  return kept ?? top * Math.min(1, Math.max(0.04, (t - from) / Math.max(1, end - from)));
}
/** The hall as it stood at a minute in the past. */
export function replay(jobs: readonly Job[], t: number, now: number): Job[] {
  return jobs.flatMap((j) => {
    const stage = stationAt(j, t);
    return stage === null ? [] : [{ ...j, stage, progress: progressAt(j, t, now), on: stage > 0 && stage < 4, needs: null }];
  });
}

/** The jobs in the order the belt runs, for stepping through them: designing first, live last, asked after. */
export function inOrder(jobs: readonly Job[]): Job[] {
  const rank = (j: Job) => (j.stage === 0 ? 5 : j.stage);
  return [...jobs].sort((a, b) => rank(a) - rank(b) || orderAt(a) - orderAt(b));
}
/** When a job reached the station it is at: newest stands nearest the front. */
export const orderAt = (j: Job): number => j.times[j.stage] ?? j.times.reduce<number>((m, x) => Math.max(m, x ?? 0), 0);

export const usd = (v: number): string => (v < 10 ? `$${v.toFixed(2)}` : `$${Math.round(v).toLocaleString("en-US")}`);
export const tokenWords = (n: number): string => (n >= 1e9 ? `${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n));
