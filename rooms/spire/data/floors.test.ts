import { describe, expect, it } from "vitest";
import type { UsageReport } from "../../../api/_usage/aggregate.ts";
import { emptyInvoiceStatus } from "../../../api/_paypal/status.ts";
import { firstIdeas } from "../../../api/_spire/shape.ts";
import type { PostStat } from "../../../api/_studio/stats.ts";
import { agendaOf, byDay, gaugesOf, latest, lineOf, postTitle, standout, typical, type Told } from "./floors.ts";

/** What the Spire's floors say (#1374), on made-up numbers. */
const wait = { state: "wait" } as const;
const told = (t: Partial<Told> = {}): Told => ({ ideas: wait, show: wait, costs: wait, load: "idle", status: null, ...t });
const post = (views: number, day: number, kind: "post" | "story" = "post") => ({ platform: "tiktok", kind, text: "Who owns the river? #water\nmore", at: `2026-12-${10 + day}T17:00:00Z`, views }) as PostStat;
const report = (o: object = {}) => ({ month: { usd: 12.4 }, caps: [{ id: "skippy", label: "Skippy's month", usd: 6, cap: 60 }, { id: "none", label: "Off", usd: 0, cap: 0 }], eleven: null, claudeWeek: null, ...o }) as unknown as UsageReport;
const ready = <T,>(data: T) => ({ state: "ready", data, at: 1 }) as const;

describe("the Spire's floors (#1374)", () => {
  it("says it is reading, or not connected, and never a number it wasn't told", () => {
    for (const f of ["ideas", "show", "invoices", "costs"] as const) expect(lineOf(f, told())).toEqual({ line: "Reading…", short: "", needs: false });
    expect(lineOf("invoices", told({ load: "off" })).line).toBe("Not connected on this copy");
    expect(lineOf("invoices", told({ load: "live", status: emptyInvoiceStatus(1, "waiting") })).line).toBe("Waiting for the PayPal keys");
    expect(lineOf("show", told({ show: { state: "failed" } })).line).toBe("Not answering");
  });

  it("puts what needs him first, and says when the money is only a test", () => {
    const s = { ...emptyInvoiceStatus(1, "live", "live"), drafts: 1, open: 2 };
    expect(lineOf("invoices", told({ status: s }))).toEqual({ line: "1 draft to send, 2 open", short: "1 draft", needs: true });
    expect(lineOf("invoices", told({ status: { ...s, overdue: 1, mode: "sandbox" } }))).toEqual({ line: "1 past due, 2 open (test money)", short: "1 late", needs: true });
    expect(lineOf("costs", told({ costs: ready(report()) }))).toEqual({ line: "$12 on AI this month", short: "$12", needs: false });
    const near = report({ claudeWeek: { left: 6 }, eleven: { plan: { used: 25, limit: 100 } } });
    expect(lineOf("costs", told({ costs: ready(near) }))).toMatchObject({ line: "$12 on AI this month, Claude's week nearly used up", needs: true });
    expect(gaugesOf(near).map((g) => [g.id, g.says, Math.round(g.used * 100)])).toEqual([["skippy", "$6 of $60", 10], ["eleven", "25% of credits", 25], ["week", "94% used", 94]]);
  });

  it("counts ideas by how far they are, and posts without stories", () => {
    const { ideas } = firstIdeas();
    expect(lineOf("ideas", told({ ideas: ready(ideas.map((i, n) => (n ? i : { ...i, stage: "test" as const }))) }))).toMatchObject({ line: "1 being tried, 6 ideas", short: "1 being tried" });
    const posts = [post(100, 1), post(900, 3), post(5, 4, "story"), post(300, 2)];
    expect(latest(posts).map((p) => p.views)).toEqual([900, 300, 100]);
    expect(typical(latest(posts))).toBe(300);
    expect(typical([])).toBeNull();
    expect(postTitle(posts[0]!)).toBe("Who owns the river?");
    expect(lineOf("show", told({ show: ready({ profiles: [{ followers: 1200 }, { followers: 34 }] as never, posts }) })).line).toBe("1,234 followers, about 300 views a post");
  });

  it("names a post that stood out only when it did, and adds up a day's dollars", () => {
    const usual = [100, 110, 90, 105, 95].map((v, i) => post(v, i));
    expect(standout(usual)).toBeNull();
    expect(standout([...usual, post(900, 6)])).toMatchObject({ post: { views: 900 }, times: 9 });
    expect(standout([post(900, 1), post(10, 2)])).toBeNull();
    expect(byDay(report({ byDay: [{ day: "2026-12-02", usd: { openai: 1, google: 0.5 }, calls: 2 }, { day: "2026-12-01", usd: { openai: 2 }, calls: 1 }] }))).toEqual([{ day: "2026-12-01", usd: 2 }, { day: "2026-12-02", usd: 1.5 }]);
  });

  it("puts on the board's agenda only what really waits for a decision", () => {
    expect(agendaOf(told())).toEqual([]);
    expect(lineOf("boardroom", told({ ideas: ready([]) })).line).toBe("Nothing to decide");
    const now = Date.UTC(2026, 11, 24), idea = (id: string, stage: string, o: object = {}) => ({ id, title: id, pitch: "", cost: "", first: "", kill: "", stage, addedAt: now, movedAt: now - 40 * 86_400_000, ...o });
    const all = told({
      status: { ...emptyInvoiceStatus(1, "live", "sandbox"), drafts: 2, open: 2, overdue: 1 },
      costs: ready(report({ claudeWeek: { left: 6 } })),
      ideas: ready([idea("Mugs", "test"), idea("Props", "test", { kill: "No sales" }), idea("Cards", "spark", { cost: "$5", first: "Print one", kill: "No taps" }), idea("Later", "shelf"), idea("Vague", "spark"), idea("Shop", "run")] as never),
      show: ready({ profiles: [], posts: [post(10, 1), post(12, 2), post(9, 3), post(11, 4), post(90, 5)] }),
    });
    expect(agendaOf(all, now).map((a) => [a.floor, a.title])).toEqual([
      ["invoices", "1 invoice past due"],
      ["invoices", "2 invoices to send"],
      ["costs", "Claude's week is nearly used up"],
      ["ideas", "When would you stop Mugs?"],
      ["ideas", "Keep Props, or drop it?"],
      ["ideas", "Start Cards?"],
      ["show", "“Who owns the river?” did 8 times your usual"],
    ]);
    expect(agendaOf(all, now)[0]!.why).toContain("Test money");
    expect(lineOf("boardroom", all)).toMatchObject({ line: "7 things to decide", needs: false });
  });
});
