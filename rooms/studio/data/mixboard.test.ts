import { describe, expect, it } from "vitest";
import { clock, dbText, envPath, placePoint, sendState, ticks } from "./mixboard.ts";
import type { MixBoard } from "./mixboard.ts";

/** The Mix Board's page helpers (#1298). */

const BASE: MixBoard = { episode: "ep10", title: "Ch 10", render: "v4", dur: 100, step: 0.25, tracks: [{ id: "voice", label: "Voice", kind: "voice", clips: [] }], v: 1, at: 1, lanes: {} };

describe("the Mix Board page", () => {
  it("shapes just that moment with the first point, then keeps points in order", () => {
    const first = placePoint([], null, 50, -6, 100);
    expect(first).toEqual({ pts: [[48.5, 0], [50, -6], [51.5, 0]], i: 1 });
    expect(placePoint([], null, 0.5, -6, 100).pts).toEqual([[0.5, -6], [2, 0]]);
    const more = placePoint(first.pts, null, 70, 3, 100);
    expect(more.pts.map(([t]) => t)).toEqual([48.5, 50, 51.5, 70]);
    expect(more.i).toBe(3);
    // A dragged point never passes its neighbours, and dB stays on the board.
    expect(placePoint(first.pts, 1, 99, -80, 100).pts[1]).toEqual([51.45, -30]);
  });

  it("says where his curves stand", () => {
    expect(sendState(BASE).s).toBe("none");
    expect(sendState({ ...BASE, edited: 5 }).s).toBe("draft");
    expect(sendState({ ...BASE, edited: 5, sent: 6 })).toEqual({ s: "waiting", at: 6 });
    expect(sendState({ ...BASE, edited: 7, sent: 6 }).s).toBe("draft");
    expect(sendState({ ...BASE, edited: 5, sent: 6, applied: 6, appliedIn: "v5" })).toEqual({ s: "rendered", render: "v5" });
  });

  it("reads times and levels the way the board shows them", () => {
    expect(clock(83.44)).toBe("1:23.4");
    expect(clock(65, false)).toBe("1:05");
    expect(dbText(-6)).toBe("−6.0 dB");
    expect(dbText(0.01)).toBe("0 dB");
    expect(dbText(-Infinity)).toBe("off");
    expect(ticks(180, 1000)).toContain(60);
    expect(envPath([-60, 0], 1, 1, 100, 10)).toBe("M0 10 L0.0 10.0 L100.0 0.0 L100 10 Z");
  });
});
