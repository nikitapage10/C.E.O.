import { SECTIONS } from "./sections.ts";

/**
 * Home's place in the Desk's bar: its name and its pages (`sections.ts`). It has no lazy loader: it is the page in the
 * first load (apps/desk/src/Desk.tsx). The manifest (room.ts) takes both (#617, step 3).
 */
export const nav = { name: "Home", sections: SECTIONS };
