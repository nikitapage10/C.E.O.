import { create } from "zustand";
import { useHide } from "@ceo/engine/web/hide.ts";

/**
 * Showcase mode (#1341): for showing the Boiler Room to people who have never seen C.E.O. It turns on the Desk's Hide
 * (every personal value veiled, @ceo/engine/web/hide.ts) and, on the Boiler Room's pages, also swaps the names of
 * Nikita's own home devices and services for generic ones and folds away residual-risk and control detail that would
 * map his home's architecture. The capabilities, counts and states stay real; anything illustrative is labelled.
 * Remembered per device.
 */

export const SHOWCASE_KEY = "boiler.showcase";

function read(): boolean {
  try {
    return window.localStorage.getItem(SHOWCASE_KEY) === "1";
  } catch {
    return false;
  }
}

interface ShowcaseState {
  on: boolean;
  set: (on: boolean) => void;
}

export const useShowcase = create<ShowcaseState>((set) => ({
  on: typeof window === "undefined" ? false : read(),
  set: (on) => {
    try {
      if (on) window.localStorage.setItem(SHOWCASE_KEY, "1");
      else window.localStorage.removeItem(SHOWCASE_KEY);
    } catch {
      /* this visit only */
    }
    useHide.getState().set(on);
    set({ on });
  },
}));

/** Generic names for Nikita's own home devices and services, used while showcasing. */
export const GENERIC: Record<string, string> = {
  roborock: "Robot vacuum",
  Roborock: "Robot vacuum",
  petlibro: "Pet feeder",
  Petlibro: "Pet feeder",
  whisker: "Litter box",
  Whisker: "Litter box",
  "Litter-Robot": "Litter box",
  "Google Nest": "Thermostat",
  Nest: "Thermostat",
  "Google Tasks": "Task list",
  Kroger: "Grocery store",
  "King Soopers": "Grocery store",
  SwitchBot: "Smart lights",
  Govee: "Smart lamps",
  DoorDash: "Food delivery",
  Gmail: "Email",
  BlueBubbles: "Text bridge",
  Sleeper: "Fantasy league",
  PayPal: "Invoicing",
  Polymarket: "Prediction market",
};
const GENERIC_RE = new RegExp(`\\b(${Object.keys(GENERIC).sort((a, b) => b.length - a.length).map((k) => k.replace(/[-]/g, "\\-")).join("|")})\\b`, "g");

/** A label as showcase mode shows it: the home's own brands and services swapped for generic words, the rest kept. */
export function scrub(text: string, on: boolean): string {
  return on ? text.replace(GENERIC_RE, (m) => GENERIC[m] ?? m).replace(/\bNikita's\b/g, "the owner's").replace(/\bNikita\b/g, "the owner") : text;
}

/** The hook pages use: `const sc = useScrub(); sc("Google Tasks")`. */
export function useScrub(): (text: string) => string {
  const on = useShowcase((s) => s.on);
  return (t) => scrub(t, on);
}
