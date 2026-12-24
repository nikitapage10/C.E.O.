import { defineRoom } from "@ceo/engine/manifest";
import { nav } from "./nav.ts";
import { TOOLS } from "./tools.ts";

/**
 * Frontier (#1381): the whole world as a living map in the Lattice's own light, with Nikita's places, quests, trips and
 * memories in it. Desk-only, run by Skippy. Data only (docs/ROOMS.md). His places are items in Home's private store
 * (`home`, passkey only); the open map, its search and its weather are asked from the browser and never told whose they are.
 */
export default defineRoom({
  id: "frontier",
  ...nav,
  path: "/frontier",
  navKey: "4",
  accent: "--room-frontier",
  submind: "skippy",
  live: true,
  auth: { "frontier-traffic": ["passkey"], "frontier-photos": ["passkey"], "frontier-phone": ["passkey"] },
  keys: [],
  usesClaude: false,
  threat: ["TB1", "TB2"],
  tools: [...TOOLS],
  budgetKb: 60,
  purpose: {
    goal: "Shows Nikita the world as his own map: his places, what his calendar and to-dos ask of him out there, his trips and memories, with the real hour and weather.",
    agents: [
      { name: "OpenFreeMap", use: "the streets, water and buildings of the whole world" },
      { name: "Open-Meteo", use: "the weather over the part on screen" },
      { name: "TomTom", use: "how fast the streets on screen are moving right now" },
    ],
    measure: "places charted, quests finished, trips and moments kept",
  },
  lore: { submind: "skippy", agents: [], house: [], section: "Frontier", lines: "skippy" },
});
