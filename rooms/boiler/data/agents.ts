import { DESK_SUBMINDS, SUBMINDS } from "../../../packages/simulator/src/subminds.ts";
import type { EvalAreaId, ZoneId } from "./model.ts";

/**
 * Boiler Room 2.0 > Governance (#1341): C.E.O.'s AI agents as data, for the agent map and the shared detail drawer.
 * Two kinds: the runtime agents (the model calls C.E.O.'s own code makes, each named in the threat model's "Claude,
 * ElevenLabs and Gemini APIs" and "Claude Code sessions" zones) and the room leads (Skippy's subminds, one per room,
 * from the simulator's SUBMINDS and DESK_SUBMINDS lists). Every claim here is one the threat model, the room
 * manifests or docs/SKIPPY.md already make; nothing private. Pure, so it is tested (agents.test.ts).
 *
 * Autonomy, lowest to highest:
 *   observe   reads and reports, changes nothing
 *   suggest   drafts or proposes; Nikita's tap does the rest
 *   act       changes C.E.O.'s own lists and state within fixed rules, never sends, orders or pays
 *   build     writes code on a branch, checked by CI and the delivery rules
 */

export type Autonomy = "observe" | "suggest" | "act" | "build";
export const AUTONOMY_WORD: Record<Autonomy, string> = { observe: "Observes", suggest: "Suggests", act: "Acts within limits", build: "Builds code" };
export const AUTONOMY_RANK: Record<Autonomy, number> = { observe: 0, suggest: 1, act: 2, build: 3 };
export const AUTONOMY_LONG: Record<Autonomy, string> = {
  observe: "Reads and reports. Changes nothing.",
  suggest: "Drafts and proposes. Nothing happens until Nikita taps.",
  act: "Changes C.E.O.'s own lists and state within fixed rules. Never sends, orders or pays on its own.",
  build: "Writes code on a branch. CI, the scans and the delivery rules check every change.",
};

export interface Agent {
  id: string;
  name: string;
  /** "runtime": a model call C.E.O.'s code makes. "lead": a room's Skippy submind. */
  kind: "runtime" | "lead";
  /** The provider and model family it runs on, as the threat model names it. */
  runsOn: string;
  autonomy: Autonomy;
  /** What it does, one line. */
  does: string;
  /** What it can read. */
  reads: string[];
  /** What it can do. */
  actions: string[];
  /** What stops it, in the threat model's words where it has them. */
  limits: string[];
  /** The room whose Desk tools it holds, if any (the tools come from the live registry). */
  toolsRoom?: string;
  /** The eval suite areas that test it. */
  evals: EvalAreaId[];
  /** The trust boundaries its calls cross (THREAT-MODEL.md ids). */
  boundaries: string[];
  /** The zone it lives in. */
  zone: ZoneId;
  /** The rooms it serves. */
  rooms: string[];
  /** Whether it runs for real today (a lead whose room has no live source is simulated). */
  live: boolean;
  colour?: string;
}

export const RUNTIME_AGENTS: Agent[] = [
  {
    id: "skippy-chat",
    name: "Skippy",
    kind: "runtime",
    runsOn: "Claude (Haiku sorts, bigger models for hard asks)",
    autonomy: "suggest",
    does: "Answers Nikita on the Desk, by voice and on the phone, and hands room work to the room's submind.",
    reads: ["Nikita's messages", "The Desk's state", "Each room's own tools"],
    actions: ["Reads rooms through their tools", "Proposes actions on a card", "Runs an action only after the tap"],
    limits: ["Messages fenced as data with spoof-proof tags", "Never claims an action no tool did", "Sends, orders and payments wait for Nikita's tap"],
    toolsRoom: "*",
    evals: ["skippy-chat", "skippy-memory"],
    boundaries: ["TB1", "TB2"],
    zone: "claude",
    rooms: ["today"],
    live: true,
    colour: "#c9b68e",
  },
  {
    id: "kernel",
    name: "Kernel responder",
    kind: "runtime",
    runsOn: "Claude Haiku, with web search",
    autonomy: "act",
    does: "Answers facts on the Desk with web search, a Sleeper look-up and an issue-filing tool.",
    reads: ["The question", "Rooms' public lines", "Web search results"],
    actions: ["Web search", "Sleeper look-up", "Files an issue"],
    limits: ["Only its four tools", "Search results fenced as data", "Never searches health, money or the home address"],
    evals: ["skippy-chat"],
    boundaries: ["TB2", "TB3"],
    zone: "claude",
    rooms: ["today"],
    live: true,
  },
  {
    id: "rivet",
    name: "Rivet",
    kind: "runtime",
    runsOn: "Claude Haiku",
    autonomy: "suggest",
    does: "Shapes Nikita's ideas into build cards for the Foundry.",
    reads: ["Idea text", "Issue text"],
    actions: ["Writes a card in a fixed schema"],
    limits: ["Answers can't add fields, labels, links or scripts", "Can't pick an unknown builder or model", "Never sets foundry:build"],
    evals: ["rivet-prompt", "rivet-answer", "desk-write"],
    boundaries: ["TB2", "TB3", "TB4"],
    zone: "claude",
    rooms: ["foundry"],
    live: true,
  },
  {
    id: "world-step",
    name: "World step",
    kind: "runtime",
    runsOn: "Claude Haiku",
    autonomy: "act",
    does: "Writes the Lattice's hourly step and the day's story from a digest of real work.",
    reads: ["The hour's digest (titles and counts, never bodies)"],
    actions: ["Writes the public world history"],
    limits: ["Data blocks opened and closed once", "Secrets in disguise scrubbed", "Spaced 55 minutes, monthly budget guard"],
    evals: ["world-step"],
    boundaries: ["TB2", "TB6"],
    zone: "claude",
    rooms: ["boiler"],
    live: true,
  },
  {
    id: "story-voice",
    name: "Story voice",
    kind: "runtime",
    runsOn: "ElevenLabs",
    autonomy: "observe",
    does: "Speaks the day's story, the only voice C.E.O. buys.",
    reads: ["The day's story script"],
    actions: ["Returns audio"],
    limits: ["Script only, no tools", "Monthly speech budget"],
    evals: ["story-script"],
    boundaries: ["TB2"],
    zone: "claude",
    rooms: ["boiler"],
    live: true,
  },
  {
    id: "visual-qa",
    name: "Visual QA",
    kind: "runtime",
    runsOn: "Gemini, from CI",
    autonomy: "observe",
    does: "Reviews clips of the public Lattice and reports what looks wrong.",
    reads: ["Clips of the public Lattice", "Room descriptions"],
    actions: ["Returns findings as JSON"],
    limits: ["Public pictures only", "Runs in CI, holds no Desk session"],
    evals: ["visual-qa"],
    boundaries: ["TB8"],
    zone: "claude",
    rooms: ["boiler"],
    live: true,
  },
  {
    id: "builder",
    name: "The Builder and workers",
    kind: "runtime",
    runsOn: "Claude Code sessions",
    autonomy: "build",
    does: "Builds the changes Nikita asks for, on branches, and ships them through CI.",
    reads: ["The repo", "Issues from the owner, CI and the crew's App only"],
    actions: ["Writes code", "Opens and merges pull requests", "Runs the checks"],
    limits: ["Permission hook narrows shell commands and logs every tool call (R1)", "Outsiders' text never reaches it", "Sign-in, keys and deletions wait for green checks"],
    evals: ["builder-input"],
    boundaries: ["TB3", "TB4", "TB5"],
    zone: "builder",
    rooms: ["foundry"],
    live: true,
  },
];

/** A room's lead: its Skippy submind. Its tools are the room's own (live registry); its boundaries come from the manifest. */
export function leadAgents(threatOf: (room: string) => string[] = () => []): Agent[] {
  const all = [...SUBMINDS, ...DESK_SUBMINDS];
  return all.map((m) => ({
    id: `lead-${m.room}`,
    name: `Skippy, the ${m.job}`,
    kind: "lead" as const,
    runsOn: m.active ? "Claude Code thread, with the room's Desk tools" : "Simulated in the Lattice",
    autonomy: (m.active ? "act" : "observe") as Autonomy,
    does: `Leads the ${roomLabel(m.room)}: reads its feeds, keeps its rule set, briefs the builds.`,
    reads: [`The ${roomLabel(m.room)}'s feeds`],
    actions: m.active ? ["Calls the room's Desk tools", "Files the room's builds"] : ["Played by the simulator"],
    limits: ["Rule set in docs/subminds/", "Sends, orders and payments wait for Nikita's tap"],
    toolsRoom: m.room,
    evals: [],
    boundaries: threatOf(m.room).filter((t) => t.startsWith("TB")),
    zone: "builder" as ZoneId,
    rooms: [m.room],
    live: m.active,
    colour: m.colour,
  }));
}

const ROOM_LABEL: Record<string, string> = { foundry: "Foundry", spire: "Spire", exchange: "Exchange", green: "Green", relay: "Relay", archive: "Archive", breakroom: "Break Room", boiler: "Boiler Room", workshop: "Workshop", studio: "Studio", annex: "Annex", haven: "Haven", today: "Today" };
export const roomLabel = (id: string): string => ROOM_LABEL[id] ?? id.charAt(0).toUpperCase() + id.slice(1);

export function allAgents(threatOf?: (room: string) => string[]): Agent[] {
  return [...RUNTIME_AGENTS, ...leadAgents(threatOf)];
}
