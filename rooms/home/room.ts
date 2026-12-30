import { defineRoom } from "@ceo/engine/manifest";
import { nav } from "./nav.ts";

/**
 * Home (#1360): the Desk's first page, everything Nikita has to do in one place. The day as a tide, then the panels
 * that matter at this hour, and pages for the calendar, to-dos, habits, goals, trips and papers. Desk-only, run by
 * Skippy. Data only (docs/ROOMS.md). To-dos stay the Senate's list, meals and the gym the Haven's; `home` holds the rest.
 */
export default defineRoom({
  id: "home",
  ...nav,
  path: "/home",
  navKey: "1",
  accent: "--room-home",
  submind: "skippy",
  live: true,
  // Private: a passkey session reads and writes; the feed key may only put items in, never read them back.
  auth: { home: ["passkey", "token"] },
  keys: [],
  usesClaude: false,
  threat: ["TB1", "TB2"],
  budgetKb: 60,
  purpose: {
    goal: "Shows Nikita everything he needs to do in one quick look: the day, to-dos, habits, goals, trips and papers, with what matters at this hour first.",
    agents: [{ name: "Google", use: "his calendar, read and changed by his own hand, never an entry others are on" }],
    measure: "to-dos finished, habits kept and goals moved",
  },
  lore: { submind: "skippy", agents: [], house: [], section: "The Lattice's hours", lines: "skippy" },
});
