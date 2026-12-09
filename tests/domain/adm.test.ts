import { describe, expect, it } from "vitest";
import { ADM_GUIDE, ADM_PHASES } from "../../src/domain/adm";

describe("The ADM guide", () => {
  it("covers every phase, in the same order", () => {
    expect(ADM_GUIDE.map((guide) => guide.id)).toEqual(ADM_PHASES.map((phase) => phase.id));
  });

  describe.each(ADM_GUIDE.map((guide) => [guide.id, guide] as const))("for the %s phase", (_id, guide) => {
    it("lists at least four key activities", () => {
      expect(guide.activities.length).toBeGreaterThanOrEqual(4);
    });

    it("lists at most seven key activities", () => {
      expect(guide.activities.length).toBeLessThanOrEqual(7);
    });

    it("writes every activity as a plain sentence ending in a full stop", () => {
      expect(guide.activities.filter((activity) => !/^[A-Z][^<>]{20,}\.$/.test(activity))).toEqual([]);
    });

    it("lists no activity twice", () => {
      expect(new Set(guide.activities).size).toBe(guide.activities.length);
    });

    it("gives a purpose", () => {
      expect(guide.purpose.length).toBeGreaterThan(30);
    });

    it("gives the outputs", () => {
      expect(guide.outputs.length).toBeGreaterThan(20);
    });
  });
});
