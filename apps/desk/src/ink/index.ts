import "@fontsource-variable/jost/wght.css";
import "./ink.css";
import { useEffect } from "react";
import { installEdgeGlow } from "./glow.ts";
import { countUpShown } from "./count.ts";

/**
 * The ink kit (Dec 2026): the Boiler Room 2.0's tabs, readouts, edge light and motion on every Desk page, as light as a
 * coat of paint (ink.css says what and why). The Desk calls this once with its root and the shown page.
 */
export function useInk(root: React.RefObject<HTMLElement | null>, route: string) {
  useEffect(() => {
    const el = root.current;
    return el ? installEdgeGlow(el) : undefined;
  }, [root]);
  // A room's figures arrive with its data, so look a few times after each page change and count up what has landed.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let n = 0;
    const id = window.setInterval(() => {
      countUpShown(el);
      if (++n >= 30) window.clearInterval(id);
    }, 300);
    return () => window.clearInterval(id);
  }, [root, route]);
}
