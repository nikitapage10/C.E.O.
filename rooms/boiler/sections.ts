import type { RoomSection } from "@ceo/engine/web/sections.ts";

/**
 * The Boiler Room's sub-menu (#82, `@ceo/engine/web/sections.ts`): its subpages, each at its own address. Since Boiler
 * Room 2.0 (#1341) the front page is the Overview, the executive briefing; the 3D pipe Map moved to /boiler/map (the
 * old `/boiler?room=` and `?pipe=` links still open it), and Governance is new. Its own small file, so the room's page
 * reads it without pulling every room's nav into its chunk.
 */
export const SECTIONS: RoomSection[] = [
  { id: "overview", label: "Overview", path: "/boiler", hint: "The executive briefing: posture, the ecosystem, what needs you" },
  { id: "map", label: "Map", path: "/boiler/map", hint: "Every pipe, its gauge and what's broken, in 3D" },
  { id: "controls", label: "Controls", path: "/boiler/controls", hint: "Usage, settings, switches, connections and keys" },
  { id: "governance", label: "Governance", path: "/boiler/governance", hint: "The AI agents: what each can reach, do and is tested on" },
  { id: "cortex", label: "Cortex", path: "/boiler/cortex", hint: "Skippy's mind: what he knows, how he answered, and your rules for him" },
  { id: "security", label: "Security", path: "/boiler/security", hint: "Trust zones, threat model and scans" },
  { id: "compliance", label: "Compliance", path: "/boiler/compliance", hint: "Requirements traced to controls and evidence" },
  { id: "tokenomics", label: "Tokenomics", path: "/boiler/tokenomics", hint: "AI spend by provider, feature and model" },
];
