import type { RoomTool } from "@ceo/engine/tools";

/** What Skippy can do in the Spire (#1374): read the business ideas, and write one down or fill it in. Data only; the executors are in api/_skippy/agent/tools.ts. */
export const TOOLS: readonly RoomTool[] = [
  {
    name: "spire_ideas",
    room: "spire",
    title: "Read the business ideas",
    description:
      "Nikita's business ideas in the Spire: each one, whether it is only an idea, being tried, running or set aside, and what is known of its cost to try, its first step and what would end it. Any \"what ideas do I have\", \"where were we with the print shop\": call this before shaping one with him.",
    input: { type: "object", properties: {}, required: [], additionalProperties: false },
    effect: "read",
  },
  {
    name: "spire_idea",
    room: "spire",
    title: "Write down a business idea",
    description:
      "Put a business idea on the Spire's list when Nikita says he has one, or fill in one that is there (use its exact title). Give only what he said or agreed to, never a number you made up: a cost is his, or one looked up for him.",
    input: {
      type: "object",
      properties: {
        title: { type: "string", description: "The idea in a few words" },
        pitch: { type: "string", description: "What it is and who would pay for it, a sentence or two" },
        cost: { type: "string", description: "What it costs to try, in money and time" },
        first: { type: "string", description: "The first small step" },
        kill: { type: "string", description: "What would show it isn't worth going on with" },
        stage: { type: "string", enum: ["spark", "test", "run", "shelf"], description: "spark: an idea; test: he is trying it; run: it is running; shelf: set aside" },
      },
      required: ["title"],
      additionalProperties: false,
    },
    effect: "write",
  },
];
