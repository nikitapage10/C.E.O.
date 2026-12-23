import { defineRoom } from "@ceo/engine/manifest";
import { nav } from "./nav.ts";
import { TOOLS } from "./tools.ts";

/** The Workshop: the 3D printer, what goes on it next, its filament and its prints (#1366). Its Lattice agents are still the demo. Data only (docs/ROOMS.md). */
export default defineRoom({
  id: "workshop",
  ...nav,
  path: "/workshop",
  navKey: "9",
  accent: "--room-workshop",
  submind: "putty",
  live: false,
  // The printer, the filament and the prints: a passkey session only (api/_workshop/workshop.ts).
  auth: { workshop: ["passkey"] },
  keys: [],
  usesClaude: false,
  threat: ["TB1"],
  tools: [...TOOLS],
  budgetKb: 110,
  purpose: {
    goal: "Runs Nikita's 3D printing: the live print, a check of a model before it is sliced, the filament and what to print next. Making the designs and meshes themselves comes later.",
    agents: [],
    measure: "prints finished",
  },
  lore: { submind: "putty", agents: ["daub", "chisel"], house: ["redmondi", "gepetti"], section: "The Workshop", lines: "workshop" },
});
