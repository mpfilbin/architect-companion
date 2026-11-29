import { describe, expect, it } from "vitest";
import { matchesCell, riskSubtitle, warningsFor } from "../../src/domain/risk-rules";
import type { ArchitectureRisk } from "../../src/domain/types";

const risk = (overrides: Partial<ArchitectureRisk> = {}): ArchitectureRisk => ({
  id: "RSK-001", name: "Vendor lock-in", description: "", category: "technical", admPhase: "G",
  initialEffect: "critical", initialFrequency: "likely", mitigation: "",
  residualEffect: "critical", residualFrequency: "likely", owner: "", status: "identified",
  adrIds: [], notes: "", ...overrides,
});

describe("warningsFor", () => {
  it("flags a lowered residual with no mitigation", () => {
    expect(warningsFor(risk({ residualEffect: "negligible", residualFrequency: "unlikely" }))).toEqual([
      "Residual impact is lower than the initial rating, but no mitigation is recorded.",
    ]);
  });
  it("flags an open unacceptable residual", () => {
    expect(warningsFor(risk())).toEqual([
      "Residual impact is Unacceptable. Record a further mitigation, or keep it open for a decision to proceed.",
    ]);
    expect(warningsFor(risk({ status: "closed" }))).toEqual([]);
  });
});

describe("matchesCell", () => {
  it("matches open risks by stage and cell", () => {
    const filter = { stage: "residual" as const, effect: "critical" as const, frequency: "likely" as const };
    expect(matchesCell(risk(), filter)).toBe(true);
    expect(matchesCell(risk({ status: "closed" }), filter)).toBe(false);
    expect(matchesCell(risk({ residualEffect: "marginal" }), filter)).toBe(false);
    expect(matchesCell(risk({ residualEffect: "marginal" }), { ...filter, stage: "initial" })).toBe(true);
  });
});

describe("riskSubtitle", () => {
  it("prefers unacceptable, then open, then empty", () => {
    expect(riskSubtitle([])).toBe("No risks yet");
    expect(riskSubtitle([risk()])).toBe("1 unacceptable");
    expect(riskSubtitle([risk({ residualEffect: "negligible", residualFrequency: "unlikely", mitigation: "x" })])).toBe("1 open");
  });
});
