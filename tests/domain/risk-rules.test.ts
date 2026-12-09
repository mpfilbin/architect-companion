import { describe, expect, it } from "vitest";
import { matchesCell, riskSubtitle, warningsFor } from "../../src/domain/risk-rules";
import { sortedRisks } from "../../src/domain/risks";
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
  it("flags a residual rating that is worse than the initial one, which can only be a mistake", () => {
    const worse = risk({ initialEffect: "negligible", initialFrequency: "unlikely", residualEffect: "critical", residualFrequency: "likely", mitigation: "Cache" });
    expect(warningsFor(worse)[0]).toBe("Residual impact is higher than the initial rating. Check the ratings: mitigation should not make a risk worse.");
    expect(warningsFor(risk({ residualEffect: "critical", residualFrequency: "likely" })).some((text) => text.includes("higher than the initial"))).toBe(false);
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

describe("sortedRisks", () => {
  it("orders equal risks by the number in their id, so RSK-1000 follows RSK-999", () => {
    expect(sortedRisks([risk({ id: "RSK-1000" }), risk({ id: "RSK-999" }), risk({ id: "RSK-100" })]).map((item) => item.id)).toEqual([
      "RSK-100", "RSK-999", "RSK-1000",
    ]);
  });
});
