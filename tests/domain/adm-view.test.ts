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

describe("admRows", () => {
  it("has a row for every ADM phase, in order", () => {
    expect(admRows(emptyData()).map((r) => r.id)).toEqual(ADM_PHASES.map((p) => p.id));
    expect(admRows(emptyData()).map((r) => r.label)).toEqual(ADM_PHASES.map((p) => p.label));
  });

  it("says what an empty project holds, and offers a module for the phases the plugin models", () => {
    const rows = admRows(emptyData());
    expect(rows.map((r) => [r.id, r.line])).toEqual([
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
    ]);
    expect(rows.map((r) => [r.id, r.covered, r.target?.module ?? null])).toEqual([
      ["preliminary", true, "principles"],
      ["A", true, "vision"],
      ["B", true, "architecture"],
      ["C", true, "architecture"],
      ["D", true, "architecture"],
      ["E", true, "roadmap"],
      ["F", true, "roadmap"],
      ["G", true, "governance"],
      ["H", true, "governance"],
      ["requirements", true, "requirements"],
    ]);
  });

  it("counts principles, the vision's state and the stakeholders", () => {
    const data = emptyData();
    data.principles.items = [{ id: "PRN-001" } as never];
    data.stakeholders.items = [{ id: "STK-001" } as never, { id: "STK-002" } as never];
    data.vision.vision = "One ledger";
    expect(row(data, "preliminary").line).toBe("1 principle");
    expect(row(data, "A").line).toBe("Vision draft · 2 stakeholders");
    data.vision.status = "approved";
    expect(row(data, "A").line).toBe("Vision approved · 2 stakeholders");
    data.stakeholders.items = [{ id: "STK-001" } as never];
    expect(row(data, "A").line).toBe("Vision approved · 1 stakeholder");
  });

  it("counts business blocks and their gaps on phase B, opening the building blocks", () => {
    const data = emptyData();
    data.architecture.blocks = [
      block("a", { domain: "business", kind: "Business capability", state: "new" }),
      block("b", { domain: "business", kind: "Role" }),
      block("c", { domain: "application", state: "new" }),
    ];
    expect(row(data, "B").line).toBe("2 business blocks · 1 gap");
    expect(row(data, "B")).toMatchObject({ covered: true, target: { module: "architecture", tab: "blocks" } });
    expect(row(data, "C").line).toBe("1 application and data block · 1 gap");
    expect(blocksWithoutDomain(data)).toBe(0);
    data.architecture.blocks = [block("a", { domain: "business" })];
    expect(row(data, "B").line).toBe("1 business block · 0 gaps");
  });

  it("splits the building blocks between C and D by domain, counting the gaps in each", () => {
    const data = emptyData();
    data.architecture.blocks = [
      block("a", { domain: "application", state: "changed" }),
      block("b", { domain: "data" }),
      block("c", { domain: "technology", state: "new" }),
      block("d", { domain: "technology", state: "retired" }),
      block("e", { state: "new" }),
    ];
    expect(row(data, "C").line).toBe("2 application and data blocks · 1 gap");
    expect(row(data, "D").line).toBe("2 technology blocks · 2 gaps");
    expect(blocksWithoutDomain(data)).toBe(1);
    expect(blocksWithoutDomain(emptyData())).toBe(0);
  });

  it("counts work packages and the gaps without one, and transitions and the work done", () => {
    const data = emptyData();
    data.architecture.blocks = [block("a", { state: "new" }), block("b", { state: "changed" }), block("c")];
    data.roadmap = {
      transitions: [{ id: "TR-001", name: "One", timing: "", description: "" }],
      workPackages: [wp("WP-001", { blockIds: ["a"], status: "done" }), wp("WP-002", { blockIds: ["b"], status: "dropped" })],
    };
    expect(row(data, "E").line).toBe("2 work packages · 1 gap without one");
    // A dropped work package is not counted: the work is not going to happen.
    expect(row(data, "F").line).toBe("1 transition · 1 of 1 work package done");
  });

  it("counts compliance reviews and those that found non-compliance on phase G, opening Governance", () => {
    const data = emptyData();
    data.reviews.items = [
      { ...blankReview([]), id: "REV-001", status: "done", outcome: "non-compliant" },
      { ...blankReview([]), id: "REV-002", status: "done", outcome: "compliant" },
      { ...blankReview([]), id: "REV-003" },
    ];
    expect(row(data, "G").line).toBe("3 reviews · 1 non-compliant");
    expect(row(data, "G")).toMatchObject({ covered: true, target: { module: "governance", tab: null } });
    data.reviews.items = [data.reviews.items[1]];
    expect(row(data, "G").line).toBe("1 review · 0 non-compliant");
  });

  it("counts change requests and those still open on phase H, opening the Change requests tab", () => {
    const data = emptyData();
    const request = (id: string, status: ChangeRequest["status"]) => ({ ...blankChangeRequest([]), id, status });
    data.changeRequests.items = [request("CHG-001", "raised"), request("CHG-002", "approved"), request("CHG-003", "rejected"), request("CHG-004", "implemented"), request("CHG-005", "assessed")];
    expect(row(data, "H").line).toBe("5 change requests · 3 open");
    expect(row(data, "H")).toMatchObject({ covered: true, target: { module: "governance", tab: "changes" } });
    data.changeRequests.items = [request("CHG-001", "implemented")];
    expect(row(data, "H").line).toBe("1 change request · 0 open");
  });

  it("counts requirements", () => {
    const data = emptyData();
    data.requirements.items = [{ id: "REQ-001" } as never];
    expect(row(data, "requirements").line).toBe("1 requirement");
  });

  it("counts open risks on the phase they are tagged with, even one the plugin does not model", () => {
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
