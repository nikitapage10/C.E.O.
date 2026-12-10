import { describe, expect, it } from "vitest";
import { BOUNDARIES, EVAL_AREAS, OWASP_LLM, ROADMAP, ZONES } from "./model.ts";
import { CONNECTIONS } from "./connections.ts";
import { agentsOf, entityOf, evidenceIn, type Ref } from "./graph.ts";
import { scrub } from "../web/b2/showcase.ts";

describe("the Boiler Room's entity graph (#1341)", () => {
  it("opens every boundary, risk, roadmap item, eval, zone, integration and agent", () => {
    const refs: Ref[] = [
      ...BOUNDARIES.map((b) => ({ kind: "boundary" as const, id: b.id })),
      ...OWASP_LLM.map((r) => ({ kind: "risk" as const, id: r.id })),
      ...ROADMAP.map((r) => ({ kind: "roadmap" as const, id: r.id })),
      ...EVAL_AREAS.map((e) => ({ kind: "eval" as const, id: e.id })),
      ...Object.keys(ZONES).map((id) => ({ kind: "zone" as const, id })),
      ...CONNECTIONS.map((c) => ({ kind: "integration" as const, id: c.id })),
      ...agentsOf().map((a) => ({ kind: "agent" as const, id: a.id })),
    ];
    for (const r of refs) expect(entityOf(r), `${r.kind}:${r.id}`).not.toBeNull();
  });

  it("every link in every drawer leads somewhere that opens", () => {
    const ctx = { roomThreats: { boiler: ["TB6", "TB8"], foundry: ["TB3"] } };
    for (const a of agentsOf(ctx)) {
      const e = entityOf({ kind: "agent", id: a.id }, ctx)!;
      for (const s of e.sections) for (const it of s.items) if (it.ref && it.ref.kind !== "tool") expect(entityOf(it.ref, ctx), `${a.id} → ${it.ref.kind}:${it.ref.id}`).not.toBeNull();
    }
  });

  it("names only agents' boundaries that the threat model has", () => {
    const ids = new Set(BOUNDARIES.map((b) => b.id));
    for (const a of agentsOf()) for (const b of a.boundaries) expect(ids.has(b), `${a.id} ${b}`).toBe(true);
  });

  it("reads evidence from backticked paths and issue numbers", () => {
    const ev = evidenceIn("Passkey (`api/desk-auth.ts`, #132); `requireSession` only");
    expect(ev.map((e) => e.label)).toEqual(["api/desk-auth.ts", "Issue #132"]);
  });

  it("showcase mode swaps the home's brands for generic words", () => {
    expect(scrub("Google Tasks stopped answering", true)).toBe("Task list stopped answering");
    expect(scrub("Nikita's Roborock", true)).toBe("the owner's Robot vacuum");
    expect(scrub("Google Tasks", false)).toBe("Google Tasks");
  });
});
