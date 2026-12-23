import { describe, expect, it } from "vitest";
import { outgoing, type Slot } from "../../../api/_studio/slots.ts";
import { openCarousels } from "../web/Carousels.tsx";
import { chapterNo, epLabel, isPosted, openOn, scheduleDays, statusText, versionsOf, withSchedule, type DeskView, type Episode, type Outgoing } from "./desk.ts";

/** The posting schedule laid over the Studio desk (#1376). Every title and caption here is made up. */

const NOW = Date.parse("2026-12-23T12:00:00Z");
const out = (id: string, at: string, extra: Partial<Outgoing> = {}): Outgoing => ({ id, at, kind: "chapter", title: id, caption: "Words.", platforms: ["instagram"], youtube: true, video: `/api/studio-kit?m=${id}.mp4`, state: "open", ...extra });
const ep = (id: string, n: number, extra: Partial<Episode> = {}): Episode => ({ id, n, title: id, stages: { render: { status: "ready" } }, ...extra });
const view = (episodes: Episode[], schedule: Outgoing[]) => ({ episodes, schedule }) as unknown as DeskView;

describe("a slot as the Desk shows it", () => {
  const slot = { id: "ep27", at: "2026-12-27T17:00:00Z", platforms: ["instagram", "tiktok"], caption: "First line\nSecond", video: "a b.mp4", cover: "c.jpg", youtube: { n: 26, title: "A Title #Shorts" }, state: "held" } as unknown as Slot;

  it("takes the chapter's number from the schedule and calls an unconfirmed one scheduled, not held", () => {
    expect(outgoing(slot)).toMatchObject({ kind: "chapter", n: 26, title: "A Title", state: "open", video: "/api/studio-kit?m=a%20b.mp4" });
  });

  it("tells ads and carousels apart, titled by their first line", () => {
    const { youtube: _y, ...plain } = slot;
    expect(outgoing({ ...plain, id: "f2-ad1" } as Slot)).toMatchObject({ kind: "ad", title: "First line", youtube: false });
    expect(outgoing({ ...plain, id: "c23-24", images: ["1.jpg"] } as Slot)).toMatchObject({ kind: "carousel", images: ["/api/studio-kit?m=1.jpg"] });
  });
});

describe("the schedule over the desk", () => {
  it("adds the chapters the desk has no record of and opens on the next one out", () => {
    const got = withSchedule(view([ep("ep190", 190), ep("ep22", 22)], [out("ep27", "2026-12-27T17:00:00Z", { n: 26 }), out("ep26", "2026-12-28T17:00:00Z", { n: 27 }), out("ep22", "2026-12-23T17:00:00Z", { n: 22 })]));
    const eps = got.episodes as Episode[];
    expect(eps.map(epLabel).slice(0, 3)).toEqual(["Ch 22", "Ch 26", "Ch 27"]);
    expect(eps.find((e) => e.id === "ep27")).toMatchObject({ bare: true, n: 26 });
    expect(eps.find((e) => e.id === "ep22")?.bare).toBeUndefined();
    expect(eps[openOn(eps)]!.id).toBe("ep22");
  });

  it("moves on once a chapter is out", () => {
    const eps = withSchedule(view([ep("ep22", 22)], [out("ep22", "2026-12-23T17:00:00Z", { n: 22, state: "sent" }), out("ep23", "2026-12-24T17:00:00Z", { n: 23 })])).episodes as Episode[];
    expect(isPosted(eps[0]!)).toBe(true);
    expect(eps[openOn(eps)]!.id).toBe("ep23");
  });

  it("leaves the desk alone when there is no schedule", () => {
    const v = view([ep("ep1", 101)], []);
    expect(withSchedule(v)).toBe(v);
    expect(chapterNo(v.episodes[0] as Episode)).toBe(1);
  });

  it("groups by Mountain Time day and drops the days gone by", () => {
    const days = scheduleDays([out("b", "2026-12-24T04:00:00Z"), out("a", "2026-12-23T17:00:00Z"), out("old", "2026-12-22T17:00:00Z"), out("c", "2026-12-24T17:00:00Z")], NOW);
    expect(days.map((d) => [d.day, d.items.map((i) => i.id)])).toEqual([["Today", ["a", "b"]], ["Tomorrow", ["c"]]]);
  });

  it("offers only carousels that nothing else sends and that aren't stale", () => {
    const car = (id: string, slot: string) => ({ id, status: "ready", slot });
    const desk = { carousels: [car("c7-8", "2026-11-28T00:00:00Z"), car("c22-23", "2026-12-24T00:00:00Z"), car("c40-41", "2026-12-24T00:00:00Z")], schedule: [out("c22-23", "2026-12-24T00:00:00Z")] } as unknown as DeskView;
    expect(openCarousels(desk, NOW).map((c) => c.id)).toEqual(["c40-41"]);
  });

  it("doesn't call an approved cut still waiting on him", () => {
    const e = ep("ep22", 22, { out: out("ep22", "2026-12-23T17:00:00Z", { state: "approved" }) });
    expect([statusText(e, "render"), statusText(e, "post")]).toEqual(["Approved", "Scheduled"]);
    expect(statusText(ep("ep40", 40), "render")).toBe("Ready for you");
  });

  it("shows a version's number once", () => {
    expect(versionsOf({ status: "ready", versions: [{ v: 12, media: "/x", label: "v12: a fix" }] })[0]!.label).toBe("a fix");
  });
});
