import { describe, expect, it } from "vitest";
import type { Change, Crate, FoundryData } from "../../../apps/world/src/foundry.ts";
import type { HallRead, HallThread } from "../../../api/_foundry/line.ts";
import { hallJobs, inOrder, LEFT_MS, modelWords, nameOf, progressAt, QUIET_MS, replay, stationAt } from "./hall.ts";

/** Where each job stands in the factory hall (#1372). Every job, title and figure is made up. */

const NOW = Date.parse("2026-12-23T12:00:00Z"), HOUR = 3_600_000;
const crate = (number: number, o: Partial<Crate> = {}): Crate => ({ number, title: `Haven: job number ${number}`, kind: "build", state: "working", rung: null, url: `https://github.com/x/issues/${number}`, updatedAt: NOW - HOUR, createdAt: NOW - 5 * HOUR, pitch: "", size: "small", revising: false, builder: "tessellate", ...o });
const ship = (number: number, at: number): Change => ({ key: `i${number}`, at, title: `Relay: shipped ${number}`, kind: "build", issue: { number, url: "" }, landed: null, by: null, short: "", approval: "none", origin: "chat" });
const data = (crates: Crate[]) => ({ crates, prs: [], branches: [], timings: [] }) as unknown as FoundryData;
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

  it("goes quiet when nobody has said anything for a while, and leaves the belt after a week", () => {
    const quiet = hallJobs(data([crate(3, { updatedAt: NOW - QUIET_MS - 1 })]), [], [], [], null, NOW);
    expect(at(quiet.jobs, "i3")!.on).toBe(false);
    const left = hallJobs(data([crate(3, { updatedAt: NOW - LEFT_MS - 1 })]), [], [], [], null, NOW);
    expect(left.jobs).toEqual([]);
    expect(left.left.map((c) => c.number)).toEqual([3]);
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
