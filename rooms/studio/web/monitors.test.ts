import { describe, expect, it } from "vitest";
import type { Episode } from "../data/desk.ts";
import { canYoutubeFor, lineAt, nextSlot, readiness, refOptions } from "./Monitors.tsx";

const ep: Episode = {
  id: "ep10",
  n: 10,
  title: "The ranger station",
  stages: {
    pitch: { status: "approved" },
    mix: { status: "approved", text: "Line one.\nLine two." },
    render: { status: "ready", media: "/r3.mp4", versions: [{ v: 1, media: "/r1.mp4" }, { v: 2, media: "/r2.mp4", label: "storm pass" }, { v: 3, media: "/r3.mp4" }] },
    post: { status: "ready", draft: "draft123", captions: ["a"] },
  },
};
const x: Episode = { id: "x-fog", n: 0, title: "Fog test", group: "Weather", stages: { render: { status: "ready", media: "/x.mp4" } } };

describe("the reference monitor (#1299)", () => {
  it("offers the earlier versions newest first, then the script, then the experiments", () => {
    const o = refOptions({ episodes: [ep, x] }, ep, "render", 3);
    expect(o.map((k) => k.key)).toEqual(["v2", "v1", "script", "x:x-fog"]);
    expect(o[0]!.label).toBe("v2 · storm pass");
    expect(o[3]!.media).toBe("/x.mp4");
  });
  it("finds the script line by its share of the runtime", () => {
    expect(lineAt(4, 0, 60)).toBe(0);
    expect(lineAt(4, 31, 60)).toBe(2);
    expect(lineAt(4, 60, 60)).toBe(3);
    expect(lineAt(4, 10, 0)).toBe(0);
    expect(lineAt(0, 10, 60)).toBe(-1);
  });
});

describe("the publish monitor (#1299)", () => {
  it("finds the next 10 AM Mountain slot", () => {
    // 2026-12-01 02:35Z is Nov 30, 7:35 PM in Denver (MST, UTC-7): the next slot is Dec 1, 17:00Z.
    expect(new Date(nextSlot(Date.parse("2026-12-01T02:35:00Z"))).toISOString()).toBe("2026-12-01T17:00:00.000Z");
    // In summer (MDT, UTC-6) it's 16:00Z.
    expect(new Date(nextSlot(Date.parse("2026-07-01T12:00:00Z"))).toISOString()).toBe("2026-07-01T16:00:00.000Z");
  });
  it("lists what the cut still needs", () => {
    const r = readiness(ep);
    expect(r.filter((c) => !c.ok).map((c) => c.t)).toEqual(["The cut", "Cover"]);
  });
  it("opens the YouTube upload once, like the edit screen", () => {
    const withMedia = { ...ep, stages: { ...ep.stages, post: { ...ep.stages.post!, media: "/r3.mp4" } } };
    expect(canYoutubeFor({ youtube: [] }, withMedia)).toBe(true);
    expect(canYoutubeFor({ youtube: [{ episode: "ep10", state: "up", at: 1 }] }, withMedia)).toBe(false);
    expect(canYoutubeFor({ youtube: [{ episode: "ep10", state: "failed", at: 1 }] }, withMedia)).toBe(true);
  });
});
