/**
 * The Annex's place in the Desk's bar: its name and, for a page past Today, its lazy page loader. The manifest
 * (room.ts) takes both; they live apart so the Desk's shell loads only this, never the whole manifest (#617, step 3).
 */
export const nav = {
  name: "Annex",
  /** Its views go to the phone's bar once it has loaded (`@ceo/engine/web/roomViews.ts`). */
  handsViews: true,
  page: () => import("./web/Annex.tsx").then((m) => ({ default: m.Annex })),
};
