import { describe, expect, it } from "vitest";
import { blankChangeRequest } from "../../src/domain/change-requests";
import { projectHealth } from "../../src/domain/health";
import { blankPrinciple, type Principle } from "../../src/principles/model/principles";
import { blankReview } from "../../src/domain/reviews";
import type { ArchitectureRisk, ProjectData, Requirement } from "../../src/domain/types";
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
    source: "Finance", status: "captured", acceptanceCriteria: "", linkedCharacteristics: [], adrIds: [], notes: "", ...overrides,
  };
}

/** A project with a style chosen, so that no issue is raised until the test adds one. */
const styled = (): ProjectData => {
  const data = emptyData();
  data.architecture.primaryStyleId = "layered";
  return data;
};
const ids = (data: ProjectData) => projectHealth(data, NOW).map((issue) => issue.id);

describe("Checking the health of a project", () => {
  describe("when the project is empty", () => {
    it("flags only the missing style", () => {
      expect(ids(emptyData())).toEqual(["no-style"]);
    });
  });

  describe("when a known style is chosen", () => {
    it("is clean", () => {
      expect(projectHealth(styled(), NOW)).toEqual([]);
    });
  });

  describe("when a risk is unacceptable and has no decision", () => {
    it("puts the unacceptable risk first, then the missing decision", () => {
      const data = styled();
      data.risks.items = [risk()];
      expect(ids(data)).toEqual(["risks-unacceptable", "risks-no-decision"]);
    });
  });

  describe("when the only risk is closed", () => {
    it("ignores it", () => {
      const data = styled();
      data.risks.items = [risk({ status: "closed" })];
      expect(projectHealth(data, NOW)).toEqual([]);
    });
  });

  describe("when a requirement is vague and links to a missing decision", () => {
    const data = () => {
      const d = styled();
      d.requirements.items = [requirement({ statement: "The UI must be fast", adrIds: ["0009"] })];
      return d;
    };

    it("reports the link, then the requirement", () => {
      expect(ids(data())).toEqual(["links-dangling", "requirements-unqualified"]);
    });

    it("says which decision no longer exists", () => {
      expect(projectHealth(data(), NOW)[0].detail).toBe("Decision 0009 no longer exists. Relink or remove it.");
    });
  });

  describe("when a decision has been proposed for more than 30 days and another for less", () => {
    const issues = () => {
      const data = styled();
      data.adrs = [sampleAdr({ date: "2026-01-01" }), sampleAdr({ id: "0002", fileName: "0002-x.md", date: "2026-02-20" })];
      return projectHealth(data, NOW);
    };

    it("flags only the stale one", () => {
      expect(issues().map((issue) => issue.id)).toEqual(["adrs-stale"]);
    });

    it("names the stale decision", () => {
      expect(issues()[0].detail).toBe("0001 Use a modular monolith");
    });
  });

  describe("when issues have different tones", () => {
    const issues = () => {
      const data = emptyData();
      // No style chosen (orange), a vague requirement (yellow), a dangling link (orange), an unacceptable risk (red).
      data.requirements.items = [requirement({ statement: "The UI must be fast", adrIds: ["0009"] })];
      data.risks.items = [risk()];
      return projectHealth(data, NOW);
    };
    const rank = { red: 0, orange: 1, yellow: 2 };

    it("lists the most severe first", () => {
      const ranks = issues().map((issue) => rank[issue.tone]);
      expect(ranks).toEqual([...ranks].sort());
    });

    it("starts with a red issue", () => {
      expect(issues()[0].tone).toBe("red");
    });

    it("ends with a yellow issue", () => {
      expect(issues().at(-1)!.tone).toBe("yellow");
    });

    it("keeps the order they are checked in within a tone", () => {
      const orange = issues().filter((issue) => issue.tone === "orange").map((issue) => issue.id);
      expect(orange.indexOf("no-style")).toBeLessThan(orange.indexOf("links-dangling"));
    });
  });
});

describe("Checking references that lead nowhere", () => {
  describe("when a review names a deleted work package and block", () => {
    const issue = () => {
      const data = styled();
      data.reviews.items = [{ ...blankReview([]), id: "REV-001", name: "Gate", workPackageIds: ["WP-002"], blockIds: ["b9"] }];
      return projectHealth(data, NOW).find((entry) => entry.id === "reviews-broken")!;
    };

    it("is an orange issue counting both, linking to Governance", () => {
      expect(issue()).toMatchObject({ tone: "orange", count: 2, to: "/governance" });
    });

    it("names both broken references", () => {
      expect(issue().detail).toContain("REV-001 to WP-002, REV-001 to b9");
    });
  });

  describe("when a change request names a deleted review", () => {
    const issue = () => {
      const data = styled();
      data.changeRequests.items = [{ ...blankChangeRequest([]), id: "CR-001", name: "Move", reviewIds: ["REV-009"] }];
      return projectHealth(data, NOW).find((entry) => entry.id === "changes-broken")!;
    };

    it("is an orange issue linking to the Change requests tab", () => {
      expect(issue()).toMatchObject({ tone: "orange", count: 1, to: "/governance/changes" });
    });

    it("names the broken reference", () => {
      expect(issue().detail).toContain("CR-001 to REV-009");
    });
  });

  describe("when a principle links to a deleted requirement and a missing decision", () => {
    const data = () => {
      const d = styled();
      d.principles.items = [{ ...blankPrinciple([]), id: "PRN-001", name: "P", links: [{ kind: "requirement", id: "REQ-009" }, { kind: "decision", id: "0009" }] }];
      return d;
    };

    it("reports the broken principle link once", () => {
      expect(ids(data()).filter((id) => id === "principle-links-broken")).toHaveLength(1);
    });

    it("reports the missing decision once, as a dangling link", () => {
      expect(ids(data()).filter((id) => id === "links-dangling")).toHaveLength(1);
    });

    it("names the deleted requirement", () => {
      expect(projectHealth(data(), NOW).find((entry) => entry.id === "principle-links-broken")!.detail).toContain("PRN-001 to REQ-009");
    });
  });

  describe("when a done review's only decision link is to a deleted decision", () => {
    const data = () => {
      const d = styled();
      d.reviews.items = [{ ...blankReview([]), id: "REV-001", name: "Gate", status: "done", outcome: "departure", departure: "x", links: [{ kind: "decision", id: "0009" }] }];
      return d;
    };

    it("still counts the finding as unrecorded", () => {
      expect(ids(data())).toContain("reviews-unrecorded");
    });

    it("does not report the review's references as broken", () => {
      expect(ids(data())).not.toContain("reviews-broken");
    });
  });
});

describe("Checking the health of principles", () => {
  const aPrinciple = (overrides: Partial<Principle> = {}): Principle => ({ ...blankPrinciple([]), name: "Buy before build", statement: "Prefer products.", ...overrides });
  const withPrinciples = (...items: Principle[]) => ({ ...emptyData(), adrs: [sampleAdr()], principles: { items } });

  describe("when a principle is accepted but unexplained and links to a missing decision", () => {
    const issues = () => projectHealth(withPrinciples(aPrinciple({ status: "accepted", links: [{ kind: "decision", id: "0009" }] })));

    it("flags it as unexplained", () => {
      expect(issues().find((i) => i.id === "principles-unexplained")).toMatchObject({ count: 1, to: "/principles", detail: "PRN-001 Buy before build" });
    });

    it("flags the missing decision", () => {
      expect(issues().find((i) => i.id === "links-dangling")?.detail).toContain("0009");
    });
  });

  describe("when a principle is only proposed", () => {
    it("does not flag it as unexplained", () => {
      expect(projectHealth(withPrinciples(aPrinciple())).map((i) => i.id)).not.toContain("principles-unexplained");
    });
  });
});
