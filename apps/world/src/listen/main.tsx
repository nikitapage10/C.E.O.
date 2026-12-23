import "@fontsource-variable/jost/wght.css";
import { createRoot } from "react-dom/client";
import { Connect, Listen } from "@ceo/desk/listen/index.ts";
import { installSiteGate } from "../siteGate.ts";

// The Listen page (/listen): what the iPhone's Action Button opens. None of the Desk loads here, so it is up at once;
// the 3D Skippy comes after it is already listening.
installSiteGate();
createRoot(document.getElementById("root")!).render(location.pathname.startsWith("/connect") ? <Connect /> : <Listen />);
