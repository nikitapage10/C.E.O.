import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { MemoryChatLedger } from "../budget.ts";
import { DISTILL_MODEL, distill } from "./distill.ts";
import { MemoryMemory, coreBlock } from "./memory.ts";

const NOW = Date.parse("2026-11-13T11:00:00Z");
const reply = (body: unknown) => ({ content: [{ type: "text", text: JSON.stringify(body) }], usage: { input_tokens: 2000, output_tokens: 300 } }) as unknown as Anthropic.Message;

async function withTurns() {
  const memory = new MemoryMemory();
  await memory.setCore("Nikita lives near Denver.");
  await memory.journal({ at: "", via: "talk", q: "I'm thinking about moving into product management", a: "Bold, monkey." }, NOW - 3_600_000);
  await memory.journal({ at: "", via: "desk", q: "My trainer says I'm close to my goal", a: "Impressive." }, NOW - 1_800_000);
  return memory;
}

describe("Skippy learns from conversations (#1126)", () => {
  it("keeps new facts, a refreshed card and things to ask, refusing what memory never keeps", async () => {
    const memory = await withTurns();
    const ledger = new MemoryChatLedger();
    const seen: Anthropic.MessageCreateParamsNonStreaming[] = [];
    const got = await distill({
      memory,
      ledger,
      spent: async () => 0,
      env: {},
      now: NOW,
      call: async (p) => {
        seen.push(p);
        return reply({
          facts: [
            { text: "Nikita is thinking about moving into product management.", topic: "work" },
            { text: "Nikita earns $200,000 a year.", topic: "money" },
          ],
          core: "Nikita lives near Denver and is eyeing product management.",
          pages: [],
          recent: "",
          curious: ["What draws you to product over audit?"],
        });
      },
    });
    expect(got).toMatchObject({ state: "learned", facts: 1, refused: 1, core: true, curious: 1 });
    expect(seen[0]!.model).toBe(DISTILL_MODEL);
    expect(JSON.stringify(seen[0]!.messages)).toContain("product management");
    const m = await memory.load();
    expect(m.facts.map((f) => [f.text, f.source])).toEqual([["Nikita is thinking about moving into product management.", "distiller"]]);
    expect(m.core).toMatch(/product management/);
    expect(coreBlock(m)).toMatch(/Things you'd like to learn about him.*product over audit/);
    expect(m.distilledAt).toBeTruthy();
    expect((await ledger.load()) as object).not.toEqual({});
  });

  it("offers lessons from the conversations as suggestions, never as rules", async () => {
    const memory = await withTurns();
    const kept: [string, string][] = [];
    let asked = "";
    const notes = {
      list: async () => [{ id: "n000000000001", kind: "rule" as const, text: "Sample rule", at: new Date(NOW).toISOString() }],
      add: async (kind: string, text: string) => (kept.push([kind, text]), { ok: true as const, had: false, note: { id: "n000000000002", kind: "lesson" as const, text, at: new Date(NOW).toISOString() } }),
    };
    const call = async (p: { messages: { content: unknown }[] }) => ((asked = String(p.messages[0]?.content)), reply({ facts: [], core: "", pages: [], recent: "", curious: [], lessons: ["Give the link when a step needs a page", "Second", "Third", "Fourth"] }));
    const got = await distill({ memory, ledger: new MemoryChatLedger(), env: {}, now: NOW, call: call as never, spent: async () => 0, notes: notes as never });
    expect(got).toMatchObject({ state: "learned", lessons: 3 });
    expect(kept.map(([k]) => k)).toEqual(["lesson", "lesson", "lesson"]);
    expect(asked).toContain("<rules>\n- Sample rule");
  });

  it("calls no model on a night with nothing new, or when Skippy's month is spent", async () => {
    const memory = await withTurns();
    let calls = 0;
    const call = async () => {
      calls++;
      return reply({ facts: [], core: "", pages: [], recent: "", curious: [] });
    };
    const base = { memory, ledger: new MemoryChatLedger(), env: {}, now: NOW, call };
    expect(await distill({ ...base, spent: async () => 1_000 })).toEqual({ state: "capped" });
    expect(await distill({ ...base, spent: async () => 0 })).toMatchObject({ state: "learned", facts: 0, core: false });
    expect(await distill({ ...base, spent: async () => 0 })).toEqual({ state: "nothing-new" });
    expect(calls).toBe(1);
  });

  it("writes notebook pages and the last few days, never over a page that isn't its own", async () => {
    const memory = await withTurns();
    await memory.putPage({ title: "Career", topic: "work", summary: "From the project.", body: "Audit background.", source: "project" }, NOW - 86_400_000);
    await memory.putPage({ title: "Gym routine", topic: "fitness", summary: "Trains with a coach.", body: "Lifts twice a week.", source: "distiller" }, NOW - 86_400_000);
    const seen: Anthropic.MessageCreateParamsNonStreaming[] = [];
    const got = await distill({
      memory,
      ledger: new MemoryChatLedger(),
      spent: async () => 0,
      env: {},
      now: NOW,
      call: async (p) => {
        seen.push(p);
        return reply({
          facts: [],
          core: "",
          pages: [
            { title: "Gym routine", topic: "fitness", summary: "Trains with a coach, close to his goal.", body: "Lifts twice a week.\nHis trainer says he is close to his goal." },
            { title: "Career", topic: "work", summary: "Rewritten.", body: "Something else entirely." },
            { title: "Moving into product", topic: "goals", summary: "Wants to move into product management.", body: "Thinking about product management (seems early)." },
            { title: "Pay", topic: "work", summary: "What he earns.", body: "His salary is $200,000." },
          ],
          recent: "He talked about moving into product management and his progress at the gym.",
          curious: [],
        });
      },
    });
    expect(got).toMatchObject({ state: "learned", pages: 2, refused: 1, recent: true });
    const sent = JSON.stringify(seen[0]!.messages);
    expect(sent).toContain("Lifts twice a week.");
    expect(sent).not.toContain("Audit background.");
    const m = await memory.load();
    expect(m.pages.find((p) => p.title === "Career")).toMatchObject({ source: "project", body: "Audit background." });
    expect(m.pages.find((p) => p.title === "Gym routine")?.body).toMatch(/close to his goal/);
    expect(m.pages.some((p) => p.title === "Pay")).toBe(false);
    const block = coreBlock(m);
    expect(block).toMatch(/His goals[^]*Moving into product: Thinking about product management/);
    expect(block).toMatch(/The last few days[^]*progress at the gym/);
    expect(block).toMatch(/fitness: Gym routine \[p[0-9a-f]{12}\]/);
  });

  it("waits for the conversation to go quiet before the upkeep reads it", async () => {
    const memory = await withTurns();
    const deps = { memory, ledger: new MemoryChatLedger(), spent: async () => 0, env: {}, call: async () => reply({ facts: [], core: "", pages: [], recent: "", curious: [] }) };
    expect(await distill({ ...deps, now: NOW - 1_500_000, quietMs: 20 * 60_000 })).toEqual({ state: "talking" });
    expect(await distill({ ...deps, now: NOW, quietMs: 20 * 60_000 })).toMatchObject({ state: "learned" });
    expect(await distill({ ...deps, now: NOW + 60_000, quietMs: 20 * 60_000 })).toEqual({ state: "nothing-new" });
  });
});
