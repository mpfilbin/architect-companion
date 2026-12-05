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

describe("principles", () => {
  it("numbers a new principle one past the highest", () => {
    expect(blankPrinciple([]).id).toBe("PRN-001");
    expect(blankPrinciple([principle({ id: "PRN-007" }), principle({ id: "PRN-002" })]).id).toBe("PRN-008");
    expect(blankPrinciple([])).toMatchObject({ category: "general", status: "proposed", links: [] });
  });

  it("calls only an accepted principle without rationale or implications unexplained", () => {
    expect(isUnexplained(principle())).toBe(false);
    expect(isUnexplained(principle({ status: "accepted", rationale: "r" }))).toBe(true);
    expect(isUnexplained(principle({ status: "accepted", rationale: "r", implications: "i" }))).toBe(false);
  });

  it("loads with defaults, keeping links of kinds it does not know and dropping malformed ones", () => {
    const doc = normalizePrinciples({ items: [{ id: "PRN-001", category: "odd", links: [{ kind: "stakeholder", id: "STK-001" }, { kind: "decision" }, "x"] }, { name: "no id" }] });
    expect(doc.items).toEqual([{ ...blankPrinciple([]), links: [{ kind: "stakeholder", id: "STK-001" }] }]);
    expect(normalizePrinciples(null)).toEqual({ items: [] });
  });
});

describe("links", () => {
  const data = () => {
    const d = emptyData();
    d.adrs = [sampleAdr()];
    d.requirements.items = [{ ...blankRequirement("functional", []), statement: "Export CSV" }];
    d.quality.items = [newQualityItem("security", "q1")];
    return d;
  };

  it("offers every target of a kind, with where it opens", () => {
    expect(linkTargets("decision", data())).toEqual([{ id: "0001", title: "0001 Use a modular monolith", module: "decisions", item: "0001-use-a-modular-monolith.md" }]);
    expect(linkTargets("requirement", data())).toEqual([{ id: "REQ-001", title: "REQ-001 Export CSV", module: "requirements", item: "REQ-001" }]);
    expect(linkTargets("quality", data())).toEqual([{ id: "q1", title: "Security", module: "quality", item: "q1" }]);
  });

  it("resolves a link, and not one that is missing or of an unknown kind", () => {
    expect(resolveLink({ kind: "quality", id: "q1" }, data())?.title).toBe("Security");
    expect(resolveLink({ kind: "quality", id: "gone" }, data())).toBeNull();
    expect(resolveLink({ kind: "toString", id: "q1" }, data())).toBeNull();
    expect(linkedIds([{ kind: "decision", id: "0001" }, { kind: "quality", id: "q1" }], "decision")).toEqual(["0001"]);
  });
});

describe("principles elsewhere in the project", () => {
  const withPrinciples = (...items: Principle[]) => ({ ...emptyData(), adrs: [sampleAdr()], principles: { items } });

  it("appears among a decision's references, and opens from there", () => {
    const data = withPrinciples(principle({ links: [{ kind: "decision", id: "0001" }] }), principle({ id: "PRN-002" }));
    const refs = referencesTo(data.adrs[0], data);
    expect(refs).toEqual([{ key: "prn-PRN-001", kind: "Principle", title: "PRN-001 Buy before build", to: "/principles" }]);
    expect(referenceTarget(refs[0])).toEqual({ module: "principles", item: "PRN-001", tab: null });
    expect(healthTarget("/principles")).toBe("principles");
  });

  it("needs attention when accepted but unexplained, or linked to a missing decision", () => {
    const issues = projectHealth(withPrinciples(principle({ status: "accepted", links: [{ kind: "decision", id: "0009" }] })));
    expect(issues.find((i) => i.id === "principles-unexplained")).toMatchObject({ count: 1, to: "/principles", detail: "PRN-001 Buy before build" });
    expect(issues.find((i) => i.id === "links-dangling")?.detail).toContain("0009");
    expect(projectHealth(withPrinciples(principle())).map((i) => i.id)).not.toContain("principles-unexplained");
  });

  it("is counted, and reported only when there is one", () => {
    const snapshot = emptySnapshot();
    expect(buildReport("md", summarize("P", snapshot), snapshot, [])).not.toContain("## Principles");
    snapshot.adrs = [sampleAdr()];
    snapshot.principles.items = [principle({ category: "data", owner: "Platform", rationale: "Cheaper.", links: [{ kind: "decision", id: "0001" }] })];
    const summary = summarize("P", snapshot);
    expect(summary.counts.principles).toBe(1);
    const markdown = buildReport("md", summary, snapshot, []);
    expect(markdown).toContain("## Principles");
    expect(markdown).toContain("### PRN-001 Buy before build");
    expect(markdown).toContain("Category: Data · Status: Proposed · Owner: Platform · Decisions: ");
    expect(markdown).toContain("Prefer products.");
    expect(markdown).toContain("Cheaper.");
    expect(markdown.indexOf("## Principles")).toBeLessThan(markdown.indexOf("## Architecture"));
  });
});
