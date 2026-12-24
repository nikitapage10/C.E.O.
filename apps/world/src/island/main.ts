import { openIsland } from "../../../../rooms/haven/web/table/page.ts";

// The island full screen (/island/<scene>, #1367): only the picture, so the projector has it at once. Nothing of the
// Desk loads here and nothing of Nikita's is on it, so it asks for no sign-in.
openIsland(document.getElementById("table")!);
