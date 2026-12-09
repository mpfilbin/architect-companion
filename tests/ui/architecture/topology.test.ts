import { describe, expect, it } from "vitest";
import { STYLES } from "../../../src/domain/catalog";
import { TOPOLOGIES, TOPOLOGY_HEIGHT, TOPOLOGY_WIDTH, topologyFor, type Topology } from "../../../src/ui/architecture/topology";

const inside = ([x, y]: [number, number]) => x >= 0 && x <= TOPOLOGY_WIDTH && y >= 0 && y <= TOPOLOGY_HEIGHT;

describe("The style schematics", () => {
  it("has one for every style, and nothing else", () => {
    expect(Object.keys(TOPOLOGIES).sort()).toEqual(STYLES.map((s) => s.id).sort());
  });

  const variants: [string, Topology][] = [
    ...Object.entries(TOPOLOGIES),
    ["microservices (orchestration)", topologyFor("microservices", "orchestration")!],
    ["microservices (choreography)", topologyFor("microservices", "choreography")!],
  ];

  describe.each(variants)("the %s schematic", (_id, topology) => {
    it("has a description", () => {
      expect(topology.description.length).toBeGreaterThan(20);
    });

    it("has more than one shape", () => {
      expect(topology.shapes.length).toBeGreaterThan(1);
    });

    it("keeps its shapes inside the drawing", () => {
      expect(topology.shapes.filter((s) => !(inside([s.x, s.y]) && inside([s.x + s.w, s.y + s.h]))).map((s) => s.label)).toEqual([]);
    });

    // About 5.5px per character at the 10px label size (9px for group labels), with a little padding.
    it("fits its labels in their shapes", () => {
      expect(topology.shapes.filter((s) => s.label.length * 5.5 > s.w - 4).map((s) => s.label)).toEqual([]);
    });

    it("keeps its edges inside the drawing", () => {
      expect(topology.edges.filter((e) => !(inside(e.from) && inside(e.to)))).toEqual([]);
    });
  });
});

describe("Choosing a schematic", () => {
  describe("when the style is Microservices", () => {
    it("draws the default one without an integration pattern", () => {
      expect(topologyFor("microservices", "")).toBe(TOPOLOGIES.microservices);
    });

    describe("with orchestration", () => {
      it("describes a central orchestrator", () => {
        expect(topologyFor("microservices", "orchestration")!.description).toMatch(/central orchestrator/);
      });

      it("accents the orchestrator", () => {
        expect(topologyFor("microservices", "orchestration")!.shapes.find((s) => s.accent)?.label).toBe("Orchestrator");
      });
    });

    describe("with choreography", () => {
      it("describes an event broker", () => {
        expect(topologyFor("microservices", "choreography")!.description).toMatch(/event broker/);
      });

      it("accents the event broker", () => {
        expect(topologyFor("microservices", "choreography")!.shapes.find((s) => s.accent)?.label).toBe("Event broker");
      });

      it("draws four dashed two-way edges", () => {
        expect(topologyFor("microservices", "choreography")!.edges.filter((e) => e.both && e.dashed)).toHaveLength(4);
      });
    });
  });

  describe("when the style is another", () => {
    it("draws the same whatever the pattern", () => {
      expect(topologyFor("layered", "orchestration")).toBe(TOPOLOGIES.layered);
    });
  });

  describe("when the style is unknown", () => {
    it("has no schematic", () => {
      expect(topologyFor("unknown", "")).toBeUndefined();
    });
  });
});
