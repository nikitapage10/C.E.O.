import type { Approval, Carousel, Episode as KeptEpisode, Idea, Note, NoteState, Outgoing, Social, Stage, StageState, Status, Version, YoutubePost } from "../../../api/_studio/desk.ts";
import type { Step } from "../web/line.ts";

/**
 * The Studio desk's data on the page (#1227): what GET /api/studio-desk answers a passkey session, the four stages an
 * episode goes through (Nikita's stage gates, 2026-11-25), and the one thing the room mic needs to know, which episode
 * and stage is on screen, so a note said with Space held lands on it. Pure but for the two fetches.
 */

/** An episode on the page: the Director's own record, plus its place on the posting schedule when it has one. */
export interface Episode extends KeptEpisode {
  out?: Outgoing;
  /** Known only from the schedule: the Director has no record of it yet, so there is nothing to retitle or approve. */
  bare?: true;
}

export type { Carousel, Idea, Note, NoteState, Outgoing, Social, Stage, StageState, Status, Version, YoutubePost };

export interface DeskView {
  ideas: Idea[];
  episodes: Episode[];
  notes: Note[];
  approvals: Approval[];
  /** Each episode's trip to YouTube (#1261); absent from an older server. */
  youtube?: YoutubePost[];
  /** Image carousels between chapters (#1265); absent from an older server. */
  carousels?: Carousel[];
  /** What's going out and when, soonest first; absent from an older server. */
  schedule?: Outgoing[];
  social: Social | null;
}

export type DeskLoad = { state: "ready"; view: DeskView } | { state: "out" } | { state: "down" };

/** The four gates, in order: what each is and what Nikita does there. */
export const STAGE_LINE: readonly { id: Stage; t: string; s: string; you: string }[] = [
  { id: "pitch", t: "Pitch and script", s: "The lesson, how it ties to the end of the world, and the script Skippy reads.", you: "Read it, then approve or ask for changes." },
  { id: "mix", t: "Voice and mix", s: "Skippy's read, the music under it and the effects, mixed so the voice always wins. Scrub the waveform.", you: "Listen, then approve or ask for changes." },
  { id: "render", t: "Render", s: "The tall 9:16 cut with captions burned in. Drag along the thumbnails to find a moment.", you: "Watch it while the Director runs its own review, then approve." },
  { id: "post", t: "Post", s: "The cover, the caption and the draft for Instagram and TikTok. Publish sends it a minute out.", you: "Tap Publish when it's ready." },
];

export const STATUS_TEXT: Record<Status, string> = {
  waiting: "Waiting",
  working: "In the works",
  ready: "Ready for you",
  changes: "Changes asked",
  approved: "Approved",
  done: "Done",
};

const DONE: readonly Status[] = ["approved", "done"];
export const isDone = (s?: StageState) => !!s && DONE.includes(s.status);

/** A stage's status in words. The schedule speaks for the last two: an approved cut isn't still waiting on him. */
export function statusText(ep: Episode, id: Stage): string {
  const status = ep.stages[id]?.status ?? "waiting";
  if (id === "render" && status === "ready" && (ep.out?.state === "approved" || ep.out?.state === "sent")) return "Approved";
  if (id === "post" && status === "waiting" && ep.out && ep.out.state !== "problem") return OUT_TEXT[ep.out.state === "sent" ? "sent" : "open"];
  return STATUS_TEXT[status];
}

/** The stage an episode is on: the first one not approved yet (the last when all are). */
export function stageOn(ep: Episode): number {
  // The newest work first: the furthest stage that's in the works or waiting on him, so an episode whose mix was never
  // approved but already has a render opens on the render, not on the mix's still picture (Nikita, 2026-11-25).
  for (let i = STAGE_LINE.length - 1; i >= 0; i--) {
    const st = ep.stages[STAGE_LINE[i]!.id]?.status;
    if (st === "ready" || st === "working" || st === "changes") return i;
  }
  const i = STAGE_LINE.findIndex((s) => !isDone(ep.stages[s.id]));
  return i < 0 ? STAGE_LINE.length - 1 : i;
}

/** The stage a phone opens a cut on: the one there is something to watch at (the render, else the mix), else `stageOn`. */
export function watchOn(ep: Episode): number {
  for (const id of ["render", "mix"] as const) if (versionsOf(ep.stages[id]).length) return STAGE_LINE.findIndex((s) => s.id === id);
  return stageOn(ep);
}

/** Whether it's an ad rather than an episode (`ad-…`, `f2-ad1`): ads sit in their own folder on the desk (Nikita, 2026-11-26). */
export const isAd = (ep: Episode) => /^(ad-|f\d+-ad\d)/.test(ep.id) || /^ad\b/i.test(ep.title);

/** Whether it's an experiment (an `x-` id): a test cut, kept in its own folder with no episode number (Nikita, 2026-11-28). */
export const isExperiment = (ep: Episode) => ep.id.startsWith("x-");

/** Whether it was set aside: it keeps its record, in the folder with the ads, and is never what the desk opens on. */
export const isShelved = (ep: Episode) => ep.id.startsWith("shelved-");

/** Whether it's a real episode: not an ad, an experiment or a shelved one. */
export const isEpisode = (ep: Episode) => !isAd(ep) && !isExperiment(ep) && !isShelved(ep);

/** The chapter's number. The first twenty are kept as 101 to 120, to sort apart from the one-minute chapters after them. */
export const chapterNo = (ep: Episode) => (ep.n > 100 && ep.id === `ep${ep.n - 100}` ? ep.n - 100 : ep.n);

/** How the desk names it: "Ch 7", "Ad", or an experiment's set. */
export const epLabel = (ep: Episode) => (isExperiment(ep) ? (ep.group ?? "Experiment") : isAd(ep) ? "Ad" : isShelved(ep) ? "Shelved" : `Ch ${chapterNo(ep)}`);

/** Experiments by set, sets in the order they first appear. */
export function experimentGroups(episodes: readonly Episode[]): { group: string; items: Episode[] }[] {
  const out: { group: string; items: Episode[] }[] = [];
  for (const e of episodes.filter(isExperiment)) {
    const g = e.group ?? "Experiments";
    const hit = out.find((x) => x.group === g);
    if (hit) hit.items.push(e);
    else out.push({ group: g, items: [e] });
  }
  return out;
}

/** Whether the episode is out: its post stage approved or done, or its slot sent. */
export const isPosted = (ep: Episode) => isDone(ep.stages.post) || ep.out?.state === "sent";

/** The next chapter on the schedule that hasn't gone out. */
export function nextOut(episodes: readonly Episode[]): Episode | undefined {
  return episodes.filter((e) => isEpisode(e) && !isPosted(e) && e.out && e.out.state !== "problem").sort((a, b) => a.out!.at.localeCompare(b.out!.at))[0];
}

/** The episode the desk opens on: the next one going out, else the newest one still on the line, else the newest. */
export function openOn(episodes: readonly Episode[]): number {
  if (episodes.length === 0) return -1;
  const next = nextOut(episodes);
  if (next) return episodes.indexOf(next);
  const last = (fits: (e: Episode) => boolean) => episodes.reduce((best, e, i) => (fits(e) && (best < 0 || chapterNo(e) >= chapterNo(episodes[best]!)) ? i : best), -1);
  // An episode first; the ads only when no episode is still on the line.
  for (const fits of [(e: Episode) => !isPosted(e) && isEpisode(e), (e: Episode) => !isPosted(e) && isAd(e), isEpisode, (e: Episode) => !isExperiment(e)]) {
    const i = last(fits);
    if (i >= 0) return i;
  }
  return episodes.length - 1;
}

/**
 * The desk with its schedule laid over it: every chapter and ad that has a slot is an episode on the page, its cut and
 * cover ready to watch, whether or not the Director's thread has saved it here yet. The saved record wins where there is one.
 */
export function withSchedule(view: DeskView): DeskView {
  // The number comes from the schedule, never from the id: two chapters swapped places after they were named.
  const posts = (view.schedule ?? []).filter((o) => o.video);
  if (!posts.length) return view;
  const left = new Map(posts.map((o) => [o.id, o]));
  const post = (o: Outgoing): StageState => ({ status: o.state === "sent" ? "done" : "waiting", captions: [o.caption], ...(o.cover ? { cover: o.cover } : {}) });
  const kept = (view.episodes as Episode[]).map((e) => {
    const o = left.get(e.id);
    if (!o) return e;
    left.delete(e.id);
    return { ...e, out: o, stages: { ...e.stages, ...(e.stages.render ? {} : { render: { status: "ready" as const, media: o.video! } }), post: e.stages.post ?? post(o) } };
  });
  const bare = [...left.values()].map((o): Episode => ({ id: o.id, n: o.n ?? 0, title: o.title, out: o, bare: true, stages: { render: { status: "ready", media: o.video! }, post: post(o) } }));
  return { ...view, episodes: [...kept, ...bare].sort((a, b) => chapterNo(a) - chapterNo(b)) };
}

/** The episode's stages as the stage's monitors draw them (soundstage.ts). */
export function stepsOf(ep: Episode | undefined): Step[] {
  return STAGE_LINE.map((s, i) => ({ k: String(i + 1).padStart(2, "0"), t: s.t, s: s.s, w: ep ? statusText(ep, s.id) : "No episode yet" }));
}

/** Whether something said is a question for the Director (it answers) rather than a note (it's kept). */
export function isQuestion(text: string): boolean {
  const t = text.trim().toLowerCase();
  return t.endsWith("?") || /^(what|why|how|when|where|who|which|is|are|was|were|can|could|do|does|did|will|would|should|have|has)\b/.test(t);
}

/* ── What's on screen, for the room mic ── */

let focus: { episode?: string; stage?: Stage; at?: () => { version?: number; t?: number } } = {};
const heard = new Set<() => void>();
/** What's on screen; `at` gives the version and moment under the playhead, so a said note lands on it (#1229). */
export const setFocus = (f: typeof focus) => void (focus = f);
export const focusNow = () => focus;
/** The page reloads the desk when a note is kept from the mic. */
export function onNoteKept(fn: () => void): () => void {
  heard.add(fn);
  return () => void heard.delete(fn);
}

/* ── The fetches ── */

export async function loadDesk(): Promise<DeskLoad> {
  try {
    const res = await fetch("/api/studio-desk", { headers: { Accept: "application/json" }, credentials: "same-origin", cache: "no-store" });
    if (res.status === 401 || res.status === 403) return { state: "out" };
    if (!res.ok) return { state: "down" };
    return { state: "ready", view: withSchedule((await res.json()) as DeskView) };
  } catch {
    return { state: "down" };
  }
}

export type DeskAction =
  | { action: "pitch"; text: string }
  | { action: "note"; text: string; episode?: string; stage?: Stage; via?: "said" | "typed"; version?: number; t?: number; t2?: number }
  | { action: "unnote"; id: string }
  | { action: "send"; episode?: string; stage?: Stage; hold?: boolean }
  | { action: "title"; episode: string; title: string }
  | { action: "approve"; episode: string; stage: Stage }
  | { action: "publish"; episode: string }
  | { action: "youtube"; episode: string }
  | { action: "carousel-publish"; id: string };

const ERRORS: Record<string, string> = {
  "not-ready": "That isn't ready yet.",
  "not-set-up": "Zernio isn't set up on the server yet.",
  "not-ours": "That draft wasn't made by the Studio, so it won't publish it.",
  "not-a-draft": "That post already went out.",
  "no-drafts": "There are no draft notes to send.",
  "youtube-not-set-up": "YouTube isn't connected yet. Connect it in Boiler Room > Controls > Connections.",
  "carousel-already": "That carousel is already scheduled.",
  "bad-time": "That slot is too far out to schedule.",
  "youtube-already": "That episode is already on YouTube, or going up now.",
};

/** The episode's latest trip to YouTube, or undefined. */
export function youtubeOf(view: Pick<DeskView, "youtube">, episode: string): YoutubePost | undefined {
  return [...(view.youtube ?? [])].reverse().find((y) => y.episode === episode);
}

/** A line on where the episode stands on YouTube, or "" before it goes. */
export function youtubeLine(y: YoutubePost | undefined, now = Date.now()): string {
  if (!y) return "";
  const later = y.publishAt && Date.parse(y.publishAt) > now ? slotText(y.publishAt) : "";
  if (y.state === "uploading") return later ? `Going up to YouTube, to go public ${later}…` : "Going up to YouTube…";
  if (y.state === "up" && later) return `On YouTube, private until ${later}, then public.`;
  if (y.state === "failed") return y.error === "refused" || y.error === "not-connected" ? "YouTube upload failed: reconnect YouTube in Boiler Room > Controls." : y.error === "quota" ? "YouTube's daily upload quota ran out. Try again tomorrow." : `The YouTube upload failed${y.detail ? ` (${y.detail})` : ""}. Try again.`;
  if (y.channel) return "On YouTube, but on a different channel than the show's. Check it in YouTube Studio.";
  return y.privacy === "public" ? "Live on YouTube Shorts." : "On YouTube as private: Google keeps uploads private until the API audit passes.";
}

/** When a time falls, in Mountain Time (the schedule's clock): "Fri 8:00 PM". */
export function slotText(iso: string | undefined): string {
  const t = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(t)) return "";
  return new Date(t).toLocaleString("en-US", { timeZone: "America/Denver", weekday: "short", hour: "numeric", minute: "2-digit" });
}

/** The same, with the day by name while it's close: "Today 10:00 AM", "Tomorrow 5:00 PM", "Sat, Dec 26, 10:00 AM". */
export function whenText(iso: string | undefined, now = Date.now()): string {
  const t = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(t)) return "";
  const time = new Date(t).toLocaleString("en-US", { timeZone: "America/Denver", hour: "numeric", minute: "2-digit" });
  return `${dayText(iso!, now)}${/\d/.test(dayText(iso!, now)) ? "," : ""} ${time}`;
}

const denverDay = (t: number) => new Date(t).toLocaleDateString("en-CA", { timeZone: "America/Denver" });
/** The day a post goes out, in Mountain Time: "Today", "Tomorrow", else "Sat, Dec 26". */
export function dayText(iso: string, now = Date.now()): string {
  const t = Date.parse(iso);
  const days = Math.round((Date.parse(denverDay(t)) - Date.parse(denverDay(now))) / 86_400_000);
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  return new Date(t).toLocaleDateString("en-US", { timeZone: "America/Denver", weekday: "short", month: "short", day: "numeric" });
}

/** The schedule by day, soonest first: what hasn't gone out, plus what went out today. */
export function scheduleDays(list: readonly Outgoing[], now = Date.now()): { day: string; items: Outgoing[] }[] {
  const out: { day: string; items: Outgoing[] }[] = [];
  for (const o of [...list].sort((a, b) => a.at.localeCompare(b.at))) {
    if (denverDay(Date.parse(o.at)) < denverDay(now)) continue;
    const day = dayText(o.at, now);
    const last = out[out.length - 1];
    if (last?.day === day) last.items.push(o);
    else out.push({ day, items: [o] });
  }
  return out;
}

export const OUT_TEXT: Record<Outgoing["state"], string> = { sent: "Posted", approved: "Approved", open: "Scheduled", problem: "Didn't go out" };

/** One desk action; null when it was kept, else a line saying why not. */
export async function act(body: DeskAction): Promise<string | null> {
  try {
    const res = await fetch("/api/studio-desk", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, credentials: "same-origin", cache: "no-store", body: JSON.stringify(body) });
    if (res.ok) {
      if (body.action === "note" && body.via === "said") heard.forEach((fn) => fn());
      if (body.action === "unnote" || body.action === "send") heard.forEach((fn) => fn());
      return null;
    }
    if (res.status === 401) return "Sign in again to do that.";
    const got = (await res.json().catch(() => ({}))) as { error?: unknown };
    return (typeof got.error === "string" && ERRORS[got.error]) || "The desk didn't take that. Try again in a moment.";
  } catch {
    return "The desk is out of reach right now.";
  }
}

/** A count for the page: 8,122 → "8.1K". */
export function short(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1).replace(/\.0$/, "")}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n >= 10_000 ? 0 : 1).replace(/\.0$/, "")}K`;
  return String(n);
}

/** The versions a stage has: its list, or its one cut as v1 when the thread sent no list. */
export function versionsOf(st?: StageState): Version[] {
  // The Director often starts a label with its own version ("v12: …"), which every screen already shows beside it.
  if (st?.versions?.length) return st.versions.map((v) => (v.label?.startsWith(`v${v.v}: `) ? { ...v, label: v.label.slice(`v${v.v}: `.length) } : v));
  return st?.media ? [{ v: 1, media: st.media }] : [];
}

/** 93.4 → "1:33". */
export function clock(t: number): string {
  const s = Math.max(0, Math.floor(t));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export const NOTE_STATE_TEXT: Record<NoteState, string> = { draft: "Draft", held: "Held for the next version", sent: "Sent", fixed: "Fixed", open: "Still open", wontfix: "Won't fix" };
