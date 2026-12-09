import { describe, expect, it } from "vitest";
import { STYLES, styleById, type StyleProfile } from "../../src/domain/catalog";
import { newQualityItem } from "../../src/domain/quality";
import { scoreStyle } from "../../src/domain/scoring";
import type { QualityItem } from "../../src/domain/types";

const fake = (id: string, ratings: Record<string, number>): StyleProfile => ({ ...STYLES[0], id, ratings });
const driver = (catalogId: string, priority: QualityItem["priority"], driving: boolean): QualityItem => ({
  ...newQualityItem(catalogId, catalogId), priority, driving,
});

describe("Scoring an architecture style", () => {
  describe("when the style rates the characteristics", () => {
    it("is the average of the ratings weighted by priority (high 3, medium 2, low 1), plus 2 when driving", () => {
      const style = fake("x", { performance: 4, security: 2 });
      // performance: high, not driving → weight 3; security: medium, driving → weight 4
      const score = scoreStyle(style, [driver("performance", "high", false), driver("security", "medium", true)], "");
      expect(score).toBeCloseTo((4 * 3 + 2 * 4) / 7, 10);
    });
  });

  describe("when a characteristic is one the style does not rate", () => {
    it("skips it", () => {
      const style = fake("x", { performance: 4 });
      expect(scoreStyle(style, [driver("performance", "low", false), driver("privacy", "high", true)], "")).toBe(4);
    });
  });

  describe("when none of the characteristics is rated by the style", () => {
    it("is null", () => {
      expect(scoreStyle(fake("x", {}), [driver("privacy", "high", true)], "")).toBeNull();
    });
  });

  describe("when there are no characteristics", () => {
    it("is null", () => {
      expect(scoreStyle(fake("x", { performance: 3 }), [], "")).toBeNull();
    });
  });

  describe("when the style is Microservices and the integration pattern is choreography", () => {
    const micro = fake("microservices", { performance: 5, simplicity: 1 });

    it("clamps a raised rating to 5", () => {
      expect(scoreStyle(micro, [driver("performance", "high", false)], "choreography")).toBe(5);
    });

    it("clamps a lowered rating to 1", () => {
      expect(scoreStyle(micro, [driver("simplicity", "high", false)], "choreography")).toBe(1);
    });
  });

  describe("when the style is Microservices and the integration pattern is orchestration", () => {
    it("raises the testability rating by one, up to 5", () => {
      const base = styleById("microservices")!.ratings.testability;
      expect(scoreStyle(styleById("microservices")!, [driver("testability", "high", false)], "orchestration")).toBe(Math.min(5, base + 1));
    });

    it("raises a rating that is not already at the cap by exactly one", () => {
      expect(scoreStyle(fake("microservices", { testability: 3 }), [driver("testability", "high", false)], "orchestration")).toBe(4);
    });
  });
});
