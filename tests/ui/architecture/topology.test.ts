import { describe, expect, it } from "vitest";
import { STYLES } from "../../../src/domain/catalog";
import { TOPOLOGIES, TOPOLOGY_HEIGHT, TOPOLOGY_WIDTH } from "../../../src/ui/architecture/topology";

const inside = ([x, y]: [number, number]) => x >= 0 && x <= TOPOLOGY_WIDTH && y >= 0 && y <= TOPOLOGY_HEIGHT;

describe("TOPOLOGIES", () => {
  it("has a schematic for every style, and nothing else", () => {
    expect(Object.keys(TOPOLOGIES).sort()).toEqual(STYLES.map((s) => s.id).sort());
  });

  for (const [id, topology] of Object.entries(TOPOLOGIES)) {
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
});
