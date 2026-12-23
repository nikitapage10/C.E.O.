import { describe, expect, it } from "vitest";
import type { ChatLog, ChatTurn } from "../chatlog.ts";
import { RECALL_HITS, recall, recallText } from "./recall.ts";

const turn = (at: string, q: string, a: string): ChatTurn => ({ at, via: "desk", q, a });
const ARCHIVE: Record<string, ChatTurn[]> = {
  "2026-10": [turn("2026-10-04T15:00:00Z", "Which desk lamp should I get for the office?", "The brass one with the green shade, obviously.")],
  "2026-11": [
    turn("2026-11-12T02:00:00Z", "What's the weather like?", "Cold. Wear the coat."),
    turn("2026-11-20T18:30:00Z", "Remind me what we said about the lamp", "You picked the brass desk lamp in October."),
  ],
};
const log: ChatLog = {
  add: async () => 0,
  read: async () => [],
  months: async () => Object.keys(ARCHIVE).sort(),
  month: async (m: string) => ARCHIVE[m] ?? [],
} as unknown as ChatLog;

describe("Skippy looks back through every conversation", () => {
  it("finds the turns that match, the best first, across months", async () => {
    const hits = await recall(log, "desk lamp for the office");
    expect(hits.map((h) => h.at.slice(0, 10))).toEqual(["2026-10-04", "2026-11-20"]);
    expect(recallText(hits)).toMatch(/^\[2026-10-04, desk\] Nikita: Which desk lamp[^]*Skippy: The brass one/);
  });

  it("reads one month when asked, and says so plainly when nothing matches", async () => {
    expect((await recall(log, "lamp", "2026-11")).map((h) => h.at.slice(0, 10))).toEqual(["2026-11-20"]);
    expect(await recall(log, "lamp", "2026-13")).toHaveLength(2);
    expect(recallText(await recall(log, "submarine"))).toBe("Nothing in our past conversations on that.");
    expect(await recall(log, "the and of")).toEqual([]);
  });

  it("returns only a handful, so a common word doesn't flood the answer", async () => {
    const many: ChatLog = { ...log, months: async () => ["2026-12"], month: async () => Array.from({ length: 40 }, (_, i) => turn(`2026-12-01T00:${String(i).padStart(2, "0")}:00Z`, `coffee order ${i}`, "Done.")) } as unknown as ChatLog;
    const hits = await recall(many, "coffee");
    expect(hits).toHaveLength(RECALL_HITS);
    expect(hits[0]!.at).toBe("2026-12-01T00:39:00Z");
  });
});
