/**
 * Sparring (Nikita, 2026-12-23: "a training section, an area where I could train like specific responses I want,
 * styles, and it should be in like a fun, playful manner"). On the Cortex page Skippy takes one sample ask and answers
 * it two ways that differ in one thing about his style; Nikita taps the one he likes, and what it stands for becomes
 * one of his rules (./notes.ts), carried into every answer from then on.
 *
 * One small model call a round (Claude Sonnet, low effort), under Skippy's month like everything else he does
 * (part "spar" in the chat's ledger), skipped when the month is spent. The round reads his core card and the rules he
 * already has, so it spars over what isn't settled yet. Nothing is kept from a round but the rule he picks, which goes
 * through the rules' own checks when the page saves it.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import Anthropic from "@anthropic-ai/sdk";
import { costOf, plainLine, type Usage } from "../../foundry.js";
import { meteredFetch } from "../../_usage/meter.js";
import { canChat, skippyBudget, SONNET_PRICE, type ChatLedger } from "../budget.js";
import { SKIPPY_PROMPT, unfenceChat } from "../prompt.js";
import type { Note } from "./notes.js";

export const SPAR_MODEL = "claude-sonnet-5-6";
export const SPAR_CEILING_USD = 0.05;
export const ASK_MAX = 200;
export const ANSWER_MAX = 500;
export const RULE_MAX = 160;

/** What he gets thrown when Nikita doesn't throw his own: everyday asks of every kind, all made up. */
export const SPAR_ASKS = [
  "What's for dinner tonight?",
  "Who won the game last night?",
  "I slept terribly. Good morning, I guess.",
  "Is it going to rain tomorrow?",
  "Remind me why I started this project.",
  "Turn the lights down a bit.",
  "I can't decide between the gym and the couch.",
  "What should I cook for six people on Saturday?",
  "Tell me something interesting.",
  "The build failed again.",
  "Add oat milk to the list.",
  "How long does it take to drive to the mountains?",
  "I just finished a big piece of work.",
  "What am I forgetting today?",
  "Explain how a heat pump works.",
  "Should I buy the expensive one or the cheap one?",
] as const;

export const SPAR_SCHEMA = {
  type: "object",
  properties: {
    about: { type: "string" },
    a: { type: "object", properties: { text: { type: "string" }, rule: { type: "string" } }, required: ["text", "rule"], additionalProperties: false },
    b: { type: "object", properties: { text: { type: "string" }, rule: { type: "string" } }, required: ["text", "rule"], additionalProperties: false },
  },
  required: ["about", "a", "b"],
  additionalProperties: false,
} as const;

export const SPAR_PROMPT = `This is a sparring round: Nikita is training how you talk. You get one sample ask in <ask>. Answer it twice, as yourself, in two ways that differ in exactly ONE thing about your style that his rules in <rules> don't settle yet: how long, how sarcastic, how much lore, how warm, how much detail, whether you ask something back, whether you joke first or answer first, how you handle bad news, how you start. Follow every rule he already has in both answers. Make the two clearly different, so the choice is easy. The sample ask is pretend: invent harmless details instead of using tools, and never bring in money, health or anything private.
Answer in JSON:
- "about": the one thing this round is about, in two to four plain words ("how long", "sarcasm", "asking back").
- "a" and "b": each with "text" (the answer, as you would say it, at most ${ANSWER_MAX} characters) and "rule" (what picking it would teach you, as one short standing instruction to yourself that works for any ask, not only this one: "Keep everyday answers to one sentence.", "Lead with the answer, joke after.").`;

export interface Round {
  ask: string;
  about: string;
  a: { text: string; rule: string };
  b: { text: string; rule: string };
}

export interface SparDeps {
  call: (params: Anthropic.MessageCreateParamsNonStreaming) => Promise<Anthropic.Message>;
  ledger: ChatLedger;
  spent: () => Promise<number>;
  env: Record<string, string | undefined>;
  now: number;
  /** Picks the sample ask; the tests pass their own. */
  pick?: () => number;
}

export type SparResult = { ok: true; round: Round } | { ok: false; why: "capped" | "failed" };

const side = (v: unknown): { text: string; rule: string } | null => {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const text = typeof o.text === "string" ? o.text.replace(/\s+/g, " ").trim().slice(0, ANSWER_MAX) : "";
  const rule = typeof o.rule === "string" ? plainLine(o.rule, RULE_MAX) : "";
  return text && rule ? { text, rule } : null;
};

/** One round: the ask (his own, or one of the samples), and Skippy's two ways of answering it. */
export async function spar(d: SparDeps, core: string, notes: readonly Note[], asked?: string): Promise<SparResult> {
  if (!canChat(await d.spent(), skippyBudget(d.env.SKIPPY_BUDGET_USD), SPAR_CEILING_USD)) return { ok: false, why: "capped" };
  const ask = plainLine(asked ?? "", ASK_MAX) || SPAR_ASKS[Math.floor((d.pick?.() ?? Math.random()) * SPAR_ASKS.length) % SPAR_ASKS.length]!;
  const rules = notes.filter((n) => n.kind === "rule").map((n) => `- ${unfenceChat(n.text)}`).join("\n") || "(none yet)";
  let res: Anthropic.Message;
  try {
    res = await d.call({
      model: SPAR_MODEL,
      max_tokens: 1_200,
      output_config: { effort: "low", format: { type: "json_schema", schema: SPAR_SCHEMA } },
      system: `${SKIPPY_PROMPT.split("\n\n")[0]}\n\n${SPAR_PROMPT}`,
      messages: [{ role: "user", content: `<core>\n${unfenceChat(core) || "(empty)"}\n</core>\n<rules>\n${rules}\n</rules>\n<ask>\n${unfenceChat(ask)}\n</ask>` }],
    } as Anthropic.MessageCreateParamsNonStreaming);
  } catch {
    return { ok: false, why: "failed" };
  }
  const u = res.usage as Usage;
  const usd = costOf(u, SONNET_PRICE);
  await d.ledger.add(d.now, u, usd, { spar: usd }).catch(() => undefined);
  try {
    const got = JSON.parse(res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("")) as Record<string, unknown>;
    const a = side(got.a);
    const b = side(got.b);
    if (!a || !b) return { ok: false, why: "failed" };
    return { ok: true, round: { ask, about: plainLine(String(got.about ?? ""), 40) || "style", a, b } };
  } catch {
    return { ok: false, why: "failed" };
  }
}

/** The live client: the Azure copy's Claude key. */
export function sparModel(key: string): SparDeps["call"] {
  const client = new Anthropic({ apiKey: key, timeout: 30_000, maxRetries: 1, fetch: meteredFetch("skippy.spar") });
  return (params) => client.messages.create(params);
}
