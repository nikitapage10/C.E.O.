import type { RoomTool } from "@ceo/engine/tools";

/** What Skippy can do with the check-in on Home (#1394): mark what gave Nikita something or took it, and read the marks. Data only; the executors are in api/_skippy/agent/tools.ts. */
export const TOOLS: readonly RoomTool[] = [
  {
    name: "feel_mark",
    room: "home",
    title: "Mark the line",
    description:
      "Mark on Nikita's day that something gave him energy or took it, when he says so himself about something that has happened: \"that call wiped me out\", \"dinner was great\", \"the gym really helped\". Only for how a part of his own day left him. Never for opinions (\"that movie is great\"), jokes, plans still to come, his health, or a guess from his tone, and never ask him for one. When he tells you it was wrong (\"scratch that\"), call it with undo.",
    input: {
      type: "object",
      properties: {
        way: { type: "string", enum: ["gave", "took"], description: "Whether it gave him something or took something" },
        what: { type: "string", maxLength: 80, description: "What it was, in a few plain words, as his calendar calls it if you know (\"Call with the label\")" },
        at: { type: "string", description: "When it was, HH:MM on a 24-hour clock, if he said or his calendar says; leave out for just now" },
        yesterday: { type: "boolean", description: "True when it was yesterday" },
        word: { type: "string", enum: ["Fun", "Calm", "Proud", "Excited", "Tired", "Tense", "Bored", "Sad"], description: "Only when it clearly fits what he said: the first four go with gave, the rest with took" },
        undo: { type: "boolean", description: "True to take off the last mark you made" },
      },
      required: [],
      additionalProperties: false,
    },
    effect: "write",
  },
  {
    name: "feel_read",
    room: "home",
    title: "Read his marks",
    description:
      "What Nikita marked as giving him something or taking it, by day. Call it when he asks how his day or week went, what wears him out or what lifts him, and before you help him plan a day or a week: then you may say once what things like it did before, and you move nothing because of it. Say how many marks an answer rests on, and that it is too early to tell when there are fewer than eight of a kind. Never call it a diagnosis.",
    input: { type: "object", properties: { days: { type: "integer", description: "How many days back, 14 when left out, 60 at most" } }, required: [], additionalProperties: false },
    effect: "read",
  },
];
