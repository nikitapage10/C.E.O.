import type { LinkState } from "../../../apps/world/src/systems.ts";
import { CONNECTIONS } from "./connections.ts";
import type { GEdge, GNode, GState, FlowId, Flow } from "./systemsGraph.ts";

/**
 * Boiler Room 2.0 > Map (#1341): the topology the Map draws. Every part and every connection the Desk has, as one
 * network: the parts and flows the live systems model knows (systemsGraph.ts), plus the ones it draws inside other
 * rooms' pages (GitHub's checks and queue, Skippy's chat and room voice, the Studio's YouTube upload, the Haven's
 * lights and DoorDash, the Azure template, the Key Vault and the keys it hands out). The structure is fixed here; every
 * state is read live: a part's or connection's state comes from the systems model when it knows it, else from that
 * service's own link, else from the parts it joins. Nothing here is sample data.
 */

export type TopoState = "ok" | "late" | "leak" | "off";
export interface TopoNodeSpec { id: string; l: string; s: string; k: string; room?: string }
export interface TopoEdgeSpec { a: string; b: string; l?: string; t?: "auth" }
export interface TopoNode extends TopoNodeSpec { st: "ok" | "off" }
export interface TopoEdge { a: string; b: string; l: string; st: TopoState; t: "flow" | "auth" }
export interface TopoInfo { kinds: string[]; how: string; auth: string; when: string }
export interface Topology { nodes: TopoNode[]; edges: TopoEdge[]; info: Record<string, TopoInfo> }

const FROM_G: Record<GState, TopoState> = { ok: "ok", run: "late", wait: "off", bad: "leak" };
const FROM_LINK: Record<LinkState, TopoState> = { ok: "ok", slow: "late", off: "off", down: "leak" };
const RANK: Record<TopoState, number> = { off: 0, ok: 1, late: 2, leak: 3 };

export const TOPO_NODES: TopoNodeSpec[] = [
  { id: "you", l: "Nikita", s: "you", k: "person" },
  { id: "desk", l: "Desk", s: "this page", k: "service" },
  { id: "phone", l: "Your phone", s: "Web Push pings", k: "service" },
  { id: "mac", l: "MacBook", s: "switched off", k: "store" },
  { id: "foundry", l: "Foundry", s: "the coding crew", k: "room", room: "foundry" },
  { id: "boiler", l: "Boiler Room", s: "the world clock", k: "room", room: "boiler" },
  { id: "archive", l: "Archive", s: "the day story", k: "room", room: "archive" },
  { id: "relay", l: "Relay", s: "email is live", k: "room", room: "relay" },
  { id: "github", l: "GitHub", s: "issues, checks, Actions", k: "service" },
  { id: "claudecode", l: "Claude Code", s: "the Builder's thread", k: "agent" },
  { id: "claude", l: "Claude API", s: "Haiku · Sonnet · Opus", k: "service" },
  { id: "gemini", l: "Gemini", s: "Visual QA", k: "service" },
  { id: "vercel", l: "Azure", s: "Static Web App + Functions", k: "service" },
  { id: "blob", l: "Azure Blob", s: "ceo-state, private", k: "store" },
  { id: "lattice", l: "The Lattice", s: "public", k: "service" },
  { id: "bluebubbles", l: "BlueBubbles", s: "switched off", k: "service" },
  { id: "openai", l: "Claude", s: "texts, switched off", k: "service" },
  { id: "cron", l: "GitHub Actions", s: "at :05 hourly", k: "service" },
  { id: "doorbell", l: "The doorbell", s: "every 10 min", k: "service" },
  { id: "step", l: "World step", s: "/api/world-step", k: "service" },
  { id: "worldstate", l: "World state", s: "Azure Blob (ceo-state)", k: "store" },
  { id: "clock", l: "World clock", s: "on time", k: "service" },
  { id: "midnight", l: "Every 5 hours", s: "and after midnight", k: "service" },
  { id: "history", l: "World history", s: "the public Chronicle", k: "store" },
  { id: "script", l: "Story script", s: "scrubbed", k: "service" },
  { id: "speech", l: "ElevenLabs speech", s: "the story voice", k: "service" },
  { id: "talk", l: "Talk to Skippy", s: "live calls with Skippy", k: "agent" },
  { id: "audio", l: "Audio", s: "Azure Blob (ceo-state)", k: "store" },
  { id: "chron", l: "Chronicle", s: "on the Desk", k: "service" },
  { id: "hub", l: "Hub", s: "switched off", k: "service" },
  { id: "messages", l: "Messages", s: "switched off", k: "service" },
  { id: "dialtone", l: "Dialtone", s: "who you owe", k: "agent" },
  { id: "blasto", l: "Blasto", s: "drafts replies", k: "agent" },
  { id: "vqa", l: "Visual QA", s: "Gemini", k: "service" },
  { id: "pings", l: "Pings", s: "to your phone", k: "service" },
  { id: "exchange", l: "Exchange", s: "Polymarket odds", k: "room", room: "exchange" },
  { id: "polymarket", l: "Polymarket", s: "public odds", k: "service" },
  { id: "green", l: "Green", s: "your Sleeper league", k: "room", room: "green" },
  { id: "sleeper", l: "Sleeper", s: "league, read-only", k: "service" },
  { id: "gmail", l: "Gmail", s: "read-only, every minute", k: "service" },
  { id: "spire", l: "Spire", s: "PayPal invoices", k: "room", room: "spire" },
  { id: "paypal", l: "PayPal", s: "drafts, sent on your tap", k: "service" },
  { id: "roborock", l: "Roborock", s: "the vacuum", k: "service" },
  { id: "petlibro", l: "Petlibro", s: "feeders and fountain", k: "service" },
  { id: "whisker", l: "Whisker", s: "the Litter-Robot", k: "service" },
  { id: "nest", l: "Google Nest", s: "the thermostat", k: "service" },
  { id: "tasks", l: "Google Tasks", s: "quick-adds, every 5 min", k: "service" },
  { id: "kroger", l: "Kroger", s: "King Soopers cart", k: "service" },
  { id: "haven", l: "Haven", s: "the house and the kitchen", k: "room", room: "haven" },
  { id: "fantasypros", l: "FantasyPros", s: "projections", k: "service" },
  { id: "checks", l: "GitHub checks", s: "on every push", k: "service" },
  { id: "issues", l: "Foundry issues", s: "ideas, builds, fixes", k: "service" },
  { id: "keyvault", l: "Key Vault", s: "every key, server-side", k: "store" },
  { id: "skippychat", l: "Skippy chat", s: "/api/skippy", k: "service" },
  { id: "roomvoice", l: "Room voice", s: "/api/skippy-room", k: "service" },
  { id: "studio", l: "Studio", s: "the show", k: "room", room: "studio" },
  { id: "youtube", l: "YouTube", s: "uploads as Shorts", k: "service" },
  { id: "switchbot", l: "SwitchBot", s: "lights and plugs", k: "service" },
  { id: "govee", l: "Govee", s: "floor lamps", k: "service" },
  { id: "doordash", l: "DoorDash", s: "orders on your tap", k: "service" },
  { id: "template", l: "Azure template", s: "deploys the infra", k: "service" },
];

export const TOPO_EDGES: TopoEdgeSpec[] = [
  { a: "you", b: "desk" },
  { a: "desk", b: "foundry" },
  { a: "foundry", b: "github" },
  { a: "foundry", b: "claudecode" },
  { a: "foundry", b: "claude" },
  { a: "foundry", b: "blob" },
  { a: "foundry", b: "gemini" },
  { a: "foundry", b: "vercel" },
  { a: "foundry", b: "phone" },
  { a: "github", b: "boiler" },
  { a: "boiler", b: "claude" },
  { a: "boiler", b: "blob" },
  { a: "boiler", b: "lattice" },
  { a: "boiler", b: "desk" },
  { a: "blob", b: "archive" },
  { a: "archive", b: "speech" },
  { a: "archive", b: "desk" },
  { a: "mac", b: "relay" },
  { a: "relay", b: "bluebubbles" },
  { a: "relay", b: "openai" },
  { a: "relay", b: "lattice" },
  { a: "relay", b: "gmail", l: "Your inbox" },
  { a: "desk", b: "exchange" },
  { a: "exchange", b: "polymarket", l: "Live odds" },
  { a: "desk", b: "green" },
  { a: "green", b: "sleeper", l: "Your league" },
  { a: "green", b: "fantasypros", l: "Projections" },
  { a: "desk", b: "spire" },
  { a: "spire", b: "paypal", l: "Invoices" },
  { a: "desk", b: "haven" },
  { a: "haven", b: "roborock", l: "The vacuum" },
  { a: "haven", b: "petlibro", l: "Feeders and fountain" },
  { a: "haven", b: "whisker", l: "The Litter-Robot" },
  { a: "haven", b: "nest", l: "The thermostat" },
  { a: "haven", b: "tasks", l: "Tasks quick-add" },
  { a: "haven", b: "kroger", l: "Send to King Soopers" },
  { a: "checks", b: "vqa", l: "After each push" },
  { a: "issues", b: "pings", l: "A ping when you're needed" },
  { a: "cron", b: "step", l: "POST /api/world-step" },
  { a: "doorbell", b: "step", l: "A backup knock" },
  { a: "step", b: "claude", l: "Writes the hour" },
  { a: "step", b: "worldstate", l: "Saves it" },
  { a: "worldstate", b: "lattice", l: "The Lattice reads it" },
  { a: "step", b: "clock", l: "The world clock" },
  { a: "midnight", b: "script", l: "Files the day" },
  { a: "history", b: "script", l: "The day's hours" },
  { a: "script", b: "speech", l: "Read it aloud" },
  { a: "speech", b: "audio", l: "Keeps the audio" },
  { a: "talk", b: "speech", l: "Same voice, live" },
  { a: "audio", b: "chron", l: "Play" },
  { a: "mac", b: "hub", l: "Runs the hub" },
  { a: "hub", b: "bluebubbles", l: "Reads and sends" },
  { a: "hub", b: "messages", l: "Signed in" },
  { a: "hub", b: "openai", l: "Sort and draft" },
  { a: "bluebubbles", b: "dialtone", l: "Who you owe" },
  { a: "messages", b: "dialtone", l: "Threads" },
  { a: "openai", b: "blasto", l: "Drafts in your voice" },
  { a: "blasto", b: "you", l: "A tap to send" },
  { a: "hub", b: "lattice", l: "Live events" },
  { a: "gmail", b: "dialtone", l: "Sorts new mail" },
  { a: "gmail", b: "blasto", l: "Advice and drafts" },
  { a: "github", b: "checks", l: "runs on push" },
  { a: "checks", b: "github", l: "results" },
  { a: "github", b: "issues", l: "the queue" },
  { a: "issues", b: "claudecode", l: "picks up builds" },
  { a: "claudecode", b: "github", l: "opens PRs" },
  { a: "doorbell", b: "github", l: "polls the queue" },
  { a: "cron", b: "github", l: "runs in Actions" },
  { a: "desk", b: "skippychat", l: "Ask Skippy" },
  { a: "skippychat", b: "claude", l: "Sonnet / Opus" },
  { a: "desk", b: "roomvoice", l: "the mic" },
  { a: "roomvoice", b: "skippychat", l: "answers as the room" },
  { a: "roomvoice", b: "speech", l: "reads it aloud" },
  { a: "talk", b: "claude" },
  { a: "desk", b: "studio" },
  { a: "studio", b: "youtube", l: "Publish to YouTube" },
  { a: "haven", b: "switchbot", l: "lights" },
  { a: "haven", b: "govee", l: "lamps" },
  { a: "haven", b: "doordash", l: "orders" },
  { a: "github", b: "template", l: "on merge" },
  { a: "template", b: "vercel", l: "applies infra" },
  { a: "pings", b: "phone", l: "Web Push" },
  { a: "vercel", b: "blob", l: "state and stories" },
  { a: "keyvault", b: "claude", l: "key", t: "auth" },
  { a: "keyvault", b: "speech", l: "key", t: "auth" },
  { a: "keyvault", b: "talk", l: "key", t: "auth" },
  { a: "keyvault", b: "gmail", l: "key", t: "auth" },
  { a: "keyvault", b: "paypal", l: "key", t: "auth" },
  { a: "keyvault", b: "polymarket", l: "key", t: "auth" },
  { a: "keyvault", b: "roborock", l: "key", t: "auth" },
  { a: "keyvault", b: "petlibro", l: "key", t: "auth" },
  { a: "keyvault", b: "whisker", l: "key", t: "auth" },
  { a: "keyvault", b: "nest", l: "key", t: "auth" },
  { a: "keyvault", b: "kroger", l: "key", t: "auth" },
  { a: "keyvault", b: "switchbot", l: "key", t: "auth" },
  { a: "keyvault", b: "govee", l: "key", t: "auth" },
  { a: "keyvault", b: "fantasypros", l: "key", t: "auth" },
  { a: "keyvault", b: "github", l: "key", t: "auth" },
  { a: "keyvault", b: "pings", l: "key", t: "auth" },
  { a: "keyvault", b: "gemini", l: "key", t: "auth" },
  { a: "vercel", b: "keyvault", l: "managed identity", t: "auth" },
];

export const TOPO_CONNECTION: Record<string, string> = {"gmail":"gmail","claude":"claude-api","speech":"elevenlabs-speech","talk":"elevenlabs-agents","github":"github-api","claudecode":"claude-code","doorbell":"doorbell","cron":"world-trigger","blob":"blob","polymarket":"polymarket-us","sleeper":"sleeper","fantasypros":"fantasypros","paypal":"paypal","roborock":"roborock","petlibro":"petlibro","whisker":"whisker","nest":"nest","tasks":"google-tasks","kroger":"kroger","vqa":"gemini-visual-qa","gemini":"gemini-skippy-world","pings":"desk-pings","bluebubbles":"bluebubbles","openai":"openai","hub":"hub-socket","youtube":"youtube","switchbot":"switchbot","govee":"govee","doordash":"doordash","keyvault":"desk-keys","skippychat":"skippy-chat","roomvoice":"room-voice","template":"azure-template"};

/** The topology, with every state read from the live systems model and the links. */
export function buildTopology(model: { nodes: Record<string, GNode>; over: GEdge[]; flows: Record<FlowId, Flow> }, links: Record<string, LinkState>): Topology {
  const medges = new Map<string, GEdge>();
  for (const e of [...model.over, ...Object.values(model.flows).flatMap((f) => f.edges)]) medges.set(`${e.a}>${e.b}`, e);
  // A part's own state: the model's, else its service link's (the Haven's lights, YouTube, DoorDash), else flowing.
  const partState = (id: string): TopoState | null => {
    const n = model.nodes[id];
    if (n) return FROM_G[n.state];
    const c = TOPO_CONNECTION[id];
    const l = links[id] ?? (c ? links[c] : undefined);
    return l ? FROM_LINK[l] : null;
  };
  const nodes: TopoNode[] = TOPO_NODES.map((n) => {
    const m = model.nodes[n.id];
    return { ...n, s: m?.s ?? n.s, st: partState(n.id) === "off" ? "off" : "ok" };
  });
  const edges: TopoEdge[] = TOPO_EDGES.map((e) => {
    const m = medges.get(`${e.a}>${e.b}`);
    let st: TopoState;
    if (m) st = FROM_G[m.state];
    else {
      // Not in the model: the worse of the two parts' own states (an off part switches the line off).
      const sa = partState(e.a), sb = partState(e.b);
      st = sa === "off" || sb === "off" ? "off" : [sa, sb].reduce<TopoState>((w, s) => (s && RANK[s] > RANK[w] ? s : w), "ok");
    }
    return { a: e.a, b: e.b, l: m?.label ?? e.l ?? "", st, t: e.t ?? "flow" };
  });
  const info: Record<string, TopoInfo> = {};
  for (const [part, id] of Object.entries(TOPO_CONNECTION)) {
    const c = CONNECTIONS.find((x) => x.id === id);
    if (c) info[part] = { kinds: [...c.kinds], how: c.how, auth: c.auth, when: c.when };
  }
  return { nodes, edges, info };
}
