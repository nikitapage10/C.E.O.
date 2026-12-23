/** Frontier's place in the Desk's bar, right beside the Haven (Nikita, 2026-12-23): its name and its lazy page loader. The manifest (room.ts) takes both. */
export const nav = {
  name: "Frontier",
  /** Its views go to the phone's bar once it has loaded (`@ceo/engine/web/roomViews.ts`). */
  handsViews: true,
  page: () => import("./web/Frontier.tsx").then((m) => ({ default: m.Frontier })),
};
