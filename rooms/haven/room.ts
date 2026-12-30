import { defineRoom } from "@ceo/engine/manifest";
import { nav } from "./nav.ts";
import { TOOLS } from "./tools.ts";

/**
 * The Haven: home and health (#616). A Desk-only room for now (its Lattice room comes later), led by the Steward
 * (DESK_SUBMINDS). Its number key follows the bar (route.ts NAV_ORDER). Data only (docs/ROOMS.md). Its page is in
 * apps/desk/src/haven and its endpoints in api/_haven until its migration step. The home devices' and Hey
 * Skippy's endpoints (`haven/devices*`, `haven`, `capture`) stay where #627 and #632 put them; this room adds the
 * floor plan, which only a passkey session reads or writes.
 */
export default defineRoom({
  id: "haven",
  ...nav,
  path: "/haven",
  navKey: "3",
  accent: "--room-haven",
  submind: "hearth",
  live: true,
  auth: {
    "haven-plan": ["passkey"],
    "haven-meals": ["passkey"],
    // The meal photo library (#687): passkey session; the feed key may PUT one upload.
    "haven-photos": ["passkey", "token"],
    // The closet (#1348): phone photos of his clothes, a passkey session only.
    "haven-closet": ["passkey"],
    // The package room (#1353): pickup codes, a passkey session only.
    "haven-packages": ["passkey"],
    // The bookcase (#1393): his Audible library, a passkey session only.
    "haven-library": ["passkey"],
    // Monkey Bars (#1379): Nikita's side is a passkey session; the feed key may PUT figure files and first settings.
    "haven-train": ["passkey", "token"],
    // A guest's signed link: the workout running now, and nothing else.
    "train-guest": ["token"],
  },
  keys: [],
  usesClaude: false,
  threat: ["TB1", "TB10", "TB11", "TB12", "TB13"],
  budgetKb: 120,
  tools: [...TOOLS],
  purpose: {
    goal: "Runs Nikita's home through its own agents: the vacuum, the cat's feeders and fountain and the Litter-Robot, the Kitchen list Hey Skippy fills, shown on a 3D house that lights where they work.",
    agents: [
      { name: "Roborock", use: "the vacuum: state, alerts, clean by room" },
      { name: "Petlibro", use: "the feeders and the fountain" },
      { name: "Whisker", use: "the Litter-Robot" },
      { name: "Kroger", use: "the Kitchen list matched at King Soopers and sent to the cart on a tap" },
      { name: "SwitchBot", use: "the lights on and off, its scenes, and the projector's power" },
      { name: "Govee", use: "the Govee lights on and off" },
      { name: "Audible", use: "the audiobook library and how far in he is, read once a day" },
      // DoorDash (#1195): its own CLI in the Function app, signed in and ordered from the Haven's DoorDash tab. Its
      // endpoints, haven/doordash and haven/doordash/order, are registered like haven/kroger in azure/src/index.ts.
      { name: "DoorDash", use: "the DoorDash tab for ordering out (usuals, nearby, menus, cart, Place) and Shop's DoorDash tab for groceries" },
    ],
    measure: "devices live, rooms lit, and Kitchen list items open",
  },
  lore: { submind: "hearth", agents: [], house: [], section: "The Haven", lines: "skippy" },
});
