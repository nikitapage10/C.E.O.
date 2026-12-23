/** The Overview's three.js network (net.js): one region per section, in this order. */
export interface NetRegion {
  id: "controls" | "map" | "security" | "governance" | "compliance" | "tokenomics" | "cortex";
  name: string;
  /** The region's colour: gold when healthy, amber or red by its worst fault. */
  col: string;
  /** How many real things the region stands for (sizes its cluster). */
  n: number;
  /** Fault nodes: [count, 1 late | 2 broken | 3 off]. */
  flags: [number, 1 | 2 | 3][];
  /** The tag: its big number, the "of" after it, what it counts, a short note and the meter's parts. */
  big: string;
  of?: string;
  k: string;
  note: string;
  parts: [number, string][];
}

export interface NetHandle {
  go(id: string): void;
  dispose(): void;
}

export function mountNet(host: HTMLElement, canvas: HTMLCanvasElement, tagsBox: HTMLElement, regions: NetRegion[], opts?: { onGo?: (id: string) => void; onHover?: (id: string | null) => void }): NetHandle;
