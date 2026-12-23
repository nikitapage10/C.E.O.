import { useSyncExternalStore } from "react";

/**
 * The app's few addresses. The Desk opens on `/` (Home, also at `/home`, #1360), with the Senate at `/senate`, `/foundry`, `/relay` and one page per room: `/boiler` (with
 * its Security and Compliance subpages), `/archive`, `/spire`, `/exchange`, `/green`, `/workshop`, `/studio`, `/annex` (the staging room for pop-ups, #618) and `/haven` (home and health, #616), `/frontier` (his map of the world, #1381); the 3D Lattice
 * at `/lattice`. The old `/systems` and `/chronicle` addresses still open the Boiler Room and the Archive (#225).
 * Kept free of imports on purpose: the Desk loads this, and must not pull in anything from the Lattice.
 */
export type Route = "home" | "today" | "foundry" | "relay" | "boiler" | "archive" | "spire" | "exchange" | "green" | "workshop" | "studio" | "annex" | "haven" | "frontier" | "lattice";

/** The rooms with a page of their own past Home, the Senate, the Foundry and Relay. */
export const ROOM_ROUTES = ["haven", "frontier", "green", "exchange", "archive", "annex", "spire", "workshop", "studio", "boiler"] as const;
export type RoomRoute = (typeof ROOM_ROUTES)[number];
/**
 * The Desk's pages in the bar's order: Home first and the Senate (Today) second (Nikita, 2026-12-23, #1360), then the Haven, Frontier
 * beside it (Nikita, 2026-12-23, #1381) and Relay, the priorities (Nikita, 2026-11-06 01:05Z, #934), then the Green, the Exchange, the Archive, the Annex, the Spire, the Workshop, the Studio,
 * and the Foundry beside the Boiler Room, last, far right. Keys 1 to 9 then 0 open the first ten; the Workshop, the Studio, the
 * Foundry and the Boiler Room have none. The one list:
 * the bar, the keys and the room manifests' `navKey` all follow it.
 */
export const NAV_ORDER = ["home", "today", "haven", "frontier", "relay", "green", "exchange", "archive", "annex", "spire", "workshop", "studio", "foundry", "boiler"] as const satisfies readonly Exclude<Route, "lattice">[];
/** Desk pages with no room in the Lattice behind them, so no still, banner or simulator room: the Annex (#618), the Haven (#616; its Lattice room comes later) and Frontier (#1381). */
export const DESK_ONLY_ROUTES: readonly RoomRoute[] = ["annex", "haven", "frontier"];

const first = (pathname: string) => pathname.split("/")[1] ?? "";

export function routeOf(pathname: string): Route {
  const p = first(pathname);
  if (p === "lattice") return "lattice";
  if (p === "senate") return "today";
  if (p === "relay") return "relay";
  if (p === "foundry") return "foundry";
  if (p === "boiler" || p === "systems") return "boiler";
  if (p === "archive" || p === "chronicle") return "archive";
  if ((ROOM_ROUTES as readonly string[]).includes(p)) return p as RoomRoute;
  return "home";
}

/** An old address's new spelling (`/systems/security` is `/boiler/security` now), or null when it is current. */
export function renamedPath(pathname: string): string | null {
  const p = first(pathname);
  if (p === "systems") return "/boiler" + pathname.slice("/systems".length);
  if (p === "chronicle") return "/archive" + pathname.slice("/chronicle".length);
  return null;
}

export const PATHS: Record<Route, string> = {
  home: "/home",
  today: "/senate",
  foundry: "/foundry",
  relay: "/relay",
  boiler: "/boiler",
  archive: "/archive",
  spire: "/spire",
  exchange: "/exchange",
  green: "/green",
  workshop: "/workshop",
  studio: "/studio",
  annex: "/annex",
  haven: "/haven",
  frontier: "/frontier",
  lattice: "/lattice",
};

const listeners = new Set<() => void>();
let movedAt = 0;
/** When the page last moved (a link, or the back and forward buttons), in performance.now() time; 0 for its first load. */
export const lastMove = () => movedAt;
const moved = () => (movedAt = performance.now());
if (typeof window !== "undefined") window.addEventListener("popstate", moved);
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  window.addEventListener("popstate", fn);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("popstate", fn);
  };
};

export function useRoute(): Route {
  return useSyncExternalStore(subscribe, () => routeOf(window.location.pathname));
}

/** The current path, kept in step with in-app navigation: the Boiler Room reads its subpage (`/boiler/security`) from it. */
export function usePathname(): string {
  return useSyncExternalStore(subscribe, () => window.location.pathname, () => "/");
}

/** The current query string ("?room=relay"), kept in step with in-app navigation: the Lattice reads its view from it (#332). */
export function useSearch(): string {
  return useSyncExternalStore(subscribe, () => window.location.search, () => "");
}

/** Go somewhere without reloading the page (keeps the query string when staying inside the Lattice). */
export function navigate(route: Route, search = "") {
  navigateTo(PATHS[route] + search);
}

/** The Gym is its own page, Monkey Bars (/train, public/train/), so its address in the Haven opens that instead (#1382). */
const GYM = /^\/haven\/gym\/?$/;
if (typeof window !== "undefined" && GYM.test(window.location.pathname)) window.location.replace("/train");

/** Go to any path inside the app (a subpage) without reloading the page; `replace` swaps the current entry instead of adding one. */
export function navigateTo(path: string, replace = false) {
  if (GYM.test(path.split("?")[0]!)) return window.location.assign("/train");
  if (window.location.pathname + window.location.search === path) return;
  if (replace) window.history.replaceState(window.history.state, "", path);
  else window.history.pushState(null, "", path);
  moved();
  for (const fn of listeners) fn();
}

/** Start fetching the Lattice's code before it's needed (on hover), so entering it feels quick. */
export const loadLattice = () => import("./App.tsx");
