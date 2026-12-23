/**
 * The Exchange's place in the Desk's bar: its name and its lazy page loader. It is one page, so it has no
 * menu of its own. The manifest (room.ts) takes both; they live apart so the Desk's shell loads only this, never the whole manifest (#617, step 3).
 */
export const nav = {
  name: "Exchange",
  page: () => import("./web/Exchange.tsx").then((m) => ({ default: m.Exchange })),
};
