import { describe, expect, it } from "vitest";
import { projectHealth } from "../../src/domain/health";
import { normalizeReviews } from "../../src/domain/normalize";
import { newBlock } from "../../src/domain/architecture";
import { blankWorkPackage } from "../../src/domain/roadmap";
import { buildReport } from "../../src/domain/report";
import {
  REVIEW_OUTCOMES, REVIEW_STATUSES, blankReview, brokenReviewReferences, isUnjudged, nonCompliant, outcomeTone,
  missingReviewFields, reviewOutcomeLabel, reviewStatusLabel, unrecordedFindings,
} from "../../src/domain/reviews";
import { summarize } from "../../src/domain/summary";
import type { ComplianceReview } from "../../src/domain/types";
import { healthTarget } from "../../src/ui/references";
import { emptyData, emptySnapshot, sampleAdr } from "../support/fixtures";

const review = (overrides: Partial<ComplianceReview> = {}): ComplianceReview => ({ ...blankReview([]), name: "Payments split", ...overrides });
const done = (outcome: ComplianceReview["outcome"], overrides: Partial<ComplianceReview> = {}) => review({ status: "done", outcome, ...overrides });

describe("reviews", () => {
  it("numbers a new review one past the highest, and starts planned and not assessed", () => {
    expect(blankReview([]).id).toBe("REV-001");
    expect(blankReview([review({ id: "REV-007" }), review({ id: "REV-002" })]).id).toBe("REV-008");
    expect(blankReview([])).toMatchObject({ status: "planned", outcome: "not-assessed", workPackageIds: [], blockIds: [], links: [] });
  });

  it("labels statuses and outcomes, and gives each outcome a tone", () => {
    expect(REVIEW_STATUSES.map((s) => s.value)).toEqual(["planned", "in-progress", "done"]);
    expect(REVIEW_OUTCOMES.map((o) => o.value)).toEqual(["not-assessed", "compliant", "departure", "non-compliant"]);
    expect(reviewStatusLabel("in-progress")).toBe("In progress");
    expect(reviewOutcomeLabel("departure")).toBe("Compliant with a departure");
    expect(["not-assessed", "compliant", "departure", "non-compliant"].map((o) => outcomeTone(o as never))).toEqual(["plain", "green", "yellow", "red"]);
  });

  it("finds the non-compliant ones, and a done review that was never judged", () => {
    // A review still being done has no finding yet, as in the report.
    expect(nonCompliant([done("non-compliant"), done("compliant"), review({ outcome: "non-compliant" })]).length).toBe(1);
    expect(isUnjudged(done("not-assessed"))).toBe(true);
    expect(isUnjudged(done("compliant"))).toBe(false);
    expect(isUnjudged(review())).toBe(false);
  });

  it("finds done departures and failures with no decision linked", () => {
    const linked = done("departure", { id: "REV-002", links: [{ kind: "decision", id: "0001" }] });
    const other = done("non-compliant", { id: "REV-003", links: [{ kind: "requirement", id: "REQ-001" }] });
    const items = [done("departure"), linked, other, done("compliant", { id: "REV-004" }), review({ id: "REV-005", outcome: "departure" })];
    expect(unrecordedFindings(items).map((i) => i.id)).toEqual(["REV-001", "REV-003"]);
  });

  it("lists what a review names that is gone", () => {
    const data = { ...emptyData(), adrs: [sampleAdr()] };
    data.roadmap.workPackages = [{ ...blankWorkPackage([]), id: "WP-001" }];
    data.architecture.blocks = [newBlock({ name: "API", kind: "Layer", responsibility: "" }, "b1")];
    const item = review({ workPackageIds: ["WP-001", "WP-009"], blockIds: ["b1", "b9"], links: [{ kind: "decision", id: "0001" }, { kind: "decision", id: "0009" }, { kind: "stakeholder", id: "S" }] });
    expect(brokenReviewReferences(item, data.roadmap, data.architecture.blocks, data)).toEqual(["WP-009", "b9", "0009"]);
  });
});

describe("normalizeReviews", () => {
  it("reads every field, and falls back to defaults for values it does not know", () => {
    const doc = normalizeReviews({
      items: [
        { id: "REV-001", name: "A", status: "done", outcome: "departure", date: "2027-03-14", reviewer: "Sam", workPackageIds: ["WP-001", 3], blockIds: ["b1"], findings: "f", departure: "d", links: [{ kind: "decision", id: "0001" }, { kind: "x" }], notes: "n" },
        { id: "REV-002", status: "late", outcome: "great" },
        { name: "no id" },
        null,
      ],
    });
    expect(doc.items).toEqual([
      { id: "REV-001", name: "A", status: "done", outcome: "departure", date: "2027-03-14", reviewer: "Sam", workPackageIds: ["WP-001"], blockIds: ["b1"], findings: "f", departure: "d", links: [{ kind: "decision", id: "0001" }], notes: "n" },
      { ...blankReview([]), id: "REV-002" },
    ]);
    expect(normalizeReviews(null)).toEqual({ items: [] });
  });
});

describe("reviews elsewhere in the project", () => {
  const withReviews = (...items: ComplianceReview[]) => ({ ...emptyData(), adrs: [sampleAdr()], reviews: { items } });

  it("needs attention for a departure or failure with no decision, and opens Governance", () => {
    const issue = projectHealth(withReviews(done("departure", { name: "Split" }))).find((i) => i.id === "reviews-unrecorded");
    expect(issue).toMatchObject({ count: 1, to: "/governance", tone: "yellow", detail: "REV-001 Split" });
    expect(issue?.title).toBe("1 review with a departure or non-compliance has no decision recorded");
    expect(projectHealth(withReviews(done("non-compliant"), done("departure", { id: "REV-002" }))).find((i) => i.id === "reviews-unrecorded")?.title).toContain("2 reviews");
    expect(healthTarget("/governance")).toBe("governance");
  });

  it("is quiet when the decision is linked, the review is not done, or it passed", () => {
    const ids = (data: ReturnType<typeof withReviews>) => projectHealth(data).map((i) => i.id);
    expect(ids(withReviews(done("departure", { links: [{ kind: "decision", id: "0001" }] })))).not.toContain("reviews-unrecorded");
    expect(ids(withReviews(review({ outcome: "non-compliant" })))).not.toContain("reviews-unrecorded");
    expect(ids(withReviews(done("compliant")))).not.toContain("reviews-unrecorded");
  });

  it("counts a link to a missing decision among the dangling ones", () => {
    const issues = projectHealth(withReviews(done("departure", { links: [{ kind: "decision", id: "0009" }] })));
    expect(issues.find((i) => i.id === "links-dangling")?.detail).toContain("0009");
  });

  it("is counted, and reported after the roadmap only when there is one", () => {
    const snapshot = emptySnapshot();
    expect(buildReport("md", summarize("P", snapshot), snapshot, [])).not.toContain("## Compliance reviews");
    snapshot.adrs = [sampleAdr()];
    snapshot.roadmap.workPackages = [{ ...blankWorkPackage([]), id: "WP-001", name: "Split orders" }];
    snapshot.architecture.blocks = [newBlock({ name: "Orders", kind: "Service", responsibility: "" }, "b1")];
    snapshot.reviews.items = [done("departure", { date: "2027-03-14", reviewer: "Sam", workPackageIds: ["WP-001", "WP-9"], blockIds: ["b1"], findings: "Uses the old queue.", departure: "Accepted until Q3.", links: [{ kind: "decision", id: "0001" }] })];
    const summary = summarize("P", snapshot);
    expect(summary.counts.reviews).toBe(1);
    const markdown = buildReport("md", summary, snapshot, []);
    expect(markdown).toContain("## Compliance reviews");
    expect(markdown).toContain("### REV-001 Payments split");
    expect(markdown).toContain("Status: Done · Outcome: Compliant with a departure · Date: 2027-03-14 · Reviewer: Sam");
    expect(markdown).toContain("Split orders, (missing work package)");
    expect(markdown).toContain("Orders");
    expect(markdown).toContain("Uses the old queue.");
    expect(markdown).toContain("Accepted until Q3.");
    expect(markdown).toContain("0001");
    expect(markdown.indexOf("## Roadmap")).toBeLessThan(markdown.indexOf("## Compliance reviews"));
    expect(markdown.indexOf("## Compliance reviews")).toBeLessThan(markdown.indexOf("## Quality attributes"));
  });

  it("leaves the outcome out of the report until the review is done", () => {
    const snapshot = emptySnapshot();
    snapshot.reviews.items = [review({ outcome: "compliant" })];
    expect(buildReport("md", summarize("P", snapshot), snapshot, [])).toContain("Status: Planned");
    expect(buildReport("md", summarize("P", snapshot), snapshot, [])).not.toContain("Outcome:");
  });
});

describe("missingReviewFields", () => {
  const base = { ...blankReview([]), name: "R" };
  it("needs a name", () => {
    expect(missingReviewFields({ ...base, name: "  " }).name).toBe(true);
    expect(missingReviewFields(base).name).toBe(false);
  });
  it("needs an outcome only once the review is done", () => {
    expect(missingReviewFields({ ...base, status: "in-progress" }).outcome).toBe(false);
    expect(missingReviewFields({ ...base, status: "done", outcome: "not-assessed" }).outcome).toBe(true);
    expect(missingReviewFields({ ...base, status: "done", outcome: "compliant" }).outcome).toBe(false);
  });
  it("needs the departure said only for a done review that departs", () => {
    const departs = { ...base, status: "done" as const, outcome: "departure" as const };
    expect(missingReviewFields(departs).departure).toBe(true);
    expect(missingReviewFields({ ...departs, departure: "  " }).departure).toBe(true);
    expect(missingReviewFields({ ...departs, departure: "Old queue" }).departure).toBe(false);
    expect(missingReviewFields({ ...departs, status: "planned" }).departure).toBe(false);
    expect(missingReviewFields({ ...departs, outcome: "non-compliant" }).departure).toBe(false);
  });
});
