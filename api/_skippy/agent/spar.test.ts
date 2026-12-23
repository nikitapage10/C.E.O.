import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { MemoryChatLedger } from "../budget.ts";
import type { Note } from "./notes.ts";
import { SPAR_ASKS, spar } from "./spar.ts";

const NOW = Date.parse("2026-12-23T12:00:00Z");
const reply = (body: unknown) => ({ content: [{ type: "text", text: JSON.stringify(body) }], usage: { input_tokens: 900, output_tokens: 200 } }) as unknown as Anthropic.Message;
const ROUND = { about: "how long", a: { text: "Tacos.", rule: "Keep everyday answers to one sentence." }, b: { text: "Tacos, you magnificent creature of habit. Again.", rule: "Add a jab to everyday answers." } };
const RULE: Note = { id: "n000000000001", kind: "rule", text: "Never read me the time", at: new Date(NOW).toISOString() } as Note;

describe("sparring", () => {
  it("answers a sample ask two ways, knowing the rules he already has, under Skippy's month", async () => {
    const ledger = new MemoryChatLedger();
    const seen: Anthropic.MessageCreateParamsNonStreaming[] = [];
    const got = await spar({ ledger, spent: async () => 0, env: {}, now: NOW, pick: () => 0, call: async (p) => (seen.push(p), reply(ROUND)) }, "Likes things bold.", [RULE]);
    expect(got).toEqual({ ok: true, round: { ask: SPAR_ASKS[0], ...ROUND } });
    const sent = JSON.stringify(seen[0]!.messages);
    expect(sent).toContain("Never read me the time");
    expect(sent).toContain("Likes things bold.");
    expect(JSON.stringify(ledger.spend)).toMatch(/"spar":0\.\d+/);
  });

  it("takes his own line, and stops when the month is spent or the answer is no round", async () => {
    const deps = { ledger: new MemoryChatLedger(), spent: async () => 0, env: {}, now: NOW, call: async () => reply(ROUND) };
    expect(await spar(deps, "", [], "  What's the plan for Saturday?  ")).toMatchObject({ ok: true, round: { ask: "What's the plan for Saturday?" } });
    expect(await spar({ ...deps, spent: async () => 60 }, "", [])).toEqual({ ok: false, why: "capped" });
    expect(await spar({ ...deps, call: async () => reply({ about: "x", a: { text: "", rule: "" }, b: ROUND.b }) }, "", [])).toEqual({ ok: false, why: "failed" });
  });
});
