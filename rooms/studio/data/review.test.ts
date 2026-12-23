import { describe, expect, it } from "vitest";
import type { Episode, Status } from "./desk.ts";
import { draftsOf, toReview } from "./review.ts";

const ep = (id: string, n: number, render: Status | null, post?: Status, title = id): Episode => ({ id, n, title, stages: { ...(render && { render: { status: render, media: "https://x.test/cut.mp4" } }), ...(post && { post: { status: post } }) } }) as Episode;

describe("the cuts to review", () => {
  it("lists chapters with a ready cut that hasn't posted, the next to go out first", () => {
    const eps = [ep("ep27", 27, "ready"), ep("ep26", 26, "ready"), ep("ep21", 21, "ready", "done"), ep("ep28", 28, "working"), ep("ad-trailer", 104, "ready"), ep("x-ep7-s2", 922, "ready"), ep("shelved-a", 190, "ready", "waiting", "Shelved: a topic"), ep("ep29", 29, null)];
    expect(toReview(eps).map((e) => e.id)).toEqual(["ep26", "ep27"]);
  });
  it("leaves out a ready stage with nothing to play", () => {
    expect(toReview([{ id: "ep30", n: 30, title: "t", stages: { render: { status: "ready" } } } as Episode])).toEqual([]);
  });
  it("counts only this cut's unsent notes", () => {
    const n = (id: string, episode: string, stage: string, state: string) => ({ id, at: 0, text: "t", via: "typed", episode, stage, state });
    expect(draftsOf({ notes: [n("a", "ep26", "render", "draft"), n("b", "ep26", "mix", "draft"), n("c", "ep27", "render", "draft"), n("d", "ep26", "render", "sent")] as never }, "ep26").map((x) => x.id)).toEqual(["a"]);
  });
});
