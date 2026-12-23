import { beforeEach, describe, expect, it } from "vitest";
import { deskKeyFor } from "../_desk/keys.ts";
import { newSession, SESSION_COOKIE, signToken } from "../_desk/session.ts";
import { MemoryAuthStore } from "../_desk/store.ts";
import { forgetAnnex, getAnnex, postAnnex, type AnnexDeps } from "./route.ts";
import { changeIdeas, MAX_IDEA_CHARS, MAX_IDEAS, MemoryAnnexStore, readState, type Idea } from "./state.ts";

/** The nursery's planted ideas (#1375): kept privately, a passkey session only, at most a jar each. */

const NOW = Date.parse("2026-12-23T15:00:00Z");
const DESK = "k".repeat(64);
const idea = (n: number): Idea => ({ id: `i${n}`, text: `idea ${n}`, at: "2026-12-23T00:00:00Z", issue: null });

async function setup() {
  const auth = new MemoryAuthStore();
  await auth.savePasskeys([{ id: "cred-1", publicKey: "AQID", counter: 0, label: "PC", added: "2026-10-14T00:00:00Z" }]);
  const token = signToken(await deskKeyFor(DESK, "session"), newSession("cred-1", NOW));
  const store = new MemoryAnnexStore();
  const annex: AnnexDeps = { store, desk: { deskKey: DESK, store: auth, now: NOW }, elections: { fetcher: async () => new Response("{}", { status: 503 }), now: () => NOW }, now: NOW };
  const req = (body?: unknown) =>
    new Request("https://ceo.test/api/annex", { method: body === undefined ? "GET" : "POST", headers: { cookie: `${SESSION_COOKIE}=${token}`, "Content-Type": "application/json" }, ...(body !== undefined && { body: JSON.stringify(body) }) });
  return { annex, store, req };
}

describe("the nursery's ideas", () => {
  beforeEach(() => forgetAnnex());

  it("plants, marks sent and removes an idea in a session, and never shows one without it", async () => {
    const { annex, store, req } = await setup();
    const planted = (await (await postAnnex(req({ idea: { add: "  a pop-up\nfor concert tickets " } }), annex)).json()) as { ideas: Idea[] };
    expect(planted.ideas).toMatchObject([{ text: "a pop-up for concert tickets", issue: null }]);
    const id = planted.ideas[0]!.id;
    const open = (await (await getAnnex(new Request("https://ceo.test/api/annex"), annex)).json()) as Record<string, unknown>;
    expect(open).not.toHaveProperty("ideas");
    expect(JSON.stringify(open)).not.toContain("concert");
    expect(((await (await getAnnex(req(), annex)).json()) as { ideas: Idea[] }).ideas).toHaveLength(1);
    await postAnnex(req({ idea: { sent: id, issue: 1400 } }), annex);
    expect(store.state.ideas[0]?.issue).toBe(1400);
    // A pop-up's own change leaves the nursery alone.
    await postAnnex(req({ popup: "jobs", status: "ended" }), annex);
    expect(store.state.ideas).toHaveLength(1);
    await postAnnex(req({ idea: { remove: id } }), annex);
    expect(store.state.ideas).toEqual([]);
  });

  it("refuses a write with no session or from another site", async () => {
    const { annex, store, req } = await setup();
    const body = JSON.stringify({ idea: { add: "sneaky" } });
    expect((await postAnnex(new Request("https://ceo.test/api/annex", { method: "POST", body }), annex)).status).toBe(401);
    const cross = req({ idea: { add: "sneaky" } });
    cross.headers.set("origin", "https://elsewhere.test");
    expect((await postAnnex(cross, annex)).status).toBe(403);
    expect(store.state.ideas).toEqual([]);
  });

  it("holds a jar's worth each, and says why it refuses", () => {
    const full = Array.from({ length: MAX_IDEAS }, (_, i) => idea(i));
    expect(changeIdeas(full, { add: "one more" }, NOW, () => "x")).toEqual({ error: "nursery-full" });
    expect(changeIdeas([], { add: " \u0000 " }, NOW, () => "x")).toEqual({ error: "bad-idea" });
    expect(changeIdeas([], { remove: "i9" }, NOW, () => "x")).toEqual({ error: "no-idea" });
    expect(changeIdeas([idea(1)], { sent: "i1", issue: -4 }, NOW, () => "x")).toEqual({ error: "bad-idea" });
    const long = changeIdeas([], { add: "w".repeat(999) }, NOW, () => "x") as Idea[];
    expect(long[0]!.text).toHaveLength(MAX_IDEA_CHARS);
  });

  it("reads a stored nursery defensively", () => {
    const s = readState({ ideas: [idea(1), { id: "../x", text: "bad id" }, { id: "i2" }, idea(1), { ...idea(3), issue: "12" }, null] });
    expect(s.ideas.map((i) => [i.id, i.issue])).toEqual([
      ["i1", null],
      ["i3", null],
    ]);
  });
});
