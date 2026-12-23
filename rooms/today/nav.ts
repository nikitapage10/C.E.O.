/**
 * The Senate's (once Today, #775) place in the Desk's bar: its name and its lazy page loader. The manifest
 * (room.ts) takes both; they live apart so the Desk's shell loads only this, never the whole manifest (#617, step 3).
 */
export const nav = {
  name: "Senate",
  page: () => import("./web/Today.tsx").then((m) => ({ default: m.Today })),
};
