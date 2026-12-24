import { create } from "zustand";
import { useEffect, useMemo } from "react";
import { useDeskAuth } from "@ceo/engine/web/signin.ts";
import { startEmail, useEmail } from "../../../../rooms/relay/data/email.ts";
import type { PlantState } from "../../../../api/_haven/plantShape.ts";
import type { GymView } from "../../../../rooms/haven/web/gym.ts";
import type { Light } from "../../../../rooms/haven/web/lights.ts";
import type { ShelfView } from "../../../../rooms/haven/web/packages.ts";

/**
 * What Home (rooms/home) shows of the other rooms (#1360). A room never imports another room, so the Desk gathers these
 * and Home reads them from here: the gym's plan, the plants' dates, the lights, the packages and the mail waiting on an answer. The
 * Haven's readers are its own, fetched after the page is drawn, so none of this is in the first load. The meals have their own hook
 * (rooms/haven/web/kitchen/useMeals.ts), used inside the food panel.
 */
interface Around {
  gym: GymView | null;
  plants: PlantState[] | null;
  lights: Light[] | null;
  packages: ShelfView | null;
  read: () => Promise<void>;
}
export const useAround = create<Around>((set) => ({
  gym: null,
  plants: null,
  lights: null,
  packages: null,
  read: async () => {
    if (useDeskAuth.getState().auth.status !== "in") return set({ gym: null, plants: null, lights: null, packages: null });
    const [g, p, l, k] = await Promise.all([import("../../../../rooms/haven/web/gym.ts"), import("../../../../rooms/haven/web/plants.ts"), import("../../../../rooms/haven/web/lights.ts"), import("../../../../rooms/haven/web/packages.ts")]);
    await Promise.all([
      g.loadGym().then((x) => x.state === "ready" && set({ gym: x.view })),
      p.loadPlants().then((x) => x.state === "ready" && set({ plants: x.plants })),
      l.loadLights().then((x) => x.state === "ready" && set({ lights: l.shownLights(x.view.lights) })),
      k.loadPackages().then((x) => x.state === "ready" && set({ packages: x.view })),
    ]);
  },
}));

/** The mail that needs an answer, from the Relay's own reader. */
export function useMailWaiting() {
  useEffect(() => startEmail(), []);
  const mail = useEmail((s) => s.view);
  return useMemo(() => mail?.items.filter((x) => x.kind === "needs-you" && !x.done) ?? [], [mail]);
}

/** Read once the page has drawn, then again when it comes back into view after a few minutes away. */
export function useAroundSync() {
  const auth = useDeskAuth((s) => s.auth.status);
  useEffect(() => {
    if (auth === "checking") return;
    let at = 0;
    const read = () => {
      if (document.visibilityState !== "visible" || Date.now() - at < 180_000) return;
      at = Date.now();
      void useAround.getState().read().catch(() => {});
    };
    const id = window.setTimeout(read, 250);
    document.addEventListener("visibilitychange", read);
    return () => {
      window.clearTimeout(id);
      document.removeEventListener("visibilitychange", read);
    };
  }, [auth]);
}
