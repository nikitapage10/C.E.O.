import { afterEach, describe, expect, it, vi } from "vitest";
import { addNote, kindOf, loadCortex, secs, settleFact, timeline, typicalMs, useCortex } from "./cortex.ts";

/** The Cortex page's data (2026-12-23). Every fact, rule and time here is made up. */
const FACT = { id: "f000000000001", text: "Prefers the window seat", topic: "travel", source: "distiller", at: "2026-12-22T00:00:00Z", sure: false };
function serve(routes: Record<string, (body: Record<string, unknown> | null) => [number, object]>) {
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
    const [status, body] = routes[path]!(init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null);
    return new Response(JSON.stringify(body), { status });
  });
}
afterEach(() => {
  vi.unstubAllGlobals();
  useCortex.setState({ status: "idle", mind: null, said: "" });
});

describe("the Cortex page's data", () => {
  it("shows nothing signed out", async () => {
    serve({ "/api/skippy-memory": () => [401, {}], "/api/skippy-cortex": () => [401, {}], "/api/skippy-spend": () => [401, {}] });
    await loadCortex();
    expect(useCortex.getState()).toMatchObject({ status: "signed-out", mind: null });
  });

  it("opens without the spend, settles a fact, and says why a rule wasn't kept", async () => {
    serve({
      "/api/skippy-memory": (b) => (b ? [200, { ok: true, fact: { ...FACT, text: b.text, sure: true } }] : [200, { core: "Likes bold.", facts: [FACT], pages: [] }]),
      "/api/skippy-cortex": (b) => (!b ? [200, { traces: [], notes: [], tools: [] }] : /\$/.test(String(b.text)) ? [422, { error: "refused", why: "money" }] : [200, { ok: true, note: { id: "n000000000001", kind: b.kind, text: b.text, at: FACT.at } }]),
      "/api/skippy-spend": () => [502, {}],
    });
    await loadCortex();
    expect(useCortex.getState()).toMatchObject({ status: "ready", mind: { core: "Likes bold.", spend: null } });
    expect(await settleFact(FACT.id, "Prefers the aisle seat")).toBe(true);
    expect(useCortex.getState().mind!.facts).toEqual([{ ...FACT, text: "Prefers the aisle seat", sure: true }]);
    expect(await addNote("rule", "Say I owe $4")).toBe(false);
    expect(useCortex.getState().said).toBe("Not kept: it's about money.");
    expect(await addNote("rule", "Be brief")).toBe(true);
    expect(useCortex.getState().mind!.notes.map((n) => n.text)).toEqual(["Be brief"]);
  });

  it("reads the times: the middle answer, and each step where it fell", () => {
    expect([typicalMs([]), typicalMs([{ ms: 900 }, { ms: 60_000 }, { ms: 1_100 }]), typicalMs([{ ms: 1_000 }, { ms: 2_000 }])]).toEqual([null, 1_100, 1_500]);
    const step = (ms: number) => ({ kind: "tool" as const, name: "A tool", ms, ok: true });
    expect(timeline({ ms: 1_000, steps: [step(250), step(500)] }).map((x) => [x.from, x.share])).toEqual([[0, 0.25], [0.25, 0.5]]);
    expect([secs(40), secs(1_240), secs(12_400)]).toEqual(["0.1s", "1.2s", "12s"]);
  });

  it("tells a thing to build from a rule", () => {
    expect(["I wish you could dim the bar", "could you learn to order filters", "never read me the time", "keep it short", "stop asking if I want more, can you"].map(kindOf)).toEqual(["request", "request", "rule", "rule", "rule"]);
  });
});
