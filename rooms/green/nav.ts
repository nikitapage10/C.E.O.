import { SECTIONS } from "./sections.ts";

/**
 * The Green's place in the Desk's bar: its name, its lazy page loader and its views (`sections.ts`). The manifest
 * (room.ts) takes them all; they live apart so the Desk's shell loads only this, never the whole manifest (#617, step 3).
 */
export const nav = {
  name: "Green",
  page: () => import("./web/Green.tsx").then((m) => ({ default: m.Green })),
  sections: SECTIONS,
};
