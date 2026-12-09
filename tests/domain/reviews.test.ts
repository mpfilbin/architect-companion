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

describe("Numbering and starting a review", () => {
  describe("when there are no reviews", () => {
    it("numbers the first REV-001", () => {
      expect(blankReview([]).id).toBe("REV-001");
    });
  });

  describe("when there are reviews", () => {
    it("numbers a new one past the highest", () => {
      expect(blankReview([review({ id: "REV-007" }), review({ id: "REV-002" })]).id).toBe("REV-008");
    });
  });

  describe("when a review is new", () => {
    it("starts planned, not assessed, and linked to nothing", () => {
      expect(blankReview([])).toMatchObject({ status: "planned", outcome: "not-assessed", workPackageIds: [], blockIds: [], links: [] });
    });
  });
});

describe("Offering the statuses and outcomes", () => {
  it("offers the statuses in order", () => {
    expect(REVIEW_STATUSES.map((s) => s.value)).toEqual(["planned", "in-progress", "done"]);
  });

  it("offers the outcomes in order", () => {
    expect(REVIEW_OUTCOMES.map((o) => o.value)).toEqual(["not-assessed", "compliant", "departure", "non-compliant"]);
  });

  it("labels a status", () => {
    expect(reviewStatusLabel("in-progress")).toBe("In progress");
  });

  it("labels an outcome", () => {
    expect(reviewOutcomeLabel("departure")).toBe("Compliant with a departure");
  });

  it.each([["not-assessed", "plain"], ["compliant", "green"], ["departure", "yellow"], ["non-compliant", "red"]] as const)("gives the outcome %s the tone %s", (outcome, tone) => {
    expect(outcomeTone(outcome)).toBe(tone);
  });
});

describe("Finding non-compliant reviews", () => {
  describe("when reviews are done, compliant, or still under way", () => {
    it("finds only the done review that is non-compliant, since a review under way has no finding yet", () => {
      expect(nonCompliant([done("non-compliant"), done("compliant"), review({ outcome: "non-compliant" })]).length).toBe(1);
    });
  });
});

describe("Checking whether a review is unjudged", () => {
  it("is when it is done and was never assessed", () => {
    expect(isUnjudged(done("not-assessed"))).toBe(true);
  });

  it("is not when it is done and has an outcome", () => {
    expect(isUnjudged(done("compliant"))).toBe(false);
  });

  it("is not when it is not done", () => {
    expect(isUnjudged(review())).toBe(false);
  });
});

describe("Finding departures and failures with no decision", () => {
  const unrecorded = () => {
    const linked = done("departure", { id: "REV-002", links: [{ kind: "decision", id: "0001" }] });
    const other = done("non-compliant", { id: "REV-003", links: [{ kind: "requirement", id: "REQ-001" }] });
    return unrecordedFindings([done("departure"), linked, other, done("compliant", { id: "REV-004" }), review({ id: "REV-005", outcome: "departure" })]).map((i) => i.id);
  };

  it("finds a done departure with no links", () => {
    expect(unrecorded()).toContain("REV-001");
  });

  it("finds a done failure that links only to something other than a decision", () => {
    expect(unrecorded()).toContain("REV-003");
  });

  it("leaves out a review with a decision linked, one that passed, and one not done", () => {
    expect(unrecorded()).toEqual(["REV-001", "REV-003"]);
  });
});

describe("Listing what a review names that is gone", () => {
  it("lists the missing work packages, blocks and decisions, and ignores other kinds of link", () => {
    const data = { ...emptyData(), adrs: [sampleAdr()] };
    data.roadmap.workPackages = [{ ...blankWorkPackage([]), id: "WP-001" }];
    data.architecture.blocks = [newBlock({ name: "API", kind: "Layer", responsibility: "" }, "b1")];
    const item = review({ workPackageIds: ["WP-001", "WP-009"], blockIds: ["b1", "b9"], links: [{ kind: "decision", id: "0001" }, { kind: "decision", id: "0009" }, { kind: "stakeholder", id: "S" }] });
    expect(brokenReviewReferences(item, data.roadmap, data.architecture.blocks, data)).toEqual(["WP-009", "b9", "0009"]);
  });
});

describe("Reading reviews from a file", () => {
  describe("when a review has every field", () => {
    it("reads every field and drops list entries that are not valid", () => {
      const doc = normalizeReviews({
        items: [{ id: "REV-001", name: "A", status: "done", outcome: "departure", date: "2027-03-14", reviewer: "Sam", workPackageIds: ["WP-001", 3], blockIds: ["b1"], findings: "f", departure: "d", links: [{ kind: "decision", id: "0001" }, { kind: "x" }], notes: "n" }],
      });
      expect(doc.items).toEqual([
        { id: "REV-001", name: "A", status: "done", outcome: "departure", date: "2027-03-14", reviewer: "Sam", workPackageIds: ["WP-001"], blockIds: ["b1"], findings: "f", departure: "d", links: [{ kind: "decision", id: "0001" }], notes: "n" },
      ]);
    });
  });

  describe("when a status or outcome is not known", () => {
    it("falls back to the defaults", () => {
      expect(normalizeReviews({ items: [{ id: "REV-002", status: "late", outcome: "great" }] }).items).toEqual([{ ...blankReview([]), id: "REV-002" }]);
    });
  });

  describe("when an entry has no id or is not an object", () => {
    it("drops it", () => {
      expect(normalizeReviews({ items: [{ name: "no id" }, null] }).items).toEqual([]);
    });
  });

  describe("when there is no document", () => {
    it("has no items", () => {
      expect(normalizeReviews(null)).toEqual({ items: [] });
    });
  });
});

describe("Showing reviews elsewhere in the project", () => {
  const withReviews = (...items: ComplianceReview[]) => ({ ...emptyData(), adrs: [sampleAdr()], reviews: { items } });
  const unrecordedIssue = (data: ReturnType<typeof withReviews>) => projectHealth(data).find((i) => i.id === "reviews-unrecorded");

  describe("when a done review has a departure and no decision", () => {
    const issue = () => unrecordedIssue(withReviews(done("departure", { name: "Split" })));

    it("needs attention, with a yellow tone and a link to Governance", () => {
      expect(issue()).toMatchObject({ count: 1, to: "/governance", tone: "yellow" });
    });

    it("names the review", () => {
      expect(issue()?.detail).toBe("REV-001 Split");
    });

    it("says one review has no decision recorded", () => {
      expect(issue()?.title).toBe("1 review with a departure or non-compliance has no decision recorded");
    });

    it("opens the governance module from that link", () => {
      expect(healthTarget("/governance")).toBe("governance");
    });
  });

  describe("when two reviews have findings and no decision", () => {
    it("says that two reviews have none", () => {
      expect(unrecordedIssue(withReviews(done("non-compliant"), done("departure", { id: "REV-002" })))?.title).toContain("2 reviews");
    });
  });

  describe("when nothing is left to record", () => {
    it.each([
      ["the decision is linked", () => done("departure", { links: [{ kind: "decision", id: "0001" }] })],
      ["the review is not done", () => review({ outcome: "non-compliant" })],
      ["the review passed", () => done("compliant")],
    ])("raises nothing when %s", (_case, make) => {
      expect(unrecordedIssue(withReviews(make()))).toBeUndefined();
    });
  });

  describe("when a review links to a missing decision", () => {
    it("counts the link among the dangling ones", () => {
      const issues = projectHealth(withReviews(done("departure", { links: [{ kind: "decision", id: "0009" }] })));
      expect(issues.find((i) => i.id === "links-dangling")?.detail).toContain("0009");
    });
  });

  describe("when the report has no reviews", () => {
    it("has no Compliance reviews section", () => {
      const snapshot = emptySnapshot();
      expect(buildReport("md", summarize("P", snapshot), snapshot, [])).not.toContain("## Compliance reviews");
    });
  });

  describe("when the report has a review", () => {
    const snapshot = () => {
      const data = emptySnapshot();
      data.adrs = [sampleAdr()];
      data.roadmap.workPackages = [{ ...blankWorkPackage([]), id: "WP-001", name: "Split orders" }];
      data.architecture.blocks = [newBlock({ name: "Orders", kind: "Service", responsibility: "" }, "b1")];
      data.reviews.items = [done("departure", { date: "2027-03-14", reviewer: "Sam", workPackageIds: ["WP-001", "WP-9"], blockIds: ["b1"], findings: "Uses the old queue.", departure: "Accepted until Q3.", links: [{ kind: "decision", id: "0001" }] })];
      return data;
    };
    const markdown = () => buildReport("md", summarize("P", snapshot()), snapshot(), []);

    it("counts the review in the summary", () => {
      expect(summarize("P", snapshot()).counts.reviews).toBe(1);
    });

    it("has a Compliance reviews section", () => {
      expect(markdown()).toContain("## Compliance reviews");
    });

    it("has a heading for the review", () => {
      expect(markdown()).toContain("### REV-001 Payments split");
    });

    it("gives its status, outcome, date and reviewer", () => {
      expect(markdown()).toContain("Status: Done · Outcome: Compliant with a departure · Date: 2027-03-14 · Reviewer: Sam");
    });

    it("marks a work package that is gone", () => {
      expect(markdown()).toContain("Split orders, (missing work package)");
    });

    it.each(["Orders", "Uses the old queue.", "Accepted until Q3.", "0001"])("includes %s", (text) => {
      expect(markdown()).toContain(text);
    });

    it("comes after the roadmap", () => {
      const text = markdown();
      expect(text.indexOf("## Roadmap")).toBeLessThan(text.indexOf("## Compliance reviews"));
    });

    it("comes before the quality attributes", () => {
      const text = markdown();
      expect(text.indexOf("## Compliance reviews")).toBeLessThan(text.indexOf("## Quality attributes"));
    });
  });

  describe("when a review that is not done has an outcome", () => {
    const markdown = () => {
      const snapshot = emptySnapshot();
      snapshot.reviews.items = [review({ outcome: "compliant" })];
      return buildReport("md", summarize("P", snapshot), snapshot, []);
    };

    it("reports its status", () => {
      expect(markdown()).toContain("Status: Planned");
    });

    it("leaves the outcome out of the report", () => {
      expect(markdown()).not.toContain("Outcome:");
    });
  });
});

describe("Finding the fields a review is missing", () => {
  const base = { ...blankReview([]), name: "R" };
  const departs = { ...base, status: "done" as const, outcome: "departure" as const };

  describe("when the name is blank", () => {
    it("needs a name", () => {
      expect(missingReviewFields({ ...base, name: "  " }).name).toBe(true);
    });
  });

  describe("when the name is given", () => {
    it("does not need a name", () => {
      expect(missingReviewFields(base).name).toBe(false);
    });
  });

  describe("when the review is in progress", () => {
    it("does not need an outcome yet", () => {
      expect(missingReviewFields({ ...base, status: "in-progress" }).outcome).toBe(false);
    });
  });

  describe("when the review is done and not assessed", () => {
    it("needs an outcome", () => {
      expect(missingReviewFields({ ...base, status: "done", outcome: "not-assessed" }).outcome).toBe(true);
    });
  });

  describe("when the review is done and has an outcome", () => {
    it("does not need one", () => {
      expect(missingReviewFields({ ...base, status: "done", outcome: "compliant" }).outcome).toBe(false);
    });
  });

  describe("when a done review departs", () => {
    it("needs the departure said when it is empty", () => {
      expect(missingReviewFields(departs).departure).toBe(true);
    });

    it("needs the departure said when it is blank", () => {
      expect(missingReviewFields({ ...departs, departure: "  " }).departure).toBe(true);
    });

    it("does not need it once said", () => {
      expect(missingReviewFields({ ...departs, departure: "Old queue" }).departure).toBe(false);
    });
  });

  describe("when a review that departs is not done", () => {
    it("does not need the departure said", () => {
      expect(missingReviewFields({ ...departs, status: "planned" }).departure).toBe(false);
    });
  });

  describe("when a done review is non-compliant", () => {
    it("does not need a departure said", () => {
      expect(missingReviewFields({ ...departs, outcome: "non-compliant" }).departure).toBe(false);
    });
  });
});
