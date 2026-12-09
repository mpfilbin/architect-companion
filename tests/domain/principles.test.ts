import { describe, expect, it } from "vitest";
import { projectHealth } from "../../src/domain/health";
import { linkTargets, linkedIds, resolveLink } from "../../src/domain/links";
import { normalizePrinciples } from "../../src/domain/normalize";
import { blankPrinciple, isUnexplained } from "../../src/domain/principles";
import { newQualityItem } from "../../src/domain/quality";
import { buildReport } from "../../src/domain/report";
import { blankRequirement } from "../../src/domain/requirements";
import { summarize } from "../../src/domain/summary";
import { referencesTo } from "../../src/domain/traceability";
import type { Principle } from "../../src/domain/types";
import { healthTarget, referenceTarget } from "../../src/ui/references";
import { emptyData, emptySnapshot, sampleAdr } from "../support/fixtures";

const principle = (overrides: Partial<Principle> = {}): Principle => ({ ...blankPrinciple([]), name: "Buy before build", statement: "Prefer products.", ...overrides });

describe("Numbering and starting a principle", () => {
  describe("when there are no principles", () => {
    it("numbers the first PRN-001", () => {
      expect(blankPrinciple([]).id).toBe("PRN-001");
    });

    it("starts general and proposed, with no links", () => {
      expect(blankPrinciple([])).toMatchObject({ category: "general", status: "proposed", links: [] });
    });
  });

  describe("when there are principles", () => {
    it("numbers a new one past the highest", () => {
      expect(blankPrinciple([principle({ id: "PRN-007" }), principle({ id: "PRN-002" })]).id).toBe("PRN-008");
    });
  });
});

describe("Checking whether a principle is unexplained", () => {
  it("is not when it is only proposed", () => {
    expect(isUnexplained(principle())).toBe(false);
  });

  it("is when it is accepted with no implications", () => {
    expect(isUnexplained(principle({ status: "accepted", rationale: "r" }))).toBe(true);
  });

  it("is not when it is accepted with a rationale and implications", () => {
    expect(isUnexplained(principle({ status: "accepted", rationale: "r", implications: "i" }))).toBe(false);
  });
});

describe("Reading principles from a file", () => {
  describe("when a principle has an unknown category and links of several shapes", () => {
    it("loads with defaults, keeping links of kinds it does not know and dropping malformed ones", () => {
      const doc = normalizePrinciples({ items: [{ id: "PRN-001", category: "odd", links: [{ kind: "stakeholder", id: "STK-001" }, { kind: "decision" }, "x"] }] });
      expect(doc.items).toEqual([{ ...blankPrinciple([]), links: [{ kind: "stakeholder", id: "STK-001" }] }]);
    });
  });

  describe("when an entry has no id", () => {
    it("drops it", () => {
      expect(normalizePrinciples({ items: [{ name: "no id" }] }).items).toEqual([]);
    });
  });

  describe("when there is no document", () => {
    it("has no items", () => {
      expect(normalizePrinciples(null)).toEqual({ items: [] });
    });
  });
});

describe("Linking items to one another", () => {
  const data = () => {
    const d = emptyData();
    d.adrs = [sampleAdr()];
    d.requirements.items = [{ ...blankRequirement("functional", []), statement: "Export CSV" }];
    d.quality.items = [newQualityItem("security", "q1")];
    return d;
  };

  describe("when offering the targets of a kind", () => {
    it("offers every decision, with where it opens", () => {
      expect(linkTargets("decision", data())).toEqual([{ id: "0001", title: "0001 Use a modular monolith", module: "decisions", item: "0001-use-a-modular-monolith.md" }]);
    });

    it("offers every requirement, with where it opens", () => {
      expect(linkTargets("requirement", data())).toEqual([{ id: "REQ-001", title: "REQ-001 Export CSV", module: "requirements", item: "REQ-001" }]);
    });

    it("offers every quality item, with where it opens", () => {
      expect(linkTargets("quality", data())).toEqual([{ id: "q1", title: "Security", module: "quality", item: "q1" }]);
    });
  });

  describe("when resolving a link", () => {
    it("finds the item it names", () => {
      expect(resolveLink({ kind: "quality", id: "q1" }, data())?.title).toBe("Security");
    });

    it("finds nothing for an item that is missing", () => {
      expect(resolveLink({ kind: "quality", id: "gone" }, data())).toBeNull();
    });

    it("finds nothing for a kind that is not known, even one that is an Object method", () => {
      expect(resolveLink({ kind: "toString", id: "q1" }, data())).toBeNull();
    });
  });

  describe("when listing the ids linked of a kind", () => {
    it("lists only that kind", () => {
      expect(linkedIds([{ kind: "decision", id: "0001" }, { kind: "quality", id: "q1" }], "decision")).toEqual(["0001"]);
    });
  });
});

describe("Showing principles elsewhere in the project", () => {
  const withPrinciples = (...items: Principle[]) => ({ ...emptyData(), adrs: [sampleAdr()], principles: { items } });

  describe("when a principle links to a decision", () => {
    const data = () => withPrinciples(principle({ links: [{ kind: "decision", id: "0001" }] }), principle({ id: "PRN-002" }));
    const refs = () => referencesTo(data().adrs[0], data());

    it("appears among the decision's references, and not one that does not link", () => {
      expect(refs()).toEqual([{ key: "prn-PRN-001", kind: "Principle", title: "PRN-001 Buy before build", to: "/principles" }]);
    });

    it("opens the principle from there", () => {
      expect(referenceTarget(refs()[0])).toEqual({ module: "principles", item: "PRN-001", tab: null });
    });

    it("opens the principles module from a health issue", () => {
      expect(healthTarget("/principles")).toBe("principles");
    });
  });

  describe("when a principle is accepted but unexplained and links to a missing decision", () => {
    const issues = () => projectHealth(withPrinciples(principle({ status: "accepted", links: [{ kind: "decision", id: "0009" }] })));

    it("flags it as unexplained", () => {
      expect(issues().find((i) => i.id === "principles-unexplained")).toMatchObject({ count: 1, to: "/principles", detail: "PRN-001 Buy before build" });
    });

    it("flags the missing decision", () => {
      expect(issues().find((i) => i.id === "links-dangling")?.detail).toContain("0009");
    });
  });

  describe("when a principle is only proposed", () => {
    it("is not flagged as unexplained", () => {
      expect(projectHealth(withPrinciples(principle())).map((i) => i.id)).not.toContain("principles-unexplained");
    });
  });

  describe("when the report has no principles", () => {
    it("has no Principles section", () => {
      const snapshot = emptySnapshot();
      expect(buildReport("md", summarize("P", snapshot), snapshot, [])).not.toContain("## Principles");
    });
  });

  describe("when the report has a principle", () => {
    const snapshot = () => {
      const data = emptySnapshot();
      data.adrs = [sampleAdr()];
      data.principles.items = [principle({ category: "data", owner: "Platform", rationale: "Cheaper.", links: [{ kind: "decision", id: "0001" }] })];
      return data;
    };
    const markdown = () => buildReport("md", summarize("P", snapshot()), snapshot(), []);

    it("counts it in the summary", () => {
      expect(summarize("P", snapshot()).counts.principles).toBe(1);
    });

    it("has a Principles section", () => {
      expect(markdown()).toContain("## Principles");
    });

    it("has a heading for the principle", () => {
      expect(markdown()).toContain("### PRN-001 Buy before build");
    });

    it("gives its category, status, owner and decisions", () => {
      expect(markdown()).toContain("Category: Data · Status: Proposed · Owner: Platform · Decisions: ");
    });

    it("gives its statement", () => {
      expect(markdown()).toContain("Prefer products.");
    });

    it("gives its rationale", () => {
      expect(markdown()).toContain("Cheaper.");
    });

    it("comes before the architecture", () => {
      const text = markdown();
      expect(text.indexOf("## Principles")).toBeLessThan(text.indexOf("## Architecture"));
    });
  });
});
