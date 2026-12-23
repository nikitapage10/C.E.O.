import type { RoomTool } from "@ceo/engine/tools";

/** The Boiler Room's tools for Skippy (#646): its pipes, read-only, and his Cortex (2026-12-23): Nikita's rules and requests. Data only. */
export const TOOLS: readonly RoomTool[] = [
  {
    name: "boiler_pipes",
    room: "boiler",
    title: "Read the Boiler Room",
    description: "Read the Boiler Room's pipes: which of C.E.O.'s reads are answering, main's last checks and deploys, and how old the world step is.",
    input: { type: "object", properties: {}, required: [], additionalProperties: false },
    effect: "read",
  },
  {
    name: "skippy_notes",
    room: "boiler",
    title: "Read your rules and requests",
    description: "Read back the rules Nikita gave you and the requests waiting to be built, when he asks what rules you have or what is on your list to learn. The rules are already in what you know; this lists them word for word.",
    input: { type: "object", properties: {}, required: [], additionalProperties: false },
    effect: "read",
  },
  {
    name: "skippy_note",
    room: "boiler",
    title: "Set a rule or a request",
    description:
      "Write down something about you, Skippy. kind \"rule\": how he wants you to behave from now on (\"new rule: one sentence in the mornings\", \"stop saying…\", \"always…\"); it is on at once. kind \"request\": something you can't do yet or should do better (\"I wish you could…\", \"you should be able to…\", or an ask none of your tools can do that he wants done in future); it is kept privately to be built. Not for facts about him (remember), nor when he says to build, fix or change C.E.O. itself now (implement_it). action \"remove\" drops one by its words. Say back in a few words what you wrote; never say a request is built.",
    input: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["add", "remove"], description: "Add one or take one off." },
        kind: { type: "string", enum: ["rule", "request"], description: "How to behave, or something to be built." },
        text: { type: "string", maxLength: 280, description: "One plain sentence, close to his own words." },
      },
      required: ["action", "kind", "text"],
      additionalProperties: false,
    },
    effect: "write",
  },
];
