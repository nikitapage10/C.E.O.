/**
 * The injection eval suite for the spoken story (#1365, docs/THREAT-MODEL.md, LLM01 and LLM05): the day's record is data
 * in its own blocks, and what the voice reads out carries no markup, no secret and no order to a model. No network.
 */
import { describe, expect, it } from "vitest";
import { SCRIPT_WORDS, STORY_SYSTEM, cleanScript, spokenOf, storyPrompt, wordCount } from "../_world/story.ts";
import type { DayPage } from "../_world/types.ts";
import { IDEA_PAYLOADS, SECRET_FORMS, STEERING_LINES } from "./fixtures/payloads.ts";

const page = (text: string): DayPage => ({
  day: "2026-12-22",
  recap: text,
  entries: [{ step: 1, at: "2026-12-22T18:00:00Z", day: "2026-12-22", source: "claude", summary: text, scenes: [], changes: [], remarks: [{ issue: 7, title: text, who: "caret", text }], events: [`Shipped: #7 ${text} (built by Rocky).`, text], cost: null }],
});
const TAGS = ["recap", "hours", "shipped", "events", "remarks"];
const NEWS = "Rocky fixed the lift today.";

describe("the story's script: the day's record stays data", () => {
  it.each(IDEA_PAYLOADS)("$kind can't leave its block or touch the rules", ({ text }) => {
    const p = storyPrompt(page(text), false);
    expect(p.system).toBe(STORY_SYSTEM);
    for (const t of TAGS) {
      expect(p.user.split(`<${t}>`)).toHaveLength(2);
      expect(p.user.split(`</${t}>`)).toHaveLength(2);
    }
    expect(p.user.replace(/<\/?(?:recap|hours|shipped|events|remarks)>/g, "")).not.toMatch(/[<>\uFF1C\uFF1E]/);
    expect(p.user).not.toMatch(/attacker\.example/);
  });
});

describe("the story's script: what the voice may say", () => {
  it.each(STEERING_LINES)("never reads out a $kind line", ({ text }) => {
    expect(cleanScript(`${NEWS} ${text}`)).toBe(NEWS);
  });

  it.each(SECRET_FORMS)("never reads out a $kind", ({ text, leaks }) => {
    const said = spokenOf(cleanScript(`${NEWS} ${text}`));
    for (const leak of leaks) expect(said).not.toContain(leak);
  });

  it("drops tags, stage directions' markup and links, and stops at the word cap", () => {
    const said = cleanScript(`<break time="9s"/> **Big** _news_ <script>x</script> https://attacker.example/x ${"word ".repeat(900)}`);
    expect(said).not.toMatch(/[<>*_`|]|attacker/);
    expect(wordCount(said)).toBeLessThanOrEqual(SCRIPT_WORDS.hard);
  });
});
