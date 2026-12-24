import { describe, expect, it } from "vitest";
import type { Change, Crate, FoundryData, Landing } from "../../../apps/world/src/foundry.ts";
import type { HallRead, HallThread } from "../../../api/_foundry/line.ts";
import { askedWords, hallJobs, inOrder, LEFT_MS, modelWords, nameOf, progressAt, QUIET_MS, replay, SETTLE_MS, standing, stationAt } from "./hall.ts";

/** Where each job stands in the factory hall (#1372). Every job, title and figure is made up. */

const NOW = Date.parse("2026-12-23T12:00:00Z"), HOUR = 3_600_000;
const crate = (number: number, o: Partial<Crate> = {}): Crate => ({ number, title: `Haven: job number ${number}`, kind: "build", state: "working", rung: null, url: `https://github.com/x/issues/${number}`, updatedAt: NOW - HOUR, createdAt: NOW - 5 * HOUR, pitch: "", size: "small", revising: false, builder: "tessellate", ...o });
const ship = (number: number, at: number): Change => ({ key: `i${number}`, at, title: `Relay: shipped ${number}`, kind: "build", issue: { number, url: "" }, landed: null, by: null, short: "", approval: "none", origin: "chat" });
const data = (crates: Crate[]) => ({ crates, prs: [], branches: [], timings: [] }) as unknown as FoundryData;
const land = (when: number, o: Partial<Landing> = {}): Landing => ({ sha: "abc1234", url: "", at: when, issues: [3], thread: null, ...o });
const thread = (id: string, o: Partial<HallThread> = {}): HallThread => ({ id, title: `Thread ${id}`, state: "working", steps: [{ s: "done", t: "Read it" }, { s: "now", t: "Build it" }, { s: "todo", t: "Paint it" }, { s: "todo", t: "Ship it" }], log: [], issue: null, model: "claude-opus-5-6", usd: 3, usdAt: NOW, tokens: 9, started: NOW - 3 * HOUR, at: NOW - 60_000, ...o });
const read = (...threads: HallThread[]): HallRead => ({ threads, days: [], usageAt: NOW });
const at = (jobs: ReturnType<typeof hallJobs>["jobs"], id: string) => jobs.find((j) => j.id === id);

describe("which station a job stands at", () => {
  it("puts ideas and untouched work at Asked, work in hand at Building, and what shipped at Live", () => {
    const { jobs, live } = hallJobs(data([crate(1, { kind: "idea", state: "queued" }), crate(2, { state: "queued" }), crate(3)]), [ship(4, NOW - HOUR)], [], [], null, NOW);
    expect([1, 2, 3, 4].map((n) => at(jobs, `i${n}`)?.stage)).toEqual([0, 0, 2, 4]);
    expect(at(jobs, "i1")!.needs).toBe("Waiting for your pick");
    expect(live).toBe(1);
  });

  it("puts a thread with no issue at Designing, and one with an issue on the issue's own job", () => {
    const { jobs } = hallJobs(data([crate(3)]), [], [], [], read(thread("aaaaaaaa1"), thread("bbbbbbbb2", { issue: 3 })), NOW);
    expect(jobs).toHaveLength(2);
    expect(at(jobs, "taaaaaaaa1")).toMatchObject({ stage: 1, on: true, name: "Thread aaaaaaaa1" });
    expect(at(jobs, "i3")).toMatchObject({ stage: 2, stepsBy: "thread", usd: 3, threadUrl: "https://claude.ai/code/session_bbbbbbbb2" });
    expect(at(jobs, "i3")!.progress).toBeCloseTo(1.5 / 4);
  });

  it("moves a job to Checking once its thread is on a late step that checks or ships", () => {
    const steps = [{ s: "done" as const, t: "Read it" }, { s: "done" as const, t: "Build it" }, { s: "now" as const, t: "Run the checks" }];
    expect(at(hallJobs(data([crate(3)]), [], [], [], read(thread("bbbbbbbb2", { issue: 3, steps })), NOW).jobs, "i3")!.stage).toBe(3);
  });

  it("moves a thread with no issue along by its own steps", () => {
    const go = (...s: string[]) => at(hallJobs(data([]), [], [], [], read(thread("aaaaaaaa1", { steps: s.map((x) => ({ s: x[0] === "x" ? "done" : x[0] === ">" ? "now" : "todo", t: x.slice(2) })) })), NOW).jobs, "taaaaaaaa1")!.stage;
    expect(go("> Sketch it", "- Build it", "- Send it live")).toBe(1);
    expect(go("x Sketch it", "x Build it", "> Paint it", "- Send it live")).toBe(2);
    expect(go("x Sketch it", "x Build it", "> Send it live")).toBe(3);
  });

  it("keeps a thread on the belt when it shipped one thing and is on to the next", () => {
    const r = read(thread("aaaaaaaa1", { title: "Paint the shed" })), was = { ...ship(4, NOW - HOUR), thread: "Paint the shed" };
    const { jobs } = hallJobs(data([]), [was], [], [], r, NOW);
    expect(at(jobs, "i4")).toMatchObject({ stage: 4, steps: [], usd: 3 });
    expect(at(jobs, "taaaaaaaa1")).toMatchObject({ stage: 1, name: "Paint the shed" });
    // Nothing said since it shipped: the thread's list is this job's.
    const done = hallJobs(data([]), [{ ...was, at: NOW }], [], [], r, NOW).jobs;
    expect(done).toHaveLength(1);
    expect(done[0]!.steps).toHaveLength(4);
  });

  it("takes silent work off the belt, whatever its label or its last checklist says", () => {
    const old = NOW - QUIET_MS - 1;
    const label = hallJobs(data([crate(3, { updatedAt: old })]), [], [], [], null, NOW);
    expect(label.jobs).toEqual([]);
    expect(label.left.map((c) => c.number)).toEqual([3]);
    expect(hallJobs(data([]), [], [], [], read(thread("aaaaaaaa1", { at: old })), NOW).jobs).toEqual([]);
    // One asked for and not started waits its turn for a week.
    const asked = (updatedAt: number) => hallJobs(data([crate(4, { state: "queued", updatedAt })]), [], [], [], null, NOW);
    expect(at(asked(old).jobs, "i4")!.stage).toBe(0);
    expect(asked(NOW - LEFT_MS - 1).left).toHaveLength(1);
  });

  it("keeps what waits for Nikita, however long it has been quiet, and never at Building once its steps are done", () => {
    const steps = [{ s: "done" as const, t: "Read it" }, { s: "done" as const, t: "Build it" }];
    const { jobs } = hallJobs(data([]), [], [], [], read(thread("aaaaaaaa1", { state: "waiting", steps, at: NOW - 9 * HOUR })), NOW);
    expect(at(jobs, "taaaaaaaa1")).toMatchObject({ stage: 3, on: false, needs: "Waiting for you" });
  });

  it("moves a job to Live when its work is on main and nothing was said since, with no pull request or label", () => {
    const go = (landedAt: number, o: Partial<HallThread> | null, l: Partial<Landing> = {}) => hallJobs({ ...data([crate(3)]), landings: [land(landedAt, l)] }, [], [], [], o ? read(thread("bbbbbbbb2", { issue: 3, ...o })) : null, NOW);
    expect(at(go(NOW - HOUR, null).jobs, "i3")).toMatchObject({ stage: 4, on: false, landed: { sha: "abc1234" } });
    expect(go(NOW - HOUR, null).live).toBe(1);
    // The commit names no issue, only its thread.
    expect(at(go(NOW - HOUR, { at: NOW - 2 * HOUR }, { issues: [], thread: "bbbbbbbb2" }).jobs, "i3")!.stage).toBe(4);
    // Still talking after the push, or only just pushed: it is being built.
    expect(at(go(NOW - HOUR, { at: NOW - 60_000 }).jobs, "i3")!.stage).toBe(2);
    expect(at(go(NOW - SETTLE_MS / 2, { at: NOW - HOUR }).jobs, "i3")!.stage).toBe(2);
    // Every step ticked is its own word that it is finished.
    expect(at(go(NOW - 120_000, { at: NOW - 60_000, steps: [{ s: "done", t: "Ship it" }] }).jobs, "i3")!.stage).toBe(4);
    expect(at(go(NOW - HOUR, { state: "waiting" }).jobs, "i3")).toMatchObject({ stage: 2, needs: "Waiting for you" });
  });

  it("doesn't call a queued issue shipped because a commit mentions it", () => {
    expect(at(hallJobs({ ...data([crate(3, { state: "queued" })]), landings: [land(NOW - HOUR)] }, [], [], [], null, NOW).jobs, "i3")!.stage).toBe(0);
  });

  it("puts a finished thread with no issue on the shelf when it pushed something, and lets it go when it didn't", () => {
    const r = read(thread("aaaaaaaa1", { state: "done" }));
    expect(at(hallJobs({ ...data([]), landings: [land(NOW - HOUR, { issues: [], thread: "aaaaaaaa1" })] }, [], [], [], r, NOW).jobs, "taaaaaaaa1")!.stage).toBe(4);
    expect(hallJobs(data([]), [], [], [], r, NOW).jobs).toEqual([]);
  });

  it("counts what waits for Nikita apart from what is really going on, and says who asked for what", () => {
    const { jobs } = hallJobs(data([crate(1, { kind: "idea", state: "queued", asked: "foundry", createdAt: Date.parse("2026-11-17T18:00:00Z") })]), [], [], [], read(thread("aaaaaaaa1", { state: "waiting", steps: [{ s: "done", t: "Build it" }] }), thread("bbbbbbbb2", { steps: [{ s: "done", t: "Build it" }, { s: "now", t: "Run the checks" }] })), NOW);
    expect(standing(jobs, 3)).toEqual({ going: 1, yours: 1 });
    expect(standing(jobs, 0)).toEqual({ going: 1, yours: 0 });
    expect(askedWords(at(jobs, "i1")!.crate!)).toBe("The Foundry's own idea, Nov 17");
    // Being worked on "now" takes a word in the last three quarters of an hour.
    expect(at(hallJobs(data([]), [], [], [], read(thread("aaaaaaaa1", { at: NOW - HOUR })), NOW).jobs, "taaaaaaaa1")!.on).toBe(false);
  });

  it("shows a thread at work that never sent its steps, and a new round after its last list was done", () => {
    const sign = (at: number, rooms = ["green", "exchange"]) => ({ at, first: at, rooms });
    const go = (o: Partial<HallThread>) => at(hallJobs(data([]), [], [], [], read(thread("aaaaaaaa1", o)), NOW).jobs, "taaaaaaaa1");
    expect(go({ title: "", at: null, state: null, steps: [], beat: sign(NOW - 60_000) })).toMatchObject({ stage: 2, on: true, name: "Work on the Green and the Exchange", steps: [] });
    expect(go({ state: "done", at: NOW - 5 * HOUR, beat: sign(NOW - 60_000) })).toMatchObject({ stage: 2, on: true, steps: [] });
    // The checks a thread runs as it finishes are no new round, and an old sign is no work.
    expect(go({ state: "done", at: NOW - 120_000, beat: sign(NOW - 60_000) })).toBeUndefined();
    expect(go({ at: null, state: null, steps: [], beat: sign(NOW - QUIET_MS - 1) })).toBeUndefined();
    // Mid-round, its own steps stay, and the sign keeps it from going quiet.
    expect(go({ at: NOW - QUIET_MS - 1, beat: sign(NOW - HOUR / 2) })).toMatchObject({ on: true, stepsBy: "thread" });
  });

  it("shows the next round of a thread whose issue has shipped, until that round is done", () => {
    const go = (o: Partial<HallThread>) => hallJobs(data([]), [ship(4, NOW - 5 * HOUR)], [], [], read(thread("aaaaaaaa1", { issue: 4, ...o })), NOW).jobs.map((j) => [j.id, j.stage]);
    expect(go({})).toEqual([["i4", 4], ["taaaaaaaa1", 1]]);
    expect(go({ state: "done" })).toEqual([["i4", 4]]);
  });

  it("says nothing about usage it doesn't know", () => {
    expect(at(hallJobs(data([crate(3)]), [], [], [], null, NOW).jobs, "i3")).toMatchObject({ usd: null, tokens: null, threadUrl: null });
  });
});

describe("the words", () => {
  it("names a job by what it is, without its room or its brackets", () => {
    expect(nameOf({ title: "Haven: the living apartment (real weather, daylight)" })).toBe("The living apartment");
    expect(nameOf({ title: "Idea: A lantern walk through the Archive" })).toBe("A lantern walk through the Archive");
    expect(nameOf({ title: "Boiler Room: calmer Controls, scores above 80%, backups that finish" })).toBe("Calmer Controls");
  });
  it("says a model the way people do", () => {
    expect(modelWords("claude-opus-5-6")).toBe("Opus 5.6");
    expect(modelWords(null)).toBeNull();
  });
});

describe("the last day, played again", () => {
  const { jobs } = hallJobs(data([crate(3, { createdAt: NOW - 4 * HOUR })]), [{ ...ship(4, NOW - HOUR), openedAt: NOW - 3 * HOUR }], [], [], read(thread("bbbbbbbb2", { issue: 3, log: [[NOW - 3 * HOUR, 1, 4], [NOW - HOUR, 3, 4]] })), NOW);
  it("shows only what had been asked for by then, where it stood", () => {
    expect(replay(jobs, NOW - 5 * HOUR, NOW)).toEqual([]);
    expect(replay(jobs, NOW - 2 * HOUR, NOW).map((j) => [j.id, j.stage]).sort()).toEqual([["i3", 2], ["i4", 2]]);
    expect(stationAt(at(jobs, "i4")!, NOW)).toBe(4);
  });
  it("uses the thread's own record of its steps", () => {
    expect(progressAt(at(jobs, "i3")!, NOW - 2 * HOUR, NOW)).toBe(0.25);
    expect(progressAt(at(jobs, "i3")!, NOW - 1000, NOW)).toBe(0.75);
  });
  it("steps through the belt in order, live last before what is only asked for", () => {
    expect(inOrder(jobs).map((j) => j.id)).toEqual(["i3", "i4"]);
  });
});
