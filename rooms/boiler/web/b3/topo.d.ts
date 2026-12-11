import type { Topology } from "../../data/topology.ts";

/** The Map's topology with lenses (topo.js), drawn into `root` (which holds its canvas and controls). */
export interface TopoHandle {
  update(g: Topology): void;
  dispose(): void;
}

export function mountTopo(root: HTMLElement, g: Topology): TopoHandle;
