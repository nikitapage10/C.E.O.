import { lazy, Suspense } from "react";
import { usePathname } from "../../../apps/world/src/route.ts";
import { sectionOf } from "@ceo/engine/web/sections.ts";
import type { PageProps } from "@ceo/desk/roomPages.ts";
import { SECTIONS } from "../sections.ts";
import { HomePage } from "./HomePage.tsx";
import { Shell } from "./Shell.tsx";
import type { PageId } from "./ui.ts";

/** The Desk's first page and its own pages (#1360). Home itself is in the first load; each other page comes when opened. */
const PAGES = {
  calendar: lazy(() => import("./CalendarPage.tsx").then((m) => ({ default: m.CalendarPage }))),
  todos: lazy(() => import("./TodosPage.tsx").then((m) => ({ default: m.TodosPage }))),
  lists: lazy(() => import("./ListsPage.tsx").then((m) => ({ default: m.ListsPage }))),
  habits: lazy(() => import("./HabitsPage.tsx").then((m) => ({ default: m.HabitsPage }))),
  goals: lazy(() => import("./GoalsPage.tsx").then((m) => ({ default: m.GoalsPage }))),
  trips: lazy(() => import("./TripsPage.tsx").then((m) => ({ default: m.TripsPage }))),
  papers: lazy(() => import("./PapersPage.tsx").then((m) => ({ default: m.PapersPage }))),
};

export function Home(desk: PageProps) {
  const id = sectionOf(SECTIONS, usePathname()).id as PageId;
  const Page = id === "home" ? HomePage : PAGES[id];
  return (
    <Shell page={id} desk={desk}>
      <Suspense fallback={null}>
        <Page key={id} />
      </Suspense>
    </Shell>
  );
}
