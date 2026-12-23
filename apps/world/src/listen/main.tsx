import "@fontsource/cormorant-garamond/500.css";
import "@fontsource/ibm-plex-sans/latin-400.css";
import "@fontsource/ibm-plex-sans/latin-500.css";
import { createRoot } from "react-dom/client";
import { Listen } from "@ceo/desk/listen/index.ts";
import { installSiteGate } from "../siteGate.ts";

// The Listen page (/listen): what the iPhone's Action Button opens. None of the Desk loads here, so it is up at once.
installSiteGate();
createRoot(document.getElementById("root")!).render(<Listen />);
