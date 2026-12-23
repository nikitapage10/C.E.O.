import type { RoomSection } from "@ceo/engine/web/sections.ts";

/** Home's own pages (#1360): the day first, at /home (and at the Desk's own address), then one address for each. */
export const SECTIONS: RoomSection[] = [
  { id: "home", label: "Today", path: "/home", hint: "Your day, and what matters now" },
  { id: "calendar", label: "Calendar", path: "/home/calendar", hint: "Days, weeks, months, and free time" },
  { id: "todos", label: "To do", path: "/home/todos", hint: "List, board, steps and a timer" },
  { id: "lists", label: "Lists", path: "/home/lists", hint: "Groceries, things to buy and your own" },
  { id: "habits", label: "Habits", path: "/home/habits", hint: "Log them, and see how they hold" },
  { id: "goals", label: "Goals", path: "/home/goals", hint: "What you are working toward" },
  { id: "trips", label: "Trips", path: "/home/trips", hint: "Ideas, plans, packing and budget" },
  { id: "papers", label: "Papers", path: "/home/papers", hint: "Links to your documents, sorted" },
];
