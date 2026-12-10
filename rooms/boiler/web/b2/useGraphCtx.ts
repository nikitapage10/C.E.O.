import { useEffect, useState } from "react";
import { loadToolbelt } from "@ceo/engine/tools";
import type { GraphCtx } from "../../data/graph.ts";

/**
 * What the entity graph adds when a page opens (#1341): the live tools registry (the same one Controls' "Skippy's
 * tools" reads) and every room manifest's threat list and outside services, each manifest loaded on demand so the
 * Boiler Room's own chunk stays small. Loaded once per visit and shared.
 */

type Manifest = { default: { id: string; threat?: readonly string[]; purpose?: { agents?: readonly { name: string; use: string }[] } } };
const MANIFESTS = import.meta.glob<Manifest>("../../../*/room.ts");

let cached: Promise<GraphCtx> | null = null;

export function loadGraphCtx(): Promise<GraphCtx> {
  if (!cached) {
    const rooms = Promise.all(
      Object.values(MANIFESTS).map((load) =>
        load().then(
          (m) => m.default,
          () => null,
        ),
      ),
    );
    cached = Promise.all([loadToolbelt().catch(() => []), rooms]).then(([tools, ms]) => {
      const roomThreats: Record<string, readonly string[]> = {};
      const roomAgents: Record<string, readonly { name: string; use: string }[]> = {};
      for (const m of ms) {
        if (!m) continue;
        roomThreats[m.id] = m.threat ?? [];
        roomAgents[m.id] = m.purpose?.agents ?? [];
      }
      return { tools, roomThreats, roomAgents };
    });
  }
  return cached;
}

export function useGraphCtx(): GraphCtx {
  const [ctx, setCtx] = useState<GraphCtx>({});
  useEffect(() => {
    let live = true;
    loadGraphCtx().then((c) => live && setCtx(c));
    return () => {
      live = false;
    };
  }, []);
  return ctx;
}
