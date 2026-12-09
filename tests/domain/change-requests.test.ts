import { describe, expect, it } from "vitest";
import { newBlock } from "../../src/domain/architecture";
import {
  CHANGE_ASSESSMENTS, CHANGE_STATUSES, blankChangeRequest, brokenChangeReferences, changeAssessmentLabel, changeStatusLabel,
  changeStatusTone, isUnassessed, needingNewCycle, openChangeRequests,
} from "../../src/domain/change-requests";
import { projectHealth } from "../../src/domain/health";
import { normalizeChangeRequests } from "../../src/domain/normalize";
import { buildReport } from "../../src/domain/report";
import { blankReview } from "../../src/domain/reviews";
import { blankWorkPackage } from "../../src/domain/roadmap";
import { summarize } from "../../src/domain/summary";
import type { ChangeRequest } from "../../src/domain/types";
import { buildTiles } from "../../src/ui/overview/tiles";
import { healthTarget } from "../../src/ui/references";
import { emptyData, emptySnapshot, sampleAdr } from "../support/fixtures";

const request = (overrides: Partial<ChangeRequest> = {}): ChangeRequest => ({ ...blankChangeRequest([]), name: "Second provider", ...overrides });

describe("Numbering and starting a change request", () => {
  describe("when there are no requests", () => {
    it("numbers the first CHG-001", () => {
      expect(blankChangeRequest([]).id).toBe("CHG-001");
    });
  });

  describe("when there are requests", () => {
    it("numbers a new one past the highest", () => {
      expect(blankChangeRequest([request({ id: "CHG-007" }), request({ id: "CHG-002" })]).id).toBe("CHG-008");
    });
  });

  describe("when a request is new", () => {
    it("starts raised, not assessed, and linked to nothing", () => {
      expect(blankChangeRequest([])).toMatchObject({ status: "raised", assessment: "not-assessed", reviewIds: [], workPackageIds: [], blockIds: [], links: [] });
    });
  });
});

describe("Offering the statuses and assessments", () => {
  it("offers the statuses in the order a request moves through them", () => {
    expect(CHANGE_STATUSES.map((s) => s.value)).toEqual(["raised", "assessed", "approved", "rejected", "implemented"]);
  });

  it("offers TOGAF's three kinds of change, after not assessed", () => {
    expect(CHANGE_ASSESSMENTS.map((a) => a.value)).toEqual(["not-assessed", "simplification", "incremental", "re-architecting"]);
  });

  it("labels a status", () => {
    expect(changeStatusLabel("implemented")).toBe("Implemented");
  });

  it("labels an assessment", () => {
    expect(changeAssessmentLabel("re-architecting")).toBe("Re-architecting");
  });

  it("colours each status", () => {
    expect(CHANGE_STATUSES.map((s) => changeStatusTone(s.value))).toEqual(["plain", "blue", "yellow", "red", "green"]);
  });
});

describe("Counting open change requests", () => {
  describe("when requests have every status", () => {
    it("counts a request as open until it is rejected or implemented", () => {
      const items = CHANGE_STATUSES.map((s, index) => request({ id: `CHG-00${index + 1}`, status: s.value }));
      expect(openChangeRequests(items).map((i) => i.status)).toEqual(["raised", "assessed", "approved"]);
    });
  });
});

describe("Checking whether a request is unassessed", () => {
  it("is not when it is only raised", () => {
    expect(isUnassessed(request())).toBe(false);
  });

  it("is when it is past raised without an assessment", () => {
    expect(isUnassessed(request({ status: "approved" }))).toBe(true);
  });

  it("is not when it has an assessment", () => {
    expect(isUnassessed(request({ status: "rejected", assessment: "incremental" }))).toBe(false);
  });
});

describe("Finding the requests that need a new cycle", () => {
  it("finds the approved re-architecting requests that are not carried out", () => {
    const items = [
      request({ id: "CHG-001", status: "approved", assessment: "re-architecting" }),
      request({ id: "CHG-002", status: "implemented", assessment: "re-architecting" }),
      request({ id: "CHG-003", status: "approved", assessment: "incremental" }),
      request({ id: "CHG-004", status: "assessed", assessment: "re-architecting" }),
    ];
    expect(needingNewCycle(items).map((i) => i.id)).toEqual(["CHG-001"]);
  });
});

describe("Listing what a request names that is gone", () => {
  it("lists the missing reviews, work packages, blocks and decisions, in that order", () => {
    const data = { ...emptyData(), adrs: [sampleAdr()] };
    data.reviews.items = [{ ...blankReview([]), id: "REV-001" }];
    data.roadmap.workPackages = [{ ...blankWorkPackage([]), id: "WP-001" }];
    data.architecture.blocks = [newBlock({ name: "API", kind: "Layer", responsibility: "" }, "b1")];
    const item = request({ reviewIds: ["REV-001", "REV-009"], workPackageIds: ["WP-001", "WP-009"], blockIds: ["b1", "b9"], links: [{ kind: "decision", id: "0001" }, { kind: "decision", id: "0009" }] });
    expect(brokenChangeReferences(item, data.reviews.items, data.roadmap, data.architecture.blocks, data)).toEqual(["REV-009", "WP-009", "b9", "0009"]);
  });
});

describe("Reading change requests from a file", () => {
  const full = { id: "CHG-001", name: "A", status: "approved", assessment: "re-architecting", source: "Finance", raisedOn: "2027-03-14", description: "d", impact: "i", reviewIds: ["REV-001", 1], workPackageIds: ["WP-001"], blockIds: ["b1"], links: [{ kind: "decision", id: "0001" }, { kind: "x" }], notes: "n" };

  describe("when a request has every field", () => {
    it("reads every field and drops list entries that are not valid", () => {
      expect(normalizeChangeRequests({ items: [full] }).items).toEqual([
        { id: "CHG-001", name: "A", status: "approved", assessment: "re-architecting", source: "Finance", raisedOn: "2027-03-14", description: "d", impact: "i", reviewIds: ["REV-001"], workPackageIds: ["WP-001"], blockIds: ["b1"], links: [{ kind: "decision", id: "0001" }], notes: "n" },
      ]);
    });
  });

  describe("when a status or assessment is not known", () => {
    it("falls back to the defaults", () => {
      expect(normalizeChangeRequests({ items: [{ id: "CHG-002", status: "stalled", assessment: "huge" }] }).items).toEqual([{ ...blankChangeRequest([]), id: "CHG-002" }]);
    });
  });

  describe("when an entry has no id or is not an object", () => {
    it("drops it", () => {
      expect(normalizeChangeRequests({ items: [{ name: "no id" }, null] }).items).toEqual([]);
    });
  });

  describe("when there is no document", () => {
    it("has no items", () => {
      expect(normalizeChangeRequests(undefined)).toEqual({ items: [] });
    });
  });
});

describe("Showing change requests elsewhere in the project", () => {
  const withRequests = (...items: ChangeRequest[]) => ({ ...emptyData(), adrs: [sampleAdr()], changeRequests: { items } });
  const approvedNew = (overrides: Partial<ChangeRequest> = {}) => request({ status: "approved", assessment: "re-architecting", ...overrides });
  const newCycleIssue = (data: ReturnType<typeof withRequests>) => projectHealth(data).find((i) => i.id === "changes-new-cycle");

  describe("when an approved request calls for a new cycle", () => {
    const issue = () => newCycleIssue(withRequests(approvedNew({ name: "Split the core" })));

    it("needs attention, with a yellow tone and a link to the Change requests tab", () => {
      expect(issue()).toMatchObject({ count: 1, to: "/governance/changes", tone: "yellow" });
    });

    it("names the request", () => {
      expect(issue()?.detail).toBe("CHG-001 Split the core");
    });

    it("says one request needs a new architecture cycle", () => {
      expect(issue()?.title).toBe("1 approved change request needs a new architecture cycle");
    });

    it("opens the governance module from that link", () => {
      expect(healthTarget("/governance/changes")).toEqual("governance");
    });
  });

  describe("when two approved requests call for a new cycle", () => {
    it("says that two need one", () => {
      expect(newCycleIssue(withRequests(approvedNew(), approvedNew({ id: "CHG-002" })))?.title).toContain("2 approved change requests need");
    });
  });

  describe("when a request is smaller, undecided or already carried out", () => {
    it.each([
      ["incremental", { assessment: "incremental" as const }],
      ["only assessed", { status: "assessed" as const }],
      ["implemented", { status: "implemented" as const }],
    ])("raises nothing when it is %s", (_case, overrides) => {
      expect(newCycleIssue(withRequests(approvedNew(overrides)))).toBeUndefined();
    });
  });

  describe("when a request links to a missing decision", () => {
    it("counts the link among the dangling ones", () => {
      const issues = projectHealth(withRequests(request({ links: [{ kind: "decision", id: "0009" }] })));
      expect(issues.find((i) => i.id === "links-dangling")?.detail).toContain("0009");
    });
  });

  describe("when there are reviews and change requests", () => {
    const summary = () => {
      const snapshot = emptySnapshot();
      snapshot.reviews.items = [{ ...blankReview([]), name: "R" }];
      snapshot.changeRequests.items = [request(), request({ id: "CHG-002" })];
      return summarize("P", snapshot);
    };

    it("counts both in the summary", () => {
      expect(summary().counts).toMatchObject({ reviews: 1, changeRequests: 2 });
    });

    it("counts them together on the Governance tile", () => {
      expect(buildTiles(summary()).find((t) => t.label === "Governance")).toMatchObject({ count: 3, detail: "Compliance reviews and change requests" });
    });
  });

  describe("when the report has no change requests", () => {
    it("has no Change requests section", () => {
      const snapshot = emptySnapshot();
      expect(buildReport("md", summarize("P", snapshot), snapshot, [])).not.toContain("## Change requests");
    });
  });

  describe("when the report has a change request", () => {
    const markdown = () => {
      const snapshot = emptySnapshot();
      snapshot.adrs = [sampleAdr()];
      snapshot.reviews.items = [{ ...blankReview([]), name: "Payments split" }];
      snapshot.roadmap.workPackages = [{ ...blankWorkPackage([]), id: "WP-001", name: "Split orders" }];
      snapshot.architecture.blocks = [newBlock({ name: "Orders", kind: "Service", responsibility: "" }, "b1")];
      snapshot.changeRequests.items = [
        request({
          status: "approved", assessment: "incremental", source: "Finance", raisedOn: "2027-03-14", description: "Add a provider.", impact: "Two sprints.",
          reviewIds: ["REV-001", "REV-9"], workPackageIds: ["WP-001"], blockIds: ["b1"], links: [{ kind: "decision", id: "0001" }], notes: "Agreed in March.",
        }),
      ];
      return buildReport("md", summarize("P", snapshot), snapshot, []);
    };

    it("has a Change requests section", () => {
      expect(markdown()).toContain("## Change requests");
    });

    it("has a heading for the request", () => {
      expect(markdown()).toContain("### CHG-001 Second provider");
    });

    it("gives its status, assessment, date and source", () => {
      expect(markdown()).toContain("Status: Approved · Assessment: Incremental · Raised: 2027-03-14 · Source: Finance");
    });

    it.each(["Add a provider.", "Two sprints.", "Payments split, (missing review)", "Split orders", "Orders", "0001", "Agreed in March."])("includes %s", (text) => {
      expect(markdown()).toContain(text);
    });

    it("comes after the roadmap", () => {
      const text = markdown();
      expect(text.indexOf("## Roadmap")).toBeLessThan(text.indexOf("## Change requests"));
    });

    it("comes before the quality attributes", () => {
      const text = markdown();
      expect(text.indexOf("## Change requests")).toBeLessThan(text.indexOf("## Quality attributes"));
    });
  });
});
