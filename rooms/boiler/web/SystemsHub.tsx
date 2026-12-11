import { usePathname } from "../../../apps/world/src/route.ts";
import { ControlsPage } from "./ControlsPage.tsx";
import { CompliancePage } from "./CompliancePage.tsx";
import { SecurityPage } from "./SecurityPage.tsx";
import { TokenomicsPage } from "./TokenomicsPage.tsx";
import { Systems } from "./Systems.tsx";
import { Overview } from "./Overview.tsx";
import { Governance } from "./Governance.tsx";
import { systemsPageOf, type SystemsPage } from "./SystemsNav.tsx";
import { B3Hub } from "./b3/B3.tsx";
import "./sx.css";
import "./boiler.css";

/**
 * Systems as the Desk's admin hub (#82): the systems themselves (Systems.tsx), Controls (usage, budgets, switches,
 * connections, keys and phones, #647), Security (the threat model, live scan
 * results and the eval suite), Compliance (the frameworks the threat model maps to) and Tokenomics (#1142: what the AI
 * calls cost, by provider, feature and model, from the usage ledger). The sub-navigation and the
 * addresses are in SystemsNav.tsx.
 */

export function SystemsHub({ now }: { now: number }) {
  // Boiler Room 2.0 (#1341): the whole room on one full-bleed stage (b3/B3.tsx). The Overview and the Map are drawn by
  // the stage itself; the other sections' pages sit on it. Systems (the old 3D pipe board) stays reachable at ?legacy.
  const page = systemsPageOf(usePathname());
  if (typeof window !== "undefined" && new URLSearchParams(window.location.search).has("legacy")) return <Legacy page={page} now={now} />;
  return <B3Hub now={now} inner={(p) => <Legacy page={p} now={now} />} />;
}

function Legacy({ page, now }: { page: SystemsPage; now: number }) {
  return page === "overview" ? <Overview now={now} /> : page === "governance" ? <Governance now={now} /> : page === "controls" ? <ControlsPage now={now} /> : page === "security" ? <SecurityPage now={now} /> : page === "compliance" ? <CompliancePage /> : page === "tokenomics" ? <TokenomicsPage now={now} /> : <Systems now={now} />;
}
