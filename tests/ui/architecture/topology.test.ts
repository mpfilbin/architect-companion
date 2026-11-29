import { describe, expect, it } from "vitest";
import { STYLES } from "../../../src/domain/catalog";
import { TOPOLOGIES, TOPOLOGY_HEIGHT, TOPOLOGY_WIDTH, topologyFor, type Topology } from "../../../src/ui/architecture/topology";

const inside = ([x, y]: [number, number]) => x >= 0 && x <= TOPOLOGY_WIDTH && y >= 0 && y <= TOPOLOGY_HEIGHT;

describe("TOPOLOGIES", () => {
  it("has a schematic for every style, and nothing else", () => {
    expect(Object.keys(TOPOLOGIES).sort()).toEqual(STYLES.map((s) => s.id).sort());
  });

  const variants: [string, Topology][] = [
    ...Object.entries(TOPOLOGIES),
    ["microservices (orchestration)", topologyFor("microservices", "orchestration")!],
    ["microservices (choreography)", topologyFor("microservices", "choreography")!],
  ];
  for (const [id, topology] of variants) {
    it(`${id}: shapes and edges stay inside the drawing and labels fit`, () => {
      expect(topology.description.length).toBeGreaterThan(20);
      expect(topology.shapes.length).toBeGreaterThan(1);
      for (const s of topology.shapes) {
        expect(inside([s.x, s.y]) && inside([s.x + s.w, s.y + s.h]), `${s.label} at ${s.x},${s.y}`).toBe(true);
        // About 5.5px per character at the 10px label size (9px for group labels), with a little padding.
        expect(s.label.length * 5.5, `"${s.label}" in ${s.w}px`).toBeLessThanOrEqual(s.w - 4);
      }
      for (const e of topology.edges) expect(inside(e.from) && inside(e.to), JSON.stringify(e)).toBe(true);
    });
  }

  it("draws Microservices by its integration pattern, and other styles the same whatever the pattern", () => {
    expect(topologyFor("microservices", "")).toBe(TOPOLOGIES.microservices);
    const orchestration = topologyFor("microservices", "orchestration")!;
    expect(orchestration.description).toMatch(/central orchestrator/);
    expect(orchestration.shapes.find((s) => s.accent)?.label).toBe("Orchestrator");
    const choreography = topologyFor("microservices", "choreography")!;
    expect(choreography.description).toMatch(/event broker/);
    expect(choreography.shapes.find((s) => s.accent)?.label).toBe("Event broker");
    expect(choreography.edges.filter((e) => e.both && e.dashed)).toHaveLength(4);
    expect(topologyFor("layered", "orchestration")).toBe(TOPOLOGIES.layered);
    expect(topologyFor("unknown", "")).toBeUndefined();
  });
});
