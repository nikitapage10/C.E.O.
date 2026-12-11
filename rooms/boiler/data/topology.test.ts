import { describe, expect, it } from "vitest";
import { buildTopology, TOPO_EDGES, TOPO_NODES } from "./topology.ts";
import type { GEdge, GNode } from "./systemsGraph.ts";

const node = (id: string, state: GNode["state"]): GNode => ({ id, l: id, s: id, k: "service", state });
const edge = (a: string, b: string, state: GEdge["state"]): GEdge => ({ a, b, room: "boiler", state });

describe("buildTopology", () => {
  it("keeps every part and connection, with the model's states where it has them", () => {
    const t = buildTopology({ nodes: { github: node("github", "ok"), claude: node("claude", "bad") }, over: [edge("foundry", "github", "bad")], flows: { foundry: { edges: [] }, boiler: { edges: [] }, archive: { edges: [] }, relay: { edges: [] } } as never }, {});
    expect(t.nodes).toHaveLength(TOPO_NODES.length);
    expect(t.edges).toHaveLength(TOPO_EDGES.length);
    expect(t.edges.find((e) => e.a === "foundry" && e.b === "github")?.st).toBe("leak");
    // Not in the model: the worse of its two parts (Claude API is down here).
    expect(t.edges.find((e) => e.a === "skippychat" && e.b === "claude")?.st).toBe("leak");
  });

  it("reads a part the model doesn't know from its own link, and an off part switches its lines off", () => {
    const t = buildTopology({ nodes: {}, over: [], flows: { foundry: { edges: [] }, boiler: { edges: [] }, archive: { edges: [] }, relay: { edges: [] } } as never }, { govee: "off", switchbot: "slow" });
    expect(t.nodes.find((n) => n.id === "govee")?.st).toBe("off");
    expect(t.edges.find((e) => e.a === "haven" && e.b === "govee")?.st).toBe("off");
    expect(t.edges.find((e) => e.a === "haven" && e.b === "switchbot")?.st).toBe("late");
    expect(Object.keys(t.info).length).toBeGreaterThan(20);
  });
});
