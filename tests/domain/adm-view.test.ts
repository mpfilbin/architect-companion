import { describe, expect, it } from "vitest";
import { newBlock } from "../../src/domain/architecture";
import { ADM_PHASES } from "../../src/domain/adm";
import { admRows, blocksWithoutDomain } from "../../src/domain/adm-view";
import { blankChangeRequest } from "../../src/domain/change-requests";
import { blankReview } from "../../src/domain/reviews";
import { blankRisk } from "../../src/domain/risks";
import { blankWorkPackage } from "../../src/domain/roadmap";
import type { ArchitectureRisk, BuildingBlock, ChangeRequest, ProjectData, WorkPackage } from "../../src/domain/types";
import { emptyData } from "../support/fixtures";

const block = (id: string, overrides: Partial<BuildingBlock> = {}): BuildingBlock => ({ ...newBlock({ name: id, kind: "Service", responsibility: "" }, id), ...overrides });
const wp = (id: string, overrides: Partial<WorkPackage> = {}): WorkPackage => ({ ...blankWorkPackage([]), id, name: id, ...overrides });
const risk = (id: string, overrides: Partial<ArchitectureRisk> = {}): ArchitectureRisk => ({ ...blankRisk([]), id, name: id, ...overrides });
const row = (data: ProjectData, id: string) => admRows(data).find((r) => r.id === id)!;

describe("Summarizing the ADM phases", () => {
  describe("when the project is empty", () => {
    const rows = () => admRows(emptyData());

    it("has a row for every ADM phase, in order", () => {
      expect(rows().map((r) => r.id)).toEqual(ADM_PHASES.map((p) => p.id));
    });

    it("labels every row with its phase's label", () => {
      expect(rows().map((r) => r.label)).toEqual(ADM_PHASES.map((p) => p.label));
    });

    it.each([
      ["preliminary", "No principles yet"],
      ["A", "Vision not written · 0 stakeholders"],
      ["B", "0 business blocks · 0 gaps"],
      ["C", "0 application and data blocks · 0 gaps"],
      ["D", "0 technology blocks · 0 gaps"],
      ["E", "0 work packages · 0 gaps without one"],
      ["F", "0 transitions · 0 of 0 work packages done"],
      ["G", "0 reviews · 0 non-compliant"],
      ["H", "0 change requests · 0 open"],
      ["requirements", "0 requirements"],
    ])("says what phase %s holds: %s", (id, line) => {
      expect(row(emptyData(), id).line).toBe(line);
    });

    it.each([
      ["preliminary", "principles"],
      ["A", "vision"],
      ["B", "architecture"],
      ["C", "architecture"],
      ["D", "architecture"],
      ["E", "roadmap"],
      ["F", "roadmap"],
      ["G", "governance"],
      ["H", "governance"],
      ["requirements", "requirements"],
    ])("covers phase %s with the %s module", (id, module) => {
      expect(row(emptyData(), id)).toMatchObject({ covered: true, target: { module } });
    });
  });

  describe("when the project has principles, a vision and stakeholders", () => {
    const withStakeholders = (count: number, status?: "approved") => {
      const data = emptyData();
      data.principles.items = [{ id: "PRN-001" } as never];
      data.stakeholders.items = Array.from({ length: count }, (_, i) => ({ id: `STK-00${i + 1}` }) as never);
      data.vision.vision = "One ledger";
      if (status) data.vision.status = status;
      return data;
    };

    it("counts the principles", () => {
      expect(row(withStakeholders(2), "preliminary").line).toBe("1 principle");
    });

    it("counts the stakeholders and calls an unapproved vision a draft", () => {
      expect(row(withStakeholders(2), "A").line).toBe("Vision draft · 2 stakeholders");
    });

    it("calls an approved vision approved", () => {
      expect(row(withStakeholders(2, "approved"), "A").line).toBe("Vision approved · 2 stakeholders");
    });

    it("uses the singular for one stakeholder", () => {
      expect(row(withStakeholders(1, "approved"), "A").line).toBe("Vision approved · 1 stakeholder");
    });
  });

  describe("when the project has business blocks", () => {
    const withBlocks = () => {
      const data = emptyData();
      data.architecture.blocks = [
        block("a", { domain: "business", kind: "Business capability", state: "new" }),
        block("b", { domain: "business", kind: "Role" }),
        block("c", { domain: "application", state: "new" }),
      ];
      return data;
    };

    it("counts the business blocks and those that are gaps on phase B", () => {
      expect(row(withBlocks(), "B").line).toBe("2 business blocks · 1 gap");
    });

    it("opens the building blocks tab of the architecture module", () => {
      expect(row(withBlocks(), "B")).toMatchObject({ covered: true, target: { module: "architecture", tab: "blocks" } });
    });

    it("counts the application block on phase C", () => {
      expect(row(withBlocks(), "C").line).toBe("1 application and data block · 1 gap");
    });

    it("finds no block without a domain", () => {
      expect(blocksWithoutDomain(withBlocks())).toBe(0);
    });

    it("uses the singular and no gaps for one retained block", () => {
      const data = emptyData();
      data.architecture.blocks = [block("a", { domain: "business" })];
      expect(row(data, "B").line).toBe("1 business block · 0 gaps");
    });
  });

  describe("when the building blocks are split between application, data and technology", () => {
    const withBlocks = () => {
      const data = emptyData();
      data.architecture.blocks = [
        block("a", { domain: "application", state: "changed" }),
        block("b", { domain: "data" }),
        block("c", { domain: "technology", state: "new" }),
        block("d", { domain: "technology", state: "retired" }),
        block("e", { state: "new" }),
      ];
      return data;
    };

    it("counts application and data blocks together on phase C, with their gaps", () => {
      expect(row(withBlocks(), "C").line).toBe("2 application and data blocks · 1 gap");
    });

    it("counts technology blocks on phase D, with their gaps", () => {
      expect(row(withBlocks(), "D").line).toBe("2 technology blocks · 2 gaps");
    });

    it("counts a block without a domain", () => {
      expect(blocksWithoutDomain(withBlocks())).toBe(1);
    });

    it("finds none in an empty project", () => {
      expect(blocksWithoutDomain(emptyData())).toBe(0);
    });
  });

  describe("when the project has work packages and transitions", () => {
    const withRoadmap = () => {
      const data = emptyData();
      data.architecture.blocks = [block("a", { state: "new" }), block("b", { state: "changed" }), block("c")];
      data.roadmap = {
        transitions: [{ id: "TR-001", name: "One", timing: "", description: "" }],
        workPackages: [wp("WP-001", { blockIds: ["a"], status: "done" }), wp("WP-002", { blockIds: ["b"], status: "dropped" })],
      };
      return data;
    };

    it("counts the work packages and the gaps without one on phase E", () => {
      expect(row(withRoadmap(), "E").line).toBe("2 work packages · 1 gap without one");
    });

    it("counts transitions and the work done on phase F, leaving out a dropped work package since that work will not happen", () => {
      expect(row(withRoadmap(), "F").line).toBe("1 transition · 1 of 1 work package done");
    });
  });

  describe("when the project has compliance reviews", () => {
    const withReviews = (count: 1 | 3) => {
      const data = emptyData();
      data.reviews.items = [
        { ...blankReview([]), id: "REV-001", status: "done", outcome: "non-compliant" },
        { ...blankReview([]), id: "REV-002", status: "done", outcome: "compliant" },
        { ...blankReview([]), id: "REV-003" },
      ];
      if (count === 1) data.reviews.items = [data.reviews.items[1]];
      return data;
    };

    it("counts the reviews and those that found non-compliance on phase G", () => {
      expect(row(withReviews(3), "G").line).toBe("3 reviews · 1 non-compliant");
    });

    it("opens the governance module", () => {
      expect(row(withReviews(3), "G")).toMatchObject({ covered: true, target: { module: "governance", tab: null } });
    });

    it("uses the singular for one review", () => {
      expect(row(withReviews(1), "G").line).toBe("1 review · 0 non-compliant");
    });
  });

  describe("when the project has change requests", () => {
    const request = (id: string, status: ChangeRequest["status"]) => ({ ...blankChangeRequest([]), id, status });
    const withRequests = (requests: ChangeRequest[]) => {
      const data = emptyData();
      data.changeRequests.items = requests;
      return data;
    };
    const five = () => withRequests([request("CHG-001", "raised"), request("CHG-002", "approved"), request("CHG-003", "rejected"), request("CHG-004", "implemented"), request("CHG-005", "assessed")]);

    it("counts the requests and those still open on phase H", () => {
      expect(row(five(), "H").line).toBe("5 change requests · 3 open");
    });

    it("opens the Change requests tab", () => {
      expect(row(five(), "H")).toMatchObject({ covered: true, target: { module: "governance", tab: "changes" } });
    });

    it("uses the singular for one implemented request", () => {
      expect(row(withRequests([request("CHG-001", "implemented")]), "H").line).toBe("1 change request · 0 open");
    });
  });

  describe("when the project has requirements", () => {
    it("counts them", () => {
      const data = emptyData();
      data.requirements.items = [{ id: "REQ-001" } as never];
      expect(row(data, "requirements").line).toBe("1 requirement");
    });
  });

  describe("when risks are tagged with phases", () => {
    it("counts the open ones on the phase they are tagged with, even one the plugin does not model", () => {
      const data = emptyData();
      data.risks.items = [
        risk("RSK-001", { admPhase: "C" }),
        risk("RSK-002", { admPhase: "C", status: "mitigating" }),
        risk("RSK-003", { admPhase: "C", status: "closed" }),
        risk("RSK-004", { admPhase: "G" }),
      ];
      const open = Object.fromEntries(admRows(data).map((r) => [r.id, r.openRisks]));
      expect(open).toEqual({ preliminary: 0, A: 0, B: 0, C: 2, D: 0, E: 0, F: 0, G: 1, H: 0, requirements: 0 });
    });
  });
});
