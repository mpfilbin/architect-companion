import { describe, expect, it } from "vitest";
import { ADM_GUIDE, ADM_PHASES } from "../../src/domain/adm";

describe("ADM_GUIDE", () => {
  it("covers every phase, in the same order", () => {
    expect(ADM_GUIDE.map((guide) => guide.id)).toEqual(ADM_PHASES.map((phase) => phase.id));
  });

  it("lists four to seven key activities for every phase, each a plain sentence ending in a full stop", () => {
    for (const guide of ADM_GUIDE) {
      expect(guide.activities.length, guide.id).toBeGreaterThanOrEqual(4);
      expect(guide.activities.length, guide.id).toBeLessThanOrEqual(7);
      for (const activity of guide.activities) {
        expect(activity, `${guide.id}: ${activity}`).toMatch(/^[A-Z][^<>]{20,}\.$/);
      }
      expect(new Set(guide.activities).size, guide.id).toBe(guide.activities.length);
    }
  });

  it("gives every phase a purpose and outputs as well", () => {
    for (const guide of ADM_GUIDE) {
      expect(guide.purpose.length, guide.id).toBeGreaterThan(30);
      expect(guide.outputs.length, guide.id).toBeGreaterThan(20);
    }
  });
});
