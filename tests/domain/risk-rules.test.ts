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

describe("Warning about a risk", () => {
  describe("when the residual rating is lowered but no mitigation is recorded", () => {
    it("warns that a mitigation is missing", () => {
      expect(warningsFor(risk({ residualEffect: "negligible", residualFrequency: "unlikely" }))).toEqual([
        "Residual impact is lower than the initial rating, but no mitigation is recorded.",
      ]);
    });
  });

  describe("when the residual rating is worse than the initial one", () => {
    const worse = risk({ initialEffect: "negligible", initialFrequency: "unlikely", residualEffect: "critical", residualFrequency: "likely", mitigation: "Cache" });

    it("warns first that it can only be a mistake", () => {
      expect(warningsFor(worse)[0]).toBe("Residual impact is higher than the initial rating. Check the ratings: mitigation should not make a risk worse.");
    });
  });

  describe("when the residual rating equals the initial one", () => {
    it("does not warn that it is higher", () => {
      expect(warningsFor(risk()).some((text) => text.includes("higher than the initial"))).toBe(false);
    });
  });

  describe("when the residual is unacceptable and the risk is open", () => {
    it("warns to record a further mitigation", () => {
      expect(warningsFor(risk())).toEqual([
        "Residual impact is Unacceptable. Record a further mitigation, or keep it open for a decision to proceed.",
      ]);
    });
  });

  describe("when the residual is unacceptable but the risk is closed", () => {
    it("does not warn", () => {
      expect(warningsFor(risk({ status: "closed" }))).toEqual([]);
    });
  });
});

describe("Matching a risk to a heat map cell", () => {
  const filter = { stage: "residual" as const, effect: "critical" as const, frequency: "likely" as const };

  describe("when the risk is open and rated in the cell", () => {
    it("matches", () => {
      expect(matchesCell(risk(), filter)).toBe(true);
    });
  });

  describe("when the risk is closed", () => {
    it("does not match", () => {
      expect(matchesCell(risk({ status: "closed" }), filter)).toBe(false);
    });
  });

  describe("when the risk's residual rating is in another cell", () => {
    it("does not match on the residual stage", () => {
      expect(matchesCell(risk({ residualEffect: "marginal" }), filter)).toBe(false);
    });

    it("matches on the initial stage when its initial rating is in the cell", () => {
      expect(matchesCell(risk({ residualEffect: "marginal" }), { ...filter, stage: "initial" })).toBe(true);
    });
  });
});

describe("Summarizing risks in a subtitle", () => {
  describe("when there are no risks", () => {
    it("says there are none yet", () => {
      expect(riskSubtitle([])).toBe("No risks yet");
    });
  });

  describe("when a risk is unacceptable", () => {
    it("counts it as unacceptable", () => {
      expect(riskSubtitle([risk()])).toBe("1 unacceptable");
    });
  });

  describe("when a risk is open but acceptable", () => {
    it("counts it as open", () => {
      expect(riskSubtitle([risk({ residualEffect: "negligible", residualFrequency: "unlikely", mitigation: "x" })])).toBe("1 open");
    });
  });
});

describe("Sorting risks", () => {
  describe("when risks are equal", () => {
    it("orders them by the number in their id, so RSK-1000 follows RSK-999", () => {
      expect(sortedRisks([risk({ id: "RSK-1000" }), risk({ id: "RSK-999" }), risk({ id: "RSK-100" })]).map((item) => item.id)).toEqual([
        "RSK-100", "RSK-999", "RSK-1000",
      ]);
    });
  });
});
