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

describe("change requests", () => {
  it("numbers a new request one past the highest, and starts raised and not assessed", () => {
    expect(blankChangeRequest([]).id).toBe("CHG-001");
    expect(blankChangeRequest([request({ id: "CHG-007" }), request({ id: "CHG-002" })]).id).toBe("CHG-008");
    expect(blankChangeRequest([])).toMatchObject({ status: "raised", assessment: "not-assessed", reviewIds: [], workPackageIds: [], blockIds: [], links: [] });
  });

  it("offers TOGAF's three kinds of change, and labels and colours the status", () => {
    expect(CHANGE_STATUSES.map((s) => s.value)).toEqual(["raised", "assessed", "approved", "rejected", "implemented"]);
    expect(CHANGE_ASSESSMENTS.map((a) => a.value)).toEqual(["not-assessed", "simplification", "incremental", "re-architecting"]);
    expect(changeStatusLabel("implemented")).toBe("Implemented");
    expect(changeAssessmentLabel("re-architecting")).toBe("Re-architecting");
    expect(CHANGE_STATUSES.map((s) => changeStatusTone(s.value))).toEqual(["plain", "blue", "yellow", "red", "green"]);
  });

  it("counts a request as open until it is rejected or implemented", () => {
    const items = CHANGE_STATUSES.map((s, index) => request({ id: `CHG-00${index + 1}`, status: s.value }));
    expect(openChangeRequests(items).map((i) => i.status)).toEqual(["raised", "assessed", "approved"]);
  });

  it("calls a request unassessed once it is past raised without an assessment", () => {
    expect(isUnassessed(request())).toBe(false);
    expect(isUnassessed(request({ status: "approved" }))).toBe(true);
    expect(isUnassessed(request({ status: "rejected", assessment: "incremental" }))).toBe(false);
  });

  it("finds the approved re-architecting requests that are not carried out", () => {
    const items = [
      request({ id: "CHG-001", status: "approved", assessment: "re-architecting" }),
      request({ id: "CHG-002", status: "implemented", assessment: "re-architecting" }),
      request({ id: "CHG-003", status: "approved", assessment: "incremental" }),
      request({ id: "CHG-004", status: "assessed", assessment: "re-architecting" }),
    ];
    expect(needingNewCycle(items).map((i) => i.id)).toEqual(["CHG-001"]);
  });

  it("lists what a request names that is gone", () => {
    const data = { ...emptyData(), adrs: [sampleAdr()] };
    data.reviews.items = [{ ...blankReview([]), id: "REV-001" }];
    data.roadmap.workPackages = [{ ...blankWorkPackage([]), id: "WP-001" }];
    data.architecture.blocks = [newBlock({ name: "API", kind: "Layer", responsibility: "" }, "b1")];
    const item = request({ reviewIds: ["REV-001", "REV-009"], workPackageIds: ["WP-001", "WP-009"], blockIds: ["b1", "b9"], links: [{ kind: "decision", id: "0001" }, { kind: "decision", id: "0009" }] });
    expect(brokenChangeReferences(item, data.reviews.items, data.roadmap, data.architecture.blocks, data)).toEqual(["REV-009", "WP-009", "b9", "0009"]);
  });
});

describe("normalizeChangeRequests", () => {
  it("reads every field, and falls back to defaults for values it does not know", () => {
    const doc = normalizeChangeRequests({
      items: [
        { id: "CHG-001", name: "A", status: "approved", assessment: "re-architecting", source: "Finance", raisedOn: "2027-03-14", description: "d", impact: "i", reviewIds: ["REV-001", 1], workPackageIds: ["WP-001"], blockIds: ["b1"], links: [{ kind: "decision", id: "0001" }, { kind: "x" }], notes: "n" },
        { id: "CHG-002", status: "stalled", assessment: "huge" },
        { name: "no id" },
        null,
      ],
    });
    expect(doc.items).toEqual([
      { id: "CHG-001", name: "A", status: "approved", assessment: "re-architecting", source: "Finance", raisedOn: "2027-03-14", description: "d", impact: "i", reviewIds: ["REV-001"], workPackageIds: ["WP-001"], blockIds: ["b1"], links: [{ kind: "decision", id: "0001" }], notes: "n" },
      { ...blankChangeRequest([]), id: "CHG-002" },
    ]);
    expect(normalizeChangeRequests(undefined)).toEqual({ items: [] });
  });
});

describe("change requests elsewhere in the project", () => {
  const withRequests = (...items: ChangeRequest[]) => ({ ...emptyData(), adrs: [sampleAdr()], changeRequests: { items } });
  const approvedNew = (overrides: Partial<ChangeRequest> = {}) => request({ status: "approved", assessment: "re-architecting", ...overrides });

  it("needs attention for an approved request that calls for a new cycle, and opens the Change requests tab", () => {
    const issue = projectHealth(withRequests(approvedNew({ name: "Split the core" }))).find((i) => i.id === "changes-new-cycle");
    expect(issue).toMatchObject({ count: 1, to: "/governance/changes", tone: "yellow", detail: "CHG-001 Split the core" });
    expect(issue?.title).toBe("1 approved change request needs a new architecture cycle");
    expect(projectHealth(withRequests(approvedNew(), approvedNew({ id: "CHG-002" }))).find((i) => i.id === "changes-new-cycle")?.title).toContain("2 approved change requests need");
    expect(healthTarget("/governance/changes")).toEqual("governance");
  });

  it("is quiet for a request that is smaller, undecided or already carried out", () => {
    const ids = (data: ReturnType<typeof withRequests>) => projectHealth(data).map((i) => i.id);
    expect(ids(withRequests(approvedNew({ assessment: "incremental" })))).not.toContain("changes-new-cycle");
    expect(ids(withRequests(approvedNew({ status: "assessed" })))).not.toContain("changes-new-cycle");
    expect(ids(withRequests(approvedNew({ status: "implemented" })))).not.toContain("changes-new-cycle");
  });

  it("counts a link to a missing decision among the dangling ones", () => {
    const issues = projectHealth(withRequests(request({ links: [{ kind: "decision", id: "0009" }] })));
    expect(issues.find((i) => i.id === "links-dangling")?.detail).toContain("0009");
  });

  it("is counted on the Governance tile together with the reviews", () => {
    const snapshot = emptySnapshot();
    snapshot.reviews.items = [{ ...blankReview([]), name: "R" }];
    snapshot.changeRequests.items = [request(), request({ id: "CHG-002" })];
    const summary = summarize("P", snapshot);
    expect(summary.counts).toMatchObject({ reviews: 1, changeRequests: 2 });
    expect(buildTiles(summary).find((t) => t.label === "Governance")).toMatchObject({ count: 3, detail: "Compliance reviews and change requests" });
  });

  it("is reported after the compliance reviews only when there is one", () => {
    const snapshot = emptySnapshot();
    expect(buildReport("md", summarize("P", snapshot), snapshot, [])).not.toContain("## Change requests");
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
    const markdown = buildReport("md", summarize("P", snapshot), snapshot, []);
    expect(markdown).toContain("## Change requests");
    expect(markdown).toContain("### CHG-001 Second provider");
    expect(markdown).toContain("Status: Approved · Assessment: Incremental · Raised: 2027-03-14 · Source: Finance");
    for (const text of ["Add a provider.", "Two sprints.", "Payments split, (missing review)", "Split orders", "Orders", "0001", "Agreed in March."]) expect(markdown).toContain(text);
    expect(markdown.indexOf("## Roadmap")).toBeLessThan(markdown.indexOf("## Change requests"));
    expect(markdown.indexOf("## Change requests")).toBeLessThan(markdown.indexOf("## Quality attributes"));
  });
});
