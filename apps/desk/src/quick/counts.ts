import { create } from "zustand";
import { loadPackages } from "../../../../rooms/haven/web/packages.ts";
import { loadLights, shownLights } from "../../../../rooms/haven/web/lights.ts";
import { loadDesk } from "../../../../rooms/studio/data/desk.ts";
import { toReview } from "../../../../rooms/studio/data/review.ts";
import { loadCounts } from "../haven.ts";
import type { QuickId } from "./quick.ts";

/**
 * What waits behind each tile of the quick row (QuickRow.tsx): counts only, kept in memory, read on a signed-in phone
 * when the row shows and again when a view shuts or the phone comes back to it. Null is not known, and says nothing.
 */

export const STALE_MS = 90_000;

/** The quick views, and the two tiles that go to a page as quick: Home's lists and the phone's Studio. */
export type TileId = QuickId | "groceries" | "review";

interface Counts {
  n: Record<TileId, number | null>;
  at: number;
  read: (force?: boolean) => void;
  clear: () => void;
}

const NONE = { packages: null, groceries: null, lights: null, review: null } as const;
/** Reads that finish after a sign-out belong to the session that asked, not to what is shown now. */
let turn = 0;

export const useQuickCounts = create<Counts>((set, get) => ({
  n: NONE,
  at: 0,
  read: (force = false) => {
    if (!force && Date.now() - get().at < STALE_MS) return;
    set({ at: Date.now() });
    const mine = turn;
    const put = (id: TileId, v: number) => mine === turn && set((s) => ({ n: { ...s.n, [id]: v } }));
    void loadPackages().then((l) => l.state === "ready" && put("packages", l.view.packages.filter((p) => !p.cleared).length));
    void loadCounts().then((l) => l.state === "ready" && put("groceries", l.view.lists?.find((x) => x.id === "kitchen")?.open ?? l.view.kitchen.open));
    void loadLights().then((l) => l.state === "ready" && put("lights", shownLights(l.view.lights).filter((x) => x.online && x.on).length));
    void loadDesk().then((l) => l.state === "ready" && put("review", toReview(l.view.episodes).length));
  },
  clear: () => {
    turn++;
    set({ n: NONE, at: 0 });
  },
}));
