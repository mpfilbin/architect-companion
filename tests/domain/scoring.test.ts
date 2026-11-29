import { describe, expect, it } from "vitest";
import { STYLES, styleById, type StyleProfile } from "../../src/domain/catalog";
import { newQualityItem } from "../../src/domain/quality";
import { scoreStyle } from "../../src/domain/scoring";
import type { QualityItem } from "../../src/domain/types";

const fake = (id: string, ratings: Record<string, number>): StyleProfile => ({ ...STYLES[0], id, ratings });
const driver = (catalogId: string, priority: QualityItem["priority"], driving: boolean): QualityItem => ({
  ...newQualityItem(catalogId, catalogId), priority, driving,
});

describe("scoreStyle", () => {
  it("is the weighted average: high 3, medium 2, low 1, plus 2 when driving", () => {
    const style = fake("x", { performance: 4, security: 2 });
    // performance: high, not driving → weight 3; security: medium, driving → weight 4
    const score = scoreStyle(style, [driver("performance", "high", false), driver("security", "medium", true)], "");
    expect(score).toBeCloseTo((4 * 3 + 2 * 4) / 7, 10);
  });

  it("skips characteristics the style doesn't rate", () => {
    const style = fake("x", { performance: 4 });
    expect(scoreStyle(style, [driver("performance", "low", false), driver("privacy", "high", true)], "")).toBe(4);
  });

  it("is null when no driver is rated", () => {
    expect(scoreStyle(fake("x", {}), [driver("privacy", "high", true)], "")).toBeNull();
    expect(scoreStyle(fake("x", { performance: 3 }), [], "")).toBeNull();
  });

  it("applies the integration pattern for Microservices, clamped to 1–5", () => {
    const micro = fake("microservices", { performance: 5, simplicity: 1 });
    expect(scoreStyle(micro, [driver("performance", "high", false)], "choreography")).toBe(5);
    expect(scoreStyle(micro, [driver("simplicity", "high", false)], "choreography")).toBe(1);
    const real = styleById("microservices")!;
    const base = real.ratings.testability;
    expect(scoreStyle(real, [driver("testability", "high", false)], "orchestration")).toBe(Math.min(5, base + 1));
    // The base is already 5, so the clamp hides the adjustment; check it unclamped too.
    expect(scoreStyle(fake("microservices", { testability: 3 }), [driver("testability", "high", false)], "orchestration")).toBe(4);
  });
});
