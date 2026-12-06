import { describe, expect, it } from "vitest";
import { blankChangeRequest } from "../../src/domain/change-requests";
import { projectHealth } from "../../src/domain/health";
import { blankPrinciple } from "../../src/domain/principles";
import { blankReview } from "../../src/domain/reviews";
import type { ArchitectureRisk, Requirement } from "../../src/domain/types";
import { emptyData, sampleAdr } from "../support/fixtures";

const NOW = new Date("2026-03-01T00:00:00Z");

function risk(overrides: Partial<ArchitectureRisk> = {}): ArchitectureRisk {
  return {
    id: "K1", name: "Vendor lock-in", description: "", category: "technical", admPhase: "G",
    initialEffect: "catastrophic", initialFrequency: "frequent", mitigation: "",
    residualEffect: "catastrophic", residualFrequency: "frequent", owner: "", status: "identified",
    adrIds: [], notes: "", ...overrides,
  };
}

function requirement(overrides: Partial<Requirement> = {}): Requirement {
  return {
    id: "R1", statement: "Export invoices as CSV", type: "functional", priority: "should",
    source: "Finance", status: "captured", acceptanceCriteria: "", linkedCharacteristics: [],
    adrIds: [], notes: "", ...overrides,
  };
}

describe("projectHealth", () => {
  it("flags only the missing style on an empty project", () => {
    expect(projectHealth(emptyData(), NOW).map((issue) => issue.id)).toEqual(["no-style"]);
  });

  it("is clean once a known style is chosen", () => {
    const data = emptyData();
    data.architecture.primaryStyleId = "layered";
    expect(projectHealth(data, NOW)).toEqual([]);
  });

  it("puts unacceptable risks first, and flags them as lacking a decision", () => {
    const data = emptyData();
    data.architecture.primaryStyleId = "layered";
    data.risks.items = [risk()];
    const ids = projectHealth(data, NOW).map((issue) => issue.id);
    expect(ids).toEqual(["risks-unacceptable", "risks-no-decision"]);
  });

  it("lists the issues most severe first, and in the order they are checked within a tone", () => {
    const data = emptyData();
    // No style chosen (orange), a vague requirement (yellow), a dangling link (orange), an unacceptable risk (red).
    data.requirements.items = [requirement({ statement: "The UI must be fast", adrIds: ["0009"] })];
    data.risks.items = [risk()];
    const issues = projectHealth(data, NOW);
    const rank = { red: 0, orange: 1, yellow: 2 };
    expect(issues.map((issue) => rank[issue.tone])).toEqual([...issues.map((issue) => rank[issue.tone])].sort());
    expect(issues[0].tone).toBe("red");
    expect(issues.at(-1)!.tone).toBe("yellow");
    const orange = issues.filter((issue) => issue.tone === "orange").map((issue) => issue.id);
    expect(orange.indexOf("no-style")).toBeLessThan(orange.indexOf("links-dangling"));
  });

  it("ignores closed risks", () => {
    const data = emptyData();
    data.architecture.primaryStyleId = "layered";
    data.risks.items = [risk({ status: "closed" })];
    expect(projectHealth(data, NOW)).toEqual([]);
  });

  it("reports links to missing decisions and vague requirements", () => {
    const data = emptyData();
    data.architecture.primaryStyleId = "layered";
    data.requirements.items = [requirement({ statement: "The UI must be fast", adrIds: ["0009"] })];
    const issues = projectHealth(data, NOW);
    expect(issues.map((issue) => issue.id)).toEqual(["links-dangling", "requirements-unqualified"]);
    expect(issues[0].detail).toBe("Decision 0009 no longer exists. Relink or remove it.");
  });

  it("flags decisions proposed for more than 30 days", () => {
    const data = emptyData();
    data.architecture.primaryStyleId = "layered";
    data.adrs = [sampleAdr({ date: "2026-01-01" }), sampleAdr({ id: "0002", fileName: "0002-x.md", date: "2026-02-20" })];
    const issues = projectHealth(data, NOW);
    expect(issues.map((issue) => issue.id)).toEqual(["adrs-stale"]);
    expect(issues[0].detail).toBe("0001 Use a modular monolith");
  });

  describe("governance and principle references that lead nowhere", () => {
    const base = () => {
      const data = emptyData();
      data.architecture.primaryStyleId = "layered";
      return data;
    };

    it("reports a review that names a deleted work package or block", () => {
      const data = base();
      data.reviews.items = [{ ...blankReview([]), id: "REV-001", name: "Gate", workPackageIds: ["WP-002"], blockIds: ["b9"] }];
      const issue = projectHealth(data, NOW).find((entry) => entry.id === "reviews-broken")!;
      expect(issue).toMatchObject({ tone: "orange", count: 2, to: "/governance" });
      expect(issue.detail).toContain("REV-001 to WP-002, REV-001 to b9");
    });

    it("reports a change request that names a deleted review", () => {
      const data = base();
      data.changeRequests.items = [{ ...blankChangeRequest([]), id: "CR-001", name: "Move", reviewIds: ["REV-009"] }];
      const issue = projectHealth(data, NOW).find((entry) => entry.id === "changes-broken")!;
      expect(issue).toMatchObject({ tone: "orange", count: 1, to: "/governance/changes" });
      expect(issue.detail).toContain("CR-001 to REV-009");
    });

    it("reports a principle linked to a deleted requirement, but a missing decision only once", () => {
      const data = base();
      data.principles.items = [{ ...blankPrinciple([]), id: "PRN-001", name: "P", links: [{ kind: "requirement", id: "REQ-009" }, { kind: "decision", id: "0009" }] }];
      const ids = projectHealth(data, NOW).map((entry) => entry.id);
      expect(ids.filter((id) => id === "principle-links-broken")).toHaveLength(1);
      expect(ids.filter((id) => id === "links-dangling")).toHaveLength(1);
      expect(projectHealth(data, NOW).find((entry) => entry.id === "principle-links-broken")!.detail).toContain("PRN-001 to REQ-009");
    });

    it("does not count a link to a deleted decision as recording a finding", () => {
      const data = base();
      data.reviews.items = [{ ...blankReview([]), id: "REV-001", name: "Gate", status: "done", outcome: "departure", departure: "x", links: [{ kind: "decision", id: "0009" }] }];
      const ids = projectHealth(data, NOW).map((entry) => entry.id);
      expect(ids).toContain("reviews-unrecorded");
      expect(ids.filter((id) => id === "reviews-broken")).toHaveLength(0);
    });
  });
});
