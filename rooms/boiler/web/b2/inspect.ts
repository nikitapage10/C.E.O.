import { create } from "zustand";
import type { Ref } from "../../data/graph.ts";

/**
 * Boiler Room 2.0's shared detail drawer (#1341): one stack of what's open. `open` starts a new trail from a page;
 * `follow` steps into a related entity, keeping the way back; `back` and `close` undo. Every page uses this one store,
 * so a trail started on Governance can walk into Security's boundaries and Compliance's evidence and come back.
 */

interface InspectState {
  stack: Ref[];
  open: (r: Ref) => void;
  follow: (r: Ref) => void;
  back: () => void;
  close: () => void;
}

export const useInspect = create<InspectState>((set) => ({
  stack: [],
  open: (r) => set({ stack: [r] }),
  follow: (r) => set((s) => ({ stack: [...s.stack, r].slice(-12) })),
  back: () => set((s) => ({ stack: s.stack.slice(0, -1) })),
  close: () => set({ stack: [] }),
}));
