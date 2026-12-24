import { create } from "zustand";
import type { Idea, IdeaFields } from "../../../api/_spire/shape.ts";
import type { PostStat, Profile, Social } from "../../../api/_studio/stats.ts";
import type { UsageReport } from "../../../api/_usage/aggregate.ts";
import { useDeskAuth } from "@ceo/engine/web/signin.ts";
import type { InvoicesLoad, InvoiceStatus } from "./invoices.ts";

/**
 * The Spire's floors (#1374): what each one is told. Ideas are the Spire's own (api/_spire/ideas.ts); the show's numbers
 * are the Studio's (GET /api/studio-desk) and the running costs are Tokenomics' (GET /api/boiler-usage), read here on
 * the passkey session and only read. Invoices are in ./invoices.ts. A floor with no answer says so; nothing is made up.
 */

export type Floor = "tower" | "boardroom" | "ideas" | "show" | "invoices" | "costs";
/** Top to bottom, as they stand. */
export const FLOORS: readonly { id: Floor; name: string }[] = [
  { id: "tower", name: "Tower" },
  { id: "boardroom", name: "Boardroom" },
  { id: "ideas", name: "Ideas" },
  { id: "show", name: "The show" },
  { id: "invoices", name: "Invoices" },
  { id: "costs", name: "Costs" },
];

/** One floor's read: "wait" before its first answer, "off" when it doesn't answer on this copy of the Desk. */
export type Read<T> = { state: "wait" } | { state: "off" } | { state: "failed" } | { state: "ready"; data: T; at: number };
export type Show = Pick<Social, "profiles" | "posts">;

const isJson = (r: Response) => (r.headers.get("content-type") ?? "").includes("json");
async function ask<T>(path: string, pick: (body: Record<string, unknown>) => T | null, init?: RequestInit): Promise<Read<T> | "out"> {
  try {
    const res = await fetch(path, { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" }, ...init });
    if (res.status === 401) return "out";
    if (res.status === 404 || res.status === 503 || !isJson(res)) return { state: "off" };
    const data = res.ok ? pick((await res.json()) as Record<string, unknown>) : null;
    return data ? { state: "ready", data, at: Date.now() } : { state: "failed" };
  } catch {
    return { state: "failed" };
  }
}
const ideasIn = (b: Record<string, unknown>) => (Array.isArray(b.ideas) ? (b.ideas as Idea[]) : null);
const showIn = (b: Record<string, unknown>) => {
  const s = b.social as Social | null | undefined;
  return s && Array.isArray(s.profiles) && Array.isArray(s.posts) ? { profiles: s.profiles, posts: s.posts } : null;
};
const costsIn = (b: Record<string, unknown>) => (b.month && Array.isArray(b.caps) ? (b as unknown as UsageReport) : null);

export type IdeaAct = { action: "add"; idea: IdeaFields } | { action: "edit"; id: string; idea: IdeaFields } | { action: "remove"; id: string };
interface FloorsStore {
  ideas: Read<Idea[]>;
  show: Read<Show>;
  costs: Read<UsageReport>;
  refresh: () => Promise<void>;
  /** Changes the ideas; the error in plain words, or null when it worked. */
  act: (b: IdeaAct) => Promise<string | null>;
  forget: () => void;
}
const WAIT = { ideas: { state: "wait" }, show: { state: "wait" }, costs: { state: "wait" } } as const;
/** A read that fails keeps the last good answer. */
const over = <T,>(was: Read<T>, now: Read<T>): Read<T> => (now.state === "failed" && was.state === "ready" ? was : now);

export const useFloors = create<FloorsStore>((set) => ({
  ...WAIT,
  refresh: async () => {
    const put = <K extends "ideas" | "show" | "costs">(k: K, got: FloorsStore[K] | "out") => (got === "out" ? useDeskAuth.getState().lost() : set((s) => ({ [k]: over(s[k] as Read<unknown>, got) }) as Partial<FloorsStore>));
    // Each shows as it lands: the slowest doesn't hold the rest.
    await Promise.all([ask("/api/spire-ideas", ideasIn).then((r) => put("ideas", r)), ask("/api/studio-desk", showIn).then((r) => put("show", r)), ask("/api/boiler-usage?span=month", costsIn).then((r) => put("costs", r))]);
  },
  act: async (b) => {
    const got = await ask("/api/spire-ideas", ideasIn, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(b) });
    if (got === "out") {
      useDeskAuth.getState().lost();
      return "Sign in again to change your ideas.";
    }
    if (got.state !== "ready") return b.action === "add" ? "That didn't save. Try again in a moment. (The floor holds 60 ideas.)" : "That didn't save. Try again in a moment.";
    set({ ideas: got });
    return null;
  },
  forget: () => set(WAIT),
}));

/* ── reading them ── */

const PLATFORM: Record<string, string> = { instagram: "Instagram", tiktok: "TikTok" };
export const platformName = (p: string) => PLATFORM[p] ?? p;
export const followersOf = (profiles: readonly Profile[]) => profiles.reduce((n, p) => n + p.followers, 0);
/** The newest feed posts that have a date, newest first. */
export const latest = (posts: readonly PostStat[], n = 14): PostStat[] => posts.filter((p) => p.kind === "post" && p.at).sort((a, b) => b.at.localeCompare(a.at)).slice(0, n);
export const postKey = (p: PostStat) => `${p.platform}-${p.at}`;
/** A post's first line, without its hashtags. */
export const postTitle = (p: PostStat) => p.text.replace(/#\S+/g, "").split("\n")[0]!.trim() || "Untitled post";
export const typical = (posts: readonly PostStat[]): number | null => {
  const v = posts.map((p) => p.views).sort((a, b) => a - b), m = v.length >> 1;
  return v.length ? Math.round(v.length % 2 ? v[m]! : (v[m - 1]! + v[m]!) / 2) : null;
};

/** The post that did best lately, when it did at least twice a usual one's views. */
export function standout(posts: readonly PostStat[]): { post: PostStat; times: number } | null {
  const mid = typical(posts), post = [...posts].sort((a, b) => b.views - a.views)[0];
  return post && mid && posts.length >= 5 && post.views >= mid * 2 ? { post, times: Math.round(post.views / mid) } : null;
}
/** Dollars a day, every provider together, oldest first. */
export const byDay = (r: Pick<UsageReport, "byDay">) => r.byDay.map((d) => ({ day: d.day, usd: Object.values(d.usd).reduce((a, b) => a + b, 0) })).sort((a, b) => a.day.localeCompare(b.day));

export interface Gauge {
  id: string;
  label: string;
  /** What it says: "$12 of $60", "41% left". */
  says: string;
  /** 0 to 1 of the limit used. */
  used: number;
}
const usd = (n: number) => (n >= 10 ? `$${Math.round(n)}` : `$${n.toFixed(2).replace(/\.00$/, "")}`);
export const dollars = usd;
/** Every limit there is a real number for: each monthly cap, ElevenLabs' credits, Claude's week. */
export function gaugesOf(r: UsageReport): Gauge[] {
  const out: Gauge[] = r.caps.filter((c) => c.cap > 0).map((c) => ({ id: c.id, label: c.label, says: `${usd(c.usd)} of ${usd(c.cap)}`, used: c.usd / c.cap }));
  const plan = r.eleven?.plan;
  if (plan) out.push({ id: "eleven", label: "ElevenLabs", says: `${Math.round((plan.used / plan.limit) * 100)}% of credits`, used: plan.used / plan.limit });
  const left = r.claudeWeek?.left;
  if (typeof left === "number") out.push({ id: "week", label: "Claude's week", says: `${Math.round(100 - left)}% used`, used: 1 - left / 100 });
  return out;
}

export interface Told {
  ideas: Read<Idea[]>;
  show: Read<Show>;
  costs: Read<UsageReport>;
  load: InvoicesLoad;
  status: InvoiceStatus | null;
}
const some = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/* ── the boardroom ── */

/** One thing on the board's agenda: something to decide or do, and the floor (and the thing on it) it is about. */
export interface Agendum {
  id: string;
  floor: Exclude<Floor, "tower" | "boardroom">;
  /** The thing to open there: an idea or a pile of invoices. */
  pick?: string;
  title: string;
  why: string;
}
const DAY = 86_400_000;
/** What the business has to decide, most pressing first. Each comes from a real number or his own words; nothing is guessed. */
export function agendaOf(t: Told, now = Date.now()): Agendum[] {
  const out: Agendum[] = [], s = t.status?.paypal === "live" ? t.status : null, test = s?.mode === "sandbox" ? " (Test money.)" : "";
  if (s?.overdue) out.push({ id: "late", floor: "invoices", pick: "overdue", title: `${some(s.overdue, "invoice")} past due`, why: `Send a reminder, or call them.${test}` });
  if (s?.drafts) out.push({ id: "drafts", floor: "invoices", pick: "drafts", title: `${some(s.drafts, "invoice")} to send`, why: `${s.drafts === 1 ? "It's written and waits" : "They're written and wait"} for your Send.${test}` });
  if (t.costs.state === "ready")
    for (const g of gaugesOf(t.costs.data).filter((g) => g.used >= 0.9)) out.push({ id: `cap-${g.id}`, floor: "costs", pick: g.id, title: `${g.label} is nearly used up`, why: `${g.says}. Slow down, or raise it.` });
  if (t.ideas.state === "ready") {
    const { data } = t.ideas;
    for (const i of data.filter((i) => i.stage === "test")) {
      const days = Math.floor((now - i.movedAt) / DAY);
      if (!i.kill) out.push({ id: `idea-${i.id}`, floor: "ideas", pick: i.id, title: `When would you stop ${i.title}?`, why: "You're trying it, and nothing says what would end it." });
      else if (days >= 30 && i.movedAt > DAY * 365) out.push({ id: `idea-${i.id}`, floor: "ideas", pick: i.id, title: `Keep ${i.title}, or drop it?`, why: `You've been trying it for ${days} days. You'd end it if: ${i.kill}` });
    }
    for (const i of data.filter((i) => i.stage === "spark" && i.cost && i.first && i.kill)) out.push({ id: `idea-${i.id}`, floor: "ideas", pick: i.id, title: `Start ${i.title}?`, why: `It's all worked out. First step: ${i.first}` });
  }
  if (t.show.state === "ready") {
    const top = standout(latest(t.show.data.posts));
    if (top) out.push({ id: "best", floor: "show", pick: postKey(top.post), title: `“${postTitle(top.post)}” did ${top.times} times your usual`, why: "Make another like it?" });
  }
  return out;
}

/** One line for each floor, and whether it wants him. `short` is what its tag on the tower says. */
export function lineOf(floor: Exclude<Floor, "tower">, t: Told): { line: string; short: string; needs: boolean } {
  const quiet = (r: Read<unknown>) => ({ line: r.state === "wait" ? "Reading…" : r.state === "off" ? "Not connected on this copy" : "Not answering", short: "", needs: false });
  if (floor === "boardroom") {
    const n = agendaOf(t).length, line = n ? `${some(n, "thing")} to decide` : t.ideas.state === "wait" ? "Reading…" : "Nothing to decide";
    return { line, short: n ? `${n} to decide` : "", needs: false };
  }
  if (floor === "invoices") {
    const s = t.status;
    if (!s || s.paypal !== "live") return { line: t.load === "off" ? "Not connected on this copy" : !s ? (t.load === "failed" ? "Not answering" : "Reading…") : s.paypal === "waiting" ? "Waiting for the PayPal keys" : "PayPal isn't answering", short: "", needs: false };
    const test = s.mode === "sandbox" ? " (test money)" : "";
    if (s.overdue) return { line: `${s.overdue} past due, ${s.open} open${test}`, short: `${s.overdue} late`, needs: true };
    if (s.drafts) return { line: `${some(s.drafts, "draft")} to send, ${s.open} open${test}`, short: some(s.drafts, "draft"), needs: true };
    return { line: s.open ? `${s.open} open, none late${test}` : `Nothing open${test}`, short: s.open ? `${s.open} open` : "", needs: false };
  }
  if (floor === "ideas") {
    if (t.ideas.state !== "ready") return quiet(t.ideas);
    const by = (st: Idea["stage"]) => (t.ideas as { data: Idea[] }).data.filter((i) => i.stage === st).length;
    const parts = [by("run") && `${by("run")} running`, by("test") && `${by("test")} being tried`, by("spark") && some(by("spark"), "idea")].filter(Boolean) as string[];
    return { line: parts.join(", ") || "No ideas yet", short: parts[0] ?? "", needs: false };
  }
  if (floor === "show") {
    if (t.show.state !== "ready") return quiet(t.show);
    const f = followersOf(t.show.data.profiles), m = typical(latest(t.show.data.posts));
    return { line: `${some(f, "follower")}${m === null ? "" : `, about ${some(m, "view")} a post`}`, short: some(f, "follower"), needs: false };
  }
  if (t.costs.state !== "ready") return quiet(t.costs);
  const hot = gaugesOf(t.costs.data).filter((g) => g.used >= 0.9), m = t.costs.data.month;
  return { line: `${usd(m.usd)} on AI this month${hot.length ? `, ${hot[0]!.label} nearly used up` : ""}`, short: usd(m.usd), needs: hot.length > 0 };
}
